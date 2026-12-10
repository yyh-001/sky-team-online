import type { PeerOptions } from 'peerjs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  generateAirportRoomCode,
  LocalHostEngine,
} from '../client/src/net/localHostEngine';
import {
  GameTransport,
  peerIdFromRoomCode,
  type PeerDataConnectionLike,
  type PeerFactory,
  type PeerLike,
  type TransportMode,
} from '../client/src/net/p2pTransport';
import { getLegalPlacements } from '../shared/engine';
import type { ClientGameState, Role, ServerMessage } from '../shared/types';

/** Deterministic RNG cycling through desired die faces (1..6). */
function sequenceRng(dieValues: number[]): () => number {
  let index = 0;
  return () => {
    const val = dieValues[index % dieValues.length];
    index += 1;
    return (val - 0.5) / 6;
  };
}

function pickSafeMove(state: ClientGameState, role: Role) {
  const unused = state.dice[role].filter((d) => !d.used);
  let fallback: {
    dieId: string;
    slotId: ReturnType<typeof getLegalPlacements>[number]['slotId'];
  } | null = null;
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

class MessageRecorder {
  public readonly messages: ServerMessage[] = [];
  private cursor = 0;
  private waiter: {
    predicate: (m: ServerMessage) => boolean;
    resolve: (m: ServerMessage) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  public readonly sink = (msg: ServerMessage) => {
    this.messages.push(msg);
    if (this.waiter && this.waiter.predicate(msg)) {
      const w = this.waiter;
      this.waiter = null;
      this.cursor = this.messages.length;
      clearTimeout(w.timer);
      w.resolve(msg);
    }
  };

  public waitFor<T extends ServerMessage = ServerMessage>(
    predicate: (m: ServerMessage) => boolean = () => true,
    timeoutMs = 3000
  ): Promise<T> {
    while (this.cursor < this.messages.length) {
      const msg = this.messages[this.cursor];
      this.cursor += 1;
      if (predicate(msg)) {
        return Promise.resolve(msg as T);
      }
    }

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter?.timer === timer) {
          this.waiter = null;
        }
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for message`));
      }, timeoutMs);

      this.waiter = {
        predicate,
        resolve: resolve as (m: ServerMessage) => void,
        reject,
        timer,
      };
    });
  }
}

// -----------------------------------------------------------------------------
// In-Memory Mock PeerJS Broker (exercises real GameTransport P2P flow cleanly)
// -----------------------------------------------------------------------------

class MockDataConnection implements PeerDataConnectionLike {
  public readonly peer: string;
  public open = false;
  public partner: MockDataConnection | null = null;
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();

  constructor(remotePeerId: string) {
    this.peer = remotePeerId;
  }

  public on(event: string, cb: (...args: any[]) => void): this {
    const arr = this.listeners.get(event) ?? [];
    arr.push(cb);
    this.listeners.set(event, arr);
    return this;
  }

  public emit(event: string, ...args: unknown[]): void {
    const arr = this.listeners.get(event) ?? [];
    for (const cb of [...arr]) {
      cb(...args);
    }
  }

  public send(data: unknown): void {
    if (!this.open || !this.partner || !this.partner.open) return;
    // Deep-clone via JSON just like PeerJS serialization: 'json' over WebRTC DataChannel
    const serialized = JSON.parse(JSON.stringify(data));
    const target = this.partner;
    queueMicrotask(() => {
      if (target.open) {
        target.emit('data', serialized);
      }
    });
  }

  public close(): void {
    if (!this.open) return;
    this.open = false;
    this.emit('close');
    const other = this.partner;
    if (other && other.open) {
      other.open = false;
      queueMicrotask(() => other.emit('close'));
    }
  }
}

class MockPeer implements PeerLike {
  public readonly id: string;
  public destroyed = false;
  public disconnected = false;
  private readonly broker: MockPeerBroker;
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  private readonly conns: MockDataConnection[] = [];

  constructor(id: string, broker: MockPeerBroker) {
    this.id = id;
    this.broker = broker;
  }

  public on(event: string, cb: (...args: any[]) => void): this {
    const arr = this.listeners.get(event) ?? [];
    arr.push(cb);
    this.listeners.set(event, arr);
    return this;
  }

  public emit(event: string, ...args: unknown[]): void {
    const arr = this.listeners.get(event) ?? [];
    for (const cb of [...arr]) {
      cb(...args);
    }
  }

  public connect(remotePeerId: string): PeerDataConnectionLike {
    const localConn = new MockDataConnection(remotePeerId);
    this.conns.push(localConn);

    setTimeout(() => {
      if (this.destroyed) return;
      const targetPeer = this.broker.peers.get(remotePeerId);
      if (!targetPeer || targetPeer.destroyed) {
        const err = new Error(`Could not connect to peer ${remotePeerId}`) as Error & {
          type?: string;
        };
        err.type = 'peer-unavailable';
        this.emit('error', err);
        return;
      }

      const remoteConn = new MockDataConnection(this.id);
      localConn.partner = remoteConn;
      remoteConn.partner = localConn;
      targetPeer.conns.push(remoteConn);

      targetPeer.emit('connection', remoteConn);
      setTimeout(() => {
        if (this.destroyed || targetPeer.destroyed) return;
        localConn.open = true;
        remoteConn.open = true;
        remoteConn.emit('open');
        localConn.emit('open');
      }, 0);
    }, 0);

    return localConn;
  }

  public reconnect(): void {
    this.disconnected = false;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.broker.peers.delete(this.id);
    for (const conn of this.conns) {
      conn.close();
    }
    this.emit('close');
  }
}

class MockPeerBroker {
  public readonly peers = new Map<string, MockPeer>();
  public readonly reservedUnavailableIds = new Set<string>();
  public createdCount = 0;
  private anonSeq = 0;

  public readonly factory: PeerFactory = async (
    id: string | undefined,
    _options: PeerOptions
  ): Promise<PeerLike> => {
    this.createdCount += 1;
    const assignedId = id ?? `anon-peer-${++this.anonSeq}`;
    const peer = new MockPeer(assignedId, this);

    setTimeout(() => {
      if (peer.destroyed) return;
      if (this.reservedUnavailableIds.has(assignedId) || this.peers.has(assignedId)) {
        const err = new Error(`ID "${assignedId}" is taken`) as Error & {
          type?: string;
        };
        err.type = 'unavailable-id';
        peer.emit('error', err);
        return;
      }
      this.peers.set(assignedId, peer);
      peer.emit('open', assignedId);
    }, 0);

    return peer;
  };
}

describe('LocalHostEngine & Serverless WebRTC P2P Multiplayer', () => {
  const activeEngines: LocalHostEngine[] = [];
  const activeTransports: GameTransport[] = [];

  afterEach(() => {
    for (const t of activeTransports.splice(0)) {
      t.disconnect();
    }
    for (const e of activeEngines.splice(0)) {
      e.dispose();
    }
  });

  it('runs Solo vs AI cleanly with auto-ready, masked AI dice, reroll, and guarded AI turns', async () => {
    const engine = new LocalHostEngine({
      aiMoveDelayMs: 20,
      rng: sequenceRng([2, 3, 4, 5, 2, 3, 4, 5, 3, 4, 3, 4]),
    });
    activeEngines.push(engine);

    const host = new MessageRecorder();
    engine.registerClient('host', host.sink);

    // Create Solo vs AI room
    engine.handleMessage('host', {
      type: 'create_room',
      playerName: '独行机长',
      role: 'pilot',
      scenarioId: 'yul',
      vsAI: true,
    });

    const joined = await host.waitFor<Extract<ServerMessage, { type: 'room_joined' }>>(
      (m) => m.type === 'room_joined'
    );
    expect(joined.roomCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{3}[23456789]$/);
    expect(joined.state.aiEnabled).toBe(true);
    expect(joined.state.aiRole).toBe('copilot');
    expect(joined.state.players.copilot?.isAI).toBe(true);

    // Start game -> strategy with AI auto-ready
    engine.handleMessage('host', { type: 'start_game' });
    const strat = await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'strategy'
    );
    expect(strat.state.readyForRoll.copilot).toBe(true);
    expect(strat.state.readyForRoll.pilot).toBe(false);

    // Human ready -> immediate dice roll into placement
    engine.handleMessage('host', { type: 'ready_roll' });
    const rolled = await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );
    expect(rolled.state.phase).toBe('placement');
    expect(rolled.state.dice.pilot.map((d) => d.value)).toEqual([2, 3, 4, 5]);
    expect(rolled.state.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Reroll in Solo vs AI: AI auto-submits selection
    engine.handleMessage('host', { type: 'initiate_reroll' });
    const rerolling = await host.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.phase === 'rerolling');
    expect(rerolling.state.rerollSelection.copilot).not.toBeNull();

    engine.handleMessage('host', { type: 'confirm_reroll', dieIds: [] });
    let state = (
      await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
        (m) => m.type === 'state_update' && m.soundCue === 'reroll'
      )
    ).state;

    // Play all 4 human turns; AI responds automatically after each
    for (let turn = 0; turn < 4; turn += 1) {
      expect(state.currentTurn).toBe('pilot');
      const move = pickSafeMove(state, 'pilot');
      engine.handleMessage('host', {
        type: 'place_die',
        dieId: move.dieId,
        slotId: move.slotId,
      });

      await host.waitFor(
        (m) => m.type === 'state_update' && m.state.slots[move.slotId] !== undefined
      );

      // Wait for AI automatic response
      const afterAI = await host.waitFor<
        Extract<ServerMessage, { type: 'state_update' }>
      >((m) => m.type === 'state_update');
      state = afterAI.state;
    }

    // Round 1 complete -> Round 2 (5000ft), AI Co-Pilot starts Round 2!
    expect(state.round).toBe(2);
    expect(state.altitude).toBe(5000);
    expect(state.phase).toBe('strategy');
    expect(state.startingRole).toBe('copilot');
    expect(state.readyForRoll.copilot).toBe(true);

    // Ready for Round 2 -> AI takes Turn 1 automatically!
    engine.handleMessage('host', { type: 'ready_roll' });
    await host.waitFor(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );
    const afterAIFirst = await host.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.currentTurn === 'pilot');
    expect(afterAIFirst.state.dice.copilot.filter((d) => d.used).length).toBe(1);
  });

  it('enforces hidden dice masking, silent-cockpit chat lock, reroll, reconnect recovery, role swap, and rematch for Host+Guest', async () => {
    const engine = new LocalHostEngine({
      rng: sequenceRng([
        // Round 1 initial dice: pilot=[2,3,4,5], copilot=[2,3,4,5]
        2, 3, 4, 5, 2, 3, 4, 5,
        // Reroll results: pilot die 0 -> 1, copilot die 0 -> 6 (ready for instant crash on axis!)
        1, 6,
      ]),
    });
    activeEngines.push(engine);

    const host = new MessageRecorder();
    const guest = new MessageRecorder();
    engine.registerClient('host', host.sink);
    engine.registerClient('guest', guest.sink);

    engine.handleMessage('host', {
      type: 'create_room',
      playerName: '房主甲',
      role: 'pilot',
      scenarioId: 'yul',
      vsAI: false,
    });
    const hostJoined = await host.waitFor<
      Extract<ServerMessage, { type: 'room_joined' }>
    >((m) => m.type === 'room_joined');

    engine.handleMessage('guest', {
      type: 'join_room',
      roomCode: hostJoined.roomCode,
      playerName: '搭档乙',
    });
    const guestJoined = await guest.waitFor<
      Extract<ServerMessage, { type: 'room_joined' }>
    >((m) => m.type === 'room_joined');
    expect(guestJoined.role).toBe('copilot');

    // Lobby role swap & swap back
    engine.handleMessage('host', { type: 'select_role', role: 'copilot' });
    const swapH = await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.yourRole === 'copilot'
    );
    const swapG = await guest.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.yourRole === 'pilot'
    );
    expect(swapH.state.players.copilot?.name).toBe('房主甲');
    expect(swapG.state.players.pilot?.name).toBe('搭档乙');

    engine.handleMessage('host', { type: 'select_role', role: 'pilot' });
    await host.waitFor((m) => m.type === 'state_update' && m.state.yourRole === 'pilot');
    await guest.waitFor((m) => m.type === 'state_update' && m.state.yourRole === 'copilot');

    // Start game -> strategy -> chat allowed
    engine.handleMessage('host', { type: 'start_game' });
    await host.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');
    await guest.waitFor((m) => m.type === 'state_update' && m.state.phase === 'strategy');

    engine.handleMessage('guest', { type: 'chat', text: '我来负责襟翼和无线电！' });
    const chatH = await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'chat'
    );
    expect(chatH.state.chat.at(-1)?.text).toBe('我来负责襟翼和无线电！');

    // Both ready_roll -> placement with strict per-role dice masking!
    engine.handleMessage('host', { type: 'ready_roll' });
    engine.handleMessage('guest', { type: 'ready_roll' });

    const rollH = await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );
    const rollG = await guest.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.soundCue === 'dice_roll'
    );

    expect(rollH.state.dice.pilot.map((d) => d.value)).toEqual([2, 3, 4, 5]);
    expect(rollH.state.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);
    expect(rollG.state.dice.copilot.map((d) => d.value)).toEqual([2, 3, 4, 5]);
    expect(rollG.state.dice.pilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Chat rejected in placement for BOTH host and guest!
    engine.handleMessage('host', { type: 'chat', text: '违规发言' });
    engine.handleMessage('guest', { type: 'chat', text: '违规发言2' });
    const errH = await host.waitFor<Extract<ServerMessage, { type: 'error' }>>(
      (m) => m.type === 'error'
    );
    const errG = await guest.waitFor<Extract<ServerMessage, { type: 'error' }>>(
      (m) => m.type === 'error'
    );
    expect(errH.message).toBe('静默驾驶舱阶段禁止通话！');
    expect(errG.message).toBe('静默驾驶舱阶段禁止通话！');

    // Synchronized reroll + chat still rejected in rerolling
    engine.handleMessage('host', { type: 'initiate_reroll' });
    await host.waitFor((m) => m.type === 'state_update' && m.state.phase === 'rerolling');
    await guest.waitFor((m) => m.type === 'state_update' && m.state.phase === 'rerolling');

    engine.handleMessage('guest', { type: 'chat', text: '重掷阶段也不行' });
    const rerollChatErr = await guest.waitFor<Extract<ServerMessage, { type: 'error' }>>(
      (m) => m.type === 'error'
    );
    expect(rerollChatErr.message).toBe('静默驾驶舱阶段禁止通话！');

    engine.handleMessage('host', {
      type: 'confirm_reroll',
      dieIds: [rollH.state.dice.pilot[0].id],
    });
    engine.handleMessage('guest', {
      type: 'confirm_reroll',
      dieIds: [rollG.state.dice.copilot[0].id],
    });

    const afterRerollH = await host.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.soundCue === 'reroll');
    const afterRerollG = await guest.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.soundCue === 'reroll');

    expect(afterRerollH.state.dice.pilot.map((d) => d.value)).toEqual([1, 3, 4, 5]);
    expect(afterRerollH.state.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);
    expect(afterRerollG.state.dice.copilot.map((d) => d.value)).toEqual([6, 3, 4, 5]);
    expect(afterRerollG.state.dice.pilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Guest disconnects & reconnects mid-placement using reconnectToken
    engine.handleDisconnect('guest');
    const offlineNotice = await host.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.players.copilot?.connected === false);
    expect(offlineNotice.state.players.copilot?.connected).toBe(false);

    const guestReconnected = new MessageRecorder();
    engine.registerClient('guest_reconnected', guestReconnected.sink);
    engine.handleMessage('guest_reconnected', {
      type: 'join_room',
      roomCode: hostJoined.roomCode,
      playerName: '',
      reconnectToken: guestJoined.reconnectToken,
    });
    const rejoined = await guestReconnected.waitFor<
      Extract<ServerMessage, { type: 'room_joined' }>
    >((m) => m.type === 'room_joined');
    expect(rejoined.role).toBe('copilot');
    expect(rejoined.state.dice.copilot.map((d) => d.value)).toEqual([6, 3, 4, 5]);
    expect(rejoined.state.dice.pilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Trigger instant crash (pilot 1 vs copilot 6 on axis -> +5 -> lost)
    engine.handleMessage('host', {
      type: 'place_die',
      dieId: afterRerollH.state.dice.pilot[0].id,
      slotId: 'axis_pilot',
    });
    engine.handleMessage('guest_reconnected', {
      type: 'place_die',
      dieId: rejoined.state.dice.copilot[0].id,
      slotId: 'axis_copilot',
    });

    const crashH = await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'lost'
    );
    const crashG = await guestReconnected.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.phase === 'lost');
    expect(crashH.soundCue).toBe('crash');
    expect(crashG.state.endReasonZh).toBeTruthy();

    // Rematch with new scenario 'lhr' preserves both players in the same room
    engine.handleMessage('host', { type: 'rematch', scenarioId: 'lhr' });
    const rematchH = await host.waitFor<Extract<ServerMessage, { type: 'state_update' }>>(
      (m) => m.type === 'state_update' && m.state.phase === 'strategy'
    );
    const rematchG = await guestReconnected.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.state.phase === 'strategy');
    expect(rematchH.state.roomCode).toBe(hostJoined.roomCode);
    expect(rematchH.state.scenarioId).toBe('lhr');
    expect(rematchG.state.players.pilot?.name).toBe('房主甲');
    expect(rematchG.state.players.copilot?.name).toBe('搭档乙');
  });

  it('auto-detects ws vs p2p mode from /api/health probe', async () => {
    // 1. Static host (404 HTML like GitHub Pages) -> falls back to 'p2p'
    const detectedModes: TransportMode[] = [];
    const p2pTransport = new GameTransport(
      {
        onMessage: () => {},
        onModeChange: (m) => detectedModes.push(m),
      },
      {
        fetchFn: async () =>
          new Response('<html>404 Not Found</html>', {
            status: 404,
            headers: { 'content-type': 'text/html' },
          }),
      }
    );
    activeTransports.push(p2pTransport);
    const mode1 = await p2pTransport.connect();
    expect(mode1).toBe('p2p');
    expect(p2pTransport.mode).toBe('p2p');
    expect(detectedModes).toEqual(['p2p']);

    // 2. Local Node server ({ ok: true }) -> selects 'ws'
    const wsTransport = new GameTransport(
      { onMessage: () => {} },
      {
        wsUrl: 'ws://127.0.0.1:1/ws', // will immediately disconnect after detection
        fetchFn: async () =>
          new Response(JSON.stringify({ ok: true, rooms: 0 }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      }
    );
    activeTransports.push(wsTransport);
    const mode2 = await wsTransport.connect();
    expect(mode2).toBe('ws');
    wsTransport.disconnect();
  });

  it('connects Host and Guest end-to-end over GameTransport P2P DataChannels, retries taken Peer IDs, and keeps Solo AI offline', async () => {
    const broker = new MockPeerBroker();
    // Simulate a collision on the first candidate room code 'AAA2' -> should auto-retry 'SKY9'
    broker.reservedUnavailableIds.add(peerIdFromRoomCode('AAA2'));
    const codes = ['AAA2', 'SKY9'];
    let codeIdx = 0;

    // 1. Solo AI in P2P mode should NOT create any PeerJS peer at all!
    const soloRecorder = new MessageRecorder();
    const soloTransport = new GameTransport(
      { onMessage: soloRecorder.sink },
      {
        forceMode: 'p2p',
        peerFactory: broker.factory,
        localEngineOptions: { aiMoveDelayMs: 20 },
      }
    );
    activeTransports.push(soloTransport);
    await soloTransport.connect();

    soloTransport.send({
      type: 'create_room',
      playerName: 'SoloPilot',
      role: 'pilot',
      scenarioId: 'yul',
      vsAI: true,
    });
    const soloJoined = await soloRecorder.waitFor<
      Extract<ServerMessage, { type: 'room_joined' }>
    >((m) => m.type === 'room_joined');
    expect(soloJoined.state.aiEnabled).toBe(true);
    expect(broker.createdCount).toBe(0);

    // 2. Online P2P Host + Guest over MockPeerBroker
    const hostRecorder = new MessageRecorder();
    const guestRecorder = new MessageRecorder();

    const hostTransport = new GameTransport(
      { onMessage: hostRecorder.sink },
      {
        forceMode: 'p2p',
        peerFactory: broker.factory,
        localEngineOptions: {
          rng: sequenceRng([2, 3, 4, 5, 2, 3, 4, 5]),
          roomCodeGenerator: () => codes[codeIdx++] ?? generateAirportRoomCode(),
        },
      }
    );
    const guestTransport = new GameTransport(
      { onMessage: guestRecorder.sink },
      {
        forceMode: 'p2p',
        peerFactory: broker.factory,
      }
    );
    activeTransports.push(hostTransport, guestTransport);

    await hostTransport.connect();
    await guestTransport.connect();

    // Host creates online P2P room -> retries past taken 'AAA2', claims 'SKY9'
    hostTransport.send({
      type: 'create_room',
      playerName: '机长主机',
      role: 'pilot',
      scenarioId: 'yul',
      vsAI: false,
    });
    const hostJoined = await hostRecorder.waitFor<
      Extract<ServerMessage, { type: 'room_joined' }>
    >((m) => m.type === 'room_joined');
    expect(hostJoined.roomCode).toBe('SKY9');
    expect(broker.peers.has('skyteam-p2p-SKY9')).toBe(true);

    // Guest tries nonexistent room code first -> clear Chinese error with '不存在'
    guestTransport.send({
      type: 'join_room',
      roomCode: 'NOPE',
      playerName: '副驾访客',
    });
    const notFoundErr = await guestRecorder.waitFor<
      Extract<ServerMessage, { type: 'error' }>
    >((m) => m.type === 'error');
    expect(notFoundErr.message).toContain('不存在');

    // Guest joins real 'SKY9' room over P2P DataChannel
    guestTransport.send({
      type: 'join_room',
      roomCode: 'SKY9',
      playerName: '副驾访客',
    });
    const guestJoined = await guestRecorder.waitFor<
      Extract<ServerMessage, { type: 'room_joined' }>
    >((m) => m.type === 'room_joined');
    expect(guestJoined.role).toBe('copilot');
    expect(guestJoined.state.players.pilot?.name).toBe('机长主机');

    await hostRecorder.waitFor(
      (m) => m.type === 'state_update' && m.state.players.copilot?.name === '副驾访客'
    );

    // Start -> both ready -> verify wire-level hidden dice masking across P2P DataChannel!
    hostTransport.send({ type: 'start_game' });
    await hostRecorder.waitFor(
      (m) => m.type === 'state_update' && m.state.phase === 'strategy'
    );
    await guestRecorder.waitFor(
      (m) => m.type === 'state_update' && m.state.phase === 'strategy'
    );

    hostTransport.send({ type: 'ready_roll' });
    guestTransport.send({ type: 'ready_roll' });

    const rollH = await hostRecorder.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.soundCue === 'dice_roll');
    const rollG = await guestRecorder.waitFor<
      Extract<ServerMessage, { type: 'state_update' }>
    >((m) => m.type === 'state_update' && m.soundCue === 'dice_roll');

    expect(rollH.state.dice.pilot.map((d) => d.value)).toEqual([2, 3, 4, 5]);
    expect(rollH.state.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);
    expect(rollG.state.dice.copilot.map((d) => d.value)).toEqual([2, 3, 4, 5]);
    expect(rollG.state.dice.pilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Guest chat rejected over P2P during placement
    guestTransport.send({ type: 'chat', text: '偷看点数' });
    const silentErr = await guestRecorder.waitFor<
      Extract<ServerMessage, { type: 'error' }>
    >((m) => m.type === 'error');
    expect(silentErr.message).toBe('静默驾驶舱阶段禁止通话！');

    // Host leaves -> Guest cleanly receives room_closed!
    hostTransport.send({ type: 'leave_room' });
    const closedMsg = await guestRecorder.waitFor<
      Extract<ServerMessage, { type: 'room_closed' }>
    >((m) => m.type === 'room_closed');
    expect(closedMsg.reason).toContain('房主');
  });
});
