import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  ClipboardCheck,
  Compass,
  GraduationCap,
  Plane,
  RotateCcw,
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
import type { CameraPreset } from '../three/CockpitScene';

export type TutorialHighlightArea =
  | 'flight_strip'
  | 'axis'
  | 'engines'
  | 'radio'
  | 'gear_flaps_brakes'
  | 'coffee_reroll';

export interface TourStation {
  area: TutorialHighlightArea;
  shortLabel: string;
  titleZh: string;
  bodyZh: string;
  tipZh: string;
  showExternalCta?: boolean;
}

export const TOUR_STATIONS: readonly TourStation[] = [
  {
    area: 'flight_strip',
    shortLabel: '高度进近',
    titleZh: '顶部航电屏 & 窗外跑道（高度与进近）',
    bodyZh:
      '整局一共 7 个回合，客机从 6000ft 逐回合下降到 0ft。上方雷达和窗外跑道实时显示离机场的距离，必须在第 6 回合结束前刚好飞到跑道格——既不能提前飞过头，也不能高度归零还没到！',
    tipZh: '观察顶部中央航电条，可随时点击展开完整航道格子雷达。',
  },
  {
    area: 'axis',
    shortLabel: '机翼轴线',
    titleZh: '中间姿态球 & 机翼轴线（每回合必放！）',
    bodyZh:
      '每回合机长（蓝）和副驾（橙）必须各放 1 颗骰子到轴线槽。倾斜公式 = 副驾点数 − 机长点数；只要机身倾斜达到 ±3 就会立刻失速侧翻坠毁！最后一回合落地时必须拉平回 0°。',
    tipZh: '尽量放居中或配合对方点数，留好倾斜余量应对突发状况。',
  },
  {
    area: 'engines',
    shortLabel: '双发推力',
    titleZh: '双发油门推杆 & 气动刻度（每回合必放！）',
    bodyZh:
      '双方每回合还必须各放 1 颗到引擎槽，两点数相加对照 2~12 刻度决定前进格数：≤ 蓝标进 0 格、蓝橙之间进 1 格、> 橙标进 2 格。最后一回合 0ft 接地时，总推力必须 ≤ 红色刹车线才刹得住！',
    tipZh: '中前期放起落架与襟翼能持续右推减速线，让控速越来越轻松。',
  },
  {
    area: 'radio',
    shortLabel: '无线电',
    titleZh: '左上/右上无线电（清空航道防撞机）',
    bodyZh:
      '把点数 N 放入无线电槽，即可通知塔台清掉从当前位置往后数第 N 格（当前格 = 1、前方第 1 格 = 2…）里的 1 架客机。只要前进撞进有飞机的格子就会发生空中相撞！',
    tipZh: '机长有 1 个蓝无线电槽，副机长有 2 个橙无线电槽。',
  },
  {
    area: 'gear_flaps_brakes',
    shortLabel: '起落襟翼',
    titleZh: '起落架（左蓝）· 襟翼（右橙）· 刹车（左下红）',
    bodyZh:
      '落地前 3 个起落架和 4 个襟翼必须全部展开——每打开一个，就会把蓝/橙速度线往右推 1 格帮飞机减速！刹车需按 2 → 4 → 6 严格顺序预热，决定终局最大允许接地速度。',
    tipZh: '想看真机机翼襟翼与起落架实时收放？试试下方切到机外第三人称视角！',
    showExternalCta: true,
  },
  {
    area: 'coffee_reroll',
    shortLabel: '咖啡重掷',
    titleZh: '咖啡槽 & 重掷按钮（逆天改命工具）',
    bodyZh:
      '多余的烂点数可放进咖啡槽攒杯（最多 3 杯），随时消耗 1 杯让任意骰子 +1 或 -1；点黄色重掷按钮可让双方重摇未放置的骰子。记住核心铁律：每回合掷骰前可聊天商量，掷骰后立即进入无线电静默！',
    tipZh: '全部 6 个核心仪表已熟悉完毕，点击下方按钮立即开启实战带飞！',
  },
] as const;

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
  tourActive: boolean;
  tourStep: number;
  cameraPreset: CameraPreset;
  recommendation: TutorialRecommendation | null;
  checklist: LandingChecklistItem[];
  partnerNarration: string | null;
  learnedConcepts: Set<TutorialConceptId>;
  selectedDieId: string | null;
  coffeeDelta: number;
  onTourStepChange: (step: number) => void;
  onCompleteTour: () => void;
  onReopenTour: () => void;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  onApplyRecommendation: (dieId: string, coffeeDelta: number) => void;
  onDismissTutorial: () => void;
}

export const TutorialCoach: React.FC<TutorialCoachProps> = ({
  state,
  yourRole,
  tourActive,
  tourStep,
  cameraPreset,
  recommendation,
  checklist,
  partnerNarration,
  learnedConcepts,
  selectedDieId,
  coffeeDelta,
  onTourStepChange,
  onCompleteTour,
  onReopenTour,
  onChangeCameraPreset,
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

  // Expand card automatically whenever the 6-station tour is opened
  useEffect(() => {
    if (tourActive) {
      setMinimized(false);
    }
  }, [tourActive]);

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
        <div
          className="tutorial-coach-card"
          style={{ padding: '5px 9px', flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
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

  // ==================== MODE 1: 6-STATION COCKPIT INSTRUMENT WALKTHROUGH ====================
  if (tourActive) {
    const safeStep = Math.max(0, Math.min(TOUR_STATIONS.length - 1, tourStep));
    const station = TOUR_STATIONS[safeStep];
    const isLast = safeStep === TOUR_STATIONS.length - 1;
    const isExternal = cameraPreset === 'external';

    const handleAdvanceStep = (nextStep: number) => {
      if (cameraPreset === 'external') {
        onChangeCameraPreset('cockpit');
      }
      onTourStepChange(nextStep);
    };

    const handleFinishTour = () => {
      if (cameraPreset === 'external') {
        onChangeCameraPreset('cockpit');
      }
      onCompleteTour();
    };

    return (
      <aside
        className="tutorial-coach-anchor tour-coach-anchor"
        aria-label="驾驶舱仪表导览"
        data-testid="tutorial-tour"
      >
        <div className="tutorial-coach-card">
          <div className="coach-head">
            <span className="coach-title-tag">
              <Compass size={14} /> 驾驶舱仪表导览
              <span className="mono" style={{ color: '#fef08a', fontWeight: 800 }}>
                {safeStep + 1}/{TOUR_STATIONS.length}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              style={{ padding: '2px 6px' }}
              onClick={handleFinishTour}
              data-testid="tour-skip-btn"
            >
              跳过导览直接开飞
            </button>
          </div>

          {/* 6 clickable station tabs */}
          <div className="tour-step-pills" role="tablist" aria-label="导览步骤">
            {TOUR_STATIONS.map((st, idx) => (
              <button
                key={st.area}
                type="button"
                className={`tour-step-pill ${
                  idx === safeStep ? 'active' : idx < safeStep ? 'visited' : ''
                }`}
                onClick={() => handleAdvanceStep(idx)}
                title={`${idx + 1}. ${st.titleZh}`}
              >
                {idx + 1}.{st.shortLabel}
              </button>
            ))}
          </div>

          <div className="coach-step-title" data-testid="tour-station-title">
            <span>{station.titleZh}</span>
          </div>

          <p className="coach-reason" data-testid="tour-station-body">
            {station.bodyZh}
          </p>

          <div className="coach-rule-tip">{station.tipZh}</div>

          {station.showExternalCta && (
            <button
              type="button"
              className={`btn btn-xs ${isExternal ? 'btn-pilot' : 'btn-copilot'} tour-external-cta`}
              onClick={() => onChangeCameraPreset(isExternal ? 'cockpit' : 'external')}
              data-testid="tour-external-btn"
            >
              <Plane size={13} />
              {isExternal ? '返回驾驶舱继续导览' : '✈️ 切到机外看真机（观察起落架与襟翼）'}
            </button>
          )}

          <div className="tour-nav-row">
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              disabled={safeStep === 0}
              onClick={() => handleAdvanceStep(safeStep - 1)}
              data-testid="tour-prev-btn"
            >
              <ChevronLeft size={13} /> 上一步
            </button>

            {isLast ? (
              <button
                type="button"
                className="btn btn-xs btn-emerald ready-highlight-pulse"
                style={{ padding: '5px 11px' }}
                onClick={handleFinishTour}
                data-testid="tour-complete-btn"
              >
                <Sparkles size={12} /> 完成导览 · 开始实战带飞！
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-xs btn-emerald"
                style={{ padding: '5px 12px' }}
                onClick={() => handleAdvanceStep(safeStep + 1)}
                data-testid="tour-next-btn"
              >
                下一步 ({safeStep + 2}/6) <ChevronRight size={13} />
              </button>
            )}
          </div>
        </div>
      </aside>
    );
  }

  // ==================== MODE 2: LIVE STEP-BY-STEP FLIGHT INSTRUCTOR ====================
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
              style={{ padding: '2px 6px' }}
              onClick={onReopenTour}
              title="重新查看 6 站驾驶舱仪表导览"
              data-testid="reopen-tour-btn"
            >
              <RotateCcw size={11} /> 仪表导览
            </button>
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
              关闭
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
