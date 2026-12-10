import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { DEFAULT_SCENARIO_ID } from '../../shared/airports';
import { getLegalPlacements } from '../../shared/engine';
import type { LegalPlacement, Role, SlotId } from '../../shared/types';
import { soundEngine } from './audio/soundEngine';
import { CockpitScreen } from './components/CockpitScreen';
import { CockpitViewport } from './components/CockpitViewport';
import { LobbyScreen } from './components/LobbyScreen';
import { RulesModal } from './components/Modals';
import { useGameSocket } from './hooks/useGameSocket';
import type { CameraPreset, HoverSlotInfo } from './three/CockpitScene';

export const App: React.FC = () => {
  const socket = useGameSocket();
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [showRules, setShowRules] = useState<boolean>(false);

  const [previewScenarioId, setPreviewScenarioId] = useState<string>(DEFAULT_SCENARIO_ID);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('cockpit');
  const [selectedDieId, setSelectedDieId] = useState<string | null>(null);
  const [coffeeDelta, setCoffeeDelta] = useState<number>(0);
  const [hoverSlotInfo, setHoverSlotInfo] = useState<HoverSlotInfo | null>(null);

  const gameState = socket.gameState;
  const inCockpit = Boolean(gameState && gameState.phase !== 'lobby');
  const yourRole: Role | null = gameState?.yourRole ?? null;
  const isMyTurn = Boolean(
    gameState && yourRole && gameState.phase === 'placement' && gameState.currentTurn === yourRole
  );

  // Sync previewScenarioId with active room scenario when inside a room
  useEffect(() => {
    if (gameState?.scenarioId) {
      setPreviewScenarioId(gameState.scenarioId);
    }
  }, [gameState?.scenarioId]);

  // Reset camera to panoramic cockpit view when launching into flight
  useEffect(() => {
    if (inCockpit) {
      setCameraPreset('cockpit');
    } else {
      setHoverSlotInfo(null);
      setSelectedDieId(null);
      setCoffeeDelta(0);
    }
  }, [inCockpit]);

  // Flight-sim keyboard shortcuts: 1/2/3 switch 3D camera presets, Esc deselects die
  useEffect(() => {
    if (!inCockpit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '1') setCameraPreset('cockpit');
      else if (e.key === '2') setCameraPreset('console');
      else if (e.key === '3') setCameraPreset('windshield');
      else if (e.key === 'Escape') {
        setSelectedDieId(null);
        setCoffeeDelta(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inCockpit]);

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

  const handleToggleMute = useCallback(() => {
    const next = soundEngine.toggleMute();
    setMuted(next);
  }, []);

  const handleSelectDie = useCallback(
    (dieId: string) => {
      if (!gameState || !yourRole || !isMyTurn) return;
      const target = gameState.dice[yourRole].find((d) => d.id === dieId && !d.used);
      if (!target) return;
      soundEngine.playUiTick();
      setSelectedDieId((prev) => (prev === dieId ? null : dieId));
      setCoffeeDelta(0);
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
      soundEngine.playUiTick();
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

  const handleHoverSlot = useCallback(
    (info: HoverSlotInfo | null) => {
      if (!inCockpit) {
        setHoverSlotInfo(null);
        return;
      }
      setHoverSlotInfo(info);
    },
    [inCockpit]
  );

  return (
    <>
      {/* Persistent Full-Bleed 100vw x 100vh Three.js 3D Airliner Flight Deck */}
      <CockpitViewport
        gameState={gameState}
        previewScenarioId={previewScenarioId}
        selectedDieId={selectedDie?.id ?? null}
        coffeeDelta={coffeeDelta}
        legalSlots={legalSlots}
        cameraPreset={cameraPreset}
        lastSoundCue={socket.lastSoundCue}
        onSelectDie={handleSelectDie}
        onClickSlot={handleClickSlot}
        onHoverSlot={handleHoverSlot}
        onClickReroll={handleClickReroll}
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
          selectedDieId={selectedDie?.id ?? null}
          coffeeDelta={coffeeDelta}
          legalPlacements={legalPlacements}
          hoverSlotInfo={hoverSlotInfo}
          cameraPreset={cameraPreset}
          muted={muted}
          onSelectDie={handleSelectDie}
          onAdjustCoffee={handleAdjustCoffee}
          onChangeCameraPreset={setCameraPreset}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setShowRules(true)}
          onSendChat={socket.sendChat}
          onReadyRoll={socket.readyRoll}
          onInitiateReroll={handleClickReroll}
          onConfirmReroll={socket.confirmReroll}
          onRematch={socket.rematch}
          onLeaveRoom={socket.leaveRoom}
        />
      ) : (
        <LobbyScreen
          status={socket.status}
          gameState={gameState}
          previewScenarioId={previewScenarioId}
          onPreviewScenarioChange={setPreviewScenarioId}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenRules={() => setShowRules(true)}
          onCreateRoom={socket.createRoom}
          onJoinRoom={socket.joinRoom}
          onSelectRole={socket.selectRole}
          onSelectScenario={socket.selectScenario}
          onToggleAI={socket.toggleAI}
          onStartGame={socket.startGame}
          onSendChat={socket.sendChat}
          onLeaveRoom={socket.leaveRoom}
        />
      )}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
    </>
  );
};

export default App;
