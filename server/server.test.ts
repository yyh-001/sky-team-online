import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { getLegalPlacements } from '../shared/engine';
import type {
  ClientGameState,
  ClientMessage,
  Role,
  RoomSummary,
  ServerMessage,
} from '../shared/types';
import { createGameServer, type GameServerInstance } from './index';

class TestWsClient {
  public readonly ws: WebSocket;
  private readonly queue: ServerMessage[] = [];
  private activeWaiter: {
    predicate: (msg: ServerMessage) => boolean;
    resolve: (msg: ServerMessage) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  } | null = null;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      const parsed = JSON.parse(text) as ServerMessage;
      if (this.activeWaiter) {
        if (this.activeWaiter.predicate(parsed)) {
          const waiter = this.activeWaiter;
          this.activeWaiter = null;
          clearTimeout(waiter.timer);
          waiter.resolve(parsed);
        }
        // Discard intermediate messages strictly older than the awaited event
      } else {
        this.queue.push(parsed);
      }
    });
  }

  public static connect(url: string): Promise<TestWsClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.once('open', () => resolve(new TestWsClient(ws)));
      ws.once('error', (err) => reject(err));
    });
  }

  public send(msg: ClientMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  public waitFor<T extends ServerMessage = ServerMessage>(
    predicate: (msg: ServerMessage) => boolean = () => true,
    timeoutMs = 4000
  ): Promise<T> {
    while (this.queue.length > 0) {
      const next = this.queue.shift()!;
      if (predicate(next)) {
        return Promise.resolve(next as T);
      }
    }

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.activeWaiter?.timer === timer) {
          this.activeWaiter = null;
        }
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for WS message`));
      }, timeoutMs);

      this.activeWaiter = {
        predicate,
        resolve: resolve as (msg: ServerMessage) => void,
        reject,
        timer,
      };
    });
  }

  public drain(): void {
    this.queue.length = 0;
  }

  public close(): Promise<void> {
    if (this.ws.readyState === WebSocket.CLOSED) return Promise.resolve();
    return new Promise((resolve) => {
      this.ws.once('close', () => resolve());
      this.ws.close();
    });
  }
}

/** Deterministic RNG that cycles through desired die values (1..6). */
function sequenceRng(dieValues: number[]): () => number {
  let index = 0;
  return () => {
    const val = dieValues[index % dieValues.length];
    index += 1;
    return (val - 0.5) / 6;
  };
}

/** Picks a safe non-crashing legal placement for `role` given their sanitized state. */
function pickSafeMove(state: ClientGameState, role: Role) {
  const unused = state.dice[role].filter((d) => !d.used);
  let fallback: { dieId: string; slotId: ReturnType<typeof getLegalPlacements>[number]['slotId'] } | null = null;
  for (const die of unused) {
    const placements = getLegalPlacements(state, role, die.id, 0);
    for (const p of placements) {
      if (p.riskLevel === 'safe') {
        return { dieId: die.id, slotId: p.slotId };
      }
      if (!fallback && p.riskLevel !== 'danger') {
        fallback = { dieId: die.id, slotId: p.slotId };
      }
    }
  }
  if (fallback) return fallback;
  for (const die of unused) {
    const placements = getLegalPlacements(state, role, die.id, 0);
    if (placements.length > 0) {
      return { dieId: die.id, slotId: placements[0].slotId };
    }
  }
  throw new Error(`No legal moves found for ${role}`);
}

describe('Sky Team Multiplayer Server Integration', () => {
  const activeServers: GameServerInstance[] = [];
  const activeClients: TestWsClient[] = [];

  async function startTestServer(
    options: Parameters<typeof createGameServer>[0] = {}
  ) {
    const server = createGameServer({
      aiMoveDelayMs: 30,
      emptyRoomGraceMs: 200,
      heartbeatIntervalMs: 0,
      ...options,
    });
    activeServers.push(server);
    const { port } = await server.listen(0, '127.0.0.1');
    return {
      server,
      httpBase: `http://127.0.0.1:${port}`,
      wsUrl: `ws://127.0.0.1:${port}/ws`,
    };
  }

  async function connectClient(wsUrl: string): Promise<TestWsClient> {
    const client = await TestWsClient.connect(wsUrl);
    activeClients.push(client);
    return client;
  }

  afterEach(async () => {
    for (const client of activeClients.splice(0)) {
      await client.close();
    }
    for (const server of activeServers.splice(0)) {
      await server.close();
    }
  });

  it('handles HTTP health/room endpoints, room creation, joining, lobby swap, scenario switch, and reconnect recovery', async () => {
    const { httpBase, wsUrl } = await startTestServer({
      rng: sequenceRng([3, 3, 2, 4, 3, 3, 2, 4]),
    });

    // Initial health check
    const health0 = await fetch(`${httpBase}/api/health`).then((r) => r.json());
    expect(health0).toEqual({ ok: true, rooms: 0 });

    const missingRoom = (await fetch(`${httpBase}/api/rooms/ZZZZ`).then((r) =>
      r.json()
    )) as RoomSummary;
    expect(missingRoom).toEqual({ exists: false });

    // Pilot creates room
    const pilot = await connectClient(wsUrl);
    pilot.send({
      type: 'create_room',
      playerName: '张机长',
      role: 'pilot',
      scenarioId: 'yul',
    });

    const created = await pilot.waitFor<Extract<ServerMessage, { type: 'room_joined' }>>(
      (m) => m.type === 'room_joined'
    );
    expect(created.role).toBe('pilot');
    expect(created.roomCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{3}[23456789]$/);
    expect(created.reconnectToken.length).toBeGreaterThanOrEqual(16);
    expect(created.state.phase).toBe('lobby');
    expect(created.state.yourRole).toBe('pilot');

    // Check REST endpoints now show 1 room with copilot open
    const health1 = await fetch(`${httpBase}/api/health`).then((r) => r.json());
    expect(health1).toEqual({ ok: true, rooms: 1 });

    const summary1 = (await fetch(
      `${httpBase}/api/rooms/${created.roomCode.toLowerCase()}`
    ).then((r) => r.json())) as RoomSummary;
    expect(summary1).toEqual({
      exists: true,
      roomCode: created.roomCode,
      openRoles: ['copilot'],
      scenarioId: 'yul',
      phase: 'lobby',
    });

    // Co-Pilot joins room
    const copilot = await connectClient(wsUrl);
    copilot.send({
      type: 'join_room',
      roomCode: created.roomCode,
      playerName: '李副驾',
    });

    const joined = await copilot.waitFor<Extract<ServerMessage, { type: 'room_joined' }>>(
      (m) => m.type === 'room_joined'
    );
    expect(joined.role).toBe('copilot');
    expect(joined.state.players.pilot?.name).toBe('张机长');
    expect(joined.state.players.copilot?.name).toBe('李副驾');

    // Pilot receives update showing Co-Pilot seated
    const pilotUpdate = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.players.copilot !== null
    );
    expect(pilotUpdate.state.players.copilot?.name).toBe('李副驾');

    // Summary now has no open roles
    const summary2 = (await fetch(`${httpBase}/api/rooms/${created.roomCode}`).then(
      (r) => r.json()
    )) as RoomSummary;
    expect(summary2.openRoles).toEqual([]);

    // Lobby scenario switch syncs to both
    pilot.send({ type: 'select_scenario', scenarioId: 'hnd' });
    const scenP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.scenarioId === 'hnd'
    );
    const scenC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.scenarioId === 'hnd'
    );
    expect(scenP.state.scenarioId).toBe('hnd');
    expect(scenC.state.scenarioId).toBe('hnd');

    // Swap roles in lobby, then swap back
    pilot.send({ type: 'select_role', role: 'copilot' });
    const swapP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.yourRole === 'copilot'
    );
    const swapC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.yourRole === 'pilot'
    );
    expect(swapP.state.players.copilot?.name).toBe('张机长');
    expect(swapC.state.players.pilot?.name).toBe('李副驾');

    // Swap back so original pilot/copilot variables match roles
    pilot.send({ type: 'select_role', role: 'pilot' });
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.yourRole === 'pilot');
    await copilot.waitFor((m) => m.type === 'state_update' && m.state.yourRole === 'copilot');

    // Start game -> strategy -> both ready -> placement
    pilot.send({ type: 'start_game' });
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');
    await copilot.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');

    pilot.send({ type: 'ready_roll' });
    copilot.send({ type: 'ready_roll' });
    const rollC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'placement'
    );
    const originalCopilotDice = rollC.state.dice.copilot.map((d) => d.value);
    expect(originalCopilotDice.every((v) => v >= 1 && v <= 6)).toBe(true);

    // Simulate browser refresh: Co-Pilot disconnects and reconnects with reconnectToken
    await copilot.close();
    const offlineNotice = await pilot.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.players.copilot?.connected === false);
    expect(offlineNotice.state.players.copilot?.connected).toBe(false);

    const copilotReconnected = await connectClient(wsUrl);
    copilotReconnected.send({
      type: 'join_room',
      roomCode: created.roomCode,
      playerName: '',
      reconnectToken: joined.reconnectToken,
    });

    const rejoined = await copilotReconnected.waitFor<
      Extract<ServerMessage, { type: 'room_joined' }>
    >((m) => m.type === 'room_joined');
    expect(rejoined.role).toBe('copilot');
    expect(rejoined.state.phase).toBe('placement');
    expect(rejoined.state.players.copilot?.name).toBe('李副驾');
    expect(rejoined.state.dice.copilot.map((d) => d.value)).toEqual(originalCopilotDice);
    // Pilot's unplaced dice remain masked after reconnect!
    expect(rejoined.state.dice.pilot.every((d) => d.value === 0)).toBe(true);

    const onlineNotice = await pilot.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.players.copilot?.connected === true);
    expect(onlineNotice.state.players.copilot?.connected).toBe(true);
  });

  it('masks hidden dice over the wire, enforces silent-cockpit chat rules, and runs a full 2-player round + reroll', async () => {
    // Round 1 dice: pilot=[2,3,4,5], copilot=[2,3,4,5], reroll=[3,4,3]
    const { wsUrl } = await startTestServer({
      rng: sequenceRng([2, 3, 4, 5, 2, 3, 4, 5, 3, 4, 3, 3, 3, 4, 4, 3, 3, 4, 4]),
    });

    const pilot = await connectClient(wsUrl);
    const copilot = await connectClient(wsUrl);

    pilot.send({
      type: 'create_room',
      playerName: 'PilotA',
      role: 'pilot',
      scenarioId: 'yul',
    });
    const created = await pilot.waitFor<Extract<ServerMessage, { type: 'room_joined' }>>(
      (m) => m.type === 'room_joined'
    );

    copilot.send({
      type: 'join_room',
      roomCode: created.roomCode,
      playerName: 'CopilotB',
    });
    await copilot.waitFor((m) => m.type === 'room_joined');
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.players.copilot !== null);

    // Start game -> enters strategy
    pilot.send({ type: 'start_game' });
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');
    await copilot.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');

    // Chat IS allowed in strategy
    pilot.send({ type: 'chat', text: '这轮我优先放下起落架' });
    const chatMsgP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'chat'
    );
    const chatMsgC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'chat'
    );
    expect(chatMsgP.state.chat.at(-1)?.text).toBe('这轮我优先放下起落架');
    expect(chatMsgC.state.chat.at(-1)?.sender).toBe('pilot');

    // Both ready_roll -> dice roll -> placement
    pilot.send({ type: 'ready_roll' });
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.readyForRoll.pilot);
    await copilot.waitFor((m) => m.type === 'state_update' && m.state.readyForRoll.pilot);

    copilot.send({ type: 'ready_roll' });
    const rollP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );
    const rollC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );

    // Verify wire-level hidden dice masking!
    expect(rollP.state.dice.pilot.map((d) => d.value)).toEqual([2, 3, 4, 5]);
    expect(rollP.state.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);
    expect(rollC.state.dice.copilot.map((d) => d.value)).toEqual([2, 3, 4, 5]);
    expect(rollC.state.dice.pilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Chat MUST be blocked during placement!
    pilot.send({ type: 'chat', text: '偷偷报点数' });
    const blockedChat = await pilot.waitFor<Extract<ServerMessage, { type: 'error' }>>(
      (m) => m.type === 'error'
    );
    expect(blockedChat.message).toBe('静默驾驶舱阶段禁止通话！');

    // Out-of-turn placement by Co-Pilot rejected
    copilot.send({
      type: 'place_die',
      dieId: rollC.state.dice.copilot[0].id,
      slotId: 'axis_copilot',
    });
    const wrongTurnErr = await copilot.waitFor<Extract<ServerMessage, { type: 'error' }>>(
      (m) => m.type === 'error'
    );
    expect(wrongTurnErr.message).toContain('轮到');

    // Synchronized Reroll flow
    pilot.send({ type: 'initiate_reroll' });
    const rerollStartP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'rerolling'
    );
    const rerollStartC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'rerolling'
    );
    expect(rerollStartP.state.rerollTokens).toBe(0);
    expect(rerollStartC.state.rerollTokens).toBe(0);

    // Chat MUST also be blocked during rerolling!
    copilot.send({ type: 'chat', text: '你重掷哪颗？' });
    const blockedRerollChat = await copilot.waitFor<Extract<ServerMessage, { type: 'error' }>>(
      (m) => m.type === 'error'
    );
    expect(blockedRerollChat.message).toBe('静默驾驶舱阶段禁止通话！');

    // Both confirm reroll (pilot rerolls die 0 & 3 -> 1, 6; copilot rerolls die 0 -> 2)
    pilot.send({
      type: 'confirm_reroll',
      dieIds: [rollP.state.dice.pilot[0].id, rollP.state.dice.pilot[3].id],
    });
    const waitingC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.rerollSelection.pilot !== null
    );
    expect(waitingC.state.phase).toBe('rerolling');

    copilot.send({
      type: 'confirm_reroll',
      dieIds: [rollC.state.dice.copilot[0].id],
    });
    const afterRerollP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'reroll'
    );
    const afterRerollC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'reroll'
    );

    expect(afterRerollP.state.phase).toBe('placement');
    expect(afterRerollP.state.dice.pilot.map((d) => d.value)).toEqual([3, 3, 4, 4]);
    expect(afterRerollP.state.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);
    expect(afterRerollC.state.dice.copilot.map((d) => d.value)).toEqual([3, 3, 4, 5]);
    expect(afterRerollC.state.dice.pilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Alternate placing all 8 dice safely to complete Round 1 -> Round 2 strategy
    let stateP = afterRerollP.state;
    let stateC = afterRerollC.state;

    for (let turn = 0; turn < 8; turn += 1) {
      const activeRole = stateP.currentTurn;
      const activeClient = activeRole === 'pilot' ? pilot : copilot;
      const activeState = activeRole === 'pilot' ? stateP : stateC;
      const move = pickSafeMove(activeState, activeRole);

      activeClient.send({
        type: 'place_die',
        dieId: move.dieId,
        slotId: move.slotId,
      });

      const nextP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
        (m) => m.type === 'state_update'
      );
      const nextC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
        (m) => m.type === 'state_update'
      );
      stateP = nextP.state;
      stateC = nextC.state;

      // While still in placement, unplaced opponent dice stay masked!
      if (stateP.phase === 'placement') {
        expect(
          stateP.dice.copilot.filter((d) => !d.used).every((d) => d.value === 0)
        ).toBe(true);
        expect(
          stateC.dice.pilot.filter((d) => !d.used).every((d) => d.value === 0)
        ).toBe(true);
      }
    }

    // Round 1 complete -> descended to Round 2 (5000ft), Co-Pilot starts, phase is strategy
    expect(stateP.round).toBe(2);
    expect(stateP.altitude).toBe(5000);
    expect(stateP.startingRole).toBe('copilot');
    expect(stateP.phase).toBe('strategy');
  });

  it('supports Solo vs AI mode (auto-ready, AI auto-moves, AI reroll) and empty-room cleanup', async () => {
    const { httpBase, wsUrl } = await startTestServer({
      aiMoveDelayMs: 25,
      emptyRoomGraceMs: 120,
      rng: sequenceRng([2, 3, 4, 5, 2, 3, 4, 5, 3, 4, 3, 4]),
    });

    const human = await connectClient(wsUrl);
    human.send({
      type: 'create_room',
      playerName: '独行机长',
      role: 'pilot',
      scenarioId: 'yul',
      vsAI: true,
    });

    const created = await human.waitFor<Extract<ServerMessage, { type: 'room_joined' }>>(
      (m) => m.type === 'room_joined'
    );
    expect(created.state.aiEnabled).toBe(true);
    expect(created.state.aiRole).toBe('copilot');
    expect(created.state.players.copilot?.isAI).toBe(true);

    // Start game -> strategy with AI already marked ready!
    human.send({ type: 'start_game' });
    const strat = await human.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'strategy'
    );
    expect(strat.state.readyForRoll.copilot).toBe(true);
    expect(strat.state.readyForRoll.pilot).toBe(false);

    // Human clicks ready_roll -> rolls immediately without waiting
    human.send({ type: 'ready_roll' });
    const rolled = await human.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );
    expect(rolled.state.phase).toBe('placement');
    expect(rolled.state.currentTurn).toBe('pilot');
    // AI's unplaced dice are also masked!
    expect(rolled.state.dice.copilot.every((d) => d.value === 0)).toBe(true);

    // Initiate reroll in Solo vs AI -> AI immediately submits its selection
    human.send({ type: 'initiate_reroll' });
    const rerolling = await human.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'rerolling'
    );
    expect(rerolling.state.rerollSelection.copilot).not.toBeNull();

    // Human confirms reroll -> immediately completes and returns to placement
    human.send({ type: 'confirm_reroll', dieIds: [] });
    const afterReroll = await human.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'reroll'
    );
    expect(afterReroll.state.phase).toBe('placement');

    // Play out entire Round 1: human places 4 dice, AI responds automatically after each!
    let state = afterReroll.state;
    for (let humanMove = 0; humanMove < 4; humanMove += 1) {
      expect(state.currentTurn).toBe('pilot');
      const move = pickSafeMove(state, 'pilot');
      human.send({
        type: 'place_die',
        dieId: move.dieId,
        slotId: move.slotId,
      });

      // First update: human's die placed
      const afterHuman = await human.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
        (m) => m.type === 'state_update'
      );
      expect(afterHuman.state.slots[move.slotId]).toBeDefined();

      // Second update: AI automatically takes its turn
      const afterAI = await human.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
        (m) => m.type === 'state_update'
      );
      state = afterAI.state;
    }

    // Round 1 completed -> Round 2 strategy, AI auto-ready again, Co-Pilot (AI) starts Round 2!
    expect(state.round).toBe(2);
    expect(state.phase).toBe('strategy');
    expect(state.startingRole).toBe('copilot');
    expect(state.readyForRoll.copilot).toBe(true);

    // When human readies for Round 2, AI goes FIRST automatically!
    human.send({ type: 'ready_roll' });
    const r2Rolled = await human.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );
    expect(r2Rolled.state.currentTurn).toBe('copilot');

    const afterAIFirstMove = await human.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.currentTurn === 'pilot');
    expect(afterAIFirstMove.state.dice.copilot.filter((d) => d.used).length).toBe(1);

    // Disconnect human -> room survives briefly, then cleans up after grace period
    await human.close();
    const healthDuringGrace = await fetch(`${httpBase}/api/health`).then((r) => r.json());
    expect(healthDuringGrace.rooms).toBe(1);

    await new Promise((r) => setTimeout(r, 200));
    const healthAfterGrace = await fetch(`${httpBase}/api/health`).then((r) => r.json());
    expect(healthAfterGrace.rooms).toBe(0);
  });

  it('supports rematch in the same room with an optional new scenario after crash', async () => {
    // Deterministic dice: Pilot gets 1, Co-Pilot gets 6 -> axis = +5 -> instant crash!
    const { wsUrl } = await startTestServer({
      rng: sequenceRng([1, 2, 3, 4, 6, 2, 3, 4]),
    });

    const pilot = await connectClient(wsUrl);
    const copilot = await connectClient(wsUrl);

    pilot.send({
      type: 'create_room',
      playerName: 'P1',
      role: 'pilot',
      scenarioId: 'yul',
    });
    const created = await pilot.waitFor<Extract<ServerMessage, { type: 'room_joined' }>>(
      (m) => m.type === 'room_joined'
    );
    copilot.send({
      type: 'join_room',
      roomCode: created.roomCode,
      playerName: 'P2',
    });
    await copilot.waitFor((m) => m.type === 'room_joined');
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.players.copilot !== null);

    pilot.send({ type: 'start_game' });
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');
    await copilot.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');

    pilot.send({ type: 'ready_roll' });
    copilot.send({ type: 'ready_roll' });
    const rollP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );
    const rollC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );

    // Pilot puts 1 on axis, Co-Pilot puts 6 on axis -> axis = +5 -> crash!
    pilot.send({
      type: 'place_die',
      dieId: rollP.state.dice.pilot[0].id,
      slotId: 'axis_pilot',
    });
    await pilot.waitFor((m) => m.type === 'state_update' && m.state.slots.axis_pilot !== undefined);
    await copilot.waitFor(
      (m) => m.type === 'state_update' && m.state.slots.axis_pilot !== undefined
    );

    copilot.send({
      type: 'place_die',
      dieId: rollC.state.dice.copilot[0].id,
      slotId: 'axis_copilot',
    });
    const crashP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'lost'
    );
    const crashC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'lost'
    );
    expect(crashP.soundCue).toBe('crash');
    expect(crashC.state.endReasonZh).toBeTruthy();

    // Chat works again in lost phase
    pilot.send({ type: 'chat', text: '再来一局伦敦希思罗！' });
    await copilot.waitFor(
      (m) => m.type === 'state_update' && m.state.chat.at(-1)?.text === '再来一局伦敦希思罗！'
    );

    // Rematch with new scenario 'lhr' keeps both players in same room
    pilot.send({ type: 'rematch', scenarioId: 'lhr' });
    const rematchP = await pilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'strategy'
    );
    const rematchC = await copilot.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'strategy'
    );
    expect(rematchP.state.roomCode).toBe(created.roomCode);
    expect(rematchP.state.scenarioId).toBe('lhr');
    expect(rematchP.state.round).toBe(1);
    expect(rematchP.state.axis).toBe(0);
    expect(rematchC.state.players.pilot?.name).toBe('P1');
    expect(rematchC.state.players.copilot?.name).toBe('P2');
  });

  it('handles toggle_ai, leave_room mid-game recovery, and malformed packet errors safely', async () => {
    const { httpBase, wsUrl } = await startTestServer({
      rng: sequenceRng([3, 3, 4, 4, 3, 3, 4, 4]),
    });

    const p1 = await connectClient(wsUrl);
    // Malformed JSON packet
    p1.ws.send('{not valid json');
    const parseErr = await p1.waitFor<Extract<ServerMessage, { type: 'error' }>>(
      (m) => m.type === 'error'
    );
    expect(parseErr.message).toContain('JSON');

    p1.send({
      type: 'create_room',
      playerName: 'Host',
      role: 'pilot',
      scenarioId: 'yul',
    });
    const created = await p1.waitFor<Extract<ServerMessage, { type: 'room_joined' }>>(
      (m) => m.type === 'room_joined'
    );

    // Toggle AI on & off in lobby
    p1.send({ type: 'toggle_ai', enabled: true });
    const aiOn = await p1.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.aiEnabled
    );
    expect(aiOn.state.players.copilot?.isAI).toBe(true);

    p1.send({ type: 'toggle_ai', enabled: false });
    const aiOff = await p1.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && !m.state.aiEnabled
    );
    expect(aiOff.state.players.copilot).toBeNull();

    // Second player joins, start game, then second player leaves mid-game -> returns Host to lobby
    const p2 = await connectClient(wsUrl);
    p2.send({
      type: 'join_room',
      roomCode: created.roomCode,
      playerName: 'Guest',
    });
    await p2.waitFor((m) => m.type === 'room_joined');
    await p1.waitFor((m) => m.type === 'state_update' && m.state.players.copilot !== null);

    p1.send({ type: 'start_game' });
    await p1.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');
    await p2.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');

    p2.send({ type: 'leave_room' });
    const backToLobby = await p1.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'lobby'
    );
    expect(backToLobby.state.players.copilot).toBeNull();
    expect(backToLobby.state.players.pilot?.name).toBe('Host');

    // Host leaves too -> room immediately cleaned up
    p1.send({ type: 'leave_room' });
    await new Promise((r) => setTimeout(r, 30));
    const health = await fetch(`${httpBase}/api/health`).then((r) => r.json());
    expect(health).toEqual({ ok: true, rooms: 0 });
  });
});
