import {
  getAllLegalMovesForRole,
  getEffectiveBrakeThreshold,
  getMandatorySlotsForRole,
  placeDie,
} from './engine';
import type { AIMove, GameState, LegalPlacement, Role } from './types';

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
