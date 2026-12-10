import React, { useEffect, useRef, useState } from 'react';
import type { ClientGameState, SlotId, WeatherType } from '../../../shared/types';
import type { SoundCueEvent } from '../hooks/useGameSocket';
import {
  CockpitScene,
  type CameraPreset,
  type HoverSlotInfo,
  type QualityPreset,
} from '../three/CockpitScene';
import type { TutorialHighlightArea } from './TutorialCoach';

export interface PerfInfo {
  fps: number;
  quality: QualityPreset;
  rendererName: string;
}

interface CockpitViewportProps {
  gameState: ClientGameState | null;
  previewScenarioId: string;
  weather: WeatherType;
  selectedDieId: string | null;
  coffeeDelta: number;
  legalSlots: SlotId[];
  recommendedDieId?: string | null;
  recommendedSlotId?: SlotId | null;
  tutorialHighlightArea?: TutorialHighlightArea | null;
  cameraPreset: CameraPreset;
  qualityPreset: QualityPreset | null;
  lastSoundCue: SoundCueEvent | null;
  onSelectDie: (dieId: string) => void;
  onClickSlot: (slotId: SlotId) => void;
  onHoverSlot: (info: HoverSlotInfo | null) => void;
  onClickReroll: () => void;
  onPerfInfo?: (info: PerfInfo) => void;
  onThunder?: () => void;
}

const CockpitViewportInner: React.FC<CockpitViewportProps> = ({
  gameState,
  previewScenarioId,
  weather,
  selectedDieId,
  coffeeDelta,
  legalSlots,
  recommendedDieId = null,
  recommendedSlotId = null,
  tutorialHighlightArea = null,
  cameraPreset,
  qualityPreset,
  lastSoundCue,
  onSelectDie,
  onClickSlot,
  onHoverSlot,
  onClickReroll,
  onPerfInfo,
  onThunder,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CockpitScene | null>(null);
  const initialQualityRef = useRef<QualityPreset | null>(qualityPreset);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Keep latest callbacks in refs so CockpitScene mounts once and never recreates WebGL context
  const callbacksRef = useRef({
    onSelectDie,
    onClickSlot,
    onHoverSlot,
    onClickReroll,
    onPerfInfo,
    onThunder,
  });
  callbacksRef.current = {
    onSelectDie,
    onClickSlot,
    onHoverSlot,
    onClickReroll,
    onPerfInfo,
    onThunder,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let instance: CockpitScene | null = null;
    try {
      instance = new CockpitScene(el, {
        onSelectDie: (dieId) => callbacksRef.current.onSelectDie(dieId),
        onClickSlot: (slotId) => callbacksRef.current.onClickSlot(slotId),
        onHoverSlot: (info) => callbacksRef.current.onHoverSlot(info),
        onClickReroll: () => callbacksRef.current.onClickReroll(),
        onPerfInfo: (info) => callbacksRef.current.onPerfInfo?.(info),
        onThunder: () => callbacksRef.current.onThunder?.(),
      });
      if (initialQualityRef.current !== null) {
        instance.setQuality(initialQualityRef.current);
      }
      sceneRef.current = instance;
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : '3D WebGL 驾驶舱初始化失败');
    }

    return () => {
      if (instance) {
        instance.dispose();
      }
      sceneRef.current = null;
    };
  }, []);

  // Push latest view state to the 3D scene
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.updateState({
      gameState,
      previewScenarioId,
      weather,
      selectedDieId,
      coffeeDelta,
      legalSlots,
      recommendedDieId,
      recommendedSlotId,
      tutorialHighlightArea,
    });
  }, [
    gameState,
    previewScenarioId,
    weather,
    selectedDieId,
    coffeeDelta,
    legalSlots,
    recommendedDieId,
    recommendedSlotId,
    tutorialHighlightArea,
  ]);

  // Update camera preset
  useEffect(() => {
    sceneRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  // Update quality preset when user explicitly selected/persisted one
  useEffect(() => {
    if (qualityPreset !== null) {
      sceneRef.current?.setQuality(qualityPreset);
    }
  }, [qualityPreset]);

  // Trigger visual cues synced with game sound cues
  useEffect(() => {
    if (!lastSoundCue) return;
    sceneRef.current?.triggerCue(lastSoundCue.cue);
  }, [lastSoundCue]);

  return (
    <div
      ref={containerRef}
      className="cockpit-3d-viewport"
      data-testid="cockpit-3d-viewport"
      aria-label="3D 驾驶舱实时视口"
    >
      {webglError && (
        <div className="webgl-fallback-banner">
          3D 渲染暂不可用（{webglError}），您仍可使用界面控件继续操作。
        </div>
      )}
    </div>
  );
};

export const CockpitViewport = React.memo(CockpitViewportInner);
