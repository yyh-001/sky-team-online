import React from 'react';
import type { ClientGameState, LegalPlacement, SlotId } from '../../../shared/types';
import { DiceIcon } from './DiceIcon';

interface AttitudeIndicatorProps {
  state: ClientGameState;
  legalBySlot: Partial<Record<SlotId, LegalPlacement>>;
  hoveredSlot: SlotId | null;
  onPlace: (slotId: SlotId) => void;
  onHoverSlot: (slotId: SlotId | null) => void;
}

export const AttitudeIndicator: React.FC<AttitudeIndicatorProps> = ({
  state,
  legalBySlot,
  hoveredSlot,
  onPlace,
  onHoverSlot,
}) => {
  const pilotSlot = state.slots.axis_pilot;
  const copilotSlot = state.slots.axis_copilot;
  const pilotLegal = legalBySlot.axis_pilot;
  const copilotLegal = legalBySlot.axis_copilot;

  const hoveredLegal =
    hoveredSlot === 'axis_pilot' || hoveredSlot === 'axis_copilot'
      ? legalBySlot[hoveredSlot]
      : undefined;

  const currentAxis = state.axis;
  const clampedAxis = Math.max(-3, Math.min(3, currentAxis));
  const angleDeg = clampedAxis * 18; // -54deg .. +54deg

  const projectedAxis = hoveredLegal?.projectedAxis;
  const projectedAngle =
    projectedAxis !== undefined ? Math.max(-3, Math.min(3, projectedAxis)) * 18 : undefined;

  const axisStatus =
    Math.abs(currentAxis) >= 3
      ? { label: '失速侧翻!', color: '#f87171' }
      : Math.abs(currentAxis) === 2
        ? { label: `危险倾斜 ${currentAxis > 0 ? `+${currentAxis}` : currentAxis}`, color: '#fbbf24' }
        : currentAxis === 0
          ? { label: '机翼水平 0', color: '#4ade80' }
          : {
              label: `${currentAxis > 0 ? '右倾 +' : '左倾 '}${currentAxis}`,
              color: currentAxis > 0 ? '#fb923c' : '#38bdf8',
            };

  return (
    <div className="bezel-card attitude-panel">
      <div className="sys-header">
        <span>姿态仪 · 机身轴线 AXIS</span>
        <span className="sys-title-en">
          副机长 − 机长 = 偏移 · ±3 失速
        </span>
      </div>

      <div className="attitude-row">
        {/* Pilot Axis Slot (Blue) */}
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
          onClick={() => pilotLegal && onPlace('axis_pilot')}
          onMouseEnter={() => pilotLegal && onHoverSlot('axis_pilot')}
          onMouseLeave={() => onHoverSlot(null)}
          data-slot="axis_pilot"
        >
          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--pilot)' }}>
            机长轴线 · 必放
          </span>
          {pilotSlot ? (
            <DiceIcon
              value={pilotSlot.value}
              role="pilot"
              size="md"
              coffeeDelta={pilotSlot.value - pilotSlot.originalValue}
            />
          ) : (
            <div className="slot-socket" style={{ width: 46, height: 46, fontSize: 12 }}>
              ← 左
            </div>
          )}
          <span className="mono" style={{ fontSize: 10, color: 'var(--text-dim)' }}>
            {pilotSlot ? `点数 ${pilotSlot.value}` : '任意 1-6'}
          </span>
        </button>

        {/* Center SVG Artificial Horizon */}
        <div className="horizon-center">
          <svg
            width="164"
            height="128"
            viewBox="0 0 200 156"
            role="img"
            aria-label={`当前机身轴线 ${currentAxis}`}
          >
            <defs>
              <clipPath id="horizon-clip">
                <circle cx="100" cy="82" r="58" />
              </clipPath>
              <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0369a1" />
                <stop offset="100%" stopColor="#0ea5e9" />
              </linearGradient>
              <linearGradient id="ground-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7c2d12" />
                <stop offset="100%" stopColor="#27120a" />
              </linearGradient>
            </defs>

            {/* Outer bank tick arc (-3 .. +3) */}
            {[-3, -2, -1, 0, 1, 2, 3].map((mark) => {
              const rad = ((mark * 18 - 90) * Math.PI) / 180;
              const r1 = 62;
              const r2 = mark === 0 ? 71 : 68;
              const rx = 100 + Math.cos(rad) * 76;
              const ry = 82 + Math.sin(rad) * 76;
              const isDanger = Math.abs(mark) === 3;
              const isActive = mark === clampedAxis;
              return (
                <g key={mark}>
                  <line
                    x1={100 + Math.cos(rad) * r1}
                    y1={82 + Math.sin(rad) * r1}
                    x2={100 + Math.cos(rad) * r2}
                    y2={82 + Math.sin(rad) * r2}
                    stroke={
                      isActive
                        ? '#f8fafc'
                        : isDanger
                          ? '#ef4444'
                          : mark === 0
                            ? '#22c55e'
                            : '#64748b'
                    }
                    strokeWidth={isActive ? 3.5 : isDanger ? 2.5 : 1.8}
                  />
                  <text
                    x={rx}
                    y={ry + 3}
                    textAnchor="middle"
                    fontSize={isActive ? 11 : 9.5}
                    fontWeight={isActive || isDanger ? 800 : 600}
                    fontFamily="var(--font-mono)"
                    fill={
                      isDanger
                        ? '#f87171'
                        : isActive
                          ? '#ffffff'
                          : mark === 0
                            ? '#4ade80'
                            : '#94a3b8'
                    }
                  >
                    {mark > 0 ? `+${mark}` : mark}
                  </text>
                </g>
              );
            })}

            {/* Outer metallic bezel */}
            <circle
              cx="100"
              cy="82"
              r="60"
              fill="#0b111a"
              stroke={
                Math.abs(currentAxis) >= 2
                  ? '#ef4444'
                  : currentAxis === 0
                    ? '#22c55e'
                    : '#475569'
              }
              strokeWidth="2.5"
            />

            {/* Clipped rotating horizon + aircraft */}
            <g clipPath="url(#horizon-clip)">
              <g
                style={{
                  transform: `rotate(${angleDeg}deg)`,
                  transformOrigin: '100px 82px',
                  transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <rect x="0" y="-20" width="200" height="102" fill="url(#sky-grad)" />
                <rect x="0" y="82" width="200" height="110" fill="url(#ground-grad)" />
                <line x1="0" y1="82" x2="200" y2="82" stroke="#f8fafc" strokeWidth="2" />
                {/* Pitch reference bars */}
                <line x1="80" y1="64" x2="120" y2="64" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" />
                <line x1="88" y1="73" x2="112" y2="73" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
                <line x1="88" y1="91" x2="112" y2="91" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
                <line x1="80" y1="100" x2="120" y2="100" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" />

                {/* Top bank pointer triangle */}
                <polygon points="100,26 95,35 105,35" fill="#fbbf24" />
              </g>

              {/* Ghost preview tilt line on hover */}
              {projectedAngle !== undefined && (
                <g
                  style={{
                    transform: `rotate(${projectedAngle}deg)`,
                    transformOrigin: '100px 82px',
                  }}
                >
                  <line
                    x1="44"
                    y1="82"
                    x2="156"
                    y2="82"
                    stroke="#fde047"
                    strokeWidth="2.2"
                    strokeDasharray="5 4"
                  />
                </g>
              )}

              {/* Fixed center aircraft wings reticle */}
              <path
                d="M 62 82 H 88 L 93 88 M 138 82 H 112 L 107 88"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="100" cy="82" r="3.5" fill="#fbbf24" />
            </g>
          </svg>

          <div
            className="mono"
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              color: axisStatus.color,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>{axisStatus.label}</span>
            {projectedAxis !== undefined && (
              <span style={{ color: '#fde047' }}>
                → {projectedAxis > 0 ? `+${projectedAxis}` : projectedAxis}
              </span>
            )}
          </div>
        </div>

        {/* Co-Pilot Axis Slot (Orange) */}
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
          onClick={() => copilotLegal && onPlace('axis_copilot')}
          onMouseEnter={() => copilotLegal && onHoverSlot('axis_copilot')}
          onMouseLeave={() => onHoverSlot(null)}
          data-slot="axis_copilot"
        >
          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--copilot)' }}>
            副驾轴线 · 必放
          </span>
          {copilotSlot ? (
            <DiceIcon
              value={copilotSlot.value}
              role="copilot"
              size="md"
              coffeeDelta={copilotSlot.value - copilotSlot.originalValue}
            />
          ) : (
            <div className="slot-socket" style={{ width: 46, height: 46, fontSize: 12 }}>
              右 →
            </div>
          )}
          <span className="mono" style={{ fontSize: 10, color: 'var(--text-dim)' }}>
            {copilotSlot ? `点数 ${copilotSlot.value}` : '任意 1-6'}
          </span>
        </button>
      </div>
    </div>
  );
};
