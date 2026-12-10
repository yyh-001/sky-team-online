import { DEFAULT_SCENARIO_ID, getScenarioById, pickRandomWeather } from './airports';
import type {
  ClientGameState,
  ClientMeta,
  Die,
  GameEventLog,
  GameState,
  LegalPlacement,
  PlacementResult,
  Role,
  SlotId,
  SoundCue,
} from './types';

export { pickRandomWeather };

export const MAX_ROUNDS = 7;
export const ROUND_ALTITUDES = [6000, 5000, 4000, 3000, 2000, 1000, 0] as const;

export const ALL_SLOTS: readonly SlotId[] = [
  'axis_pilot',
  'axis_copilot',
  'engine_pilot',
  'engine_copilot',
  'radio_pilot',
  'radio_copilot_1',
  'radio_copilot_2',
  'gear_1',
  'gear_2',
  'gear_3',
  'flap_1',
  'flap_2',
  'flap_3',
  'flap_4',
  'brake_1',
  'brake_2',
  'brake_3',
  'coffee_1',
  'coffee_2',
  'coffee_3',
] as const;

export interface SlotDefinition {
  id: SlotId;
  owner: Role | 'any';
  mandatory: boolean;
  allowedValues: readonly number[];
  labelZh: string;
}

export const SLOT_DEFINITIONS: Record<SlotId, SlotDefinition> = {
  axis_pilot: {
    id: 'axis_pilot',
    owner: 'pilot',
    mandatory: true,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '机长轴线',
  },
  axis_copilot: {
    id: 'axis_copilot',
    owner: 'copilot',
    mandatory: true,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '副机长轴线',
  },
  engine_pilot: {
    id: 'engine_pilot',
    owner: 'pilot',
    mandatory: true,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '机长引擎',
  },
  engine_copilot: {
    id: 'engine_copilot',
    owner: 'copilot',
    mandatory: true,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '副机长引擎',
  },
  radio_pilot: {
    id: 'radio_pilot',
    owner: 'pilot',
    mandatory: false,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '机长无线电',
  },
  radio_copilot_1: {
    id: 'radio_copilot_1',
    owner: 'copilot',
    mandatory: false,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '副机长无线电 1',
  },
  radio_copilot_2: {
    id: 'radio_copilot_2',
    owner: 'copilot',
    mandatory: false,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '副机长无线电 2',
  },
  gear_1: {
    id: 'gear_1',
    owner: 'pilot',
    mandatory: false,
    allowedValues: [1, 2],
    labelZh: '起落架 1 (1-2)',
  },
  gear_2: {
    id: 'gear_2',
    owner: 'pilot',
    mandatory: false,
    allowedValues: [3, 4],
    labelZh: '起落架 2 (3-4)',
  },
  gear_3: {
    id: 'gear_3',
    owner: 'pilot',
    mandatory: false,
    allowedValues: [5, 6],
    labelZh: '起落架 3 (5-6)',
  },
  flap_1: {
    id: 'flap_1',
    owner: 'copilot',
    mandatory: false,
    allowedValues: [1, 2],
    labelZh: '襟翼 1 (1-2)',
  },
  flap_2: {
    id: 'flap_2',
    owner: 'copilot',
    mandatory: false,
    allowedValues: [2, 3],
    labelZh: '襟翼 2 (2-3)',
  },
  flap_3: {
    id: 'flap_3',
    owner: 'copilot',
    mandatory: false,
    allowedValues: [4, 5],
    labelZh: '襟翼 3 (4-5)',
  },
  flap_4: {
    id: 'flap_4',
    owner: 'copilot',
    mandatory: false,
    allowedValues: [5, 6],
    labelZh: '襟翼 4 (5-6)',
  },
  brake_1: {
    id: 'brake_1',
    owner: 'pilot',
    mandatory: false,
    allowedValues: [2],
    labelZh: '刹车 1 (2)',
  },
  brake_2: {
    id: 'brake_2',
    owner: 'pilot',
    mandatory: false,
    allowedValues: [4],
    labelZh: '刹车 2 (4)',
  },
  brake_3: {
    id: 'brake_3',
    owner: 'pilot',
    mandatory: false,
    allowedValues: [6],
    labelZh: '刹车 3 (6)',
  },
  coffee_1: {
    id: 'coffee_1',
    owner: 'any',
    mandatory: false,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '咖啡机 1',
  },
  coffee_2: {
    id: 'coffee_2',
    owner: 'any',
    mandatory: false,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '咖啡机 2',
  },
  coffee_3: {
    id: 'coffee_3',
    owner: 'any',
    mandatory: false,
    allowedValues: [1, 2, 3, 4, 5, 6],
    labelZh: '咖啡机 3',
  },
};

let logSequence = 0;

function makeLog(
  round: number,
  messageZh: string,
  type: GameEventLog['type']
): GameEventLog {
  logSequence += 1;
  return {
    id: `log_${round}_${logSequence}`,
    round,
    messageZh,
    type,
  };
}

function roleLabelZh(role: Role): string {
  return role === 'pilot' ? '机长' : '副机长';
}

function formatAxis(axis: number): string {
  if (axis === 0) return '0（水平）';
  return axis > 0 ? `+${axis}（右倾）` : `${axis}（左倾）`;
}

export function getAltitudeForRound(round: number): number {
  return Math.max(0, (MAX_ROUNDS - round) * 1000);
}

export function getStartingRoleForRound(round: number): Role {
  return round % 2 === 1 ? 'pilot' : 'copilot';
}

export function getMandatorySlotsForRole(role: Role): SlotId[] {
  return role === 'pilot'
    ? ['axis_pilot', 'engine_pilot']
    : ['axis_copilot', 'engine_copilot'];
}

export function getEffectiveBrakeThreshold(state: GameState): number {
  const scenario = getScenarioById(state.scenarioId);
  if (scenario.modules.iceBrakes) {
    return Math.max(0, state.brakeThreshold - 1);
  }
  return state.brakeThreshold;
}

export function cloneGameState(state: GameState): GameState {
  return {
    ...state,
    approachTraffic: [...state.approachTraffic],
    gears: [...state.gears] as [boolean, boolean, boolean],
    flaps: [...state.flaps] as [boolean, boolean, boolean, boolean],
    brakes: [...state.brakes] as [boolean, boolean, boolean],
    slots: Object.fromEntries(
      Object.entries(state.slots).map(([k, v]) => [k, v ? { ...v } : v])
    ) as GameState['slots'],
    dice: {
      pilot: state.dice.pilot.map((d) => ({ ...d })),
      copilot: state.dice.copilot.map((d) => ({ ...d })),
    },
    readyForRoll: { ...state.readyForRoll },
    rerollSelection: {
      pilot: state.rerollSelection.pilot
        ? [...state.rerollSelection.pilot]
        : null,
      copilot: state.rerollSelection.copilot
        ? [...state.rerollSelection.copilot]
        : null,
    },
    logs: state.logs.map((l) => ({ ...l })),
    chat: state.chat.map((c) => ({ ...c })),
  };
}

function rollDieValue(rng: () => number): number {
  const raw = Math.floor(rng() * 6) + 1;
  return Math.min(6, Math.max(1, raw));
}

export function createInitialGameState(
  roomCode: string,
  scenarioId: string = DEFAULT_SCENARIO_ID,
  rng: () => number = Math.random
): GameState {
  const scenario = getScenarioById(scenarioId);
  const startFuel = scenario.modules.kerosene?.start;
  return {
    roomCode,
    scenarioId: scenario.id,
    weather: pickRandomWeather(scenario.id, rng),
    phase: 'lobby',
    round: 1,
    altitude: 6000,
    startingRole: 'pilot',
    currentTurn: 'pilot',
    approachPos: 0,
    approachTraffic: [...scenario.approachTraffic],
    axis: 0,
    blueAero: 4,
    orangeAero: 8,
    brakeThreshold: 0,
    gears: [false, false, false],
    flaps: [false, false, false, false],
    brakes: [false, false, false],
    coffeeTokens: 0,
    rerollTokens: 1,
    fuel: startFuel,
    maxFuel: startFuel,
    currentWind: scenario.modules.wind?.[0] ?? 0,
    slots: {},
    dice: {
      pilot: [],
      copilot: [],
    },
    readyForRoll: {
      pilot: false,
      copilot: false,
    },
    rerollSelection: {
      pilot: null,
      copilot: null,
    },
    lastSpeed: null,
    lastAdvance: null,
    endReasonZh: null,
    logs: [],
    chat: [],
  };
}

export function startGame(
  state: GameState,
  scenarioIdOverride?: string
): GameState {
  const scenario = getScenarioById(scenarioIdOverride ?? state.scenarioId);
  const fresh = createInitialGameState(state.roomCode, scenario.id);
  fresh.phase = 'strategy';
  fresh.chat = state.chat.map((c) => ({ ...c }));
  fresh.logs = [
    makeLog(
      1,
      `航班起航！目标机场：${scenario.code} ${scenario.nameZh}（6000ft，机长先手）。请先讨论战术，双方准备就绪后掷骰。`,
      'info'
    ),
  ];
  return fresh;
}

export function rollDiceForRound(
  state: GameState,
  rng: () => number = Math.random
): GameState {
  if (state.phase !== 'strategy') {
    throw new Error('当前阶段无法掷骰。');
  }
  const next = cloneGameState(state);
  const createFour = (role: Role): Die[] =>
    Array.from({ length: 4 }, (_, idx) => ({
      id: `r${next.round}_${role === 'pilot' ? 'p' : 'c'}_${idx}`,
      value: rollDieValue(rng),
      used: false,
    }));

  next.dice = {
    pilot: createFour('pilot'),
    copilot: createFour('copilot'),
  };
  next.slots = {};
  next.phase = 'placement';
  next.currentTurn = next.startingRole;
  next.readyForRoll = { pilot: false, copilot: false };
  next.rerollSelection = { pilot: null, copilot: null };
  next.logs.push(
    makeLog(
      next.round,
      `第 ${next.round} 回合（${next.altitude}ft）掷骰完成！进入静默驾驶舱，${roleLabelZh(next.startingRole)}先手放置骰子。`,
      'info'
    )
  );
  return next;
}

export function markReadyForRoll(
  state: GameState,
  role: Role,
  rng: () => number = Math.random
): { state: GameState; rolled: boolean } {
  if (state.phase !== 'strategy') {
    throw new Error('仅可在战略沟通阶段点击准备掷骰。');
  }
  const next = cloneGameState(state);
  next.readyForRoll[role] = true;
  if (next.readyForRoll.pilot && next.readyForRoll.copilot) {
    return { state: rollDiceForRound(next, rng), rolled: true };
  }
  return { state: next, rolled: false };
}

function isSlotPermanentlyAvailable(state: GameState, slotId: SlotId): boolean {
  switch (slotId) {
    case 'gear_1':
      return !state.gears[0];
    case 'gear_2':
      return !state.gears[1];
    case 'gear_3':
      return !state.gears[2];
    case 'flap_1':
      return !state.flaps[0];
    case 'flap_2':
      return state.flaps[0] && !state.flaps[1];
    case 'flap_3':
      return state.flaps[1] && !state.flaps[2];
    case 'flap_4':
      return state.flaps[2] && !state.flaps[3];
    case 'brake_1':
      return !state.brakes[0];
    case 'brake_2':
      return state.brakes[0] && !state.brakes[1];
    case 'brake_3':
      return state.brakes[1] && !state.brakes[2];
    default:
      return true;
  }
}

function buildPlacementPreview(
  state: GameState,
  role: Role,
  slotId: SlotId,
  adjustedValue: number,
  coffeeUsed: number
): LegalPlacement {
  const base: LegalPlacement = {
    slotId,
    adjustedValue,
    coffeeUsed,
    previewZh: SLOT_DEFINITIONS[slotId].labelZh,
    riskLevel: 'safe',
  };

  if (slotId === 'axis_pilot' || slotId === 'axis_copilot') {
    const partnerSlot: SlotId =
      slotId === 'axis_pilot' ? 'axis_copilot' : 'axis_pilot';
    const partnerPlaced = state.slots[partnerSlot];
    if (partnerPlaced) {
      const pilotVal =
        slotId === 'axis_pilot' ? adjustedValue : partnerPlaced.value;
      const copilotVal =
        slotId === 'axis_copilot' ? adjustedValue : partnerPlaced.value;
      const projectedAxis = state.axis + (copilotVal - pilotVal);
      base.projectedAxis = projectedAxis;
      if (Math.abs(projectedAxis) >= 3) {
        base.riskLevel = 'danger';
        base.previewZh = `危险！轴线将变为 ${formatAxis(projectedAxis)}，机身立即侧翻坠毁！`;
      } else if (state.altitude === 0 && projectedAxis !== 0) {
        base.riskLevel = 'danger';
        base.previewZh = `警告！最终着陆要求轴线归零，当前将变为 ${formatAxis(projectedAxis)}。`;
      } else if (Math.abs(projectedAxis + state.currentWind) >= 3) {
        base.riskLevel = 'danger';
        base.previewZh = `危险！轴线变为 ${formatAxis(projectedAxis)}，回合末横风 (${state.currentWind > 0 ? '+' : ''}${state.currentWind}) 将导致侧翻！`;
      } else if (Math.abs(projectedAxis) === 2) {
        base.riskLevel = 'warn';
        base.previewZh = `注意：轴线将倾斜至 ${formatAxis(projectedAxis)}（临界值）。`;
      } else {
        base.riskLevel = 'safe';
        base.previewZh = `轴线结算后为 ${formatAxis(projectedAxis)}。`;
      }
    } else {
      base.previewZh = `锁定${roleLabelZh(role)}轴线点数 ${adjustedValue}（等待搭档配平）。`;
    }
    return base;
  }

  if (slotId === 'engine_pilot' || slotId === 'engine_copilot') {
    const partnerSlot: SlotId =
      slotId === 'engine_pilot' ? 'engine_copilot' : 'engine_pilot';
    const partnerPlaced = state.slots[partnerSlot];
    if (partnerPlaced) {
      const pilotVal =
        slotId === 'engine_pilot' ? adjustedValue : partnerPlaced.value;
      const copilotVal =
        slotId === 'engine_copilot' ? adjustedValue : partnerPlaced.value;
      const speed = pilotVal + copilotVal;
      base.projectedSpeed = speed;

      if (state.altitude === 0) {
        base.projectedAdvance = 0;
        const effBrake = getEffectiveBrakeThreshold(state);
        if (speed > effBrake) {
          base.riskLevel = 'danger';
          base.previewZh = `危险！着陆速度 ${speed} > 有效刹车阈值 ${effBrake}，将冲出跑道！`;
        } else {
          base.riskLevel = 'safe';
          base.previewZh = `着陆速度 ${speed} ≤ 有效刹车阈值 ${effBrake}，安全刹停！`;
        }
        return base;
      }

      const advance =
        speed <= state.blueAero ? 0 : speed <= state.orangeAero ? 1 : 2;
      base.projectedAdvance = advance;

      let collision = false;
      let overshoot = false;
      for (let step = 1; step <= advance; step += 1) {
        const nextPos = state.approachPos + step;
        if (nextPos >= state.approachTraffic.length) {
          overshoot = true;
          break;
        }
        if (state.approachTraffic[nextPos] > 0) {
          collision = true;
          break;
        }
      }
      const fuelOut =
        state.fuel !== undefined && state.fuel - speed <= 0;

      if (overshoot) {
        base.riskLevel = 'danger';
        base.previewZh = `危险！总推力 ${speed}（前进 ${advance} 格）将飞越机场跑道！`;
      } else if (collision) {
        base.riskLevel = 'danger';
        base.previewZh = `危险！总推力 ${speed}（前进 ${advance} 格）将与前方飞机相撞！`;
      } else if (fuelOut) {
        base.riskLevel = 'danger';
        base.previewZh = `危险！总推力 ${speed} 将耗尽剩余燃油（${state.fuel}）！`;
      } else {
        base.riskLevel = 'safe';
        base.previewZh = `总推力 ${speed} → 前进 ${advance} 格${state.fuel !== undefined ? `（耗油 ${speed}）` : ''}。`;
      }
    } else {
      base.previewZh = `锁定${roleLabelZh(role)}引擎推力 ${adjustedValue}（等待搭档叠加）。`;
    }
    return base;
  }

  if (
    slotId === 'radio_pilot' ||
    slotId === 'radio_copilot_1' ||
    slotId === 'radio_copilot_2'
  ) {
    const targetIdx = state.approachPos + adjustedValue - 1;
    base.radioTargetIndex = targetIdx;
    const hasPlane =
      targetIdx >= 0 &&
      targetIdx < state.approachTraffic.length &&
      state.approachTraffic[targetIdx] > 0;
    base.radioWillClear = hasPlane;
    if (hasPlane) {
      const dist = adjustedValue - 1;
      base.riskLevel = 'safe';
      base.previewZh =
        dist === 0
          ? '无线电引导：清除当前所在格的 1 架飞机。'
          : `无线电引导：清除前方第 ${dist} 格的 1 架飞机。`;
    } else {
      base.riskLevel = 'warn';
      base.previewZh = '该距离航道无飞机可清除（可作弃骰使用）。';
    }
    return base;
  }

  if (slotId === 'gear_1' || slotId === 'gear_2' || slotId === 'gear_3') {
    base.previewZh = `展开${SLOT_DEFINITIONS[slotId].labelZh}：蓝色气动阈值 ${state.blueAero} → ${state.blueAero + 1}。`;
    return base;
  }

  if (
    slotId === 'flap_1' ||
    slotId === 'flap_2' ||
    slotId === 'flap_3' ||
    slotId === 'flap_4'
  ) {
    base.previewZh = `展开${SLOT_DEFINITIONS[slotId].labelZh}：橙色气动阈值 ${state.orangeAero} → ${state.orangeAero + 1}。`;
    return base;
  }

  if (slotId === 'brake_1' || slotId === 'brake_2' || slotId === 'brake_3') {
    const nextThreshold =
      slotId === 'brake_1' ? 2 : slotId === 'brake_2' ? 4 : 6;
    base.previewZh = `启用${SLOT_DEFINITIONS[slotId].labelZh}：刹车阈值提升至 ${nextThreshold}。`;
    return base;
  }

  if (slotId === 'coffee_1' || slotId === 'coffee_2' || slotId === 'coffee_3') {
    base.previewZh =
      state.coffeeTokens < 3
        ? `冲泡咖啡：专注标记 ${state.coffeeTokens} → ${state.coffeeTokens + 1}/3。`
        : '专注标记已满（3/3，此槽仅作为弃骰使用）。';
    return base;
  }

  return base;
}

export function getLegalPlacements(
  state: GameState,
  role: Role,
  dieId: string,
  coffeeDelta: number = 0
): LegalPlacement[] {
  if (state.phase !== 'placement' || state.currentTurn !== role) {
    return [];
  }
  if (!Number.isInteger(coffeeDelta)) {
    return [];
  }
  const coffeeUsed = Math.abs(coffeeDelta);
  if (coffeeUsed > state.coffeeTokens) {
    return [];
  }

  const die = state.dice[role].find((d) => d.id === dieId && !d.used);
  if (!die) {
    return [];
  }

  const adjustedValue = die.value + coffeeDelta;
  if (adjustedValue < 1 || adjustedValue > 6) {
    return [];
  }

  const unplacedCount = state.dice[role].filter((d) => !d.used).length;
  const unfilledMandatory = getMandatorySlotsForRole(role).filter(
    (s) => !state.slots[s]
  );
  const mustPlaceMandatory = unplacedCount <= unfilledMandatory.length;

  const legal: LegalPlacement[] = [];

  for (const slotId of ALL_SLOTS) {
    if (state.slots[slotId]) continue;

    const def = SLOT_DEFINITIONS[slotId];
    if (def.owner !== 'any' && def.owner !== role) continue;

    if (mustPlaceMandatory && !unfilledMandatory.includes(slotId)) {
      continue;
    }

    if (!isSlotPermanentlyAvailable(state, slotId)) {
      continue;
    }

    if (!def.allowedValues.includes(adjustedValue)) {
      continue;
    }

    legal.push(
      buildPlacementPreview(state, role, slotId, adjustedValue, coffeeUsed)
    );
  }

  return legal;
}

export function getAllLegalMovesForRole(
  state: GameState,
  role: Role
): Array<{ dieId: string; coffeeDelta: number; placement: LegalPlacement }> {
  if (state.phase !== 'placement' || state.currentTurn !== role) {
    return [];
  }
  const results: Array<{
    dieId: string;
    coffeeDelta: number;
    placement: LegalPlacement;
  }> = [];

  const maxCoffee = state.coffeeTokens;
  for (const die of state.dice[role]) {
    if (die.used) continue;
    for (let delta = -maxCoffee; delta <= maxCoffee; delta += 1) {
      const adj = die.value + delta;
      if (adj < 1 || adj > 6) continue;
      const placements = getLegalPlacements(state, role, die.id, delta);
      for (const placement of placements) {
        results.push({ dieId: die.id, coffeeDelta: delta, placement });
      }
    }
  }
  return results;
}

const SOUND_PRIORITY: Record<SoundCue, number> = {
  crash: 100,
  victory: 95,
  axis_warn: 80,
  engine_move: 70,
  radio_clear: 60,
  switch_click: 50,
  coffee_gain: 40,
  coffee_use: 30,
  reroll: 25,
  dice_roll: 20,
  place_die: 10,
  chat: 5,
};

function pickPrimarySoundCue(cues: SoundCue[]): SoundCue {
  if (cues.length === 0) return 'place_die';
  return cues.reduce((best, cur) =>
    SOUND_PRIORITY[cur] > SOUND_PRIORITY[best] ? cur : best
  );
}

function resolveEndOfRound(state: GameState, cues: SoundCue[]): void {
  const scenario = getScenarioById(state.scenarioId);
  const airportIndex = state.approachTraffic.length - 1;

  // 1. Apply scenario crosswind
  const wind = scenario.modules.wind?.[state.round - 1] ?? 0;
  if (wind !== 0) {
    state.axis += wind;
    state.logs.push(
      makeLog(
        state.round,
        `横风来袭（${wind > 0 ? `+${wind}` : wind}）！机身轴线偏移至 ${formatAxis(state.axis)}。`,
        Math.abs(state.axis) >= 2 ? 'warning' : 'info'
      )
    );
    if (Math.abs(state.axis) >= 3) {
      state.phase = 'lost';
      state.endReasonZh = `强横风导致机身轴线达到 ${formatAxis(state.axis)}，失控侧翻坠毁！`;
      state.logs.push(makeLog(state.round, state.endReasonZh, 'danger'));
      cues.push('crash');
      return;
    }
    if (Math.abs(state.axis) === 2) {
      cues.push('axis_warn');
    }
  }

  // 2. Apply kerosene leak
  if (scenario.modules.kerosene && state.fuel !== undefined) {
    const leak = scenario.modules.kerosene.leakPerRound;
    if (leak > 0) {
      state.fuel = Math.max(0, state.fuel - leak);
      state.logs.push(
        makeLog(
          state.round,
          `回合末燃油泄漏 -${leak}，剩余燃油 ${state.fuel}/${state.maxFuel}。`,
          state.fuel <= 8 ? 'warning' : 'info'
        )
      );
      if (state.fuel <= 0) {
        state.phase = 'lost';
        state.endReasonZh = '燃油泄漏耗尽，客机失去动力坠毁！';
        state.logs.push(makeLog(state.round, state.endReasonZh, 'danger'));
        cues.push('crash');
        return;
      }
    }
  }

  // 3. Round 1..6 descent vs Round 7 final touchdown check
  if (state.round < MAX_ROUNDS) {
    state.round += 1;
    state.altitude = getAltitudeForRound(state.round);
    state.currentWind = scenario.modules.wind?.[state.round - 1] ?? 0;

    // Entering final round (0ft): must already be at airportIndex!
    if (state.altitude === 0 && state.approachPos !== airportIndex) {
      state.phase = 'lost';
      state.endReasonZh = `高度已降至 0ft，但客机仍停留在距跑道 ${airportIndex - state.approachPos} 格处，未能抵达机场跑道！`;
      state.logs.push(makeLog(state.round, state.endReasonZh, 'danger'));
      cues.push('crash');
      return;
    }

    // Gain +1 reroll token upon descending to 2000ft (Round 5)
    if (state.altitude === 2000) {
      state.rerollTokens += 1;
      state.logs.push(
        makeLog(
          state.round,
          `高度降至 2000ft，获得 1 枚重掷标记（当前 ${state.rerollTokens} 枚）。`,
          'success'
        )
      );
    }

    state.startingRole = getStartingRoleForRound(state.round);
    state.currentTurn = state.startingRole;
    state.slots = {};
    state.dice = { pilot: [], copilot: [] };
    state.readyForRoll = { pilot: false, copilot: false };
    state.rerollSelection = { pilot: null, copilot: null };
    state.phase = 'strategy';

    const roundLabel =
      state.altitude === 0
        ? `最终着陆回合（0ft）！请确保轴线归零、起落架/襟翼全开且着陆速度不超过有效刹车阈值（${getEffectiveBrakeThreshold(state)}）。`
        : `下降至 ${state.altitude}ft（第 ${state.round} 回合，${roleLabelZh(state.startingRole)}先手）。进入战略沟通阶段。`;
    state.logs.push(makeLog(state.round, roundLabel, 'info'));
    return;
  }

  // Round 7 final landing verification
  const failures: string[] = [];
  const deployedGears = state.gears.filter(Boolean).length;
  const deployedFlaps = state.flaps.filter(Boolean).length;
  const effectiveBrake = getEffectiveBrakeThreshold(state);

  if (state.approachPos !== airportIndex) {
    failures.push('未抵达机场跑道');
  }
  if (state.approachTraffic[airportIndex] > 0) {
    failures.push(
      `跑道上仍有 ${state.approachTraffic[airportIndex]} 架飞机未清空`
    );
  }
  if (state.axis !== 0) {
    failures.push(`机身未拉平（当前轴线 ${formatAxis(state.axis)}，须为 0）`);
  }
  if (deployedGears < 3) {
    failures.push(`起落架未全部放下（${deployedGears}/3）`);
  }
  if (deployedFlaps < 4) {
    failures.push(`襟翼未全部展开（${deployedFlaps}/4）`);
  }
  if (state.lastSpeed === null || state.lastSpeed > effectiveBrake) {
    failures.push(
      `着陆速度（${state.lastSpeed ?? '未定'}）超过有效刹车阈值（${effectiveBrake}）`
    );
  }
  if (state.fuel !== undefined && state.fuel <= 0) {
    failures.push('燃油耗尽');
  }

  if (failures.length === 0) {
    state.phase = 'won';
    state.endReasonZh = `完美着陆！客机平稳停靠在 ${scenario.code} ${scenario.nameZh} 跑道，全体乘客安全抵达！`;
    state.logs.push(makeLog(state.round, state.endReasonZh, 'success'));
    cues.push('victory');
  } else {
    state.phase = 'lost';
    state.endReasonZh = `着陆失败：${failures.join('；')}。`;
    state.logs.push(makeLog(state.round, state.endReasonZh, 'danger'));
    cues.push('crash');
  }
}

export function placeDie(
  state: GameState,
  role: Role,
  dieId: string,
  slotId: SlotId,
  coffeeDelta: number = 0
): PlacementResult {
  if (state.phase !== 'placement') {
    throw new Error('当前不是骰子放置阶段。');
  }
  if (state.currentTurn !== role) {
    throw new Error(`现在轮到${roleLabelZh(state.currentTurn)}行动。`);
  }
  if (!Number.isInteger(coffeeDelta)) {
    throw new Error('咖啡点数调整必须为整数。');
  }

  const legalPlacements = getLegalPlacements(state, role, dieId, coffeeDelta);
  const chosen = legalPlacements.find((p) => p.slotId === slotId);
  if (!chosen) {
    // Provide helpful diagnostic error messages
    const die = state.dice[role].find((d) => d.id === dieId && !d.used);
    if (!die) throw new Error('所选骰子无效或已使用。');
    if (Math.abs(coffeeDelta) > state.coffeeTokens) {
      throw new Error('咖啡专注标记不足。');
    }
    const adj = die.value + coffeeDelta;
    if (adj < 1 || adj > 6) {
      throw new Error('调整后的骰子点数必须在 1 到 6 之间。');
    }
    if (state.slots[slotId]) {
      throw new Error('该操作槽位本回合已被占用。');
    }
    const unplacedCount = state.dice[role].filter((d) => !d.used).length;
    const unfilledMandatory = getMandatorySlotsForRole(role).filter(
      (s) => !state.slots[s]
    );
    if (
      unplacedCount <= unfilledMandatory.length &&
      !unfilledMandatory.includes(slotId)
    ) {
      throw new Error('剩余骰子必须优先用于必选的轴线与引擎槽位！');
    }
    throw new Error(`无法将点数 ${adj} 放置到「${SLOT_DEFINITIONS[slotId].labelZh}」。`);
  }

  const next = cloneGameState(state);
  const die = next.dice[role].find((d) => d.id === dieId)!;
  const originalValue = die.value;
  const adjustedValue = originalValue + coffeeDelta;
  const coffeeUsed = Math.abs(coffeeDelta);

  const cues: SoundCue[] = ['place_die'];

  // Spend coffee tokens
  if (coffeeUsed > 0) {
    next.coffeeTokens -= coffeeUsed;
    cues.push('coffee_use');
  }

  // Mark die used and place into slot
  die.used = true;
  next.slots[slotId] = {
    role,
    value: adjustedValue,
    originalValue,
    coffeeUsed,
  };

  const coffeeNote =
    coffeeUsed > 0
      ? `（消耗 ${coffeeUsed} 咖啡：${originalValue}→${adjustedValue}）`
      : '';

  // Apply slot effects
  if (slotId === 'axis_pilot' || slotId === 'axis_copilot') {
    next.logs.push(
      makeLog(
        next.round,
        `${roleLabelZh(role)}将 ${adjustedValue}${coffeeNote} 放入轴线槽。`,
        'action'
      )
    );
    if (next.slots.axis_pilot && next.slots.axis_copilot) {
      const delta = next.slots.axis_copilot.value - next.slots.axis_pilot.value;
      next.axis += delta;
      next.logs.push(
        makeLog(
          next.round,
          `轴线结算：副机长(${next.slots.axis_copilot.value}) - 机长(${next.slots.axis_pilot.value}) = ${delta >= 0 ? `+${delta}` : delta} → 当前轴线 ${formatAxis(next.axis)}。`,
          Math.abs(next.axis) >= 2 ? 'warning' : 'info'
        )
      );
      if (Math.abs(next.axis) >= 3) {
        next.phase = 'lost';
        next.endReasonZh = `机身轴线失衡达到 ${formatAxis(next.axis)}，客机失控侧翻坠毁！`;
        next.logs.push(makeLog(next.round, next.endReasonZh, 'danger'));
        cues.push('crash');
        return {
          state: next,
          soundCue: pickPrimarySoundCue(cues),
          soundCues: cues,
        };
      }
      if (Math.abs(next.axis) === 2) {
        cues.push('axis_warn');
      }
    }
  } else if (slotId === 'engine_pilot' || slotId === 'engine_copilot') {
    next.logs.push(
      makeLog(
        next.round,
        `${roleLabelZh(role)}将 ${adjustedValue}${coffeeNote} 放入引擎槽。`,
        'action'
      )
    );
    if (next.slots.engine_pilot && next.slots.engine_copilot) {
      const speed =
        next.slots.engine_pilot.value + next.slots.engine_copilot.value;
      next.lastSpeed = speed;

      if (next.altitude > 0) {
        const advance =
          speed <= next.blueAero ? 0 : speed <= next.orangeAero ? 1 : 2;
        next.lastAdvance = advance;
        cues.push('engine_move');

        // Step-by-step movement with collision and overshoot checks
        for (let step = 1; step <= advance; step += 1) {
          const nextPos = next.approachPos + 1;
          if (nextPos >= next.approachTraffic.length) {
            next.phase = 'lost';
            next.endReasonZh = `总推力 ${speed}（前进 ${advance} 格）导致客机飞越机场上空，进近失败！`;
            next.logs.push(makeLog(next.round, next.endReasonZh, 'danger'));
            cues.push('crash');
            return {
              state: next,
              soundCue: pickPrimarySoundCue(cues),
              soundCues: cues,
            };
          }
          if (next.approachTraffic[nextPos] > 0) {
            next.approachPos = nextPos;
            next.phase = 'lost';
            next.endReasonZh = `总推力 ${speed} 前进至第 ${nextPos} 格时与航道飞机发生空中相撞！`;
            next.logs.push(makeLog(next.round, next.endReasonZh, 'danger'));
            cues.push('crash');
            return {
              state: next,
              soundCue: pickPrimarySoundCue(cues),
              soundCues: cues,
            };
          }
          next.approachPos = nextPos;
        }

        // Kerosene deduction on normal rounds
        if (next.fuel !== undefined) {
          next.fuel = Math.max(0, next.fuel - speed);
          next.logs.push(
            makeLog(
              next.round,
              `引擎结算：总推力 ${speed}，前进 ${advance} 格（当前距跑道 ${next.approachTraffic.length - 1 - next.approachPos} 格），剩余燃油 ${next.fuel}/${next.maxFuel}。`,
              next.fuel <= 8 ? 'warning' : 'info'
            )
          );
          if (next.fuel <= 0) {
            next.phase = 'lost';
            next.endReasonZh = '引擎耗尽剩余燃油，客机在空中熄火坠毁！';
            next.logs.push(makeLog(next.round, next.endReasonZh, 'danger'));
            cues.push('crash');
            return {
              state: next,
              soundCue: pickPrimarySoundCue(cues),
              soundCues: cues,
            };
          }
        } else {
          next.logs.push(
            makeLog(
              next.round,
              `引擎结算：总推力 ${speed}（蓝线 ${next.blueAero} / 橙线 ${next.orangeAero}）→ 前进 ${advance} 格。`,
              'info'
            )
          );
        }
      } else {
        // Final round (0ft): braking check
        next.lastAdvance = 0;
        const effectiveBrake = getEffectiveBrakeThreshold(next);
        if (speed > effectiveBrake) {
          next.phase = 'lost';
          next.endReasonZh = `最终着陆速度（${speed}）超过有效刹车阈值（${effectiveBrake}），客机冲出跑道！`;
          next.logs.push(makeLog(next.round, next.endReasonZh, 'danger'));
          cues.push('crash');
          return {
            state: next,
            soundCue: pickPrimarySoundCue(cues),
            soundCues: cues,
          };
        }
        cues.push('engine_move');
        next.logs.push(
          makeLog(
            next.round,
            `着陆反推启动：速度 ${speed} ≤ 有效刹车阈值 ${effectiveBrake}，跑道制动受控！`,
            'success'
          )
        );
      }
    }
  } else if (
    slotId === 'radio_pilot' ||
    slotId === 'radio_copilot_1' ||
    slotId === 'radio_copilot_2'
  ) {
    const targetIdx = next.approachPos + adjustedValue - 1;
    if (
      targetIdx >= 0 &&
      targetIdx < next.approachTraffic.length &&
      next.approachTraffic[targetIdx] > 0
    ) {
      next.approachTraffic[targetIdx] -= 1;
      cues.push('radio_clear');
      next.logs.push(
        makeLog(
          next.round,
          `${roleLabelZh(role)}使用无线电（${adjustedValue}${coffeeNote}），清除了第 ${targetIdx} 格的 1 架飞机！`,
          'action'
        )
      );
    } else {
      next.logs.push(
        makeLog(
          next.round,
          `${roleLabelZh(role)}将 ${adjustedValue}${coffeeNote} 放入无线电槽（对应格无飞机）。`,
          'action'
        )
      );
    }
  } else if (slotId === 'gear_1' || slotId === 'gear_2' || slotId === 'gear_3') {
    const idx = slotId === 'gear_1' ? 0 : slotId === 'gear_2' ? 1 : 2;
    next.gears[idx] = true;
    next.blueAero += 1;
    cues.push('switch_click');
    next.logs.push(
      makeLog(
        next.round,
        `机长放下起落架 #${idx + 1}（${adjustedValue}${coffeeNote}），蓝色气动阈值升至 ${next.blueAero}。`,
        'action'
      )
    );
  } else if (
    slotId === 'flap_1' ||
    slotId === 'flap_2' ||
    slotId === 'flap_3' ||
    slotId === 'flap_4'
  ) {
    const idx =
      slotId === 'flap_1'
        ? 0
        : slotId === 'flap_2'
          ? 1
          : slotId === 'flap_3'
            ? 2
            : 3;
    next.flaps[idx] = true;
    next.orangeAero += 1;
    cues.push('switch_click');
    next.logs.push(
      makeLog(
        next.round,
        `副机长展开襟翼 #${idx + 1}（${adjustedValue}${coffeeNote}），橙色气动阈值升至 ${next.orangeAero}。`,
        'action'
      )
    );
  } else if (
    slotId === 'brake_1' ||
    slotId === 'brake_2' ||
    slotId === 'brake_3'
  ) {
    const idx = slotId === 'brake_1' ? 0 : slotId === 'brake_2' ? 1 : 2;
    next.brakes[idx] = true;
    next.brakeThreshold = ([2, 4, 6] as const)[idx];
    cues.push('switch_click');
    next.logs.push(
      makeLog(
        next.round,
        `机长预置刹车系统 #${idx + 1}（${adjustedValue}${coffeeNote}），刹车阈值升至 ${next.brakeThreshold}。`,
        'action'
      )
    );
  } else if (
    slotId === 'coffee_1' ||
    slotId === 'coffee_2' ||
    slotId === 'coffee_3'
  ) {
    const before = next.coffeeTokens;
    next.coffeeTokens = Math.min(3, next.coffeeTokens + 1);
    cues.push('coffee_gain');
    next.logs.push(
      makeLog(
        next.round,
        `${roleLabelZh(role)}冲泡咖啡（${adjustedValue}${coffeeNote}），专注标记 ${before} → ${next.coffeeTokens}/3。`,
        'action'
      )
    );
  }

  // Check end of round (all 8 dice placed)
  const pilotDone = next.dice.pilot.every((d) => d.used);
  const copilotDone = next.dice.copilot.every((d) => d.used);
  if (pilotDone && copilotDone) {
    resolveEndOfRound(next, cues);
  } else {
    const otherRole: Role = role === 'pilot' ? 'copilot' : 'pilot';
    const otherHasUnused = next.dice[otherRole].some((d) => !d.used);
    next.currentTurn = otherHasUnused ? otherRole : role;
  }

  return {
    state: next,
    soundCue: pickPrimarySoundCue(cues),
    soundCues: cues,
  };
}

export function initiateReroll(state: GameState, initiatedBy: Role): GameState {
  if (state.phase !== 'placement') {
    throw new Error('仅可在静默放置阶段使用重掷标记。');
  }
  if (state.rerollTokens <= 0) {
    throw new Error('没有可用的重掷标记。');
  }
  const hasAnyUnused =
    state.dice.pilot.some((d) => !d.used) ||
    state.dice.copilot.some((d) => !d.used);
  if (!hasAnyUnused) {
    throw new Error('本回合已无未放置的骰子可供重掷。');
  }

  const next = cloneGameState(state);
  next.rerollTokens -= 1;
  next.phase = 'rerolling';
  next.rerollSelection = { pilot: null, copilot: null };
  next.logs.push(
    makeLog(
      next.round,
      `${roleLabelZh(initiatedBy)}激活重掷标记（剩余 ${next.rerollTokens} 枚），双方请各自选择要重掷的骰子！`,
      'info'
    )
  );
  return next;
}

export function submitRerollSelection(
  state: GameState,
  role: Role,
  dieIds: string[],
  rng: () => number = Math.random
): { state: GameState; completed: boolean } {
  if (state.phase !== 'rerolling') {
    throw new Error('当前不是重掷选择阶段。');
  }

  const uniqueIds = Array.from(new Set(dieIds));
  for (const id of uniqueIds) {
    const die = state.dice[role].find((d) => d.id === id);
    if (!die) {
      throw new Error('包含无效的骰子 ID。');
    }
    if (die.used) {
      throw new Error('已放置的骰子无法重掷。');
    }
  }

  const next = cloneGameState(state);
  next.rerollSelection[role] = uniqueIds;

  if (
    next.rerollSelection.pilot !== null &&
    next.rerollSelection.copilot !== null
  ) {
    const pilotIds = new Set(next.rerollSelection.pilot);
    const copilotIds = new Set(next.rerollSelection.copilot);

    for (const d of next.dice.pilot) {
      if (pilotIds.has(d.id)) {
        d.value = rollDieValue(rng);
      }
    }
    for (const d of next.dice.copilot) {
      if (copilotIds.has(d.id)) {
        d.value = rollDieValue(rng);
      }
    }

    next.rerollSelection = { pilot: null, copilot: null };
    next.phase = 'placement';
    next.logs.push(
      makeLog(
        next.round,
        `重掷完成！机长重掷 ${pilotIds.size} 颗，副机长重掷 ${copilotIds.size} 颗。继续由${roleLabelZh(next.currentTurn)}放置骰子。`,
        'info'
      )
    );
    return { state: next, completed: true };
  }

  return { state: next, completed: false };
}

export function sanitizeStateForRole(
  state: GameState,
  viewerRole: Role | null,
  meta: ClientMeta
): ClientGameState {
  const cloned = cloneGameState(state);
  const shouldMask =
    cloned.phase === 'placement' || cloned.phase === 'rerolling';

  if (shouldMask) {
    for (const role of ['pilot', 'copilot'] as const) {
      if (role !== viewerRole) {
        cloned.dice[role] = cloned.dice[role].map((die) =>
          die.used ? { ...die } : { ...die, value: 0 }
        );
      }
    }
  }

  return {
    ...cloned,
    yourRole: viewerRole,
    players: {
      pilot: meta.players.pilot ? { ...meta.players.pilot } : null,
      copilot: meta.players.copilot ? { ...meta.players.copilot } : null,
    },
    aiEnabled: meta.aiEnabled,
    aiRole: meta.aiRole,
  };
}
