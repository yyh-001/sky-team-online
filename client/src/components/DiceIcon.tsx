import React from 'react';
import type { Role } from '../../../shared/types';

interface DiceIconProps {
  value: number; // 1..6, or 0 for hidden '?'
  role: Role | 'neutral';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  hidden?: boolean;
  used?: boolean;
  selected?: boolean;
  coffeeDelta?: number;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

const SIZE_PX: Record<'xs' | 'sm' | 'md' | 'lg', number> = {
  xs: 28,
  sm: 36,
  md: 48,
  lg: 56,
};

export const DiceIcon: React.FC<DiceIconProps> = ({
  value,
  role,
  size = 'md',
  hidden = false,
  used = false,
  selected = false,
  coffeeDelta = 0,
  disabled = false,
  onClick,
  title,
}) => {
  const px = SIZE_PX[size];
  const clamped = Math.max(1, Math.min(6, Math.round(value)));
  const isMasked = hidden || value === 0;
  const pips = !isMasked ? PIP_LAYOUTS[clamped] ?? [] : [];

  const interactive = Boolean(onClick) && !disabled && !used;

  const palette =
    role === 'pilot'
      ? {
          bgStart: isMasked ? '#16283b' : '#0ea5e9',
          bgEnd: isMasked ? '#0d1a29' : '#0369a1',
          border: selected ? '#7dd3fc' : isMasked ? '#2a4a6b' : '#38bdf8',
          pip: '#f8fafc',
          text: '#7dd3fc',
          glow: 'rgba(56, 189, 248, 0.55)',
        }
      : role === 'copilot'
        ? {
            bgStart: isMasked ? '#332013' : '#f97316',
            bgEnd: isMasked ? '#1e120a' : '#c2410c',
            border: selected ? '#fdba74' : isMasked ? '#5e3920' : '#fb923c',
            pip: '#fff7ed',
            text: '#fdba74',
            glow: 'rgba(251, 146, 60, 0.55)',
          }
        : {
            bgStart: '#334155',
            bgEnd: '#1e293b',
            border: '#64748b',
            pip: '#f8fafc',
            text: '#cbd5e1',
            glow: 'rgba(148, 163, 184, 0.4)',
          };

  const gradId = `die-grad-${role}-${isMasked ? 'm' : 'v'}-${size}-${clamped}`;

  const classNames = [
    'die-wrap',
    `die-role-${role}`,
    interactive ? 'die-interactive' : '',
    selected ? 'die-selected' : '',
    used ? 'die-used' : '',
    isMasked ? 'die-masked' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <span
      className={classNames}
      style={{
        width: px,
        height: px,
        boxShadow: selected
          ? `0 0 0 2px ${palette.border}, 0 0 18px ${palette.glow}`
          : undefined,
      }}
      title={title}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 100 100"
        aria-label={isMasked ? '隐藏骰子' : `点数 ${clamped}`}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.bgStart} />
            <stop offset="100%" stopColor={palette.bgEnd} />
          </linearGradient>
        </defs>
        <rect
          x="4"
          y="4"
          width="92"
          height="92"
          rx="18"
          fill={`url(#${gradId})`}
          stroke={palette.border}
          strokeWidth={selected ? 5 : 3.5}
        />
        {/* Subtle top glass sheen */}
        <path
          d="M 16 10 H 84 Q 90 10 90 18 V 36 Q 50 48 10 36 V 18 Q 10 10 16 10 Z"
          fill="rgba(255,255,255,0.12)"
        />
        {isMasked ? (
          <>
            <rect
              x="14"
              y="14"
              width="72"
              height="72"
              rx="12"
              fill="none"
              stroke={palette.border}
              strokeDasharray="6 5"
              strokeWidth="2"
              opacity="0.55"
            />
            <text
              x="50"
              y="64"
              textAnchor="middle"
              fill={palette.text}
              fontSize="44"
              fontWeight="800"
              fontFamily="var(--font-mono)"
            >
              ?
            </text>
          </>
        ) : (
          pips.map(([cx, cy], idx) => (
            <g key={idx}>
              <circle cx={cx} cy={cy + 2} r="9.5" fill="rgba(0,0,0,0.28)" />
              <circle cx={cx} cy={cy} r="9.5" fill={palette.pip} />
            </g>
          ))
        )}
      </svg>
      {coffeeDelta !== 0 && !isMasked && (
        <span className="die-coffee-badge">
          {coffeeDelta > 0 ? `+${coffeeDelta}` : coffeeDelta}
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className="die-btn-reset"
        onClick={onClick}
        disabled={disabled || used}
        aria-pressed={selected}
      >
        {content}
      </button>
    );
  }

  return content;
};
