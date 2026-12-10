import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  RotateCw,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react';
import { AIRPORT_SCENARIOS, getScenarioById } from '../../../shared/airports';
import type { ClientGameState, Role } from '../../../shared/types';
import { DiceIcon } from './DiceIcon';

interface RerollModalProps {
  state: ClientGameState;
  yourRole: Role;
  onConfirmReroll: (dieIds: string[]) => void;
}

export const RerollModal: React.FC<RerollModalProps> = ({
  state,
  yourRole,
  onConfirmReroll,
}) => {
  const myDice = state.dice[yourRole];
  const unplacedDice = myDice.filter((d) => !d.used);
  const mySubmitted = state.rerollSelection[yourRole] !== null;
  const partnerRole: Role = yourRole === 'pilot' ? 'copilot' : 'pilot';
  const partnerSubmitted = state.rerollSelection[partnerRole] !== null;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    setSelectedIds([]);
  }, [state.round, state.rerollTokens]);

  const toggleDie = (id: string) => {
    if (mySubmitted) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="重掷骰子">
      <div className="bezel-card modal-card modal-reroll">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <RotateCw size={18} color="#fbbf24" />
            <h3 style={{ margin: 0, fontSize: 16 }}>重掷标记激活 · REROLL OVERRIDE</h3>
          </div>
          <span className="mono" style={{ fontSize: 12, color: '#fbbf24' }}>
            剩余重掷标记：{state.rerollTokens}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          选择你希望重新掷出的未放置骰子（可选择 0 枚保持不变）。待两位机组人员确认后，系统将同步执行重掷。
        </p>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            padding: '14px 10px',
            borderRadius: 10,
            background: '#0a1018',
            border: '1px solid var(--border-dim)',
          }}
        >
          {unplacedDice.length === 0 ? (
            <span style={{ color: 'var(--text-dim)', fontSize: 13 }}>你本回合已无未放置骰子</span>
          ) : (
            unplacedDice.map((die) => {
              const picked = selectedIds.includes(die.id);
              return (
                <div
                  key={die.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <DiceIcon
                    value={die.value}
                    role={yourRole}
                    size="lg"
                    selected={picked}
                    disabled={mySubmitted}
                    onClick={() => toggleDie(die.id)}
                  />
                  <span
                    className="mono"
                    style={{
                      fontSize: 10.5,
                      color: picked ? '#fbbf24' : 'var(--text-dim)',
                      fontWeight: picked ? 800 : 500,
                    }}
                  >
                    {picked ? '将重掷' : '保留'}
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
            color: 'var(--text-muted)',
          }}
        >
          <span>
            你的状态：
            <strong style={{ color: mySubmitted ? '#4ade80' : '#fbbf24' }}>
              {mySubmitted ? '已确认' : `已选 ${selectedIds.length} 枚`}
            </strong>
          </span>
          <span>
            搭档状态：
            <strong style={{ color: partnerSubmitted ? '#4ade80' : 'var(--text-muted)' }}>
              {partnerSubmitted ? '已确认' : '选择中...'}
            </strong>
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            type="button"
            className="btn btn-emerald"
            disabled={mySubmitted}
            onClick={() => onConfirmReroll(selectedIds)}
          >
            <CheckCircle2 size={15} />
            {mySubmitted ? '等待搭档确认...' : `确认重掷 (${selectedIds.length} 枚)`}
          </button>
        </div>
      </div>
    </div>
  );
};

interface DebriefModalProps {
  state: ClientGameState;
  onRematch: (scenarioId?: string) => void;
  onLeaveRoom: () => void;
}

export const DebriefModal: React.FC<DebriefModalProps> = ({
  state,
  onRematch,
  onLeaveRoom,
}) => {
  const isWon = state.phase === 'won';
  const scenario = getScenarioById(state.scenarioId);
  const currentIdx = AIRPORT_SCENARIOS.findIndex((s) => s.id === state.scenarioId);
  const nextScenario =
    currentIdx >= 0 && currentIdx < AIRPORT_SCENARIOS.length - 1
      ? AIRPORT_SCENARIOS[currentIdx + 1]
      : AIRPORT_SCENARIOS[0];

  const gearsDone = state.gears.filter(Boolean).length;
  const flapsDone = state.flaps.filter(Boolean).length;
  const brakesDone = state.brakes.filter(Boolean).length;

  const landingGrade = isWon
    ? state.coffeeTokens >= 2 || state.rerollTokens >= 1
      ? { code: 'S+', label: '传奇王牌机组', color: '#2dd473' }
      : { code: 'A', label: '教科书级着陆', color: '#38bdf8' }
    : { code: 'FAIL', label: '黑匣子记录', color: '#ff5a40' };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="飞行任务总结">
      <div className={`bezel-card modal-card modal-card-wide ${isWon ? 'modal-won' : 'modal-lost'}`}>
        <div className={`debrief-hero ${isWon ? 'debrief-won' : 'debrief-lost'}`}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            {isWon ? (
              <Trophy size={34} color="#2dd473" style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <ShieldAlert size={34} color="#ff5a40" style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div>
              <div
                className="mono"
                style={{
                  fontSize: 10.5,
                  letterSpacing: '0.14em',
                  color: isWon ? '#86efac' : '#ffc8bf',
                }}
              >
                {isWon
                  ? 'SAFE TOUCHDOWN · MISSION ACCOMPLISHED'
                  : 'BLACK BOX REPORT · APPROACH FAILED'}
              </div>
              <h2 style={{ margin: '3px 0 6px', fontSize: 20 }}>
                {isWon
                  ? `安全接地 · ${scenario.cityZh} (${scenario.code})`
                  : '进近失败 · 客机事故简报'}
              </h2>
              <p
                style={{
                  margin: 0,
                  fontSize: 12.5,
                  color: isWon ? '#dcfce7' : '#ffe3de',
                  lineHeight: 1.5,
                }}
              >
                {state.endReasonZh ||
                  (isWon
                    ? '所有系统就位，机翼完全水平，客机平稳刹停在跑道上！'
                    : '进近过程中触发安全阈值，未能完成安全降落。')}
              </p>
            </div>
          </div>

          <div className="grade-stamp">
            <span className="mono" style={{ fontSize: 9.5, color: 'var(--bone-dim)' }}>
              GRADE
            </span>
            <span className="mono" style={{ fontSize: 22, fontWeight: 900, color: landingGrade.color }}>
              {landingGrade.code}
            </span>
            <span style={{ fontSize: 10, color: 'var(--bone-muted)', whiteSpace: 'nowrap' }}>
              {landingGrade.label}
            </span>
          </div>
        </div>

        <div className="stats-grid">
          <div className="stat-box">
            <span className="stat-label">最终高度 / 回合</span>
            <span className="stat-val" style={{ color: 'var(--pilot)' }}>
              {state.altitude}ft · R{state.round}
            </span>
          </div>
          <div className="stat-box">
            <span className="stat-label">最终机身轴线</span>
            <span
              className="stat-val"
              style={{
                color:
                  state.axis === 0
                    ? '#4ade80'
                    : Math.abs(state.axis) >= 3
                      ? '#f87171'
                      : '#fbbf24',
              }}
            >
              {state.axis > 0 ? `+${state.axis}` : state.axis}
            </span>
          </div>
          <div className="stat-box">
            <span className="stat-label">起落架 / 襟翼</span>
            <span className="stat-val">
              {gearsDone}/3 · {flapsDone}/4
            </span>
          </div>
          <div className="stat-box">
            <span className="stat-label">刹车档位 / 末速</span>
            <span className="stat-val">
              {brakesDone}/3 · {state.lastSpeed ?? '-'}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost" onClick={onLeaveRoom}>
            返回大厅
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-pilot"
              onClick={() => onRematch(state.scenarioId)}
            >
              <RotateCw size={15} /> 重飞本航线 ({scenario.code})
            </button>
            <button
              type="button"
              className="btn btn-emerald"
              onClick={() => onRematch(nextScenario.id)}
            >
              挑战下一机场：{nextScenario.code} {nextScenario.cityZh}
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface RulesModalProps {
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="飞行手册">
      <div className="bezel-card modal-card modal-card-wide">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={18} color="#38bdf8" />
            <h3 style={{ margin: 0, fontSize: 16 }}>空中拍档 SKY TEAM · 简明飞行手册</h3>
          </div>
          <button type="button" className="btn btn-xs btn-ghost" onClick={onClose}>
            <X size={15} /> 关闭
          </button>
        </div>

        <div className="rules-grid">
          <div className="rule-block">
            <h4>1. 双阶段静默协作</h4>
            每回合（6000ft → 0ft，共 7 轮）先进入 <strong>战略沟通</strong> 阶段，双方自由聊天并点击
            「准备掷骰」。掷骰后立即进入 <strong style={{ color: '#fca5a5' }}>静默进近</strong>
            ，聊天锁定且看不到搭档未放置的骰子，轮流放置全部 8 枚骰子！
          </div>

          <div className="rule-block">
            <h4>2. 轴线与引擎（每轮必放）</h4>
            每轮双方各必须放 1 枚骰子到<strong>轴线</strong>与<strong>引擎</strong>。
            轴线按 <code>副机长 − 机长</code> 偏移，达到 <strong>±3 立即失速坠毁</strong>！
            引擎之和决定进近速度：≤蓝标 0 格，≤橙标 1 格，&gt;橙标 2 格。撞击前方航机或冲过跑道会坠毁！
          </div>

          <div className="rule-block">
            <h4>3. 系统配置与无线电</h4>
            <strong>无线电</strong>：按骰子点数清除前方第 N 格的 1 架航机（1=当前格）。
            <strong>起落架（机长）</strong>：任意顺序解锁，蓝标 +1。
            <strong>襟翼（副机长）</strong>：必须按 1→2→3→4 顺序解锁，橙标 +1。
            <strong>刹车（机长）</strong>：必须按 2→4→6 顺序解锁，提升终局刹停线。
          </div>

          <div className="rule-block">
            <h4>4. 咖啡、重掷与安全着陆条件</h4>
            <strong>咖啡槽</strong>：任意点数 +1 咖啡（最多 3 杯），放置骰子前可消耗咖啡 ±1 点数。
            <strong>重掷标记</strong>：6000ft 与 2000ft 获得，可同步重掷任意未放骰子。
            <br />
            <strong style={{ color: '#86efac' }}>0ft 终局胜利条件</strong>：位于机场跑道格、无滞留航机、
            <strong>轴线 = 0</strong>、全部起落架(3) &amp; 襟翼(4) 就位、引擎之和 ≤ 有效刹停阈值！
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            fontSize: 12,
            color: '#fde68a',
          }}
        >
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>
            操作提示：直接点击 3D 托盘或左下角操作坞中的骰子，驾驶舱 3D 槽位将自动高亮发光，悬停可实时预览轴线偏移、进近格数与无线电目标！右上角（或按键 1/2/3）可随时切换全景 / 仪表 / 舷窗视角。
          </span>
        </div>
      </div>
    </div>
  );
};
