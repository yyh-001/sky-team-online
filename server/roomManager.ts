import crypto from 'node:crypto';
import { WebSocket } from 'ws';
import { chooseAIMove, chooseAIReroll } from '../shared/ai';
import { DEFAULT_SCENARIO_ID, findScenarioById } from '../shared/airports';
import {
  ALL_SLOTS,
  createInitialGameState,
  initiateReroll,
  markReadyForRoll,
  placeDie,
  sanitizeStateForRole,
  startGame,
  submitRerollSelection,
} from '../shared/engine';
import type {
  ClientMessage,
  ClientMeta,
  GameState,
  Role,
  RoomSummary,
  ServerMessage,
  SlotId,
  SoundCue,
} from '../shared/types';

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Excludes I and O
const CODE_DIGITS = '23456789'; // Excludes 0 and 1
const MAX_PLAYER_NAME_LEN = 20;
const MAX_CHAT_TEXT_LEN = 300;
const MAX_CHAT_HISTORY = 100;
const VALID_SLOTS = new Set<string>(ALL_SLOTS);

export interface RoomManagerOptions {
  /** Delay before AI partner places a die (ms). Default: 650. */
  aiMoveDelayMs?: number;
  /** Grace period before deleting a room with 0 connected human players (ms). Default: 60000. */
  emptyRoomGraceMs?: number;
  /** Optional RNG returning [0, 1) for rolling dice. Defaults to CSPRNG. */
  rng?: () => number;
}

interface Seat {
  name: string;
  isAI: boolean;
  connected: boolean;
  reconnectToken: string;
  ws: WebSocket | null;
}

interface Room {
  code: string;
  state: GameState;
  seats: Record<Role, Seat | null>;
  aiEnabled: boolean;
  aiRole: Role | null;
  version: number;
  aiTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
}

interface ClientBinding {
  roomCode: string;
  role: Role;
}

function defaultCryptoRng(): number {
  // Uniform integer 0..5 shifted to center of each 1/6 bucket to avoid float rounding edge cases
  return (crypto.randomInt(0, 6) + 0.5) / 6;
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
    ws: null,
  };
}

function generateReconnectToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

function send(ws: WebSocket | null, message: ServerMessage): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly clientMap = new Map<WebSocket, ClientBinding>();
  private readonly aiMoveDelayMs: number;
  private readonly emptyRoomGraceMs: number;
  private readonly rng: () => number;
  private chatSeq = 0;

  constructor(options: RoomManagerOptions = {}) {
    this.aiMoveDelayMs = options.aiMoveDelayMs ?? 650;
    this.emptyRoomGraceMs = options.emptyRoomGraceMs ?? 60_000;
    this.rng = options.rng ?? defaultCryptoRng;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoomSummary(rawCode: string): RoomSummary {
    const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
    const room = this.rooms.get(code);
    if (!room) {
      return { exists: false };
    }

    const openRoles: Role[] = [];
    if (room.state.phase === 'lobby') {
      if (!room.seats.pilot) openRoles.push('pilot');
      if (!room.seats.copilot) openRoles.push('copilot');
    }

    return {
      exists: true,
      roomCode: room.code,
      openRoles,
      scenarioId: room.state.scenarioId,
      phase: room.state.phase,
    };
  }

  public handleMessage(ws: WebSocket, raw: unknown): void {
    if (!raw || typeof raw !== 'object' || typeof (raw as { type?: unknown }).type !== 'string') {
      send(ws, { type: 'error', message: '无效的消息格式。' });
      return;
    }

    const msg = raw as ClientMessage;

    switch (msg.type) {
      case 'create_room':
        this.handleCreateRoom(ws, msg);
        break;
      case 'join_room':
        this.handleJoinRoom(ws, msg);
        break;
      case 'select_role':
        this.handleSelectRole(ws, msg.role);
        break;
      case 'select_scenario':
        this.handleSelectScenario(ws, msg.scenarioId);
        break;
      case 'toggle_ai':
        this.handleToggleAI(ws, msg.enabled);
        break;
      case 'start_game':
        this.handleStartGame(ws);
        break;
      case 'chat':
        this.handleChat(ws, msg.text);
        break;
      case 'ready_roll':
        this.handleReadyRoll(ws);
        break;
      case 'place_die':
        this.handlePlaceDie(ws, msg.dieId, msg.slotId, msg.coffeeDelta);
        break;
      case 'initiate_reroll':
        this.handleInitiateReroll(ws);
        break;
      case 'confirm_reroll':
        this.handleConfirmReroll(ws, msg.dieIds);
        break;
      case 'rematch':
        this.handleRematch(ws, msg.scenarioId);
        break;
      case 'leave_room':
        this.handleLeaveRoom(ws);
        break;
      default:
        send(ws, { type: 'error', message: '未知的指令类型。' });
        break;
    }
  }

  public handleDisconnect(ws: WebSocket): void {
    const binding = this.clientMap.get(ws);
    if (!binding) return;
    this.clientMap.delete(ws);

    const room = this.rooms.get(binding.roomCode);
    if (!room) return;

    const seat = room.seats[binding.role];
    if (!seat || seat.isAI || seat.ws !== ws) return;

    seat.connected = false;
    seat.ws = null;

    this.broadcastState(room);

    if (this.countConnectedHumans(room) === 0) {
      this.scheduleEmptyCleanup(room);
    }
  }

  public shutdown(): void {
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
      for (const role of ['pilot', 'copilot'] as const) {
        const seat = room.seats[role];
        if (seat && !seat.isAI && seat.ws) {
          send(seat.ws, { type: 'room_closed', reason: '服务器正在关闭。' });
        }
      }
    }
    this.rooms.clear();
    this.clientMap.clear();
  }

  // ---------------------------------------------------------------------------
  // Message Handlers
  // ---------------------------------------------------------------------------

  private handleCreateRoom(
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: 'create_room' }>
  ): void {
    if (!isRole(msg.role)) {
      send(ws, { type: 'error', message: '无效的角色选择，请选择机长或副机长。' });
      return;
    }

    // Leave any previously joined room cleanly
    if (this.clientMap.has(ws)) {
      this.handleLeaveRoom(ws);
    }

    const scenario = findScenarioById(msg.scenarioId);
    const resolvedScenarioId = scenario ? scenario.id : DEFAULT_SCENARIO_ID;
    const roomCode = this.generateUniqueRoomCode();
    const playerName = sanitizePlayerName(msg.playerName, msg.role);
    const reconnectToken = generateReconnectToken();

    const room: Room = {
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
      cleanupTimer: null,
    };

    room.seats[msg.role] = {
      name: playerName,
      isAI: false,
      connected: true,
      reconnectToken,
      ws,
    };

    if (msg.vsAI === true) {
      const aiRole = otherRole(msg.role);
      room.aiEnabled = true;
      room.aiRole = aiRole;
      room.seats[aiRole] = createAISeat(aiRole);
    }

    this.rooms.set(roomCode, room);
    this.clientMap.set(ws, { roomCode, role: msg.role });

    send(ws, {
      type: 'room_joined',
      roomCode,
      role: msg.role,
      reconnectToken,
      state: this.buildSanitizedState(room, msg.role),
    });
  }

  private handleJoinRoom(
    ws: WebSocket,
    msg: Extract<ClientMessage, { type: 'join_room' }>
  ): void {
    const code = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
    if (!code) {
      send(ws, { type: 'error', message: '请输入 4 位航班房间号。' });
      return;
    }

    const room = this.rooms.get(code);
    if (!room) {
      send(ws, { type: 'error', message: `航班房间 ${code} 不存在或已关闭，请检查房间号。` });
      return;
    }

    // 1. Check reconnectToken recovery first (works in ANY game phase)
    if (typeof msg.reconnectToken === 'string' && msg.reconnectToken.trim().length > 0) {
      const token = msg.reconnectToken.trim();
      const matchedRole = this.findRoleByReconnectToken(room, token);
      if (matchedRole) {
        const currentBinding = this.clientMap.get(ws);
        if (
          currentBinding &&
          (currentBinding.roomCode !== code || currentBinding.role !== matchedRole)
        ) {
          this.handleLeaveRoom(ws);
        }

        const seat = room.seats[matchedRole]!;
        if (seat.ws && seat.ws !== ws) {
          const oldWs = seat.ws;
          this.clientMap.delete(oldWs);
          seat.ws = null;
          try {
            oldWs.close(4000, 'Reconnected from another session');
          } catch {
            // Ignore close failure on stale socket
          }
        }

        seat.ws = ws;
        seat.connected = true;
        if (!seat.name && typeof msg.playerName === 'string' && msg.playerName.trim()) {
          seat.name = sanitizePlayerName(msg.playerName, matchedRole);
        }

        this.cancelEmptyCleanup(room);
        this.clientMap.set(ws, { roomCode: code, role: matchedRole });

        send(ws, {
          type: 'room_joined',
          roomCode: code,
          role: matchedRole,
          reconnectToken: seat.reconnectToken,
          state: this.buildSanitizedState(room, matchedRole),
        });

        // Notify the other connected seat (if any) that partner is back online
        const partner = room.seats[otherRole(matchedRole)];
        if (partner && !partner.isAI && partner.ws) {
          send(partner.ws, {
            type: 'state_update',
            state: this.buildSanitizedState(room, otherRole(matchedRole)),
          });
        }
        return;
      }

      if (room.state.phase !== 'lobby') {
        send(ws, { type: 'error', message: '重连令牌无效，且该航班已经起飞。' });
        return;
      }
    }

    // 2. Normal join (only permitted in lobby)
    if (room.state.phase !== 'lobby') {
      send(ws, { type: 'error', message: '该航班已经起飞，无法中途加入。' });
      return;
    }

    const assignedRole = this.pickJoinRoleInLobby(room, msg.preferredRole);
    if (!assignedRole) {
      send(ws, { type: 'error', message: '该房间已满员（机长与副机长均已就位）。' });
      return;
    }

    if (this.clientMap.has(ws)) {
      this.handleLeaveRoom(ws);
    }

    // If joining takes over an AI seat in lobby, disable AI partner cleanly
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
      ws,
    };

    this.cancelEmptyCleanup(room);
    this.clientMap.set(ws, { roomCode: code, role: assignedRole });

    send(ws, {
      type: 'room_joined',
      roomCode: code,
      role: assignedRole,
      reconnectToken,
      state: this.buildSanitizedState(room, assignedRole),
    });

    // Notify existing partner in the room
    const partner = room.seats[otherRole(assignedRole)];
    if (partner && !partner.isAI && partner.ws) {
      send(partner.ws, {
        type: 'state_update',
        state: this.buildSanitizedState(room, otherRole(assignedRole)),
        soundCue: 'switch_click',
      });
    }
  }

  private handleSelectRole(ws: WebSocket, targetRole: unknown): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'lobby') {
      send(ws, { type: 'error', message: '航行开始后无法切换角色。' });
      return;
    }
    if (!isRole(targetRole)) {
      send(ws, { type: 'error', message: '无效的角色选择。' });
      return;
    }
    if (targetRole === callerRole) {
      send(ws, {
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
      this.clientMap.set(ws, { roomCode: room.code, role: targetRole });
    } else if (targetSeat.isAI) {
      room.seats[targetRole] = callerSeat;
      room.aiRole = callerRole;
      room.seats[callerRole] = createAISeat(callerRole);
      this.clientMap.set(ws, { roomCode: room.code, role: targetRole });
    } else {
      // Swap two human players cleanly in lobby
      room.seats[targetRole] = callerSeat;
      room.seats[callerRole] = targetSeat;
      this.clientMap.set(ws, { roomCode: room.code, role: targetRole });
      if (targetSeat.ws) {
        this.clientMap.set(targetSeat.ws, { roomCode: room.code, role: callerRole });
      }
    }

    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleSelectScenario(ws: WebSocket, scenarioId: unknown): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room } = ctx;

    if (room.state.phase !== 'lobby') {
      send(ws, { type: 'error', message: '仅可在大厅阶段切换机场航线。' });
      return;
    }
    if (typeof scenarioId !== 'string') {
      send(ws, { type: 'error', message: '无效的机场航线。' });
      return;
    }
    const scenario = findScenarioById(scenarioId);
    if (!scenario) {
      send(ws, { type: 'error', message: `未找到机场航线：${scenarioId}` });
      return;
    }

    const preservedChat = room.state.chat;
    room.state = createInitialGameState(room.code, scenario.id);
    room.state.chat = preservedChat;
    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleToggleAI(ws: WebSocket, enabled: unknown): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'lobby') {
      send(ws, { type: 'error', message: '航行开始后无法切换 AI 搭档。' });
      return;
    }
    if (typeof enabled !== 'boolean') {
      send(ws, { type: 'error', message: '无效的 AI 开关参数。' });
      return;
    }

    const partnerRole = otherRole(callerRole);
    if (enabled) {
      const partnerSeat = room.seats[partnerRole];
      if (partnerSeat && !partnerSeat.isAI) {
        send(ws, { type: 'error', message: '对方席位已有真实玩家，无法启用 AI 搭档。' });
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

  private handleStartGame(ws: WebSocket): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room } = ctx;

    if (room.state.phase !== 'lobby') {
      send(ws, { type: 'error', message: '航班已经起飞。' });
      return;
    }
    if (!room.seats.pilot || !room.seats.copilot) {
      send(ws, { type: 'error', message: '需要机长与副机长均就位（或启用 AI 搭档）才能起飞！' });
      return;
    }

    this.cancelAITimer(room);
    room.state = startGame(room.state);
    this.autoReadyAIIfInStrategy(room);
    room.version += 1;
    this.broadcastState(room, 'switch_click');
  }

  private handleChat(ws: WebSocket, text: unknown): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room, role: callerRole, seat } = ctx;

    // Silent cockpit rule: chat forbidden during placement / rerolling / round_end
    if (
      room.state.phase === 'placement' ||
      room.state.phase === 'rerolling' ||
      room.state.phase === 'round_end'
    ) {
      send(ws, { type: 'error', message: '静默驾驶舱阶段禁止通话！' });
      return;
    }

    if (typeof text !== 'string') {
      send(ws, { type: 'error', message: '消息内容无效。' });
      return;
    }

    const trimmed = text.trim().slice(0, MAX_CHAT_TEXT_LEN);
    if (!trimmed) {
      send(ws, { type: 'error', message: '消息内容不能为空。' });
      return;
    }

    this.pushChatMessage(room, callerRole, seat.name, trimmed);
    this.broadcastState(room, 'chat');
  }

  private handleReadyRoll(ws: WebSocket): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'strategy') {
      send(ws, { type: 'error', message: '仅可在战略沟通阶段点击准备掷骰。' });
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
      send(ws, {
        type: 'error',
        message: err instanceof Error ? err.message : '准备掷骰失败。',
      });
    }
  }

  private handlePlaceDie(
    ws: WebSocket,
    dieId: unknown,
    slotId: unknown,
    coffeeDelta: unknown
  ): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'placement') {
      send(ws, { type: 'error', message: '当前不在放置骰子阶段。' });
      return;
    }
    if (room.state.currentTurn !== callerRole) {
      send(ws, { type: 'error', message: '现在轮到对方行动，请等待。' });
      return;
    }
    if (typeof dieId !== 'string' || !dieId) {
      send(ws, { type: 'error', message: '所选骰子无效。' });
      return;
    }
    if (typeof slotId !== 'string' || !VALID_SLOTS.has(slotId)) {
      send(ws, { type: 'error', message: '无效的操作槽位。' });
      return;
    }
    const resolvedDelta = coffeeDelta === undefined ? 0 : coffeeDelta;
    if (typeof resolvedDelta !== 'number' || !Number.isInteger(resolvedDelta)) {
      send(ws, { type: 'error', message: '咖啡点数调整必须为整数。' });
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
      send(ws, {
        type: 'error',
        message: err instanceof Error ? err.message : '放置骰子失败。',
      });
    }
  }

  private handleInitiateReroll(ws: WebSocket): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'placement') {
      send(ws, { type: 'error', message: '仅可在静默放置阶段使用重掷标记。' });
      return;
    }

    try {
      const nextState = initiateReroll(room.state, callerRole);
      this.cancelAITimer(room);
      room.state = nextState;

      // AI immediately submits its reroll selection so human just needs to confirm theirs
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
      send(ws, {
        type: 'error',
        message: err instanceof Error ? err.message : '无法启动重掷。',
      });
    }
  }

  private handleConfirmReroll(ws: WebSocket, dieIds: unknown): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room, role: callerRole } = ctx;

    if (room.state.phase !== 'rerolling') {
      send(ws, { type: 'error', message: '当前不在重掷选择阶段。' });
      return;
    }
    if (!Array.isArray(dieIds) || !dieIds.every((id) => typeof id === 'string')) {
      send(ws, { type: 'error', message: '重掷骰子列表格式无效。' });
      return;
    }

    try {
      let { state: nextState, completed } = submitRerollSelection(
        room.state,
        callerRole,
        dieIds,
        this.rng
      );

      // Defensive fallback in case AI selection wasn't submitted yet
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
      send(ws, {
        type: 'error',
        message: err instanceof Error ? err.message : '确认重掷失败。',
      });
    }
  }

  private handleRematch(ws: WebSocket, scenarioId: unknown): void {
    const ctx = this.requireRoomContext(ws);
    if (!ctx) return;
    const { room } = ctx;

    if (room.state.phase !== 'won' && room.state.phase !== 'lost') {
      send(ws, { type: 'error', message: '当前航次尚未结束，无法再来一局。' });
      return;
    }

    let nextScenarioId = room.state.scenarioId;
    if (scenarioId !== undefined) {
      if (typeof scenarioId !== 'string') {
        send(ws, { type: 'error', message: '无效的机场航线。' });
        return;
      }
      const found = findScenarioById(scenarioId);
      if (!found) {
        send(ws, { type: 'error', message: `未找到机场航线：${scenarioId}` });
        return;
      }
      nextScenarioId = found.id;
    }

    this.cancelAITimer(room);

    if (!room.seats.pilot || !room.seats.copilot) {
      // One player left after match ended; return remaining player cleanly to lobby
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

  private handleLeaveRoom(ws: WebSocket): void {
    const binding = this.clientMap.get(ws);
    if (!binding) return;
    this.clientMap.delete(ws);

    const room = this.rooms.get(binding.roomCode);
    if (!room) return;

    const leavingSeat = room.seats[binding.role];
    const leavingName = leavingSeat?.name ?? defaultRoleName(binding.role);

    if (leavingSeat && !leavingSeat.isAI && leavingSeat.ws === ws) {
      room.seats[binding.role] = null;
    } else if (leavingSeat && !leavingSeat.isAI && leavingSeat.ws === null) {
      room.seats[binding.role] = null;
    }

    this.cancelAITimer(room);

    // If no human seats remain, remove the room immediately
    if (this.countHumanSeats(room) === 0) {
      this.destroyRoom(room);
      return;
    }

    // If a live match was underway, return remaining player to lobby so they aren't soft-locked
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

    if (this.countConnectedHumans(room) === 0) {
      this.scheduleEmptyCleanup(room);
    }
  }

  // ---------------------------------------------------------------------------
  // AI Scheduling
  // ---------------------------------------------------------------------------

  private autoReadyAIIfInStrategy(room: Room): void {
    if (room.state.phase === 'strategy' && room.aiEnabled && room.aiRole) {
      room.state.readyForRoll[room.aiRole] = true;
    }
  }

  private scheduleAITurnIfNeeded(room: Room): void {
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
    const roomCode = room.code;

    room.aiTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(roomCode);
      if (!currentRoom || currentRoom !== room) return;
      currentRoom.aiTimer = null;

      if (
        currentRoom.version !== expectedVersion ||
        !currentRoom.aiEnabled ||
        currentRoom.aiRole !== expectedRole ||
        currentRoom.state.phase !== 'placement' ||
        currentRoom.state.currentTurn !== expectedRole
      ) {
        return;
      }

      try {
        const move = chooseAIMove(currentRoom.state, expectedRole);
        const result = placeDie(
          currentRoom.state,
          expectedRole,
          move.dieId,
          move.slotId,
          move.coffeeDelta
        );
        currentRoom.state = result.state;
        this.autoReadyAIIfInStrategy(currentRoom);
        currentRoom.version += 1;
        this.broadcastState(currentRoom, result.soundCue);

        // Handle consecutive AI turns if ever applicable
        this.scheduleAITurnIfNeeded(currentRoom);
      } catch (err) {
        console.error(`[Room ${roomCode}] AI move failed:`, err);
      }
    }, this.aiMoveDelayMs);
  }

  private cancelAITimer(room: Room): void {
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Room Lifecycle & Broadcasting Helpers
  // ---------------------------------------------------------------------------

  private requireRoomContext(
    ws: WebSocket
  ): { room: Room; role: Role; seat: Seat } | null {
    const binding = this.clientMap.get(ws);
    if (!binding) {
      send(ws, { type: 'error', message: '您尚未加入任何航班房间。' });
      return null;
    }
    const room = this.rooms.get(binding.roomCode);
    if (!room) {
      this.clientMap.delete(ws);
      send(ws, { type: 'error', message: '该航班房间不存在或已关闭。' });
      return null;
    }
    const seat = room.seats[binding.role];
    if (!seat || seat.isAI || seat.ws !== ws) {
      this.clientMap.delete(ws);
      send(ws, { type: 'error', message: '当前连接已失效，请重新加入房间。' });
      return null;
    }
    return { room, role: binding.role, seat };
  }

  private buildClientMeta(room: Room): ClientMeta {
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

  private buildSanitizedState(room: Room, viewerRole: Role | null) {
    return sanitizeStateForRole(room.state, viewerRole, this.buildClientMeta(room));
  }

  private broadcastState(room: Room, soundCue?: SoundCue): void {
    for (const role of ['pilot', 'copilot'] as const) {
      const seat = room.seats[role];
      if (seat && !seat.isAI && seat.ws && seat.ws.readyState === WebSocket.OPEN) {
        send(seat.ws, {
          type: 'state_update',
          state: this.buildSanitizedState(room, role),
          ...(soundCue ? { soundCue } : {}),
        });
      }
    }
  }

  private pushChatMessage(
    room: Room,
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

  private findRoleByReconnectToken(room: Room, token: string): Role | null {
    for (const role of ['pilot', 'copilot'] as const) {
      const seat = room.seats[role];
      if (seat && !seat.isAI && seat.reconnectToken === token) {
        return role;
      }
    }
    return null;
  }

  private pickJoinRoleInLobby(room: Room, preferredRole: unknown): Role | null {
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

  private countHumanSeats(room: Room): number {
    let count = 0;
    if (room.seats.pilot && !room.seats.pilot.isAI) count += 1;
    if (room.seats.copilot && !room.seats.copilot.isAI) count += 1;
    return count;
  }

  private countConnectedHumans(room: Room): number {
    let count = 0;
    if (room.seats.pilot && !room.seats.pilot.isAI && room.seats.pilot.connected) {
      count += 1;
    }
    if (room.seats.copilot && !room.seats.copilot.isAI && room.seats.copilot.connected) {
      count += 1;
    }
    return count;
  }

  private scheduleEmptyCleanup(room: Room): void {
    this.cancelEmptyCleanup(room);
    const roomCode = room.code;
    room.cleanupTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(roomCode);
      if (!currentRoom || currentRoom !== room) return;
      currentRoom.cleanupTimer = null;
      if (this.countConnectedHumans(currentRoom) === 0) {
        this.destroyRoom(currentRoom);
      }
    }, this.emptyRoomGraceMs);
    room.cleanupTimer.unref();
  }

  private cancelEmptyCleanup(room: Room): void {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
  }

  private clearRoomTimers(room: Room): void {
    this.cancelAITimer(room);
    this.cancelEmptyCleanup(room);
  }

  private destroyRoom(room: Room): void {
    this.clearRoomTimers(room);
    for (const role of ['pilot', 'copilot'] as const) {
      const seat = room.seats[role];
      if (seat && seat.ws) {
        this.clientMap.delete(seat.ws);
      }
    }
    this.rooms.delete(room.code);
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const l1 = CODE_LETTERS[crypto.randomInt(0, CODE_LETTERS.length)];
      const l2 = CODE_LETTERS[crypto.randomInt(0, CODE_LETTERS.length)];
      const l3 = CODE_LETTERS[crypto.randomInt(0, CODE_LETTERS.length)];
      const d1 = CODE_DIGITS[crypto.randomInt(0, CODE_DIGITS.length)];
      const code = `${l1}${l2}${l3}${d1}`;
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('无法生成唯一房间号。');
  }
}
