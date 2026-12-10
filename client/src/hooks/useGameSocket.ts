import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  ClientGameState,
  ClientMessage,
  Role,
  ServerMessage,
  SlotId,
  SoundCue,
} from '../../../shared/types';
import { matchChatRadioClip, soundEngine } from '../audio/soundEngine';
import {
  GameTransport,
  type TransportMode,
  type TransportStatus,
} from '../net/p2pTransport';

const SESSION_KEY = 'skyteam_session_v1';

interface SavedSession {
  roomCode: string;
  reconnectToken: string;
  playerName: string;
  role: Role;
  isP2PHost?: boolean;
}

export type ConnectionStatus = TransportStatus;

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

export interface SoundCueEvent {
  cue: SoundCue;
  seq: number;
}

export interface UseGameSocketReturn {
  status: ConnectionStatus;
  statusDetailZh: string;
  transportMode: TransportMode;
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
  const [statusDetailZh, setStatusDetailZh] = useState<string>('正在探测塔台连接...');
  const [transportMode, setTransportMode] = useState<TransportMode>(
    import.meta.env.VITE_TRANSPORT === 'p2p' ? 'p2p' : 'ws'
  );
  const [gameState, setGameState] = useState<ClientGameState | null>(null);
  const [lastSoundCue, setLastSoundCue] = useState<SoundCueEvent | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const transportRef = useRef<GameTransport | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const aiRogerTimerRef = useRef<number | null>(null);
  const aiRogerRoundKeyRef = useRef<string | null>(null);
  const pendingPlayerNameRef = useRef<string>('机长');
  const autoStartPendingRef = useRef<boolean>(false);
  const cueSeqRef = useRef(0);
  const restoredOnceRef = useRef(false);
  const prevAudioStateRef = useRef<ClientGameState | null>(null);

  const clearAiRogerTimer = useCallback(() => {
    if (aiRogerTimerRef.current !== null) {
      window.clearTimeout(aiRogerTimerRef.current);
      aiRogerTimerRef.current = null;
    }
  }, []);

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
    transportRef.current?.send(msg);
  }, []);

  useEffect(() => {
    restoredOnceRef.current = false;

    const handleServerMessage = (msg: ServerMessage) => {
      const transport = transportRef.current;

      switch (msg.type) {
        case 'room_joined': {
          const playerName =
            msg.state.players[msg.role]?.name || pendingPlayerNameRef.current || '机组';
          const isP2PHost =
            transport?.mode === 'p2p' &&
            (transport.sessionRole === 'host' || transport.sessionRole === 'solo');
          saveSession({
            roomCode: msg.roomCode,
            reconnectToken: msg.reconnectToken,
            playerName,
            role: msg.role,
            isP2PHost,
          });
          setGameState(msg.state);
          prevAudioStateRef.current = msg.state;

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
            if (
              msg.state.phase === 'lobby' &&
              msg.state.players.pilot &&
              msg.state.players.copilot
            ) {
              transport?.send({ type: 'start_game' });
            }
          }
          break;
        }

        case 'state_update': {
          const prevAudio = prevAudioStateRef.current;
          prevAudioStateRef.current = msg.state;

          // Preserve any local AI Co-Pilot roger confirmation replies for the current room
          setGameState((prevRendered) => {
            if (!prevRendered || prevRendered.roomCode !== msg.state.roomCode) {
              return msg.state;
            }
            const localReplies = prevRendered.chat.filter((c) =>
              c.id.startsWith('local_ai_roger_')
            );
            if (localReplies.length === 0) {
              return msg.state;
            }
            const existingIds = new Set(msg.state.chat.map((c) => c.id));
            const merged = [
              ...msg.state.chat,
              ...localReplies.filter((c) => !existingIds.has(c.id)),
            ].sort((a, b) => a.timestamp - b.timestamp);
            return { ...msg.state, chat: merged };
          });

          if (msg.state.phase !== 'strategy') {
            clearAiRogerTimer();
          }

          const saved = loadSavedSession();
          if (saved && msg.state.yourRole && saved.roomCode === msg.state.roomCode) {
            if (saved.role !== msg.state.yourRole) {
              saveSession({ ...saved, role: msg.state.yourRole });
            }
          }

          // 1. Detect newly placed slot (mid-round via slots diff, or 8th-die via gears/flaps/brakes diff)
          let newlyPlacedSlot: SlotId | null = null;
          if (prevAudio && prevAudio.roomCode === msg.state.roomCode) {
            if (prevAudio.round === msg.state.round) {
              for (const key of Object.keys(msg.state.slots) as SlotId[]) {
                if (msg.state.slots[key] && !prevAudio.slots[key]) {
                  newlyPlacedSlot = key;
                  break;
                }
              }
            } else {
              if (msg.state.gears.some((g, i) => g && !prevAudio.gears[i])) {
                newlyPlacedSlot = 'gear_1';
              } else if (msg.state.flaps.some((f, i) => f && !prevAudio.flaps[i])) {
                newlyPlacedSlot = 'flap_1';
              } else if (msg.state.brakes.some((b, i) => b && !prevAudio.brakes[i])) {
                newlyPlacedSlot = 'brake_1';
              }
            }
          }

          // 2. Check incoming/outgoing chat message for pre-synthesized VHF tactical callouts
          let playedChatVoice = false;
          if (
            prevAudio &&
            prevAudio.roomCode === msg.state.roomCode &&
            msg.state.chat.length > prevAudio.chat.length
          ) {
            const latestChat = msg.state.chat[msg.state.chat.length - 1];
            const matchedClip = latestChat ? matchChatRadioClip(latestChat.text) : null;
            if (matchedClip) {
              soundEngine.playRadioVoice(matchedClip);
              playedChatVoice = true;

              // In Solo AI mode, have AI Co-Pilot reply "副驾收到，配合执行，完毕。" once per round
              const roundKey = `${msg.state.roomCode}_${msg.state.round}`;
              if (
                msg.state.aiEnabled &&
                msg.state.phase === 'strategy' &&
                msg.state.yourRole &&
                latestChat.sender === msg.state.yourRole &&
                aiRogerRoundKeyRef.current !== roundKey
              ) {
                aiRogerRoundKeyRef.current = roundKey;
                clearAiRogerTimer();
                const aiRole: Role = msg.state.yourRole === 'pilot' ? 'copilot' : 'pilot';
                const aiName =
                  msg.state.players[aiRole]?.name ||
                  (aiRole === 'copilot' ? 'AI 副机长' : 'AI 机长');
                const targetRoomCode = msg.state.roomCode;
                const targetRound = msg.state.round;

                aiRogerTimerRef.current = window.setTimeout(() => {
                  aiRogerTimerRef.current = null;
                  const current = prevAudioStateRef.current;
                  if (
                    !current ||
                    current.roomCode !== targetRoomCode ||
                    current.round !== targetRound ||
                    current.phase !== 'strategy'
                  ) {
                    return;
                  }
                  soundEngine.playRadioVoice('copilot-roger');
                  const replyMsg: ChatMessage = {
                    id: `local_ai_roger_${targetRoomCode}_${targetRound}_${Date.now()}`,
                    sender: aiRole,
                    senderName: aiName,
                    text: '副驾收到，配合执行，完毕。',
                    timestamp: Date.now(),
                  };
                  setGameState((curr) => {
                    if (!curr || curr.roomCode !== targetRoomCode) return curr;
                    return { ...curr, chat: [...curr.chat, replyMsg] };
                  });
                }, 1850);
              }
            }
          }

          // 3. Play Foley & SoundCues cleanly without redundant overlap
          if (newlyPlacedSlot) {
            soundEngine.playSlotAction(newlyPlacedSlot, {
              radioCleared: msg.soundCue === 'radio_clear',
            });
            if (
              msg.soundCue &&
              msg.soundCue !== 'place_die' &&
              msg.soundCue !== 'switch_click' &&
              msg.soundCue !== 'radio_clear' &&
              msg.soundCue !== 'coffee_gain'
            ) {
              soundEngine.play(msg.soundCue);
            }
          } else if (msg.soundCue && !(msg.soundCue === 'chat' && playedChatVoice)) {
            soundEngine.play(msg.soundCue);
          }

          // 4. Key Flight Event VHF Radio Voice Announcements
          const sameRoomPrev =
            prevAudio && prevAudio.roomCode === msg.state.roomCode ? prevAudio : null;
          const prevTrafficTotal = sameRoomPrev
            ? sameRoomPrev.approachTraffic.reduce((a, b) => a + b, 0)
            : null;
          const nextTrafficTotal = msg.state.approachTraffic.reduce((a, b) => a + b, 0);

          if (msg.state.phase === 'won' && sameRoomPrev?.phase !== 'won') {
            soundEngine.playRadioVoice('atc-touchdown', 780);
          } else if (
            msg.soundCue === 'axis_warn' &&
            Math.abs(msg.state.axis) >= 2 &&
            msg.state.phase === 'placement'
          ) {
            soundEngine.playRadioVoice('gpws-bank', 420);
          } else if (
            msg.soundCue === 'radio_clear' &&
            prevTrafficTotal !== null &&
            nextTrafficTotal < prevTrafficTotal
          ) {
            soundEngine.playRadioVoice('atc-traffic-clear', 240);
          } else if (
            msg.state.round === 1 &&
            msg.state.phase === 'placement' &&
            sameRoomPrev?.phase === 'strategy'
          ) {
            soundEngine.playRadioVoice('crew-silence', 460);
          } else if (
            msg.state.round === 1 &&
            msg.state.phase === 'strategy' &&
            (!sameRoomPrev ||
              sameRoomPrev.phase === 'lobby' ||
              sameRoomPrev.phase === 'won' ||
              sameRoomPrev.phase === 'lost')
          ) {
            soundEngine.playRadioVoice('atc-approach', 350);
            soundEngine.preloadRadioClips([
              'callout-clear',
              'callout-axis',
              'callout-gear',
              'callout-brake',
              'copilot-roger',
              'crew-silence',
            ]);
          }

          if (msg.soundCue) {
            cueSeqRef.current += 1;
            setLastSoundCue({ cue: msg.soundCue, seq: cueSeqRef.current });
          }
          break;
        }

        case 'error': {
          const saved = loadSavedSession();
          if (
            saved &&
            (msg.message.includes('不存在') ||
              msg.message.includes('not found') ||
              msg.message.includes('已满') ||
              msg.message.includes('离线'))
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

    const transport = new GameTransport({
      onMessage: handleServerMessage,
      onStatusChange: (nextStatus, detailZh) => {
        setStatus(nextStatus);
        if (detailZh) {
          setStatusDetailZh(detailZh);
        }
      },
      onModeChange: (mode) => {
        setTransportMode(mode);
      },
      onReady: (mode) => {
        setTransportMode(mode);
        if (restoredOnceRef.current) return;
        restoredOnceRef.current = true;

        // Auto-restore tab session on reload (always for WS; for P2P only if Guest reconnecting to live Host)
        const saved = loadSavedSession();
        if (saved) {
          if (mode === 'ws' || (mode === 'p2p' && !saved.isP2PHost)) {
            transport.send({
              type: 'join_room',
              roomCode: saved.roomCode,
              playerName: saved.playerName,
              preferredRole: saved.role,
              reconnectToken: saved.reconnectToken,
            });
          } else {
            // Stale local P2P host session cannot survive page reload
            saveSession(null);
          }
        }
      },
    });

    transportRef.current = transport;
    void transport.connect();

    return () => {
      clearAiRogerTimer();
      soundEngine.stopRadioVoice();
      if (errorTimerRef.current !== null) {
        window.clearTimeout(errorTimerRef.current);
      }
      transport.disconnect();
      transportRef.current = null;
    };
  }, [showError, clearAiRogerTimer]);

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
    clearAiRogerTimer();
    soundEngine.stopRadioVoice();
    aiRogerRoundKeyRef.current = null;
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
  }, [sendRaw, clearAiRogerTimer]);

  return {
    status,
    statusDetailZh,
    transportMode,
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
