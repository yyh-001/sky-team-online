import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientGameState,
  ClientMessage,
  Role,
  ServerMessage,
  SlotId,
  SoundCue,
} from '../../../shared/types';
import { soundEngine } from '../audio/soundEngine';

const SESSION_KEY = 'skyteam_session_v1';

interface SavedSession {
  roomCode: string;
  reconnectToken: string;
  playerName: string;
  role: Role;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

function loadSavedSession(): SavedSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.reconnectToken === 'string' &&
      typeof parsed.playerName === 'string' &&
      (parsed.role === 'pilot' || parsed.role === 'copilot')
    ) {
      return parsed as SavedSession;
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(session: SavedSession | null): void {
  try {
    if (!session) {
      sessionStorage.removeItem(SESSION_KEY);
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

function getWsUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export interface SoundCueEvent {
  cue: SoundCue;
  seq: number;
}

export interface UseGameSocketReturn {
  status: ConnectionStatus;
  gameState: ClientGameState | null;
  lastSoundCue: SoundCueEvent | null;
  errorMessage: string | null;
  clearError: () => void;
  createRoom: (args: {
    playerName: string;
    role: Role;
    scenarioId: string;
    vsAI?: boolean;
    autoStart?: boolean;
  }) => void;
  joinRoom: (args: {
    roomCode: string;
    playerName: string;
    preferredRole?: Role;
  }) => void;
  selectRole: (role: Role) => void;
  selectScenario: (scenarioId: string) => void;
  toggleAI: (enabled: boolean) => void;
  startGame: () => void;
  sendChat: (text: string) => void;
  readyRoll: () => void;
  placeDie: (dieId: string, slotId: SlotId, coffeeDelta?: number) => void;
  initiateReroll: () => void;
  confirmReroll: (dieIds: string[]) => void;
  rematch: (scenarioId?: string) => void;
  leaveRoom: () => void;
}

export function useGameSocket(): UseGameSocketReturn {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [gameState, setGameState] = useState<ClientGameState | null>(null);
  const [lastSoundCue, setLastSoundCue] = useState<SoundCueEvent | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const cueSeqRef = useRef(0);

  const wsRef = useRef<WebSocket | null>(null);
  const queueRef = useRef<ClientMessage[]>([]);
  const reconnectTimerRef = useRef<number | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const intentionalCloseRef = useRef(false);
  const pendingPlayerNameRef = useRef<string>('机长');
  const autoStartPendingRef = useRef<boolean>(false);
  const reconnectAttemptsRef = useRef(0);

  const showError = useCallback((msg: string) => {
    setErrorMessage(msg);
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
    }
    errorTimerRef.current = window.setTimeout(() => {
      setErrorMessage(null);
      errorTimerRef.current = null;
    }, 4500);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    if (errorTimerRef.current !== null) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
  }, []);

  const sendRaw = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    } else {
      queueRef.current.push(msg);
    }
  }, []);

  const connect = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) return;

    setStatus((prev) => (prev === 'disconnected' ? 'connecting' : prev));
    const ws = new WebSocket(getWsUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      reconnectAttemptsRef.current = 0;
      setStatus('connected');

      // Attempt automatic session restore if we have a saved room session in this tab
      const saved = loadSavedSession();
      if (saved && queueRef.current.length === 0) {
        ws.send(
          JSON.stringify({
            type: 'join_room',
            roomCode: saved.roomCode,
            playerName: saved.playerName,
            preferredRole: saved.role,
            reconnectToken: saved.reconnectToken,
          } satisfies ClientMessage)
        );
      }

      // Flush any queued messages
      while (queueRef.current.length > 0) {
        const next = queueRef.current.shift();
        if (next) {
          ws.send(JSON.stringify(next));
        }
      }
    };

    ws.onmessage = (event) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'room_joined': {
          const playerName =
            msg.state.players[msg.role]?.name || pendingPlayerNameRef.current || '机组';
          saveSession({
            roomCode: msg.roomCode,
            reconnectToken: msg.reconnectToken,
            playerName,
            role: msg.role,
          });
          setGameState(msg.state);
          // Reflect room code in URL for easy sharing without adding history entries
          try {
            const url = new URL(window.location.href);
            url.searchParams.set('room', msg.roomCode);
            window.history.replaceState({}, '', url.toString());
          } catch {
            // ignore URL errors
          }
          if (autoStartPendingRef.current) {
            autoStartPendingRef.current = false;
            if (msg.state.phase === 'lobby' && msg.state.players.pilot && msg.state.players.copilot) {
              ws.send(JSON.stringify({ type: 'start_game' } satisfies ClientMessage));
            }
          }
          break;
        }

        case 'state_update': {
          setGameState(msg.state);
          // Keep saved role synchronized if player swapped seats
          const saved = loadSavedSession();
          if (saved && msg.state.yourRole && saved.roomCode === msg.state.roomCode) {
            if (saved.role !== msg.state.yourRole) {
              saveSession({ ...saved, role: msg.state.yourRole });
            }
          }
          if (msg.soundCue) {
            soundEngine.play(msg.soundCue);
            cueSeqRef.current += 1;
            setLastSoundCue({ cue: msg.soundCue, seq: cueSeqRef.current });
          }
          break;
        }

        case 'error': {
          // If auto-reconnect failed because room expired, clear stale session silently
          const saved = loadSavedSession();
          if (
            saved &&
            (msg.message.includes('不存在') ||
              msg.message.includes('not found') ||
              msg.message.includes('已满'))
          ) {
            saveSession(null);
          }
          showError(msg.message);
          break;
        }

        case 'room_closed': {
          saveSession(null);
          setGameState(null);
          showError(msg.reason || '房间已关闭');
          break;
        }
      }
    };

    ws.onclose = () => {
      wsRef.current = null;
      if (intentionalCloseRef.current) {
        setStatus('disconnected');
        return;
      }
      setStatus('reconnecting');
      const delay = Math.min(4000, 600 * Math.pow(1.6, reconnectAttemptsRef.current));
      reconnectAttemptsRef.current += 1;
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delay);
    };

    ws.onerror = () => {
      // onclose will handle reconnect
    };
  }, [showError]);

  useEffect(() => {
    intentionalCloseRef.current = false;
    connect();
    return () => {
      intentionalCloseRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const createRoom = useCallback(
    (args: {
      playerName: string;
      role: Role;
      scenarioId: string;
      vsAI?: boolean;
      autoStart?: boolean;
    }) => {
      pendingPlayerNameRef.current = args.playerName;
      autoStartPendingRef.current = Boolean(args.autoStart);
      saveSession(null);
      sendRaw({
        type: 'create_room',
        playerName: args.playerName,
        role: args.role,
        scenarioId: args.scenarioId,
        vsAI: args.vsAI,
      });
    },
    [sendRaw]
  );

  const joinRoom = useCallback(
    (args: { roomCode: string; playerName: string; preferredRole?: Role }) => {
      pendingPlayerNameRef.current = args.playerName;
      const code = args.roomCode.trim().toUpperCase();
      const saved = loadSavedSession();
      const reconnectToken =
        saved && saved.roomCode.toUpperCase() === code ? saved.reconnectToken : undefined;
      sendRaw({
        type: 'join_room',
        roomCode: code,
        playerName: args.playerName,
        preferredRole: args.preferredRole,
        reconnectToken,
      });
    },
    [sendRaw]
  );

  const selectRole = useCallback(
    (role: Role) => {
      sendRaw({ type: 'select_role', role });
    },
    [sendRaw]
  );

  const selectScenario = useCallback(
    (scenarioId: string) => {
      sendRaw({ type: 'select_scenario', scenarioId });
    },
    [sendRaw]
  );

  const toggleAI = useCallback(
    (enabled: boolean) => {
      sendRaw({ type: 'toggle_ai', enabled });
    },
    [sendRaw]
  );

  const startGame = useCallback(() => {
    sendRaw({ type: 'start_game' });
  }, [sendRaw]);

  const sendChat = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      sendRaw({ type: 'chat', text: trimmed });
    },
    [sendRaw]
  );

  const readyRoll = useCallback(() => {
    sendRaw({ type: 'ready_roll' });
  }, [sendRaw]);

  const placeDie = useCallback(
    (dieId: string, slotId: SlotId, coffeeDelta?: number) => {
      sendRaw({
        type: 'place_die',
        dieId,
        slotId,
        coffeeDelta: coffeeDelta || 0,
      });
    },
    [sendRaw]
  );

  const initiateReroll = useCallback(() => {
    sendRaw({ type: 'initiate_reroll' });
  }, [sendRaw]);

  const confirmReroll = useCallback(
    (dieIds: string[]) => {
      sendRaw({ type: 'confirm_reroll', dieIds });
    },
    [sendRaw]
  );

  const rematch = useCallback(
    (scenarioId?: string) => {
      sendRaw({ type: 'rematch', scenarioId });
    },
    [sendRaw]
  );

  const leaveRoom = useCallback(() => {
    saveSession(null);
    sendRaw({ type: 'leave_room' });
    setGameState(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  }, [sendRaw]);

  return {
    status,
    gameState,
    lastSoundCue,
    errorMessage,
    clearError,
    createRoom,
    joinRoom,
    selectRole,
    selectScenario,
    toggleAI,
    startGame,
    sendChat,
    readyRoll,
    placeDie,
    initiateReroll,
    confirmReroll,
    rematch,
    leaveRoom,
  };
}
