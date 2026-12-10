import {
  getAllLegalMovesForRole,
  getEffectiveBrakeThreshold,
  getLegalPlacements,
  getMandatorySlotsForRole,
  placeDie,
  SLOT_DEFINITIONS,
} from './engine';
import type {
  AIMove,
  ClientGameState,
  GameState,
  LandingChecklistItem,
  LegalPlacement,
  Role,
  SlotId,
  TutorialCategory,
  TutorialRecommendation,
} from './types';

export type { LandingChecklistItem, TutorialCategory, TutorialRecommendation };

function remainingSwitchesForRole(state: GameState, role: Role): number {
  if (role === 'pilot') {
    return state.gears.filter((g) => !g).length;
  }
  return state.flaps.filter((f) => !f).length;
}

function getDesiredAdvance(state: GameState): number {
  const airportIndex = state.approachTraffic.length - 1;
  const distToAirport = airportIndex - state.approachPos;
  const normalRoundsAfter = Math.max(0, 6 - state.round);

  if (state.altitude === 0 || distToAirport <= 0) return 0;

  const pos1Clear =
    state.approachPos + 1 < state.approachTraffic.length &&
    state.approachTraffic[state.approachPos + 1] === 0;
  const pos2Clear =
    pos1Clear &&
    state.approachPos + 2 < state.approachTraffic.length &&
    state.approachTraffic[state.approachPos + 2] === 0;

  if (!pos1Clear) return 0;
  if (normalRoundsAfter === 0) {
    if (distToAirport === 2 && pos2Clear) return 2;
    return 1;
  }
  if (distToAirport > normalRoundsAfter && pos2Clear) {
    return 2;
  }
  return 1;
}

function getIdealFirstAxisValue(state: GameState, role: Role): number {
  const shift = state.axis + state.currentWind;
  const raw = role === 'pilot' ? 3.5 + shift : 3.5 - shift;
  return Math.min(6, Math.max(1, raw));
}

function getIdealFirstEngineValue(state: GameState): number {
  if (state.altitude === 0) {
    return 1;
  }
  const desired = getDesiredAdvance(state);
  const pos1Blocked =
    state.approachPos + 1 < state.approachTraffic.length &&
    state.approachTraffic[state.approachPos + 1] > 0;
  const pos2Blocked =
    state.approachPos + 2 < state.approachTraffic.length &&
    state.approachTraffic[state.approachPos + 2] > 0;

  let targetSum: number;
  if (desired === 0 || pos1Blocked) {
    targetSum = Math.max(2, state.blueAero - 1);
  } else if (desired === 1) {
    const low = state.blueAero + 1;
    const high = pos2Blocked ? state.orangeAero - 1 : state.orangeAero;
    targetSum = (low + Math.max(low, high)) / 2;
  } else {
    targetSum = Math.min(12, state.orangeAero + 2);
  }

  return Math.min(6, Math.max(1, targetSum - 3.5));
}

/**
 * Fast O(n^2) lookahead evaluating how well the remaining unused dice in `nextState`
 * can handle unfilled mandatory slots (Axis and/or Engine) without stranding extreme values.
 */
function evaluateRemainingHandForMandatory(
  nextState: GameState,
  role: Role
): number {
  if (nextState.phase !== 'placement') return 0;

  const unused = nextState.dice[role].filter((d) => !d.used);
  const myAxisSlot = role === 'pilot' ? 'axis_pilot' : 'axis_copilot';
  const partnerAxisSlot = role === 'pilot' ? 'axis_copilot' : 'axis_pilot';
  const myEngineSlot = role === 'pilot' ? 'engine_pilot' : 'engine_copilot';
  const partnerEngineSlot =
    role === 'pilot' ? 'engine_copilot' : 'engine_pilot';

  const needAxis = !nextState.slots[myAxisSlot];
  const needEngine = !nextState.slots[myEngineSlot];

  if ((!needAxis && !needEngine) || unused.length === 0) return 0;

  const maxCoffee = nextState.coffeeTokens;

  const scoreAxisVal = (val: number): number => {
    const partner = nextState.slots[partnerAxisSlot];
    const wind = nextState.currentWind;
    if (partner) {
      const pilotVal = role === 'pilot' ? val : partner.value;
      const copilotVal = role === 'copilot' ? val : partner.value;
      const proj = nextState.axis + (copilotVal - pilotVal);
      if (Math.abs(proj) >= 3 || Math.abs(proj + wind) >= 3) return -6000;
      if (nextState.altitude === 0 && proj !== 0) return -5000;
      if (proj + wind === 0) return 0;
      if (Math.abs(proj + wind) === 1) return -20;
      return -220;
    }
    const ideal = getIdealFirstAxisValue(nextState, role);
    const dist = Math.abs(val - ideal);
    if (dist <= 0.75) return 0;
    if (dist <= 1.6) return -45;
    return -480 * (dist - 1.3);
  };

  const scoreEngineVal = (val: number): number => {
    const partner = nextState.slots[partnerEngineSlot];
    if (partner) {
      const speed = partner.value + val;
      if (nextState.altitude === 0) {
        return speed <= getEffectiveBrakeThreshold(nextState) ? 0 : -6000;
      }
      const adv =
        speed <= nextState.blueAero ? 0 : speed <= nextState.orangeAero ? 1 : 2;
      for (let step = 1; step <= adv; step += 1) {
        const pos = nextState.approachPos + step;
        if (pos >= nextState.approachTraffic.length) return -6000;
        if (nextState.approachTraffic[pos] > 0) return -6000;
      }
      if (nextState.fuel !== undefined && nextState.fuel - speed <= 0) {
        return -6000;
      }
      const distAfter =
        nextState.approachTraffic.length - 1 - (nextState.approachPos + adv);
      const normalRoundsAfter = Math.max(0, 6 - nextState.round);
      if (normalRoundsAfter === 0 && distAfter > 0) return -5500;
      if (distAfter > normalRoundsAfter * 2) return -4000;
      return -Math.max(0, distAfter - normalRoundsAfter) * 140;
    }

    if (nextState.altitude === 0) {
      const effBrake = getEffectiveBrakeThreshold(nextState);
      if (val >= effBrake) return -2000;
      return -(val - 1) * 55;
    }

    const pos1Blocked =
      nextState.approachPos + 1 < nextState.approachTraffic.length &&
      nextState.approachTraffic[nextState.approachPos + 1] > 0;
    if (pos1Blocked && val >= 5) return -450;

    const ideal = getIdealFirstEngineValue(nextState);
    const dist = Math.abs(val - ideal);
    if (dist <= 1.0) return 0;
    return -95 * (dist - 0.8);
  };

  const bestForSingleDie = (
    dieVal: number,
    scorer: (v: number) => number,
    budget: number
  ): { score: number; usedCoffee: number } => {
    let bestScore = -Infinity;
    let bestCoffee = 0;
    for (let d = -budget; d <= budget; d += 1) {
      const v = dieVal + d;
      if (v < 1 || v > 6) continue;
      const c = Math.abs(d);
      const sc = scorer(v) - c * 22;
      if (sc > bestScore) {
        bestScore = sc;
        bestCoffee = c;
      }
    }
    return { score: bestScore, usedCoffee: bestCoffee };
  };

  if (needAxis && !needEngine) {
    let best = -Infinity;
    for (const die of unused) {
      best = Math.max(best, bestForSingleDie(die.value, scoreAxisVal, maxCoffee).score);
    }
    return best;
  }

  if (!needAxis && needEngine) {
    let best = -Infinity;
    for (const die of unused) {
      best = Math.max(best, bestForSingleDie(die.value, scoreEngineVal, maxCoffee).score);
    }
    return best;
  }

  // Need BOTH axis and engine from distinct dice
  let bestPair = -Infinity;
  for (let i = 0; i < unused.length; i += 1) {
    const aRes = bestForSingleDie(unused[i].value, scoreAxisVal, maxCoffee);
    const remBudget = Math.max(0, maxCoffee - aRes.usedCoffee);
    for (let j = 0; j < unused.length; j += 1) {
      if (i === j) continue;
      const eRes = bestForSingleDie(unused[j].value, scoreEngineVal, remBudget);
      const total = aRes.score + eRes.score;
      if (total > bestPair) bestPair = total;
    }
  }
  return bestPair === -Infinity ? -6000 : bestPair;
}

function scoreCandidateMove(
  state: GameState,
  role: Role,
  dieId: string,
  coffeeDelta: number,
  placement: LegalPlacement
): { score: number; reasonZh: string } {
  const { slotId, adjustedValue, coffeeUsed } = placement;
  const airportIndex = state.approachTraffic.length - 1;
  const distToAirport = airportIndex - state.approachPos;
  const normalRoundsRemainingAfter = Math.max(0, 6 - state.round);
  const roundsRemainingInclusive = 8 - state.round;
  const isFinalRound = state.altitude === 0;

  let score = 0;
  let reasonZh = placement.previewZh;

  let simulated: GameState;
  try {
    simulated = placeDie(state, role, dieId, slotId, coffeeDelta).state;
  } catch {
    return { score: -999999, reasonZh: '非法操作' };
  }

  if (simulated.phase === 'won') {
    return { score: 100000, reasonZh: '完成最终着陆检查并安全降落！' };
  }
  if (simulated.phase === 'lost') {
    return {
      score: -50000 - coffeeUsed * 10,
      reasonZh: simulated.endReasonZh ?? '会导致坠机',
    };
  }

  // Conserve coffee unless clearly beneficial (avoid pointless burn-and-rebrew loops)
  score -= coffeeUsed * 55;

  // CRITICAL: ensure remaining hand stays healthy for unfilled Axis/Engine slots
  score += evaluateRemainingHandForMandatory(simulated, role);

  const switchesLeft = remainingSwitchesForRole(state, role);
  const switchUrgency =
    switchesLeft > 0
      ? 110 + (switchesLeft / Math.max(1, roundsRemainingInclusive)) * 240
      : 0;

  // 1. AXIS SLOTS
  if (slotId === 'axis_pilot' || slotId === 'axis_copilot') {
    const partnerSlot = slotId === 'axis_pilot' ? 'axis_copilot' : 'axis_pilot';
    const partnerPlaced = state.slots[partnerSlot];
    const wind = state.currentWind;

    if (partnerPlaced) {
      const projected = placement.projectedAxis ?? state.axis;
      const afterWind = projected + wind;
      if (Math.abs(afterWind) >= 3) {
        score -= 12000;
      } else if (isFinalRound) {
        if (afterWind === 0) {
          score += 700;
          reasonZh = '精准配平机身轴线至 0（满足着陆要求）';
        } else {
          score -= 7000;
        }
      } else {
        if (afterWind === 0) {
          score += 290;
          reasonZh = '将机身轴线完美配平至 0';
        } else if (Math.abs(afterWind) === 1) {
          score += 210;
          reasonZh = `将机身轴线稳定在 ${afterWind > 0 ? `+${afterWind}` : afterWind}`;
        } else {
          score -= 220;
        }
      }
    } else {
      const idealMyVal = getIdealFirstAxisValue(state, role);
      const diff = Math.abs(adjustedValue - idealMyVal);

      const neededPartnerForZero =
        role === 'pilot'
          ? adjustedValue - (state.axis + wind)
          : adjustedValue + (state.axis + wind);

      if (isFinalRound) {
        if (neededPartnerForZero >= 1 && neededPartnerForZero <= 6) {
          score += 240 - diff * 45;
          reasonZh = `先置轴线 ${adjustedValue}，便于搭档用 ${neededPartnerForZero} 拉平机身`;
        } else {
          score -= 5000;
        }
      } else {
        // Putting a centered die on Axis gives partner clear info; extreme dice are heavily penalized!
        score += 155 - diff * 80;
        if (diff >= 2.0) {
          score -= 420;
        }
      }
    }
    return { score, reasonZh };
  }

  // 2. ENGINE SLOTS
  if (slotId === 'engine_pilot' || slotId === 'engine_copilot') {
    const partnerSlot =
      slotId === 'engine_pilot' ? 'engine_copilot' : 'engine_pilot';
    const partnerPlaced = state.slots[partnerSlot];

    if (isFinalRound) {
      const effBrake = getEffectiveBrakeThreshold(state);
      const pilotCanUpgradeBrake =
        role === 'pilot' &&
        !state.brakes[2] &&
        state.dice.pilot.filter((d) => !d.used).length > 1;

      if (partnerPlaced) {
        const speed = placement.projectedSpeed ?? 0;
        if (speed <= effBrake) {
          score += 460 + (effBrake - speed) * 18;
          reasonZh = `最终着陆反推 ${speed} ≤ 有效刹车 ${effBrake}，安全刹停`;
        } else {
          score -= 20000;
        }
      } else {
        score += 180 - adjustedValue * 45;
        if (pilotCanUpgradeBrake) score -= 180;
        if (adjustedValue >= effBrake) score -= 1200;
        reasonZh = `最终回合放置低推力 ${adjustedValue}，预留刹停空间`;
      }
      return { score, reasonZh };
    }

    const fuelActive = state.fuel !== undefined;

    if (partnerPlaced) {
      const speed = placement.projectedSpeed ?? 0;
      const advance = placement.projectedAdvance ?? 0;
      const distAfter = distToAirport - advance;

      if (normalRoundsRemainingAfter === 0) {
        if (distAfter === 0) {
          score += 850;
          reasonZh = `精准推进 ${advance} 格抵达机场跑道！`;
        } else {
          score -= 18000;
        }
      } else {
        const maxReachableLater = normalRoundsRemainingAfter * 2;
        if (distAfter > maxReachableLater) {
          score -= 9000;
        } else {
          if (distAfter <= normalRoundsRemainingAfter) {
            score += 275 - Math.abs(distAfter - normalRoundsRemainingAfter) * 28;
          } else {
            score += 80 - (distAfter - normalRoundsRemainingAfter) * 185;
          }
          if (distToAirport === 0 && advance === 0) {
            score += 220;
          }
        }
      }

      if (fuelActive) {
        score -= speed * 14;
      }
    } else {
      const nextBlocked =
        state.approachPos + 1 < state.approachTraffic.length &&
        state.approachTraffic[state.approachPos + 1] > 0;
      const idealMyVal = getIdealFirstEngineValue(state);
      const diff = Math.abs(adjustedValue - idealMyVal);

      score += 135 - diff * 42;

      if (nextBlocked && state.dice[role].filter((d) => !d.used).length > 2) {
        score -= 120;
      }
      if (fuelActive) {
        score -= adjustedValue * 12;
      }
      if (nextBlocked && adjustedValue >= 4) {
        score -= 180;
      }
      if (distToAirport === 0) {
        score += (6 - adjustedValue) * 35;
      }
    }
    return { score, reasonZh };
  }

  // 3. RADIO SLOTS
  if (
    slotId === 'radio_pilot' ||
    slotId === 'radio_copilot_1' ||
    slotId === 'radio_copilot_2'
  ) {
    if (placement.radioWillClear && placement.radioTargetIndex !== undefined) {
      const targetIdx = placement.radioTargetIndex;
      const dist = targetIdx - state.approachPos;
      const stackSize = state.approachTraffic[targetIdx];
      const totalPlanesAhead = state.approachTraffic
        .slice(state.approachPos)
        .reduce((sum, n) => sum + n, 0);

      if (dist === 0) {
        score += 420;
        reasonZh = '清除当前跑道格残留飞机';
      } else if (dist === 1) {
        score += 390;
        reasonZh = '优先清除正前方 1 格航道飞机，确保安全进近！';
      } else if (dist === 2) {
        score += 310;
        reasonZh = '提前清除前方第 2 格航道飞机';
      } else {
        score += Math.max(220, 290 - dist * 14);
        reasonZh = `远程无线电清除前方第 ${dist} 格飞机`;
      }

      // Strongly prioritize breaking down dense bottleneck stacks (e.g. 2-3 planes on one tile) early!
      if (stackSize >= 2) {
        score += (stackSize - 1) * 70;
      }
      if (targetIdx === airportIndex) {
        score += 50;
      }
      if (totalPlanesAhead > normalRoundsRemainingAfter * 1.5) {
        score += 75;
      }
    } else {
      score -= 100;
    }
    return { score, reasonZh };
  }

  // 4. LANDING GEAR (Pilot)
  if (slotId === 'gear_1' || slotId === 'gear_2' || slotId === 'gear_3') {
    score += switchUrgency + (isFinalRound ? 520 : 10);
    const enginesUnresolved =
      !state.slots.engine_pilot || !state.slots.engine_copilot;
    if (
      !isFinalRound &&
      enginesUnresolved &&
      state.blueAero >= 5 &&
      distToAirport > normalRoundsRemainingAfter
    ) {
      score -= 110;
    }
    if (state.fuel !== undefined && state.round <= 3 && !isFinalRound) {
      score -= 55;
    }
    reasonZh = `展开起落架，提升蓝色气动阈值至 ${state.blueAero + 1}`;
    return { score, reasonZh };
  }

  // 5. FLAPS (Co-Pilot)
  if (
    slotId === 'flap_1' ||
    slotId === 'flap_2' ||
    slotId === 'flap_3' ||
    slotId === 'flap_4'
  ) {
    score += switchUrgency + (isFinalRound ? 540 : 45);
    reasonZh = `按序展开襟翼，提升橙色气动阈值至 ${state.orangeAero + 1}`;
    return { score, reasonZh };
  }

  // 6. BRAKES (Pilot)
  if (slotId === 'brake_1' || slotId === 'brake_2' || slotId === 'brake_3') {
    const ice = getEffectiveBrakeThreshold(state) < state.brakeThreshold;
    const brakeBonus =
      (slotId === 'brake_1' ? 210 : slotId === 'brake_2' ? 200 : 190) +
      (ice ? 55 : 0) +
      (state.round >= 4 ? 75 : 0) +
      (isFinalRound ? 500 : 0);
    score += brakeBonus;
    reasonZh = '预置刹车系统，提高着陆刹停能力';
    return { score, reasonZh };
  }

  // 7. COFFEE SLOTS
  if (slotId === 'coffee_1' || slotId === 'coffee_2' || slotId === 'coffee_3') {
    if (coffeeUsed > 0) {
      score -= 400;
    }
    if (state.coffeeTokens === 0) {
      score += 130;
    } else if (state.coffeeTokens === 1) {
      score += 80;
    } else if (state.coffeeTokens === 2) {
      score += 40;
    } else {
      score -= 70;
    }
    if (adjustedValue === 1 || adjustedValue === 6) {
      score += 22;
    }
    return { score, reasonZh };
  }

  return { score, reasonZh };
}

export function chooseAIMove(state: GameState, role: Role): AIMove {
  const candidates = getAllLegalMovesForRole(state, role);
  if (candidates.length === 0) {
    throw new Error(`AI (${role}) 当前无任何合法可放置的骰子操作。`);
  }

  let bestMove: AIMove | null = null;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    // Skip redundant spending of coffee on coffee slots
    if (
      cand.coffeeDelta !== 0 &&
      (cand.placement.slotId === 'coffee_1' ||
        cand.placement.slotId === 'coffee_2' ||
        cand.placement.slotId === 'coffee_3')
    ) {
      continue;
    }
    const { score, reasonZh } = scoreCandidateMove(
      state,
      role,
      cand.dieId,
      cand.coffeeDelta,
      cand.placement
    );
    if (score > bestScore) {
      bestScore = score;
      bestMove = {
        dieId: cand.dieId,
        slotId: cand.placement.slotId,
        coffeeDelta: cand.coffeeDelta,
        reasonZh,
      };
    }
  }

  if (!bestMove) {
    const fallback = candidates[0];
    return {
      dieId: fallback.dieId,
      slotId: fallback.placement.slotId,
      coffeeDelta: fallback.coffeeDelta,
      reasonZh: fallback.placement.previewZh,
    };
  }

  return bestMove;
}

export function chooseAIReroll(state: GameState, role: Role): string[] {
  const unused = state.dice[role].filter((d) => !d.used);
  if (unused.length === 0) return [];

  const toReroll: string[] = [];
  const isFinalRound = state.altitude === 0;
  const partnerAxisSlot = role === 'pilot' ? 'axis_copilot' : 'axis_pilot';
  const partnerEngineSlot =
    role === 'pilot' ? 'engine_copilot' : 'engine_pilot';

  const neededSwitchValues = new Set<number>();
  if (role === 'pilot') {
    if (!state.gears[0]) {
      neededSwitchValues.add(1);
      neededSwitchValues.add(2);
    }
    if (!state.gears[1]) {
      neededSwitchValues.add(3);
      neededSwitchValues.add(4);
    }
    if (!state.gears[2]) {
      neededSwitchValues.add(5);
      neededSwitchValues.add(6);
    }
    if (!state.brakes[0]) neededSwitchValues.add(2);
    else if (!state.brakes[1]) neededSwitchValues.add(4);
    else if (!state.brakes[2]) neededSwitchValues.add(6);
  } else {
    if (!state.flaps[0]) {
      neededSwitchValues.add(1);
      neededSwitchValues.add(2);
    } else if (!state.flaps[1]) {
      neededSwitchValues.add(2);
      neededSwitchValues.add(3);
    } else if (!state.flaps[2]) {
      neededSwitchValues.add(4);
      neededSwitchValues.add(5);
    } else if (!state.flaps[3]) {
      neededSwitchValues.add(5);
      neededSwitchValues.add(6);
    }
  }

  const mandatoryUnfilled = getMandatorySlotsForRole(role).filter(
    (s) => !state.slots[s]
  );

  for (const die of unused) {
    let useful = false;

    const pAxis = state.slots[partnerAxisSlot];
    if (
      pAxis &&
      !state.slots[role === 'pilot' ? 'axis_pilot' : 'axis_copilot']
    ) {
      const pilotV = role === 'pilot' ? die.value : pAxis.value;
      const copilotV = role === 'copilot' ? die.value : pAxis.value;
      const proj = state.axis + (copilotV - pilotV) + state.currentWind;
      if (isFinalRound ? proj === 0 : Math.abs(proj) <= 1) {
        useful = true;
      }
    }

    const pEng = state.slots[partnerEngineSlot];
    if (
      pEng &&
      !state.slots[role === 'pilot' ? 'engine_pilot' : 'engine_copilot']
    ) {
      const speed = pEng.value + die.value;
      if (isFinalRound) {
        if (speed <= getEffectiveBrakeThreshold(state)) useful = true;
      } else {
        const adv =
          speed <= state.blueAero ? 0 : speed <= state.orangeAero ? 1 : 2;
        let safe = true;
        for (let s = 1; s <= adv; s += 1) {
          const pos = state.approachPos + s;
          if (
            pos >= state.approachTraffic.length ||
            state.approachTraffic[pos] > 0
          ) {
            safe = false;
            break;
          }
        }
        if (safe) useful = true;
      }
    }

    const targetIdx = state.approachPos + die.value - 1;
    if (
      targetIdx >= 0 &&
      targetIdx < state.approachTraffic.length &&
      state.approachTraffic[targetIdx] > 0
    ) {
      useful = true;
    }

    if (neededSwitchValues.has(die.value)) {
      useful = true;
    }

    if (
      isFinalRound &&
      mandatoryUnfilled.includes(
        role === 'pilot' ? 'engine_pilot' : 'engine_copilot'
      ) &&
      die.value <= 2
    ) {
      useful = true;
    }

    if (!useful) {
      toReroll.push(die.id);
    }
  }

  return toReroll;
}

function slotCategory(slotId: SlotId): TutorialCategory {
  if (slotId === 'axis_pilot' || slotId === 'axis_copilot') return 'axis';
  if (slotId === 'engine_pilot' || slotId === 'engine_copilot') return 'engine';
  if (
    slotId === 'radio_pilot' ||
    slotId === 'radio_copilot_1' ||
    slotId === 'radio_copilot_2'
  ) {
    return 'radio';
  }
  if (slotId === 'gear_1' || slotId === 'gear_2' || slotId === 'gear_3') {
    return 'gear';
  }
  if (
    slotId === 'flap_1' ||
    slotId === 'flap_2' ||
    slotId === 'flap_3' ||
    slotId === 'flap_4'
  ) {
    return 'flap';
  }
  if (slotId === 'brake_1' || slotId === 'brake_2' || slotId === 'brake_3') {
    return 'brake';
  }
  return 'coffee';
}

function fmtAxisShort(axis: number): string {
  if (axis === 0) return '0°（水平）';
  return axis > 0 ? `+${axis}°（右倾）` : `${axis}°（左倾）`;
}

function actorLabelZh(role: Role): string {
  return role === 'pilot' ? '机长' : '副驾';
}

/**
 * Recommends the best single next move for `role` with beginner-friendly Chinese explanations.
 * Strictly safe on masked `ClientGameState` (never inspects opponent's unplaced dice values).
 */
export function getTutorialRecommendation(
  state: GameState | ClientGameState,
  role: Role
): TutorialRecommendation | null {
  if (state.phase !== 'placement' || state.currentTurn !== role) {
    return null;
  }

  const unused = state.dice[role].filter((d) => !d.used && d.value >= 1 && d.value <= 6);
  if (unused.length === 0) {
    return null;
  }

  let move: AIMove;
  try {
    move = chooseAIMove(state, role);
  } catch {
    return null;
  }

  const die = unused.find((d) => d.id === move.dieId);
  if (!die) return null;

  const legal = getLegalPlacements(state, role, move.dieId, move.coffeeDelta);
  const placement = legal.find((p) => p.slotId === move.slotId);
  if (!placement) return null;

  const { slotId, adjustedValue, coffeeUsed } = placement;
  const originalValue = die.value;
  const category = slotCategory(slotId);
  const slotLabel = SLOT_DEFINITIONS[slotId].labelZh;
  const airportIndex = state.approachTraffic.length - 1;
  const distToAirport = Math.max(0, airportIndex - state.approachPos);
  const coffeePhrase =
    coffeeUsed > 0
      ? `（先用 ${coffeeUsed} 杯咖啡把 ${originalValue} 调成 ${adjustedValue}）`
      : '';

  const unfilledMandatory = getMandatorySlotsForRole(role).filter(
    (s) => !state.slots[s]
  );
  const mandatoryForced = unused.length <= unfilledMandatory.length;
  const mandatoryPrefix = mandatoryForced
    ? `本回合剩余 ${unused.length} 颗骰子必须填满必选槽：`
    : '';

  let titleZh = '';
  let reasonZh = '';
  let ruleTipZh = '';

  if (category === 'axis') {
    ruleTipZh =
      '轴线规则：副驾点数 − 机长点数 = 倾斜变化；达到 ±3 立即侧翻，最终落地时必须归零（0°）。';
    const partnerSlot: SlotId =
      slotId === 'axis_pilot' ? 'axis_copilot' : 'axis_pilot';
    const partnerPlaced = state.slots[partnerSlot];
    if (partnerPlaced) {
      const projected = placement.projectedAxis ?? state.axis;
      const windNote =
        state.currentWind !== 0
          ? `（回合末横风 ${state.currentWind > 0 ? `+${state.currentWind}` : state.currentWind} 后为 ${fmtAxisShort(projected + state.currentWind)}）`
          : '';
      titleZh =
        projected === 0 ? '精准拉平机翼至 0°' : '先稳住机翼轴线防侧翻';
      reasonZh = `${mandatoryPrefix}把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：搭档已放 ${partnerPlaced.value}，结算后机身轴线为 ${fmtAxisShort(projected)}${windNote}，远离 ±3 侧翻红区。`;
    } else {
      titleZh = '先稳住机翼轴线';
      const currentDesc =
        state.axis === 0
          ? '居中点数最容易让搭档配平'
          : `当前机身偏在 ${fmtAxisShort(state.axis)}，放 ${adjustedValue} 方便搭档把机翼拉回水平`;
      reasonZh = `${mandatoryPrefix}把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：副驾点数 − 机长点数 = 倾斜格数，${currentDesc}。`;
    }
  } else if (category === 'engine') {
    const partnerSlot: SlotId =
      slotId === 'engine_pilot' ? 'engine_copilot' : 'engine_pilot';
    const partnerPlaced = state.slots[partnerSlot];
    if (state.altitude === 0) {
      const effBrake = getEffectiveBrakeThreshold(state);
      ruleTipZh =
        '最终着陆（0ft）规则：双方引擎点数之和必须 ≤ 有效刹车阈值，否则冲出跑道！';
      titleZh = '轻推引擎确保安全刹停';
      if (partnerPlaced) {
        const speed = placement.projectedSpeed ?? adjustedValue + partnerPlaced.value;
        reasonZh = `${mandatoryPrefix}把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：与搭档合计着陆速度 ${speed} ≤ 有效刹车阈值 ${effBrake}，可稳稳刹停在跑道内！`;
      } else {
        reasonZh = `${mandatoryPrefix}现在是 0ft 最终着陆回合，先把小点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」，为搭档留出足够刹停余量（总速度须 ≤ ${effBrake}）。`;
      }
    } else {
      ruleTipZh = `引擎规则：总推力 ≤ 蓝线(${state.blueAero})前进 0 格，${state.blueAero + 1}~${state.orangeAero} 前进 1 格，>${state.orangeAero} 前进 2 格；撞到飞机或飞越跑道即坠毁。`;
      if (partnerPlaced) {
        const speed = placement.projectedSpeed ?? adjustedValue + partnerPlaced.value;
        const advance = placement.projectedAdvance ?? 0;
        const remainAfter = Math.max(0, airportIndex - (state.approachPos + advance));
        titleZh =
          advance === 0
            ? '控速悬停避开前方阻塞'
            : advance === 2
              ? '全速推进 2 格追赶进近'
              : '控制引擎安全前进 1 格';
        const fuelNote =
          state.fuel !== undefined ? `（消耗 ${speed} 燃油）` : '';
        reasonZh = `${mandatoryPrefix}把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：与搭档（${partnerPlaced.value}）合计总推力 ${speed}，本轮安全前进 ${advance} 格，距跑道还剩 ${remainAfter} 格${fuelNote}。`;
      } else {
        const nextBlocked =
          state.approachPos + 1 < state.approachTraffic.length &&
          state.approachTraffic[state.approachPos + 1] > 0;
        titleZh = nextBlocked ? '低推力控速防撞机' : '控制引擎推进节奏';
        const pacingHint = nextBlocked
          ? '正前方航道还有飞机，放低点数避免总推力过大撞机'
          : distToAirport === 0
            ? '已抵达跑道上空，放小点数防止飞越机场'
            : `目前距跑道还有 ${distToAirport} 格，放 ${adjustedValue} 便于搭档凑出 ${state.blueAero + 1}~${state.orangeAero} 推力平稳进近`;
        reasonZh = `${mandatoryPrefix}把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：${pacingHint}。`;
      }
    }
  } else if (category === 'radio') {
    ruleTipZh =
      '无线电规则：点数 N 清除从当前位置数第 N 格（当前格=1、前方第 1 格=2…）的 1 架飞机。';
    if (placement.radioWillClear && placement.radioTargetIndex !== undefined) {
      const dist = placement.radioTargetIndex - state.approachPos;
      titleZh =
        dist <= 1 ? '立即用无线电清掉前方客机！' : '用无线电提前清理航道';
      const targetDesc =
        dist === 0
          ? '当前跑道格'
          : placement.radioTargetIndex === airportIndex
            ? `前方第 ${dist} 格（机场跑道）`
            : `前方第 ${dist} 格`;
      reasonZh = `把点数 ${adjustedValue}${coffeePhrase} 放进「${slotLabel}」，可直接清除${targetDesc}的 1 架飞机，防止后续推进时发生空中相撞！`;
    } else {
      titleZh = '用无线电槽安全消化多余点数';
      reasonZh = `当前航道无迫切清除目标，将点数 ${adjustedValue} 放入「${slotLabel}」作为安全弃骰，把好点数留给轴线与引擎。`;
    }
  } else if (category === 'gear') {
    const deployed = state.gears.filter(Boolean).length;
    ruleTipZh =
      '起落架规则（机长专属）：落地前 3 组必须全部展开（顺序不限）；每展开 1 组，蓝色气动线 +1。';
    titleZh = '展开起落架并右推蓝线';
    reasonZh = `把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：永久放下这组起落架（完成 ${deployed + 1}/3），同时蓝色减速线 ${state.blueAero} → ${state.blueAero + 1}。`;
  } else if (category === 'flap') {
    const deployed = state.flaps.filter(Boolean).length;
    ruleTipZh =
      '襟翼规则（副驾专属）：落地前须按 1→2→3→4 顺序全部展开；每展开 1 组，橙色气动线 +1。';
    titleZh = '按序展开襟翼扩展安全速域';
    reasonZh = `把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：永久完成第 ${deployed + 1}/4 级襟翼，橙色气动线 ${state.orangeAero} → ${state.orangeAero + 1}。`;
  } else if (category === 'brake') {
    const nextThreshold =
      slotId === 'brake_1' ? 2 : slotId === 'brake_2' ? 4 : 6;
    ruleTipZh =
      '刹车规则（机长专属）：须按 2 → 4 → 6 顺序激活，决定 0ft 最终着陆时的最大允许速度。';
    titleZh = '按顺序预热刹车';
    reasonZh = `把点数 ${adjustedValue}${coffeePhrase} 放入「${slotLabel}」：永久将刹车阈值提升至 ${nextThreshold}，最终着陆更不容易冲出跑道！`;
  } else {
    ruleTipZh =
      '咖啡规则（双方共用，上限 3 杯）：任意点数均可泡咖啡；后续放骰可消耗 1 杯把点数 ±1。';
    if (state.coffeeTokens < 3) {
      titleZh = '泡一杯咖啡留着调点';
      reasonZh = `把点数 ${adjustedValue} 放入「${slotLabel}」：获得 1 杯专注咖啡（${state.coffeeTokens} → ${state.coffeeTokens + 1}/3），关键时刻能把骰子 ±1 精准救场！`;
    } else {
      titleZh = '用咖啡槽安全消化多余点数';
      reasonZh = `当前专注咖啡已满（3/3），把点数 ${adjustedValue} 放入「${slotLabel}」安全消化，保留核心点数给必选槽。`;
    }
  }

  return {
    dieId: move.dieId,
    slotId,
    coffeeDelta: move.coffeeDelta,
    originalValue,
    adjustedValue,
    category,
    titleZh,
    reasonZh,
    ruleTipZh,
  };
}

/**
 * Returns the 6 core safe-landing checklist items with live completion & urgency status.
 */
export function getLandingChecklist(
  state: GameState | ClientGameState
): LandingChecklistItem[] {
  const airportIndex = state.approachTraffic.length - 1;
  const distRemaining = Math.max(0, airportIndex - state.approachPos);
  const normalRoundsRemaining = Math.max(0, 6 - state.round);

  const runwayPlanes = state.approachTraffic[airportIndex] ?? 0;
  const aheadPlanes = state.approachTraffic
    .slice(state.approachPos)
    .reduce((sum, count) => sum + count, 0);
  const nextSpaceBlocked =
    state.approachPos + 1 < state.approachTraffic.length &&
    state.approachTraffic[state.approachPos + 1] > 0;

  const gearsCount = state.gears.filter(Boolean).length;
  const flapsCount = state.flaps.filter(Boolean).length;
  const effBrake = getEffectiveBrakeThreshold(state);
  const hasIce = effBrake < state.brakeThreshold;

  const brakesReady =
    state.altitude === 0 && state.lastSpeed !== null
      ? state.lastSpeed <= effBrake
      : state.brakeThreshold >= 2 && effBrake >= 2;

  const brakeDetail =
    state.altitude === 0 && state.lastSpeed !== null
      ? `速度 ${state.lastSpeed} / 阈值 ${effBrake}`
      : hasIce
        ? `有效阈值 ${effBrake}（结冰-1，落地须 ≥ 推力）`
        : `阈值 ${effBrake}/6（0ft 须 ≥ 引擎推力）`;

  return [
    {
      id: 'approach',
      done: state.approachPos === airportIndex,
      labelZh: '抵达机场跑道',
      detailZh:
        state.approachPos === airportIndex
          ? '已抵近跑道'
          : `还差 ${distRemaining} 格`,
      urgent:
        state.approachPos !== airportIndex &&
        (state.altitude <= 1000 || distRemaining > normalRoundsRemaining * 2),
    },
    {
      id: 'traffic',
      done: aheadPlanes === 0,
      labelZh: '跑道与航道清空',
      detailZh:
        aheadPlanes === 0
          ? '航道全空'
          : runwayPlanes > 0
            ? `前方 ${aheadPlanes} 架（跑道 ${runwayPlanes}）`
            : `前方 ${aheadPlanes} 架`,
      urgent:
        aheadPlanes > 0 &&
        (nextSpaceBlocked || state.altitude <= 1000),
    },
    {
      id: 'axis',
      done: state.axis === 0,
      labelZh: '机翼归零水平',
      detailZh: fmtAxisShort(state.axis),
      urgent:
        Math.abs(state.axis) >= 2 ||
        (state.altitude === 0 && state.axis !== 0),
    },
    {
      id: 'gears',
      done: gearsCount === 3,
      labelZh: '起落架全展开',
      detailZh: `${gearsCount}/3`,
      urgent: gearsCount < 3 && state.round >= 6,
    },
    {
      id: 'flaps',
      done: flapsCount === 4,
      labelZh: '襟翼全展开',
      detailZh: `${flapsCount}/4`,
      urgent: flapsCount < 4 && state.round >= 6,
    },
    {
      id: 'brakes',
      done: brakesReady,
      labelZh: '刹车已预热',
      detailZh: brakeDetail,
      urgent:
        !brakesReady ||
        (state.altitude === 0 &&
          state.lastSpeed !== null &&
          state.lastSpeed > effBrake) ||
        (state.round >= 6 && effBrake < 4),
    },
  ];
}

/**
 * Narrates what `actorRole` (e.g. AI partner) just did between `prev` and `next` in plain Chinese.
 */
export function explainActionZh(
  prev: GameState | ClientGameState,
  next: GameState | ClientGameState,
  actorRole: Role
): string | null {
  const actor = actorLabelZh(actorRole);

  // Detect newly occupied slot within the same round
  const addedEntry = (Object.keys(next.slots) as SlotId[]).find((slotId) => {
    const placed = next.slots[slotId];
    return Boolean(placed && !prev.slots[slotId] && placed.role === actorRole);
  });

  if (addedEntry) {
    const placed = next.slots[addedEntry]!;
    const coffeeNote =
      placed.coffeeUsed > 0 ? `（消耗 ${placed.coffeeUsed} 杯咖啡调点）` : '';

    if (addedEntry === 'axis_pilot' || addedEntry === 'axis_copilot') {
      const partnerSlot: SlotId =
        addedEntry === 'axis_pilot' ? 'axis_copilot' : 'axis_pilot';
      if (next.slots[partnerSlot]) {
        return `${actor}把 ${placed.value}${coffeeNote} 放入机翼轴线，结算后机身当前在 ${fmtAxisShort(next.axis)}！`;
      }
      return `${actor}先把 ${placed.value}${coffeeNote} 放入机翼轴线，等你稍后配平机翼。`;
    }

    if (addedEntry === 'engine_pilot' || addedEntry === 'engine_copilot') {
      const partnerSlot: SlotId =
        addedEntry === 'engine_pilot' ? 'engine_copilot' : 'engine_pilot';
      if (next.slots[partnerSlot] && next.lastSpeed !== null) {
        if (prev.altitude === 0) {
          const effBrake = getEffectiveBrakeThreshold(next);
          if (next.phase === 'lost') {
            return `${actor}把 ${placed.value} 放入引擎，着陆速度 ${next.lastSpeed} 超过了有效刹车阈值 ${effBrake}！`;
          }
          return `${actor}把 ${placed.value}${coffeeNote} 放入引擎，最终着陆速度 ${next.lastSpeed} ≤ 刹车阈值 ${effBrake}，制动受控！`;
        }
        const adv = next.lastAdvance ?? 0;
        const remain = Math.max(0, next.approachTraffic.length - 1 - next.approachPos);
        if (next.phase === 'lost') {
          return `${actor}把 ${placed.value} 放入引擎（总推力 ${next.lastSpeed}），${next.endReasonZh ?? '触发险情！'}`;
        }
        return `${actor}把 ${placed.value}${coffeeNote} 放入引擎，合计推力 ${next.lastSpeed} 让客机前进 ${adv} 格（距跑道还剩 ${remain} 格）！`;
      }
      return `${actor}先把 ${placed.value}${coffeeNote} 放入引擎槽，等你配合决定本轮总推力。`;
    }

    if (
      addedEntry === 'radio_pilot' ||
      addedEntry === 'radio_copilot_1' ||
      addedEntry === 'radio_copilot_2'
    ) {
      const prevSum = prev.approachTraffic.reduce((a, b) => a + b, 0);
      const nextSum = next.approachTraffic.reduce((a, b) => a + b, 0);
      if (nextSum < prevSum) {
        const dist = placed.value - 1;
        return `${actor}用无线电（点数 ${placed.value}${coffeeNote}）清除了${dist === 0 ? '当前格' : `前方第 ${dist} 格`}的 1 架飞机，为你扫清航道！`;
      }
      return `${actor}将点数 ${placed.value} 放入无线电槽消化（对应格无飞机）。`;
    }

    if (
      addedEntry === 'gear_1' ||
      addedEntry === 'gear_2' ||
      addedEntry === 'gear_3'
    ) {
      const done = next.gears.filter(Boolean).length;
      return `${actor}用点数 ${placed.value}${coffeeNote} 展开了起落架（${done}/3），蓝色气动线提升至 ${next.blueAero}！`;
    }

    if (
      addedEntry === 'flap_1' ||
      addedEntry === 'flap_2' ||
      addedEntry === 'flap_3' ||
      addedEntry === 'flap_4'
    ) {
      const done = next.flaps.filter(Boolean).length;
      return `${actor}用点数 ${placed.value}${coffeeNote} 展开了第 ${done}/4 级襟翼，橙色气动线提升至 ${next.orangeAero}！`;
    }

    if (
      addedEntry === 'brake_1' ||
      addedEntry === 'brake_2' ||
      addedEntry === 'brake_3'
    ) {
      return `${actor}用点数 ${placed.value}${coffeeNote} 激活了刹车系统，刹停阈值提升至 ${next.brakeThreshold}！`;
    }

    if (
      addedEntry === 'coffee_1' ||
      addedEntry === 'coffee_2' ||
      addedEntry === 'coffee_3'
    ) {
      if (next.coffeeTokens > prev.coffeeTokens) {
        return `${actor}泡了一杯咖啡（当前 ${next.coffeeTokens}/3 杯），随时可用来把骰子 ±1 调点！`;
      }
      return `${actor}把点数 ${placed.value} 放入咖啡槽消化（咖啡已满 3/3 杯）。`;
    }
  }

  // Handle round-ending 8th die placement (where next.slots resets to {} for the new round)
  if (next.logs.length > prev.logs.length) {
    const newLogs = next.logs.slice(prev.logs.length);
    const actionLog = newLogs.find((l) => l.type === 'action');
    if (next.round > prev.round) {
      const base = actionLog
        ? actionLog.messageZh.replace(/。$/, '')
        : `${actor}完成了本回合最后一步操作`;
      return `${base}；本回合结束，客机顺利下降至 ${next.altitude}ft！`;
    }
    if (next.phase === 'won' && next.endReasonZh) {
      return `${actor}完成最后一步操作：${next.endReasonZh}`;
    }
    if (next.phase === 'lost' && next.endReasonZh) {
      return `${actor}操作后触发险情：${next.endReasonZh}`;
    }
    if (actionLog) {
      return actionLog.messageZh;
    }
  }

  return null;
}
