import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import type { ServerMessage } from '../shared/types';
import { RoomManager, type RoomManagerOptions } from './roomManager';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface GameServerOptions extends RoomManagerOptions {
  /** Override static dist directory path (defaults to `<repoRoot>/dist`). */
  distDir?: string;
  /** Heartbeat interval in ms. Set to 0 to disable (useful in tests). Default: 30000. */
  heartbeatIntervalMs?: number;
}

export interface GameServerInstance {
  app: express.Express;
  httpServer: http.Server;
  wss: WebSocketServer;
  roomManager: RoomManager;
  listen: (port?: number, host?: string) => Promise<{ port: number; host: string }>;
  close: () => Promise<void>;
}

interface AliveWebSocket extends WebSocket {
  isAlive?: boolean;
}

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

export function createGameServer(options: GameServerOptions = {}): GameServerInstance {
  const app = express();
  const roomManager = new RoomManager({
    aiMoveDelayMs: options.aiMoveDelayMs,
    emptyRoomGraceMs: options.emptyRoomGraceMs,
    rng: options.rng,
  });

  app.disable('x-powered-by');
  app.use(express.json());

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: roomManager.getRoomCount(),
    });
  });

  // Room availability check endpoint
  app.get('/api/rooms/:code', (req, res) => {
    const summary = roomManager.getRoomSummary(req.params.code);
    res.json(summary);
  });

  // Serve built static frontend in production when dist/ exists
  const distDir = options.distDir ?? path.resolve(__dirname, '..', 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/api' || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 64 * 1024,
  });

  wss.on('connection', (socket: WebSocket) => {
    const aliveSocket = socket as AliveWebSocket;
    aliveSocket.isAlive = true;

    socket.on('pong', () => {
      aliveSocket.isAlive = true;
    });

    socket.on('message', (data) => {
      const rawText = typeof data === 'string' ? data : data.toString('utf8');
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        sendJson(socket, { type: 'error', message: '消息 JSON 格式无效。' });
        return;
      }
      roomManager.handleMessage(socket, parsed);
    });

    socket.on('close', () => {
      roomManager.handleDisconnect(socket);
    });

    socket.on('error', () => {
      roomManager.handleDisconnect(socket);
    });
  });

  const heartbeatMs = options.heartbeatIntervalMs ?? 30_000;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  if (heartbeatMs > 0) {
    heartbeatTimer = setInterval(() => {
      for (const client of wss.clients) {
        const aliveClient = client as AliveWebSocket;
        if (aliveClient.isAlive === false) {
          client.terminate();
          continue;
        }
        aliveClient.isAlive = false;
        if (client.readyState === WebSocket.OPEN) {
          client.ping();
        }
      }
    }, heartbeatMs);
    heartbeatTimer.unref();
  }

  const listen = (port = 3001, host = '0.0.0.0'): Promise<{ port: number; host: string }> => {
    return new Promise((resolve, reject) => {
      const onError = (err: Error) => {
        httpServer.off('error', onError);
        reject(err);
      };
      httpServer.once('error', onError);
      httpServer.listen(port, host, () => {
        httpServer.off('error', onError);
        const addr = httpServer.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve({ port: boundPort, host });
      });
    });
  };

  let closed = false;
  const close = (): Promise<void> => {
    if (closed) return Promise.resolve();
    closed = true;

    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }

    roomManager.shutdown();

    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // Ignore termination errors during shutdown
      }
    }

    return new Promise((resolve) => {
      wss.close(() => {
        if (httpServer.listening) {
          httpServer.close(() => resolve());
        } else {
          resolve();
        }
      });
    });
  };

  return {
    app,
    httpServer,
    wss,
    roomManager,
    listen,
    close,
  };
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  const entry = path.resolve(process.argv[1]);
  const self = path.resolve(__filename);
  return process.platform === 'win32'
    ? entry.toLowerCase() === self.toLowerCase()
    : entry === self;
}

if (isMainModule()) {
  const port = Number(process.env.PORT) || 3001;
  const host = process.env.HOST || '0.0.0.0';
  const instance = createGameServer();

  instance
    .listen(port, host)
    .then(({ port: boundPort, host: boundHost }) => {
      console.log(`[Sky Team Server] Listening on http://${boundHost}:${boundPort} (WS: /ws)`);
    })
    .catch((err) => {
      console.error('[Sky Team Server] Failed to start:', err);
      process.exit(1);
    });

  const handleShutdown = () => {
    instance
      .close()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  };

  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}
