import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import {
  explainActionZh,
  getLandingChecklist,
  getTutorialRecommendation,
} from '../../shared/ai';
import { pickRandomWeather } from '../../shared/airports';
import { getLegalPlacements } from '../../shared/engine';
import type {
  ClientGameState,
  LandingChecklistItem,
  LegalPlacement,
  Role,
  SlotId,
  TutorialRecommendation,
  WeatherType,
} from '../../shared/types';
import { soundEngine } from './audio/soundEngine';
import { CockpitScreen } from './components/CockpitScreen';
import { CockpitViewport, type PerfInfo } from './components/CockpitViewport';
import { LobbyScreen } from './components/LobbyScreen';
import { RulesModal } from './components/Modals';
import {
  TOUR_STATIONS,
  type TutorialConceptId,
  type TutorialHighlightArea,
} from './components/TutorialCoach';
import { useGameSocket } from './hooks/useGameSocket';
import type { CameraPreset, HoverSlotInfo, QualityPreset } from './three/CockpitScene';

const QUALITY_STORAGE_KEY = 'skyteam_quality_preset_v1';
const TUTORIAL_COMPLETED_KEY = 'skyteam_tutorial_completed';
const LOBBY_DEFAULT_SCENARIO_ID = 'hnd';
const WEATHER_CYCLE_ORDER: readonly WeatherType[] = ['clear', 'rain', 'storm', 'snow', 'fog'];

function loadSavedQuality(): QualityPreset | null {
  try {
    const raw = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'fast' || raw === 'balanced' || raw === 'high') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export const App: React.FC = () => {
  const socket = useGameSocket();
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [showRules, setShowRules] = useState<boolean>(false);

  const [previewScenarioId, setPreviewScenarioId] = useState<string>(LOBBY_DEFAULT_SCENARIO_ID);
  const [previewWeather, setPreviewWeather] = useState<WeatherType>(() =>
    pickRandomWeather(LOBBY_DEFAULT_SCENARIO_ID)
  );
  // Start Lobby in hero 'external' 3D showcase over Flagship HND; auto-switch to 'cockpit' on launch
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('external');
  const [qualityPreset, setQualityPreset] = useState<QualityPreset | null>(loadSavedQuality);
  const [perfInfo, setPerfInfo] = useState<PerfInfo | null>(null);
  const [selectedDieId, setSelectedDieId] = useState<string | null>(null);
  const [coffeeDelta, setCoffeeDelta] = useState<number>(0);
  const [hoverSlotInfo, setHoverSlotInfo] = useState<HoverSlotInfo | null>(null);

  // Interactive Flight School Tutorial state (Solo AI only)
  const [tutorialMode, setTutorialMode] = useState<boolean>(false);
  const [tourActive, setTourActive] = useState<boolean>(false);
  const [tourStep, setTourStep] = useState<number>(0);
  const [tourCompletedInSession, setTourCompletedInSession] = useState<boolean>(false);
  const [partnerNarration, setPartnerNarration] = useState<string | null>(null);
  const [learnedConcepts, setLearnedConcepts] = useState<Set<TutorialConceptId>>(
    () => new Set()
  );
  const prevStateRef = useRef<ClientGameState | null>(null);

  const gameState = socket.gameState;
  const inCockpit = Boolean(gameState && gameState.phase !== 'lobby');
  const yourRole: Role | null = gameState?.yourRole ?? null;
  const isMyTurn = Boolean(
    gameState && yourRole && gameState.phase === 'placement' && gameState.currentTurn === yourRole
  );
  const tutorialActive = Boolean(inCockpit && gameState?.aiEnabled && tutorialMode);

  // Sync previewScenarioId with active room scenario when inside a room
  useEffect(() => {
    if (gameState?.scenarioId) {
      setPreviewScenarioId(gameState.scenarioId);
    }
  }, [gameState?.scenarioId]);

  // Auto-switch camera between Lobby diorama showcase ('external') and In-Flight ('cockpit')
  useEffect(() => {
    if (inCockpit) {
      setCameraPreset('cockpit');
    } else {
      setCameraPreset('external');
      setHoverSlotInfo(null);
      setSelectedDieId(null);
      setCoffeeDelta(0);
      setPartnerNarration(null);
    }
  }, [inCockpit]);

  // Track AI partner move narrations & learned tutorial concepts across state updates
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = gameState;

    if (!gameState || gameState.phase === 'lobby' || !gameState.yourRole) {
      if (!gameState) {
        setPartnerNarration(null);
      }
      return;
    }

    const myRole = gameState.yourRole;
    const partnerRole: Role = myRole === 'pilot' ? 'copilot' : 'pilot';

    // Reset narration if entering a brand new room or fresh game round 1 strategy
    if (
      !prev ||
      prev.roomCode !== gameState.roomCode ||
      (prev.phase === 'lobby' && gameState.phase === 'strategy') ||
      (gameState.round === 1 && gameState.phase === 'strategy' && prev.round > 1)
    ) {
      setPartnerNarration(null);
    }

    // Detect partner move & narrate it in plain Chinese
    if (prev && prev.roomCode === gameState.roomCode && prev.phase === 'placement') {
      const prevPartnerUsed = prev.dice[partnerRole].filter((d) => d.used).length;
      const nextPartnerUsed = gameState.dice[partnerRole].filter((d) => d.used).length;
      const partnerJustMoved =
        nextPartnerUsed > prevPartnerUsed ||
        (prev.currentTurn === partnerRole &&
          (gameState.round > prev.round ||
            gameState.phase === 'won' ||
            gameState.phase === 'lost'));

      if (partnerJustMoved) {
        const narration = explainActionZh(prev, gameState, partnerRole);
        if (narration) {
          setPartnerNarration(narration);
        }
      } else if (
        gameState.phase === 'strategy' &&
        prev.phase === 'placement' &&
        prev.currentTurn === myRole
      ) {
        setPartnerNarration(null);
      }
    }

    // Track 6 core tutorial concepts automatically as they happen in flight
    if (gameState.aiEnabled && tutorialMode) {
      setLearnedConcepts((current) => {
        const next = new Set(current);
        if (gameState.phase === 'placement') {
          next.add('strategy_silence');
        }
        if (gameState.slots.axis_pilot || gameState.slots.axis_copilot) {
          next.add('axis');
        }
        if (
          gameState.slots.radio_pilot ||
          gameState.slots.radio_copilot_1 ||
          gameState.slots.radio_copilot_2
        ) {
          next.add('radio');
        }
        if (gameState.slots.engine_pilot || gameState.slots.engine_copilot) {
          next.add('engine');
        }
        if (
          gameState.gears.some(Boolean) ||
          gameState.flaps.some(Boolean) ||
          gameState.brakes.some(Boolean)
        ) {
          next.add('systems');
        }
        if (
          gameState.coffeeTokens > 0 ||
          gameState.slots.coffee_1 ||
          gameState.slots.coffee_2 ||
          gameState.slots.coffee_3 ||
          gameState.round >= 7 ||
          gameState.phase === 'won' ||
          gameState.phase === 'lost'
        ) {
          next.add('coffee_landing');
        }
        return next.size === current.size ? current : next;
      });

      if (
        gameState.round >= 2 ||
        gameState.phase === 'won' ||
        gameState.phase === 'lost'
      ) {
        try {
          localStorage.setItem(TUTORIAL_COMPLETED_KEY, '1');
        } catch {
          // ignore storage errors
        }
      }
    }
  }, [gameState, tutorialMode]);

  // Unlock Web Audio on first user interaction anywhere so sounds & ambience always play cleanly
  useEffect(() => {
    const unlockOnce = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      soundEngine.setAmbience({
        active: false,
        cameraPreset: 'cockpit',
        altitude: 6000,
        axis: 0,
        speed: null,
        wind: 0,
      });
    };
  }, []);

  // Active weather: synced authoritative room weather once in a room, otherwise Lobby live preview weather
  const activeWeather: WeatherType = gameState?.weather ?? previewWeather;

  // Sync continuous weather + cabin / external twin-turbofan ambient bed
  useEffect(() => {
    const isEnded = Boolean(gameState && (gameState.phase === 'won' || gameState.phase === 'lost'));
    soundEngine.setAmbience({
      active: !isEnded,
      rainOnly: !inCockpit,
      cameraPreset,
      altitude: gameState?.altitude ?? 6000,
      axis: gameState?.axis ?? 0,
      speed: gameState?.lastSpeed ?? null,
      wind: gameState?.currentWind ?? 0,
      weather: activeWeather,
    });
  }, [
    inCockpit,
    gameState?.phase,
    gameState?.altitude,
    gameState?.axis,
    gameState?.lastSpeed,
    gameState?.currentWind,
    cameraPreset,
    activeWeather,
  ]);

  const handlePreviewScenarioChange = useCallback((scenarioId: string) => {
    setPreviewScenarioId(scenarioId);
    setPreviewWeather(pickRandomWeather(scenarioId));
  }, []);

  const handleCyclePreviewWeather = useCallback(() => {
    soundEngine.playUiTick();
    setPreviewWeather((prev) => {
      const idx = WEATHER_CYCLE_ORDER.indexOf(prev);
      return WEATHER_CYCLE_ORDER[(idx + 1) % WEATHER_CYCLE_ORDER.length];
    });
  }, []);

  const handleThunder = useCallback(() => {
    soundEngine.playThunder();
  }, []);

  const handleChangeCameraPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset((prev) => {
      if (prev !== preset) {
        soundEngine.playCameraSwitch(preset);
      }
      return preset;
    });
  }, []);

  // Flight-sim keyboard shortcuts: 1/2/3/4 switch 3D camera presets, Esc deselects die
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '1') handleChangeCameraPreset('cockpit');
      else if (e.key === '2') handleChangeCameraPreset('console');
      else if (e.key === '3') handleChangeCameraPreset('windshield');
      else if (e.key === '4') handleChangeCameraPreset('external');
      else if (e.key === 'Escape' && inCockpit) {
        setSelectedDieId(null);
        setCoffeeDelta(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inCockpit, handleChangeCameraPreset]);

  const selectedDie = useMemo(() => {
    if (!gameState || !yourRole || !selectedDieId) return null;
    return gameState.dice[yourRole].find((d) => d.id === selectedDieId && !d.used) ?? null;
  }, [gameState, yourRole, selectedDieId]);

  // Clear die selection when die is used, round changes, or phase leaves placement
  useEffect(() => {
    if (!selectedDie || !gameState || gameState.phase !== 'placement') {
      setSelectedDieId(null);
      setCoffeeDelta(0);
    }
  }, [selectedDie, gameState?.phase, gameState?.round]);

  // Clamp coffeeDelta when coffeeTokens drop
  useEffect(() => {
    if (gameState && Math.abs(coffeeDelta) > gameState.coffeeTokens) {
      setCoffeeDelta(0);
    }
  }, [coffeeDelta, gameState?.coffeeTokens]);

  const legalPlacements = useMemo<LegalPlacement[]>(() => {
    if (!gameState || !yourRole || !isMyTurn || !selectedDie) return [];
    return getLegalPlacements(gameState, yourRole, selectedDie.id, coffeeDelta);
  }, [gameState, yourRole, isMyTurn, selectedDie, coffeeDelta]);

  const legalSlots = useMemo<SlotId[]>(
    () => legalPlacements.map((lp) => lp.slotId),
    [legalPlacements]
  );

  // Active 6-station Cockpit Instrument Tour highlight area
  const tutorialHighlightArea: TutorialHighlightArea | null =
    tutorialActive && tourActive
      ? (TOUR_STATIONS[Math.max(0, Math.min(TOUR_STATIONS.length - 1, tourStep))]?.area ?? null)
      : null;

  // Live tutorial recommendation (Solo AI tutorial mode + post-tour + your turn only)
  const tutorialRecommendation = useMemo<TutorialRecommendation | null>(() => {
    if (!tutorialActive || tourActive || !gameState || !yourRole || !isMyTurn) return null;
    return getTutorialRecommendation(gameState, yourRole);
  }, [tutorialActive, tourActive, gameState, yourRole, isMyTurn]);

  // Live 6-item Safe Landing Checklist (available in both Solo & 2P Online!)
  const landingChecklist = useMemo<LandingChecklistItem[]>(() => {
    if (!gameState || gameState.phase === 'lobby') return [];
    return getLandingChecklist(gameState);
  }, [gameState]);

  const handleStartTutorial = useCallback(
    (playerName: string) => {
      setTutorialMode(true);
      setTourActive(!tourCompletedInSession);
      setTourStep(0);
      setLearnedConcepts(new Set());
      setPartnerNarration(null);
      setPreviewScenarioId('yul');
      socket.createRoom({
        playerName,
        role: 'pilot',
        scenarioId: 'yul',
        vsAI: true,
        autoStart: true,
      });
    },
    [socket, tourCompletedInSession]
  );

  const handleCompleteTour = useCallback(() => {
    setTourActive(false);
    setTourCompletedInSession(true);
  }, []);

  const handleReopenTour = useCallback(() => {
    setTourStep(0);
    setTourActive(true);
    setCameraPreset('cockpit');
  }, []);

  const handleCreateRoom = useCallback(
    (args: {
      playerName: string;
      role: Role;
      scenarioId: string;
      vsAI?: boolean;
      autoStart?: boolean;
    }) => {
      setTutorialMode(false);
      setPartnerNarration(null);
      socket.createRoom(args);
    },
    [socket]
  );

  const handleJoinRoom = useCallback(
    (args: { roomCode: string; playerName: string; preferredRole?: Role }) => {
      setTutorialMode(false);
      setPartnerNarration(null);
      socket.joinRoom(args);
    },
    [socket]
  );

  const handleToggleTutorial = useCallback(() => {
    setTutorialMode((prev) => !prev);
  }, []);

  const handleChangeQuality = useCallback((preset: QualityPreset) => {
    setQualityPreset(preset);
    setPerfInfo((prev) => (prev ? { ...prev, quality: preset } : prev));
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, preset);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handlePerfInfo = useCallback((info: PerfInfo) => {
    setPerfInfo((prev) => {
      if (
        prev &&
        prev.quality === info.quality &&
        prev.rendererName === info.rendererName &&
        Math.abs(prev.fps - info.fps) < 2
      ) {
        return prev;
      }
      return info;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = soundEngine.toggleMute();
    setMuted(next);
  }, []);

  const handleSelectDie = useCallback(
    (dieId: string) => {
      if (!gameState || !yourRole || !isMyTurn) return;
      const target = gameState.dice[yourRole].find((d) => d.id === dieId && !d.used);
      if (!target) return;
      soundEngine.playDieSelect();
      setSelectedDieId((prev) => (prev === dieId ? null : dieId));
      setCoffeeDelta(0);
      setCameraPreset((prev) => (prev === 'external' ? 'cockpit' : prev));
    },
    [gameState, yourRole, isMyTurn]
  );

  const handleApplyRecommendation = useCallback(
    (dieId: string, recCoffeeDelta: number) => {
      if (!gameState || !yourRole || !isMyTurn) return;
      const target = gameState.dice[yourRole].find((d) => d.id === dieId && !d.used);
      if (!target) return;
      soundEngine.playDieSelect();
      setSelectedDieId(dieId);
      setCameraPreset((prev) => (prev === 'external' ? 'cockpit' : prev));
      const clampedDelta =
        Math.abs(recCoffeeDelta) <= gameState.coffeeTokens &&
        target.value + recCoffeeDelta >= 1 &&
        target.value + recCoffeeDelta <= 6
          ? recCoffeeDelta
          : 0;
      setCoffeeDelta(clampedDelta);
    },
    [gameState, yourRole, isMyTurn]
  );

  const handleAdjustCoffee = useCallback(
    (step: -1 | 1) => {
      if (!gameState || !selectedDie || !isMyTurn) return;
      const nextDelta = coffeeDelta + step;
      const nextVal = selectedDie.value + nextDelta;
      if (nextVal < 1 || nextVal > 6) return;
      if (Math.abs(nextDelta) > gameState.coffeeTokens) return;
      soundEngine.playCoffeeAdjust(step);
      setCoffeeDelta(nextDelta);
    },
    [gameState, selectedDie, isMyTurn, coffeeDelta]
  );

  const handleClickSlot = useCallback(
    (slotId: SlotId) => {
      if (!selectedDie || !legalSlots.includes(slotId)) return;
      socket.placeDie(selectedDie.id, slotId, coffeeDelta);
      setSelectedDieId(null);
      setCoffeeDelta(0);
      setHoverSlotInfo(null);
    },
    [selectedDie, legalSlots, socket, coffeeDelta]
  );

  const handleClickReroll = useCallback(() => {
    if (!gameState) return;
    const canReroll =
      gameState.phase === 'placement' &&
      gameState.rerollTokens > 0 &&
      (gameState.dice.pilot.some((d) => !d.used) || gameState.dice.copilot.some((d) => !d.used));
    if (!canReroll) return;
    socket.initiateReroll();
  }, [gameState, socket]);

  // Guard hover updates so React NEVER re-renders on sub-4px pointer jitter
  const handleHoverSlot = useCallback(
    (info: HoverSlotInfo | null) => {
      if (!inCockpit) {
        setHoverSlotInfo((prev) => (prev === null ? prev : null));
        return;
      }
      setHoverSlotInfo((prev) => {
        if (info === null) {
          return prev === null ? prev : null;
        }
        if (
          prev !== null &&
          prev.slotId === info.slotId &&
          Math.abs(prev.screenX - info.screenX) <= 4 &&
          Math.abs(prev.screenY - info.screenY) <= 4
        ) {
          return prev;
        }
        return info;
      });
    },
    [inCockpit]
  );

  const handleLeaveRoom = useCallback(() => {
    setTutorialMode(false);
    setTourActive(false);
    setPartnerNarration(null);
    socket.leaveRoom();
  }, [socket]);

  // Reflect actual active quality (including software-GPU auto-start or adaptive stepdown)
  const activeQuality: QualityPreset = perfInfo?.quality ?? qualityPreset ?? 'balanced';

  return (
    <>
      {/* Persistent Full-Bleed 100vw x 100vh Three.js 3D Airliner Flight Deck */}
      <CockpitViewport
        gameState={gameState}
        previewScenarioId={previewScenarioId}
        weather={activeWeather}
        selectedDieId={selectedDie?.id ?? null}
        coffeeDelta={coffeeDelta}
        legalSlots={legalSlots}
        recommendedDieId={tutorialRecommendation?.dieId ?? null}
        recommendedSlotId={tutorialRecommendation?.slotId ?? null}
        tutorialHighlightArea={tutorialHighlightArea}
        cameraPreset={cameraPreset}
        qualityPreset={qualityPreset}
        lastSoundCue={socket.lastSoundCue}
        onSelectDie={handleSelectDie}
        onClickSlot={handleClickSlot}
        onHoverSlot={handleHoverSlot}
        onClickReroll={handleClickReroll}
        onPerfInfo={handlePerfInfo}
        onThunder={handleThunder}
      />

      {socket.errorMessage && (
        <div className="toast-banner" role="alert" data-testid="error-toast">
          <AlertCircle size={16} />
          <span>{socket.errorMessage}</span>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={socket.clearError}
            style={{ padding: '2px 5px', border: 'none', color: '#fecaca' }}
            aria-label="关闭提示"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {inCockpit && gameState ? (
        <CockpitScreen
          state={gameState}
          transportMode={socket.transportMode}
          selectedDieId={selectedDie?.id ?? null}
          coffeeDelta={coffeeDelta}
          legalPlacements={legalPlacements}
          hoverSlotInfo={hoverSlotInfo}
          cameraPreset={cameraPreset}
          qualityPreset={activeQuality}
          perfInfo={perfInfo}
          tutorialActive={tutorialActive}
          tourActive={tourActive}
          tourStep={tourStep}
          tutorialRecommendation={tutorialRecommendation}
          landingChecklist={landingChecklist}
          partnerNarration={partnerNarration}
          learnedConcepts={learnedConcepts}
          muted={muted}
          onSelectDie={handleSelectDie}
          onApplyRecommendation={handleApplyRecommendation}
          onAdjustCoffee={handleAdjustCoffee}
          onChangeCameraPreset={handleChangeCameraPreset}
          onChangeQualityPreset={handleChangeQuality}
          onTourStepChange={setTourStep}
          onCompleteTour={handleCompleteTour}
          onReopenTour={handleReopenTour}
          onToggleTutorial={handleToggleTutorial}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setShowRules(true)}
          onSendChat={socket.sendChat}
          onReadyRoll={socket.readyRoll}
          onInitiateReroll={handleClickReroll}
          onConfirmReroll={socket.confirmReroll}
          onRematch={socket.rematch}
          onLeaveRoom={handleLeaveRoom}
        />
      ) : (
        <LobbyScreen
          status={socket.status}
          statusDetailZh={socket.statusDetailZh}
          transportMode={socket.transportMode}
          gameState={gameState}
          previewScenarioId={previewScenarioId}
          previewWeather={activeWeather}
          onPreviewScenarioChange={handlePreviewScenarioChange}
          onCyclePreviewWeather={handleCyclePreviewWeather}
          cameraPreset={cameraPreset}
          onChangeCameraPreset={handleChangeCameraPreset}
          qualityPreset={activeQuality}
          perfInfo={perfInfo}
          onChangeQualityPreset={handleChangeQuality}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setShowRules(true)}
          onCreateRoom={handleCreateRoom}
          onStartTutorial={handleStartTutorial}
          onJoinRoom={handleJoinRoom}
          onSelectRole={socket.selectRole}
          onSelectScenario={socket.selectScenario}
          onToggleAI={socket.toggleAI}
          onStartGame={socket.startGame}
          onSendChat={socket.sendChat}
          onLeaveRoom={handleLeaveRoom}
        />
      )}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
    </>
  );
};

export default App;
