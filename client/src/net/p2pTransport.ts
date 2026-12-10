import type { DataConnection, PeerError, PeerOptions } from 'peerjs';
import type { ClientMessage, ServerMessage } from '../../../shared/types';
import {
  generateAirportRoomCode,
  LocalHostEngine,
  type LocalHostEngineOptions,
} from './localHostEngine';

export const P2P_PEER_PREFIX = 'skyteam-p2p-';

export const P2P_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export type TransportMode = 'ws' | 'p2p';
export type TransportStatus =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';
export type P2PSessionRole = 'idle' | 'solo' | 'host' | 'guest';

export interface GameTransportCallbacks {
  onMessage: (msg: ServerMessage) => void;
  onStatusChange?: (status: TransportStatus, detailZh?: string) => void;
  onModeChange?: (mode: TransportMode) => void;
  /** Fired once transport is ready to send/restore sessions (WS open or P2P initialized). */
  onReady?: (mode: TransportMode) => void;
}

/** Structural subset of PeerJS `DataConnection` (enables clean unit testing). */
export interface PeerDataConnectionLike {
  readonly peer: string;
  readonly open: boolean;
  send(data: unknown): void | Promise<void>;
  close(): void;
  on(event: 'open', cb: () => void): unknown;
  on(event: 'data', cb: (data: unknown) => void): unknown;
  on(event: 'close', cb: () => void): unknown;
  on(event: 'error', cb: (err: Error & { type?: string }) => void): unknown;
}

/** Structural subset of PeerJS `Peer` (enables clean unit testing). */
export interface PeerLike {
  readonly id: string;
  readonly destroyed: boolean;
  readonly disconnected: boolean;
  connect(
    peerId: string,
    options?: { reliable?: boolean; serialization?: string }
  ): PeerDataConnectionLike;
  reconnect(): void;
  destroy(): void;
  on(event: 'open', cb: (id: string) => void): unknown;
  on(event: 'connection', cb: (conn: PeerDataConnectionLike) => void): unknown;
  on(event: 'disconnected', cb: () => void): unknown;
  on(event: 'close', cb: () => void): unknown;
  on(event: 'error', cb: (err: Error & { type?: string }) => void): unknown;
}

export type PeerFactory = (
  id: string | undefined,
  options: PeerOptions
) => Promise<PeerLike>;

export interface GameTransportOptions {
  /** Override automatic mode detection (`ws` vs `p2p`). */
  forceMode?: TransportMode;
  /** Health probe URL for detecting a local Node backend. Default: `'/api/health'`. */
  healthCheckUrl?: string;
  /** Timeout for `/api/health` probe in ms. Default: `1200`. */
  healthCheckTimeoutMs?: number;
  /** WebSocket endpoint URL when in `ws` mode. Defaults to current host `/ws`. */
  wsUrl?: string;
  /** Timeout for PeerJS signaling / DataChannel handshake in ms. Default: `12000`. */
  p2pTimeoutMs?: number;
  /** LocalHostEngine configuration (AI delay, custom RNG, room code generator). */
  localEngineOptions?: LocalHostEngineOptions;
  /** Optional PeerJS factory override (primarily for tests). */
  peerFactory?: PeerFactory;
  /** Optional fetch override (primarily for tests). */
  fetchFn?: typeof fetch;
}

export function peerIdFromRoomCode(roomCode: string): string {
  return `${P2P_PEER_PREFIX}${roomCode.trim().toUpperCase()}`;
}

export function buildInviteUrl(roomCode: string): string {
  const code = roomCode.trim().toUpperCase();
  if (typeof window === 'undefined') {
    return `?room=${encodeURIComponent(code)}`;
  }
  return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
}

async function defaultPeerFactory(
  id: string | undefined,
  options: PeerOptions
): Promise<PeerLike> {
  const mod = await import('peerjs');
  const PeerCtor = mod.default ?? mod.Peer;
  const peer = id ? new PeerCtor(id, options) : new PeerCtor(options);
  return peer as unknown as PeerLike;
}

function getDefaultWsUrl(): string {
  if (typeof window === 'undefined') {
    return 'ws://localhost:3001/ws';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

function parseInboundFrame(raw: unknown): unknown {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

function isServerMessage(value: unknown): value is ServerMessage {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

function formatPeerErrorZh(
  err: Error & { type?: string },
  roomCode?: string
): string {
  const errType = err?.type ?? '';
  switch (errType) {
    case 'peer-unavailable':
      return roomCode
        ? `航班房间 ${roomCode} 不存在或房主已离线，请检查房间号。`
        : '目标航班房间不存在或房主已离线，请检查房间号。';
    case 'browser-incompatible':
      return '当前浏览器不支持 WebRTC P2P 直连，请更换 Chrome / Edge / Firefox 或使用单人 AI 模式。';
    case 'webrtc':
      return 'WebRTC P2P 加密通道建立失败，可能被当前网络 NAT/防火墙限制。';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'P2P 信令服务器连接失败，请检查网络后重试或使用单人 AI 模式。';
    case 'unavailable-id':
      return '房间号已被占用，正在重新分配或请重试创建房间。';
    default:
      return `P2P 连接异常：${err?.message || errType || '未知错误'}`;
  }
}

const HOST_CLIENT_ID = 'host';
const MAX_HOST_CODE_ATTEMPTS = 5;

/**
 * Unified transport layer for Sky Team Online:
 * - Automatically probes `/api/health` (unless `VITE_TRANSPORT=p2p` or `forceMode` is set).
 * - Uses native WebSocket `/ws` when a local Node server is available.
 * - Automatically falls back to Serverless WebRTC P2P (PeerJS) + in-browser Solo AI engine
 *   when hosted statically (e.g. GitHub Pages).
 */
export class GameTransport {
  private readonly callbacks: GameTransportCallbacks;
  private readonly options: GameTransportOptions;
  private readonly peerFactory: PeerFactory;

  private _mode: TransportMode = 'ws';
  private modeResolved = false;
  private _status: TransportStatus = 'connecting';
  private _statusDetailZh = '正在探测塔台连接...';
  private disposed = false;

  // Messages queued before mode detection completes
  private preInitQueue: ClientMessage[] = [];

  // Native WebSocket state
  private ws: WebSocket | null = null;
  private wsQueue: ClientMessage[] = [];
  private wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private wsReconnectAttempts = 0;

  // Serverless P2P + Local Solo state
  private p2pRole: P2PSessionRole = 'idle';
  private p2pSessionSeq = 0;
  private hostEngine: LocalHostEngine | null = null;
  private hostPeer: PeerLike | null = null;
  private hostGuestConns = new Map<string, PeerDataConnectionLike>();
  private guestSeq = 0;

  private guestPeer: PeerLike | null = null;
  private guestConn: PeerDataConnectionLike | null = null;
  private guestPendingQueue: ClientMessage[] = [];
  private p2pHandshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCloseTimers: Array<ReturnType<typeof setTimeout>> = [];

  constructor(
    callbacks: GameTransportCallbacks,
    options: GameTransportOptions = {}
  ) {
    this.callbacks = callbacks;
    this.options = options;
    this.peerFactory = options.peerFactory ?? defaultPeerFactory;

    // Pre-seed mode synchronously if statically configured to P2P
    const configured = this.getConfiguredMode();
    if (configured) {
      this._mode = configured;
    }
  }

  public get mode(): TransportMode {
    return this._mode;
  }

  public get status(): TransportStatus {
    return this._status;
  }

  public get statusDetailZh(): string {
    return this._statusDetailZh;
  }

  public get sessionRole(): P2PSessionRole {
    return this.p2pRole;
  }

  /** Detect transport mode and establish initial readiness / WebSocket connection. */
  public async connect(): Promise<TransportMode> {
    this.disposed = false;
    this.setStatus('connecting', '正在探测塔台连接...');

    const detected = await this.resolveMode();
    if (this.disposed) return detected;

    this._mode = detected;
    this.modeResolved = true;
    this.callbacks.onModeChange?.(detected);

    if (detected === 'ws') {
      this.openWebSocket();
    } else {
      this.setStatus('connected', 'P2P 就绪（本地 AI / 无线直连）');
      this.callbacks.onReady?.('p2p');
      this.flushPreInitQueue();
    }

    return detected;
  }

  /** Send a `ClientMessage` through whichever active transport is selected. */
  public send(msg: ClientMessage): void {
    if (this.disposed) return;

    if (!this.modeResolved) {
      this.preInitQueue.push(msg);
      return;
    }

    if (this._mode === 'ws') {
      this.sendViaWebSocket(msg);
    } else {
      this.sendViaP2P(msg);
    }
  }

  /** Cleanly close all WebSocket / WebRTC / LocalHostEngine resources and timers. */
  public disconnect(): void {
    this.disposed = true;
    this.preInitQueue = [];
    this.wsQueue = [];

    if (this.wsReconnectTimer) {
      clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.onopen = null;
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }

    for (const timer of this.pendingCloseTimers.splice(0)) {
      clearTimeout(timer);
    }

    this.teardownP2PSession(true, true);
    this.setStatus('disconnected', '连接已断开');
  }

  // ---------------------------------------------------------------------------
  // Mode Detection
  // ---------------------------------------------------------------------------

  private getConfiguredMode(): TransportMode | null {
    if (this.options.forceMode === 'ws' || this.options.forceMode === 'p2p') {
      return this.options.forceMode;
    }
    const envTransport =
      typeof import.meta !== 'undefined' && import.meta.env
        ? import.meta.env.VITE_TRANSPORT
        : undefined;
    if (envTransport === 'p2p' || envTransport === 'ws') {
      return envTransport;
    }
    return null;
  }

  private async resolveMode(): Promise<TransportMode> {
    const configured = this.getConfiguredMode();
    if (configured) {
      return configured;
    }

    const fetchFn = this.options.fetchFn ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      return 'p2p';
    }

    const url = this.options.healthCheckUrl ?? '/api/health';
    const timeoutMs = this.options.healthCheckTimeoutMs ?? 1200;
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), timeoutMs);

    try {
      const response = await fetchFn(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller?.signal,
      });
      if (!response.ok) {
        return 'p2p';
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        return 'p2p';
      }
      const data = (await response.json()) as { ok?: unknown };
      return data?.ok === true ? 'ws' : 'p2p';
    } catch {
      return 'p2p';
    } finally {
      clearTimeout(timer);
    }
  }

  private flushPreInitQueue(): void {
    const queued = this.preInitQueue.splice(0);
    for (const msg of queued) {
      this.send(msg);
    }
  }

  private setStatus(status: TransportStatus, detailZh?: string): void {
    this._status = status;
    if (detailZh !== undefined) {
      this._statusDetailZh = detailZh;
    }
    this.callbacks.onStatusChange?.(status, this._statusDetailZh);
  }

  // ---------------------------------------------------------------------------
  // Native WebSocket Transport (`mode === 'ws'`)
  // ---------------------------------------------------------------------------

  private openWebSocket(): void {
    if (this.disposed) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;

    const wsUrl = this.options.wsUrl ?? getDefaultWsUrl();
    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = () => {
      if (this.disposed || this.ws !== socket) return;
      this.wsReconnectAttempts = 0;
      this.setStatus('connected', '已连接本地 ATC 服务器');
      this.callbacks.onReady?.('ws');

      // Flush pre-init + ws queues
      const preQueued = this.preInitQueue.splice(0);
      for (const msg of preQueued) {
        socket.send(JSON.stringify(msg));
      }
      while (this.wsQueue.length > 0 && socket.readyState === WebSocket.OPEN) {
        const next = this.wsQueue.shift();
        if (next) {
          socket.send(JSON.stringify(next));
        }
      }
    };

    socket.onmessage = (event) => {
      if (this.disposed || this.ws !== socket) return;
      const parsed = parseInboundFrame(event.data);
      if (isServerMessage(parsed)) {
        this.callbacks.onMessage(parsed);
      }
    };

    socket.onclose = () => {
      if (this.ws === socket) {
        this.ws = null;
      }
      if (this.disposed) {
        this.setStatus('disconnected', '已断开连接');
        return;
      }
      this.setStatus('reconnecting', '正在重连本地 ATC 服务器...');
      const delay = Math.min(
        4000,
        600 * Math.pow(1.6, this.wsReconnectAttempts)
      );
      this.wsReconnectAttempts += 1;
      this.wsReconnectTimer = setTimeout(() => {
        this.wsReconnectTimer = null;
        this.openWebSocket();
      }, delay);
    };

    socket.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  private sendViaWebSocket(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      this.wsQueue.push(msg);
    }
  }

  // ---------------------------------------------------------------------------
  // Serverless WebRTC P2P + Local Solo Transport (`mode === 'p2p'`)
  // ---------------------------------------------------------------------------

  private sendViaP2P(msg: ClientMessage): void {
    switch (msg.type) {
      case 'create_room':
        if (msg.vsAI === true) {
          this.startLocalSoloRoom(msg);
        } else {
          void this.startP2PHostRoom(msg);
        }
        return;

      case 'join_room':
        void this.startP2PGuestJoin(msg);
        return;

      case 'leave_room':
        this.handleP2PLeaveRoom();
        return;

      default:
        break;
    }

    if (this.p2pRole === 'solo' || this.p2pRole === 'host') {
      if (!this.hostEngine) {
        this.callbacks.onMessage({
          type: 'error',
          message: '您尚未加入任何航班房间。',
        });
        return;
      }
      this.hostEngine.handleMessage(HOST_CLIENT_ID, msg);

      // If user started Solo vs AI in lobby and toggles AI OFF so a friend can join,
      // lazily advertise the room over PeerJS!
      if (
        msg.type === 'toggle_ai' &&
        msg.enabled === false &&
        this.p2pRole === 'solo' &&
        !this.hostPeer
      ) {
        const roomCode = this.hostEngine.getRoomCode();
        if (roomCode) {
          void this.attachHostPeerToExistingRoom(roomCode);
        }
      }
      return;
    }

    if (this.p2pRole === 'guest') {
      if (this.guestConn && this.guestConn.open) {
        void this.guestConn.send(msg);
      } else if (this.guestPeer && !this.guestPeer.destroyed) {
        this.guestPendingQueue.push(msg);
      } else {
        this.callbacks.onMessage({
          type: 'error',
          message: '与机长终端的 P2P 连接未就绪，请重新加入房间。',
        });
      }
      return;
    }

    this.callbacks.onMessage({
      type: 'error',
      message: '请先创建航班或输入 4 位房间号加入。',
    });
  }

  private startLocalSoloRoom(
    msg: Extract<ClientMessage, { type: 'create_room' }>
  ): void {
    this.teardownP2PSession(true);
    this.p2pRole = 'solo';

    const engine = new LocalHostEngine(this.options.localEngineOptions);
    this.hostEngine = engine;
    engine.registerClient(HOST_CLIENT_ID, (serverMsg) => {
      if (!this.disposed && this.hostEngine === engine) {
        this.callbacks.onMessage(serverMsg);
      }
    });

    this.setStatus('connected', '本地单人飞行（AI 副驾）');
    engine.handleMessage(HOST_CLIENT_ID, msg);
  }

  private async startP2PHostRoom(
    msg: Extract<ClientMessage, { type: 'create_room' }>
  ): Promise<void> {
    this.teardownP2PSession(true);
    const seq = this.p2pSessionSeq;
    this.p2pRole = 'host';
    this.setStatus('connecting', '正在建立 P2P 加密通道...');

    const codeGenerator =
      this.options.localEngineOptions?.roomCodeGenerator ??
      generateAirportRoomCode;
    const timeoutMs = this.options.p2pTimeoutMs ?? 12_000;

    let lastError: (Error & { type?: string }) | null = null;

    for (let attempt = 0; attempt < MAX_HOST_CODE_ATTEMPTS; attempt += 1) {
      if (seq !== this.p2pSessionSeq || this.disposed) return;

      const candidateCode = codeGenerator().trim().toUpperCase();
      try {
        const peer = await this.openPeerWithId(
          peerIdFromRoomCode(candidateCode),
          timeoutMs,
          seq
        );
        if (seq !== this.p2pSessionSeq || this.disposed) {
          peer.destroy();
          return;
        }

        const engine = new LocalHostEngine(this.options.localEngineOptions);
        this.hostEngine = engine;
        this.hostPeer = peer;

        engine.registerClient(HOST_CLIENT_ID, (serverMsg) => {
          if (seq === this.p2pSessionSeq && !this.disposed) {
            this.callbacks.onMessage(serverMsg);
          }
        });

        this.wireHostPeerEvents(peer, engine, seq);
        this.setStatus('connected', 'P2P 房间已上线 · 等待搭档直连');
        engine.handleMessage(HOST_CLIENT_ID, msg, {
          forcedRoomCode: candidateCode,
        });
        return;
      } catch (err) {
        const peerErr = err as Error & { type?: string };
        lastError = peerErr;
        if (peerErr?.type === 'unavailable-id') {
          continue;
        }
        break;
      }
    }

    if (seq !== this.p2pSessionSeq || this.disposed) return;

    this.teardownP2PSession(false);
    this.setStatus('connected', 'P2P 就绪（信令连接失败）');
    this.callbacks.onMessage({
      type: 'error',
      message: lastError
        ? formatPeerErrorZh(lastError)
        : '无法建立 P2P 房间，请检查网络或尝试单人 AI 模式。',
    });
  }

  private async attachHostPeerToExistingRoom(roomCode: string): Promise<void> {
    const seq = this.p2pSessionSeq;
    const engine = this.hostEngine;
    if (!engine) return;

    this.p2pRole = 'host';
    this.setStatus('connecting', '正在开放 P2P 加密联机通道...');

    try {
      const peer = await this.openPeerWithId(
        peerIdFromRoomCode(roomCode),
        this.options.p2pTimeoutMs ?? 12_000,
        seq
      );
      if (seq !== this.p2pSessionSeq || this.disposed || this.hostEngine !== engine) {
        peer.destroy();
        return;
      }
      this.hostPeer = peer;
      this.wireHostPeerEvents(peer, engine, seq);
      this.setStatus('connected', 'P2P 房间已上线 · 等待搭档直连');
    } catch (err) {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      this.setStatus('connected', 'P2P 联机开放失败');
      this.callbacks.onMessage({
        type: 'error',
        message: formatPeerErrorZh(err as Error & { type?: string }, roomCode),
      });
    }
  }

  private wireHostPeerEvents(
    peer: PeerLike,
    engine: LocalHostEngine,
    seq: number
  ): void {
    peer.on('connection', (conn) => {
      if (seq !== this.p2pSessionSeq || this.disposed || this.hostEngine !== engine) {
        try {
          conn.close();
        } catch {
          // ignore
        }
        return;
      }

      const guestId = `guest_${++this.guestSeq}`;
      this.hostGuestConns.set(guestId, conn);

      const outboundBuffer: ServerMessage[] = [];
      let opened = conn.open;

      const flushOutbound = () => {
        if (!conn.open) return;
        while (outboundBuffer.length > 0) {
          const item = outboundBuffer.shift();
          if (item) {
            void conn.send(item);
          }
        }
      };

      engine.registerClient(guestId, (serverMsg) => {
        if (seq !== this.p2pSessionSeq || this.disposed) return;
        if (conn.open) {
          void conn.send(serverMsg);
        } else {
          outboundBuffer.push(serverMsg);
        }
      });

      const handleOpen = () => {
        if (opened) return;
        opened = true;
        if (seq !== this.p2pSessionSeq || this.disposed) return;
        this.setStatus('connected', 'P2P 直连已建立（主机）');
        flushOutbound();
      };

      if (conn.open) {
        this.setStatus('connected', 'P2P 直连已建立（主机）');
      } else {
        conn.on('open', handleOpen);
      }

      conn.on('data', (raw) => {
        if (seq !== this.p2pSessionSeq || this.disposed) return;
        const parsed = parseInboundFrame(raw);
        engine.handleMessage(guestId, parsed);
      });

      const handleGuestClosed = () => {
        if (!this.hostGuestConns.has(guestId)) return;
        this.hostGuestConns.delete(guestId);
        if (seq !== this.p2pSessionSeq || this.disposed) return;
        engine.handleDisconnect(guestId);
        if (this.hostGuestConns.size === 0) {
          this.setStatus('connected', '搭档 P2P 连接已断开（等待重连）');
        }
      };

      conn.on('close', handleGuestClosed);
      conn.on('error', handleGuestClosed);
    });

    peer.on('disconnected', () => {
      if (seq !== this.p2pSessionSeq || this.disposed || peer.destroyed) return;
      // Attempt signaling reconnect while preserving any already-open WebRTC DataChannel
      try {
        peer.reconnect();
      } catch {
        // ignore reconnect error
      }
    });

    peer.on('error', (err) => {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      this.callbacks.onMessage({
        type: 'error',
        message: formatPeerErrorZh(err, engine.getRoomCode() ?? undefined),
      });
    });
  }

  private async startP2PGuestJoin(
    msg: Extract<ClientMessage, { type: 'join_room' }>
  ): Promise<void> {
    const code =
      typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
    if (!code) {
      this.callbacks.onMessage({
        type: 'error',
        message: '请输入 4 位航班房间号。',
      });
      return;
    }

    this.teardownP2PSession(true);
    const seq = this.p2pSessionSeq;
    this.p2pRole = 'guest';
    this.guestPendingQueue = [];
    this.setStatus('connecting', '正在建立 P2P 加密通道...');

    const timeoutMs = this.options.p2pTimeoutMs ?? 12_000;

    let peer: PeerLike;
    try {
      peer = await this.openPeerWithId(undefined, timeoutMs, seq);
    } catch (err) {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      this.teardownP2PSession(false);
      this.setStatus('connected', 'P2P 就绪（信令连接失败）');
      this.callbacks.onMessage({
        type: 'error',
        message: formatPeerErrorZh(err as Error & { type?: string }, code),
      });
      return;
    }

    if (seq !== this.p2pSessionSeq || this.disposed) {
      peer.destroy();
      return;
    }

    this.guestPeer = peer;
    let settled = false;

    const failGuestAttempt = (errorMsg: string) => {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      settled = true;
      this.clearHandshakeTimer();
      this.teardownP2PSession(false);
      this.setStatus('connected', 'P2P 就绪');
      this.callbacks.onMessage({ type: 'error', message: errorMsg });
    };

    peer.on('error', (err) => {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      if (!settled) {
        failGuestAttempt(formatPeerErrorZh(err, code));
      } else {
        this.callbacks.onMessage({
          type: 'error',
          message: formatPeerErrorZh(err, code),
        });
      }
    });

    const conn = peer.connect(peerIdFromRoomCode(code), {
      reliable: true,
      serialization: 'json',
    });
    this.guestConn = conn;

    this.clearHandshakeTimer();
    this.p2pHandshakeTimer = setTimeout(() => {
      if (!settled && seq === this.p2pSessionSeq && !this.disposed) {
        failGuestAttempt(
          `连接航班房间 ${code} 超时：房主可能已离线，或当前网络 NAT/防火墙限制了 P2P 直连。`
        );
      }
    }, timeoutMs);

    const onDataChannelOpen = () => {
      if (settled || seq !== this.p2pSessionSeq || this.disposed) return;
      settled = true;
      this.clearHandshakeTimer();
      this.setStatus('connected', '已直连机长终端');

      void conn.send({ ...msg, roomCode: code });
      const queued = this.guestPendingQueue.splice(0);
      for (const pending of queued) {
        void conn.send(pending);
      }
    };

    if (conn.open) {
      onDataChannelOpen();
    } else {
      conn.on('open', onDataChannelOpen);
    }

    conn.on('data', (raw) => {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      const parsed = parseInboundFrame(raw);
      if (isServerMessage(parsed)) {
        this.callbacks.onMessage(parsed);
      }
    });

    conn.on('close', () => {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      this.clearHandshakeTimer();
      if (!settled) {
        failGuestAttempt(
          `航班房间 ${code} 不存在或房主已离线，请检查房间号。`
        );
        return;
      }
      this.teardownP2PSession(false);
      this.setStatus('connected', 'P2P 直连已断开');
      this.callbacks.onMessage({
        type: 'room_closed',
        reason: '与机长终端的 P2P 直连已断开。',
      });
    });

    conn.on('error', (err) => {
      if (seq !== this.p2pSessionSeq || this.disposed) return;
      if (!settled) {
        failGuestAttempt(formatPeerErrorZh(err, code));
      } else {
        this.callbacks.onMessage({
          type: 'error',
          message: formatPeerErrorZh(err, code),
        });
      }
    });
  }

  private handleP2PLeaveRoom(): void {
    if (this.p2pRole === 'guest' && this.guestConn && this.guestConn.open) {
      const closingConn = this.guestConn;
      const closingPeer = this.guestPeer;
      this.guestConn = null;
      this.guestPeer = null;
      try {
        void closingConn.send({ type: 'leave_room' } satisfies ClientMessage);
      } catch {
        // Ignore send error while leaving
      }
      this.teardownP2PSession(false, false);
      this.scheduleDeferredClose([closingConn], closingPeer);
    } else {
      this.teardownP2PSession(true, false);
    }
    this.setStatus('connected', 'P2P 就绪（本地 AI / 无线直连）');
  }

  private openPeerWithId(
    id: string | undefined,
    timeoutMs: number,
    seq: number
  ): Promise<PeerLike> {
    const peerOptions: PeerOptions = {
      config: {
        iceServers: P2P_ICE_SERVERS,
      },
      debug: 0,
    };

    return new Promise<PeerLike>((resolve, reject) => {
      let done = false;
      let createdPeer: PeerLike | null = null;

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        createdPeer?.destroy();
        const timeoutErr = new Error('信令服务器握手超时') as Error & {
          type?: string;
        };
        timeoutErr.type = 'network';
        reject(timeoutErr);
      }, timeoutMs);

      this.peerFactory(id, peerOptions)
        .then((peer) => {
          createdPeer = peer;
          if (done || seq !== this.p2pSessionSeq || this.disposed) {
            clearTimeout(timer);
            peer.destroy();
            if (!done) {
              done = true;
              reject(new Error('P2P 会话已取消'));
            }
            return;
          }

          peer.on('open', () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(peer);
          });

          peer.on('error', (err) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            peer.destroy();
            reject(err);
          });
        })
        .catch((err) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(err);
        });
    });
  }

  private clearHandshakeTimer(): void {
    if (this.p2pHandshakeTimer) {
      clearTimeout(this.p2pHandshakeTimer);
      this.p2pHandshakeTimer = null;
    }
  }

  private scheduleDeferredClose(
    conns: PeerDataConnectionLike[],
    peer: PeerLike | null
  ): void {
    const timer = setTimeout(() => {
      const idx = this.pendingCloseTimers.indexOf(timer);
      if (idx >= 0) this.pendingCloseTimers.splice(idx, 1);
      for (const conn of conns) {
        try {
          conn.close();
        } catch {
          // ignore
        }
      }
      try {
        peer?.destroy();
      } catch {
        // ignore
      }
    }, 40);
    this.pendingCloseTimers.push(timer);
  }

  private teardownP2PSession(
    notifyRemoteGuest: boolean,
    immediateClose = false
  ): void {
    // Emit room_closed to any connected guest BEFORE bumping p2pSessionSeq
    // so outbound DataChannel sinks are still permitted to deliver the frame.
    const shouldDeferHostClose =
      notifyRemoteGuest && !immediateClose && this.hostGuestConns.size > 0;

    if (this.hostEngine) {
      if (notifyRemoteGuest) {
        this.hostEngine.closeRoom(
          '房主已离开并关闭航班房间。',
          HOST_CLIENT_ID
        );
      }
      this.hostEngine.dispose();
      this.hostEngine = null;
    }

    this.p2pSessionSeq += 1;
    this.clearHandshakeTimer();
    this.guestPendingQueue = [];

    const oldHostConns = Array.from(this.hostGuestConns.values());
    this.hostGuestConns.clear();
    const oldHostPeer = this.hostPeer;
    this.hostPeer = null;

    if (shouldDeferHostClose) {
      this.scheduleDeferredClose(oldHostConns, oldHostPeer);
    } else {
      for (const conn of oldHostConns) {
        try {
          conn.close();
        } catch {
          // ignore
        }
      }
      if (oldHostPeer) {
        try {
          oldHostPeer.destroy();
        } catch {
          // ignore
        }
      }
    }

    if (this.guestConn) {
      try {
        this.guestConn.close();
      } catch {
        // ignore
      }
      this.guestConn = null;
    }

    if (this.guestPeer) {
      try {
        this.guestPeer.destroy();
      } catch {
        // ignore
      }
      this.guestPeer = null;
    }

    this.p2pRole = 'idle';
  }
}

export type { DataConnection, PeerError };
