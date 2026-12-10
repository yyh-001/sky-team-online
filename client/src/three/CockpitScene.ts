import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { DEFAULT_SCENARIO_ID, getScenarioById } from '../../../shared/airports';
import type { ClientGameState, Role, SlotId, SoundCue } from '../../../shared/types';
import { CockpitMesh } from './cockpitMesh';
import { DiceManager } from './dice3d';
import { CockpitTextureBank } from './textures';
import { WorldEnvironment } from './worldEnv';

export type CameraPreset = 'cockpit' | 'console' | 'windshield';
export type QualityPreset = 'fast' | 'balanced' | 'high';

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
}

export interface CockpitSceneViewState {
  gameState: ClientGameState | null;
  previewScenarioId?: string;
  selectedDieId: string | null;
  coffeeDelta: number;
  legalSlots: SlotId[];
  recommendedDieId?: string | null;
  recommendedSlotId?: SlotId | null;
}

const WHITE_COLOR = new THREE.Color('#ffffff');
const SKY_TINT_COLOR = new THREE.Color('#bae6fd');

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
      vec3 coolShadow = vec3(0.95, 0.99, 1.04);
      vec3 warmHigh = vec3(1.03, 1.00, 0.96);
      col *= mix(coolShadow, warmHigh, smoothstep(0.15, 0.82, luma));

      // Gentle contrast crispness
      col = mix(col, smoothstep(0.0, 1.0, col), 0.08);

      // Restrained optical cockpit vignette
      vec2 centered = vUv * 2.0 - 1.0;
      float r2 = dot(centered, centered);
      float vig = clamp(1.0 - r2 * 0.19, 0.72, 1.0);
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
  private camera: THREE.PerspectiveCamera | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;

  private textures: CockpitTextureBank | null = null;
  private world: WorldEnvironment | null = null;
  private cockpit: CockpitMesh | null = null;
  private dice: DiceManager | null = null;

  // Dynamic cockpit lighting rig
  private sunKeyLight: THREE.DirectionalLight | null = null;
  private skyFillLight: THREE.HemisphereLight | null = null;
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

  private readonly camPos = new THREE.Vector3(-0.3, 1.5, 2.45);
  private readonly camTarget = new THREE.Vector3(0.25, 0.5, -1.8);
  private readonly desiredCamPos = new THREE.Vector3(-0.3, 1.5, 2.45);
  private readonly desiredCamTarget = new THREE.Vector3(0.25, 0.5, -1.8);
  private currentFov = 46;
  private desiredFov = 46;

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

    // Software WebGL starts directly in 'fast' mode so it stays smooth from frame 1
    if (this.isSoftwareGpu) {
      this.quality = 'fast';
    } else {
      this.quality = 'balanced';
    }
  }

  private getMaxDprForQuality(preset: QualityPreset): number {
    if (preset === 'fast') return 1.0;
    if (preset === 'high') return 1.5;
    return 1.25;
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
    renderer.toneMappingExposure = 1.08;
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

    // Scene & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#091322');
    scene.environmentIntensity = 1.25;
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.08, 360);
    camera.position.copy(this.camPos);
    camera.lookAt(this.camTarget);
    this.camera = camera;

    // Textures & Subsystems
    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    this.textures = new CockpitTextureBank(maxAniso);
    this.world = new WorldEnvironment(this.textures);
    this.cockpit = new CockpitMesh(this.textures);
    this.dice = new DiceManager(this.textures, this.cockpit);

    scene.add(this.world.root);
    scene.add(this.cockpit.root);
    scene.add(this.dice.root);

    // Multi-light Aviation Flight Deck Lighting Rig
    this.setupLighting(scene);

    // PMREM Sky IBL Generator (captures real procedural sky reflections for PBR metals/glass/dice)
    try {
      this.pmremGenerator = new THREE.PMREMGenerator(renderer);
      this.pmremGenerator.compileEquirectangularShader();
    } catch {
      this.pmremGenerator = null;
    }

    // Apply initial quality tier (shadow map size, half-res bloom composer vs direct forward render, sky octaves)
    this.applyQualityPipeline(width, height);

    // Initial sync with default scenario
    this.applyStateToSubsystems();

    // Pointer Events & ResizeObserver
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerup', this.handlePointerUp);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);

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
    // Rich sky-to-cabin bounce hemisphere light so sidewalls, glareshield & floor deck read satin gunmetal (never #000)
    this.skyFillLight = new THREE.HemisphereLight('#bfdfff', '#3a4b64', 1.2);
    scene.add(this.skyFillLight);

    // Key Sunlight angled cleanly from high front-center so neither wing catches blinding mirror glare
    const sunKey = new THREE.DirectionalLight('#ffe4c4', 1.45);
    sunKey.position.set(-0.35, 4.4, -2.9);
    sunKey.target.position.set(0, 0.1, -0.5);
    sunKey.castShadow = this.quality !== 'fast';
    const shadowRes = this.quality === 'high' ? 1024 : 512;
    sunKey.shadow.mapSize.set(shadowRes, shadowRes);
    sunKey.shadow.camera.near = 0.5;
    sunKey.shadow.camera.far = 12.0;
    sunKey.shadow.camera.left = -3.2;
    sunKey.shadow.camera.right = 3.2;
    sunKey.shadow.camera.top = 2.6;
    sunKey.shadow.camera.bottom = -2.4;
    sunKey.shadow.bias = -0.0006;
    sunKey.shadow.normalBias = 0.015;
    scene.add(sunKey, sunKey.target);
    this.sunKeyLight = sunKey;

    // Wide overhead cockpit dome reading light illuminating main console, MCP, side consoles & sidesticks
    const overheadDeckLight = new THREE.PointLight('#f5efe6', 1.55, 14, 1.2);
    overheadDeckLight.position.set(0, 2.55, 1.45);
    scene.add(overheadDeckLight);

    // Pilot left wing & sidestick cobalt-cyan rim accent
    const pilotAccent = new THREE.PointLight('#38bdf8', 1.25, 6.2, 1.5);
    pilotAccent.position.set(-2.35, 1.08, 0.05);
    scene.add(pilotAccent);

    // Co-Pilot right wing & sidestick aviation-amber rim accent
    const copilotAccent = new THREE.PointLight('#fb923c', 1.25, 6.2, 1.5);
    copilotAccent.position.set(2.35, 1.08, 0.05);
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

      // Cap FBO MSAA to 2x (half the memory bandwidth of 4x MSAA!) while staying crisp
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

      // Half-resolution selective HDR bloom (4x fewer bloom pixels than full-res!)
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

      // Official Three.js OutputPass applies AgXToneMapping + accurate linear->sRGB transform
      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      // Final aviation cinema color grade + restrained vignette + red warning pulse + anti-band dither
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

    // Shadow map resolution & enablement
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

    // Sky shader complexity & cloud sprite budget
    this.world?.setFastMode(this.quality === 'fast');

    // Rebuild or tear down EffectComposer cleanly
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

  private refreshSkyIBL(scenarioId: string): void {
    if (!this.scene || !this.world || !this.pmremGenerator) return;
    if (this.activeScenarioId === scenarioId && this.envRT) return;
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

    // Harmonize key sunlight & sky hemisphere tint with airport atmosphere (zero allocations)
    if (this.sunKeyLight) {
      this.sunKeyLight.color.copy(this.world.getSunColor()).lerp(WHITE_COLOR, 0.45);
    }
    if (this.skyFillLight) {
      this.skyFillLight.color.copy(this.world.getHorizonColor()).lerp(SKY_TINT_COLOR, 0.5);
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
    this.world?.syncState(gs, scenario);
    this.cockpit?.syncState(
      gs,
      scenario,
      this.viewState.legalSlots,
      this.viewState.recommendedSlotId ?? null
    );
    this.dice?.syncState(
      gs,
      this.viewState.selectedDieId,
      this.viewState.coffeeDelta,
      this.viewState.recommendedDieId ?? null
    );

    this.refreshSkyIBL(scenario.id);
    this.updateCameraTargets();
    this.markShadowsDirty(1.1);
  }

  private updateCameraTargets(): void {
    const gs = this.viewState.gameState;
    const isLobby = !gs || gs.phase === 'lobby';
    const yourRole: Role = gs?.yourRole ?? 'pilot';
    const roleBias = yourRole === 'pilot' ? -0.13 : 0.13;

    if (isLobby) {
      // Hero title cruise framing: showcase airport sky, runway & cockpit cleanly across the right/center!
      this.desiredCamPos.set(-0.22, 1.5, 2.52);
      this.desiredCamTarget.set(0.24, 0.56, -2.0);
      this.desiredFov = 46;
      return;
    }

    switch (this.cameraPreset) {
      case 'console':
        // Generous overhead precision view framing ALL 20 console slots + foreground dice with clean margins
        this.desiredCamPos.set(roleBias * 0.3, 2.54, 1.58);
        this.desiredCamTarget.set(0, 0.04, -0.66);
        this.desiredFov = 47;
        break;
      case 'windshield':
        this.desiredCamPos.set(roleBias * 0.55, 1.34, 0.96);
        this.desiredCamTarget.set(0, 0.88, -14.0);
        this.desiredFov = 50;
        break;
      case 'cockpit':
      default:
        this.desiredCamPos.set(roleBias, 1.64, 2.74);
        this.desiredCamTarget.set(roleBias * 0.22, 0.34, -1.62);
        this.desiredFov = 47;
        break;
    }
  }

  public updateState(view: CockpitSceneViewState): void {
    this.viewState = view;
    if (this.disposed) return;
    this.applyStateToSubsystems();
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    if (this.disposed) return;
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
      this.bloomPass.setSize(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)));
    }
  }

  private readonly handleWindowResize = (): void => {
    this.resize();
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
    if (!this.cockpit || !this.dice) return null;

    // Prioritize clickable tray dice first so foreground dice are effortless to pick
    const dieHits = this.raycaster.intersectObjects(this.dice.interactiveMeshes, false);
    for (const hit of dieHits) {
      const data = hit.object.userData as { kind?: string; dieId?: string; selectable?: boolean };
      if (data.kind === 'die' && data.selectable && data.dieId) {
        return { kind: 'die', dieId: data.dieId };
      }
    }

    // Next check all 20 cockpit slots + Reroll pushbutton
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
    if (!this.renderer) return;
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
    // Store coordinates with zero raycasting inside the DOM handler; rAF throttles raycast to <=30Hz!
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
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
  };

  private readonly handlePointerUp = (ev: PointerEvent): void => {
    if (ev.button !== 0 || !this.pointerDownPos) return;
    const dx = ev.clientX - this.pointerDownPos.x;
    const dy = ev.clientY - this.pointerDownPos.y;
    this.pointerDownPos = null;
    if (dx * dx + dy * dy > 144) return; // ignore drags > 12px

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
      this.renderer.domElement.style.cursor = 'default';
    }
  };

  private updatePerfTelemetry(now: number): void {
    this.perfFrameCount += 1;
    const spanMs = now - this.perfLastReportTime;
    if (spanMs < 1000) return;

    const fps = Math.round((this.perfFrameCount * 1000) / spanMs);
    this.perfFrameCount = 0;
    this.perfLastReportTime = now;

    // Adaptive FPS step-down: if balanced mode sustains <32 FPS for 2 consecutive seconds, step to fast!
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

    // 0. Throttled pointermove raycasting (max ~30Hz, only when pointer moved!)
    if (this.pointerDirty && now - this.lastRaycastTime >= 33) {
      this.pointerDirty = false;
      this.lastRaycastTime = now;
      this.processHoverRaycast();
    }

    // 1. Update World, Cockpit Console, and 3D Dice
    this.world?.update(dt, this.elapsed);
    this.cockpit?.update(dt, this.elapsed);
    const diceMoving = this.dice ? this.dice.update(dt, this.elapsed) : false;

    // Smart dirty-flagged shadow map update (0 shadow passes per frame when stationary!)
    if (this.renderer && this.renderer.shadowMap.enabled) {
      if (diceMoving || this.elapsed < this.shadowDirtyUntil) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // 2. Smooth exponentially-damped Camera Presets + Parallax + Lobby Cruise + Impulses
    const gs = this.viewState.gameState;
    const isLobby = !gs || gs.phase === 'lobby';
    const camDamp = 1 - Math.exp(-dt / 0.24);
    const ptrDamp = 1 - Math.exp(-dt / 0.18);

    this.smoothPointerX = THREE.MathUtils.lerp(this.smoothPointerX, this.pointerNdcX, ptrDamp);
    this.smoothPointerY = THREE.MathUtils.lerp(this.smoothPointerY, this.pointerNdcY, ptrDamp);

    this.camPos.lerp(this.desiredCamPos, camDamp);
    this.camTarget.lerp(this.desiredCamTarget, camDamp);
    this.currentFov = THREE.MathUtils.lerp(this.currentFov, this.desiredFov, camDamp);

    // Decay tactile camera impulses & turbulence shake
    const impDecay = Math.exp(-dt / 0.14);
    this.impulseY *= impDecay;
    this.impulseZ *= impDecay;
    this.shakeIntensity *= Math.exp(-dt / 0.25);

    const parallaxScale = this.cameraPreset === 'console' ? 0.35 : 1.0;
    const lobbySwayX = isLobby ? Math.sin(this.elapsed * 0.28) * 0.16 : 0;
    const lobbySwayY = isLobby ? Math.cos(this.elapsed * 0.36) * 0.04 : 0;
    const flightBreathing = isLobby ? 0 : Math.sin(this.elapsed * 1.15) * 0.004;

    const shakeX =
      this.shakeIntensity > 0.001
        ? (Math.sin(this.elapsed * 53) * 0.6 + Math.cos(this.elapsed * 79) * 0.4) * this.shakeIntensity
        : 0;
    const shakeY =
      this.shakeIntensity > 0.001
        ? (Math.cos(this.elapsed * 61) * 0.6 + Math.sin(this.elapsed * 43) * 0.4) * this.shakeIntensity
        : 0;

    if (this.camera) {
      if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
        this.camera.fov = this.currentFov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(
        this.camPos.x + this.smoothPointerX * 0.065 * parallaxScale + lobbySwayX + shakeX,
        this.camPos.y + this.smoothPointerY * 0.032 * parallaxScale + lobbySwayY + flightBreathing + this.impulseY + shakeY,
        this.camPos.z + this.impulseZ
      );
      this.camera.lookAt(
        this.camTarget.x + this.smoothPointerX * 0.03 * parallaxScale + lobbySwayX * 0.35,
        this.camTarget.y + this.smoothPointerY * 0.02 * parallaxScale,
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
      this.emergencyLight.intensity = this.dangerLevel * 3.8;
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
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
    }

    this.callbacks.onHoverSlot?.(null);

    this.dice?.dispose();
    this.cockpit?.dispose();
    this.world?.dispose();
    this.textures?.dispose();

    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.disposePostProcessing();
    this.renderer?.dispose();

    this.dice = null;
    this.cockpit = null;
    this.world = null;
    this.textures = null;
    this.envRT = null;
    this.pmremGenerator = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}
