import { chooseAIMove, chooseAIReroll } from '../../../shared/ai';
import { DEFAULT_SCENARIO_ID, findScenarioById } from '../../../shared/airports';
import {
  ALL_SLOTS,
  createInitialGameState,
  initiateReroll,
  markReadyForRoll,
  placeDie,
  sanitizeStateForRole,
  startGame,
  submitRerollSelection,
} from '../../../shared/engine';
import type {
  ClientGameState,
  ClientMessage,
  ClientMeta,
  GamePhase,
  GameState,
  Role,
  RoomSummary,
  ServerMessage,
  SlotId,
  SoundCue,
} from '../../../shared/types';

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Excludes I and O
const CODE_DIGITS = '23456789'; // Excludes 0 and 1
const MAX_PLAYER_NAME_LEN = 20;
const MAX_CHAT_TEXT_LEN = 300;
const MAX_CHAT_HISTORY = 100;
const VALID_SLOTS = new Set<string>(ALL_SLOTS);

export type ServerMessageSink = (message: ServerMessage) => void;

export interface LocalHostEngineOptions {
  /** Delay before AI partner places a die (ms). Default: 650. */
  aiMoveDelayMs?: number;
  /** Optional RNG returning [0, 1) for rolling dice. Defaults to Web Crypto CSPRNG. */
  rng?: () => number;
  /** Optional custom 4-char room code generator. */
  roomCodeGenerator?: () => string;
}

export interface HandleMessageOptions {
  /** Force a specific 4-char room code when handling `create_room` (e.g. pre-claimed PeerJS ID). */
  forcedRoomCode?: string;
}

interface Seat {
  name: string;
  isAI: boolean;
  connected: boolean;
  reconnectToken: string;
  clientId: string | null;
}

interface LocalRoom {
  code: string;
  state: GameState;
  seats: Record<Role, Seat | null>;
  aiEnabled: boolean;
  aiRole: Role | null;
  version: number;
  aiTimer: ReturnType<typeof setTimeout> | null;
}

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const gCrypto = globalThis.crypto;
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let value = 0;
    do {
      gCrypto.getRandomValues(arr);
      value = arr[0];
    } while (value >= limit);
    return value % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function defaultBrowserCryptoRng(): number {
  return (secureRandomInt(6) + 0.5) / 6;
}

export function generateAirportRoomCode(): string {
  const l1 = CODE_LETTERS[secureRandomInt(CODE_LETTERS.length)];
  const l2 = CODE_LETTERS[secureRandomInt(CODE_LETTERS.length)];
  const l3 = CODE_LETTERS[secureRandomInt(CODE_LETTERS.length)];
  const d1 = CODE_DIGITS[secureRandomInt(CODE_DIGITS.length)];
  return `${l1}${l2}${l3}${d1}`;
}

function generateReconnectToken(): string {
  const gCrypto = globalThis.crypto;
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    gCrypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}_${Math.random().toString(16).slice(2)}_${Math.random()
    .toString(16)
    .slice(2)}`;
}

function otherRole(role: Role): Role {
  return role === 'pilot' ? 'copilot' : 'pilot';
}

function isRole(value: unknown): value is Role {
  return value === 'pilot' || value === 'copilot';
}

function defaultRoleName(role: Role): string {
  return role === 'pilot' ? '机长' : '副机长';
}

function sanitizePlayerName(raw: unknown, role: Role): string {
  if (typeof raw !== 'string') return defaultRoleName(role);
  const trimmed = raw.trim().slice(0, MAX_PLAYER_NAME_LEN);
  return trimmed.length > 0 ? trimmed : defaultRoleName(role);
}

function createAISeat(role: Role): Seat {
  return {
    name: role === 'pilot' ? 'AI 机长' : 'AI 副机长',
    isAI: true,
    connected: true,
    reconnectToken: '',
    clientId: null,
  };
}

/**
 * In-browser authoritative Sky Team room controller.
 * Implements the exact same `ClientMessage` / `ServerMessage` protocol as `server/roomManager.ts`:
 * - Solo vs AI (100% local, zero network needed)
 * - Serverless WebRTC P2P Host (sanitizes state per role BEFORE sending to remote Guest)
 */
export class LocalHostEngine {
  private readonly sinks = new Map<string, ServerMessageSink>();
  private readonly clientRoles = new Map<string, Role>();
  private readonly aiMoveDelayMs: number;
  private readonly rng: () => number;
  private readonly roomCodeGenerator: () => string;
  private room: LocalRoom | null = null;
  private chatSeq = 0;

  constructor(options: LocalHostEngineOptions = {}) {
    this.aiMoveDelayMs = options.aiMoveDelayMs ?? 650;
    this.rng = options.rng ?? defaultBrowserCryptoRng;
    this.roomCodeGenerator = options.roomCodeGenerator ?? generateAirportRoomCode;
  }

  public registerClient(clientId: string, sink: ServerMessageSink): void {
    this.sinks.set(clientId, sink);
  }

  public unregisterClient(clientId: string): void {
    this.sinks.delete(clientId);
  }

  public getRoomCode(): string | null {
    return this.room?.code ?? null;
  }

  public getPhase(): GamePhase | null {
    return this.room?.state.phase ?? null;
  }

  public isAIEnabled(): boolean {
    return this.room?.aiEnabled ?? false;
  }

  public getRoomSummary(): RoomSummary {
    if (!this.room) {
      return { exists: false };
    }
    const openRoles: Role[] = [];
    if (this.room.state.phase === 'lobby') {
      if (!this.room.seats.pilot) openRoles.push('pilot');
      if (!this.room.seats.copilot) openRoles.push('copilot');
    }
    return {
      exists: true,
      roomCode: this.room.code,
      openRoles,
      scenarioId: this.room.state.scenarioId,
      phase: this.room.state.phase,
    };
  }

  public handleMessage(
    clientId: string,
    raw: unknown,
    options?: HandleMessageOptions
  ): void {
    if (
      !raw ||
      typeof raw !== 'object' ||
      typeof (raw as { type?: unknown }).type !== 'string'
    ) {
      this.emitTo(clientId, { type: 'error', message: '无效的消息格式。' });
      return;
    }

    const msg = raw as ClientMessage;

    switch (msg.type) {
      case 'create_room':
        this.handleCreateRoom(clientId, msg, options?.forcedRoomCode);
        break;
      case 'join_room':
        this.handleJoinRoom(clientId, msg);
        break;
      case 'select_role':
        this.handleSelectRole(clientId, msg.role);
        break;
      case 'select_scenario':
        this.handleSelectScenario(clientId, msg.scenarioId);
        break;
      case 'toggle_ai':
        this.handleToggleAI(clientId, msg.enabled);
        break;
      case 'start_game':
        this.handleStartGame(clientId);
        break;
      case 'chat':
        this.handleChat(clientId, msg.text);
        break;
      case 'ready_roll':
        this.handleReadyRoll(clientId);
        break;
      case 'place_die':
        this.handlePlaceDie(clientId, msg.dieId, msg.slotId, msg.coffeeDelta);
        break;
      case 'initiate_reroll':
        this.handleInitiateReroll(clientId);
        break;
      case 'confirm_reroll':
        this.handleConfirmReroll(clientId, msg.dieIds);
        break;
      case 'rematch':
        this.handleRematch(clientId, msg.scenarioId);
        break;
      case 'leave_room':
        this.handleLeaveRoom(clientId);
        break;
      default:
        this.emitTo(clientId, { type: 'error', message: '未知的指令类型。' });
        break;
    }
  }

  public handleDisconnect(clientId: string): void {
    const role = this.clientRoles.get(clientId);
    this.clientRoles.delete(clientId);
    this.sinks.delete(clientId);

    if (!role || !this.room) return;
    const seat = this.room.seats[role];
    if (!seat || seat.isAI || seat.clientId !== clientId) return;

    seat.connected = false;
    seat.clientId = null;

    this.broadcastState(this.room);
  }

  public closeRoom(reason = '房主已关闭航班房间。', excludeClientId?: string): void {
    if (!this.room) return;
    this.cancelAITimer(this.room);
    for (const role of ['pilot', 'copilot'] as const) {
      const seat = this.room.seats[role];
      if (
        seat &&
        !seat.isAI &&
        seat.clientId &&
        seat.clientId !== excludeClientId
      ) {
        this.emitTo(seat.clientId, { type: 'room_closed', reason });
      }
    }
    this.room = null;
    this.clientRoles.clear();
  }

  public dispose(): void {
    if (this.room) {
      this.cancelAITimer(this.room);
      this.room = null;
    }
    this.clientRoles.clear();
    this.sinks.clear();
  }

  // ---------------------------------------------------------------------------
  // Message Handlers
  // ---------------------------------------------------------------------------

  private handleCreateRoom(
    clientId: string,
    msg: Extract<ClientMessage, { type: 'create_room' }>,
    forcedRoomCode?: string
  ): void {
    if (!isRole(msg.role)) {
      this.emitTo(clientId, {
        type: 'error',
        message: '无效的角色选择，请选择机长或副机长。',
      });
      return;
    }

    if (this.room) {
      this.closeRoom('房主已创建新的航班房间。', clientId);
    }

    const scenario = findScenarioById(msg.scenarioId);
    const resolvedScenarioId = scenario ? scenario.id : DEFAULT_SCENARIO_ID;
    const roomCode =
      forcedRoomCode && forcedRoomCode.trim().length > 0
        ? forcedRoomCode.trim().toUpperCase()
        : this.roomCodeGenerator();
    const playerName = sanitizePlayerName(msg.playerName, msg.role);
    const reconnectToken = generateReconnectToken();

    const room: LocalRoom = {
      code: roomCode,
      state: createInitialGameState(roomCode, resolvedScenarioId),
      seats: {
        pilot: null,
        copilot: null,
      },
      aiEnabled: false,
      aiRole: null,
      version: 0,
      aiTimer: null,
    };

    room.seats[msg.role] = {
      name: playerName,
      isAI: false,
      connected: true,
      reconnectToken,
      clientId,
    };

    if (msg.vsAI === true) {
      const aiRole = otherRole(msg.role);
      room.aiEnabled = true;
      room.aiRole = aiRole;
      room.seats[aiRole] = createAISeat(aiRole);
    }

    this.room = room;
    this.clientRoles.set(clientId, msg.role);

    this.emitTo(clientId, {
      type: 'room_joined',
      roomCode,
      role: msg.role,
      reconnectToken,
      state: this.buildSanitizedState(room, msg.role),
    });
  }

  private handleJoinRoom(
    clientId: string,
    msg: Extract<ClientMessage, { type: 'join_room' }>
  ): void {
    const code =
      typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
    if (!code) {
      this.emitTo(clientId, { type: 'error', message: '请输入 4 位航班房间号。' });
      return;
    }

    if (!this.room || this.room.code !== code) {
      this.emitTo(clientId, {
        type: 'error',
        message: `航班房间 ${code} 不存在或已关闭，请检查房间号。`,
      });
      return;
    }

    const room = this.room;

    // 1. Reconnection via reconnectToken (works in ANY phase)
    if (
      typeof msg.reconnectToken === 'string' &&
      msg.reconnectToken.trim().length > 0
    ) {
      const token = msg.reconnectToken.trim();
      const matchedRole = this.findRoleByReconnectToken(room, token);
      if (matchedRole) {
        const seat = room.seats[matchedRole]!;
        if (seat.clientId && seat.clientId !== clientId) {
          this.clientRoles.delete(seat.clientId);
        }
        seat.clientId = clientId;
        seat.connected = true;
        if (!seat.name && typeof msg.playerName === 'string' && msg.playerName.trim()) {
          seat.name = sanitizePlayerName(msg.playerName, matchedRole);
        }

        this.clientRoles.set(clientId, matchedRole);

        this.emitTo(clientId, {
          type: 'room_joined',
          roomCode: room.code,
          role: matchedRole,
          reconnectToken: seat.reconnectToken,
          state: this.buildSanitizedState(room, matchedRole),
        });

        const partnerRole = otherRole(matchedRole);
        const partner = room.seats[partnerRole];
        if (partner && !partner.isAI && partner.clientId) {
          this.emitTo(partner.clientId, {
            type: 'state_update',
            state: this.buildSanitizedState(room, partnerRole),
          });
        }
        return;
      }

      if (room.state.phase !== 'lobby') {
        this.emitTo(clientId, {
          type: 'error',
          message: '重连令牌无效，且该航班已经起飞。',
        });
        return;
      }
    }

    // 2. Normal join (only permitted in lobby)
    if (room.state.phase !== 'lobby') {
      this.emitTo(clientId, {
        type: 'error',
        message: '该航班已经起飞，无法中途加入。',
      });
      return;
    }

    const assignedRole = this.pickJoinRoleInLobby(room, msg.preferredRole);
    if (!assignedRole) {
      this.emitTo(clientId, {
        type: 'error',
        message: '该房间已满员（机长与副机长均已就位）。',
      });
      return;
    }

    // Replace AI seat cleanly if a real friend joins an AI lobby
    if (room.seats[assignedRole]?.isAI) {
      room.aiEnabled = false;
      room.aiRole = null;
    }

    const reconnectToken = generateReconnectToken();
    const playerName = sanitizePlayerName(msg.playerName, assignedRole);
    room.seats[assignedRole] = {
      name: playerName,
      isAI: false,
      connected: true,
      reconnectToken,
      clientId,
    };

    this.clientRoles.set(clientId, assignedRole);

    this.emitTo(clientId, {
      type: 'room_joined',
      roomCode: room.code,
      role: assignedRole,
      reconnectToken,
      state: this.buildSanitizedState(room, assignedRole),
    });

    const partnerRole = otherRole(assignedRole);
    const partner = room.seats[partnerRole];
    if (partner && !partner.isAI && partner.clientId) {
      this.emitTo(partner.clientId, {
        type: 'state_update',
        state: this.buildSanitizedState(room, partnerRole),
        soundCue: 'switch_click',
      });
    }
  }

  private handleSelectRole(clientId: string, targetRole: unknown): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'lobby') {
      this.emitTo(clientId, { type: 'error', message: '航行开始后无法切换角色。' });
      return;
    }
    if (!isRole(targetRole)) {
      this.emitTo(clientId, { type: 'error', message: '无效的角色选择。' });
      return;
    }
    if (targetRole === callerRole) {
      this.emitTo(clientId, {
        type: 'state_update',
        state: this.buildSanitizedState(room, callerRole),
      });
      return;
    }

    const callerSeat = room.seats[callerRole];
    const targetSeat = room.seats[targetRole];
    if (!callerSeat) return;

    if (!targetSeat) {
      room.seats[targetRole] = callerSeat;
      room.seats[callerRole] = null;
      this.clientRoles.set(clientId, targetRole);
    } else if (targetSeat.isAI) {
      room.seats[targetRole] = callerSeat;
      room.aiRole = callerRole;
      room.seats[callerRole] = createAISeat(callerRole);
      this.clientRoles.set(clientId, targetRole);
    } else {
      room.seats[targetRole] = callerSeat;
      room.seats[callerRole] = targetSeat;
      this.clientRoles.set(clientId, targetRole);
      if (targetSeat.clientId) {
        this.clientRoles.set(targetSeat.clientId, callerRole);
      }
    }

    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleSelectScenario(clientId: string, scenarioId: unknown): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room } = ctx;

    if (room.state.phase !== 'lobby') {
      this.emitTo(clientId, {
        type: 'error',
        message: '仅可在大厅阶段切换机场航线。',
      });
      return;
    }
    if (typeof scenarioId !== 'string') {
      this.emitTo(clientId, { type: 'error', message: '无效的机场航线。' });
      return;
    }
    const scenario = findScenarioById(scenarioId);
    if (!scenario) {
      this.emitTo(clientId, {
        type: 'error',
        message: `未找到机场航线：${scenarioId}`,
      });
      return;
    }

    const preservedChat = room.state.chat;
    room.state = createInitialGameState(room.code, scenario.id);
    room.state.chat = preservedChat;
    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleToggleAI(clientId: string, enabled: unknown): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'lobby') {
      this.emitTo(clientId, {
        type: 'error',
        message: '航行开始后无法切换 AI 搭档。',
      });
      return;
    }
    if (typeof enabled !== 'boolean') {
      this.emitTo(clientId, { type: 'error', message: '无效的 AI 开关参数。' });
      return;
    }

    const partnerRole = otherRole(callerRole);
    if (enabled) {
      const partnerSeat = room.seats[partnerRole];
      if (partnerSeat && !partnerSeat.isAI) {
        this.emitTo(clientId, {
          type: 'error',
          message: '对方席位已有真实玩家，无法启用 AI 搭档。',
        });
        return;
      }
      room.aiEnabled = true;
      room.aiRole = partnerRole;
      room.seats[partnerRole] = createAISeat(partnerRole);
    } else {
      if (room.aiRole && room.seats[room.aiRole]?.isAI) {
        room.seats[room.aiRole] = null;
      }
      room.aiEnabled = false;
      room.aiRole = null;
    }

    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleStartGame(clientId: string): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room } = ctx;

    if (room.state.phase !== 'lobby') {
      this.emitTo(clientId, { type: 'error', message: '航班已经起飞。' });
      return;
    }
    if (!room.seats.pilot || !room.seats.copilot) {
      this.emitTo(clientId, {
        type: 'error',
        message: '需要机长与副机长均就位（或启用 AI 搭档）才能起飞！',
      });
      return;
    }

    this.cancelAITimer(room);
    room.state = startGame(room.state);
    this.autoReadyAIIfInStrategy(room);
    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleChat(clientId: string, text: unknown): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room, role: callerRole, seat } = ctx;

    if (
      room.state.phase === 'placement' ||
      room.state.phase === 'rerolling' ||
      room.state.phase === 'round_end'
    ) {
      this.emitTo(clientId, {
        type: 'error',
        message: '静默驾驶舱阶段禁止通话！',
      });
      return;
    }

    if (typeof text !== 'string') {
      this.emitTo(clientId, { type: 'error', message: '消息内容无效。' });
      return;
    }

    const trimmed = text.trim().slice(0, MAX_CHAT_TEXT_LEN);
    if (!trimmed) {
      this.emitTo(clientId, { type: 'error', message: '消息内容不能为空。' });
      return;
    }

    this.pushChatMessage(room, callerRole, seat.name, trimmed);
    this.broadcastState(room, 'chat');
  }

  private handleReadyRoll(clientId: string): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'strategy') {
      this.emitTo(clientId, {
        type: 'error',
        message: '仅可在战略沟通阶段点击准备掷骰。',
      });
      return;
    }

    this.autoReadyAIIfInStrategy(room);

    try {
      const { state: nextState, rolled } = markReadyForRoll(
        room.state,
        callerRole,
        this.rng
      );
      room.state = nextState;
      room.version += 1;
      this.broadcastState(room, rolled ? 'dice_roll' : 'switch_click');

      if (rolled) {
        this.scheduleAITurnIfNeeded(room);
      }
    } catch (err) {
      this.emitTo(clientId, {
        type: 'error',
        message: err instanceof Error ? err.message : '准备掷骰失败。',
      });
    }
  }

  private handlePlaceDie(
    clientId: string,
    dieId: unknown,
    slotId: unknown,
    coffeeDelta: unknown
  ): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'placement') {
      this.emitTo(clientId, { type: 'error', message: '当前不在放置骰子阶段。' });
      return;
    }
    if (room.state.currentTurn !== callerRole) {
      this.emitTo(clientId, { type: 'error', message: '现在轮到对方行动，请等待。' });
      return;
    }
    if (typeof dieId !== 'string' || !dieId) {
      this.emitTo(clientId, { type: 'error', message: '所选骰子无效。' });
      return;
    }
    if (typeof slotId !== 'string' || !VALID_SLOTS.has(slotId)) {
      this.emitTo(clientId, { type: 'error', message: '无效的操作槽位。' });
      return;
    }
    const resolvedDelta = coffeeDelta === undefined ? 0 : coffeeDelta;
    if (typeof resolvedDelta !== 'number' || !Number.isInteger(resolvedDelta)) {
      this.emitTo(clientId, { type: 'error', message: '咖啡点数调整必须为整数。' });
      return;
    }

    try {
      const result = placeDie(
        room.state,
        callerRole,
        dieId,
        slotId as SlotId,
        resolvedDelta
      );
      this.cancelAITimer(room);
      room.state = result.state;
      this.autoReadyAIIfInStrategy(room);
      room.version += 1;
      this.broadcastState(room, result.soundCue);
      this.scheduleAITurnIfNeeded(room);
    } catch (err) {
      this.emitTo(clientId, {
        type: 'error',
        message: err instanceof Error ? err.message : '放置骰子失败。',
      });
    }
  }

  private handleInitiateReroll(clientId: string): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'placement') {
      this.emitTo(clientId, {
        type: 'error',
        message: '仅可在静默放置阶段使用重掷标记。',
      });
      return;
    }

    try {
      const nextState = initiateReroll(room.state, callerRole);
      this.cancelAITimer(room);
      room.state = nextState;

      if (room.aiEnabled && room.aiRole) {
        const aiDieIds = chooseAIReroll(room.state, room.aiRole);
        const aiRes = submitRerollSelection(
          room.state,
          room.aiRole,
          aiDieIds,
          this.rng
        );
        room.state = aiRes.state;
      }

      room.version += 1;
      this.broadcastState(room, 'switch_click');
    } catch (err) {
      this.emitTo(clientId, {
        type: 'error',
        message: err instanceof Error ? err.message : '无法启动重掷。',
      });
    }
  }

  private handleConfirmReroll(clientId: string, dieIds: unknown): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'rerolling') {
      this.emitTo(clientId, { type: 'error', message: '当前不在重掷选择阶段。' });
      return;
    }
    if (!Array.isArray(dieIds) || !dieIds.every((id) => typeof id === 'string')) {
      this.emitTo(clientId, { type: 'error', message: '重掷骰子列表格式无效。' });
      return;
    }

    try {
      let { state: nextState, completed } = submitRerollSelection(
        room.state,
        callerRole,
        dieIds,
        this.rng
      );

      if (
        !completed &&
        room.aiEnabled &&
        room.aiRole &&
        nextState.rerollSelection[room.aiRole] === null
      ) {
        const aiDieIds = chooseAIReroll(nextState, room.aiRole);
        const aiRes = submitRerollSelection(
          nextState,
          room.aiRole,
          aiDieIds,
          this.rng
        );
        nextState = aiRes.state;
        completed = aiRes.completed;
      }

      room.state = nextState;
      room.version += 1;
      this.broadcastState(room, completed ? 'reroll' : 'switch_click');

      if (completed) {
        this.scheduleAITurnIfNeeded(room);
      }
    } catch (err) {
      this.emitTo(clientId, {
        type: 'error',
        message: err instanceof Error ? err.message : '确认重掷失败。',
      });
    }
  }

  private handleRematch(clientId: string, scenarioId: unknown): void {
    const ctx = this.requireContext(clientId);
    if (!ctx) return;
    const { room } = ctx;

    if (room.state.phase !== 'won' && room.state.phase !== 'lost') {
      this.emitTo(clientId, {
        type: 'error',
        message: '当前航次尚未结束，无法再来一局。',
      });
      return;
    }

    let nextScenarioId = room.state.scenarioId;
    if (scenarioId !== undefined) {
      if (typeof scenarioId !== 'string') {
        this.emitTo(clientId, { type: 'error', message: '无效的机场航线。' });
        return;
      }
      const found = findScenarioById(scenarioId);
      if (!found) {
        this.emitTo(clientId, {
          type: 'error',
          message: `未找到机场航线：${scenarioId}`,
        });
        return;
      }
      nextScenarioId = found.id;
    }

    this.cancelAITimer(room);

    if (!room.seats.pilot || !room.seats.copilot) {
      const preservedChat = room.state.chat;
      room.state = createInitialGameState(room.code, nextScenarioId);
      room.state.chat = preservedChat;
    } else {
      room.state = startGame(room.state, nextScenarioId);
      this.autoReadyAIIfInStrategy(room);
    }

    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleLeaveRoom(clientId: string): void {
    const role = this.clientRoles.get(clientId);
    if (!role) return;
    this.clientRoles.delete(clientId);

    const room = this.room;
    if (!room) return;

    const leavingSeat = room.seats[role];
    const leavingName = leavingSeat?.name ?? defaultRoleName(role);
    if (leavingSeat && !leavingSeat.isAI && leavingSeat.clientId === clientId) {
      room.seats[role] = null;
    }

    this.cancelAITimer(room);

    if (this.countHumanSeats(room) === 0) {
      this.room = null;
      this.clientRoles.clear();
      return;
    }

    if (
      room.state.phase === 'strategy' ||
      room.state.phase === 'placement' ||
      room.state.phase === 'rerolling' ||
      room.state.phase === 'round_end'
    ) {
      const preservedChat = room.state.chat;
      room.state = createInitialGameState(room.code, room.state.scenarioId);
      room.state.chat = preservedChat;
      this.pushChatMessage(
        room,
        'system',
        '系统',
        `${leavingName} 已离开驾驶舱，航班已返回大厅。`
      );
    } else {
      this.pushChatMessage(room, 'system', '系统', `${leavingName} 已离开房间。`);
    }

    room.version += 1;
    this.broadcastState(room);
  }

  // ---------------------------------------------------------------------------
  // AI Scheduling
  // ---------------------------------------------------------------------------

  private autoReadyAIIfInStrategy(room: LocalRoom): void {
    if (room.state.phase === 'strategy' && room.aiEnabled && room.aiRole) {
      room.state.readyForRoll[room.aiRole] = true;
    }
  }

  private scheduleAITurnIfNeeded(room: LocalRoom): void {
    if (
      !room.aiEnabled ||
      !room.aiRole ||
      room.state.phase !== 'placement' ||
      room.state.currentTurn !== room.aiRole
    ) {
      return;
    }

    this.cancelAITimer(room);
    const expectedVersion = room.version;
    const expectedRole = room.aiRole;

    room.aiTimer = setTimeout(() => {
      if (!this.room || this.room !== room) return;
      room.aiTimer = null;

      if (
        room.version !== expectedVersion ||
        !room.aiEnabled ||
        room.aiRole !== expectedRole ||
        room.state.phase !== 'placement' ||
        room.state.currentTurn !== expectedRole
      ) {
        return;
      }

      try {
        const move = chooseAIMove(room.state, expectedRole);
        const result = placeDie(
          room.state,
          expectedRole,
          move.dieId,
          move.slotId,
          move.coffeeDelta
        );
        room.state = result.state;
        this.autoReadyAIIfInStrategy(room);
        room.version += 1;
        this.broadcastState(room, result.soundCue);
        this.scheduleAITurnIfNeeded(room);
      } catch (err) {
        console.error(`[LocalHost ${room.code}] AI move failed:`, err);
      }
    }, this.aiMoveDelayMs);
  }

  private cancelAITimer(room: LocalRoom): void {
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private requireContext(
    clientId: string
  ): { room: LocalRoom; role: Role; seat: Seat } | null {
    const role = this.clientRoles.get(clientId);
    if (!role || !this.room) {
      this.emitTo(clientId, { type: 'error', message: '您尚未加入任何航班房间。' });
      return null;
    }
    const seat = this.room.seats[role];
    if (!seat || seat.isAI || seat.clientId !== clientId) {
      this.clientRoles.delete(clientId);
      this.emitTo(clientId, {
        type: 'error',
        message: '当前连接已失效，请重新加入房间。',
      });
      return null;
    }
    return { room: this.room, role, seat };
  }

  private buildClientMeta(room: LocalRoom): ClientMeta {
    return {
      players: {
        pilot: room.seats.pilot
          ? {
              name: room.seats.pilot.name,
              connected: room.seats.pilot.connected,
              isAI: room.seats.pilot.isAI,
            }
          : null,
        copilot: room.seats.copilot
          ? {
              name: room.seats.copilot.name,
              connected: room.seats.copilot.connected,
              isAI: room.seats.copilot.isAI,
            }
          : null,
      },
      aiEnabled: room.aiEnabled,
      aiRole: room.aiRole,
    };
  }

  private buildSanitizedState(
    room: LocalRoom,
    viewerRole: Role | null
  ): ClientGameState {
    return sanitizeStateForRole(
      room.state,
      viewerRole,
      this.buildClientMeta(room)
    );
  }

  private emitTo(clientId: string, message: ServerMessage): void {
    const sink = this.sinks.get(clientId);
    if (sink) {
      sink(message);
    }
  }

  private broadcastState(room: LocalRoom, soundCue?: SoundCue): void {
    for (const role of ['pilot', 'copilot'] as const) {
      const seat = room.seats[role];
      if (seat && !seat.isAI && seat.clientId) {
        this.emitTo(seat.clientId, {
          type: 'state_update',
          state: this.buildSanitizedState(room, role),
          ...(soundCue ? { soundCue } : {}),
        });
      }
    }
  }

  private pushChatMessage(
    room: LocalRoom,
    sender: Role | 'system',
    senderName: string,
    text: string
  ): void {
    this.chatSeq += 1;
    room.state.chat.push({
      id: `chat_${Date.now()}_${this.chatSeq}`,
      sender,
      senderName,
      text,
      timestamp: Date.now(),
    });
    if (room.state.chat.length > MAX_CHAT_HISTORY) {
      room.state.chat = room.state.chat.slice(-MAX_CHAT_HISTORY);
    }
  }

  private findRoleByReconnectToken(room: LocalRoom, token: string): Role | null {
    for (const role of ['pilot', 'copilot'] as const) {
      const seat = room.seats[role];
      if (seat && !seat.isAI && seat.reconnectToken === token) {
        return role;
      }
    }
    return null;
  }

  private pickJoinRoleInLobby(
    room: LocalRoom,
    preferredRole: unknown
  ): Role | null {
    const isJoinable = (role: Role) => {
      const seat = room.seats[role];
      return !seat || seat.isAI;
    };

    if (isRole(preferredRole) && isJoinable(preferredRole)) {
      return preferredRole;
    }
    if (!room.seats.copilot) return 'copilot';
    if (!room.seats.pilot) return 'pilot';
    if (room.seats.copilot.isAI) return 'copilot';
    if (room.seats.pilot.isAI) return 'pilot';
    return null;
  }

  private countHumanSeats(room: LocalRoom): number {
    let count = 0;
    if (room.seats.pilot && !room.seats.pilot.isAI) count += 1;
    if (room.seats.copilot && !room.seats.copilot.isAI) count += 1;
    return count;
  }
}
