import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardCheck,
  Coffee,
  Copy,
  Dices,
  Flame,
  Gauge,
  GraduationCap,
  Lock,
  LogOut,
  MessageSquare,
  Minus,
  Plane,
  Plus,
  Radar,
  Radio,
  RotateCw,
  ScrollText,
  Send,
  Snowflake,
  User,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { getScenarioById } from '../../../shared/airports';
import {
  getEffectiveBrakeThreshold,
  getMandatorySlotsForRole,
  SLOT_DEFINITIONS,
} from '../../../shared/engine';
import type {
  ClientGameState,
  LandingChecklistItem,
  LegalPlacement,
  Role,
  SlotId,
  TutorialRecommendation,
  WeatherType,
} from '../../../shared/types';
import { buildInviteUrl, type TransportMode } from '../net/p2pTransport';
import type { CameraPreset, HoverSlotInfo, QualityPreset } from '../three/CockpitScene';
import type { PerfInfo } from './CockpitViewport';
import { DiceIcon } from './DiceIcon';
import { FlightStrip } from './FlightStrip';
import { DebriefModal, RerollModal } from './Modals';
import { TutorialCoach, type TutorialConceptId } from './TutorialCoach';

interface CockpitScreenProps {
  state: ClientGameState;
  transportMode: TransportMode;
  selectedDieId: string | null;
  coffeeDelta: number;
  legalPlacements: LegalPlacement[];
  hoverSlotInfo: HoverSlotInfo | null;
  cameraPreset: CameraPreset;
  qualityPreset: QualityPreset;
  perfInfo: PerfInfo | null;
  tutorialActive: boolean;
  tourActive: boolean;
  tourStep: number;
  tutorialRecommendation: TutorialRecommendation | null;
  landingChecklist: LandingChecklistItem[];
  partnerNarration: string | null;
  learnedConcepts: Set<TutorialConceptId>;
  muted: boolean;
  onSelectDie: (dieId: string) => void;
  onApplyRecommendation: (dieId: string, coffeeDelta: number) => void;
  onAdjustCoffee: (step: -1 | 1) => void;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  onChangeQualityPreset: (preset: QualityPreset) => void;
  onTourStepChange: (step: number) => void;
  onCompleteTour: () => void;
  onReopenTour: () => void;
  onToggleTutorial: () => void;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onSendChat: (text: string) => void;
  onReadyRoll: () => void;
  onInitiateReroll: () => void;
  onConfirmReroll: (dieIds: string[]) => void;
  onRematch: (scenarioId?: string) => void;
  onLeaveRoom: () => void;
}

const WEATHER_BADGE_META: Record<WeatherType, { label: string; color: string }> = {
  clear: { label: '☀️ 晴夜', color: '#fde68a' },
  rain: { label: '🌧 细雨', color: '#7dd3fc' },
  storm: { label: '⛈ 雷暴', color: '#c4b5fd' },
  snow: { label: '❄️ 飞雪', color: '#e0f2fe' },
  fog: { label: '🌫 浓雾', color: '#cbd5e1' },
};

const QUICK_MACROS = [
  '这轮我清航道',
  '优先拉平机翼',
  '慢飞攒起落架',
  '准备落地刹停',
];

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string; title: string }> = [
  { id: 'cockpit', label: '全景', title: '驾驶舱全景视角 (快捷键 1)' },
  { id: 'console', label: '仪表', title: '特写中控仪表与开关视角 (快捷键 2)' },
  { id: 'windshield', label: '舷窗', title: '前向舷窗进近视角 (快捷键 3)' },
  { id: 'external', label: '机外', title: '机外第三人称视角，拖动鼠标环绕观察 (快捷键 4)' },
];

const QUALITY_PRESETS: Array<{ id: QualityPreset; label: string; title: string }> = [
  { id: 'fast', label: '流畅', title: '流畅模式：高帧率、关闭后处理与阴影' },
  { id: 'balanced', label: '标准', title: '标准模式：画质与帧率均衡' },
  { id: 'high', label: '极致', title: '极致模式：高分辨率与电影级后处理' },
];

function isSlotDeployed(state: ClientGameState, slotId: SlotId): boolean {
  switch (slotId) {
    case 'gear_1':
      return state.gears[0];
    case 'gear_2':
      return state.gears[1];
    case 'gear_3':
      return state.gears[2];
    case 'flap_1':
      return state.flaps[0];
    case 'flap_2':
      return state.flaps[1];
    case 'flap_3':
      return state.flaps[2];
    case 'flap_4':
      return state.flaps[3];
    case 'brake_1':
      return state.brakes[0];
    case 'brake_2':
      return state.brakes[1];
    case 'brake_3':
      return state.brakes[2];
    default:
      return false;
  }
}

function getSlotStatusHint(
  state: ClientGameState,
  yourRole: Role,
  slotId: SlotId,
  selectedDieValue: number | null,
  isMyTurn: boolean,
  mandatoryOnly: boolean
): { text: string; tone: 'neutral' | 'warn' | 'deployed' } {
  const placed = state.slots[slotId];
  if (placed) {
    const ownerZh = placed.role === 'pilot' ? '机长' : '副机长';
    return {
      text: `本回合已由${ownerZh}放置点数 ${placed.value}`,
      tone: 'deployed',
    };
  }
  if (isSlotDeployed(state, slotId)) {
    return { text: '该系统已永久部署就位 (LOCKED)', tone: 'deployed' };
  }
  const def = SLOT_DEFINITIONS[slotId];
  if (def.owner !== 'any' && def.owner !== yourRole) {
    return {
      text: `仅限${def.owner === 'pilot' ? '机长 (蓝骰)' : '副机长 (橙骰)'}操作`,
      tone: 'neutral',
    };
  }
  if (state.phase === 'strategy') {
    return { text: '当前为战略沟通阶段，双方准备掷骰后可放置', tone: 'neutral' };
  }
  if (!isMyTurn) {
    return { text: '当前为搭档回合，请等待对方放置骰子', tone: 'neutral' };
  }
  if (selectedDieValue === null) {
    return { text: '请先点击 3D 托盘或左下角选中一枚骰子', tone: 'neutral' };
  }
  if (mandatoryOnly && !def.mandatory) {
    return { text: '剩余骰子必须优先用于必选的轴线与引擎槽位', tone: 'warn' };
  }
  if (
    (slotId === 'flap_2' && !state.flaps[0]) ||
    (slotId === 'flap_3' && !state.flaps[1]) ||
    (slotId === 'flap_4' && !state.flaps[2]) ||
    (slotId === 'brake_2' && !state.brakes[0]) ||
    (slotId === 'brake_3' && !state.brakes[1])
  ) {
    return { text: '须按顺序先解锁前一档位', tone: 'warn' };
  }
  if (!def.allowedValues.includes(selectedDieValue)) {
    return {
      text: `当前选中点数 ${selectedDieValue} 不符（需 ${def.allowedValues.join('/')}，可用咖啡调整）`,
      tone: 'warn',
    };
  }
  return { text: '当前不可放置', tone: 'neutral' };
}

export const CockpitScreen: React.FC<CockpitScreenProps> = ({
  state,
  transportMode,
  selectedDieId,
  coffeeDelta,
  legalPlacements,
  hoverSlotInfo,
  cameraPreset,
  qualityPreset,
  perfInfo,
  tutorialActive,
  tourActive,
  tourStep,
  tutorialRecommendation,
  landingChecklist,
  partnerNarration,
  learnedConcepts,
  muted,
  onSelectDie,
  onApplyRecommendation,
  onAdjustCoffee,
  onChangeCameraPreset,
  onChangeQualityPreset,
  onTourStepChange,
  onCompleteTour,
  onReopenTour,
  onToggleTutorial,
  onToggleMute,
  onOpenRules,
  onSendChat,
  onReadyRoll,
  onInitiateReroll,
  onConfirmReroll,
  onRematch,
  onLeaveRoom,
}) => {
  const yourRole: Role = state.yourRole ?? 'pilot';
  const partnerRole: Role = yourRole === 'pilot' ? 'copilot' : 'pilot';
  const scenario = useMemo(() => getScenarioById(state.scenarioId), [state.scenarioId]);

  const [chatText, setChatText] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(state.phase === 'strategy');
  const [drawerTab, setDrawerTab] = useState<'comms' | 'logs'>('comms');
  const [showRadarPopover, setShowRadarPopover] = useState(false);
  const [showChecklistPopover, setShowChecklistPopover] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const myDice = state.dice[yourRole];
  const partnerDice = state.dice[partnerRole];
  const meInfo = state.players[yourRole];
  const partnerInfo = state.players[partnerRole];
  const isMyTurn = state.phase === 'placement' && state.currentTurn === yourRole;
  const isChatLocked = state.phase === 'placement' || state.phase === 'rerolling';

  const selectedDie = useMemo(
    () => myDice.find((d) => d.id === selectedDieId && !d.used) ?? null,
    [myDice, selectedDieId]
  );

  // Auto-expand comms in strategy phase, auto-collapse into sleek Radio Silence pill during placement
  useEffect(() => {
    if (state.phase === 'strategy') {
      setDrawerOpen(true);
      setDrawerTab('comms');
    } else if (state.phase === 'placement' || state.phase === 'rerolling') {
      setDrawerOpen(false);
    }
  }, [state.phase, state.round]);

  useEffect(() => {
    if (drawerOpen && drawerTab === 'comms') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [state.chat.length, drawerOpen, drawerTab]);

  useEffect(() => {
    if (drawerOpen && drawerTab === 'logs') {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [state.logs.length, drawerOpen, drawerTab]);

  const legalBySlot = useMemo<Partial<Record<SlotId, LegalPlacement>>>(() => {
    const map: Partial<Record<SlotId, LegalPlacement>> = {};
    for (const lp of legalPlacements) {
      map[lp.slotId] = lp;
    }
    return map;
  }, [legalPlacements]);

  const mandatoryReminder = useMemo(() => {
    if (state.phase !== 'placement') return false;
    const unplaced = myDice.filter((d) => !d.used).length;
    const unfilledMandatory = getMandatorySlotsForRole(yourRole).filter((s) => !state.slots[s]);
    return unplaced > 0 && unplaced <= unfilledMandatory.length;
  }, [myDice, state.phase, state.slots, yourRole]);

  const airportIndex = state.approachTraffic.length - 1;
  const remainingTiles = Math.max(0, airportIndex - state.approachPos);
  const aheadTraffic = state.approachTraffic
    .slice(state.approachPos)
    .reduce((acc, n) => acc + n, 0);
  const effectiveBrake = getEffectiveBrakeThreshold(state);

  const hoveredLegal = hoverSlotInfo ? legalBySlot[hoverSlotInfo.slotId] : undefined;

  const canTriggerReroll =
    state.phase === 'placement' &&
    state.rerollTokens > 0 &&
    (state.dice.pilot.some((d) => !d.used) || state.dice.copilot.some((d) => !d.used));

  const myReady = state.readyForRoll[yourRole];
  const partnerRemainingCount = partnerDice.filter((d) => !d.used).length;
  const latestLog = state.logs[state.logs.length - 1];
  const checklistDoneCount = landingChecklist.filter((item) => item.done).length;
  const hasUrgentChecklist = landingChecklist.some((item) => item.urgent && !item.done);

  const handleCopyInvite = async () => {
    const url = buildInviteUrl(state.roomCode);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      window.prompt('复制联机邀请链接：', url);
    }
  };

  const phaseMeta = useMemo(() => {
    switch (state.phase) {
      case 'strategy':
        return { label: '战略沟通', cls: 'phase-strategy' };
      case 'placement':
        return { label: 'RADIO SILENCE', cls: 'phase-placement' };
      case 'rerolling':
        return { label: '重掷确认', cls: 'phase-rerolling' };
      case 'won':
        return { label: '安全着陆', cls: 'phase-won' };
      case 'lost':
        return { label: '进近失败', cls: 'phase-lost' };
      default:
        return { label: state.phase, cls: 'phase-strategy' };
    }
  }, [state.phase]);

  // Compute clamped floating tooltip coordinates for 3D hover
  const tooltipStyle = useMemo<React.CSSProperties | null>(() => {
    if (!hoverSlotInfo) return null;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const tipWidth = 264;
    const tipHeight = 104;
    const left = Math.min(vw - tipWidth - 14, Math.max(14, hoverSlotInfo.screenX + 16));
    const top = Math.min(vh - tipHeight - 14, Math.max(58, hoverSlotInfo.screenY - tipHeight - 12));
    return { left, top };
  }, [hoverSlotInfo]);

  return (
    <div className="hud-layer cockpit-hud-layer">
      {/* 1. EDGE-ANCHORED TOP AVIONICS BAR (Top-Left Callout + Top-Center Masked Tape + Top-Right Controls) */}
      <header className="hud-top-row">
        {/* Top-Left Border-Left Tactical Callout */}
        <div
          className={`glass-bar hud-interactive hud-callout-tl ${
            isChatLocked
              ? 'callout-silence'
              : yourRole === 'copilot'
                ? 'callout-copilot'
                : ''
          }`}
        >
          <button
            type="button"
            className="room-chip"
            onClick={handleCopyInvite}
            title={`点击复制联机邀请链接 (${transportMode === 'p2p' ? 'P2P WEBRTC' : 'ATC WS'})`}
            data-testid="header-room-code"
          >
            <span
              className={`led ${transportMode === 'p2p' ? 'led-blue' : 'led-green'}`}
              style={{ width: 6, height: 6 }}
            />
            <span>{state.roomCode}</span>
            {copiedInvite ? <Check size={11} color="#2dd473" /> : <Copy size={11} />}
          </button>

          <span className={`phase-pill ${phaseMeta.cls}`} data-testid="phase-pill">
            {isChatLocked && <Lock size={10} />}
            {phaseMeta.label}
          </span>

          {state.phase === 'placement' && (
            <span
              className={`turn-pill ${
                isMyTurn
                  ? yourRole === 'pilot'
                    ? 'turn-yours-pilot'
                    : 'turn-yours-copilot'
                  : 'turn-wait'
              }`}
              data-testid="turn-pill"
            >
              <span
                className={`led ${state.currentTurn === 'pilot' ? 'led-blue' : 'led-orange'}`}
              />
              {isMyTurn
                ? '轮到你放置'
                : partnerInfo?.isAI
                  ? 'AI 副驾决策中'
                  : `等待${partnerRole === 'pilot' ? '机长' : '副机长'}`}
            </span>
          )}
        </div>

        {/* Top-Center Masked Aviation Telemetry Tape */}
        <div className="hud-telemetry-tape-wrap">
          <button
            type="button"
            className={`hud-interactive hud-telemetry-tape ${showRadarPopover ? 'active' : ''}`}
            onClick={() => setShowRadarPopover((v) => !v)}
            title="点击展开/收起进近航道雷达与高度表详情"
            data-testid="radar-toggle-btn"
          >
            <span className="tape-seg">
              <span className="mono" style={{ color: 'var(--pilot)', fontWeight: 800 }}>
                {scenario.code}
              </span>
              <span>{scenario.cityZh}</span>
            </span>

            <span className="tape-sep">|</span>

            <span
              className="tape-seg"
              style={{ color: WEATHER_BADGE_META[state.weather ?? 'rain'].color, fontWeight: 700 }}
              data-testid="hud-weather-badge"
            >
              {WEATHER_BADGE_META[state.weather ?? 'rain'].label}
            </span>

            <span className="tape-sep">|</span>

            <span className="tape-seg mono">
              <Radar size={12} color="#38bdf8" />
              <span style={{ color: state.altitude === 0 ? '#ffc8bf' : 'var(--bone)', fontWeight: 800 }}>
                {state.altitude} FT
              </span>
              <span style={{ color: 'var(--bone-muted)', fontSize: 10.5 }}>R{state.round}/7</span>
            </span>

            <span className="tape-sep">|</span>

            <span className="tape-seg mono">
              <span>{remainingTiles === 0 ? 'RWY 上空' : `跑道 ${remainingTiles}格`}</span>
              <span style={{ color: aheadTraffic > 0 ? '#ff8b78' : '#86efac' }}>
                <Plane size={11} style={{ verticalAlign: '-1px', marginRight: 2 }} />
                {aheadTraffic}
              </span>
            </span>

            {scenario.modules.wind && (
              <>
                <span className="tape-sep">|</span>
                <span className="tape-seg mono" style={{ color: '#7dd3fc' }}>
                  <Wind size={11} />
                  {state.currentWind < 0 ? (
                    <>
                      <ArrowLeft size={10} />
                      {state.currentWind}
                    </>
                  ) : state.currentWind > 0 ? (
                    <>
                      +{state.currentWind}
                      <ArrowRight size={10} />
                    </>
                  ) : (
                    '0'
                  )}
                </span>
              </>
            )}

            {scenario.modules.kerosene && state.fuel !== undefined && (
              <>
                <span className="tape-sep">|</span>
                <span
                  className="tape-seg mono"
                  style={{
                    fontWeight: 800,
                    color: state.fuel <= 8 ? '#ff8b78' : state.fuel <= 16 ? '#ffb347' : '#86efac',
                  }}
                >
                  <Flame size={11} />
                  {state.fuel}
                </span>
              </>
            )}

            {scenario.modules.iceBrakes && (
              <>
                <span className="tape-sep">|</span>
                <span className="tape-seg mono" style={{ color: '#a5f3fc' }}>
                  <Snowflake size={11} />≤{effectiveBrake}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Top-Right Camera, Quality & Utility Controls */}
        <div className="glass-bar hud-interactive hud-controls-tr">
          <div className="camera-switcher" role="group" aria-label="画质切换">
            <Gauge size={12} color="var(--amber)" style={{ marginLeft: 4, marginRight: 2 }} />
            {QUALITY_PRESETS.map((q) => (
              <button
                key={q.id}
                type="button"
                className={`cam-btn ${qualityPreset === q.id ? 'active-amber' : ''}`}
                onClick={() => onChangeQualityPreset(q.id)}
                title={q.title}
                data-quality-preset={q.id}
              >
                {q.label}
              </button>
            ))}
            {perfInfo && (
              <span
                className="fps-pill"
                data-testid="fps-indicator"
                title={`GPU: ${perfInfo.rendererName || 'WebGL'} · 当前画质: ${perfInfo.quality}`}
              >
                {Math.round(perfInfo.fps)}
              </span>
            )}
          </div>

          <div className="camera-switcher" role="group" aria-label="3D 视角切换">
            <Camera size={12} color="var(--bone-muted)" style={{ marginLeft: 4, marginRight: 2 }} />
            {CAMERA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`cam-btn ${cameraPreset === p.id ? 'active' : ''}`}
                onClick={() => onChangeCameraPreset(p.id)}
                title={p.title}
                data-camera-preset={p.id}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`btn btn-xs ${
              showChecklistPopover
                ? 'btn-tutor-active'
                : hasUrgentChecklist
                  ? 'btn-danger'
                  : 'btn-ghost'
            }`}
            onClick={() => setShowChecklistPopover((v) => !v)}
            title="查看 6 项安全降落清单"
            data-testid="checklist-toggle-btn"
          >
            <ClipboardCheck size={12} />
            <span className="mono">
              清单 {checklistDoneCount}/{landingChecklist.length}
            </span>
          </button>

          {state.aiEnabled && (
            <button
              type="button"
              className={`btn btn-xs ${tutorialActive ? 'btn-tutor-active' : 'btn-ghost'}`}
              onClick={onToggleTutorial}
              title={tutorialActive ? '关闭机长带飞教学' : '开启机长带飞教学'}
              data-testid="tutorial-toggle-btn"
            >
              <GraduationCap size={13} /> 教官
            </button>
          )}

          <button
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={onToggleMute}
            title={muted ? '开启驾驶舱音效' : '静音'}
          >
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={onOpenRules}
            title="飞行手册"
          >
            <BookOpen size={13} />
          </button>
          <button
            type="button"
            className="btn btn-xs btn-danger"
            onClick={onLeaveRoom}
            title="离开房间"
          >
            <LogOut size={13} />
          </button>
        </div>
      </header>

      {/* Optional On-Demand Radar Popover (hidden by default so 3D viewport stays 85%+ open) */}
      {showRadarPopover && (
        <div className="hud-interactive radar-popover-wrap">
          <FlightStrip
            state={state}
            scenario={scenario}
            highlightedRadioIndex={hoveredLegal?.radioTargetIndex}
            projectedAdvance={hoveredLegal?.projectedAdvance}
          />
        </div>
      )}

      {/* Optional On-Demand 6-Item Safe Landing Checklist Popover (works in both Solo & 2P Online!) */}
      {showChecklistPopover && (
        <div
          className="checklist-popover-anchor"
          data-testid="landing-checklist-popover"
        >
          <div className="checklist-panel">
            <div className="coach-head">
              <span className="coach-title-tag">
                <ClipboardCheck size={14} /> 安全降落 6 项清单 ({checklistDoneCount}/
                {landingChecklist.length})
              </span>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                style={{ padding: '2px 5px' }}
                onClick={() => setShowChecklistPopover(false)}
              >
                <X size={12} />
              </button>
            </div>
            <div className="checklist-grid">
              {landingChecklist.map((item) => (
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
          </div>
        </div>
      )}

      {/* Interactive Flight School Instructor Coach (Solo AI Tutorial Mode) */}
      {tutorialActive && (
        <TutorialCoach
          state={state}
          yourRole={yourRole}
          tourActive={tourActive}
          tourStep={tourStep}
          cameraPreset={cameraPreset}
          recommendation={tutorialRecommendation}
          checklist={landingChecklist}
          partnerNarration={partnerNarration}
          learnedConcepts={learnedConcepts}
          selectedDieId={selectedDie?.id ?? null}
          coffeeDelta={coffeeDelta}
          onTourStepChange={onTourStepChange}
          onCompleteTour={onCompleteTour}
          onReopenTour={onReopenTour}
          onChangeCameraPreset={onChangeCameraPreset}
          onApplyRecommendation={onApplyRecommendation}
          onDismissTutorial={onToggleTutorial}
        />
      )}

      {/* Minimal Bottom-Center Hint Pill when in 3rd-Person External Airliner View */}
      {cameraPreset === 'external' && (
        <div className="external-cam-hint-anchor" data-testid="external-cam-hint">
          <div className="external-cam-hint">
            <Plane size={13} color="#38bdf8" />
            <span>
              机外第三人称视角 · 拖动鼠标环绕观察机身、起落架与襟翼 · 按 1 或点击骰子切回驾驶舱
            </span>
            <button
              type="button"
              className="btn btn-xs btn-pilot"
              onClick={() => onChangeCameraPreset('cockpit')}
              data-testid="return-cockpit-btn"
            >
              返回驾驶舱
            </button>
          </div>
        </div>
      )}

      {/* 2. FLOATING 3D HOVER TOOLTIP */}
      {hoverSlotInfo && tooltipStyle && (
        <div
          className={`hud-slot-tooltip ${
            hoveredLegal ? `tooltip-risk-${hoveredLegal.riskLevel}` : ''
          }`}
          style={tooltipStyle}
          data-testid="slot-hover-tooltip"
        >
          {(() => {
            const def = SLOT_DEFINITIONS[hoverSlotInfo.slotId];
            const ownerColor =
              def.owner === 'pilot'
                ? 'var(--pilot)'
                : def.owner === 'copilot'
                  ? 'var(--copilot)'
                  : '#fbbf24';
            const selectedAdj = selectedDie ? selectedDie.value + coffeeDelta : null;
            const statusHint = !hoveredLegal
              ? getSlotStatusHint(
                  state,
                  yourRole,
                  hoverSlotInfo.slotId,
                  selectedAdj,
                  isMyTurn,
                  mandatoryReminder
                )
              : null;

            return (
              <>
                <div className="tooltip-head">
                  <span style={{ fontWeight: 800, color: ownerColor }}>{def.labelZh}</span>
                  <span className="mono tooltip-req">
                    {def.mandatory ? '必选 · ' : ''}
                    {def.allowedValues.length === 6
                      ? '1-6'
                      : def.allowedValues.join('/')}
                  </span>
                </div>
                {hoveredLegal ? (
                  <>
                    <div className="tooltip-preview">{hoveredLegal.previewZh}</div>
                    <div className="tooltip-cta">
                      点击放入点数 <span className="mono">{hoveredLegal.adjustedValue}</span>
                      {hoveredLegal.coffeeUsed > 0 && ` (耗 ${hoveredLegal.coffeeUsed} ☕)`}
                    </div>
                  </>
                ) : (
                  <div className={`tooltip-hint tone-${statusHint?.tone ?? 'neutral'}`}>
                    {statusHint?.text}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* 3. BOTTOM FLOATING DOCKS (Left Action Dock + Right Collapsible Comms Drawer) */}
      <div className="hud-bottom-row">
        {/* BOTTOM-LEFT COMPACT ACTION DOCK */}
        <section
          className={`glass-panel hud-interactive action-dock ${
            yourRole === 'pilot' ? 'dock-pilot' : 'dock-copilot'
          }`}
          aria-label="我的操作坞"
          data-testid="your-dice-tray"
        >
          <div className="dock-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                className={`led ${yourRole === 'pilot' ? 'led-blue' : 'led-orange'}`}
              />
              <span
                style={{
                  fontWeight: 800,
                  fontSize: 12,
                  color: yourRole === 'pilot' ? 'var(--pilot)' : 'var(--copilot)',
                }}
              >
                {yourRole === 'pilot' ? '机长' : '副机长'} · {meInfo?.name ?? '你'}
              </span>
              {mandatoryReminder && (
                <span className="mandatory-chip">
                  <AlertTriangle size={11} /> 须放轴线/引擎
                </span>
              )}
            </div>

            {/* Compact Partner Hidden Dice Indicator */}
            <div
              className="partner-mini-badge"
              data-testid="partner-dice-tray"
              title={`搭档 ${partnerInfo?.name ?? ''} 剩余 ${partnerRemainingCount} 枚隐藏骰子`}
            >
              {partnerInfo?.isAI ? <Bot size={12} /> : <User size={12} />}
              <span>{partnerInfo?.name ?? '搭档'}</span>
              {state.phase === 'placement' || state.phase === 'rerolling' ? (
                <span className="partner-mini-dice">
                  {partnerDice.map((d) => (
                    <span
                      key={d.id}
                      className={`mini-shield-die ${d.used ? 'used' : ''} ${
                        partnerRole === 'pilot' ? 'role-p' : 'role-c'
                      }`}
                    >
                      {d.used ? '·' : '?'}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="mono" style={{ color: state.readyForRoll[partnerRole] ? '#4ade80' : 'var(--text-dim)' }}>
                  {state.readyForRoll[partnerRole] ? '已就绪' : '待准备'}
                </span>
              )}
            </div>
          </div>

          <div className="dock-body">
            {state.phase === 'strategy' ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                <Dices size={18} color={yourRole === 'pilot' ? '#38bdf8' : '#fb923c'} />
                <span>
                  第 <strong className="mono">{state.round}</strong> 回合 ({state.altitude}ft ·{' '}
                  {state.startingRole === 'pilot' ? '机长' : '副机长'}先手)，讨论后点击右侧「准备掷骰」。
                </span>
              </div>
            ) : (
              <>
                {/* 4 Clickable Mini Dice Synced With 3D Dice */}
                <div className="dock-dice-row">
                  {myDice.map((die) => {
                    const isSel = selectedDie?.id === die.id;
                    const displayVal = isSel ? die.value + coffeeDelta : die.value;
                    const isRecommended =
                      tutorialActive &&
                      tutorialRecommendation?.dieId === die.id &&
                      !isSel &&
                      !die.used;
                    const icon = (
                      <DiceIcon
                        value={displayVal}
                        role={yourRole}
                        size="sm"
                        used={die.used}
                        selected={isSel}
                        coffeeDelta={isSel ? coffeeDelta : 0}
                        disabled={!isMyTurn || die.used}
                        onClick={() => onSelectDie(die.id)}
                        title={
                          die.used
                            ? '已放置'
                            : isMyTurn
                              ? `点击选中（原点数 ${die.value}），或直接点击 3D 骰子`
                              : '等待搭档行动'
                        }
                      />
                    );
                    return isRecommended ? (
                      <span key={die.id} className="tutorial-rec-die-ring">
                        {icon}
                      </span>
                    ) : (
                      <React.Fragment key={die.id}>{icon}</React.Fragment>
                    );
                  })}
                </div>

                {/* Coffee Adjuster + Reroll Controls */}
                <div className="dock-controls">
                  {selectedDie && state.coffeeTokens > 0 && isMyTurn ? (
                    <div className="coffee-adjuster compact" data-testid="coffee-adjuster">
                      <Coffee size={13} color="#fbbf24" />
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={
                          selectedDie.value + coffeeDelta <= 1 ||
                          (coffeeDelta <= 0 && Math.abs(coffeeDelta - 1) > state.coffeeTokens)
                        }
                        onClick={() => onAdjustCoffee(-1)}
                        aria-label="咖啡减一点"
                      >
                        <Minus size={11} />1
                      </button>
                      <span className="mono" style={{ fontWeight: 800, color: '#fde68a', minWidth: 22, textAlign: 'center' }}>
                        {selectedDie.value + coffeeDelta}
                      </span>
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={
                          selectedDie.value + coffeeDelta >= 6 ||
                          (coffeeDelta >= 0 && Math.abs(coffeeDelta + 1) > state.coffeeTokens)
                        }
                        onClick={() => onAdjustCoffee(1)}
                        aria-label="咖啡加一点"
                      >
                        <Plus size={11} />1
                      </button>
                    </div>
                  ) : (
                    <div className="coffee-stock-pill" title="咖啡专注标记（选中骰子后可调整 ±1）">
                      <Coffee size={13} color="#fbbf24" />
                      <span className="mono">{state.coffeeTokens}/3</span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-xs"
                    style={{
                      borderColor: canTriggerReroll ? '#f59e0b' : undefined,
                      color: canTriggerReroll ? '#fde68a' : undefined,
                    }}
                    disabled={!canTriggerReroll}
                    onClick={onInitiateReroll}
                    title="消耗 1 枚重掷标记与搭档同步重掷"
                  >
                    <RotateCw size={12} /> ×{state.rerollTokens}
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="dock-footnote">
            {selectedDie ? (
              <span>
                已选点数 <strong className="mono">{selectedDie.value + coffeeDelta}</strong> ·
                点击 3D 驾驶舱中发光的高亮槽位放置（共 {legalPlacements.length} 处合法）
              </span>
            ) : isMyTurn ? (
              <span>点击 3D 托盘或上方骰子选中，悬停 3D 仪表槽位可实时预览结算效果</span>
            ) : state.phase === 'placement' ? (
              <span>
                轴线 {state.axis > 0 ? `+${state.axis}` : state.axis} · 起落架{' '}
                {state.gears.filter(Boolean).length}/3 · 襟翼 {state.flaps.filter(Boolean).length}/4 ·
                刹车 {state.brakeThreshold}
              </span>
            ) : (
              <span>
                起落架 {state.gears.filter(Boolean).length}/3 · 襟翼{' '}
                {state.flaps.filter(Boolean).length}/4 · 刹车阈值 {state.brakeThreshold}
              </span>
            )}
          </div>
        </section>

        {/* BOTTOM-RIGHT SMART COLLAPSIBLE COMMS & FLIGHT LOG DRAWER */}
        <section className="comms-dock-col">
          {/* Subtle 1-line latest flight event ticker when collapsed */}
          {!drawerOpen && latestLog && (
            <div className={`glass-ticker log-tone-${latestLog.type}`}>
              <span className="mono" style={{ opacity: 0.65 }}>
                [R{latestLog.round}]
              </span>{' '}
              {latestLog.messageZh}
            </div>
          )}

          {drawerOpen ? (
            <div
              className={`glass-panel hud-interactive comms-drawer-open ${
                isChatLocked ? 'drawer-locked' : ''
              }`}
              aria-label="机舱通话与日志"
            >
              <div className="comms-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button
                    type="button"
                    className={`drawer-tab ${drawerTab === 'comms' ? 'active' : ''}`}
                    onClick={() => setDrawerTab('comms')}
                  >
                    <MessageSquare size={11} /> 通话
                  </button>
                  <button
                    type="button"
                    className={`drawer-tab ${drawerTab === 'logs' ? 'active' : ''}`}
                    onClick={() => setDrawerTab('logs')}
                  >
                    <ScrollText size={11} /> 日志 ({state.logs.length})
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {state.phase === 'strategy' && (
                    <>
                      <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span className={`led ${state.readyForRoll.pilot ? 'led-green' : ''}`} />P
                        <span className={`led ${state.readyForRoll.copilot ? 'led-green' : ''}`} />C
                      </span>
                      <button
                        type="button"
                        className={`btn btn-xs ${myReady ? 'btn-ghost' : 'btn-emerald'} ${
                          tutorialActive && !tourActive && !myReady ? 'ready-highlight-pulse' : ''
                        }`}
                        disabled={myReady}
                        onClick={onReadyRoll}
                        data-testid="ready-roll-btn"
                      >
                        <Dices size={12} />
                        {myReady ? '等待搭档...' : '准备掷骰'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    style={{ padding: '2px 5px' }}
                    onClick={() => setDrawerOpen(false)}
                    title="收起面板以查看更多 3D 驾驶舱"
                  >
                    <ChevronDown size={13} />
                  </button>
                </div>
              </div>

              {isChatLocked && (
                <div className="silence-banner" data-testid="radio-silence-banner">
                  <Lock size={11} /> RADIO SILENCE · 静默进近中（禁止通话）
                </div>
              )}

              {drawerTab === 'comms' ? (
                <>
                  <div className="chat-messages">
                    {state.chat.length === 0 ? (
                      <div style={{ color: 'var(--text-dim)', fontSize: 11 }}>
                        战略沟通阶段可快速约定本轮策略，掷骰后通话频道自动锁定。
                      </div>
                    ) : (
                      state.chat.slice(-30).map((m) => (
                        <div key={m.id} className="chat-line">
                          <span className={`chat-sender-${m.sender}`}>
                            {m.sender === 'system' ? '[塔台] ' : `${m.senderName}: `}
                          </span>
                          <span>{m.text}</span>
                        </div>
                      ))
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {!isChatLocked && (
                    <div className="quick-macros">
                      {QUICK_MACROS.map((macro) => (
                        <button
                          key={macro}
                          type="button"
                          className="macro-chip"
                          onClick={() => onSendChat(macro)}
                          title="点击发送战术通联并播报 VHF 机长语音"
                        >
                          <Volume2 size={10} style={{ marginRight: 3, verticalAlign: '-1px', color: 'var(--pilot)' }} />
                          {macro}
                        </button>
                      ))}
                    </div>
                  )}

                  <form
                    className="chat-input-row"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (isChatLocked || !chatText.trim()) return;
                      onSendChat(chatText);
                      setChatText('');
                    }}
                  >
                    <input
                      type="text"
                      className="chat-input"
                      disabled={isChatLocked}
                      placeholder={isChatLocked ? '静默阶段禁止发送消息...' : '输入战术消息...'}
                      value={chatText}
                      maxLength={140}
                      onChange={(e) => setChatText(e.target.value)}
                      data-testid="chat-input"
                    />
                    <button
                      type="submit"
                      className="btn btn-xs btn-pilot"
                      disabled={isChatLocked || !chatText.trim()}
                      data-testid="chat-send-btn"
                    >
                      <Send size={12} />
                    </button>
                  </form>
                </>
              ) : (
                <div className="log-list" style={{ height: 145 }}>
                  {state.logs.slice(-24).map((entry) => (
                    <div key={entry.id} className={`log-item log-${entry.type}`}>
                      <span className="mono" style={{ opacity: 0.6, marginRight: 4 }}>
                        [R{entry.round}]
                      </span>
                      {entry.messageZh}
                    </div>
                  ))}
                  <div ref={logEndRef} />
                </div>
              )}
            </div>
          ) : (
            /* COLLAPSED COMPACT PILL */
            <div
              className={`glass-bar hud-interactive comms-collapsed-pill ${
                isChatLocked ? 'pill-silence' : ''
              }`}
            >
              {isChatLocked ? (
                <span className="collapsed-silence-label" data-testid="radio-silence-banner">
                  <Lock size={12} /> RADIO SILENCE · 静默进近中
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#86efac' }}>
                  <Radio size={12} /> 战略通话频道
                </span>
              )}

              {state.phase === 'strategy' && (
                <button
                  type="button"
                  className={`btn btn-xs ${myReady ? 'btn-ghost' : 'btn-emerald'} ${
                    tutorialActive && !tourActive && !myReady ? 'ready-highlight-pulse' : ''
                  }`}
                  disabled={myReady}
                  onClick={onReadyRoll}
                  data-testid="ready-roll-btn"
                >
                  <Dices size={12} />
                  {myReady ? '等待搭档' : '准备掷骰'}
                </button>
              )}

              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => setDrawerOpen(true)}
                data-testid="expand-comms-btn"
              >
                <ChevronUp size={13} /> 记录/日志
              </button>
            </div>
          )}
        </section>
      </div>

      {/* OVERLAY MODALS */}
      {state.phase === 'rerolling' && (
        <RerollModal
          state={state}
          yourRole={yourRole}
          onConfirmReroll={onConfirmReroll}
        />
      )}

      {(state.phase === 'won' || state.phase === 'lost') && (
        <DebriefModal
          state={state}
          onRematch={onRematch}
          onLeaveRoom={onLeaveRoom}
        />
      )}
    </div>
  );
};
