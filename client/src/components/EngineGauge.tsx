import React from 'react';
import type { AirportScenario, ClientGameState, LegalPlacement, SlotId } from '../../../shared/types';
import { DiceIcon } from './DiceIcon';

interface EngineGaugeProps {
  state: ClientGameState;
  scenario: AirportScenario;
  legalBySlot: Partial<Record<SlotId, LegalPlacement>>;
  hoveredSlot: SlotId | null;
  onPlace: (slotId: SlotId) => void;
  onHoverSlot: (slotId: SlotId | null) => void;
}

const SPEED_VALUES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const EngineGauge: React.FC<EngineGaugeProps> = ({
  state,
  scenario,
  legalBySlot,
  hoveredSlot,
  onPlace,
  onHoverSlot,
}) => {
  const pilotSlot = state.slots.engine_pilot;
  const copilotSlot = state.slots.engine_copilot;
  const pilotLegal = legalBySlot.engine_pilot;
  const copilotLegal = legalBySlot.engine_copilot;

  const isFinalRound = state.altitude === 0;
  const icePenalty = scenario.modules.iceBrakes ? 1 : 0;
  const effectiveBrake = Math.max(0, state.brakeThreshold - icePenalty);

  const currentSpeed =
    pilotSlot && copilotSlot ? pilotSlot.value + copilotSlot.value : null;

  const hoveredLegal =
    hoveredSlot === 'engine_pilot' || hoveredSlot === 'engine_copilot'
      ? legalBySlot[hoveredSlot]
      : undefined;
  const previewSpeed = hoveredLegal?.projectedSpeed;

  return (
    <div className="bezel-card engine-panel">
      <div className="sys-header">
        <span>
          引擎推力与气动 ENGINES{' '}
          {isFinalRound && (
            <span style={{ color: '#fca5a5', marginLeft: 6 }}>· 最终接地刹停判定</span>
          )}
        </span>
        <span className="sys-title-en">
          {isFinalRound
            ? `刹停阈值 ≤ ${effectiveBrake}${icePenalty ? ' (结冰-1)' : ''}`
            : `蓝标 ${state.blueAero} · 橙标 ${state.orangeAero}`}
        </span>
      </div>

      <div className="engine-row">
        {/* Pilot Engine Slot */}
        <button
          type="button"
          className={[
            'axis-slot-card pilot-card',
            pilotLegal ? 'slot-legal' : '',
            pilotLegal ? `slot-risk-${pilotLegal.riskLevel}` : '',
            !pilotSlot ? 'slot-mandatory-warn' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          disabled={!pilotLegal}
          onClick={() => pilotLegal && onPlace('engine_pilot')}
          onMouseEnter={() => pilotLegal && onHoverSlot('engine_pilot')}
          onMouseLeave={() => onHoverSlot(null)}
          data-slot="engine_pilot"
        >
          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--pilot)' }}>
            机长引擎 · 必放
          </span>
          {pilotSlot ? (
            <DiceIcon
              value={pilotSlot.value}
              role="pilot"
              size="md"
              coffeeDelta={pilotSlot.value - pilotSlot.originalValue}
            />
          ) : (
            <div className="slot-socket" style={{ width: 44, height: 44 }}>
              THR
            </div>
          )}
        </button>

        {/* Speed Scale 2..12 */}
        <div className="speed-scale-box">
          <div className="speed-ticks">
            {SPEED_VALUES.map((val) => {
              let zoneClass = '';
              if (isFinalRound) {
                zoneClass = val <= effectiveBrake ? 'zone-brake-safe' : 'zone-brake-over';
              } else {
                zoneClass =
                  val <= state.blueAero
                    ? 'zone-0'
                    : val <= state.orangeAero
                      ? 'zone-1'
                      : 'zone-2';
              }

              const isCurrent = currentSpeed === val;
              const isPreview = previewSpeed === val;

              return (
                <div
                  key={val}
                  className={[
                    'speed-tick',
                    zoneClass,
                    isCurrent ? 'tick-active' : '',
                    isPreview ? 'tick-preview' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span>{val}</span>
                  {/* Visual marker dots for Blue Aero / Orange Aero / Brake */}
                  <div style={{ display: 'flex', gap: 2, height: 5, marginTop: 2 }}>
                    {!isFinalRound && val === state.blueAero && (
                      <span className="led led-blue" style={{ width: 5, height: 5 }} title="蓝色气动标记" />
                    )}
                    {!isFinalRound && val === state.orangeAero && (
                      <span className="led led-orange" style={{ width: 5, height: 5 }} title="橙色气动标记" />
                    )}
                    {val === effectiveBrake && effectiveBrake > 0 && (
                      <span className="led led-red" style={{ width: 5, height: 5 }} title="刹车阈值线" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="speed-legend">
            {isFinalRound ? (
              <>
                <span style={{ color: '#86efac', fontWeight: 700 }}>
                  ● 2~{effectiveBrake} 安全刹停
                </span>
                <span style={{ color: '#fca5a5', fontWeight: 700 }}>
                  ● {effectiveBrake + 1}~12 冲出跑道坠毁
                </span>
              </>
            ) : (
              <>
                <span style={{ color: '#7dd3fc' }}>≤{state.blueAero}: 进近 0 格</span>
                <span style={{ color: '#fdba74' }}>
                  {state.blueAero + 1}~{state.orangeAero}: 进近 1 格
                </span>
                <span style={{ color: '#fca5a5' }}>≥{state.orangeAero + 1}: 进近 2 格</span>
              </>
            )}
            {currentSpeed !== null && (
              <span className="mono" style={{ color: '#f8fafc', fontWeight: 800 }}>
                当前推力 {currentSpeed}
              </span>
            )}
          </div>
        </div>

        {/* Co-Pilot Engine Slot */}
        <button
          type="button"
          className={[
            'axis-slot-card copilot-card',
            copilotLegal ? 'slot-legal' : '',
            copilotLegal ? `slot-risk-${copilotLegal.riskLevel}` : '',
            !copilotSlot ? 'slot-mandatory-warn' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          disabled={!copilotLegal}
          onClick={() => copilotLegal && onPlace('engine_copilot')}
          onMouseEnter={() => copilotLegal && onHoverSlot('engine_copilot')}
          onMouseLeave={() => onHoverSlot(null)}
          data-slot="engine_copilot"
        >
          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--copilot)' }}>
            副驾引擎 · 必放
          </span>
          {copilotSlot ? (
            <DiceIcon
              value={copilotSlot.value}
              role="copilot"
              size="md"
              coffeeDelta={copilotSlot.value - copilotSlot.originalValue}
            />
          ) : (
            <div className="slot-socket" style={{ width: 44, height: 44 }}>
              THR
            </div>
          )}
        </button>
      </div>
    </div>
  );
};
