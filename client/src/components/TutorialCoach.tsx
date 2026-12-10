import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  GraduationCap,
  Sparkles,
  X,
} from 'lucide-react';
import { SLOT_DEFINITIONS } from '../../../shared/engine';
import type {
  ClientGameState,
  LandingChecklistItem,
  Role,
  TutorialRecommendation,
} from '../../../shared/types';

export type TutorialConceptId =
  | 'strategy_silence'
  | 'axis'
  | 'radio'
  | 'engine'
  | 'systems'
  | 'coffee_landing';

const CONCEPTS: Array<{ id: TutorialConceptId; label: string }> = [
  { id: 'strategy_silence', label: '战略与静默' },
  { id: 'axis', label: '机翼平衡' },
  { id: 'radio', label: '无线电清航道' },
  { id: 'engine', label: '引擎与进近' },
  { id: 'systems', label: '起落架与刹车' },
  { id: 'coffee_landing', label: '咖啡与落地' },
];

interface TutorialCoachProps {
  state: ClientGameState;
  yourRole: Role;
  recommendation: TutorialRecommendation | null;
  checklist: LandingChecklistItem[];
  partnerNarration: string | null;
  learnedConcepts: Set<TutorialConceptId>;
  selectedDieId: string | null;
  coffeeDelta: number;
  onApplyRecommendation: (dieId: string, coffeeDelta: number) => void;
  onDismissTutorial: () => void;
}

export const TutorialCoach: React.FC<TutorialCoachProps> = ({
  state,
  yourRole,
  recommendation,
  checklist,
  partnerNarration,
  learnedConcepts,
  selectedDieId,
  coffeeDelta,
  onApplyRecommendation,
  onDismissTutorial,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [showInlineChecklist, setShowInlineChecklist] = useState(state.round >= 6);

  // Auto-open checklist on final approach rounds (Round 6–7)
  useEffect(() => {
    if (state.round >= 6) {
      setShowInlineChecklist(true);
    }
  }, [state.round]);

  const isMyTurn = state.phase === 'placement' && state.currentTurn === yourRole;
  const doneCount = checklist.filter((c) => c.done).length;
  const learnedCount = learnedConcepts.size;

  const isRecSelected =
    Boolean(recommendation) &&
    selectedDieId === recommendation?.dieId &&
    coffeeDelta === recommendation?.coffeeDelta;

  if (minimized) {
    return (
      <div className="tutorial-coach-anchor" style={{ width: 'auto' }}>
        <div className="tutorial-coach-card" style={{ padding: '5px 9px', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <span className="coach-title-tag">
            <GraduationCap size={13} /> 教官带飞 ({learnedCount}/6)
          </span>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={() => setMinimized(false)}
          >
            <ChevronDown size={12} /> 展开
          </button>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={onDismissTutorial}
            title="关闭新手教学"
          >
            <X size={12} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <aside
      className="tutorial-coach-anchor"
      aria-label="新手带飞教官指引"
      data-testid="tutorial-coach"
    >
      <div className="tutorial-coach-card">
        {/* Header + 6 concept progress pips */}
        <div className="coach-head">
          <span className="coach-title-tag">
            <GraduationCap size={14} /> 机长带飞教官
            <span className="mono" style={{ color: 'var(--bone-muted)', fontWeight: 700 }}>
              {learnedCount}/6
            </span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              style={{ padding: '2px 5px' }}
              onClick={() => setMinimized(true)}
              title="折叠教学卡片"
            >
              <ChevronUp size={12} />
            </button>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              style={{ padding: '2px 6px' }}
              onClick={onDismissTutorial}
              data-testid="tutorial-dismiss-btn"
            >
              关闭教学
            </button>
          </div>
        </div>

        <div className="coach-progress-bar" title="已掌握的核心飞行概念">
          {CONCEPTS.map((c) => (
            <div
              key={c.id}
              className={`coach-pip ${learnedConcepts.has(c.id) ? 'learned' : ''}`}
              title={`${c.label}${learnedConcepts.has(c.id) ? '（已掌握）' : '（待学习）'}`}
            />
          ))}
        </div>

        {/* Live AI Partner Narration */}
        {partnerNarration && (
          <div className="coach-partner-narration" data-testid="tutorial-partner-narration">
            <Bot size={14} color="#ffb347" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong style={{ color: '#ffb347' }}>副驾刚刚操作：</strong>
              {partnerNarration}
            </div>
          </div>
        )}

        {/* Phase-Specific Instruction Body */}
        {state.phase === 'strategy' && (
          <>
            <div className="coach-step-title">
              <span>
                {state.altitude === 0
                  ? '最终接地回合 (0ft) · 核对刹停！'
                  : `第 ${state.round} 回合 (${state.altitude}ft) · 战略沟通`}
              </span>
            </div>
            <p className="coach-reason">
              {state.round === 1
                ? '掷骰前可以自由讨论分工；一旦掷骰就会进入【无线电静默】，禁止通话且看不到搭档的骰子！现在请点击右下角亮绿光的【准备掷骰】开始本轮。'
                : state.altitude === 0
                  ? '已进入 0ft 跑道着陆回合！本轮务必把机翼拉平至 0°、放完所有起落架/襟翼，并控制引擎总推力不超过刹车阈值。'
                  : `已下降至 ${state.altitude}ft（${state.startingRole === 'pilot' ? '机长' : '副机长'}先手）。准备好后点击右下角【准备掷骰】继续进近！`}
            </p>
            <div className="coach-rule-tip">
              规则要点：每回合双方共有 8 枚骰子，轮流放置；每轮必须在【轴线】与【引擎】各放 1 枚。
            </div>
          </>
        )}

        {state.phase === 'placement' && isMyTurn && recommendation && (
          <>
            <div className="coach-step-title">
              <span>{recommendation.titleZh}</span>
              <span
                className="mono"
                style={{
                  fontSize: 10.5,
                  padding: '1px 6px',
                  borderRadius: 2,
                  background: 'rgba(52, 211, 153, 0.2)',
                  border: '1px solid rgba(52, 211, 153, 0.5)',
                  color: '#a7f3d0',
                  flexShrink: 0,
                }}
              >
                骰子 {recommendation.originalValue}
                {recommendation.coffeeDelta !== 0
                  ? `→${recommendation.adjustedValue} ☕`
                  : ''}
              </span>
            </div>

            <p className="coach-reason" data-testid="tutorial-reason">
              {recommendation.reasonZh}
            </p>

            <div className="coach-rule-tip">{recommendation.ruleTipZh}</div>

            <div className="coach-action-row">
              {isRecSelected ? (
                <div className="coach-selected-cue" data-testid="tutorial-selected-cue">
                  <Sparkles size={13} />
                  <span>
                    已选中！请点击 3D 驾驶舱亮绿圈【
                    {SLOT_DEFINITIONS[recommendation.slotId].labelZh}】
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-xs btn-emerald"
                  style={{ width: '100%', padding: '6px 10px' }}
                  onClick={() =>
                    onApplyRecommendation(
                      recommendation.dieId,
                      recommendation.coffeeDelta
                    )
                  }
                  data-testid="tutorial-select-rec-btn"
                >
                  <Sparkles size={12} />
                  高亮选中推荐骰子 (点数 {recommendation.originalValue}
                  {recommendation.coffeeDelta !== 0
                    ? ` · 咖啡${recommendation.coffeeDelta > 0 ? '+' : ''}${recommendation.coffeeDelta}`
                    : ''}
                  ) → {SLOT_DEFINITIONS[recommendation.slotId].labelZh}
                </button>
              )}
            </div>
          </>
        )}

        {state.phase === 'placement' && !isMyTurn && (
          <>
            <div className="coach-step-title">
              <span>AI 副驾驶决策中...</span>
            </div>
            <p className="coach-reason">
              静默进近中，正在轮到副驾驶放置橙色骰子。留意她放出的点数，她会配合你平衡机翼或控制速度！
            </p>
          </>
        )}

        {state.phase === 'rerolling' && (
          <>
            <div className="coach-step-title">
              <span>重掷标记已激活</span>
            </div>
            <p className="coach-reason">
              在弹窗中勾选你不想要的未放置骰子（也可不选），点击确认后双方会同步重新掷骰。
            </p>
          </>
        )}

        {(state.phase === 'won' || state.phase === 'lost') && (
          <>
            <div className="coach-step-title">
              <span>{state.phase === 'won' ? '首飞着陆成功！' : '教官事故复盘'}</span>
            </div>
            <p className="coach-reason">
              {state.phase === 'won'
                ? '你已掌握空中拍档的全部核心配合技巧！现在可以挑战伦敦希思罗、东京羽田横风或双人联机啦。'
                : '查看黑匣子报告中的具体失误原因，点击「重飞本航线」即可立刻再来一局！'}
            </p>
          </>
        )}

        {/* Collapsible Inline Safe Landing Checklist */}
        <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 6 }}>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            style={{ width: '100%', justifyContent: 'space-between', padding: '3px 7px' }}
            onClick={() => setShowInlineChecklist((v) => !v)}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <ClipboardCheck size={12} color="#34d399" />
              安全降落清单 ({doneCount}/{checklist.length})
            </span>
            {showInlineChecklist ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>

          {showInlineChecklist && (
            <div className="checklist-grid" style={{ marginTop: 6 }}>
              {checklist.map((item) => (
                <div
                  key={item.id}
                  className={`checklist-item ${
                    item.done ? 'done' : item.urgent ? 'urgent' : ''
                  }`}
                >
                  {item.done ? (
                    <CheckCircle2 size={13} color="#2dd473" style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : item.urgent ? (
                    <AlertTriangle size={13} color="#ff5a40" style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : (
                    <Circle size={12} color="var(--bone-dim)" style={{ flexShrink: 0, marginTop: 2 }} />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div className="checklist-item-title">{item.labelZh}</div>
                    <div className="checklist-item-detail">{item.detailZh}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
