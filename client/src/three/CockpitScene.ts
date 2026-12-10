import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { DEFAULT_SCENARIO_ID, getScenarioById } from '../../../shared/airports';
import type { ClientGameState, Role, SlotId, SoundCue, WeatherType } from '../../../shared/types';
import { Aircraft3D } from './aircraft3d';
import { CockpitMesh, type TutorialHighlightArea } from './cockpitMesh';
import { CrewManager } from './crew3d';
import { DiceManager } from './dice3d';
import { CockpitTextureBank } from './textures';
import { WorldEnvironment } from './worldEnv';

export type CameraPreset = 'cockpit' | 'console' | 'windshield' | 'external';
export type QualityPreset = 'fast' | 'balanced' | 'high';
export type { TutorialHighlightArea };

export interface HoverSlotInfo {
  slotId: SlotId;
  screenX: number;
  screenY: number;
}

export interface PerfInfo {
  fps: number;
  quality: QualityPreset;
  rendererName: string;
}

export interface CockpitSceneCallbacks {
  onSelectDie?: (dieId: string) => void;
  onClickSlot?: (slotId: SlotId) => void;
  onHoverSlot?: (info: HoverSlotInfo | null) => void;
  onClickReroll?: () => void;
  onPerfInfo?: (info: PerfInfo) => void;
  onThunder?: () => void;
}

export interface CockpitSceneViewState {
  gameState: ClientGameState | null;
  previewScenarioId?: string;
  weather?: WeatherType;
  selectedDieId: string | null;
  coffeeDelta: number;
  legalSlots: SlotId[];
  recommendedDieId?: string | null;
  recommendedSlotId?: SlotId | null;
  tutorialHighlightArea?: TutorialHighlightArea | null;
}

const WHITE_COLOR = new THREE.Color('#ffffff');
const SKY_TINT_COLOR = new THREE.Color('#7da8cc');

const CockpitGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uDangerPulse: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uDangerPulse;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Subtle aviation cinema split-tone (cool slate shadows, warm golden-amber highlights)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 coolShadow = vec3(0.94, 0.98, 1.04);
      vec3 warmHigh = vec3(1.03, 1.00, 0.96);
      col *= mix(coolShadow, warmHigh, smoothstep(0.15, 0.82, luma));

      // Gentle contrast S-curve crispness
      col = mix(col, smoothstep(0.0, 1.0, col), 0.10);

      // Restrained optical cockpit vignette
      vec2 centered = vUv * 2.0 - 1.0;
      float r2 = dot(centered, centered);
      float vig = clamp(1.0 - r2 * 0.20, 0.70, 1.0);
      col *= vig;

      // Dynamic Master Warning crimson edge pulse when |axis| >= 2 or crashed
      if (uDangerPulse > 0.005) {
        float edge = smoothstep(0.45, 1.38, r2);
        col = mix(col, vec3(0.85, 0.08, 0.06), edge * uDangerPulse * 0.42);
      }

      // Sub-LSB dither to eliminate 8-bit sky gradient banding
      float dither = (hash12(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
      col += dither;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

export class CockpitScene {
  private readonly container: HTMLElement;
  private readonly callbacks: CockpitSceneCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;

  private scene: THREE.Scene | null = null;
  private sceneFog: THREE.FogExp2 | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private textures: CockpitTextureBank | null = null;
  private world: WorldEnvironment | null = null;
  private cockpit: CockpitMesh | null = null;
  private dice: DiceManager | null = null;
  private crew: CrewManager | null = null;
  private aircraft: Aircraft3D | null = null;

  // Dynamic cockpit lighting rig
  private sunKeyLight: THREE.DirectionalLight | null = null;
  private skyFillLight: THREE.HemisphereLight | null = null;
  private overheadDeckLight: THREE.PointLight | null = null;
  private emergencyLight: THREE.PointLight | null = null;

  // Quality & adaptive FPS telemetry
  private quality: QualityPreset = 'balanced';
  private rendererName = 'WebGL';
  private isSoftwareGpu = false;
  private isIntegratedGpu = false;
  private perfFrameCount = 0;
  private perfLastReportTime = 0;
  private lowFpsStreak = 0;
  private shadowDirtyUntil = 1.5;

  // State & camera animation
  private viewState: CockpitSceneViewState = {
    gameState: null,
    previewScenarioId: DEFAULT_SCENARIO_ID,
    selectedDieId: null,
    coffeeDelta: 0,
    legalSlots: [],
  };
  private cameraPreset: CameraPreset = 'cockpit';
  private activeScenarioId = '';

  private readonly camPos = new THREE.Vector3(-0.22, 1.72, 2.86);
  private readonly camTarget = new THREE.Vector3(0.24, 0.68, -1.8);
  private readonly desiredCamPos = new THREE.Vector3(-0.22, 1.72, 2.86);
  private readonly desiredCamTarget = new THREE.Vector3(0.24, 0.68, -1.8);
  private currentFov = 48;
  private desiredFov = 48;

  // 3rd-person External Expansive Regional World / Airliner Chase Camera drag-orbit state
  private desiredExternalYaw = 0.42;
  private desiredExternalPitch = 0.28;
  private desiredExternalDist = 96.0;
  private currentExternalYaw = 0.42;
  private currentExternalPitch = 0.28;
  private currentExternalDist = 96.0;
  private lastWasLobby = true;
  private isDraggingOrbit = false;
  private dragLastX = 0;
  private dragLastY = 0;

  // Mouse parallax & camera tactile impulse
  private pointerNdcX = 0;
  private pointerNdcY = 0;
  private smoothPointerX = 0;
  private smoothPointerY = 0;
  private shakeIntensity = 0;
  private impulseY = 0;
  private impulseZ = 0;
  private dangerLevel = 0;

  // Throttled raycasting & hover state (max 30Hz inside rAF!)
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerVec = new THREE.Vector2();
  private hoveredSlotId: SlotId | null = null;
  private hoveredDieId: string | null = null;
  private hoveredReroll = false;
  private pointerDownPos: { x: number; y: number } | null = null;
  private pendingClientX = 0;
  private pendingClientY = 0;
  private pointerDirty = false;
  private lastRaycastTime = 0;
  private lastEmittedHoverX = -9999;
  private lastEmittedHoverY = -9999;

  // Loop & lifecycle
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsed = 0;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: CockpitSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.initWebGL();
  }

  private detectGpuTier(renderer: THREE.WebGLRenderer): void {
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = dbg
        ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
        : String(gl.getParameter(gl.RENDERER) ?? '');
      this.rendererName = raw.trim() || 'WebGL';
    } catch {
      this.rendererName = 'WebGL';
    }

    const lower = this.rendererName.toLowerCase();
    this.isSoftwareGpu =
      /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic render/.test(lower);
    this.isIntegratedGpu =
      !this.isSoftwareGpu && /intel.*(uhd|hd graphics|iris|graphics)/.test(lower);

    if (this.isSoftwareGpu) {
      this.quality = 'fast';
    } else {
      this.quality = 'balanced';
    }
  }

  private getMaxDprForQuality(preset: QualityPreset): number {
    // Keep HiDPI sharpness crisp across ALL quality tiers so avionics displays & sloped text NEVER blur!
    if (preset === 'fast') return 1.5;
    if (preset === 'high') return 2.0;
    return 1.75;
  }

  private shouldUseComposer(preset: QualityPreset): boolean {
    if (preset === 'fast') return false;
    if (preset === 'balanced' && (this.isSoftwareGpu || this.isIntegratedGpu)) return false;
    return true;
  }

  private initWebGL(): void {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      this.renderFallbackNotice();
      return;
    }

    this.detectGpuTier(renderer);

    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 800);

    const dpr = Math.min(window.devicePixelRatio || 1, this.getMaxDprForQuality(this.quality));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    // Restrained filmic exposure (0.96) preserves punchy sunlight/shadow contrast without washing out
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = this.quality !== 'fast';
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    this.container.appendChild(canvas);
    this.renderer = renderer;

    // Scene, Restrained Nocturnal Gallery Fog & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040814');
    this.sceneFog = new THREE.FogExp2('#071022', 0.0034);
    scene.fog = this.sceneFog;
    scene.environmentIntensity = 1.1;
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.08, 920);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camTarget);
    this.camera = camera;

    // Textures & Subsystems (16x anisotropic filtering keeps 40-deg sloped cockpit labels & MIP displays razor-sharp!)
    const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    this.textures = new CockpitTextureBank(maxAniso);
    this.world = new WorldEnvironment(this.textures, () => this.callbacks.onThunder?.());
    this.cockpit = new CockpitMesh(this.textures);
    this.dice = new DiceManager(this.textures, this.cockpit);
    this.crew = new CrewManager(this.cockpit, this.dice);
    this.aircraft = new Aircraft3D(this.textures);

    scene.add(this.world.root);
    scene.add(this.cockpit.root);
    scene.add(this.dice.root);
    scene.add(this.crew.root);
    scene.add(this.aircraft.root);

    // Dramatic Raking Sunlight & Restrained Cabin Fill Lighting Rig
    this.setupLighting(scene);

    // PMREM Sky IBL Generator (captures real photographic panoramic sky reflections for PBR metals/aircraft/glass/dice)
    try {
      this.pmremGenerator = new THREE.PMREMGenerator(renderer);
      this.pmremGenerator.compileEquirectangularShader();
      this.textures.onSkyPanoramaLoaded(() => {
        if (!this.disposed) {
          this.refreshSkyIBL(this.activeScenarioId || DEFAULT_SCENARIO_ID, true);
        }
      });
    } catch {
      this.pmremGenerator = null;
    }

    // Apply initial quality tier (shadow map size, half-res bloom composer vs direct forward render, sky octaves)
    this.applyQualityPipeline(width, height);

    // Initial sync with default scenario
    this.applyStateToSubsystems();

    // Pointer Events, Wheel Zoom (for external airliner view) & ResizeObserver
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', this.handleWindowResize);

    // Start 60fps render loop
    const now = performance.now();
    this.lastFrameTime = now;
    this.perfLastReportTime = now;
    this.rafId = requestAnimationFrame(this.animate);
  }

  private renderFallbackNotice(): void {
    const notice = document.createElement('div');
    notice.style.cssText =
      'width:100%;height:100%;display:flex;align-items:center;justify-content:center;' +
      'background:radial-gradient(circle at 50% 35%, #12233b 0%, #070b14 100%);' +
      'color:#cbd5e1;font-family:system-ui,sans-serif;font-size:14px;letter-spacing:0.06em;';
    notice.textContent = '3D FLIGHT DECK · WEBGL UNAVAILABLE (HUD ACTIVE)';
    this.container.appendChild(notice);
  }

  private setupLighting(scene: THREE.Scene): void {
    // Restrained cool-sky / dark-cabin hemisphere fill so shadows & recessed crevices retain dramatic depth!
    this.skyFillLight = new THREE.HemisphereLight('#7da8cc', '#18202c', 0.54);
    scene.add(this.skyFillLight);

    // Oblique grazing key sunlight streaming through the windshield — rakes across beveled panels, switches, crew & dice!
    const sunKey = new THREE.DirectionalLight('#f4d8bc', 2.65);
    sunKey.position.set(-1.95, 2.85, -4.3);
    sunKey.target.position.set(0, 0.1, -0.35);
    sunKey.castShadow = this.quality !== 'fast';
    const shadowRes = this.quality === 'high' ? 1024 : 512;
    sunKey.shadow.mapSize.set(shadowRes, shadowRes);
    sunKey.shadow.camera.near = 0.5;
    sunKey.shadow.camera.far = 14.0;
    sunKey.shadow.camera.left = -3.4;
    sunKey.shadow.camera.right = 3.4;
    sunKey.shadow.camera.top = 2.8;
    sunKey.shadow.camera.bottom = -2.4;
    sunKey.shadow.bias = -0.0005;
    sunKey.shadow.normalBias = 0.015;
    scene.add(sunKey, sunKey.target);
    this.sunKeyLight = sunKey;

    // Gentle warm overhead cabin reading lamp (keeps both Pilot & Co-Pilot wings + reaching 3D hands crisp while preserving shadow depth!)
    const overheadDeckLight = new THREE.PointLight('#f8ebd8', 1.08, 14, 1.3);
    overheadDeckLight.position.set(0, 2.55, 1.45);
    scene.add(overheadDeckLight);
    this.overheadDeckLight = overheadDeckLight;

    // Subtle Pilot left / Co-Pilot right rim fill
    const pilotAccent = new THREE.PointLight('#38bdf8', 0.55, 6.0, 1.6);
    pilotAccent.position.set(-2.4, 1.08, 0.15);
    scene.add(pilotAccent);

    const copilotAccent = new THREE.PointLight('#fb923c', 0.55, 6.0, 1.6);
    copilotAccent.position.set(2.4, 1.08, 0.15);
    scene.add(copilotAccent);

    // Emergency red strobe light (normally off; pulses dramatically on |axis| >= 2 or crash)
    this.emergencyLight = new THREE.PointLight('#ef4444', 0, 6.5, 1.5);
    this.emergencyLight.position.set(0, 1.75, -0.6);
    scene.add(this.emergencyLight);
  }

  private disposePostProcessing(): void {
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.composer = null;
    this.composerTarget = null;
    this.bloomPass = null;
    this.gradePass = null;
  }

  private setupPostProcessing(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number
  ): void {
    this.disposePostProcessing();
    if (!this.shouldUseComposer(this.quality)) return;

    try {
      const pixelRatio = renderer.getPixelRatio();
      const rtWidth = Math.max(1, Math.floor(width * pixelRatio));
      const rtHeight = Math.max(1, Math.floor(height * pixelRatio));
      const isWebGL2 = renderer.capabilities.isWebGL2;

      const rt = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
        type: THREE.HalfFloatType,
        samples: isWebGL2 ? 2 : 0,
      });
      this.composerTarget = rt;

      const composer = new EffectComposer(renderer, rt);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);

      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      const bloomW = Math.max(1, Math.floor(width * 0.5));
      const bloomH = Math.max(1, Math.floor(height * 0.5));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(bloomW, bloomH),
        0.22,
        0.36,
        1.45
      );
      composer.addPass(bloomPass);
      this.bloomPass = bloomPass;

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      const gradePass = new ShaderPass(CockpitGradeShader);
      composer.addPass(gradePass);
      this.gradePass = gradePass;

      this.composer = composer;
    } catch {
      this.disposePostProcessing();
    }
  }

  private applyQualityPipeline(width: number, height: number): void {
    if (!this.renderer || !this.scene || !this.camera) return;

    const dpr = Math.min(window.devicePixelRatio || 1, this.getMaxDprForQuality(this.quality));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);

    const shadowsEnabled = this.quality !== 'fast';
    this.renderer.shadowMap.enabled = shadowsEnabled;
    if (this.sunKeyLight) {
      this.sunKeyLight.castShadow = shadowsEnabled;
      const targetShadowSize = this.quality === 'high' ? 1024 : 512;
      if (this.sunKeyLight.shadow.mapSize.x !== targetShadowSize) {
        this.sunKeyLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
        if (this.sunKeyLight.shadow.map) {
          this.sunKeyLight.shadow.map.dispose();
          this.sunKeyLight.shadow.map = null;
        }
      }
    }
    this.markShadowsDirty(1.2);

    this.world?.setFastMode(this.quality === 'fast');
    this.setupPostProcessing(this.renderer, this.scene, this.camera, width, height);
  }

  public setQuality(preset: QualityPreset): void {
    this.lowFpsStreak = 0;
    if (this.quality === preset || this.disposed) return;
    this.quality = preset;

    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 800);
    this.applyQualityPipeline(width, height);
  }

  private markShadowsDirty(durationSec = 1.0): void {
    this.shadowDirtyUntil = Math.max(this.shadowDirtyUntil, this.elapsed + durationSec);
    if (this.renderer && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private refreshSkyIBL(scenarioId: string, force = false): void {
    if (!this.scene || !this.world || !this.pmremGenerator) return;
    if (!force && this.activeScenarioId === scenarioId && this.envRT) return;
    this.activeScenarioId = scenarioId;

    try {
      const nextEnv = this.world.captureSkyPMREM(this.pmremGenerator, scenarioId);
      const prev = this.envRT;
      this.envRT = nextEnv;
      this.scene.environment = nextEnv.texture;
      if (prev) prev.dispose();
    } catch {
      // Non-fatal: continue with direct lights
    }

    if (this.sunKeyLight) {
      this.sunKeyLight.color.copy(this.world.getSunColor()).lerp(WHITE_COLOR, 0.35);
    }
    if (this.skyFillLight) {
      // Keep interior flight deck & metallic airliner cleanly modeled against the deep midnight gallery void
      this.skyFillLight.color.copy(this.world.getHorizonColor()).lerp(SKY_TINT_COLOR, 0.72);
    }
  }

  private syncViewModeVisibility(): void {
    const isExternal = this.cameraPreset === 'external';
    if (this.cockpit) this.cockpit.root.visible = !isExternal;
    if (this.dice) this.dice.root.visible = !isExternal;
    if (this.crew) {
      this.crew.root.visible = !isExternal;
      this.crew.setSuppressSelfArms(this.cameraPreset === 'windshield');
    }
    if (this.aircraft) this.aircraft.root.visible = isExternal;
    this.world?.setExternalView(isExternal);

    // Balance warm-vs-cool gallery lighting: cooler restrained moonlight key outside so warm diorama floodlights & neon pop!
    if (this.sunKeyLight) {
      this.sunKeyLight.intensity = isExternal ? 1.25 : 2.55;
    }
    if (this.skyFillLight) {
      this.skyFillLight.intensity = isExternal ? 0.52 : 0.64;
    }
    if (this.overheadDeckLight) {
      this.overheadDeckLight.intensity = isExternal ? 0 : 1.08;
    }

    if (isExternal) {
      // Clear any active interior hover tooltip when switching to 3rd-person airliner view
      if (this.hoveredSlotId !== null) {
        this.hoveredSlotId = null;
        this.cockpit?.setHoveredSlot(null);
        this.callbacks.onHoverSlot?.(null);
      }
      if (this.hoveredDieId !== null) {
        this.hoveredDieId = null;
        this.dice?.setHoveredDie(null);
      }
      if (this.renderer) {
        this.renderer.domElement.style.cursor = this.isDraggingOrbit ? 'grabbing' : 'grab';
      }
    }
  }

  private applyStateToSubsystems(): void {
    const gs = this.viewState.gameState;
    const scenarioId =
      gs && gs.phase !== 'lobby'
        ? gs.scenarioId
        : this.viewState.previewScenarioId ?? gs?.scenarioId ?? DEFAULT_SCENARIO_ID;
    const scenario = getScenarioById(scenarioId);

    this.textures?.updateAvionicsDisplays(gs, scenario);
    this.world?.syncState(gs, scenario, this.viewState.weather);
    this.cockpit?.syncState(
      gs,
      scenario,
      this.viewState.legalSlots,
      this.viewState.recommendedSlotId ?? null,
      this.viewState.tutorialHighlightArea ?? null
    );
    this.dice?.syncState(
      gs,
      this.viewState.selectedDieId,
      this.viewState.coffeeDelta,
      this.viewState.recommendedDieId ?? null
    );
    this.crew?.syncState(gs, this.viewState.selectedDieId);
    this.aircraft?.syncState(gs);

    this.syncViewModeVisibility();
    this.refreshSkyIBL(scenario.id);
    this.updateCameraTargets();
    this.markShadowsDirty(1.1);
  }

  private updateCameraTargets(): void {
    const gs = this.viewState.gameState;
    const isLobby = !gs || gs.phase === 'lobby';
    const yourRole: Role = gs?.yourRole ?? 'pilot';
    const roleBias = yourRole === 'pilot' ? -0.11 : 0.11;

    if (this.cameraPreset === 'external') {
      // Snap cleanly between Lobby Grand Regional Diorama Showcase and In-Flight Glideslope Chase Camera
      if (isLobby !== this.lastWasLobby) {
        this.lastWasLobby = isLobby;
        if (isLobby) {
          this.desiredExternalYaw = 0.42;
          this.desiredExternalPitch = 0.28;
          this.desiredExternalDist = 96.0;
          this.currentExternalYaw = 0.42;
          this.currentExternalPitch = 0.28;
          this.currentExternalDist = 96.0;
        } else {
          this.desiredExternalYaw = 0.56;
          this.desiredExternalPitch = 0.25;
          this.desiredExternalDist = 22.0;
          this.currentExternalYaw = 0.56;
          this.currentExternalPitch = 0.25;
          this.currentExternalDist = 22.0;
        }
      }
      this.desiredFov = isLobby ? 44 : 46;
      return;
    }
    this.lastWasLobby = isLobby;

    if (isLobby) {
      // Hero title cruise framing: panoramic windshield + clean 3-tier cockpit + seated 3D crew!
      this.desiredCamPos.set(-0.18, 1.76, 3.02);
      this.desiredCamTarget.set(0.24, 0.72, -1.78);
      this.desiredFov = 48;
      return;
    }

    // Gentle framing bias during 6-station Cockpit Instrument Tour
    const tourArea = this.viewState.tutorialHighlightArea ?? null;

    switch (this.cameraPreset) {
      case 'console':
        // Generous overhead precision view framing ALL 20 console slots + foreground dice + hands with clean margins
        this.desiredCamPos.set(roleBias * 0.28, 2.58, 1.84);
        this.desiredCamTarget.set(0, 0.06, -0.4);
        this.desiredFov = 48;
        break;
      case 'windshield':
        this.desiredCamPos.set(roleBias * 0.5, 1.56, 1.04);
        this.desiredCamTarget.set(0, 1.08, -14.0);
        this.desiredFov = 50;
        break;
      case 'cockpit':
      default:
        if (tourArea === 'flight_strip') {
          this.desiredCamPos.set(0, 1.66, 2.74);
          this.desiredCamTarget.set(0, 0.88, -1.75);
          this.desiredFov = 47;
        } else if (tourArea === 'axis' || tourArea === 'engines' || tourArea === 'coffee_reroll') {
          this.desiredCamPos.set(0, 1.9, 2.74);
          this.desiredCamTarget.set(0, 0.24, -0.78);
          this.desiredFov = 47;
        } else {
          // Tighter crisp 3-tier cockpit framing (~18% more pixels on MIP screens & console labels + clean seated Partner on side!)
          this.desiredCamPos.set(roleBias, 1.76, 3.04);
          this.desiredCamTarget.set(roleBias * 0.14, 0.54, -1.52);
          this.desiredFov = 48;
        }
        break;
    }
  }

  public updateState(view: CockpitSceneViewState): void {
    this.viewState = view;
    if (this.disposed) return;
    this.applyStateToSubsystems();
  }

  public setCameraPreset(preset: CameraPreset): void {
    const prev = this.cameraPreset;
    this.cameraPreset = preset;
    if (this.disposed) return;
    if (preset === 'external' && prev !== 'external') {
      const gs = this.viewState.gameState;
      const isLobby = !gs || gs.phase === 'lobby';
      this.lastWasLobby = isLobby;
      if (isLobby) {
        // Grand Regional Museum Diorama Showcase framing full 112x130 walnut plinth, Mt Fuji / Thames / Fjord, brass plaque & approaching jet!
        this.desiredExternalYaw = 0.44;
        this.desiredExternalPitch = 0.36;
        this.desiredExternalDist = 104.0;
        this.currentExternalYaw = 0.44;
        this.currentExternalPitch = 0.36;
        this.currentExternalDist = 104.0;
      } else {
        // Hero 3/4 side-rear glideslope chase angle showing high airborne CAD jet + glowing ILS path + grand regional diorama below!
        this.desiredExternalYaw = 0.56;
        this.desiredExternalPitch = 0.25;
        this.desiredExternalDist = 22.0;
        this.currentExternalYaw = 0.56;
        this.currentExternalPitch = 0.25;
        this.currentExternalDist = 22.0;
      }
    }
    this.syncViewModeVisibility();
    this.updateCameraTargets();
  }

  public triggerCue(cue: SoundCue): void {
    if (this.disposed) return;
    this.markShadowsDirty(1.2);
    switch (cue) {
      case 'dice_roll':
        this.dice?.triggerRollAnimation();
        this.impulseY = -0.025;
        break;
      case 'reroll':
        this.cockpit?.triggerRerollPress();
        this.crew?.triggerRerollAction();
        this.dice?.triggerRollAnimation();
        this.impulseY = -0.03;
        break;
      case 'place_die':
        this.impulseY = -0.018;
        break;
      case 'switch_click':
        this.impulseY = -0.012;
        break;
      case 'radio_clear':
        this.world?.triggerRadioClearEffect();
        break;
      case 'engine_move':
        this.impulseZ = 0.055;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.016);
        break;
      case 'axis_warn':
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.035);
        break;
      case 'victory':
        this.impulseY = -0.075;
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.024);
        break;
      case 'crash':
        this.impulseY = -0.14;
        this.shakeIntensity = 0.14;
        break;
      default:
        break;
    }
  }

  public resize(): void {
    if (this.disposed || !this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 800);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    const dpr = Math.min(window.devicePixelRatio || 1, this.getMaxDprForQuality(this.quality));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);

    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(
        Math.max(1, Math.floor(width * 0.5)),
        Math.max(1, Math.floor(height * 0.5))
      );
    }
  }

  private readonly handleWindowResize = (): void => {
    this.resize();
  };

  private readonly handleWheel = (ev: WheelEvent): void => {
    if (this.cameraPreset !== 'external') return;
    const gs = this.viewState.gameState;
    const isLobby = !gs || gs.phase === 'lobby';
    const minDist = isLobby ? 14.0 : 8.0;
    const maxDist = isLobby ? 260.0 : 210.0;
    this.desiredExternalDist = THREE.MathUtils.clamp(
      this.desiredExternalDist + ev.deltaY * (isLobby ? 0.068 : 0.036),
      minDist,
      maxDist
    );
  };

  private updateRayFromClient(clientX: number, clientY: number): boolean {
    if (!this.renderer || !this.camera) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;

    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.pointerNdcX = Math.max(-1, Math.min(1, nx));
    this.pointerNdcY = Math.max(-1, Math.min(1, ny));
    this.pointerVec.set(this.pointerNdcX, this.pointerNdcY);
    this.raycaster.setFromCamera(this.pointerVec, this.camera);
    return true;
  }

  private hitTest(): {
    kind: 'die' | 'slot' | 'reroll';
    dieId?: string;
    slotId?: SlotId;
  } | null {
    if (this.cameraPreset === 'external' || !this.cockpit || !this.dice) return null;

    const dieHits = this.raycaster.intersectObjects(this.dice.interactiveMeshes, false);
    for (const hit of dieHits) {
      const data = hit.object.userData as { kind?: string; dieId?: string; selectable?: boolean };
      if (data.kind === 'die' && data.selectable && data.dieId) {
        return { kind: 'die', dieId: data.dieId };
      }
    }

    const cockpitHits = this.raycaster.intersectObjects(this.cockpit.interactiveMeshes, false);
    for (const hit of cockpitHits) {
      const data = hit.object.userData as { kind?: string; slotId?: SlotId };
      if (data.kind === 'slot' && data.slotId) {
        return { kind: 'slot', slotId: data.slotId };
      }
      if (data.kind === 'reroll') {
        return { kind: 'reroll' };
      }
    }

    return null;
  }

  private processHoverRaycast(): void {
    if (!this.renderer || this.cameraPreset === 'external') return;
    if (!this.updateRayFromClient(this.pendingClientX, this.pendingClientY)) return;

    const gs = this.viewState.gameState;
    const isPlaying = Boolean(gs && gs.phase !== 'lobby');
    const hit = isPlaying ? this.hitTest() : null;

    const nextDieId = hit?.kind === 'die' ? (hit.dieId ?? null) : null;
    const nextSlotId = hit?.kind === 'slot' ? (hit.slotId ?? null) : null;
    const nextReroll = hit?.kind === 'reroll';

    if (nextDieId !== this.hoveredDieId) {
      this.hoveredDieId = nextDieId;
      this.dice?.setHoveredDie(nextDieId);
      this.markShadowsDirty(0.4);
    }

    if (nextReroll !== this.hoveredReroll) {
      this.hoveredReroll = nextReroll;
      this.cockpit?.setRerollHovered(nextReroll);
    }

    if (nextSlotId) {
      const slotChanged = nextSlotId !== this.hoveredSlotId;
      const movedEnough =
        Math.abs(this.pendingClientX - this.lastEmittedHoverX) > 4 ||
        Math.abs(this.pendingClientY - this.lastEmittedHoverY) > 4;

      if (slotChanged || movedEnough) {
        this.hoveredSlotId = nextSlotId;
        this.cockpit?.setHoveredSlot(nextSlotId);
        this.lastEmittedHoverX = this.pendingClientX;
        this.lastEmittedHoverY = this.pendingClientY;
        this.callbacks.onHoverSlot?.({
          slotId: nextSlotId,
          screenX: this.pendingClientX,
          screenY: this.pendingClientY,
        });
      }
    } else if (this.hoveredSlotId !== null) {
      this.hoveredSlotId = null;
      this.cockpit?.setHoveredSlot(null);
      this.lastEmittedHoverX = -9999;
      this.lastEmittedHoverY = -9999;
      this.callbacks.onHoverSlot?.(null);
    }

    const canReroll = Boolean(gs && gs.phase === 'placement' && gs.rerollTokens > 0);
    const isLegalSlot = Boolean(nextSlotId && this.viewState.legalSlots.includes(nextSlotId));
    const interactiveCursor = Boolean(nextDieId || isLegalSlot || (nextReroll && canReroll));
    this.renderer.domElement.style.cursor = interactiveCursor ? 'pointer' : 'default';
  }

  private readonly handlePointerMove = (ev: PointerEvent): void => {
    // Handle smooth mouse-drag orbit around 3D commercial airliner in 'external' view
    if (this.cameraPreset === 'external') {
      if (this.isDraggingOrbit) {
        const dx = ev.clientX - this.dragLastX;
        const dy = ev.clientY - this.dragLastY;
        this.dragLastX = ev.clientX;
        this.dragLastY = ev.clientY;
        this.desiredExternalYaw -= dx * 0.0068;
        this.desiredExternalPitch = THREE.MathUtils.clamp(
          this.desiredExternalPitch + dy * 0.0052,
          0.04,
          0.94
        );
      }
      return;
    }

    this.pendingClientX = ev.clientX;
    this.pendingClientY = ev.clientY;
    this.pointerDirty = true;

    if (this.renderer) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        this.pointerNdcX = Math.max(-1, Math.min(1, ((ev.clientX - rect.left) / rect.width) * 2 - 1));
        this.pointerNdcY = Math.max(-1, Math.min(1, -((ev.clientY - rect.top) / rect.height) * 2 + 1));
      }
    }
  };

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    if (this.cameraPreset === 'external') {
      this.isDraggingOrbit = true;
      this.dragLastX = ev.clientX;
      this.dragLastY = ev.clientY;
      if (this.renderer) {
        this.renderer.domElement.style.cursor = 'grabbing';
      }
      return;
    }
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
  };

  private readonly handlePointerUp = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    if (this.cameraPreset === 'external') {
      this.isDraggingOrbit = false;
      if (this.renderer) {
        this.renderer.domElement.style.cursor = 'grab';
      }
      return;
    }
    if (!this.pointerDownPos) return;
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    if (dx * dx + dy * dy > 144) return;

    const gs = this.viewState.gameState;
    if (!gs || gs.phase === 'lobby') return;
    if (!this.updateRayFromClient(ev.clientX, ev.clientY)) return;

    const hit = this.hitTest();
    if (!hit) return;

    if (hit.kind === 'die' && hit.dieId) {
      this.callbacks.onSelectDie?.(hit.dieId);
    } else if (hit.kind === 'slot' && hit.slotId) {
      this.callbacks.onClickSlot?.(hit.slotId);
    } else if (hit.kind === 'reroll') {
      if (gs.phase === 'placement' && gs.rerollTokens > 0) {
        this.cockpit?.triggerRerollPress();
        this.callbacks.onClickReroll?.();
      }
    }
  };

  private readonly handlePointerLeave = (): void => {
    this.isDraggingOrbit = false;
    this.pointerDownPos = null;
    this.pointerDirty = false;
    if (this.hoveredDieId !== null) {
      this.hoveredDieId = null;
      this.dice?.setHoveredDie(null);
    }
    if (this.hoveredReroll) {
      this.hoveredReroll = false;
      this.cockpit?.setRerollHovered(false);
    }
    if (this.hoveredSlotId !== null) {
      this.hoveredSlotId = null;
      this.cockpit?.setHoveredSlot(null);
      this.lastEmittedHoverX = -9999;
      this.lastEmittedHoverY = -9999;
      this.callbacks.onHoverSlot?.(null);
    }
    if (this.renderer) {
      this.renderer.domElement.style.cursor = this.cameraPreset === 'external' ? 'grab' : 'default';
    }
  };

  private updatePerfTelemetry(now: number): void {
    this.perfFrameCount += 1;
    const spanMs = now - this.perfLastReportTime;
    if (spanMs < 1000) return;

    const fps = Math.round((this.perfFrameCount * 1000) / spanMs);
    this.perfFrameCount = 0;
    this.perfLastReportTime = now;

    if (this.quality === 'balanced') {
      if (fps < 32) {
        this.lowFpsStreak += 1;
        if (this.lowFpsStreak >= 2) {
          this.lowFpsStreak = 0;
          this.quality = 'fast';
          const width = Math.max(1, this.container.clientWidth || window.innerWidth || 1280);
          const height = Math.max(1, this.container.clientHeight || window.innerHeight || 800);
          this.applyQualityPipeline(width, height);
        }
      } else {
        this.lowFpsStreak = 0;
      }
    }

    this.callbacks.onPerfInfo?.({
      fps,
      quality: this.quality,
      rendererName: this.rendererName,
    });
  }

  private readonly animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    const isExternal = this.cameraPreset === 'external';

    // 0. Throttled interior pointermove raycasting (max ~30Hz, skipped in external view!)
    if (!isExternal && this.pointerDirty && now - this.lastRaycastTime >= 33) {
      this.pointerDirty = false;
      this.lastRaycastTime = now;
      this.processHoverRaycast();
    }

    // 1. Update World, Exponential Fog, Storm Lightning Flash & Active Interior / Exterior Subsystems
    this.world?.update(dt, this.elapsed);
    if (this.sceneFog && this.world) {
      const fogLerp = 1 - Math.exp(-dt / 0.35);
      this.sceneFog.color.lerp(this.world.getFogColor(), fogLerp);
      this.sceneFog.density = THREE.MathUtils.lerp(this.sceneFog.density, this.world.getFogDensity(), fogLerp);
    }
    if (this.sunKeyLight && this.world) {
      const baseKey = isExternal ? 1.25 : 2.55;
      const flash = this.world.getLightningIntensity();
      this.sunKeyLight.intensity = baseKey + flash * 2.6;
    }

    let diceMoving = false;
    if (isExternal) {
      this.aircraft?.update(dt, this.elapsed);
    } else {
      this.cockpit?.update(dt, this.elapsed);
      diceMoving = this.dice ? this.dice.update(dt, this.elapsed) : false;
      this.crew?.update(dt, this.elapsed);
    }

    // Smart dirty-flagged shadow map update (0 shadow passes when idle or in external view!)
    if (this.renderer && this.renderer.shadowMap.enabled && !isExternal) {
      if (diceMoving || this.elapsed < this.shadowDirtyUntil) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // 2. Smooth exponentially-damped Camera (3rd-Person Drag-Orbit Chase OR Interior Flight Deck Presets)
    const gs = this.viewState.gameState;
    const isLobby = !gs || gs.phase === 'lobby';
    const camDamp = 1 - Math.exp(-dt / 0.22);

    this.currentFov = THREE.MathUtils.lerp(this.currentFov, this.desiredFov, camDamp);
    if (this.camera && Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    const impDecay = Math.exp(-dt / 0.14);
    this.impulseY *= impDecay;
    this.impulseZ *= impDecay;
    this.shakeIntensity *= Math.exp(-dt / 0.25);

    const shakeX =
      this.shakeIntensity > 0.001
        ? (Math.sin(this.elapsed * 53) * 0.6 + Math.cos(this.elapsed * 79) * 0.4) * this.shakeIntensity
        : 0;
    const shakeY =
      this.shakeIntensity > 0.001
        ? (Math.cos(this.elapsed * 61) * 0.6 + Math.sin(this.elapsed * 43) * 0.4) * this.shakeIntensity
        : 0;

    if (isExternal && this.camera) {
      const orbitDamp = 1 - Math.exp(-dt / 0.14);
      this.currentExternalYaw = THREE.MathUtils.lerp(this.currentExternalYaw, this.desiredExternalYaw, orbitDamp);
      this.currentExternalPitch = THREE.MathUtils.lerp(this.currentExternalPitch, this.desiredExternalPitch, orbitDamp);
      this.currentExternalDist = THREE.MathUtils.lerp(this.currentExternalDist, this.desiredExternalDist, orbitDamp);

      // Gentle slow museum-gallery orbit sway in Lobby (pauses immediately when user drags!)
      const gallerySway = isLobby && !this.isDraggingOrbit ? Math.sin(this.elapsed * 0.16) * 0.055 : 0;
      const yaw = this.currentExternalYaw + gallerySway;
      const cosP = Math.cos(this.currentExternalPitch);

      if (isLobby) {
        // Expansive regional framing biased cleanly left (-8.0) so runway 34R, terminal, docked/departing jets, Tokyo Bay, Rainbow Bridge, Tokyo Tower & Mt. Fuji breathe across the open sky!
        const pivotX = -8.0;
        const pivotY = -6.8;
        const pivotZ = -52.0;
        const cx = pivotX + Math.sin(yaw) * cosP * this.currentExternalDist;
        const cy = pivotY + Math.sin(this.currentExternalPitch) * this.currentExternalDist;
        const cz = pivotZ + Math.cos(yaw) * cosP * this.currentExternalDist;
        this.camera.position.set(cx + shakeX, cy + this.impulseY + shakeY, cz + this.impulseZ);
        this.camera.lookAt(pivotX, pivotY, pivotZ);
      } else {
        // Orbit around approaching airliner + glideslope corridor so high altitude & distance to runway read unmistakably!
        const pivotX = 0.0;
        const pivotY = -2.0;
        const pivotZ = -6.5;
        const cx = pivotX + Math.sin(yaw) * cosP * this.currentExternalDist;
        const cy = pivotY + Math.sin(this.currentExternalPitch) * this.currentExternalDist + 1.4;
        const cz = pivotZ + Math.cos(yaw) * cosP * this.currentExternalDist;
        this.camera.position.set(cx + shakeX, cy + this.impulseY + shakeY, cz + this.impulseZ);
        this.camera.lookAt(0.0, -2.2, -10.0);
      }
    } else if (this.camera) {
      const ptrDamp = 1 - Math.exp(-dt / 0.18);
      this.smoothPointerX = THREE.MathUtils.lerp(this.smoothPointerX, this.pointerNdcX, ptrDamp);
      this.smoothPointerY = THREE.MathUtils.lerp(this.smoothPointerY, this.pointerNdcY, ptrDamp);

      this.camPos.lerp(this.desiredCamPos, camDamp);
      this.camTarget.lerp(this.desiredCamTarget, camDamp);

      const parallaxScale = this.cameraPreset === 'console' ? 0.35 : 1.0;
      const lobbySwayX = isLobby ? Math.sin(this.elapsed * 0.28) * 0.14 : 0;
      const lobbySwayY = isLobby ? Math.cos(this.elapsed * 0.36) * 0.035 : 0;
      const flightBreathing = isLobby ? 0 : Math.sin(this.elapsed * 1.15) * 0.004;

      this.camera.position.set(
        this.camPos.x + this.smoothPointerX * 0.06 * parallaxScale + lobbySwayX + shakeX,
        this.camPos.y +
          this.smoothPointerY * 0.028 * parallaxScale +
          lobbySwayY +
          flightBreathing +
          this.impulseY +
          shakeY,
        this.camPos.z + this.impulseZ
      );
      this.camera.lookAt(
        this.camTarget.x + this.smoothPointerX * 0.028 * parallaxScale + lobbySwayX * 0.35,
        this.camTarget.y + this.smoothPointerY * 0.018 * parallaxScale,
        this.camTarget.z
      );
    }

    // 3. Emergency red cockpit strobe & screen vignette warning pulse when |axis| >= 2 or crashed
    const inDanger = Boolean(
      gs && gs.phase !== 'lobby' && (Math.abs(gs.axis) >= 2 || gs.phase === 'lost')
    );
    const dangerPulse = inDanger ? 0.55 + 0.45 * Math.sin(this.elapsed * 8.5) : 0;
    this.dangerLevel = THREE.MathUtils.lerp(
      this.dangerLevel,
      inDanger ? (gs?.phase === 'lost' ? 1.0 : 0.72) * dangerPulse : 0,
      1 - Math.exp(-dt / 0.16)
    );

    if (this.emergencyLight) {
      this.emergencyLight.intensity = isExternal ? 0 : this.dangerLevel * 3.8;
    }
    if (this.gradePass) {
      this.gradePass.uniforms.uDangerPulse.value = this.dangerLevel;
      this.gradePass.uniforms.uTime.value = this.elapsed;
    }

    // 4. Render frame (Half-res HDR Composer or blazing-fast direct forward WebGLRenderer)
    if (this.composer) {
      this.composer.render();
    } else if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }

    // 5. Rolling 1Hz FPS telemetry & adaptive quality safeguard
    this.updatePerfTelemetry(now);
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    window.removeEventListener('resize', this.handleWindowResize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('pointermove', this.handlePointerMove);
      canvas.removeEventListener('pointerdown', this.handlePointerDown);
      canvas.removeEventListener('pointerup', this.handlePointerUp);
      canvas.removeEventListener('pointerleave', this.handlePointerLeave);
      canvas.removeEventListener('wheel', this.handleWheel);
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
    }

    this.callbacks.onHoverSlot?.(null);

    this.aircraft?.dispose();
    this.crew?.dispose();
    this.dice?.dispose();
    this.cockpit?.dispose();
    this.world?.dispose();
    this.textures?.dispose();

    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.disposePostProcessing();
    this.renderer?.dispose();

    this.aircraft = null;
    this.crew = null;
    this.dice = null;
    this.cockpit = null;
    this.world = null;
    this.textures = null;
    this.envRT = null;
    this.pmremGenerator = null;
    this.renderer = null;
    this.scene = null;
    this.sceneFog = null;
    this.camera = null;
  }
}
