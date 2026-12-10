import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  BookOpen,
  Camera,
  Check,
  Copy,
  Flame,
  Gauge,
  GraduationCap,
  LogOut,
  Plane,
  PlaneTakeoff,
  Radio,
  Repeat,
  Send,
  Snowflake,
  Star,
  User,
  Users,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { AIRPORT_SCENARIOS, getScenarioById } from '../../../shared/airports';
import type { AirportScenario, ClientGameState, Role, WeatherType } from '../../../shared/types';
import type { ConnectionStatus } from '../hooks/useGameSocket';
import { buildInviteUrl, type TransportMode } from '../net/p2pTransport';
import type { CameraPreset, QualityPreset } from '../three/CockpitScene';
import type { PerfInfo } from './CockpitViewport';

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string; title: string }> = [
  { id: 'cockpit', label: '全景', title: '驾驶舱全景视角 (快捷键 1)' },
  { id: 'console', label: '仪表', title: '中控仪表视角 (快捷键 2)' },
  { id: 'windshield', label: '舷窗', title: '前向舷窗视角 (快捷键 3)' },
  { id: 'external', label: '机外', title: '3D 机外视角 · 拖动鼠标环绕欣赏机场空域与进近客机 (快捷键 4)' },
];

const QUALITY_PRESETS: Array<{ id: QualityPreset; label: string; title: string }> = [
  { id: 'fast', label: '流畅', title: '流畅模式：高帧率、关闭后处理与阴影，适合核显/轻薄本' },
  { id: 'balanced', label: '标准', title: '标准模式：画质与帧率均衡（默认）' },
  { id: 'high', label: '极致', title: '极致模式：高分辨率与完整电影级后处理' },
];

const WEATHER_LABELS: Record<WeatherType, { label: string; color: string }> = {
  clear: { label: '☀️ 晴夜', color: '#fde68a' },
  rain: { label: '🌧 细雨', color: '#7dd3fc' },
  storm: { label: '⛈ 雷暴', color: '#c4b5fd' },
  snow: { label: '❄️ 飞雪', color: '#e0f2fe' },
  fog: { label: '🌫 浓雾', color: '#cbd5e1' },
};

interface LobbyScreenProps {
  status: ConnectionStatus;
  statusDetailZh: string;
  transportMode: TransportMode;
  gameState: ClientGameState | null;
  previewScenarioId: string;
  previewWeather: WeatherType;
  onPreviewScenarioChange: (scenarioId: string) => void;
  onCyclePreviewWeather: () => void;
  cameraPreset: CameraPreset;
  onChangeCameraPreset: (preset: CameraPreset) => void;
  qualityPreset: QualityPreset;
  perfInfo: PerfInfo | null;
  onChangeQualityPreset: (preset: QualityPreset) => void;
  muted: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onCreateRoom: (args: {
    playerName: string;
    role: Role;
    scenarioId: string;
    vsAI?: boolean;
    autoStart?: boolean;
  }) => void;
  onStartTutorial: (playerName: string) => void;
  onJoinRoom: (args: { roomCode: string; playerName: string; preferredRole?: Role }) => void;
  onSelectRole: (role: Role) => void;
  onSelectScenario: (scenarioId: string) => void;
  onToggleAI: (enabled: boolean) => void;
  onStartGame: () => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
}

const CALLSIGN_KEY = 'skyteam_callsign_v1';

function getInitialRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    return code ? code.trim().toUpperCase().slice(0, 6) : '';
  } catch {
    return '';
  }
}

function getInitialCallsign(): string {
  try {
    const saved = localStorage.getItem(CALLSIGN_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore
  }
  const num = Math.floor(100 + Math.random() * 899);
  return `CA-${num}`;
}

const renderModuleBadges = (scenario: AirportScenario) => {
  const badges: React.ReactNode[] = [];
  if (scenario.modules.wind) {
    badges.push(
      <span key="wind" className="mod-badge mod-wind">
        <Wind size={10} /> 横风
      </span>
    );
  }
  if (scenario.modules.kerosene) {
    badges.push(
      <span key="fuel" className="mod-badge mod-fuel">
        <Flame size={10} /> 燃油
      </span>
    );
  }
  if (scenario.modules.iceBrakes) {
    badges.push(
      <span key="ice" className="mod-badge mod-ice">
        <Snowflake size={10} /> 结冰
      </span>
    );
  }
  if (badges.length === 0) {
    badges.push(
      <span key="std" className="mod-badge mod-std">
        标准
      </span>
    );
  }
  return badges;
};

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  status,
  statusDetailZh,
  transportMode,
  gameState,
  previewScenarioId,
  previewWeather,
  onPreviewScenarioChange,
  onCyclePreviewWeather,
  cameraPreset,
  onChangeCameraPreset,
  qualityPreset,
  perfInfo,
  onChangeQualityPreset,
  muted,
  onToggleMute,
  onOpenRules,
  onCreateRoom,
  onStartTutorial,
  onJoinRoom,
  onSelectRole,
  onSelectScenario,
  onToggleAI,
  onStartGame,
  onSendChat,
  onLeaveRoom,
}) => {
  const [callsign, setCallsign] = useState<string>(getInitialCallsign);
  const [preferredRole, setPreferredRole] = useState<Role>('pilot');
  const [joinCode, setJoinCode] = useState<string>(getInitialRoomCodeFromUrl);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatText, setChatText] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [isFirstVisit] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('skyteam_tutorial_completed');
    } catch {
      return true;
    }
  });

  useEffect(() => {
    try {
      if (callsign.trim()) {
        localStorage.setItem(CALLSIGN_KEY, callsign.trim());
      }
    } catch {
      // ignore
    }
  }, [callsign]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [gameState?.chat.length]);

  const cleanName = callsign.trim() || 'CA-747';
  const isConnected = status === 'connected';

  const handleCopyInvite = async (code: string) => {
    const url = buildInviteUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      window.prompt('复制联机邀请链接：', url);
    }
  };

  const activeScenario = useMemo(
    () => getScenarioById(gameState ? gameState.scenarioId : previewScenarioId),
    [gameState, previewScenarioId]
  );

  const renderTopBar = () => (
    <header className="glass-bar hud-interactive lobby-glass-topbar">
      <div className="brand-group">
        <div className="brand-emblem">
          <Plane size={19} />
        </div>
        <div>
          <div className="brand-title">
            <span>SKY TEAM ONLINE</span>
            <span style={{ color: 'var(--pilot)', fontSize: 13.5 }}>空中拍档 · 3D 驾驶舱</span>
          </div>
          <div className="brand-sub">DUAL-CREW INSTRUMENT APPROACH SIMULATOR</div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <div className="camera-switcher" role="group" aria-label="3D 视角切换">
          <Camera size={12} color="var(--pilot)" style={{ marginLeft: 4, marginRight: 2 }} />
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
              {Math.round(perfInfo.fps)} FPS
            </span>
          )}
        </div>

        <span
          className="conn-pill"
          data-testid="transport-mode-pill"
          title={statusDetailZh}
        >
          <span
            className={`led ${
              status === 'connected'
                ? transportMode === 'p2p'
                  ? 'led-blue'
                  : 'led-green'
                : status === 'reconnecting' || status === 'connecting'
                  ? 'led-amber'
                  : 'led-red'
            }`}
          />
          {status === 'connected'
            ? transportMode === 'p2p'
              ? 'P2P WEBRTC'
              : 'ATC WS'
            : status === 'reconnecting'
              ? 'RECONNECTING'
              : status === 'connecting'
                ? 'LINKING'
                : 'OFFLINE'}
        </span>
        <button type="button" className="btn btn-xs btn-ghost" onClick={onOpenRules}>
          <BookOpen size={13} /> 飞行手册
        </button>
        <button
          type="button"
          className="btn btn-xs btn-ghost"
          onClick={onToggleMute}
          title={muted ? '开启驾驶舱音效' : '静音'}
        >
          {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          {muted ? '静音' : '音效'}
        </button>
      </div>
    </header>
  );

  // ==================== MODE B: PRE-FLIGHT BRIEFING OVERLAY ====================
  if (gameState && gameState.phase === 'lobby') {
    const pilot = gameState.players.pilot;
    const copilot = gameState.players.copilot;
    const yourRole = gameState.yourRole;
    const otherRole: Role = yourRole === 'pilot' ? 'copilot' : 'pilot';
    const otherSeat = gameState.players[otherRole];
    const canSwapRole = !otherSeat || otherSeat.isAI;
    const readyToLaunch = Boolean(pilot && copilot);

    return (
      <div className="hud-layer lobby-hud-layer">
        {renderTopBar()}

        <div className="briefing-overlay-wrap">
          <div className="glass-panel hud-interactive briefing-deck">
            {/* Room Header Strip */}
            <div className="briefing-header-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <div className="section-kicker">
                    <Radio size={12} /> PRE-FLIGHT BRIEFING · 航前简报室
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2 }}>
                    <span className="room-code-big" data-testid="room-code">
                      {gameState.roomCode}
                    </span>
                    <button
                      type="button"
                      className="btn btn-xs btn-pilot"
                      onClick={() => handleCopyInvite(gameState.roomCode)}
                    >
                      {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                      {copiedLink ? '已复制链接' : '复制邀请链接'}
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <button
                  type="button"
                  className="btn btn-xs btn-ghost"
                  onClick={() => onToggleAI(!gameState.aiEnabled)}
                >
                  <Bot size={13} />
                  {gameState.aiEnabled ? '关闭 AI 搭档' : '启用 AI 搭档'}
                </button>
                <button type="button" className="btn btn-xs btn-danger" onClick={onLeaveRoom}>
                  <LogOut size={13} /> 离开
                </button>
              </div>
            </div>

            {/* Body: Left Crew+Scenarios, Right Intercom */}
            <div className="briefing-body-grid">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Crew Seats */}
                <div className="seats-grid">
                  <div className="seat-card seat-pilot">
                    <div className="seat-role-title">
                      <span style={{ color: 'var(--pilot)' }}>机长 PILOT (蓝骰)</span>
                      {yourRole === 'pilot' && <span className="mod-badge mod-wind">你的席位</span>}
                    </div>
                    <div className="seat-occupant">
                      <span
                        className={`led ${
                          pilot?.connected ? 'led-green' : pilot ? 'led-amber' : ''
                        }`}
                      />
                      {pilot ? (
                        <>
                          {pilot.isAI ? (
                            <Bot size={15} color="#38bdf8" />
                          ) : (
                            <User size={15} color="#38bdf8" />
                          )}
                          <span>{pilot.name}</span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text-dim)', fontSize: 13 }}>等待机长入座...</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      无线电 ×1 · 起落架 · 刹车 · 轴线/引擎
                    </div>
                  </div>

                  <div className="seat-card seat-copilot">
                    <div className="seat-role-title">
                      <span style={{ color: 'var(--copilot)' }}>副机长 CO-PILOT (橙骰)</span>
                      {yourRole === 'copilot' && (
                        <span className="mod-badge mod-fuel">你的席位</span>
                      )}
                    </div>
                    <div className="seat-occupant">
                      <span
                        className={`led ${
                          copilot?.connected ? 'led-green' : copilot ? 'led-amber' : ''
                        }`}
                      />
                      {copilot ? (
                        <>
                          {copilot.isAI ? (
                            <Bot size={15} color="#fb923c" />
                          ) : (
                            <User size={15} color="#fb923c" />
                          )}
                          <span>{copilot.name}</span>
                        </>
                      ) : (
                        <span style={{ color: 'var(--text-dim)', fontSize: 13 }}>
                          等待副机长加入或开启 AI...
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      无线电 ×2 · 襟翼 (1→4) · 轴线/引擎
                    </div>
                  </div>
                </div>

                {/* Compact Scenario Switcher */}
                <div>
                  <div className="section-kicker" style={{ marginBottom: 6 }}>
                    <Plane size={12} /> 目的地机场：{activeScenario.code} {activeScenario.nameZh}
                  </div>
                  <div className="briefing-scenario-strip">
                    {AIRPORT_SCENARIOS.map((sc) => {
                      const selected = sc.id === gameState.scenarioId;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          className={`mini-airport-btn ${selected ? 'selected' : ''}`}
                          onClick={() => {
                            onPreviewScenarioChange(sc.id);
                            onSelectScenario(sc.id);
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            <span className="mono" style={{ fontWeight: 800, color: selected ? '#7dd3fc' : 'var(--pilot)', fontSize: 12 }}>
                              {sc.code}
                            </span>
                            <span className="stars-row">
                              {Array.from({ length: sc.difficulty }).map((_, i) => (
                                <Star key={i} size={9} fill="#fbbf24" strokeWidth={0} />
                              ))}
                            </span>
                          </div>
                          <span style={{ fontSize: 11.5, fontWeight: 700 }}>{sc.cityZh}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Action Row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!canSwapRole}
                    onClick={() => onSelectRole(otherRole)}
                  >
                    <Repeat size={14} /> 换至{otherRole === 'pilot' ? '机长' : '副机长'}席
                  </button>

                  <button
                    type="button"
                    className="btn btn-emerald"
                    disabled={!readyToLaunch}
                    onClick={onStartGame}
                    style={{ minWidth: 196, padding: '8px 18px', fontSize: 13.5 }}
                  >
                    <PlaneTakeoff size={15} />
                    {readyToLaunch ? '确认航线 · 开始进近' : '等待双人就位'}
                  </button>
                </div>
              </div>

              {/* Right: Pre-Flight Chat */}
              <div className="briefing-chat-col">
                <div className="section-kicker">
                  <Radio size={12} /> 航前通话 INTERCOM
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  {activeScenario.descriptionZh}
                </div>
                <div className="chat-messages" style={{ minHeight: 145 }}>
                  {gameState.chat.length === 0 ? (
                    <div style={{ color: 'var(--text-dim)', padding: 6 }}>
                      将房间码 <span className="mono">{gameState.roomCode}</span> 发给搭档即可双人联机。
                    </div>
                  ) : (
                    gameState.chat.map((m) => (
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
                <form
                  className="chat-input-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatText.trim()) return;
                    onSendChat(chatText);
                    setChatText('');
                  }}
                >
                  <input
                    type="text"
                    className="chat-input"
                    placeholder="发送航前战术消息..."
                    value={chatText}
                    maxLength={140}
                    onChange={(e) => setChatText(e.target.value)}
                  />
                  <button type="submit" className="btn btn-xs btn-pilot">
                    <Send size={12} />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== MODE A: FLOATING GLASS DISPATCH OVER 3D COCKPIT ====================
  return (
    <>
      <div className="lobby-scrim-left" aria-hidden="true" />
      <div className="hud-layer lobby-hud-layer">
        {renderTopBar()}

      {/* Middle Row: Left Floating Dispatch Card + Right Open 3D Windshield Preview Pill */}
      <div className="lobby-mid-row">
        <section className="glass-panel hud-interactive dispatch-glass-card">
          <div className="section-kicker">
            <Radio size={12} /> FLIGHT DISPATCH · 机组签派终端
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="callsign-input">
              呼号 / 玩家昵称 CALLSIGN
            </label>
            <input
              id="callsign-input"
              type="text"
              className="text-input mono"
              value={callsign}
              maxLength={16}
              placeholder="例如 CA-747"
              onChange={(e) => setCallsign(e.target.value)}
            />
          </div>

          <div className="form-field">
            <span className="form-label">首选席位 PREFERRED SEAT</span>
            <div className="role-toggle-row">
              <button
                type="button"
                className={`role-choice ${preferredRole === 'pilot' ? 'active-pilot' : ''}`}
                onClick={() => setPreferredRole('pilot')}
              >
                <span style={{ fontWeight: 800, fontSize: 12.5, color: 'var(--pilot)' }}>
                  机长 PILOT
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>蓝骰 · 起落架/刹车</span>
              </button>
              <button
                type="button"
                className={`role-choice ${preferredRole === 'copilot' ? 'active-copilot' : ''}`}
                onClick={() => setPreferredRole('copilot')}
              >
                <span style={{ fontWeight: 800, fontSize: 12.5, color: 'var(--copilot)' }}>
                  副机长 CO-PILOT
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>橙骰 · 襟翼/双无线电</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-pilot"
            style={{ width: '100%', padding: '9px 12px', fontSize: 13.5 }}
            disabled={!isConnected}
            onClick={() =>
              onCreateRoom({
                playerName: cleanName,
                role: preferredRole,
                scenarioId: previewScenarioId,
                vsAI: false,
              })
            }
          >
            <Users size={15} /> 创建双人联机房间
          </button>

          <button
            type="button"
            className="btn btn-copilot"
            style={{ width: '100%', padding: '9px 12px', fontSize: 13.5 }}
            disabled={!isConnected}
            onClick={() =>
              onCreateRoom({
                playerName: cleanName,
                role: preferredRole,
                scenarioId: previewScenarioId,
                vsAI: true,
                autoStart: true,
              })
            }
          >
            <Bot size={15} /> 单人执飞 · 立即匹配 AI 副驾驶
          </button>

          <button
            type="button"
            className="btn btn-emerald tutorial-launch-btn"
            style={{ width: '100%', padding: '9px 12px', fontSize: 13.5 }}
            disabled={!isConnected}
            onClick={() => onStartTutorial(cleanName)}
            data-testid="start-tutorial-btn"
          >
            <GraduationCap size={16} />
            <span>新手带飞教学 · 3 分钟上手</span>
            {isFirstVisit && (
              <span className="tutorial-first-badge" data-testid="tutorial-first-badge">
                推荐首飞
              </span>
            )}
          </button>

          <div className="divider-label">或输入房间码加入联机</div>

          <form
            className="join-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim().length < 3) return;
              onJoinRoom({
                roomCode: joinCode.trim().toUpperCase(),
                playerName: cleanName,
                preferredRole,
              });
            }}
          >
            <input
              type="text"
              className="text-input code-input"
              placeholder="YUL4"
              maxLength={6}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              aria-label="房间码"
            />
            <button
              type="submit"
              className="btn btn-emerald"
              style={{ flex: 1 }}
              disabled={!isConnected || joinCode.trim().length < 3}
            >
              <PlaneTakeoff size={14} /> 加入
            </button>
          </form>
        </section>

        {/* Subtle Floating Current-Airport Telemetry Chip on top-right (leaves 3D diorama center open!) */}
        <aside className="glass-chip hud-interactive lobby-preview-chip">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="airport-code-badge">{activeScenario.code}</span>
              <span
                className="weather-chip-inline"
                style={{ color: WEATHER_LABELS[previewWeather].color }}
                data-testid="lobby-weather-badge"
              >
                {WEATHER_LABELS[previewWeather].label}
              </span>
            </div>
            <span className="stars-row" aria-label={`难度 ${activeScenario.difficulty} 星`}>
              {Array.from({ length: activeScenario.difficulty }).map((_, i) => (
                <Star key={i} size={11} fill="#fbbf24" strokeWidth={0} />
              ))}
            </span>
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, marginTop: 4 }}>
            {activeScenario.cityZh} · {activeScenario.name}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45, marginTop: 3 }}>
            {activeScenario.descriptionZh}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              marginTop: 7,
            }}
          >
            <div className="module-badges">{renderModuleBadges(activeScenario)}</div>
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={onCyclePreviewWeather}
              title="切换预览 5 种实时动态天气（晴夜 / 细雨 / 雷暴 / 飞雪 / 浓雾）"
              data-testid="cycle-weather-btn"
            >
              🎲 换天气
            </button>
          </div>
          {cameraPreset === 'external' && (
            <div
              style={{
                marginTop: 7,
                paddingTop: 6,
                borderTop: '1px solid var(--hairline)',
                fontSize: 10.5,
                color: '#7dd3fc',
              }}
            >
              3D 实景空域 · 拖动画面可 360° 环绕欣赏机场、地标与进近客机
            </div>
          )}
        </aside>
      </div>

      {/* Bottom Floating 6-Airport Glass Dock */}
      <section className="glass-panel hud-interactive scenario-dock" aria-label="全球进近航线选择">
        <div className="scenario-dock-grid">
          {AIRPORT_SCENARIOS.map((sc) => {
            const selected = sc.id === previewScenarioId;
            return (
              <button
                key={sc.id}
                type="button"
                className={`dock-scenario-card ${selected ? 'selected' : ''}`}
                onClick={() => onPreviewScenarioChange(sc.id)}
                data-scenario-card={sc.id}
              >
                <div className="scenario-head">
                  <span className="airport-code-badge" style={{ fontSize: 12, padding: '1px 6px' }}>
                    {sc.code}
                  </span>
                  <span className="stars-row">
                    {Array.from({ length: sc.difficulty }).map((_, i) => (
                      <Star key={i} size={10} fill="#fbbf24" strokeWidth={0} />
                    ))}
                  </span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{sc.cityZh}</div>
                <div style={{ fontSize: 10, color: 'var(--text-dim)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {sc.name}
                </div>
                <div className="module-badges" style={{ marginTop: 4 }}>
                  {renderModuleBadges(sc)}
                </div>
              </button>
            );
          })}
        </div>
      </section>
      </div>
    </>
  );
};
