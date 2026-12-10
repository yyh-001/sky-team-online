import { describe, expect, it } from 'vitest';
import {
  AIRPORT_SCENARIOS,
  WEATHER_TYPES,
  getScenarioById,
  pickRandomWeather,
} from './airports';
import {
  chooseAIMove,
  chooseAIReroll,
  explainActionZh,
  getLandingChecklist,
  getTutorialRecommendation,
} from './ai';
import {
  createInitialGameState,
  getEffectiveBrakeThreshold,
  getLegalPlacements,
  initiateReroll,
  markReadyForRoll,
  placeDie,
  rollDiceForRound,
  sanitizeStateForRole,
  startGame,
  submitRerollSelection,
} from './engine';
import type { ClientMeta, GameState, Role } from './types';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function makeFixedState(
  scenarioId: string,
  pilotDice: number[],
  copilotDice: number[],
  overrides: Partial<GameState> = {}
): GameState {
  const base = startGame(createInitialGameState('TEST', scenarioId));
  const rolled = rollDiceForRound(base, () => 0.1);
  return {
    ...rolled,
    dice: {
      pilot: pilotDice.map((v, i) => ({ id: `r1_p_${i}`, value: v, used: false })),
      copilot: copilotDice.map((v, i) => ({
        id: `r1_c_${i}`,
        value: v,
        used: false,
      })),
    },
    ...overrides,
  };
}

const dummyMeta: ClientMeta = {
  players: {
    pilot: { name: '机长A', connected: true, isAI: false },
    copilot: { name: '副机长B', connected: true, isAI: false },
  },
  aiEnabled: false,
  aiRole: null,
};

describe('Sky Team Scenarios & Initialization', () => {
  it('defines 6 curated scenarios with valid tracks and modules', () => {
    expect(AIRPORT_SCENARIOS).toHaveLength(6);
    const ids = AIRPORT_SCENARIOS.map((s) => s.id);
    expect(ids).toEqual(['yul', 'lhr', 'hnd', 'osl', 'kef', 'pbh']);

    const yul = getScenarioById('yul');
    expect(yul.approachTraffic).toEqual([0, 0, 1, 2, 1, 3, 2]);
    expect(yul.difficulty).toBe(1);

    const hnd = getScenarioById('hnd');
    expect(hnd.modules.wind).toHaveLength(7);

    const osl = getScenarioById('osl');
    expect(osl.modules.kerosene).toEqual({ start: 42, leakPerRound: 1 });

    const kef = getScenarioById('kef');
    expect(kef.modules.iceBrakes).toBe(true);
    expect(kef.modules.wind).toHaveLength(7);
  });

  it('initializes lobby state and transitions cleanly through strategy -> placement', () => {
    const lobby = createInitialGameState('YUL9', 'yul');
    expect(lobby.phase).toBe('lobby');
    expect(lobby.altitude).toBe(6000);
    expect(lobby.rerollTokens).toBe(1);
    expect(lobby.blueAero).toBe(4);
    expect(lobby.orangeAero).toBe(8);
    expect(lobby.brakeThreshold).toBe(0);

    const strat = startGame(lobby);
    expect(strat.phase).toBe('strategy');
    expect(strat.startingRole).toBe('pilot');

    const r1 = markReadyForRoll(strat, 'pilot');
    expect(r1.rolled).toBe(false);
    expect(r1.state.phase).toBe('strategy');

    const r2 = markReadyForRoll(r1.state, 'copilot', makeSeededRng(42));
    expect(r2.rolled).toBe(true);
    expect(r2.state.phase).toBe('placement');
    expect(r2.state.dice.pilot).toHaveLength(4);
    expect(r2.state.dice.copilot).toHaveLength(4);
    expect(r2.state.currentTurn).toBe('pilot');
  });
});

describe('Mandatory Axis & Engine Reservation Rule', () => {
  it('forces mandatory slots when remaining dice count equals unfilled mandatory slots', () => {
    let state = makeFixedState('yul', [1, 2, 3, 4], [1, 2, 3, 4]);

    // Pilot places 2 optional slots (gear_1, coffee_1), alternating with copilot
    state = placeDie(state, 'pilot', 'r1_p_0', 'gear_1').state;
    state = placeDie(state, 'copilot', 'r1_c_0', 'flap_1').state;
    state = placeDie(state, 'pilot', 'r1_p_1', 'coffee_1').state;
    state = placeDie(state, 'copilot', 'r1_c_1', 'flap_2').state;

    // Now Pilot has 2 unused dice and BOTH axis_pilot & engine_pilot unfilled
    const pilotLegal = getLegalPlacements(state, 'pilot', 'r1_p_2').map(
      (p) => p.slotId
    );
    expect(pilotLegal.sort()).toEqual(['axis_pilot', 'engine_pilot']);

    // Attempting an optional slot (gear_2 or radio_pilot) must throw
    expect(() => placeDie(state, 'pilot', 'r1_p_2', 'gear_2')).toThrow();
    expect(() => placeDie(state, 'pilot', 'r1_p_2', 'radio_pilot')).toThrow();

    // Pilot fills axis_pilot -> Co-Pilot also has 2 unused dice and 2 mandatory slots
    state = placeDie(state, 'pilot', 'r1_p_2', 'axis_pilot').state;
    const copilotLegal = getLegalPlacements(state, 'copilot', 'r1_c_2').map(
      (p) => p.slotId
    );
    expect(copilotLegal.sort()).toEqual(['axis_copilot', 'engine_copilot']);

    // Copilot fills axis_copilot -> Pilot has 1 die left and 1 mandatory slot (engine_pilot)
    state = placeDie(state, 'copilot', 'r1_c_2', 'axis_copilot').state;
    const pilotLast = getLegalPlacements(state, 'pilot', 'r1_p_3').map(
      (p) => p.slotId
    );
    expect(pilotLast).toEqual(['engine_pilot']);
  });
});

describe('Axis, Engine, Collision, Overshoot & Switches', () => {
  it('resolves axis immediately and crashes when |axis| >= 3', () => {
    let state = makeFixedState('yul', [1, 3, 3, 3], [4, 3, 3, 3]);
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    expect(state.axis).toBe(0); // waiting for copilot

    const res = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot');
    expect(res.state.axis).toBe(3); // 4 - 1 = +3
    expect(res.state.phase).toBe('lost');
    expect(res.soundCue).toBe('crash');
  });

  it('triggers axis_warn sound when |axis| === 2 without crashing', () => {
    let state = makeFixedState('yul', [2, 3, 3, 3], [4, 3, 3, 3]);
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    const res = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot');
    expect(res.state.axis).toBe(2);
    expect(res.state.phase).toBe('placement');
    expect(res.soundCue).toBe('axis_warn');
  });

  it('computes engine movement using blueAero/orangeAero and detects mid-air collision', () => {
    // yul traffic: [0, 0, 1, 2, 1, 3, 2]
    // Start at pos 0: speed <= 4 -> 0 spaces, 5..8 -> 1 space (pos 1, safe), >=9 -> 2 spaces (pos 2 has 1 plane -> COLLISION!)
    let state = makeFixedState('yul', [5, 2, 3, 4], [4, 2, 3, 4]);
    state = placeDie(state, 'pilot', 'r1_p_0', 'engine_pilot').state;
    const res = placeDie(state, 'copilot', 'r1_c_0', 'engine_copilot');
    expect(res.state.lastSpeed).toBe(9);
    expect(res.state.lastAdvance).toBe(2);
    expect(res.state.approachPos).toBe(2);
    expect(res.state.phase).toBe('lost');
    expect(res.soundCue).toBe('crash');
  });

  it('allows clearing traffic with radio BEFORE engine resolution to avoid collision', () => {
    let state = makeFixedState('yul', [3, 5, 3, 3], [2, 4, 3, 3]);
    // Pilot uses radio with die 3 -> pos 0 + 3 - 1 = index 2 (clears the 1 plane!)
    const radioRes = placeDie(state, 'pilot', 'r1_p_0', 'radio_pilot');
    expect(radioRes.soundCue).toBe('radio_clear');
    expect(radioRes.state.approachTraffic[2]).toBe(0);

    // Copilot places engine 4, pilot places engine 5 -> speed 9 -> advances 2 spaces cleanly!
    state = placeDie(radioRes.state, 'copilot', 'r1_c_1', 'engine_copilot').state;
    const engRes = placeDie(state, 'pilot', 'r1_p_1', 'engine_pilot');
    expect(engRes.state.phase).toBe('placement');
    expect(engRes.state.approachPos).toBe(2);
    expect(engRes.soundCue).toBe('engine_move');
  });

  it('detects overshoot past airport runway', () => {
    let state = makeFixedState('yul', [4, 2, 3, 4], [4, 2, 3, 4], {
      approachPos: 6, // already at airport
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
    });
    // Speed 8 > blueAero(4) -> advance 1 -> pos 7 >= length 7 -> overshoot crash!
    state = placeDie(state, 'pilot', 'r1_p_0', 'engine_pilot').state;
    const res = placeDie(state, 'copilot', 'r1_c_0', 'engine_copilot');
    expect(res.state.phase).toBe('lost');
    expect(res.state.endReasonZh).toContain('飞越机场');
  });

  it('enforces strict ordering for flaps and brakes, any order for gears', () => {
    let state = makeFixedState('yul', [6, 4, 2, 1], [3, 2, 5, 6]);

    // Pilot CAN deploy gear_3 first (any order)
    state = placeDie(state, 'pilot', 'r1_p_0', 'gear_3').state;
    expect(state.gears).toEqual([false, false, true]);
    expect(state.blueAero).toBe(5);

    // Co-Pilot CANNOT deploy flap_2 before flap_1
    expect(() => placeDie(state, 'copilot', 'r1_c_0', 'flap_2')).toThrow();
    // Co-Pilot deploys flap_1 with 2 -> unlocks flap_2!
    state = placeDie(state, 'copilot', 'r1_c_1', 'flap_1').state;
    expect(state.flaps[0]).toBe(true);
    expect(state.orangeAero).toBe(9);

    // Pilot CANNOT deploy brake_2 (4) before brake_1 (2)
    expect(() => placeDie(state, 'pilot', 'r1_p_1', 'brake_2')).toThrow();
    // Pilot deploys brake_1 (2) -> brakeThreshold becomes 2
    state = placeDie(state, 'pilot', 'r1_p_2', 'brake_1').state;
    expect(state.brakes[0]).toBe(true);
    expect(state.brakeThreshold).toBe(2);

    // Co-Pilot can now deploy flap_2 (3) in the SAME round!
    state = placeDie(state, 'copilot', 'r1_c_0', 'flap_2').state;
    expect(state.flaps[1]).toBe(true);
    expect(state.orangeAero).toBe(10);
  });

  it('prevents reusing permanent switches in later rounds and enforces role/turn ownership', () => {
    let state = makeFixedState('yul', [1, 3, 3, 3], [1, 3, 3, 3], {
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
    });
    // Reject wrong turn & wrong role slot
    expect(() => placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot')).toThrow();
    expect(() => placeDie(state, 'pilot', 'r1_p_0', 'flap_1')).toThrow();
    expect(() => placeDie(state, 'pilot', 'r1_p_0', 'axis_copilot')).toThrow();

    // Finish round 1 after deploying gear_1 and flap_1
    state = placeDie(state, 'pilot', 'r1_p_0', 'gear_1').state;
    state = placeDie(state, 'copilot', 'r1_c_0', 'flap_1').state;
    state = placeDie(state, 'pilot', 'r1_p_1', 'axis_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_1', 'axis_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_2', 'engine_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_2', 'engine_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_3', 'coffee_1').state;
    state = placeDie(state, 'copilot', 'r1_c_3', 'coffee_2').state;

    expect(state.round).toBe(2);
    expect(state.phase).toBe('strategy');
    expect(state.startingRole).toBe('copilot');

    // Roll Round 2 with all 1s -> gear_1 and flap_1 must NOT be legal again!
    state = rollDiceForRound(state, () => 0.01);
    expect(state.currentTurn).toBe('copilot');
    const cLegal = getLegalPlacements(state, 'copilot', state.dice.copilot[0].id).map((p) => p.slotId);
    expect(cLegal).not.toContain('flap_1');
    expect(cLegal).not.toContain('flap_2'); // die value is 1; flap_2 requires 2-3

    state = placeDie(state, 'copilot', state.dice.copilot[0].id, 'axis_copilot').state;
    const pLegal = getLegalPlacements(state, 'pilot', state.dice.pilot[0].id).map((p) => p.slotId);
    expect(pLegal).not.toContain('gear_1');
  });
});

describe('Coffee & Reroll Mechanics', () => {
  it('brews coffee up to max 3 and spends coffee to adjust die values cleanly', () => {
    let state = makeFixedState('yul', [3, 3, 3, 3], [2, 2, 2, 2], {
      coffeeTokens: 2,
    });
    // Brew 1 coffee -> hits max 3
    const brew = placeDie(state, 'pilot', 'r1_p_0', 'coffee_1');
    expect(brew.state.coffeeTokens).toBe(3);
    expect(brew.soundCue).toBe('coffee_gain');

    // Co-Pilot brews while already at 3 -> stays capped at 3
    state = placeDie(brew.state, 'copilot', 'r1_c_0', 'coffee_2').state;
    expect(state.coffeeTokens).toBe(3);

    // Pilot adjusts die 3 by -1 coffee to 2 -> legally places on brake_1!
    const brk = placeDie(state, 'pilot', 'r1_p_1', 'brake_1', -1);
    expect(brk.state.coffeeTokens).toBe(2);
    expect(brk.state.brakes[0]).toBe(true);
    expect(brk.state.slots.brake_1?.value).toBe(2);
    expect(brk.state.slots.brake_1?.originalValue).toBe(3);
    expect(brk.state.slots.brake_1?.coffeeUsed).toBe(1);

    // Reject adjusting die beyond 1..6 or exceeding coffee tokens
    expect(() => placeDie(brk.state, 'copilot', 'r1_c_1', 'axis_copilot', -2)).toThrow();
    expect(() => placeDie(brk.state, 'copilot', 'r1_c_1', 'axis_copilot', 3)).toThrow();
  });

  it('handles synchronized reroll flow and preserves unselected dice', () => {
    const state = makeFixedState('yul', [1, 2, 5, 6], [6, 5, 2, 1]);
    expect(state.rerollTokens).toBe(1);

    const rerolling = initiateReroll(state, 'pilot');
    expect(rerolling.phase).toBe('rerolling');
    expect(rerolling.rerollTokens).toBe(0);

    // Pilot selects first two dice
    const pSub = submitRerollSelection(rerolling, 'pilot', ['r1_p_0', 'r1_p_1']);
    expect(pSub.completed).toBe(false);
    expect(pSub.state.phase).toBe('rerolling');

    // Copilot selects only first die; rng always returns 0.5 -> die value 4
    const cSub = submitRerollSelection(
      pSub.state,
      'copilot',
      ['r1_c_0'],
      () => 0.5
    );
    expect(cSub.completed).toBe(true);
    expect(cSub.state.phase).toBe('placement');
    expect(cSub.state.dice.pilot.map((d) => d.value)).toEqual([4, 4, 5, 6]);
    expect(cSub.state.dice.copilot.map((d) => d.value)).toEqual([4, 5, 2, 1]);

    // Reject initiating reroll when tokens === 0
    expect(() => initiateReroll(cSub.state, 'pilot')).toThrow();

    // Reject trying to reroll a used die
    const afterPlace = placeDie(cSub.state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    const withToken = { ...afterPlace, rerollTokens: 1 };
    const rr2 = initiateReroll(withToken, 'copilot');
    expect(() => submitRerollSelection(rr2, 'pilot', ['r1_p_0'])).toThrow();
  });
});

describe('Modules (Wind, Kerosene, Ice Brakes) & Final Round', () => {
  it('applies end-of-round crosswind and crashes if |axis| >= 3', () => {
    // HND round 2 has wind = +1
    let state = makeFixedState('hnd', [2, 2, 2, 2], [4, 2, 2, 2], {
      round: 2,
      altitude: 5000,
      startingRole: 'copilot',
      currentTurn: 'copilot',
      currentWind: 1,
      axis: 0,
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
    });
    // Axis becomes 0 + (4 - 2) = +2 (survives!), then at end of round wind +1 pushes axis to +3 -> CRASH!
    state = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    expect(state.axis).toBe(2);
    expect(state.phase).toBe('placement');

    state = placeDie(state, 'copilot', 'r1_c_1', 'engine_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_1', 'engine_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_2', 'radio_copilot_1').state;
    state = placeDie(state, 'pilot', 'r1_p_2', 'radio_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_3', 'coffee_1').state;
    const end = placeDie(state, 'pilot', 'r1_p_3', 'coffee_2');

    expect(end.state.axis).toBe(3);
    expect(end.state.phase).toBe('lost');
    expect(end.state.endReasonZh).toContain('横风');
  });

  it('deducts kerosene for engine speed and end-of-round leak, crashing at 0', () => {
    let state = makeFixedState('osl', [4, 2, 2, 2], [4, 2, 2, 2], {
      fuel: 8,
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
    });
    state = placeDie(state, 'pilot', 'r1_p_0', 'engine_pilot').state;
    const res = placeDie(state, 'copilot', 'r1_c_0', 'engine_copilot');
    // Speed 8 consumes remaining 8 fuel -> fuel = 0 -> immediate crash!
    expect(res.state.fuel).toBe(0);
    expect(res.state.phase).toBe('lost');
    expect(res.state.endReasonZh).toContain('燃油');
  });

  it('crashes when descending to 0ft without reaching the airport', () => {
    let state = makeFixedState('yul', [1, 1, 1, 1], [1, 1, 1, 1], {
      round: 6,
      altitude: 1000,
      startingRole: 'copilot',
      currentTurn: 'copilot',
      approachPos: 5, // 1 space short of airport index 6
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
    });
    // Speed 2 <= blueAero 4 -> advances 0 -> stays at 5 -> end of round 6 enters 0ft -> CRASH!
    state = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_1', 'engine_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_1', 'engine_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_2', 'radio_copilot_1').state;
    state = placeDie(state, 'pilot', 'r1_p_2', 'radio_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_3', 'coffee_1').state;
    const end = placeDie(state, 'pilot', 'r1_p_3', 'coffee_2');

    expect(end.state.altitude).toBe(0);
    expect(end.state.phase).toBe('lost');
    expect(end.state.endReasonZh).toContain('未能抵达机场跑道');
  });

  it('enforces iceBrakes (-1 threshold) on KEF final touchdown', () => {
    let state = makeFixedState('kef', [3, 2, 2, 2], [3, 2, 2, 2], {
      round: 7,
      altitude: 0,
      startingRole: 'pilot',
      currentTurn: 'pilot',
      approachPos: 6,
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
      gears: [true, true, true],
      flaps: [true, true, true, true],
      brakes: [true, true, true],
      brakeThreshold: 6,
    });
    expect(getEffectiveBrakeThreshold(state)).toBe(5);
    // Speed 3 + 3 = 6 > 5 -> runway overshoot on ice!
    state = placeDie(state, 'pilot', 'r1_p_0', 'engine_pilot').state;
    const res = placeDie(state, 'copilot', 'r1_c_0', 'engine_copilot');
    expect(res.state.phase).toBe('lost');
    expect(res.state.endReasonZh).toContain('冲出跑道');
  });

  it('wins when all Round 7 final landing checklist items succeed', () => {
    let state = makeFixedState('yul', [2, 3, 1, 2], [2, 3, 1, 2], {
      round: 7,
      altitude: 0,
      startingRole: 'pilot',
      currentTurn: 'pilot',
      approachPos: 6,
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
      axis: 0,
      gears: [true, true, true],
      flaps: [true, true, true, true],
      brakes: [true, true, true],
      brakeThreshold: 6,
    });
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_1', 'engine_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_1', 'engine_copilot').state; // speed 6 <= 6
    state = placeDie(state, 'pilot', 'r1_p_2', 'radio_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_2', 'radio_copilot_1').state;
    state = placeDie(state, 'pilot', 'r1_p_3', 'coffee_1').state;
    const end = placeDie(state, 'copilot', 'r1_c_3', 'coffee_2');

    expect(end.state.phase).toBe('won');
    expect(end.soundCue).toBe('victory');
    expect(end.state.endReasonZh).toContain('完美着陆');
  });

  it('reports all failed Round 7 landing checklist items clearly', () => {
    let state = makeFixedState('yul', [2, 2, 1, 1], [3, 2, 1, 1], {
      round: 7,
      altitude: 0,
      startingRole: 'pilot',
      currentTurn: 'pilot',
      approachPos: 6,
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
      axis: 0,
      gears: [true, true, false], // missing 1 gear
      flaps: [true, true, true, false], // missing 1 flap
      brakes: [true, true, true],
      brakeThreshold: 6,
    });
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot').state; // axis = +1 (not level!)
    state = placeDie(state, 'pilot', 'r1_p_1', 'engine_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_1', 'engine_copilot').state; // speed 4 <= 6
    state = placeDie(state, 'pilot', 'r1_p_2', 'radio_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_2', 'radio_copilot_1').state;
    state = placeDie(state, 'pilot', 'r1_p_3', 'coffee_1').state;
    const end = placeDie(state, 'copilot', 'r1_c_3', 'coffee_2');

    expect(end.state.phase).toBe('lost');
    expect(end.soundCue).toBe('crash');
    expect(end.state.endReasonZh).toContain('机身未拉平');
    expect(end.state.endReasonZh).toContain('起落架未全部放下');
    expect(end.state.endReasonZh).toContain('襟翼未全部展开');
  });

  it('grants +1 reroll token when descending to 2000ft (Round 5)', () => {
    let state = makeFixedState('yul', [2, 2, 2, 2], [2, 2, 2, 2], {
      round: 4,
      altitude: 3000,
      startingRole: 'copilot',
      currentTurn: 'copilot',
      rerollTokens: 1,
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
    });
    state = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_1', 'engine_copilot').state;
    state = placeDie(state, 'pilot', 'r1_p_1', 'engine_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_2', 'radio_copilot_1').state;
    state = placeDie(state, 'pilot', 'r1_p_2', 'radio_pilot').state;
    state = placeDie(state, 'copilot', 'r1_c_3', 'coffee_1').state;
    const end = placeDie(state, 'pilot', 'r1_p_3', 'coffee_2');

    expect(end.state.round).toBe(5);
    expect(end.state.altitude).toBe(2000);
    expect(end.state.rerollTokens).toBe(2);
    expect(end.state.startingRole).toBe('pilot');
  });
});

describe('Hidden Dice Masking (sanitizeStateForRole)', () => {
  it('masks opponent unplaced dice as 0 during placement and rerolling', () => {
    let state = makeFixedState('yul', [2, 4, 5, 6], [1, 3, 5, 6]);
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;

    const pilotView = sanitizeStateForRole(state, 'pilot', dummyMeta);
    expect(pilotView.yourRole).toBe('pilot');
    expect(pilotView.dice.pilot.map((d) => d.value)).toEqual([2, 4, 5, 6]);
    // Copilot has 4 unused dice -> all MUST be 0!
    expect(pilotView.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    const copilotView = sanitizeStateForRole(state, 'copilot', dummyMeta);
    // Pilot's first die is USED (already public on board), rest 3 unused MUST be 0!
    expect(copilotView.dice.pilot.map((d) => d.value)).toEqual([2, 0, 0, 0]);
    expect(copilotView.dice.copilot.map((d) => d.value)).toEqual([1, 3, 5, 6]);

    // Spectator view masks ALL unplaced dice
    const specView = sanitizeStateForRole(state, null, dummyMeta);
    expect(specView.dice.pilot.map((d) => d.value)).toEqual([2, 0, 0, 0]);
    expect(specView.dice.copilot.map((d) => d.value)).toEqual([0, 0, 0, 0]);

    // Original state must remain untouched
    expect(state.dice.copilot.map((d) => d.value)).toEqual([1, 3, 5, 6]);
  });
});

describe('AI Partner Full-Game Compliance & Intelligence', () => {
  it('never makes an illegal move across full AI-vs-AI simulations and can win YUL', () => {
    let wins = 0;
    const totalGames = 25;

    for (let g = 0; g < totalGames; g += 1) {
      const rng = makeSeededRng(1000 + g * 37);
      let state = startGame(createInitialGameState(`AI${g}`, 'yul'));
      let safetySteps = 0;

      while (state.phase !== 'won' && state.phase !== 'lost') {
        safetySteps += 1;
        expect(safetySteps).toBeLessThan(120);

        if (state.phase === 'strategy') {
          state = rollDiceForRound(state, rng);
        } else if (state.phase === 'placement') {
          const role: Role = state.currentTurn;
          const move = chooseAIMove(state, role);
          state = placeDie(
            state,
            role,
            move.dieId,
            move.slotId,
            move.coffeeDelta
          ).state;
        }
      }

      if (state.phase === 'won') wins += 1;
    }

    // Smart AI pair should win a meaningful share of standard YUL games
    expect(wins).toBeGreaterThanOrEqual(5);
  });

  it('plays legally across all 6 scenarios and returns valid reroll selections', () => {
    for (const scenario of AIRPORT_SCENARIOS) {
      const rng = makeSeededRng(777);
      let state = startGame(createInitialGameState('SIM', scenario.id));
      state = rollDiceForRound(state, rng);

      // Test reroll selection validity
      const rerolling = initiateReroll(state, 'pilot');
      const pIds = chooseAIReroll(rerolling, 'pilot');
      const cIds = chooseAIReroll(rerolling, 'copilot');
      const s1 = submitRerollSelection(rerolling, 'pilot', pIds, rng);
      const s2 = submitRerollSelection(s1.state, 'copilot', cIds, rng);
      expect(s2.completed).toBe(true);
      state = s2.state;

      // Play through to game end without any illegal moves
      let steps = 0;
      while (state.phase !== 'won' && state.phase !== 'lost') {
        steps += 1;
        expect(steps).toBeLessThan(120);
        if (state.phase === 'strategy') {
          state = rollDiceForRound(state, rng);
        } else {
          const move = chooseAIMove(state, state.currentTurn);
          state = placeDie(
            state,
            state.currentTurn,
            move.dieId,
            move.slotId,
            move.coffeeDelta
          ).state;
        }
      }
      expect(['won', 'lost']).toContain(state.phase);
      expect(state.endReasonZh).toBeTruthy();
    }
  });
});

describe('Interactive Flight School Tutorial Helpers', () => {
  it('always recommends a legal move on masked ClientGameState without relying on hidden opponent dice', () => {
    const rng = makeSeededRng(2026);
    let state = startGame(createInitialGameState('TUT1', 'yul'));
    state = rollDiceForRound(state, rng);

    // Run through multiple turns verifying masked ClientGameState recommendation is always strictly legal
    for (let turn = 0; turn < 8 && state.phase === 'placement'; turn += 1) {
      const activeRole = state.currentTurn;
      const otherRole: Role = activeRole === 'pilot' ? 'copilot' : 'pilot';
      const masked = sanitizeStateForRole(state, activeRole, dummyMeta);

      // Confirm opponent unplaced dice really are 0
      expect(
        masked.dice[otherRole].filter((d) => !d.used).every((d) => d.value === 0)
      ).toBe(true);

      // Off-turn role gets null
      expect(getTutorialRecommendation(masked, otherRole)).toBeNull();

      const rec = getTutorialRecommendation(masked, activeRole);
      expect(rec).not.toBeNull();
      expect(rec!.titleZh.length).toBeGreaterThan(2);
      expect(rec!.reasonZh.length).toBeGreaterThan(6);
      expect(rec!.ruleTipZh.length).toBeGreaterThan(6);

      // Verify recommended move is strictly legal on real state and executes cleanly
      const legal = getLegalPlacements(state, activeRole, rec!.dieId, rec!.coffeeDelta);
      expect(legal.some((p) => p.slotId === rec!.slotId)).toBe(true);

      state = placeDie(state, activeRole, rec!.dieId, rec!.slotId, rec!.coffeeDelta).state;
    }
  });

  it('returns null outside placement phase and builds accurate 6-item landing checklist', () => {
    const strat = startGame(createInitialGameState('TUT2', 'yul'));
    expect(getTutorialRecommendation(strat, 'pilot')).toBeNull();

    const startChecklist = getLandingChecklist(strat);
    expect(startChecklist).toHaveLength(6);
    expect(startChecklist.map((i) => i.id)).toEqual([
      'approach',
      'traffic',
      'axis',
      'gears',
      'flaps',
      'brakes',
    ]);
    expect(startChecklist.find((i) => i.id === 'axis')?.done).toBe(true);
    expect(startChecklist.find((i) => i.id === 'approach')?.done).toBe(false);
    expect(startChecklist.find((i) => i.id === 'gears')?.detailZh).toBe('0/3');
    expect(startChecklist.find((i) => i.id === 'flaps')?.detailZh).toBe('0/4');

    // Ready-to-win state: all 6 checklist items must be done=true
    const winningReady = makeFixedState('yul', [2, 2, 1, 1], [2, 2, 1, 1], {
      round: 7,
      altitude: 0,
      approachPos: 6,
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
      axis: 0,
      gears: [true, true, true],
      flaps: [true, true, true, true],
      brakes: [true, true, true],
      brakeThreshold: 6,
      lastSpeed: 4,
    });
    const winChecklist = getLandingChecklist(winningReady);
    expect(winChecklist.every((i) => i.done)).toBe(true);

    // Axis danger state flags urgent=true
    const tilted = { ...winningReady, axis: 2 };
    const axisItem = getLandingChecklist(tilted).find((i) => i.id === 'axis')!;
    expect(axisItem.done).toBe(false);
    expect(axisItem.urgent).toBe(true);
  });

  it('narrates partner moves clearly including mid-round placements and round-ending 8th die', () => {
    let state = makeFixedState('yul', [3, 4, 2, 5], [3, 2, 4, 1], {
      approachTraffic: [0, 0, 1, 2, 1, 3, 2],
    });
    // Pilot places axis 3
    state = placeDie(state, 'pilot', 'r1_p_0', 'axis_pilot').state;
    const prevMasked = sanitizeStateForRole(state, 'pilot', dummyMeta);

    // Copilot places axis 3 -> resolves to 0°!
    const afterAxis = placeDie(state, 'copilot', 'r1_c_0', 'axis_copilot').state;
    const nextMasked = sanitizeStateForRole(afterAxis, 'pilot', dummyMeta);
    const axisStory = explainActionZh(prevMasked, nextMasked, 'copilot');
    expect(axisStory).toContain('副驾');
    expect(axisStory).toContain('机翼轴线');
    expect(axisStory).toContain('0°');

    // Copilot clears traffic via radio (pos 0 + die 3 - 1 = index 2)
    let st2 = makeFixedState('yul', [3, 4, 2, 5], [3, 2, 4, 1]);
    st2 = placeDie(st2, 'pilot', 'r1_p_0', 'axis_pilot').state;
    const beforeRadio = sanitizeStateForRole(st2, 'pilot', dummyMeta);
    const afterRadio = placeDie(st2, 'copilot', 'r1_c_0', 'radio_copilot_1').state;
    const radioStory = explainActionZh(
      beforeRadio,
      sanitizeStateForRole(afterRadio, 'pilot', dummyMeta),
      'copilot'
    );
    expect(radioStory).toContain('无线电');
    expect(radioStory).toContain('清除');

    // Round-ending 8th die placement resets slots -> still narrates descent cleanly!
    let st3 = makeFixedState('yul', [2, 2, 2, 2], [2, 2, 2, 2], {
      approachTraffic: [0, 0, 0, 0, 0, 0, 0],
    });
    st3 = placeDie(st3, 'pilot', 'r1_p_0', 'axis_pilot').state;
    st3 = placeDie(st3, 'copilot', 'r1_c_0', 'axis_copilot').state;
    st3 = placeDie(st3, 'pilot', 'r1_p_1', 'engine_pilot').state;
    st3 = placeDie(st3, 'copilot', 'r1_c_1', 'engine_copilot').state;
    st3 = placeDie(st3, 'pilot', 'r1_p_2', 'radio_pilot').state;
    st3 = placeDie(st3, 'copilot', 'r1_c_2', 'radio_copilot_1').state;
    st3 = placeDie(st3, 'pilot', 'r1_p_3', 'coffee_1').state;
    const beforeLast = sanitizeStateForRole(st3, 'pilot', dummyMeta);
    const afterLast = placeDie(st3, 'copilot', 'r1_c_3', 'coffee_2').state;
    const endStory = explainActionZh(
      beforeLast,
      sanitizeStateForRole(afterLast, 'pilot', dummyMeta),
      'copilot'
    );
    expect(endStory).toContain('5000ft');
  });
});

describe('Synced Random Weather', () => {
  it('rolls all 5 weather types across scenarios and preserves synced weather on ClientGameState', () => {
    for (const scenario of AIRPORT_SCENARIOS) {
      const seen = new Set<string>();
      const rng = makeSeededRng(1001 + scenario.id.charCodeAt(0));
      for (let i = 0; i < 120; i++) {
        const w = pickRandomWeather(scenario.id, rng);
        expect(WEATHER_TYPES).toContain(w);
        seen.add(w);
      }
      // Every airport must be capable of rolling all 5 weathers (never locked!)
      expect(seen.size).toBe(5);
    }

    const initial = createInitialGameState('WX01', 'hnd', makeSeededRng(42));
    expect(WEATHER_TYPES).toContain(initial.weather);
    const started = startGame(initial);
    expect(WEATHER_TYPES).toContain(started.weather);
    const pilotView = sanitizeStateForRole(started, 'pilot', dummyMeta);
    const copilotView = sanitizeStateForRole(started, 'copilot', dummyMeta);
    expect(pilotView.weather).toBe(started.weather);
    expect(copilotView.weather).toBe(started.weather);
  });
});
