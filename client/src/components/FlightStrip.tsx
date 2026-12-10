import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Flag,
  Flame,
  Minus,
  Plane,
  RotateCw,
  Snowflake,
  Wind,
} from 'lucide-react';
import type { AirportScenario, ClientGameState } from '../../../shared/types';

interface FlightStripProps {
  state: ClientGameState;
  scenario: AirportScenario;
  highlightedRadioIndex?: number;
  projectedAdvance?: number;
}

const ALTITUDE_ROUNDS = [
  { round: 1, alt: 6000, starter: 'pilot' as const, reroll: true },
  { round: 2, alt: 5000, starter: 'copilot' as const, reroll: false },
  { round: 3, alt: 4000, starter: 'pilot' as const, reroll: false },
  { round: 4, alt: 3000, starter: 'copilot' as const, reroll: false },
  { round: 5, alt: 2000, starter: 'pilot' as const, reroll: true },
  { round: 6, alt: 1000, starter: 'copilot' as const, reroll: false },
  { round: 7, alt: 0, starter: 'pilot' as const, reroll: false },
];

export const FlightStrip: React.FC<FlightStripProps> = ({
  state,
  scenario,
  highlightedRadioIndex,
  projectedAdvance,
}) => {
  const airportIndex = state.approachTraffic.length - 1;
  const remainingTiles = Math.max(0, airportIndex - state.approachPos);
  const projectedPos =
    projectedAdvance !== undefined ? state.approachPos + projectedAdvance : undefined;

  const hasWind = Boolean(scenario.modules.wind);
  const hasFuel = Boolean(scenario.modules.kerosene && state.fuel !== undefined);
  const hasIce = Boolean(scenario.modules.iceBrakes);
  const hasModules = hasWind || hasFuel || hasIce;

  const fuelPct =
    hasFuel && state.maxFuel && state.fuel !== undefined
      ? Math.max(0, Math.min(100, (state.fuel / state.maxFuel) * 100))
      : 0;
  const fuelColor =
    state.fuel !== undefined && state.fuel <= 8
      ? '#ef4444'
      : state.fuel !== undefined && state.fuel <= 16
        ? '#f59e0b'
        : '#22c55e';

  return (
    <section className="flight-strip" aria-label="飞行仪表条">
      {/* Altitude Track */}
      <div className="bezel-card strip-panel">
        <div className="strip-label">
          <span>ALTITUDE · 高度表</span>
          <span style={{ color: state.altitude === 0 ? '#fca5a5' : 'var(--pilot)' }}>
            R{state.round}/7 · {state.altitude} FT
          </span>
        </div>
        <div className="altitude-track">
          {ALTITUDE_ROUNDS.map((step) => {
            const isCurrent = state.round === step.round;
            const isPassed = state.round > step.round;
            const isFinal = step.alt === 0;
            return (
              <div
                key={step.round}
                className={[
                  'alt-step',
                  isCurrent ? 'alt-current' : '',
                  isPassed ? 'alt-passed' : '',
                  isFinal ? 'alt-final' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={`第 ${step.round} 回合 · ${step.alt}ft · 先手：${
                  step.starter === 'pilot' ? '机长' : '副机长'
                }${step.reroll ? ' · 获得重掷标记' : ''}`}
              >
                <span>{step.alt === 0 ? '0ft' : `${step.alt / 1000}k`}</span>
                <div className="alt-meta">
                  <span
                    className={`led ${step.starter === 'pilot' ? 'led-blue' : 'led-orange'}`}
                    style={{ width: 6, height: 6 }}
                  />
                  {step.reroll && (
                    <span className="alt-reroll-tag" title="本回合获得重掷标记">
                      <RotateCw size={9} />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Approach Track Radar */}
      <div className="bezel-card strip-panel">
        <div className="strip-label">
          <span>APPROACH RADAR · 进近航道 ({scenario.code})</span>
          <span style={{ color: remainingTiles === 0 ? '#86efac' : '#e2e8f0' }}>
            {remainingTiles === 0
              ? '已抵达机场上空 · 准备接地'
              : `距跑道 ${remainingTiles} 格`}
          </span>
        </div>
        <div className="approach-track">
          {state.approachTraffic.map((planes, idx) => {
            const isCurrent = idx === state.approachPos;
            const isPassed = idx < state.approachPos;
            const isAirport = idx === airportIndex;
            const isRadioTarget = highlightedRadioIndex === idx;
            const isProjected =
              projectedPos !== undefined && idx === projectedPos && idx !== state.approachPos;
            const relDist = idx - state.approachPos + 1;

            return (
              <div
                key={idx}
                className={[
                  'approach-tile',
                  isPassed ? 'tile-passed' : '',
                  isCurrent ? 'tile-current' : '',
                  isAirport ? 'tile-airport' : '',
                  isRadioTarget ? 'tile-radio-target' : '',
                  isProjected ? 'tile-projected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={
                  isAirport
                    ? `跑道终点 (${scenario.code}) · 滞留航机 ${planes} 架`
                    : `航段 ${idx + 1} · 滞留航机 ${planes} 架`
                }
              >
                <div className="tile-idx">
                  <span>{relDist >= 1 && relDist <= 6 ? `R${relDist}` : `#${idx + 1}`}</span>
                  {isAirport ? (
                    <span style={{ color: '#4ade80', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      <Flag size={9} /> RWY
                    </span>
                  ) : isCurrent ? (
                    <span className="player-aircraft-badge">YOU</span>
                  ) : null}
                </div>

                <div className="tile-planes">
                  {isCurrent && (
                    <Plane
                      size={15}
                      color="#38bdf8"
                      style={{
                        transform: 'rotate(45deg)',
                        filter: 'drop-shadow(0 0 5px rgba(56,189,248,0.8))',
                      }}
                    />
                  )}
                  {planes > 0 ? (
                    Array.from({ length: planes }).map((_, pIdx) => (
                      <Plane
                        key={pIdx}
                        size={13}
                        className="traffic-plane"
                        style={{ transform: 'rotate(-135deg)' }}
                      />
                    ))
                  ) : !isCurrent ? (
                    <span style={{ fontSize: 9.5, color: 'rgba(100,116,139,0.55)' }}>CLR</span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dynamic Scenario Module Gauges */}
      {hasModules && (
        <div className="modules-strip">
          {hasWind && (
            <div className="bezel-card module-gauge" title="本回合结束时横风将偏移机身轴线">
              <div className="strip-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Wind size={11} color="#38bdf8" /> WIND
                </span>
              </div>
              <div
                className="mono"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  color: state.currentWind === 0 ? '#94a3b8' : '#7dd3fc',
                }}
              >
                {state.currentWind < 0 ? (
                  <>
                    <ArrowLeft size={16} color="#38bdf8" />
                    <span>左偏 {state.currentWind}</span>
                  </>
                ) : state.currentWind > 0 ? (
                  <>
                    <span>右偏 +{state.currentWind}</span>
                    <ArrowRight size={16} color="#fb923c" />
                  </>
                ) : (
                  <>
                    <Minus size={14} />
                    <span>无横风</span>
                  </>
                )}
              </div>
            </div>
          )}

          {hasFuel && state.fuel !== undefined && state.maxFuel !== undefined && (
            <div className="bezel-card module-gauge" style={{ minWidth: 136 }}>
              <div className="strip-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Flame size={11} color={fuelColor} /> FUEL
                </span>
                <span className="mono" style={{ color: fuelColor, fontWeight: 800 }}>
                  {state.fuel}/{state.maxFuel}
                </span>
              </div>
              <div className="fuel-bar-track">
                <div
                  className="fuel-bar-fill"
                  style={{ width: `${fuelPct}%`, background: fuelColor }}
                />
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-dim)' }}>
                回合漏油 -{scenario.modules.kerosene?.leakPerRound ?? 1}
              </div>
            </div>
          )}

          {hasIce && (
            <div className="bezel-card module-gauge" style={{ minWidth: 108 }}>
              <div className="strip-label">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#a5f3fc' }}>
                  <Snowflake size={11} /> ICE RWY
                </span>
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#cffafe' }}>结冰跑道</div>
              <div className="mono" style={{ fontSize: 10, color: '#67e8f9' }}>
                最终刹停 -1
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
