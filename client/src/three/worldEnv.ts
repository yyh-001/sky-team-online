import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AirportScenario, ClientGameState, WeatherType } from '../../../shared/types';
import type { CockpitTextureBank } from './textures';

interface AirportAtmosphere {
  topColor: THREE.Color;
  midColor: THREE.Color;
  horizonColor: THREE.Color;
  groundColor: THREE.Color;
  sunColor: THREE.Color;
  sunDirection: THREE.Vector3;
  cloudTint: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  tarmacColor: THREE.Color;
  tarmacEmissive: THREE.Color;
  runwayEmissive: THREE.Color;
  floodlightColor: THREE.Color;
  floodConeOpacity: number;
  hedgeColor: THREE.Color;
  showHedges: boolean;
  rainIntensity: number;
  snowIntensity: number;
  snowColor: THREE.Color;
  aurora: boolean;
  fuji: boolean;
  londonBus: boolean;
}

const ATMOSPHERES: Record<string, AirportAtmosphere> = {
  yul: {
    // 蒙特利尔 · 雪夜运河: Crisp Canadian steel-blue winter twilight + snow-blanketed roofs/verges + icy St. Lawrence canal
    topColor: new THREE.Color('#071426'),
    midColor: new THREE.Color('#132c4c'),
    horizonColor: new THREE.Color('#274f7d'),
    groundColor: new THREE.Color('#091628'),
    sunColor: new THREE.Color('#ffd396'),
    sunDirection: new THREE.Vector3(-0.32, 0.34, -0.88).normalize(),
    cloudTint: new THREE.Color('#4a6e96'),
    fogColor: new THREE.Color('#10233d'),
    fogDensity: 0.0032,
    tarmacColor: new THREE.Color('#223248'),
    tarmacEmissive: new THREE.Color('#081322'),
    runwayEmissive: new THREE.Color('#07111e'),
    floodlightColor: new THREE.Color('#ffc470'),
    floodConeOpacity: 0.36,
    hedgeColor: new THREE.Color('#355c58'),
    showHedges: true,
    rainIntensity: 0.28,
    snowIntensity: 0.82,
    snowColor: new THREE.Color('#e2f2ff'),
    aurora: false,
    fuji: false,
    londonBus: false,
  },
  lhr: {
    // 伦敦 · 浓雾雨夜: Moody British emerald-slate rain fog + heavy slanting downpour + crimson double-deckers + hazy sodium-orange cones
    topColor: new THREE.Color('#040a0e'),
    midColor: new THREE.Color('#0d1c22'),
    horizonColor: new THREE.Color('#1f3b42'),
    groundColor: new THREE.Color('#050c10'),
    sunColor: new THREE.Color('#ffaa50'),
    sunDirection: new THREE.Vector3(0.28, 0.28, -0.92).normalize(),
    cloudTint: new THREE.Color('#27434a'),
    fogColor: new THREE.Color('#13252c'),
    fogDensity: 0.0052,
    tarmacColor: new THREE.Color('#131b24'),
    tarmacEmissive: new THREE.Color('#04080e'),
    runwayEmissive: new THREE.Color('#04070c'),
    floodlightColor: new THREE.Color('#ff9632'),
    floodConeOpacity: 0.48,
    hedgeColor: new THREE.Color('#143e2b'),
    showHedges: true,
    rainIntensity: 0.84,
    snowIntensity: 0.0,
    snowColor: new THREE.Color('#cbd5e1'),
    aurora: false,
    fuji: false,
    londonBus: true,
  },
  hnd: {
    // 东京羽田 · 樱花霓虹雨夜湾: Deep indigo-violet sky + rose-magenta twilight horizon + Mt. Fuji + glowing Pink Sakura grove + Tokyo Bay harbor
    topColor: new THREE.Color('#0c0822'),
    midColor: new THREE.Color('#221445'),
    horizonColor: new THREE.Color('#632964'),
    groundColor: new THREE.Color('#0b091e'),
    sunColor: new THREE.Color('#ffb4c2'),
    sunDirection: new THREE.Vector3(-0.22, 0.28, -0.93).normalize(),
    cloudTint: new THREE.Color('#5a3468'),
    fogColor: new THREE.Color('#1b1336'),
    fogDensity: 0.0028,
    tarmacColor: new THREE.Color('#1a1b34'),
    tarmacEmissive: new THREE.Color('#0c0a20'),
    runwayEmissive: new THREE.Color('#09071a'),
    floodlightColor: new THREE.Color('#ffa6b8'),
    floodConeOpacity: 0.38,
    hedgeColor: new THREE.Color('#233840'),
    showHedges: true,
    rainIntensity: 0.62,
    snowIntensity: 0.0,
    snowColor: new THREE.Color('#fbcfe8'),
    aurora: false,
    fuji: true,
    londonBus: false,
  },
  osl: {
    // 奥斯陆 · 北欧雪松暖木: Crisp sapphire fjord blue + 48 snow-dusted Nordic pines encircling plinth + warm Scandinavian timber trim + snowfall
    topColor: new THREE.Color('#030c1f'),
    midColor: new THREE.Color('#0c254a'),
    horizonColor: new THREE.Color('#1d4e7d'),
    groundColor: new THREE.Color('#051024'),
    sunColor: new THREE.Color('#ffd996'),
    sunDirection: new THREE.Vector3(0.38, 0.3, -0.87).normalize(),
    cloudTint: new THREE.Color('#2f5b85'),
    fogColor: new THREE.Color('#0c2240'),
    fogDensity: 0.0032,
    tarmacColor: new THREE.Color('#243852'),
    tarmacEmissive: new THREE.Color('#0a1a2e'),
    runwayEmissive: new THREE.Color('#0a1829'),
    floodlightColor: new THREE.Color('#ffd37a'),
    floodConeOpacity: 0.4,
    hedgeColor: new THREE.Color('#3b5f6c'),
    showHedges: false,
    rainIntensity: 0.04,
    snowIntensity: 0.88,
    snowColor: new THREE.Color('#f0f9ff'),
    aurora: false,
    fuji: false,
    londonBus: false,
  },
  kef: {
    // 雷克雅未克 · 极地极光冰原: Sweeping emerald-cyan Aurora Borealis + icy pale-cyan glazed runway + jagged volcanic basalt + arctic cyan floodlights
    topColor: new THREE.Color('#010b12'),
    midColor: new THREE.Color('#052830'),
    horizonColor: new THREE.Color('#0e605c'),
    groundColor: new THREE.Color('#03121a'),
    sunColor: new THREE.Color('#67e8f9'),
    sunDirection: new THREE.Vector3(-0.15, 0.34, -0.92).normalize(),
    cloudTint: new THREE.Color('#195d62'),
    fogColor: new THREE.Color('#072830'),
    fogDensity: 0.0026,
    tarmacColor: new THREE.Color('#2c5870'),
    tarmacEmissive: new THREE.Color('#10384c'),
    runwayEmissive: new THREE.Color('#12465c'),
    floodlightColor: new THREE.Color('#7dd3fc'),
    floodConeOpacity: 0.42,
    hedgeColor: new THREE.Color('#7fa3b8'),
    showHedges: false,
    rainIntensity: 0.02,
    snowIntensity: 0.96,
    snowColor: new THREE.Color('#cffafe'),
    aurora: true,
    fuji: false,
    londonBus: false,
  },
  pbh: {
    // 不丹帕罗 · 喜马拉雅金红暮谷: Dramatic crimson-amber Himalayan sunset + towering terraced cliffs both flanks + Bhutanese gold-crimson roofs
    topColor: new THREE.Color('#1c0c1c'),
    midColor: new THREE.Color('#4f1e29'),
    horizonColor: new THREE.Color('#b45334'),
    groundColor: new THREE.Color('#1d1016'),
    sunColor: new THREE.Color('#ffbd6b'),
    sunDirection: new THREE.Vector3(0.22, 0.24, -0.94).normalize(),
    cloudTint: new THREE.Color('#8c4338'),
    fogColor: new THREE.Color('#3b1c22'),
    fogDensity: 0.0026,
    tarmacColor: new THREE.Color('#36282e'),
    tarmacEmissive: new THREE.Color('#1a0e10'),
    runwayEmissive: new THREE.Color('#140b0e'),
    floodlightColor: new THREE.Color('#ffaa3b'),
    floodConeOpacity: 0.42,
    hedgeColor: new THREE.Color('#274730'),
    showHedges: false,
    rainIntensity: 0.0,
    snowIntensity: 0.2,
    snowColor: new THREE.Color('#fde68a'),
    aurora: false,
    fuji: false,
    londonBus: false,
  },
};

interface TrafficPlaneInstance {
  group: THREE.Group;
  strobeSprite: THREE.Sprite;
  active: boolean;
  clearing: boolean;
  clearElapsed: number;
  clearDir: number;
  targetPos: THREE.Vector3;
  basePhase: number;
}

interface CloudInstance {
  sprite: THREE.Sprite;
  speedMul: number;
  baseX: number;
  baseY: number;
  z: number;
}

interface RippleInstance {
  x: number;
  z: number;
  phase: number;
  speed: number;
  maxScale: number;
}

interface MovingRoadVehicle {
  group: THREE.Group;
  x: number;
  zStart: number;
  zEnd: number;
  stopZ: number;
  cycleSec: number;
  phaseOffset: number;
  pingPong: boolean;
}

interface MarshallerCrew {
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  phase: number;
}

interface WalkingPerson {
  group: THREE.Group;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  speed: number;
  phase: number;
}

export class WorldEnvironment {
  public readonly root = new THREE.Group();
  private readonly bankGroup = new THREE.Group();

  // 1. Midnight Museum Studio Sky Dome
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly skyUniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uEmergencyTint: { value: number };
    uLightningFlash: { value: number };
    uWeatherDarken: { value: number };
    uTime: { value: number };
  };
  private readonly skyCaptureScene: THREE.Scene;
  private readonly skyCaptureMesh: THREE.Mesh;
  private readonly starPoints: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly glideslopeInst: THREE.InstancedMesh;
  private readonly glideslopeCount = 14;

  // 2. Hero Floating Rainy-Night Museum Airport Diorama Plinth
  private readonly runwayGroup = new THREE.Group();
  private readonly brassPlaqueMat: THREE.MeshStandardMaterial;
  private readonly terminalSignMat: THREE.MeshStandardMaterial;
  private readonly hedgeMat: THREE.MeshStandardMaterial;
  private readonly busBodyMat: THREE.MeshStandardMaterial;
  private wetTarmacMat: THREE.MeshStandardMaterial | null = null;
  private rwyMat: THREE.MeshStandardMaterial | null = null;
  private highConeMat: THREE.ShaderMaterial | null = null;
  private streetConeMat: THREE.ShaderMaterial | null = null;
  private floodPoolMat: THREE.MeshBasicMaterial | null = null;
  private regionalGroundMat: THREE.MeshStandardMaterial | null = null;
  private hedgeInst: THREE.InstancedMesh | null = null;
  private londonBusUpperDeck: THREE.Group | null = null;
  private londonEyeWheel: THREE.Group | null = null;
  private stLawrenceBarge: THREE.Group | null = null;
  private readonly bridgeCars: THREE.Group[] = [];
  private readonly lagoonSteamSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseZ: number; phase: number }> = [];

  // 6 Unmistakably Distinct Per-Airport Diorama Landmark Groups (only 1 active at a time!)
  private readonly yulGroup = new THREE.Group();
  private readonly lhrGroup = new THREE.Group();
  private readonly hndGroup = new THREE.Group();
  private readonly oslGroup = new THREE.Group();
  private readonly kefGroup = new THREE.Group();
  private readonly pbhGroup = new THREE.Group();
  private readonly fujiGroup = new THREE.Group();
  private readonly auroraGroup = new THREE.Group();
  private readonly auroraMaterials: THREE.ShaderMaterial[] = [];

  // Animated diorama elements
  private readonly rabbitSprites: THREE.Sprite[] = [];
  private readonly papiSprites: THREE.Sprite[] = [];
  private atcBeaconSprite: THREE.Sprite | null = null;
  private atcRadarPivot: THREE.Group | null = null;
  private readonly atcRedBeacons: THREE.Sprite[] = [];
  private followMeBeacon: THREE.Sprite | null = null;
  private windsockPivot: THREE.Group | null = null;
  private readonly movingVehicles: MovingRoadVehicle[] = [];
  private readonly marshallers: MarshallerCrew[] = [];
  private readonly walkers: WalkingPerson[] = [];
  private readonly ripples: RippleInstance[] = [];
  private rippleInst: THREE.InstancedMesh | null = null;
  private readonly scratchDummy = new THREE.Object3D();
  private readonly scratchColor = new THREE.Color();

  // Soft nocturnal passing cloud wisps
  private readonly clouds: CloudInstance[] = [];
  private readonly cloudMaterials: THREE.SpriteMaterial[] = [];

  // Pooled 3D Traffic Aircraft in approach corridor
  private readonly trafficPool: TrafficPlaneInstance[] = [];
  private lastTrafficKey = '';

  // Dense Crisp Slanting Falling Rain Streaks (single LineSegments draw call!)
  private readonly rainLines: THREE.LineSegments;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainPositions: Float32Array;
  private readonly rainVelocities: Float32Array;
  private readonly rainCount = 720;

  // Backlit swirling snowflakes (active in 'snow' weather!)
  private readonly snowPoints: THREE.Points;
  private readonly snowGeo: THREE.BufferGeometry;
  private readonly snowMat: THREE.PointsMaterial;
  private readonly snowPositions: Float32Array;
  private readonly snowCount = 460;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private disposed = false;

  // State tracking
  private currentScenarioId = '';
  private currentWeather: WeatherType = 'rain';
  private targetAtmosphere: AirportAtmosphere = ATMOSPHERES.yul;
  private targetAxis = 0;
  private currentBankRad = 0;
  private targetRunwayZ = -42.0;
  private targetRunwayY = -9.6;
  private currentRunwayZ = -42.0;
  private currentRunwayY = -9.6;
  private targetPitchRad = 0.015;
  private currentPitchRad = 0.015;
  private flightSpeed = 1.0;
  private currentWind = 0;
  private isIceMode = false;
  private isCrashed = false;
  private isWon = false;
  private isLobby = true;
  private externalView = false;
  private emergencyTint = 0;

  // Storm lightning flash + delayed distant thunder trigger
  private lightningCooldown = 3.5;
  private lightningAge = -1;
  private thunderPendingDelay = -1;
  private lightningIntensity = 0;
  private onThunderCb?: () => void;

  constructor(private readonly textures: CockpitTextureBank, onThunder?: () => void) {
    this.onThunderCb = onThunder;
    this.root.add(this.bankGroup);

    const initialAtmo = ATMOSPHERES.yul;

    // 1. Nocturnal Midnight-Navy Museum Gallery Studio Sky Dome (ZERO tiled ground plane, ZERO hard horizon seam!)
    this.skyUniforms = {
      uTopColor: { value: initialAtmo.topColor.clone() },
      uMidColor: { value: initialAtmo.midColor.clone() },
      uHorizonColor: { value: initialAtmo.horizonColor.clone() },
      uGroundColor: { value: initialAtmo.groundColor.clone() },
      uSunColor: { value: initialAtmo.sunColor.clone() },
      uSunDir: { value: initialAtmo.sunDirection.clone() },
      uEmergencyTint: { value: 0 },
      uLightningFlash: { value: 0 },
      uWeatherDarken: { value: 0 },
      uTime: { value: 0 },
    };

    this.skyMaterial = this.trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        uniforms: this.skyUniforms,
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uGroundColor;
          uniform vec3 uSunColor;
          uniform vec3 uSunDir;
          uniform float uEmergencyTint;
          uniform float uLightningFlash;
          uniform float uWeatherDarken;
          uniform float uTime;
          varying vec3 vWorldDir;

          void main() {
            vec3 dir = normalize(vWorldDir);
            vec3 sunDir = normalize(uSunDir);
            float h = dir.y;

            // Smooth museum midnight-navy radial studio gradient (matches ref-c5a4c211 deep gallery backdrop!)
            vec3 col;
            if (h >= 0.0) {
              float t1 = smoothstep(0.0, 0.28, h);
              float t2 = smoothstep(0.18, 0.78, h);
              col = mix(uHorizonColor, uMidColor, t1);
              col = mix(col, uTopColor, t2);
            } else {
              float tg = smoothstep(0.0, -0.42, h);
              col = mix(uHorizonColor, uGroundColor, tg);
            }

            // Brooding storm darkening when 'storm' weather is active
            col *= (1.0 - clamp(uWeatherDarken, 0.0, 0.6));

            // Soft gallery rim glow behind the diorama center & gentle warm floor bounce for rich metallic IBL
            float rimGlow = exp(-abs(h + 0.06) * 5.2);
            float fwdGlow = pow(max(dot(dir, normalize(vec3(0.0, -0.05, -1.0))), 0.0), 2.4);
            col += uHorizonColor * rimGlow * (0.28 + 0.34 * fwdGlow) * (1.0 - uWeatherDarken * 0.45);

            // Subtle moonlit nocturnal cloud-deck halo (keeps IBL specular reflections crisp on wet puddles & aircraft)
            float moonDot = max(dot(dir, sunDir), 0.0);
            float m4 = pow(moonDot, 4.0);
            float m24 = pow(moonDot, 24.0);
            col += uSunColor * (m4 * 0.045 + m24 * 0.14) * smoothstep(-0.08, 0.2, h);

            // Electric distant sheet-lightning illumination across upper storm sky dome!
            if (uLightningFlash > 0.005) {
              float upperArc = smoothstep(-0.04, 0.45, h) * (0.55 + 0.45 * fwdGlow);
              col += vec3(0.72, 0.86, 1.0) * uLightningFlash * upperArc * 0.92;
            }

            // Subtle emergency crimson atmospheric wash on crash
            col = mix(col, vec3(0.38, 0.03, 0.03), clamp(uEmergencyTint, 0.0, 0.58));

            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );

    const skyGeo = this.trackGeo(new THREE.SphereGeometry(380, 32, 24));
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    skyMesh.renderOrder = 2;
    this.bankGroup.add(skyMesh);

    this.skyCaptureScene = new THREE.Scene();
    this.skyCaptureMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyCaptureScene.add(this.skyCaptureMesh);

    // 1b. Crisp Starry Sky Field (320 stars in upper hemisphere, visible ONLY during 'clear' weather!)
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    const starCols = new Float32Array(starCount * 3);
    let sSeed = 7109;
    const sRand = () => {
      sSeed = (sSeed * 16807) % 2147483647;
      return (sSeed - 1) / 2147483646;
    };
    for (let i = 0; i < starCount; i++) {
      const theta = sRand() * Math.PI * 2;
      const phi = 0.08 + Math.pow(sRand(), 0.72) * (Math.PI * 0.44);
      const r = 235;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPos[i * 3 + 1] = Math.sin(phi) * r;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
      const tint = sRand();
      const bright = 0.55 + sRand() * 0.45;
      starCols[i * 3] = (tint > 0.75 ? 1.0 : 0.82) * bright;
      starCols[i * 3 + 1] = (tint > 0.75 ? 0.92 : 0.92) * bright;
      starCols[i * 3 + 2] = (tint > 0.75 ? 0.78 : 1.0) * bright;
    }
    const starGeo = this.trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCols, 3));
    this.starMat = this.trackMat(
      new THREE.PointsMaterial({
        size: 1.85,
        vertexColors: true,
        map: this.textures.glowSpriteMap,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      })
    );
    this.starPoints = new THREE.Points(starGeo, this.starMat);
    this.starPoints.visible = false;
    this.bankGroup.add(this.starPoints);

    // 1c. Subtle Dotted Cyan-Emerald ILS Glideslope Approach Path Line (visible in External view!)
    const glideGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.06, 1.15));
    const glideMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.glideslopeInst = new THREE.InstancedMesh(glideGeo, glideMat, this.glideslopeCount);
    this.glideslopeInst.frustumCulled = false;
    this.glideslopeInst.visible = false;
    this.bankGroup.add(this.glideslopeInst);

    // Dynamic materials swapped per airport
    this.brassPlaqueMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.getBrassPlaqueTexture('yul'),
        emissiveMap: this.textures.getBrassPlaqueTexture('yul'),
        emissive: '#e8bf64',
        emissiveIntensity: 0.66,
        roughness: 0.3,
        metalness: 0.68,
      })
    );
    this.terminalSignMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.getTerminalSignTexture('yul'),
        emissiveMap: this.textures.getTerminalSignTexture('yul'),
        emissive: '#ffffff',
        emissiveIntensity: 1.38,
        roughness: 0.18,
        metalness: 0.06,
      })
    );
    this.hedgeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: initialAtmo.hedgeColor.clone(),
        roughness: 0.84,
        metalness: 0.04,
      })
    );
    this.busBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.34,
        metalness: 0.24,
      })
    );

    // 2. Subtle Misty Mt. Fuji (HND) & Shimmering Aurora Borealis Curtains (KEF)
    this.buildFuji();
    this.bankGroup.add(this.fujiGroup);

    this.buildAurora();
    this.bankGroup.add(this.auroraGroup);

    // 3. Hero Floating Rainy-Night Museum Airport Diorama (Walnut Plinth, Brass Plaque, Wet Reflections, Volumetric Floodlights, Terminal, Tower, Hangars, Hedges)
    this.buildDioramaPlinthAndAirport();
    this.bankGroup.add(this.runwayGroup);

    // 4. Subtle Drifting Nocturnal Cloud Wisps (keeps forward depth motion tangible in cockpit & external!)
    this.buildClouds();

    // 5. Pooled 3D Traffic Aircraft in approach corridor
    this.buildTrafficPool();

    // 6. Dense Crisp Slanting Falling Rain Streaks (960 streaks, 1 ultra-fast LineSegments draw call!)
    this.rainPositions = new Float32Array(this.rainCount * 2 * 3);
    this.rainVelocities = new Float32Array(this.rainCount);
    const rainColors = new Float32Array(this.rainCount * 2 * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 66;
      const ry = -6 + Math.random() * 28;
      const rz = -56 + Math.random() * 76;
      const len = 1.05 + Math.random() * 0.95;
      this.rainVelocities[i] = 20 + Math.random() * 12;

      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx;
      this.rainPositions[idx + 4] = ry + len;
      this.rainPositions[idx + 5] = rz;

      // Bright silvery-blue drop head -> soft fading translucent tail (just like ref-c5a4c211!)
      const b = 0.72 + Math.random() * 0.28;
      rainColors[idx] = 0.78 * b;
      rainColors[idx + 1] = 0.89 * b;
      rainColors[idx + 2] = 1.0 * b;
      rainColors[idx + 3] = 0.12 * b;
      rainColors[idx + 4] = 0.22 * b;
      rainColors[idx + 5] = 0.36 * b;
    }
    this.rainGeo = this.trackGeo(new THREE.BufferGeometry());
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainGeo.setAttribute('color', new THREE.BufferAttribute(rainColors, 3));
    this.rainMat = this.trackMat(
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.bankGroup.add(this.rainLines);

    // 7. Backlit Snow / Sleet Flakes (blended in on KEF, OSL, YUL & Ice module)
    this.snowPositions = new Float32Array(this.snowCount * 3);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 56;
      this.snowPositions[i * 3 + 1] = -4 + Math.random() * 24;
      this.snowPositions[i * 3 + 2] = -52 + Math.random() * 68;
    }
    this.snowGeo = this.trackGeo(new THREE.BufferGeometry());
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = this.trackMat(
      new THREE.PointsMaterial({
        color: '#e0f2fe',
        size: 0.19,
        map: this.textures.glowSpriteMap,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.snowPoints = new THREE.Points(this.snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.bankGroup.add(this.snowPoints);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private makeLightSprite(color: string, scale: number, hdrBoost = 2.0): THREE.Sprite {
    const c = new THREE.Color(color).multiplyScalar(hdrBoost);
    const mat = this.trackMat(
      new THREE.SpriteMaterial({
        map: this.textures.glowSpriteMap,
        color: c,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
    );
    const sp = new THREE.Sprite(mat);
    sp.scale.set(scale, scale, 1);
    return sp;
  }

  private makeWetReflectionQuad(
    width: number,
    length: number,
    color: string,
    opacity: number
  ): THREE.Mesh {
    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.wetReflectionStreakMap,
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(width, length)), mat);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  private createVolumetricConeMaterial(colorHex: string, opacity: number): THREE.ShaderMaterial {
    return this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color(colorHex) },
          uOpacity: { value: opacity },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mvPos.xyz;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            // Soft Fresnel edge fade eliminates hard silhouette lines on light cones!
            vec3 viewDir = normalize(vViewPos);
            float ndotv = abs(dot(normalize(vNormalView), viewDir));
            float edgeSoft = pow(ndotv, 1.55);
            // Bright near halogen lamp apex (vUv.y = 1), smoothly dissolving down into wet puddle pool (vUv.y = 0)
            float vertFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
            float alpha = edgeSoft * vertFade * uOpacity;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      })
    );
  }

  private buildDioramaPlinthAndAirport(): void {
    // Inner Airport Core stays strictly at x in [-24.5, +27.5] (52w), z in [-50.0, +18.0] (68l) -> center (1.5, -16.0).
    // Grand Regional Museum Plinth expands cleanly around LEFT, RIGHT & FAR REAR so EVERY iconic regional landmark
    // (Mt. Fuji, Tokyo Bay Bridge, St. Lawrence River, Big Ben & London Eye, Oslo Fjord, Blue Lagoon, Himalayan Dzong)
    // sits PHYSICALLY INSIDE the wooden display box!
    // Grand Plinth bounds: x in [-52.5, +55.5] (108w, cx=+1.5), z in [-104.0, +22.0] (126l, cz=-41.0)!
    const cx = 1.5;
    const airportCz = -16.0;
    const airportW = 52.0;
    const airportL = 68.0;

    const grandCz = -41.0;
    const grandInnerW = 108.0;
    const grandInnerL = 126.0;
    const outerW = 111.6;
    const outerL = 129.6;

    // -------------------------------------------------------------------------
    // A. GRAND REGIONAL DARK-WALNUT MUSEUM DISPLAY PLINTH + CUTAWAY STRATA + ENGRAVED BRASS PLAQUES
    // -------------------------------------------------------------------------
    const walnutSkirtMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#5c3c22',
        emissive: '#26160a',
        emissiveIntensity: 0.45,
        map: this.textures.walnutWoodMap,
        bumpMap: this.textures.walnutWoodBump,
        bumpScale: 0.04,
        roughness: 0.58,
        metalness: 0.08,
      })
    );
    const walnutRimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#a87846',
        emissive: '#593616',
        emissiveIntensity: 0.52,
        map: this.textures.walnutWoodMap,
        bumpMap: this.textures.walnutWoodBump,
        bumpScale: 0.025,
        roughness: 0.42,
        metalness: 0.1,
      })
    );
    const strataMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1e2430',
        emissive: '#0c1018',
        emissiveIntensity: 0.3,
        roughness: 0.88,
        metalness: 0.08,
      })
    );
    const ebonyBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0d0907',
        roughness: 0.88,
        metalness: 0.06,
      })
    );
    const darkBronzeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2e1e0b',
        roughness: 0.45,
        metalness: 0.68,
      })
    );

    // Dark cutaway earth/bedrock cross-section band right beneath the regional terrain
    const earthStrata = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(outerW - 1.2, 1.45, outerL - 1.2)),
      strataMat
    );
    earthStrata.position.set(cx, -0.88, grandCz);
    this.runwayGroup.add(earthStrata);

    // Main thick sculpted dark-walnut wooden museum display base
    const woodSlab = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(outerW, 4.4, outerL)), walnutSkirtMat);
    woodSlab.position.set(cx, -3.55, grandCz);
    this.runwayGroup.add(woodSlab);

    // Recessed dark ebony museum shadow pedestal underneath
    const shadowFoot = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(outerW - 4.4, 1.25, outerL - 4.4)),
      ebonyBaseMat
    );
    shadowFoot.position.set(cx, -6.35, grandCz);
    this.runwayGroup.add(shadowFoot);

    // Beveled warm-walnut perimeter tray lip framing all 4 sides cleanly above the regional landscape!
    const rimH = 0.42;
    const rimT = 1.8;
    const frontRim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(outerW, rimH, rimT)), walnutRimMat);
    frontRim.position.set(cx, 0.04, grandCz + outerL / 2 - rimT / 2);
    const backRim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(outerW, rimH, rimT)), walnutRimMat);
    backRim.position.set(cx, 0.04, grandCz - outerL / 2 + rimT / 2);
    const leftRim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(rimT, rimH, grandInnerL)), walnutRimMat);
    leftRim.position.set(cx - outerW / 2 + rimT / 2, 0.04, grandCz);
    const rightRim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(rimT, rimH, grandInnerL)), walnutRimMat);
    rightRim.position.set(cx + outerW / 2 - rimT / 2, 0.04, grandCz);
    this.runwayGroup.add(frontRim, backRim, leftRim, rightRim);

    // Proportional Front (+Z) Engraved Brushed-Brass Museum Nameplate Plaque (exact 8:1 -> 28.0 x 3.5!)
    const frontPlaqueBacking = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(28.6, 3.85, 0.28)),
      darkBronzeMat
    );
    frontPlaqueBacking.position.set(11.0, -3.5, grandCz + outerL / 2 + 0.08);
    const frontPlaqueFace = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(28.0, 3.5)),
      this.brassPlaqueMat
    );
    frontPlaqueFace.position.set(11.0, -3.5, grandCz + outerL / 2 + 0.24);
    this.runwayGroup.add(frontPlaqueBacking, frontPlaqueFace);

    // Right (+X) Flank Engraved Brushed-Brass Plaque (exact 8:1 -> 24.0 x 3.0) for side orbits!
    const sidePlaqueBacking = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.28, 3.35, 24.6)),
      darkBronzeMat
    );
    sidePlaqueBacking.position.set(cx + outerW / 2 + 0.08, -3.5, grandCz);
    const sidePlaqueFace = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(24.0, 3.0)),
      this.brassPlaqueMat
    );
    sidePlaqueFace.rotation.y = Math.PI / 2;
    sidePlaqueFace.position.set(cx + outerW / 2 + 0.24, -3.5, grandCz);
    this.runwayGroup.add(sidePlaqueBacking, sidePlaqueFace);

    // Outer Grand Regional Landscape Base Deck (108 x 126 at y=-0.18, dynamically tinted per airport!)
    this.regionalGroundMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#22344a',
        emissive: '#0c1828',
        emissiveIntensity: 0.45,
        roughness: 0.82,
        metalness: 0.08,
      })
    );
    const regionalDeck = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(grandInnerW, grandInnerL)),
      this.regionalGroundMat
    );
    regionalDeck.rotation.x = -Math.PI / 2;
    regionalDeck.position.set(cx, -0.18, grandCz);
    this.runwayGroup.add(regionalDeck);

    // Concrete retaining seawall / airport island platform lifting the inner 52x68 airport cleanly 0.16u above regional terrain!
    const islandSeawall = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(airportW + 0.6, 0.22, airportL + 0.6)),
      strataMat
    );
    islandSeawall.position.set(cx, -0.14, airportCz);
    this.runwayGroup.add(islandSeawall);

    // -------------------------------------------------------------------------
    // B. SLEEK WET MIDNIGHT-ASPHALT INNER AIRPORT DECK & SHIMMERING RUNWAY + CURB SIDEWALK
    // -------------------------------------------------------------------------
    const wetTarmacMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#223248',
        emissive: '#081322',
        emissiveIntensity: 0.72,
        map: this.textures.wetAsphaltMap,
        roughnessMap: this.textures.wetAsphaltRoughness,
        roughness: 1.0,
        metalness: 0.34,
        envMapIntensity: 1.5,
      })
    );
    this.wetTarmacMat = wetTarmacMat;
    const tarmacDeck = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(airportW, airportL)), wetTarmacMat);
    tarmacDeck.rotation.x = -Math.PI / 2;
    tarmacDeck.position.set(cx, -0.02, airportCz);
    this.runwayGroup.add(tarmacDeck);

    // Raised wet concrete sidewalk curbs bordering terminal curbside & left fuel/cargo ramp
    const curbMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#344154',
        map: this.textures.airportConcreteMap,
        roughness: 0.4,
        metalness: 0.14,
      })
    );
    const termSidewalk = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.6, 0.16, 33.0)), curbMat);
    termSidewalk.position.set(17.4, 0.05, -22.5);
    this.runwayGroup.add(termSidewalk);

    // Wet Illuminated Runway (5.8 x 56.0, centered on x=0 so nose touches down dead-center!)
    const rwyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.runwayMap,
        bumpMap: this.textures.runwayBump,
        bumpScale: 0.035,
        roughnessMap: this.textures.wetAsphaltRoughness,
        emissive: '#07111e',
        emissiveIntensity: 0.75,
        roughness: 0.78,
        metalness: 0.24,
        envMapIntensity: 1.45,
      })
    );
    this.rwyMat = rwyMat;
    const rwy = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(5.8, 56.0)), rwyMat);
    rwy.rotation.x = -Math.PI / 2;
    rwy.position.set(0, 0.015, -18.0);
    this.runwayGroup.add(rwy);

    // Parallel Taxiway + 3 Angled Turnoffs + Batched Yellow Taxi/Apron Lines (1 InstancedMesh!)
    const taxiMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#151f2e',
        roughnessMap: this.textures.wetAsphaltRoughness,
        roughness: 0.75,
        metalness: 0.28,
      })
    );
    const taxiStrip = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(2.9, 54.0)), taxiMat);
    taxiStrip.rotation.x = -Math.PI / 2;
    taxiStrip.position.set(6.8, 0.008, -18.0);
    this.runwayGroup.add(taxiStrip);

    const turnoffGeo = this.trackGeo(new THREE.PlaneGeometry(1.9, 6.2));
    for (const tz of [4.0, -16.0, -36.0]) {
      const turnoff = new THREE.Mesh(turnoffGeo, taxiMat);
      turnoff.rotation.x = -Math.PI / 2;
      turnoff.rotation.z = -0.58;
      turnoff.position.set(3.5, 0.01, tz);
      this.runwayGroup.add(turnoff);
    }

    // Batch ALL yellow painted taxiway centerlines, jetbridge nosewheel T-lines & left service-road lines into 1 InstancedMesh!
    const unitPlaneGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    unitPlaneGeo.rotateX(-Math.PI / 2);
    const yellowLineMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.82 })
    );
    const yellowLines: Array<[number, number, number, number]> = [
      // Right parallel taxiway centerline
      [6.8, -18.0, 0.14, 52.0],
      // Left service apron lane & ramp boundary markings (balances left side richness!)
      [-6.8, -14.0, 0.14, 50.0],
      [-9.8, -14.0, 0.12, 46.0],
      [-12.2, -9.2, 5.2, 0.12],
      [-12.2, 3.2, 5.2, 0.12],
      [-12.2, 12.2, 5.2, 0.12],
    ];
    for (let g = 0; g < 4; g++) {
      const gz = -11.5 - g * 7.2;
      yellowLines.push([10.2, gz, 2.6, 0.12], [11.4, gz, 0.12, 1.3]);
    }
    const yellowInst = new THREE.InstancedMesh(unitPlaneGeo, yellowLineMat, yellowLines.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < yellowLines.length; i++) {
      const [lx, lz, lw, ll] = yellowLines[i];
      dummy.position.set(lx, 0.024, lz);
      dummy.scale.set(lw, 1, ll);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      yellowInst.setMatrixAt(i, dummy.matrix);
    }
    yellowInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(yellowInst);

    // Crisp White Painted Zebra Crosswalks batched into 1 InstancedMesh (10 bars -> 1 draw call!)
    const stripeMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#dbeafe', transparent: true, opacity: 0.84 })
    );
    const zebraInst = new THREE.InstancedMesh(unitPlaneGeo, stripeMat, 10);
    let zi = 0;
    for (const czCross of [-7.5, -31.5]) {
      for (let s = 0; s < 5; s++) {
        dummy.position.set(23.5, 0.025, czCross + (s - 2) * 0.68);
        dummy.scale.set(2.8, 1, 0.36);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        zebraInst.setMatrixAt(zi++, dummy.matrix);
      }
    }
    zebraInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(zebraInst);

    // -------------------------------------------------------------------------
    // C. BATCHED RUNWAY LEDs, RABBIT STROBES, PAPI & MIRRORED WET PUDDLE REFLECTIONS
    // -------------------------------------------------------------------------
    const edgeReflWarmMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.wetReflectionStreakMap,
        color: '#ffe8b8',
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const edgeReflInst = new THREE.InstancedMesh(unitPlaneGeo, edgeReflWarmMat, 28);

    // Batch ALL 50 static Runway Edge (28) + Green Threshold (7) + Centerline (11) + Red ALSF-2 Wing Bar (4) LEDs into ONE InstancedMesh!
    const staticLedGeo = this.trackGeo(new THREE.SphereGeometry(0.18, 7, 6));
    const staticLedMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    const staticLedInst = new THREE.InstancedMesh(staticLedGeo, staticLedMat, 50);
    const cWarm = new THREE.Color('#fff7ed').multiplyScalar(1.55);
    const cAmber = new THREE.Color('#fbbf24').multiplyScalar(1.65);
    const cGreen = new THREE.Color('#22c55e').multiplyScalar(1.75);
    const cCool = new THREE.Color('#e0f2fe').multiplyScalar(1.4);
    const cRed = new THREE.Color('#ef4444').multiplyScalar(1.75);

    let ledIdx = 0;
    // 14 pairs of Runway Edge LEDs + wet mirrored reflection columns directly beneath every lamp!
    for (let i = 0; i < 14; i++) {
      const z = 8.5 - i * 4.05;
      const col = i >= 11 ? cAmber : cWarm;

      dummy.position.set(-3.05, 0.18, z);
      dummy.scale.set(1.0, 1.0, 1.0);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, col);

      dummy.position.set(3.05, 0.18, z);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, col);

      dummy.position.set(-3.05, 0.032, z + 0.35);
      dummy.scale.set(1.05, 1, 2.6);
      dummy.updateMatrix();
      edgeReflInst.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(3.05, 0.032, z + 0.35);
      dummy.updateMatrix();
      edgeReflInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    edgeReflInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(edgeReflInst);

    // 7 Green Threshold LEDs (z = +10.0) + Emerald Wet-Puddle Wash!
    for (let i = -3; i <= 3; i++) {
      dummy.position.set(i * 0.85, 0.2, 10.0);
      dummy.scale.set(1.22, 1.22, 1.22);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, cGreen);
    }
    const greenWash = this.makeWetReflectionQuad(6.6, 4.2, '#22c55e', 0.42);
    greenWash.position.set(0, 0.034, 10.6);
    this.runwayGroup.add(greenWash);

    // 11 Centerline Runway LEDs
    for (let i = 0; i < 11; i++) {
      dummy.position.set(0, 0.12, 7.0 - i * 5.0);
      dummy.scale.set(0.75, 0.75, 0.75);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, cCool);
    }

    // Approach Lead-in Rabbit Strobes (5 animated Sprites) + 4 Red ALSF-2 Wing Bar LEDs in batch!
    for (let i = 0; i < 5; i++) {
      const z = 17.2 - i * 1.5;
      const strobe = this.makeLightSprite('#ffffff', 1.05, 2.2);
      strobe.position.set(0, 0.26, z);
      this.rabbitSprites.push(strobe);
      this.runwayGroup.add(strobe);

      if (i === 3 || i === 4) {
        dummy.position.set(-2.0, 0.2, z);
        dummy.scale.set(1.15, 1.15, 1.15);
        dummy.updateMatrix();
        staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
        staticLedInst.setColorAt(ledIdx++, cRed);

        dummy.position.set(2.0, 0.2, z);
        dummy.updateMatrix();
        staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
        staticLedInst.setColorAt(ledIdx++, cRed);
      }
    }
    staticLedInst.instanceMatrix.needsUpdate = true;
    if (staticLedInst.instanceColor) staticLedInst.instanceColor.needsUpdate = true;
    this.runwayGroup.add(staticLedInst);

    const redApproachWash = this.makeWetReflectionQuad(5.6, 3.8, '#ef4444', 0.34);
    redApproachWash.position.set(0, 0.033, 12.6);
    this.runwayGroup.add(redApproachWash);

    // 4-Bulb PAPI Glide Slope Array + Wet Reflections
    for (let i = 0; i < 4; i++) {
      const papi = this.makeLightSprite(i < 2 ? '#ffffff' : '#ef4444', 0.96, 2.2);
      papi.position.set(-4.35 - i * 0.78, 0.34, 3.5);
      this.papiSprites.push(papi);
      this.runwayGroup.add(papi);
    }
    const papiWash = this.makeWetReflectionQuad(3.8, 2.4, '#f87171', 0.3);
    papiWash.position.set(-5.5, 0.032, 4.1);
    this.runwayGroup.add(papiWash);

    // Instanced Blue Taxiway Edge Lights + Cobalt Wet Puddle Reflections
    const taxiLightGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 6, 6));
    const taxiLightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', toneMapped: false }));
    const taxiLights = new THREE.InstancedMesh(taxiLightGeo, taxiLightMat, 24);
    const blueReflMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.wetReflectionStreakMap,
        color: '#38bdf8',
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const blueReflInst = new THREE.InstancedMesh(unitPlaneGeo, blueReflMat, 24);
    for (let i = 0; i < 12; i++) {
      const tz = 6.5 - i * 4.55;
      dummy.position.set(5.35, 0.14, tz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      taxiLights.setMatrixAt(i * 2, dummy.matrix);
      dummy.position.set(5.35, 0.031, tz + 0.28);
      dummy.scale.set(0.7, 1, 2.0);
      dummy.updateMatrix();
      blueReflInst.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(8.25, 0.14, tz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      taxiLights.setMatrixAt(i * 2 + 1, dummy.matrix);
      dummy.position.set(8.25, 0.031, tz + 0.28);
      dummy.scale.set(0.7, 1, 2.0);
      dummy.updateMatrix();
      blueReflInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    taxiLights.instanceMatrix.needsUpdate = true;
    blueReflInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(taxiLights, blueReflInst);

    // -------------------------------------------------------------------------
    // D. HANDCRAFTED MINIATURE AIRPORT ARCHITECTURE, VOLUMETRIC LAMPS & STREETLIFE
    //    (ZERO extra PointLights -> blazing 55–90 FPS on Intel Iris Xe!)
    // -------------------------------------------------------------------------
    this.buildTerminalAndCurbside();
    this.buildAtcTower();
    this.buildHangarsAndGroundVehicles();
    this.buildFloodlightMastsAndStreetlamps();
    this.buildPerimeterHedgesAndGuardrails();
    this.buildWetPuddleRipples();
    this.buildPerAirportFlavorProps();

    this.runwayGroup.position.set(0, this.currentRunwayY, this.currentRunwayZ);
  }

  private buildTerminalAndCurbside(): void {
    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8896a8',
        map: this.textures.airportConcreteMap,
        roughness: 0.62,
        metalness: 0.18,
      })
    );
    const roofDarkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1e2836',
        roughnessMap: this.textures.wetAsphaltRoughness,
        roughness: 0.52,
        metalness: 0.34,
      })
    );
    const acUnitMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        roughness: 0.56,
        metalness: 0.24,
      })
    );
    const darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1e293b',
        roughness: 0.42,
        metalness: 0.72,
      })
    );
    const interiorGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.terminalInteriorMap,
        emissiveMap: this.textures.terminalInteriorMap,
        emissive: '#ffdca8',
        emissiveIntensity: 1.08,
        roughness: 0.14,
        metalness: 0.42,
      })
    );

    const term = new THREE.Group();
    term.position.set(17.4, 0.12, -22.5);

    // Main luminous glass-walled 2-story terminal concourse
    const concourseBody = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(6.8, 3.2, 29.0)),
      interiorGlassMat
    );
    concourseBody.position.y = 1.6;

    // Sculpted solid concrete lower plinth & overhanging cantilevered wet roof parapet
    const basePlinth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.1, 0.36, 29.4)), concreteMat);
    basePlinth.position.y = 0.18;
    const roofOverhang = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.2, 0.34, 30.8)), roofDarkMat);
    roofOverhang.position.y = 3.34;
    const roofTrim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.35, 0.12, 30.95)), concreteMat);
    roofTrim.position.y = 3.54;

    // Iconic Luminous Airport Neon Fascia Signboards (8:1 aspect matching getTerminalSignTexture!)
    // Airside sign facing runway (-X)
    const airsideSign = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(16.0, 2.0)),
      this.terminalSignMat
    );
    airsideSign.rotation.y = -Math.PI / 2;
    airsideSign.position.set(-4.15, 3.38, 0);
    // Front gable sign facing Lobby camera (+Z)!
    const frontSign = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(7.6, 0.95)),
      this.terminalSignMat
    );
    frontSign.position.set(0, 3.38, 15.46);
    // Curbside sign facing drop-off road (+X)
    const curbSign = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(14.4, 1.8)),
      this.terminalSignMat
    );
    curbSign.rotation.y = Math.PI / 2;
    curbSign.position.set(4.15, 3.38, 0);
    term.add(concourseBody, basePlinth, roofOverhang, roofTrim, airsideSign, frontSign, curbSign);

    // Miniature Rooftop Storytelling Details (homage to ref-c5a4c211 rooftop HVAC boxes & water tower!)
    const penthouse = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.4, 1.05, 8.2)), concreteMat);
    penthouse.position.set(0.4, 4.05, -2.5);
    const penthouseRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.6, 0.14, 8.4)), roofDarkMat);
    penthouseRoof.position.set(0.4, 4.62, -2.5);
    term.add(penthouse, penthouseRoof);

    // 4 White-Grey Dual-Fan Rooftop HVAC AC Units
    const acBoxGeo = this.trackGeo(new THREE.BoxGeometry(1.15, 0.62, 1.55));
    const fanDiskGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 10));
    for (const az of [9.0, 5.8, -8.8, -11.4]) {
      const ac = new THREE.Mesh(acBoxGeo, acUnitMat);
      ac.position.set(-1.1, 3.85, az);
      const fanA = new THREE.Mesh(fanDiskGeo, darkMetalMat);
      fanA.rotation.z = Math.PI / 2;
      fanA.position.set(-1.68, 3.88, az - 0.34);
      const fanB = new THREE.Mesh(fanDiskGeo, darkMetalMat);
      fanB.rotation.z = Math.PI / 2;
      fanB.position.set(-1.68, 3.88, az + 0.34);
      term.add(ac, fanA, fanB);
    }

    // Rooftop Communications Satellite Dish + Antenna Mast + Blinking Red Roof Beacons
    const dishPole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.06, 0.08, 1.6, 8)), darkMetalMat);
    dishPole.position.set(1.2, 4.35, 10.6);
    const dishCone = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.68, 0.34, 14, 1, true)),
      acUnitMat
    );
    dishCone.position.set(1.2, 5.05, 10.6);
    dishCone.rotation.set(0.55, 0, -0.45);
    term.add(dishPole, dishCone);

    for (const [bx, bz] of [
      [-3.7, 14.5],
      [-3.7, -14.5],
      [3.7, 14.5],
    ]) {
      const ob = this.makeLightSprite('#ef4444', 0.68, 2.1);
      ob.position.set(bx, 3.9, bz);
      this.atcRedBeacons.push(ob);
      term.add(ob);
    }

    // 4 Illuminated Glass Jetbridges extending onto wet apron
    const jbTunnelGeo = this.trackGeo(new THREE.BoxGeometry(4.4, 0.82, 0.84));
    const jbGlowGeo = this.trackGeo(new THREE.BoxGeometry(4.2, 0.32, 0.88));
    const jbGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fde68a' }));
    const jbLegGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 1.4, 8));
    for (let g = 0; g < 4; g++) {
      const gz = 11.0 - g * 7.2;
      const jb = new THREE.Mesh(jbTunnelGeo, concreteMat);
      jb.position.set(-5.3, 1.68, gz);
      const jbWin = new THREE.Mesh(jbGlowGeo, jbGlowMat);
      jbWin.position.set(-5.3, 1.72, gz);
      const cab = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.85, 0.96, 1.08)), darkMetalMat);
      cab.position.set(-7.4, 1.66, gz);
      const leg = new THREE.Mesh(jbLegGeo, darkMetalMat);
      leg.position.set(-6.8, 0.68, gz);
      term.add(jb, jbWin, cab, leg);
    }

    this.runwayGroup.add(term);

    // Shimmering Wet-Apron Mirror Reflections directly in front of Terminal Neon Sign & Lounge Windows!
    const termWarmRefl = this.makeWetReflectionQuad(7.6, 28.0, '#ffbe66', 0.34);
    termWarmRefl.position.set(11.4, 0.033, -22.5);
    const termCyanRefl = this.makeWetReflectionQuad(4.8, 20.0, '#2dd4bf', 0.26);
    termCyanRefl.position.set(10.2, 0.035, -22.5);
    const termFrontRefl = this.makeWetReflectionQuad(7.8, 4.6, '#fde68a', 0.28);
    termFrontRefl.position.set(17.4, 0.034, -5.0);
    const termCurbRefl = this.makeWetReflectionQuad(4.4, 26.0, '#fcd34d', 0.3);
    termCurbRefl.position.set(23.3, 0.033, -22.5);
    this.runwayGroup.add(termWarmRefl, termCyanRefl, termFrontRefl, termCurbRefl);

    // Curbside Airport Shuttle Bus & Miniature Taxis with Headlights + Red Taillights + Wet Road Reflections!
    const headlightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fffbeb' }));
    const taillightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ef4444' }));
    const busWinMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fde68a' }));

    // Airport Shuttle Bus cruising along terminal curbside drop-off lane (pauses ~2.5s at terminal entrance!)
    const bus = new THREE.Group();
    bus.position.set(23.5, 0.04, -15.5);
    const busBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.15, 1.05, 3.2)), this.busBodyMat);
    busBody.position.y = 0.62;
    const busWin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.19, 0.38, 2.7)), busWinMat);
    busWin.position.y = 0.78;
    const busHL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.9, 0.14, 0.06)), headlightMat);
    busHL.position.set(0, 0.36, 1.62);
    const busTL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.9, 0.14, 0.06)), taillightMat);
    busTL.position.set(0, 0.38, -1.62);
    const busHeadPool = this.makeWetReflectionQuad(1.4, 3.2, '#fef08a', 0.4);
    busHeadPool.position.set(0, -0.005, 2.9);
    const busTailPool = this.makeWetReflectionQuad(1.2, 2.0, '#ef4444', 0.36);
    busTailPool.position.set(0, -0.005, -2.5);
    // Optional London Red Double-Decker Upper Deck attached directly to the moving bus (visible on LHR!)
    const ddUpper = new THREE.Group();
    const ddUpperBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.16, 0.86, 3.25)), this.busBodyMat);
    ddUpperBody.position.y = 1.54;
    const ddUpperWin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.2, 0.38, 2.85)), busWinMat);
    ddUpperWin.position.y = 1.62;
    ddUpper.add(ddUpperBody, ddUpperWin);
    ddUpper.visible = false;
    this.londonBusUpperDeck = ddUpper;
    bus.add(busBody, busWin, busHL, busTL, busHeadPool, busTailPool, ddUpper);
    this.runwayGroup.add(bus);
    this.movingVehicles.push({
      group: bus,
      x: 23.5,
      zStart: -42.5,
      zEnd: 11.5,
      stopZ: -15.5,
      cycleSec: 22.0,
      phaseOffset: 0.0,
      pingPong: false,
    });

    // 3 Miniature Airport Taxis / Sedans (2 cruising curbside drop-off loop + 1 waiting at terminal!)
    const taxiColors = ['#facc15', '#38bdf8', '#e2e8f0'];
    const taxiZs = [-23.0, -34.0, -26.8];
    const carBodyGeo = this.trackGeo(new THREE.BoxGeometry(0.86, 0.42, 1.75));
    const carCabinGeo = this.trackGeo(new THREE.BoxGeometry(0.76, 0.32, 0.92));
    for (let i = 0; i < 3; i++) {
      const cMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: taxiColors[i], roughness: 0.28, metalness: 0.35 })
      );
      const car = new THREE.Group();
      car.position.set(i === 2 ? 22.2 : 23.5, 0.04, taxiZs[i]);
      const body = new THREE.Mesh(carBodyGeo, cMat);
      body.position.y = 0.28;
      const cab = new THREE.Mesh(carCabinGeo, darkMetalMat);
      cab.position.set(0, 0.62, -0.06);
      const hl = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.68, 0.1, 0.05)), headlightMat);
      hl.position.set(0, 0.28, 0.89);
      const tl = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.68, 0.1, 0.05)), taillightMat);
      tl.position.set(0, 0.28, -0.89);
      const headRefl = this.makeWetReflectionQuad(1.0, 2.0, '#fef08a', 0.32);
      headRefl.position.set(0, -0.005, 1.8);
      const tailRefl = this.makeWetReflectionQuad(0.95, 1.5, '#ef4444', 0.34);
      tailRefl.position.set(0, -0.005, -1.45);
      car.add(body, cab, hl, tl, headRefl, tailRefl);
      this.runwayGroup.add(car);

      if (i < 2) {
        this.movingVehicles.push({
          group: car,
          x: 23.5,
          zStart: -42.5,
          zEnd: 11.5,
          stopZ: i === 0 ? -10.5 : -24.0,
          cycleSec: 19.0 + i * 3.5,
          phaseOffset: i === 0 ? 0.36 : 0.68,
          pingPong: false,
        });
      }
    }
  }

  private buildAtcTower(): void {
    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8290a3',
        emissive: '#1d1a16',
        emissiveIntensity: 0.28,
        map: this.textures.airportConcreteMap,
        roughness: 0.62,
        metalness: 0.16,
      })
    );
    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1b2433',
        roughness: 0.36,
        metalness: 0.52,
      })
    );
    const whiteRailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dbeafe',
        roughness: 0.36,
        metalness: 0.48,
      })
    );
    const cabGlassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#0a1c30',
        emissive: '#1d4ed8',
        emissiveIntensity: 0.18,
        roughness: 0.08,
        metalness: 0.84,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.42,
      })
    );
    const warmInteriorMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffbe55', toneMapped: false }));

    const tower = new THREE.Group();
    tower.position.set(13.2, 0, 1.2);

    // Procedural fallback tower (hidden seamlessly the moment watertight CAD atc-tower.glb finishes loading!)
    const procAtc = new THREE.Group();
    const plinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.25, 1.52, 0.95, 8)), concreteMat);
    plinth.position.y = 0.48;
    const shaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.68, 1.05, 5.1, 8)), concreteMat);
    shaft.position.y = 3.45;
    const stairStrip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.22, 4.4, 0.12)), warmInteriorMat);
    stairStrip.position.set(0, 3.4, 0.88);
    const collar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.52, 0.86, 0.62, 8)), roofMat);
    collar.position.y = 6.1;
    const catwalk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.82, 1.78, 0.12, 8)), roofMat);
    catwalk.position.y = 6.42;
    const railRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(1.76, 0.035, 6, 16)), whiteRailMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = 6.72;
    const innerCore = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.95, 1.06, 0.66, 8)), warmInteriorMat);
    innerCore.position.y = 6.82;
    const cab = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.68, 1.36, 1.08, 8)), cabGlassMat);
    cab.position.y = 7.0;
    const capRoof = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.92, 1.72, 0.26, 8)), roofMat);
    capRoof.position.y = 7.64;
    const eqRoom = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.84, 0.92, 0.4, 8)), concreteMat);
    eqRoom.position.y = 7.95;
    procAtc.add(plinth, shaft, stairStrip, collar, catwalk, railRing, innerCore, cab, capRoof, eqRoom);

    // Animated rooftop ASR radar dish, green rotating beacon & twin red obstruction beacons (shared by fallback + CAD!)
    const radarPivot = new THREE.Group();
    radarPivot.position.set(0, 8.38, 0);
    const radarPedestal = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 0.4, 8)), roofMat);
    radarPedestal.position.y = -0.1;
    const radarDish = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.65, 0.32, 0.11)), whiteRailMat);
    radarDish.position.y = 0.12;
    radarPivot.add(radarPedestal, radarDish);
    this.atcRadarPivot = radarPivot;

    const beacon = this.makeLightSprite('#4ade80', 1.35, 2.3);
    beacon.position.y = 9.05;
    this.atcBeaconSprite = beacon;

    const towerRedObs: THREE.Sprite[] = [];
    for (const rx of [-1.52, 1.52]) {
      const redOb = this.makeLightSprite('#ef4444', 0.72, 2.1);
      redOb.position.set(rx, 7.95, 0);
      this.atcRedBeacons.push(redOb);
      towerRedObs.push(redOb);
      tower.add(redOb);
    }

    tower.add(procAtc, radarPivot, beacon);
    this.runwayGroup.add(tower);

    // Warm puddle reflection beneath ATC Tower base
    const towerPool = this.makeWetReflectionQuad(5.2, 5.2, '#fbbf24', 0.34);
    towerPool.position.set(13.2, 0.032, 1.6);
    this.runwayGroup.add(towerPool);

    // Upgrade seamlessly to watertight Sculta CAD B-rep `public/models/atc-tower.glb` (6 named parts, scale=1.0)!
    const base = import.meta.env.BASE_URL || '/';
    const loader = new GLTFLoader();
    loader.load(
      `${base}models/atc-tower.glb`,
      (gltf) => {
        if (this.disposed) {
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              m.geometry.dispose();
              if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
              else m.material.dispose();
            }
          });
          return;
        }

        const cabFrameMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            color: '#222e3e',
            roughness: 0.32,
            metalness: 0.68,
          })
        );
        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const name = mesh.name || obj.parent?.name || '';
          const oldMat = mesh.material;

          if (name.includes('Catwalk')) {
            mesh.material = whiteRailMat;
          } else if (name.includes('CabStructure')) {
            mesh.material = cabFrameMat;
          } else if (name.includes('CabRoof')) {
            mesh.material = roofMat;
          } else {
            mesh.material = concreteMat;
          }
          this.geometries.push(mesh.geometry);
          if (Array.isArray(oldMat)) oldMat.forEach((mm) => mm.dispose());
          else oldMat.dispose();
        });

        const cadAtcGroup = new THREE.Group();
        cadAtcGroup.add(gltf.scene);

        // Illuminate the TRUE HOLLOWED CAD panoramic observation cab (y=6.84..7.86, inner r<=1.28) with warm amber radar consoles!
        const cadCabGlow = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(1.12, 1.16, 0.84, 8)),
          warmInteriorMat
        );
        cadCabGlow.position.y = 7.36;
        // Subtle glossy tinted panoramic window band cleanly behind the 8 real angled 3D CAD mullions
        const cadCabGlass = new THREE.Mesh(
          this.trackGeo(new THREE.CylinderGeometry(1.66, 1.44, 1.0, 8, 1, true)),
          cabGlassMat
        );
        cadCabGlass.position.y = 7.35;
        // Warm illuminated recessed stairwell window glow backing all 5 stairwell slits on -X (x=-1.24, y=1.93..5.37)
        const cadStairGlow = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.14, 4.1, 0.28)),
          warmInteriorMat
        );
        cadStairGlow.position.set(-1.16, 3.65, 0);

        cadAtcGroup.add(cadCabGlow, cadCabGlass, cadStairGlow);
        tower.add(cadAtcGroup);

        // Snap spinning ASR radar dish, green rotating airport beacon & red obstruction lights to exact CAD rooftop anchors!
        radarPivot.position.set(0, 9.62, 0);
        beacon.position.set(0, 10.32, 0);
        if (towerRedObs.length === 2) {
          towerRedObs[0].position.set(-1.77, 8.88, 0.74);
          towerRedObs[1].position.set(1.77, 8.88, -0.74);
        }

        procAtc.visible = false;
      },
      undefined,
      () => {
        // Silently keep procedural tower if GLB unavailable
      }
    );
  }

  private buildHangarsAndGroundVehicles(): void {
    const wallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8e9cad',
        emissive: '#221c16',
        emissiveIntensity: 0.35,
        map: this.textures.airportConcreteMap,
        roughness: 0.56,
        metalness: 0.26,
      })
    );
    const archRoofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2d3a4b',
        roughnessMap: this.textures.wetAsphaltRoughness,
        roughness: 0.48,
        metalness: 0.44,
      })
    );
    const hazardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.hazardPoleStripeMap,
        roughness: 0.45,
        metalness: 0.18,
      })
    );
    const bayGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffbe55', toneMapped: false }));
    const warmWindowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false }));
    const darkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.48, metalness: 0.6 }));

    // Twin Illuminated Open Maintenance Hangars on Left Ramp (x = -14.6, z = -16.5 & -31.0)
    const hangarZs = [-16.5, -31.0];
    const hangarAnchors: Array<{ group: THREE.Group; proc: THREE.Group }> = [];
    for (const hz of hangarZs) {
      const hg = new THREE.Group();
      hg.position.set(-14.6, 0, hz);

      const proc = new THREE.Group();
      const mainBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.6, 2.6, 10.6)), wallMat);
      mainBox.position.y = 1.3;
      const arch = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(5.3, 5.3, 7.8, 16, 1, false, 0, Math.PI)),
        archRoofMat
      );
      arch.rotation.set(0, Math.PI / 2, Math.PI / 2);
      arch.scale.set(0.32, 1, 1);
      arch.position.y = 2.55;
      const bayGlow = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(7.2, 2.05)), bayGlowMat);
      bayGlow.rotation.y = Math.PI / 2;
      bayGlow.position.set(3.84, 1.08, 0);
      const header = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.32, 8.2)), hazardMat);
      header.position.set(3.85, 2.24, 0);
      const noseSil = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.95, 2.8)), darkMat);
      noseSil.position.set(3.86, 0.72, 0);
      proc.add(mainBox, arch, bayGlow, header, noseSil);
      hg.add(proc);
      this.runwayGroup.add(hg);
      hangarAnchors.push({ group: hg, proc });

      // Warm golden light spill reflection pooling across the wet hangar apron!
      const spill = this.makeWetReflectionQuad(6.6, 9.8, '#ffad42', 0.46);
      spill.position.set(-8.6, 0.034, hz - 0.5);
      this.runwayGroup.add(spill);
    }

    // Upgrade BOTH hangars seamlessly with ONE shared watertight Sculta CAD `public/models/hangar-bay.glb`!
    const base = import.meta.env.BASE_URL || '/';
    const hangarLoader = new GLTFLoader();
    hangarLoader.load(
      `${base}models/hangar-bay.glb`,
      (gltf) => {
        if (this.disposed) {
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              m.geometry.dispose();
              if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
              else m.material.dispose();
            }
          });
          return;
        }

        const trussWarmMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            color: '#4b5563',
            emissive: '#8f5516',
            emissiveIntensity: 0.65,
            roughness: 0.44,
            metalness: 0.56,
          })
        );
        const doorSteelMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            color: '#263244',
            roughness: 0.4,
            metalness: 0.62,
          })
        );
        const hvacMat = this.trackMat(
          new THREE.MeshStandardMaterial({
            color: '#cbd5e1',
            roughness: 0.42,
            metalness: 0.42,
          })
        );

        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const name = mesh.name || obj.parent?.name || '';
          const oldMat = mesh.material;

          if (name.includes('RoofTruss')) {
            mesh.material = trussWarmMat;
          } else if (name.includes('DoorFrame')) {
            mesh.material = doorSteelMat;
          } else if (name.includes('RooftopHVAC')) {
            mesh.material = hvacMat;
          } else if (name.includes('SideAnnex')) {
            mesh.material = wallMat;
          } else {
            mesh.material = wallMat;
          }
          this.geometries.push(mesh.geometry);
          if (Array.isArray(oldMat)) oldMat.forEach((mm) => mm.dispose());
          else oldMat.dispose();
        });

        // Shared warm interior bay glow planes & workshop window panes (zero extra GPU bloat!)
        const backGlowGeo = this.trackGeo(new THREE.PlaneGeometry(6.2, 3.1));
        const floorGlowGeo = this.trackGeo(new THREE.PlaneGeometry(7.6, 6.2));
        floorGlowGeo.rotateX(-Math.PI / 2);
        const ceilStripGeo = this.trackGeo(new THREE.BoxGeometry(6.4, 0.08, 0.24));
        const annexWinGeo = this.trackGeo(new THREE.PlaneGeometry(1.12, 0.82));
        const doorWinGeo = this.trackGeo(new THREE.PlaneGeometry(0.72, 1.38));
        const bayFloorMat = this.trackMat(
          new THREE.MeshBasicMaterial({
            color: '#e59a38',
            transparent: true,
            opacity: 0.72,
          })
        );
        const parkedBodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 3.6, 12));
        parkedBodyGeo.rotateZ(Math.PI / 2);
        const parkedWingGeo = this.trackGeo(new THREE.BoxGeometry(0.9, 0.06, 3.8));
        const parkedJetMat = this.trackMat(
          new THREE.MeshStandardMaterial({ color: '#cbd5e1', emissive: '#5e3c14', emissiveIntensity: 0.45, roughness: 0.35 })
        );

        hangarAnchors.forEach((anchor, idx) => {
          const model = idx === 0 ? gltf.scene : gltf.scene.clone(true);
          anchor.group.add(model);

          // Illuminate the TRUE HOLLOWED CAD open aircraft bay (x in [-3.9..+4.2], z centered -0.65)!
          const backGlow = new THREE.Mesh(backGlowGeo, bayGlowMat);
          backGlow.rotation.y = Math.PI / 2;
          backGlow.position.set(-3.82, 1.65, -0.65);

          const floorGlow = new THREE.Mesh(floorGlowGeo, bayFloorMat);
          floorGlow.position.set(0.2, 0.14, -0.65);

          const stripA = new THREE.Mesh(ceilStripGeo, warmWindowMat);
          stripA.position.set(0.2, 3.25, -1.9);
          const stripB = new THREE.Mesh(ceilStripGeo, warmWindowMat);
          stripB.position.set(0.2, 3.25, 0.6);

          // Miniature parked regional jet inside Hangar 1 visible right through the open arched doorway!
          if (idx === 0) {
            const pFuse = new THREE.Mesh(parkedBodyGeo, parkedJetMat);
            pFuse.position.set(0.6, 0.88, -0.65);
            const pWing = new THREE.Mesh(parkedWingGeo, parkedJetMat);
            pWing.position.set(0.3, 0.78, -0.65);
            anchor.group.add(pFuse, pWing);
          }

          // 4 Warm Glowing Recessed Workshop Windows on SideAnnex (+Z facade facing Lobby camera!)
          for (const wx of [-2.65, -1.15, 0.35, 1.85]) {
            const wp = new THREE.Mesh(annexWinGeo, warmWindowMat);
            wp.position.set(wx, 1.35, 4.58);
            anchor.group.add(wp);
          }
          // Warm glowing recessed crew doorway on +X side of SideAnnex
          const crewDoor = new THREE.Mesh(doorWinGeo, warmWindowMat);
          crewDoor.rotation.y = Math.PI / 2;
          crewDoor.position.set(3.06, 0.82, 3.94);

          anchor.group.add(backGlow, floorGlow, stripA, stripB, crewDoor);
          anchor.proc.visible = false;
        });
      },
      undefined,
      () => {
        // Silently keep procedural hangars if GLB unavailable
      }
    );

    // Miniature Airport Fuel Tanker Truck (x = -8.6, z = -7.5)
    const tankerMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.34, metalness: 0.42 }));
    const redMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42, metalness: 0.2 }));
    const tanker = new THREE.Group();
    tanker.position.set(-8.6, 0.04, -7.8);
    tanker.rotation.y = 0.22;
    const cab = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.95, 0.88, 0.95)), redMat);
    cab.position.set(0, 0.54, 1.15);
    const tankCyl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 2.1, 12)), tankerMat);
    tankCyl.rotation.x = Math.PI / 2;
    tankCyl.position.set(0, 0.65, -0.35);
    const chassis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.9, 0.24, 3.0)), darkMat);
    chassis.position.set(0, 0.22, 0.15);
    tanker.add(cab, tankCyl, chassis);
    this.runwayGroup.add(tanker);

    // Patrolling Yellow "FOLLOW ME" Airport Safety Van cruising steadily along left apron service road!
    const vanMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32, metalness: 0.26 }));
    const van = new THREE.Group();
    van.position.set(-7.1, 0.04, -0.8);
    const vanBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.88, 0.62, 1.75)), vanMat);
    vanBody.position.y = 0.38;
    const vanBeacon = this.makeLightSprite('#f59e0b', 0.85, 2.25);
    vanBeacon.position.set(0, 0.86, 0.1);
    this.followMeBeacon = vanBeacon;
    const vanPool = this.makeWetReflectionQuad(1.8, 2.4, '#fbbf24', 0.36);
    vanPool.position.set(0, -0.005, 0.25);
    van.add(vanBody, vanBeacon, vanPool);
    this.runwayGroup.add(van);
    this.movingVehicles.push({
      group: van,
      x: -7.1,
      zStart: 10.5,
      zEnd: -37.5,
      stopZ: -999,
      cycleSec: 26.0,
      phaseOffset: 0.18,
      pingPong: true,
    });

    // Cute Rolling Baggage Tug Train (Yellow Tractor + 2 Linked Luggage Carts with colorful suitcases along Terminal Apron!)
    const tugTrain = new THREE.Group();
    tugTrain.position.set(10.1, 0.04, -20.0);
    const tugBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.76, 0.48, 1.2)), vanMat);
    tugBody.position.set(0, 0.3, 1.85);
    const tugCab = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.68, 0.34, 0.65)), tankerMat);
    tugCab.position.set(0, 0.66, 1.78);
    const tugHL = this.makeWetReflectionQuad(1.0, 1.9, '#fef08a', 0.32);
    tugHL.position.set(0, -0.005, 3.1);
    tugTrain.add(tugBody, tugCab, tugHL);
    const bagBlue = this.trackMat(new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.45 }));
    const bagAmber = this.trackMat(new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.45 }));
    for (let c = 0; c < 2; c++) {
      const czCart = 0.2 - c * 1.65;
      const bed = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.74, 0.16, 1.25)), tankerMat);
      bed.position.set(0, 0.22, czCart);
      const hitch = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.45)), darkMat);
      hitch.position.set(0, 0.2, czCart + 0.82);
      const bag1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.54, 0.26, 0.46)), c === 0 ? bagBlue : redMat);
      bag1.position.set(-0.04, 0.42, czCart + 0.22);
      const bag2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.5, 0.24, 0.42)), c === 0 ? bagAmber : bagBlue);
      bag2.position.set(0.06, 0.4, czCart - 0.26);
      tugTrain.add(bed, hitch, bag1, bag2);
    }
    this.runwayGroup.add(tugTrain);
    this.movingVehicles.push({
      group: tugTrain,
      x: 10.1,
      zStart: -37.0,
      zEnd: -6.5,
      stopZ: -999,
      cycleSec: 24.0,
      phaseOffset: 0.52,
      pingPong: true,
    });

    // 2 High-Vis Neon-Yellow Vest Aircraft Marshallers waving Twin Glowing Orange-Red Marshalling Wands!
    const vestMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#bef264',
        emissive: '#84cc16',
        emissiveIntensity: 0.65,
        roughness: 0.5,
      })
    );
    const pantsMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 }));
    const skinMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e2b596', roughness: 0.7 }));
    const wandMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ff5722', toneMapped: false }));
    const buildMarshaller = (mx: number, mz: number, rotY: number, phase: number) => {
      const m = new THREE.Group();
      m.position.set(mx, 0.02, mz);
      m.rotation.y = rotY;
      const legs = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.26, 0.44, 0.16)), pantsMat);
      legs.position.y = 0.22;
      const torso = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.32, 0.44, 0.2)), vestMat);
      torso.position.y = 0.64;
      const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.13, 8, 8)), skinMat);
      head.position.y = 0.98;

      const makeWandArm = (side: -1 | 1): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.2, 0.82, 0);
        const arm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.36, 0.1)), vestMat);
        arm.position.y = -0.16;
        const wand = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 6)), wandMat);
        wand.position.y = -0.5;
        pivot.add(arm, wand);
        return pivot;
      };
      const leftArm = makeWandArm(-1);
      const rightArm = makeWandArm(1);
      m.add(legs, torso, head, leftArm, rightArm);
      this.runwayGroup.add(m);
      this.marshallers.push({ leftArm, rightArm, phase });
    };
    // Marshaller 1 outside Hangar 1 guiding parked regional jet; Marshaller 2 at Terminal Gate 1!
    buildMarshaller(-9.5, -17.1, Math.PI / 2, 0.0);
    buildMarshaller(10.5, -11.5, -Math.PI / 2, 1.7);

    // 6 Miniature Walking Ground Crew & Terminal Passengers (stride bob + turnaround facing flips!)
    const coatColors = ['#bef264', '#bef264', '#bef264', '#38bdf8', '#f472b6', '#e2e8f0'];
    const walkerRoutes: Array<[number, number, number, number, number, number]> = [
      // Ground crew on Cargo ramp, Fuel farm & Hangar apron
      [-10.4, 9.8, -10.4, 4.6, 0.22, 0.0],
      [-10.8, -0.5, -10.8, -5.8, 0.19, 0.4],
      [-9.2, -28.0, -9.2, -34.2, 0.2, 0.7],
      // Passengers walking along Terminal curbside walkway & across white Zebra Crosswalk!
      [21.6, -5.0, 21.6, -15.0, 0.24, 0.15],
      [21.8, -7.5, 25.0, -7.5, 0.28, 0.55], // crossing zebra crosswalk!
      [21.6, -24.0, 21.6, -34.5, 0.21, 0.82],
    ];
    const wLegGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.38, 0.14));
    const wTorsoGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.4, 0.18));
    const wHeadGeo = this.trackGeo(new THREE.SphereGeometry(0.115, 7, 7));
    for (let i = 0; i < walkerRoutes.length; i++) {
      const [x0, z0, x1, z1, spd, ph] = walkerRoutes[i];
      const isCrew = i < 3;
      const wMat = isCrew
        ? vestMat
        : this.trackMat(
            new THREE.MeshStandardMaterial({
              color: coatColors[i],
              emissive: coatColors[i],
              emissiveIntensity: 0.25,
              roughness: 0.65,
            })
          );
      const wg = new THREE.Group();
      wg.position.set(x0, 0.02, z0);
      const l = new THREE.Mesh(wLegGeo, pantsMat);
      l.position.y = 0.19;
      const t = new THREE.Mesh(wTorsoGeo, wMat);
      t.position.y = 0.56;
      const h = new THREE.Mesh(wHeadGeo, skinMat);
      h.position.y = 0.86;
      wg.add(l, t, h);
      this.runwayGroup.add(wg);
      this.walkers.push({ group: wg, x0, z0, x1, z1, speed: spd, phase: ph });
    }

    // Illuminated Wind-Animated Orange-and-White Windsock near left threshold!
    const sockMast = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.045, 0.06, 2.8, 8)), tankerMat);
    sockMast.position.set(-9.4, 1.4, 7.6);
    this.runwayGroup.add(sockMast);

    const sockPivot = new THREE.Group();
    sockPivot.position.set(-9.4, 2.75, 7.6);
    const sockMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f97316',
        emissive: '#fb923c',
        emissiveIntensity: 0.52,
        roughness: 0.72,
      })
    );
    const sockCone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.24, 1.45, 10, 1, true)), sockMat);
    sockCone.rotation.z = -Math.PI / 2;
    sockCone.position.x = 0.75;
    sockPivot.add(sockCone);
    this.windsockPivot = sockPivot;
    this.runwayGroup.add(sockPivot);

    // Miniature Illuminated Aviation Fuel Farm (3 white pressurized Jet-A1 tanks on steel cradles + safety berm, balances left apron!)
    const fuelFarm = new THREE.Group();
    fuelFarm.position.set(-14.6, 0, -2.5);
    const berm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.8, 0.28, 7.6)), darkMat);
    berm.position.y = 0.14;
    const tankGeo = this.trackGeo(new THREE.CylinderGeometry(0.72, 0.72, 4.6, 14));
    tankGeo.rotateZ(Math.PI / 2);
    const fuelTankMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dce5f0',
        emissive: '#1d2636',
        emissiveIntensity: 0.28,
        roughness: 0.36,
        metalness: 0.34,
      })
    );
    for (const tz of [-2.1, 0, 2.1]) {
      const t = new THREE.Mesh(tankGeo, fuelTankMat);
      t.position.set(0, 1.05, tz);
      const band = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 1.48, 0.36)), hazardMat);
      band.position.set(1.2, 1.05, tz);
      fuelFarm.add(t, band);
    }
    const fuelLamp = this.makeLightSprite('#fbbf24', 1.25, 2.1);
    fuelLamp.position.set(3.2, 2.45, 0);
    fuelFarm.add(berm, fuelLamp);
    this.runwayGroup.add(fuelFarm);
    const fuelPool = this.makeWetReflectionQuad(4.8, 6.8, '#ffbe66', 0.38);
    fuelPool.position.set(-10.8, 0.034, -2.5);
    this.runwayGroup.add(fuelPool);

    // Miniature Illuminated Cargo / Ground-Ops Dispatch Shed (x = -14.6, z = +7.8) + parked baggage carts!
    const cargo = new THREE.Group();
    cargo.position.set(-14.6, 0, 7.8);
    const cargoBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.2, 2.15, 7.2)), wallMat);
    cargoBody.position.y = 1.08;
    const cargoRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.6, 0.22, 7.6)), archRoofMat);
    cargoRoof.position.y = 2.24;
    const cargoBay = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(4.4, 1.55)), bayGlowMat);
    cargoBay.rotation.y = Math.PI / 2;
    cargoBay.position.set(3.14, 0.88, 0);
    const cargoTrim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.24, 4.8)), hazardMat);
    cargoTrim.position.set(3.15, 1.78, 0);
    const cargoAc = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.1, 0.48, 1.35)), fuelTankMat);
    cargoAc.position.set(-0.6, 2.55, 1.2);
    // Tiny parked baggage carts beside cargo dock
    const cartA = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.75, 0.55, 1.25)), vanMat);
    cartA.position.set(4.5, 0.32, -1.6);
    const cartB = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.75, 0.55, 1.25)), tankerMat);
    cartB.position.set(4.5, 0.32, 0.2);
    cargo.add(cargoBody, cargoRoof, cargoBay, cargoTrim, cargoAc, cartA, cartB);
    this.runwayGroup.add(cargo);
    const cargoPool = this.makeWetReflectionQuad(5.2, 6.4, '#ffbb5c', 0.42);
    cargoPool.position.set(-9.4, 0.034, 7.8);
    this.runwayGroup.add(cargoPool);
  }

  private buildFloodlightMastsAndStreetlamps(): void {
    // 9 Iconic Warm-Amber Volumetric Floodlight Masts & Curbside Streetlamps — batched via InstancedMesh for blazing FPS!
    const poleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.42, metalness: 0.68 }));
    const stripeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.hazardPoleStripeMap, roughness: 0.48, metalness: 0.16 })
    );
    const lampHeadMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fffbeb', toneMapped: false }));

    const highConeMat = this.createVolumetricConeMaterial('#ffbe66', 0.36);
    const streetConeMat = this.createVolumetricConeMaterial('#ffc470', 0.4);
    this.highConeMat = highConeMat;
    this.streetConeMat = streetConeMat;
    const highConeGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 3.6, 6.6, 16, 1, true));
    const streetConeGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 2.5, 4.6, 14, 1, true));

    const lamps: Array<{ x: number; z: number; armX: number; high: boolean }> = [
      // Left Apron / Hangar / Fuel-Cargo High-Mast Floodlights
      { x: -10.0, z: 5.5, armX: 0.7, high: false },
      { x: -10.0, z: -10.0, armX: 0.7, high: true },
      { x: -10.0, z: -24.5, armX: 0.7, high: true },
      { x: -10.0, z: -38.5, armX: 0.7, high: true },
      // Right Terminal Apron High-Mast Floodlights
      { x: 11.4, z: -8.5, armX: -0.7, high: true },
      { x: 11.4, z: -36.5, armX: -0.7, high: true },
      // Curbside Drop-Off Streetlamps (directly mirroring ref-c5a4c211!)
      { x: 24.8, z: -5.5, armX: -0.9, high: false },
      { x: 24.8, z: -21.0, armX: -0.9, high: false },
      { x: 24.8, z: -35.0, armX: -0.9, high: false },
    ];

    const n = lamps.length;
    const baseInst = new THREE.InstancedMesh(this.trackGeo(new THREE.CylinderGeometry(0.12, 0.14, 1.35, 8)), stripeMat, n);
    const poleInst = new THREE.InstancedMesh(this.trackGeo(new THREE.CylinderGeometry(0.075, 0.105, 1.0, 8)), poleMat, n);
    const armInst = new THREE.InstancedMesh(this.trackGeo(new THREE.BoxGeometry(1.0, 0.08, 0.08)), poleMat, n);
    const headInst = new THREE.InstancedMesh(this.trackGeo(new THREE.BoxGeometry(0.55, 0.12, 0.28)), lampHeadMat, n);
    const poolGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.wetReflectionStreakMap,
        color: '#ffcb78',
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.floodPoolMat = poolMat;
    const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, n);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const lp = lamps[i];
      const h = lp.high ? 6.6 : 4.6;

      dummy.position.set(lp.x, 0.68, lp.z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      baseInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x, h * 0.5, lp.z);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x + lp.armX * 0.5, h - 0.1, lp.z);
      dummy.scale.set(Math.abs(lp.armX) + 0.25, 1, 1);
      dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x + lp.armX, h - 0.16, lp.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x + lp.armX, 0.036, lp.z + 0.15);
      dummy.scale.set(lp.high ? 5.8 : 4.2, 1, lp.high ? 6.8 : 4.8);
      dummy.updateMatrix();
      poolInst.setMatrixAt(i, dummy.matrix);

      const glow = this.makeLightSprite('#ffd58a', lp.high ? 2.3 : 1.85, 2.15);
      glow.position.set(lp.x + lp.armX, h - 0.18, lp.z);
      const cone = new THREE.Mesh(lp.high ? highConeGeo : streetConeGeo, lp.high ? highConeMat : streetConeMat);
      cone.position.set(lp.x + lp.armX, h * 0.5 - 0.1, lp.z);
      this.runwayGroup.add(glow, cone);
    }
    baseInst.instanceMatrix.needsUpdate = true;
    poleInst.instanceMatrix.needsUpdate = true;
    armInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    poolInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(baseInst, poleInst, armInst, headInst, poolInst);
  }

  private buildPerimeterHedgesAndGuardrails(): void {
    // Neat Manicured Miniature Perimeter Hedges & Batched White Metal Guardrails framing the Walnut Plinth (signature ref-c5a4c211!)
    const bushGeo = this.trackGeo(new THREE.SphereGeometry(0.74, 10, 8));
    const bushPositions: Array<[number, number, number]> = [];

    for (let x = -22.8; x <= -6.2; x += 1.38) bushPositions.push([x, 0.44, 16.6]);
    for (let x = 6.2; x <= 25.8; x += 1.38) bushPositions.push([x, 0.44, 16.6]);
    for (let z = 14.8; z >= -47.5; z -= 1.48) bushPositions.push([26.2, 0.44, z]);
    for (let z = 14.8; z >= -47.5; z -= 1.6) bushPositions.push([-23.2, 0.44, z]);

    const hedgeInst = new THREE.InstancedMesh(bushGeo, this.hedgeMat, bushPositions.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bushPositions.length; i++) {
      const [bx, by, bz] = bushPositions[i];
      const v = 0.88 + ((i * 37) % 10) * 0.028;
      dummy.position.set(bx, by, bz);
      dummy.scale.set(1.08 * v, 0.78 * v, 1.08 * v);
      dummy.updateMatrix();
      hedgeInst.setMatrixAt(i, dummy.matrix);
    }
    hedgeInst.instanceMatrix.needsUpdate = true;
    this.hedgeInst = hedgeInst;
    this.runwayGroup.add(hedgeInst);

    // Batch ALL perimeter white-grey metal guardrail bars & posts into ONE InstancedMesh (1 draw call instead of ~75!)
    const railMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        roughness: 0.36,
        metalness: 0.46,
      })
    );
    const segments: Array<[number, number, number, number]> = [
      [21.4, -4.5, 21.4, -39.0],
      [25.2, 15.2, 25.2, -46.0],
      [7.0, 15.4, 24.8, 15.4],
      [-21.8, 15.4, -7.0, 15.4],
    ];
    const matrices: THREE.Matrix4[] = [];
    for (const [x1, z1, x2, z2] of segments) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const ang = Math.atan2(dx, dz);
      const midX = (x1 + x2) * 0.5;
      const midZ = (z1 + z2) * 0.5;

      dummy.position.set(midX, 0.72, midZ);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(0.06, 0.06, len);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      dummy.position.set(midX, 0.42, midZ);
      dummy.scale.set(0.05, 0.05, len);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      const postCount = Math.max(2, Math.floor(len / 2.6) + 1);
      for (let p = 0; p < postCount; p++) {
        const t = p / (postCount - 1);
        dummy.position.set(x1 + dx * t, 0.38, z1 + dz * t);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(0.06, 0.76, 0.06);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
    }
    const railInst = new THREE.InstancedMesh(this.trackGeo(new THREE.BoxGeometry(1, 1, 1)), railMat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      railInst.setMatrixAt(i, matrices[i]);
    }
    railInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(railInst);
  }

  private buildWetPuddleRipples(): void {
    // Batch ALL 18 animated raindrop puddle ripples into ONE InstancedMesh (1 draw call + 1 material!)
    const geo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    geo.rotateX(-Math.PI / 2);

    const spots: Array<[number, number]> = [
      [-2.2, 7.2],
      [2.4, 3.8],
      [-1.8, -5.5],
      [3.8, -11.0],
      [9.4, -14.0],
      [10.8, -22.0],
      [9.6, -29.5],
      [23.2, -9.0],
      [23.4, -19.5],
      [23.0, -31.0],
      [-7.2, -14.0],
      [-8.5, -26.5],
      [-6.8, -33.0],
      [1.6, -24.0],
      [-2.0, -35.0],
      [6.5, -2.5],
      [12.5, 6.2],
      [-10.4, 3.5],
    ];

    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.rippleRingMap,
        color: '#ffffff',
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    for (let i = 0; i < spots.length; i++) {
      const [rx, rz] = spots[i];
      this.ripples.push({
        x: rx,
        z: rz,
        phase: (i * 0.37) % 1.0,
        speed: 0.72 + (i % 4) * 0.14,
        maxScale: 0.9 + (i % 3) * 0.35,
      });
      this.scratchDummy.position.set(rx, 0.042, rz);
      this.scratchDummy.scale.set(0.3, 1, 0.3);
      this.scratchDummy.updateMatrix();
      inst.setMatrixAt(i, this.scratchDummy.matrix);
      inst.setColorAt(i, this.scratchColor.setRGB(0.2, 0.25, 0.32));
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.rippleInst = inst;
    this.runwayGroup.add(inst);
  }

  private buildPerAirportFlavorProps(): void {
    const dummy = new THREE.Object3D();
    const waterMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#082747',
        emissive: '#0c355c',
        emissiveIntensity: 0.44,
        roughness: 0.06,
        metalness: 0.54,
        clearcoat: 1.0,
      })
    );
    const snowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#eef6ff',
        emissive: '#3b5678',
        emissiveIntensity: 0.44,
        roughness: 0.72,
        metalness: 0.05,
      })
    );
    const pineMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#174236',
        emissive: '#09201a',
        emissiveIntensity: 0.36,
        roughness: 0.82,
      })
    );
    const londonRedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dc2626',
        emissive: '#7f1d1d',
        emissiveIntensity: 0.48,
        roughness: 0.28,
        metalness: 0.22,
      })
    );
    const warmWindowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fde68a', toneMapped: false }));
    const steelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.42, metalness: 0.66 }));
    const darkRoofMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#141a24', roughness: 0.88 }));

    // =========================================================================
    // 1. YUL (蒙特利尔 · 圣劳伦斯雪夜河谷): Winding St. Lawrence River, Truss Bridge, Gliding Barge & Snowy Montreal Riverfront!
    // =========================================================================
    // Wide St. Lawrence River curving along Left flank (x=-39) & Rear basin (z=-68) INSIDE the Grand Plinth!
    const stLawLeft = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(16.0, 122.0)), waterMat);
    stLawLeft.rotation.x = -Math.PI / 2;
    stLawLeft.position.set(-37.0, -0.14, -41.0);
    const stLawRear = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(98.0, 16.0)), waterMat);
    stLawRear.rotation.x = -Math.PI / 2;
    stLawRear.position.set(4.0, -0.14, -64.0);
    this.yulGroup.add(stLawLeft, stLawRear);

    // Illuminated Jacques-Cartier-Style Steel Truss Bridge arching cleanly over St. Lawrence River (x=-48..-25, z=-20)
    const bridgeDeck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(24.0, 0.36, 2.6)), steelMat);
    bridgeDeck.position.set(-36.5, 2.2, -20.0);
    const bridgeArch = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(9.0, 0.24, 6, 20, Math.PI)), steelMat);
    bridgeArch.scale.set(1.0, 0.42, 1.0);
    bridgeArch.position.set(-36.5, 2.2, -20.0);
    const bridgePierA = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.9, 2.5, 2.8)), steelMat);
    bridgePierA.position.set(-44.5, 1.0, -20.0);
    const bridgePierB = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.9, 2.5, 2.8)), steelMat);
    bridgePierB.position.set(-28.5, 1.0, -20.0);
    this.yulGroup.add(bridgeDeck, bridgeArch, bridgePierA, bridgePierB);
    for (const bx of [-44, -39, -34, -29]) {
      const bl = this.makeLightSprite('#fbbf24', 1.1, 2.1);
      bl.position.set(bx, 2.75, -20.0);
      this.yulGroup.add(bl);
    }

    // Tiny Illuminated Cargo Barge gliding smoothly down the icy St. Lawrence channel!
    const barge = new THREE.Group();
    barge.position.set(-37.0, -0.02, -40.0);
    const bargeHull = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.2, 0.52, 6.2)), darkRoofMat);
    bargeHull.position.y = 0.26;
    const bargeDeck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.75, 0.44, 4.2)), londonRedMat);
    bargeDeck.position.set(0, 0.64, 0.4);
    const bargeWheel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.4, 0.85, 1.3)), warmWindowMat);
    bargeWheel.position.set(0, 0.92, -2.1);
    const bargeLight = this.makeLightSprite('#fde68a', 1.25, 2.1);
    bargeLight.position.set(0, 1.65, -2.1);
    barge.add(bargeHull, bargeDeck, bargeWheel, bargeLight);
    this.stLawrenceBarge = barge;
    this.yulGroup.add(barge);

    // Warm-Lit Miniature Montréal Riverfront Skyline & Snowy Wooded Banks tucked cleanly inside far rear (-Z) edge!
    const mtlFacadeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8899b0',
        map: this.textures.skylineFacadeMap,
        emissive: '#ffd89a',
        emissiveMap: this.textures.skylineFacadeMap,
        emissiveIntensity: 0.72,
        roughness: 0.46,
      })
    );
    const mtlMats = [mtlFacadeMat, mtlFacadeMat, snowMat, darkRoofMat, mtlFacadeMat, mtlFacadeMat];
    const mtlSpecs: Array<[number, number, number, number, number]> = [
      [-18, -86, 4.2, 8.5, 3.8],
      [-11, -88, 5.0, 12.2, 4.4],
      [-3, -90, 4.5, 15.0, 4.2],
      [5, -88, 5.2, 11.4, 4.4],
      [14, -86, 4.4, 9.2, 3.8],
      [22, -89, 5.0, 13.0, 4.2],
      [31, -86, 4.6, 8.6, 4.0],
      [40, -84, 5.0, 7.2, 4.2],
    ];
    const mtlInst = new THREE.InstancedMesh(this.trackGeo(new THREE.BoxGeometry(1, 1, 1)), mtlMats, mtlSpecs.length);
    for (let i = 0; i < mtlSpecs.length; i++) {
      const [mx, mz, mw, mh, md] = mtlSpecs[i];
      dummy.position.set(mx, mh * 0.5 - 0.15, mz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(mw, mh, md);
      dummy.updateMatrix();
      mtlInst.setMatrixAt(i, dummy.matrix);
    }
    mtlInst.instanceMatrix.needsUpdate = true;

    // Snowy Canadian Pines & Crisp White Snow Verges/Roofs
    const yulPines: Array<[number, number, number]> = [];
    for (let z = 12; z >= -94; z -= 8.5) {
      yulPines.push([-48.5, z, 1.3], [48.5, z, 1.25], [34.5, z, 1.1]);
    }
    const yulPineBody = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(1.3, 4.2, 7)), pineMat, yulPines.length);
    const yulPineCap = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(0.95, 2.0, 7)), snowMat, yulPines.length);
    for (let i = 0; i < yulPines.length; i++) {
      const [px, pz, sc] = yulPines[i];
      dummy.position.set(px, 2.0 * sc - 0.16, pz);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      yulPineBody.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, 3.15 * sc - 0.16, pz);
      dummy.updateMatrix();
      yulPineCap.setMatrixAt(i, dummy.matrix);
    }
    yulPineBody.instanceMatrix.needsUpdate = true;
    yulPineCap.instanceMatrix.needsUpdate = true;

    const snowVerges: Array<[number, number, number, number, number]> = [
      [-4.8, 0.028, -18.0, 2.8, 52.0],
      [4.5, 0.028, -18.0, 1.4, 48.0],
      [17.4, 3.64, -22.5, 7.6, 29.8],
      [-14.6, 2.38, 7.8, 6.2, 7.1],
      [1.5, -0.15, -88.0, 102.0, 26.0], // snowy rear north shore!
    ];
    for (const [sx, sy, sz, sw, sl] of snowVerges) {
      const patch = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(sw, sl)), snowMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(sx, sy, sz);
      this.yulGroup.add(patch);
    }
    this.yulGroup.add(mtlInst, yulPineBody, yulPineCap);
    this.runwayGroup.add(this.yulGroup);

    // =========================================================================
    // 2. LHR (伦敦希思罗 · 泰晤士雾雨伦敦天际线): Winding River Thames + Glowing Big Ben + Rotating London Eye + Red Double-Deckers!
    // =========================================================================
    const thames = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(106.0, 15.0)), waterMat);
    thames.rotation.x = -Math.PI / 2;
    thames.position.set(1.5, -0.14, -64.0);
    this.lhrGroup.add(thames);

    // Warm-Lit Clocktower (Big Ben / Elizabeth Tower silhouette) seated cleanly on north bank inside walnut box!
    const stoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#9c8b75', emissive: '#382a1a', emissiveIntensity: 0.42, roughness: 0.72 })
    );
    const bigBen = new THREE.Group();
    bigBen.position.set(-14.0, -0.15, -82.0);
    const bbShaft = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.6, 11.2, 2.6)), stoneMat);
    bbShaft.position.y = 5.6;
    const bbClockBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.9, 2.4, 2.9)), stoneMat);
    bbClockBox.position.y = 11.8;
    const bbFace = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.98, 1.65, 1.65)), warmWindowMat);
    bbFace.position.y = 11.8;
    const bbFaceZ = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.65, 1.65, 2.98)), warmWindowMat);
    bbFaceZ.position.y = 11.8;
    const bbSpire = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.9, 5.2, 4)), darkRoofMat);
    bbSpire.rotation.y = Math.PI / 4;
    bbSpire.position.y = 15.5;
    const bbLantern = this.makeLightSprite('#fde68a', 2.2, 2.2);
    bbLantern.position.y = 13.6;
    bigBen.add(bbShaft, bbClockBox, bbFace, bbFaceZ, bbSpire, bbLantern);
    this.lhrGroup.add(bigBen);

    // Iconic Illuminated Rotating London Eye Ferris Wheel Ring on Thames riverbank!
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(16.0, -0.15, -75.0);
    const eyeStandL = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.22, 0.3, 8.8, 8)), steelMat);
    eyeStandL.position.set(-2.2, 4.1, 0);
    eyeStandL.rotation.z = -0.28;
    const eyeStandR = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.22, 0.3, 8.8, 8)), steelMat);
    eyeStandR.position.set(2.2, 4.1, 0);
    eyeStandR.rotation.z = 0.28;
    const eyeWheel = new THREE.Group();
    eyeWheel.position.set(0, 7.6, 0);
    const eyeRimMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', toneMapped: false }));
    const eyeRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(6.4, 0.18, 8, 32)), eyeRimMat);
    const eyeInner = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(5.6, 0.09, 6, 24)), warmWindowMat);
    eyeWheel.add(eyeRing, eyeInner);
    for (let s = 0; s < 8; s++) {
      const spoke = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(12.6, 0.08, 0.08)), steelMat);
      spoke.rotation.z = (s / 8) * Math.PI;
      eyeWheel.add(spoke);
    }
    this.londonEyeWheel = eyeWheel;
    eyeGroup.add(eyeStandL, eyeStandR, eyeWheel);
    const eyeRefl = this.makeWetReflectionQuad(12.0, 12.0, '#38bdf8', 0.36);
    eyeRefl.position.set(16.0, -0.12, -64.0);
    this.lhrGroup.add(eyeGroup, eyeRefl);

    // Rainy London Skyline Office Cluster & Rolling English Park Hedges (matte dark roofs!)
    const lhrMats = [mtlFacadeMat, mtlFacadeMat, darkRoofMat, darkRoofMat, mtlFacadeMat, mtlFacadeMat];
    const lhrTowers: Array<[number, number, number, number, number]> = [
      [-34, -84, 4.8, 10.5, 4.2],
      [-24, -88, 5.2, 13.5, 4.5],
      [-2, -88, 5.4, 14.0, 4.4],
      [6, -90, 4.6, 11.2, 4.2],
      [30, -86, 5.0, 12.6, 4.4],
      [40, -84, 4.4, 9.8, 4.0],
    ];
    const lhrInst = new THREE.InstancedMesh(this.trackGeo(new THREE.BoxGeometry(1, 1, 1)), lhrMats, lhrTowers.length);
    for (let i = 0; i < lhrTowers.length; i++) {
      const [lx, lz, lw, lh, ld] = lhrTowers[i];
      dummy.position.set(lx, lh * 0.5 - 0.15, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(lw, lh, ld);
      dummy.updateMatrix();
      lhrInst.setMatrixAt(i, dummy.matrix);
    }
    lhrInst.instanceMatrix.needsUpdate = true;

    // Classic Red British Phone Booth beside Terminal zebra crosswalk + parked London Double-Decker on front plaza
    const booth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.62, 1.45, 0.62)), londonRedMat);
    booth.position.set(21.7, 0.76, -6.2);
    const boothGlow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.65, 0.85, 0.42)), warmWindowMat);
    boothGlow.position.set(21.7, 0.88, -6.2);
    const ddStand = new THREE.Group();
    ddStand.position.set(17.5, 0.06, -3.2);
    ddStand.rotation.y = Math.PI / 2;
    const ddBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.22, 1.88, 3.65)), londonRedMat);
    ddBody.position.y = 1.02;
    const ddW1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.26, 0.42, 3.15)), warmWindowMat);
    ddW1.position.y = 0.78;
    const ddW2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.26, 0.44, 3.25)), warmWindowMat);
    ddW2.position.y = 1.56;
    ddStand.add(ddBody, ddW1, ddW2);
    this.lhrGroup.add(lhrInst, booth, boothGlow, ddStand);
    this.lhrGroup.visible = false;
    this.runwayGroup.add(this.lhrGroup);

    // =========================================================================
    // 3. HND (东京羽田 · 富士山樱花东京湾): Snow-Capped Mt. Fuji INSIDE Plinth + Tokyo Bay Basin + Bay Bridge + Sakura Grove!
    // =========================================================================
    // Shimmering Tokyo Bay Water Basin completely surrounding reclaimed Haneda airport island inside the wooden box!
    const tokyoBay = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(107.0, 125.0)), waterMat);
    tokyoBay.rotation.x = -Math.PI / 2;
    tokyoBay.position.set(1.5, -0.14, -41.0);
    this.hndGroup.add(tokyoBay);

    // Sculpted Snow-Capped MT. FUJI seated PHYSICALLY INSIDE the far rear-left corner of the Grand Walnut Plinth!
    const fujiPts: THREE.Vector2[] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const r = 3.2 + Math.pow(1 - t, 1.65) * 23.0;
      fujiPts.push(new THREE.Vector2(r, t * 22.5));
    }
    const fujiDioramaMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uBase: { value: new THREE.Color('#1d1740') },
          uSnow: { value: new THREE.Color('#fbcfe8') },
        },
        vertexShader: `
          varying float vY;
          varying vec3 vPos;
          void main() {
            vY = position.y;
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uBase;
          uniform vec3 uSnow;
          varying float vY;
          varying vec3 vPos;
          void main() {
            float ang = atan(vPos.z, vPos.x);
            float ridge = 13.8 + sin(ang * 7.0) * 1.1 + cos(ang * 11.0) * 0.55;
            float snow = smoothstep(ridge - 1.2, ridge + 1.4, vY);
            vec3 col = mix(uBase, uSnow, snow);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );
    const fujiDioramaMesh = new THREE.Mesh(this.trackGeo(new THREE.LatheGeometry(fujiPts, 36)), fujiDioramaMat);
    fujiDioramaMesh.position.set(-24.0, -0.18, -77.5);
    this.hndGroup.add(fujiDioramaMesh);

    // Illuminated Tokyo Bay Rainbow Suspension Bridge + 2 Gliding Bridge Cars (x=+27..+54, z=-64)!
    const bayBridgeDeck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(28.0, 0.36, 2.6)), steelMat);
    bayBridgeDeck.position.set(41.0, 2.4, -64.0);
    const cyanBridgeMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', toneMapped: false }));
    for (const tx of [33.0, 49.0]) {
      const pL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.45, 7.6, 0.45)), steelMat);
      pL.position.set(tx, 3.6, -65.1);
      const pR = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.45, 7.6, 0.45)), steelMat);
      pR.position.set(tx, 3.6, -62.9);
      const xBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.4, 0.4, 2.6)), cyanBridgeMat);
      xBar.position.set(tx, 6.8, -64.0);
      this.hndGroup.add(pL, pR, xBar);
    }
    const bridgeCable = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(8.2, 0.12, 6, 18, Math.PI)), cyanBridgeMat);
    bridgeCable.rotation.z = Math.PI;
    bridgeCable.scale.set(1.0, 0.46, 1.0);
    bridgeCable.position.set(41.0, 6.8, -64.0);
    this.hndGroup.add(bayBridgeDeck, bridgeCable);

    for (let c = 0; c < 2; c++) {
      const bc = new THREE.Group();
      const bHead = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.95, 0.35, 0.55)), warmWindowMat);
      bHead.position.y = 2.75;
      bc.position.set(30 + c * 12, 0, c === 0 ? -64.5 : -63.5);
      bc.add(bHead);
      this.bridgeCars.push(bc);
      this.hndGroup.add(bc);
    }

    // Miniature Illuminated Tokyo Waterfront Skyline + Red Tokyo Tower Accent Spire in Rear-Right Corner!
    const tkySpire = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(1.6, 14.5, 4)), londonRedMat);
    tkySpire.position.set(38.0, 7.1, -86.0);
    const tkyBeacon = this.makeLightSprite('#f472b6', 2.2, 2.3);
    tkyBeacon.position.set(38.0, 14.8, -86.0);
    this.hndGroup.add(tkySpire, tkyBeacon);

    // Twin Red-and-White Harbor Breakwater Lighthouses
    const lhWhiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#334155', emissiveIntensity: 0.35, roughness: 0.42 }));
    for (const lhx of [-26.5, 29.5]) {
      const lhBase = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.45, 0.65, 3.4, 10)), lhWhiteMat);
      lhBase.position.set(lhx, 1.55, -52.5);
      const lhBand = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.52, 0.56, 0.85, 10)), londonRedMat);
      lhBand.position.set(lhx, 1.85, -52.5);
      const lhGlow = this.makeLightSprite(lhx < 0 ? '#ef4444' : '#34d399', 1.6, 2.4);
      lhGlow.position.set(lhx, 3.55, -52.5);
      this.hndGroup.add(lhBase, lhBand, lhGlow);
    }

    // Lush Grove of 20 Glowing PINK SAKURA CHERRY BLOSSOM TREES!
    const sakuraSpots: Array<[number, number, number]> = [
      [25.6, -2.5, 1.15], [25.6, -9.8, 1.25], [25.6, -17.5, 1.1], [25.6, -25.2, 1.2], [25.6, -33.5, 1.15], [25.6, -41.0, 1.05],
      [18.8, 12.2, 1.3], [22.4, 13.8, 1.18], [14.2, 14.0, 1.12], [8.8, 13.6, 1.08],
      [-9.2, 13.6, 1.18], [-14.5, 14.2, 1.25], [-19.8, 13.4, 1.15],
      [-21.2, 3.5, 1.2], [-21.2, -6.5, 1.15], [-21.2, -23.5, 1.1], [-21.2, -37.5, 1.18],
      [11.6, -42.5, 1.15], [-8.5, -42.5, 1.2], [18.5, -42.5, 1.12],
    ];
    const trunkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#3b241c', roughness: 0.85 }));
    const sakuraMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f9a8d4', emissive: '#ec4899', emissiveIntensity: 0.72, roughness: 0.72 })
    );
    const trunkInst = new THREE.InstancedMesh(this.trackGeo(new THREE.CylinderGeometry(0.14, 0.22, 1.9, 6)), trunkMat, sakuraSpots.length);
    const crownInst = new THREE.InstancedMesh(this.trackGeo(new THREE.DodecahedronGeometry(1.38, 1)), sakuraMat, sakuraSpots.length * 2);
    for (let i = 0; i < sakuraSpots.length; i++) {
      const [tx, tz, sc] = sakuraSpots[i];
      dummy.position.set(tx, 0.95 * sc, tz);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(tx, 2.25 * sc, tz);
      dummy.scale.set(1.18 * sc, 0.85 * sc, 1.18 * sc);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i * 2, dummy.matrix);
      dummy.position.set(tx + 0.55 * sc, 1.95 * sc, tz - 0.4 * sc);
      dummy.scale.set(0.85 * sc, 0.72 * sc, 0.85 * sc);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    const sakuraReflA = this.makeWetReflectionQuad(6.5, 36.0, '#f472b6', 0.34);
    sakuraReflA.position.set(24.0, 0.036, -21.0);
    const sakuraReflB = this.makeWetReflectionQuad(16.0, 4.5, '#f472b6', 0.3);
    sakuraReflB.position.set(16.0, 0.036, 13.0);
    this.hndGroup.add(trunkInst, crownInst, sakuraReflA, sakuraReflB);
    this.hndGroup.visible = false;
    this.runwayGroup.add(this.hndGroup);

    // =========================================================================
    // 4. OSL (奥斯陆 · 峡湾雪松暖木小镇): Shimmering Oslo Fjord Inlet + 82 Snow-Laden Pines + Warm Scandinavian Cabins!
    // =========================================================================
    const timberMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#c97c3b', emissive: '#753c10', emissiveIntensity: 0.6, roughness: 0.52 })
    );
    const fjordWater = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(58.0, 50.0)), waterMat);
    fjordWater.rotation.x = -Math.PI / 2;
    fjordWater.position.set(25.0, -0.14, -77.0);
    this.oslGroup.add(fjordWater);

    // Rolling Snow-Covered Nordic Hills framing left & rear-left of fjord
    const hillGeo = this.trackGeo(new THREE.SphereGeometry(1, 12, 8));
    const oslHills: Array<[number, number, number, number, number]> = [
      [-38, -28, 14, 5.2, 18],
      [-39, -68, 16, 7.8, 22],
      [-16, -86, 18, 9.2, 16],
      [40, -14, 13, 4.6, 16],
      [40, -42, 14, 5.4, 16],
    ];
    for (const [hx, hz, sx, sy, sz] of oslHills) {
      const hill = new THREE.Mesh(hillGeo, snowMat);
      hill.position.set(hx, -0.2, hz);
      hill.scale.set(sx, sy, sz);
      this.oslGroup.add(hill);
    }

    // 82 Tall Snow-Dusted Conical Nordic Spruce/Pine Trees blanketing plinth & hills (2 InstancedMeshes!)
    const pineSpots: Array<[number, number, number]> = [];
    for (let x = -22.5; x <= -6.8; x += 2.8) pineSpots.push([x, 16.0, 1.08]);
    for (let x = 6.8; x <= 25.4; x += 2.8) pineSpots.push([x, 16.0, 1.05]);
    for (let z = 14.0; z >= -96.0; z -= 5.4) {
      pineSpots.push([-32.0 - (Math.abs(z) % 14), z, 1.35 + (Math.abs(z) % 0.45)]);
      pineSpots.push([-46.0, z, 1.5]);
      if (z > -50) pineSpots.push([36.0 + (Math.abs(z) % 12), z, 1.3]);
    }
    for (let x = -42; x <= 2; x += 5.5) pineSpots.push([x, -88.0 - (Math.abs(x) % 8), 1.55]);

    const pineBodyInst = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(1.25, 4.0, 7)), pineMat, pineSpots.length);
    const pineCapInst = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(0.92, 1.9, 7)), snowMat, pineSpots.length);
    for (let i = 0; i < pineSpots.length; i++) {
      const [px, pz, sc] = pineSpots[i];
      dummy.position.set(px, 1.9 * sc - 0.14, pz);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      pineBodyInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, 3.05 * sc - 0.14, pz);
      dummy.updateMatrix();
      pineCapInst.setMatrixAt(i, dummy.matrix);
    }
    pineBodyInst.instanceMatrix.needsUpdate = true;
    pineCapInst.instanceMatrix.needsUpdate = true;

    // 6 Cozy Warm-Lit Scandinavian Wooden Fjord Cabins nestled along fjord shore!
    const cabinSpots: Array<[number, number, number]> = [
      [-6.0, -64.0, 0.2], [2.5, -60.5, -0.15], [32.0, -54.0, 0.4], [41.5, -56.5, -0.3], [44.0, -28.0, 1.4], [-34.0, 6.0, 0.5],
    ];
    for (const [cxCab, czCab, rotY] of cabinSpots) {
      const cab = new THREE.Group();
      cab.position.set(cxCab, -0.14, czCab);
      cab.rotation.y = rotY;
      const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.2, 2.0, 2.6)), timberMat);
      body.position.y = 1.0;
      const roof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(2.6, 1.6, 4)), snowMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 2.75;
      const win = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.4, 0.72, 2.66)), warmWindowMat);
      win.position.y = 1.05;
      cab.add(body, roof, win);
      this.oslGroup.add(cab);
    }

    // Warm Scandinavian Honey-Cedar Timber Canopy crowning Terminal + white runway snow shoulders
    const timberCanopy = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.6, 0.42, 31.2)), timberMat);
    timberCanopy.position.set(17.4, 3.68, -22.5);
    const timberGable = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(3.2, 3.2, 29.6, 3)), timberMat);
    timberGable.rotation.x = -Math.PI / 2;
    timberGable.scale.set(1.38, 1.0, 0.46);
    timberGable.position.set(17.4, 4.55, -22.5);
    const oslSnowL = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(3.4, 54.0)), snowMat);
    oslSnowL.rotation.x = -Math.PI / 2;
    oslSnowL.position.set(-5.0, 0.028, -18.0);
    const oslSnowR = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(2.0, 52.0)), snowMat);
    oslSnowR.rotation.x = -Math.PI / 2;
    oslSnowR.position.set(4.5, 0.028, -18.0);
    this.oslGroup.add(pineBodyInst, pineCapInst, timberCanopy, timberGable, oslSnowL, oslSnowR);
    this.oslGroup.visible = false;
    this.runwayGroup.add(this.oslGroup);

    // =========================================================================
    // 5. KEF (雷克雅未克 · 蓝湖温泉火山极光岛): Volcanic Basalt Hills + Glowing Turquoise Blue Lagoon + Rising Geothermal Steam!
    // =========================================================================
    const basaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1b2430', emissive: '#071c26', emissiveIntensity: 0.35, roughness: 0.78, metalness: 0.18 })
    );
    const iceMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({ color: '#a5f3fc', emissive: '#164e63', emissiveIntensity: 0.58, roughness: 0.14, metalness: 0.18, clearcoat: 1.0 })
    );
    const lagoonMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#22d3ee', toneMapped: false })
    );

    // Glowing Luminous Turquoise Blue Lagoon Geothermal Pool tucked cleanly inside rear-left volcanic basin!
    const lagoonPool = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(11.5, 11.5, 0.14, 24)), lagoonMat);
    lagoonPool.scale.set(1.25, 1, 0.86);
    lagoonPool.position.set(-34.0, -0.1, -74.0);
    const lagoonGlow = this.makeWetReflectionQuad(30.0, 22.0, '#22d3ee', 0.42);
    lagoonGlow.position.set(-34.0, -0.02, -74.0);
    this.kefGroup.add(lagoonPool, lagoonGlow);

    // Soft rising geothermal steam sprites drifting gently above the Blue Lagoon!
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2;
      const sx = -34.0 + Math.cos(ang) * 5.2;
      const sz = -74.0 + Math.sin(ang) * 3.8;
      const stMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.steamSpriteMap,
          color: '#cffafe',
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const sp = new THREE.Sprite(stMat);
      sp.scale.set(5.5, 5.5, 1);
      sp.position.set(sx, 1.5, sz);
      this.kefGroup.add(sp);
      this.lagoonSteamSprites.push({ sprite: sp, baseX: sx, baseZ: sz, phase: s * 0.17 });
    }

    // Rugged Black Volcanic Basalt Hills & Snow-Crusted Lava Ridges framing the Grand Plinth (2 InstancedMeshes!)
    const basaltSpots: Array<[number, number, number, number]> = [];
    for (let x = -46; x <= 48; x += 8.5) basaltSpots.push([x, -94.0, 7.2, 8.5 + (Math.abs(x) % 5.5)]);
    for (let z = 12; z >= -84; z -= 10.5) {
      basaltSpots.push([-46.5, z, 5.8, 5.8 + (Math.abs(z) % 4.2)]);
      basaltSpots.push([48.5, z, 6.2, 6.4 + (Math.abs(z * 0.7) % 4.8)]);
    }
    // Basalt boulder ring hugging the Blue Lagoon edge
    for (let b = 0; b < 8; b++) {
      const a = (b / 8) * Math.PI * 2;
      basaltSpots.push([-34.0 + Math.cos(a) * 14.5, -74.0 + Math.sin(a) * 10.5, 3.2, 3.2]);
    }
    const basaltInst = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(1.0, 1.0, 6)), basaltMat, basaltSpots.length);
    const iceCapInst = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(0.68, 0.42, 6)), iceMat, basaltSpots.length);
    for (let i = 0; i < basaltSpots.length; i++) {
      const [rx, rz, rw, rh] = basaltSpots[i];
      dummy.position.set(rx, rh * 0.45 - 0.16, rz);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(rw, rh, rw * 0.9);
      dummy.updateMatrix();
      basaltInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(rx, rh * 0.78 - 0.16, rz);
      dummy.scale.set(rw * 0.85, rh * 0.55, rw * 0.8);
      dummy.updateMatrix();
      iceCapInst.setMatrixAt(i, dummy.matrix);
    }
    basaltInst.instanceMatrix.needsUpdate = true;
    iceCapInst.instanceMatrix.needsUpdate = true;

    const iceSheetL = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(3.8, 54.0)), iceMat);
    iceSheetL.rotation.x = -Math.PI / 2;
    iceSheetL.position.set(-5.1, 0.028, -18.0);
    const iceSheetR = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(2.2, 52.0)), iceMat);
    iceSheetR.rotation.x = -Math.PI / 2;
    iceSheetR.position.set(4.5, 0.028, -18.0);
    const iceGlow = this.makeWetReflectionQuad(9.0, 56.0, '#67e8f9', 0.28);
    iceGlow.position.set(0, 0.036, -18.0);
    this.kefGroup.add(basaltInst, iceCapInst, iceSheetL, iceSheetR, iceGlow);
    this.kefGroup.visible = false;
    this.runwayGroup.add(this.kefGroup);

    // =========================================================================
    // 6. PBH (不丹帕罗 · 喜马拉雅峡谷宗堡秘境): Monumental Canyon Cliffs Flush Inside Walnut Plinth + Paro Chhu River + Cliffside Dzong Monastery!
    // =========================================================================
    const cliffMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#6b433b', emissive: '#381915', emissiveIntensity: 0.45, roughness: 0.86, metalness: 0.06 })
    );
    const bhutanGoldMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#b45309', emissiveIntensity: 0.68, roughness: 0.34, metalness: 0.58 })
    );
    const bhutanCrimsonMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#b91c1c', emissive: '#6e1111', emissiveIntensity: 0.52, roughness: 0.56 })
    );
    const whitewashMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f5efe6', emissive: '#4d3a28', emissiveIntensity: 0.4, roughness: 0.72 })
    );

    // Winding Paro Chhu Himalayan Mountain River cutting cleanly along the left valley floor!
    const paroRiver = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(6.8, 118.0)), waterMat);
    paroRiver.rotation.x = -Math.PI / 2;
    paroRiver.position.set(-28.5, -0.14, -41.0);
    this.pbhGroup.add(paroRiver);

    // Monumental Layered Terraced Himalayan Canyon Walls rising flush inside the Left, Right & Rear Walnut Box!
    const cliffSpecs: Array<[number, number, number, number]> = [
      // Left Himalayan canyon wall
      [-42.0, 8.0, 10.5, 13.0], [-42.5, -10.0, 11.5, 16.5], [-43.0, -28.0, 12.0, 19.0], [-43.0, -48.0, 12.5, 22.0], [-42.0, -70.0, 13.0, 25.0], [-40.0, -90.0, 13.5, 27.0],
      // Rear Himalayan valley amphitheater peaks
      [-22.0, -90.0, 13.0, 24.5], [-4.0, -92.0, 12.0, 21.0], [16.0, -90.0, 13.0, 23.5], [36.0, -88.0, 13.5, 26.0],
      // Right Himalayan canyon wall
      [44.0, 6.0, 10.0, 12.5], [44.5, -14.0, 11.0, 16.0], [45.0, -34.0, 12.0, 18.5], [45.0, -56.0, 12.5, 21.5], [44.0, -74.0, 13.0, 24.0],
    ];
    const cliffInst = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(1, 1, 7)), cliffMat, cliffSpecs.length);
    const cliffSnowInst = new THREE.InstancedMesh(this.trackGeo(new THREE.ConeGeometry(0.46, 0.34, 7)), snowMat, cliffSpecs.length);
    for (let i = 0; i < cliffSpecs.length; i++) {
      const [cxC, czC, r, h] = cliffSpecs[i];
      dummy.position.set(cxC, h * 0.48 - 0.16, czC);
      dummy.rotation.set(0, i * 0.85, 0);
      dummy.scale.set(r, h, r * 1.15);
      dummy.updateMatrix();
      cliffInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(cxC, h * 0.83 - 0.16, czC);
      dummy.scale.set(r * 0.82, h * 0.65, r * 0.92);
      dummy.updateMatrix();
      cliffSnowInst.setMatrixAt(i, dummy.matrix);
      if (i % 2 === 0) {
        const lantern = this.makeLightSprite('#fbbf24', 1.75, 2.35);
        lantern.position.set(cxC, h * 0.82, czC);
        this.pbhGroup.add(lantern);
      }
    }
    cliffInst.instanceMatrix.needsUpdate = true;
    cliffSnowInst.instanceMatrix.needsUpdate = true;

    // Warm Lantern-Lit Cliffside Bhutanese Dzong Monastery perched on the rear-left cliff terrace!
    const monastery = new THREE.Group();
    monastery.position.set(-34.0, 11.2, -62.0);
    monastery.rotation.y = 0.42;
    const mBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.5, 3.6, 5.4)), whitewashMat);
    mBase.position.y = 1.8;
    const mBand = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.8, 0.72, 5.7)), bhutanCrimsonMat);
    mBand.position.y = 3.7;
    const mRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.6, 0.55, 6.4)), bhutanGoldMat);
    mRoof.position.y = 4.25;
    const mSpire = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.8, 2.2, 3.4)), whitewashMat);
    mSpire.position.y = 5.4;
    const mSpireRoof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(3.2, 1.8, 4)), bhutanGoldMat);
    mSpireRoof.rotation.y = Math.PI / 4;
    mSpireRoof.position.y = 7.25;
    const mWin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.8, 0.75, 5.55)), warmWindowMat);
    mWin.position.y = 2.45;
    const mGlow = this.makeLightSprite('#fbbf24', 4.5, 2.2);
    mGlow.position.set(0, 4.8, 2.8);
    monastery.add(mBase, mBand, mRoof, mSpire, mSpireRoof, mWin, mGlow);
    this.pbhGroup.add(monastery);

    // Traditional Bhutanese Dzong Tiered Gold-Trimmed Pitched Roofs crowning Terminal & Cargo + Prayer Flags!
    const dzongBand = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.6, 0.44, 31.2)), bhutanCrimsonMat);
    dzongBand.position.set(17.4, 3.68, -22.5);
    const dzongTier1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.2, 0.34, 31.8)), bhutanGoldMat);
    dzongTier1.position.set(17.4, 4.02, -22.5);
    const dzongTier2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.4, 0.46, 28.6)), bhutanCrimsonMat);
    dzongTier2.position.set(17.4, 4.42, -22.5);
    const dzongTier3 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.4, 0.38, 26.2)), bhutanGoldMat);
    dzongTier3.position.set(17.4, 4.82, -22.5);
    const dzongFinial = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.42, 0.42, 23.0)), bhutanGoldMat);
    dzongFinial.position.set(17.4, 5.18, -22.5);
    const cargoGoldRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.0, 0.34, 7.8)), bhutanGoldMat);
    cargoGoldRoof.position.set(-14.6, 2.44, 7.8);
    const flagColors = ['#3b82f6', '#f8fafc', '#ef4444', '#22c55e', '#facc15'];
    for (let f = 0; f < 10; f++) {
      const fx = f < 5 ? -16.5 + f * 2.1 : 7.8 + (f - 5) * 2.1;
      const flag = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.45, 0.55, 0.08)),
        this.trackMat(new THREE.MeshBasicMaterial({ color: flagColors[f % 5] }))
      );
      flag.position.set(fx, 1.1, 15.8);
      this.pbhGroup.add(flag);
    }
    this.pbhGroup.add(cliffInst, cliffSnowInst, dzongBand, dzongTier1, dzongTier2, dzongTier3, dzongFinial, cargoGoldRoof);
    this.pbhGroup.visible = false;
    this.runwayGroup.add(this.pbhGroup);
  }

  private buildFuji(): void {
    const points: THREE.Vector2[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const radius = 4.8 + Math.pow(1 - t, 1.65) * 36.0;
      const y = t * 19.5;
      points.push(new THREE.Vector2(radius, y));
    }
    const fujiGeo = this.trackGeo(new THREE.LatheGeometry(points, 40));
    const fujiMat = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
          uBaseColor: { value: new THREE.Color('#1d153c') },
          uSnowColor: { value: new THREE.Color('#fbcfe8') },
        },
        vertexShader: `
          varying float vY;
          void main() {
            vY = position.y;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uBaseColor;
          uniform vec3 uSnowColor;
          varying float vY;
          void main() {
            float snow = smoothstep(12.0, 15.2, vY);
            vec3 col = mix(uBaseColor, uSnowColor, snow * 0.72);
            float alpha = smoothstep(0.0, 5.5, vY) * 0.78;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      })
    );
    const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
    this.fujiGroup.add(fujiMesh);
    this.fujiGroup.position.set(-28, -14.0, -135);
    this.fujiGroup.visible = false;
  }

  private buildAurora(): void {
    // Sweeping Luminous Emerald-Cyan-Violet Aurora Borealis Curtains arching vividly over KEF in BOTH Lobby & Cockpit!
    const ribbonGeo = this.trackGeo(new THREE.PlaneGeometry(118, 22, 44, 6));
    for (let i = 0; i < 3; i++) {
      const mat = this.trackMat(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: { value: 0 },
            uOffset: { value: i * 2.1 },
            uColorA: { value: new THREE.Color(i === 0 ? '#10b981' : i === 1 ? '#22d3ee' : '#34d399') },
            uColorB: { value: new THREE.Color(i === 0 ? '#38bdf8' : i === 1 ? '#a855f7' : '#2dd4bf') },
          },
          vertexShader: `
            uniform float uTime;
            uniform float uOffset;
            varying vec2 vUv;
            void main() {
              vUv = uv;
              vec3 pos = position;
              pos.z += sin(pos.x * 0.065 + uTime * 0.65 + uOffset) * 7.5;
              pos.y += cos(pos.x * 0.045 - uTime * 0.45 + uOffset) * 2.6;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform float uOffset;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            varying vec2 vUv;
            void main() {
              float vertFade = sin(vUv.y * 3.14159);
              float horizFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
              float streaks = 0.52 + 0.48 * sin(vUv.x * 42.0 + uTime * 0.9 + uOffset);
              float alpha = vertFade * vertFade * horizFade * streaks * 0.72;
              vec3 col = mix(uColorA, uColorB, vUv.y);
              gl_FragColor = vec4(col, alpha);
            }
          `,
        })
      );
      this.auroraMaterials.push(mat);
      const mesh = new THREE.Mesh(ribbonGeo, mat);
      mesh.position.set(i === 0 ? -8 : i === 1 ? 14 : 2, 12 + i * 5.2, -78 - i * 14);
      mesh.rotation.y = i === 0 ? 0.14 : i === 1 ? -0.16 : 0.04;
      this.auroraGroup.add(mesh);
    }
    this.auroraGroup.visible = false;
  }

  private buildClouds(): void {
    // Subtle dark-blue nocturnal mist wisps drifting gently from ahead (-Z) to behind (+Z)
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const cloudCount = 16;
    for (let i = 0; i < cloudCount; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.cloudSpriteMap,
          color: ATMOSPHERES.yul.cloudTint.clone(),
          transparent: true,
          opacity: 0.18 + rand() * 0.14,
          depthWrite: false,
        })
      );
      this.cloudMaterials.push(mat);
      const sprite = new THREE.Sprite(mat);
      const baseX = (rand() - 0.5) * 110;
      const baseY = 9.0 + rand() * 16.0;
      const z = -14 - rand() * 120;
      const scaleW = 16 + rand() * 20;
      sprite.scale.set(scaleW, scaleW * (0.34 + rand() * 0.12), 1);
      sprite.position.set(baseX, baseY, z);
      this.bankGroup.add(sprite);

      this.clouds.push({
        sprite,
        speedMul: 0.55 + rand() * 0.55,
        baseX,
        baseY,
        z,
      });
    }
  }

  private buildTrafficPool(): void {
    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.36, metalness: 0.45 })
    );
    const wingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.42, metalness: 0.4 })
    );
    const tailMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.3 })
    );

    const fuseGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 2.2, 10));
    fuseGeo.rotateX(Math.PI / 2);
    const wingGeo = this.trackGeo(new THREE.BoxGeometry(2.8, 0.05, 0.42));
    const tailWingGeo = this.trackGeo(new THREE.BoxGeometry(0.95, 0.04, 0.25));
    const vTailGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.55, 0.38));

    for (let i = 0; i < 8; i++) {
      const group = new THREE.Group();
      const fuse = new THREE.Mesh(fuseGeo, bodyMat);
      const wing = new THREE.Mesh(wingGeo, wingMat);
      wing.position.set(0, -0.02, 0.08);
      const hTail = new THREE.Mesh(tailWingGeo, wingMat);
      hTail.position.set(0, 0.08, 0.96);
      const vTail = new THREE.Mesh(vTailGeo, tailMat);
      vTail.position.set(0, 0.28, 0.94);

      const leftNav = this.makeLightSprite('#ef4444', 0.65, 2.2);
      leftNav.position.set(-1.42, 0, 0.1);
      const rightNav = this.makeLightSprite('#22c55e', 0.65, 2.2);
      rightNav.position.set(1.42, 0, 0.1);
      const strobeSprite = this.makeLightSprite('#ff4d4f', 1.25, 2.4);
      strobeSprite.position.set(0, 0.38, 0.35);

      group.add(fuse, wing, hTail, vTail, leftNav, rightNav, strobeSprite);
      group.visible = false;
      this.bankGroup.add(group);

      this.trafficPool.push({
        group,
        strobeSprite,
        active: false,
        clearing: false,
        clearElapsed: 0,
        clearDir: i % 2 === 0 ? -1 : 1,
        targetPos: new THREE.Vector3(),
        basePhase: i * 1.17,
      });
    }
  }

  public syncState(state: ClientGameState | null, scenario: AirportScenario, weatherOverride?: WeatherType): void {
    const atmo = ATMOSPHERES[scenario.id] ?? ATMOSPHERES.yul;
    this.targetAtmosphere = atmo;
    const prevWeather = this.currentWeather;
    const nextWeather: WeatherType = weatherOverride ?? state?.weather ?? 'rain';
    this.currentWeather = nextWeather;
    const weatherChanged = prevWeather !== nextWeather;
    const scenarioChanged = this.currentScenarioId !== scenario.id;

    if (nextWeather === 'storm' && prevWeather !== 'storm') {
      // Trigger first dramatic storm lightning flash smoothly ~3s after entering Storm weather
      this.lightningCooldown = 2.8;
    } else if (nextWeather !== 'storm') {
      this.lightningAge = -1;
      this.thunderPendingDelay = -1;
      this.lightningIntensity = 0;
    }

    // Update dynamic per-airport brass plaque, terminal neon signboard & signature plinth props!
    if (scenarioChanged) {
      this.currentScenarioId = scenario.id;
      const plaqueTex = this.textures.getBrassPlaqueTexture(scenario.id);
      this.brassPlaqueMat.map = plaqueTex;
      this.brassPlaqueMat.emissiveMap = plaqueTex;
      this.brassPlaqueMat.needsUpdate = true;

      const signTex = this.textures.getTerminalSignTexture(scenario.id);
      this.terminalSignMat.map = signTex;
      this.terminalSignMat.emissiveMap = signTex;
      this.terminalSignMat.needsUpdate = true;

      this.busBodyMat.color.set(atmo.londonBus ? '#dc2626' : '#e2e8f0');
      if (this.londonBusUpperDeck) {
        this.londonBusUpperDeck.visible = atmo.londonBus;
      }
      this.yulGroup.visible = scenario.id === 'yul';
      this.lhrGroup.visible = scenario.id === 'lhr';
      this.hndGroup.visible = scenario.id === 'hnd';
      this.oslGroup.visible = scenario.id === 'osl';
      this.kefGroup.visible = scenario.id === 'kef';
      this.pbhGroup.visible = scenario.id === 'pbh';
      // Mt. Fuji is now physically sculpted INSIDE the HND Grand Walnut Plinth — keep floating exterior fujiGroup hidden!
      this.fujiGroup.visible = false;
      this.auroraGroup.visible = atmo.aurora;
      if (this.hedgeInst) {
        this.hedgeInst.visible = atmo.showHedges;
      }
      if (this.regionalGroundMat) {
        const regColors: Record<string, [string, string]> = {
          yul: ['#7a96b4', '#1d2d44'],
          lhr: ['#12221c', '#07110e'],
          hnd: ['#082442', '#0a2240'],
          osl: ['#94b4d2', '#203652'],
          kef: ['#1a2836', '#0b1e2c'],
          pbh: ['#4a312c', '#241412'],
        };
        const [rc, re] = regColors[scenario.id] ?? regColors.yul;
        this.regionalGroundMat.color.set(rc);
        this.regionalGroundMat.emissive.set(re);
      }
      // Snap key sky gradient colors immediately when switching airport cards in Lobby!
      this.skyUniforms.uTopColor.value.copy(atmo.topColor);
      this.skyUniforms.uMidColor.value.copy(atmo.midColor);
      this.skyUniforms.uHorizonColor.value.copy(atmo.horizonColor);
      this.skyUniforms.uGroundColor.value.copy(atmo.groundColor);
    }

    // Apply live tarmac/runway frost sheen & floodlight cone density for active airport + weather combination!
    if (scenarioChanged || weatherChanged) {
      const snowTint = nextWeather === 'snow' ? 0.44 : 0.0;
      const coneMul =
        nextWeather === 'fog' ? 1.48 : nextWeather === 'clear' ? 0.72 : nextWeather === 'storm' ? 1.18 : 1.0;

      if (this.wetTarmacMat) {
        this.wetTarmacMat.color.copy(atmo.tarmacColor).lerp(new THREE.Color('#3c5574'), snowTint);
        this.wetTarmacMat.emissive.copy(atmo.tarmacEmissive).lerp(new THREE.Color('#142a40'), snowTint);
      }
      if (this.rwyMat) {
        this.rwyMat.emissive.copy(atmo.runwayEmissive).lerp(new THREE.Color('#153048'), snowTint);
      }
      if (this.highConeMat) {
        this.highConeMat.uniforms.uColor.value.copy(atmo.floodlightColor);
        this.highConeMat.uniforms.uOpacity.value = Math.min(0.66, atmo.floodConeOpacity * coneMul);
      }
      if (this.streetConeMat) {
        this.streetConeMat.uniforms.uColor.value.copy(atmo.floodlightColor);
        this.streetConeMat.uniforms.uOpacity.value = Math.min(0.7, (atmo.floodConeOpacity + 0.04) * coneMul);
      }
      if (this.floodPoolMat) {
        this.floodPoolMat.color.copy(atmo.floodlightColor);
        this.floodPoolMat.opacity = nextWeather === 'clear' ? 0.36 : nextWeather === 'fog' ? 0.62 : 0.52;
      }
      this.snowMat.color.copy(nextWeather === 'snow' ? new THREE.Color('#f0f9ff') : atmo.snowColor);
    }

    const isLobby = !state || state.phase === 'lobby';
    this.isLobby = isLobby;
    this.isIceMode = Boolean(scenario.modules.iceBrakes);
    this.currentWind = state ? state.currentWind : 0;
    this.isCrashed = state?.phase === 'lost';
    this.isWon = state?.phase === 'won';

    if (isLobby) {
      this.targetAxis = 0;
      // Authentic airborne final-approach glideslope above & 20 units behind the museum diorama rim!
      this.targetRunwayZ = -42.0;
      this.targetRunwayY = -9.6;
      this.targetPitchRad = 0.015;
      this.flightSpeed = 0.9;
      this.setPapiMode('ideal');
    } else if (state.phase === 'won') {
      this.targetAxis = 0;
      // Main landing gear tires settle flush onto the glistening wet touchdown zone!
      this.targetRunwayZ = -12.0;
      this.targetRunwayY = -0.82;
      this.targetPitchRad = 0.032;
      this.flightSpeed = 0.35;
      this.setPapiMode('ideal');
    } else {
      this.targetAxis = state.axis;
      const lastTileIdx = Math.max(1, scenario.approachTraffic.length - 1);
      const remainingTiles = Math.max(0, lastTileIdx - state.approachPos);
      const distNorm = Math.min(1, remainingTiles / lastTileIdx); // 1.0 = 6 tiles out -> 0.0 = at airport
      const altNorm = Math.min(1, Math.max(0, state.altitude / 6000)); // 1.0 = 6000ft -> 0.0 = 0ft

      // True 3D Glideslope Distance & Altitude Progression:
      // Round 1 (6 tiles, 6000ft) -> runwayZ=-55 (threshold 42u ahead, walnut rim 33u ahead!), runwayY=-12.5 high!
      // Short Final (0 tiles, 1000ft) -> runwayZ=-18, runwayY=-2.4 -> Touchdown (-12, -0.82)!
      this.targetRunwayZ = THREE.MathUtils.lerp(-18.0, -55.0, distNorm * 0.78 + altNorm * 0.22);
      this.targetRunwayY = THREE.MathUtils.lerp(-1.95, -12.5, altNorm * 0.78 + distNorm * 0.22);
      this.targetPitchRad = THREE.MathUtils.lerp(0.01, -0.028, 1 - altNorm);

      const spd = state.lastSpeed ?? 6;
      this.flightSpeed = 0.75 + (spd / 12) * 1.05;

      const approachProgress = 1 - distNorm;
      if (altNorm > 1 - approachProgress + 0.3) {
        this.setPapiMode('high');
      } else if (1 - approachProgress > altNorm + 0.3) {
        this.setPapiMode('low');
      } else {
        this.setPapiMode('ideal');
      }
    }

    // In Lobby diorama showcase, keep sky clean around the hero plinth; in-flight place traffic cleanly along glideslope!
    const trafficArr = isLobby ? [] : state.approachTraffic;
    const pos = state && !isLobby ? state.approachPos : 0;
    this.syncTrafficPlanes(trafficArr, pos, isLobby);
  }

  private setPapiMode(mode: 'ideal' | 'high' | 'low'): void {
    this.papiSprites.forEach((sp, i) => {
      const mat = sp.material as THREE.SpriteMaterial;
      if (mode === 'high') {
        mat.color.set(i < 3 ? '#ffffff' : '#ef4444').multiplyScalar(2.3);
      } else if (mode === 'low') {
        mat.color.set('#ef4444').multiplyScalar(2.5);
      } else {
        mat.color.set(i < 2 ? '#ffffff' : '#ef4444').multiplyScalar(2.3);
      }
    });
  }

  public captureSkyPMREM(
    pmremGenerator: THREE.PMREMGenerator,
    scenarioId: string
  ): THREE.WebGLRenderTarget {
    const atmo = ATMOSPHERES[scenarioId] ?? ATMOSPHERES.yul;
    const prevTop = this.skyUniforms.uTopColor.value.clone();
    const prevMid = this.skyUniforms.uMidColor.value.clone();
    const prevHor = this.skyUniforms.uHorizonColor.value.clone();
    const prevGnd = this.skyUniforms.uGroundColor.value.clone();
    const prevSun = this.skyUniforms.uSunColor.value.clone();
    const prevDir = this.skyUniforms.uSunDir.value.clone();

    // Slightly brighter studio IBL capture so wet puddles & brushed aluminum cockpit metals sparkle cleanly
    this.skyUniforms.uTopColor.value.copy(atmo.topColor).lerp(new THREE.Color('#13294d'), 0.45);
    this.skyUniforms.uMidColor.value.copy(atmo.midColor).lerp(new THREE.Color('#1e3a66'), 0.45);
    this.skyUniforms.uHorizonColor.value.copy(atmo.horizonColor).lerp(new THREE.Color('#3b5582'), 0.45);
    this.skyUniforms.uGroundColor.value.set('#2a1d14'); // warm subtle museum tabletop bounce!
    this.skyUniforms.uSunColor.value.copy(atmo.sunColor);
    this.skyUniforms.uSunDir.value.copy(atmo.sunDirection);

    const rt = pmremGenerator.fromScene(this.skyCaptureScene, 0.04);

    this.skyUniforms.uTopColor.value.copy(prevTop);
    this.skyUniforms.uMidColor.value.copy(prevMid);
    this.skyUniforms.uHorizonColor.value.copy(prevHor);
    this.skyUniforms.uGroundColor.value.copy(prevGnd);
    this.skyUniforms.uSunColor.value.copy(prevSun);
    this.skyUniforms.uSunDir.value.copy(prevDir);
    return rt;
  }

  public getSunColor(): THREE.Color {
    return this.targetAtmosphere.sunColor;
  }

  public getHorizonColor(): THREE.Color {
    return this.targetAtmosphere.horizonColor;
  }

  public getFogColor(): THREE.Color {
    return this.targetAtmosphere.fogColor;
  }

  public getFogDensity(): number {
    switch (this.currentWeather) {
      case 'clear':
        return 0.0017;
      case 'fog':
        return this.externalView ? 0.0094 : 0.0148;
      case 'storm':
        return this.externalView ? 0.0046 : 0.0062;
      case 'snow':
        return this.externalView ? 0.0038 : 0.0052;
      case 'rain':
      default:
        return this.targetAtmosphere.fogDensity;
    }
  }

  public getLightningIntensity(): number {
    return this.lightningIntensity;
  }

  public getWeather(): WeatherType {
    return this.currentWeather;
  }

  public setExternalView(external: boolean): void {
    this.externalView = external;
  }

  public setFastMode(fast: boolean): void {
    for (let i = 0; i < this.clouds.length; i++) {
      this.clouds[i].sprite.visible = !fast || i < 8;
    }
    this.rainGeo.setDrawRange(0, fast ? 960 : this.rainCount * 2);
  }

  public triggerRadioClearEffect(): void {
    for (const plane of this.trafficPool) {
      if (plane.clearing && plane.clearElapsed < 0.25) {
        plane.clearElapsed = 0.05;
      }
    }
  }

  private syncTrafficPlanes(approachTraffic: number[], approachPos: number, isLobby: boolean): void {
    const key = `${isLobby ? 'L' : 'G'}:${approachPos}:${Math.round(this.targetRunwayZ)}:${approachTraffic.join(',')}`;
    if (key === this.lastTrafficKey) return;
    this.lastTrafficKey = key;

    // Position active traffic aircraft cleanly ALONG the 3D glideslope corridor between the jet and runway threshold!
    const remainingSpan = Math.max(1, approachTraffic.length - approachPos);
    const threshZ = this.targetRunwayZ + 10.0;
    const threshY = this.targetRunwayY + 1.8;

    const desiredPositions: THREE.Vector3[] = [];
    let planeOrder = 0;
    for (let tileIdx = approachPos; tileIdx < approachTraffic.length; tileIdx++) {
      const count = approachTraffic[tileIdx] ?? 0;
      const relTile = tileIdx - approachPos;
      const t = Math.min(0.92, (relTile + 0.45) / Math.max(2, remainingSpan));
      for (let k = 0; k < count; k++) {
        if (desiredPositions.length >= this.trafficPool.length) break;
        const side = planeOrder % 2 === 0 ? -1 : 1;
        const lane = Math.floor(planeOrder / 2) % 3;
        const z = THREE.MathUtils.lerp(-7.5, threshZ - 2.0, t) - k * 2.2;
        const y = THREE.MathUtils.lerp(-0.4, threshY, t) + (k % 2) * 0.75;
        const x = side * (2.6 + lane * 1.9 + (relTile % 2) * 0.55);
        desiredPositions.push(new THREE.Vector3(x, y, z));
        planeOrder += 1;
      }
    }

    for (let i = 0; i < this.trafficPool.length; i++) {
      const plane = this.trafficPool[i];
      if (i < desiredPositions.length) {
        const wasInactive = !plane.active && !plane.clearing;
        plane.active = true;
        plane.clearing = false;
        plane.clearElapsed = 0;
        plane.targetPos.copy(desiredPositions[i]);
        plane.group.visible = true;
        if (wasInactive) {
          plane.group.position.copy(desiredPositions[i]);
          plane.group.rotation.set(0, 0, 0);
        }
      } else if (plane.active && !plane.clearing) {
        plane.active = false;
        plane.clearing = true;
        plane.clearElapsed = 0;
        plane.clearDir = plane.group.position.x >= 0 ? 1 : -1;
      }
    }
  }

  public update(dt: number, elapsed: number): void {
    const safeDt = Math.min(dt, 0.05);
    const colorLerp = 1 - Math.exp(-safeDt / 0.42);
    this.skyUniforms.uTime.value = elapsed;

    // 1. Smoothly blend nocturnal gallery sky & per-airport hedge mood
    this.skyUniforms.uTopColor.value.lerp(this.targetAtmosphere.topColor, colorLerp);
    this.skyUniforms.uMidColor.value.lerp(this.targetAtmosphere.midColor, colorLerp);
    this.skyUniforms.uHorizonColor.value.lerp(this.targetAtmosphere.horizonColor, colorLerp);
    this.skyUniforms.uGroundColor.value.lerp(this.targetAtmosphere.groundColor, colorLerp);
    this.skyUniforms.uSunColor.value.lerp(this.targetAtmosphere.sunColor, colorLerp);
    this.skyUniforms.uSunDir.value.lerp(this.targetAtmosphere.sunDirection, colorLerp).normalize();
    this.hedgeMat.color.lerp(this.targetAtmosphere.hedgeColor, colorLerp);

    const targetEmergency = this.isCrashed ? 0.52 + 0.14 * Math.sin(elapsed * 7) : 0;
    this.emergencyTint = THREE.MathUtils.lerp(
      this.emergencyTint,
      targetEmergency,
      1 - Math.exp(-safeDt / 0.25)
    );
    this.skyUniforms.uEmergencyTint.value = this.emergencyTint;

    // 2. Smooth Aircraft Bank (interior cockpit tilts world; external museum diorama stays gracefully level!)
    const gentleSway = this.isWon || this.externalView ? 0 : Math.sin(elapsed * 0.7) * 0.006;
    const crashRoll = this.isCrashed && !this.externalView ? Math.sign(this.targetAxis || 1) * 0.42 : 0;
    const desiredBank = this.externalView
      ? 0
      : (this.targetAxis * 12 * Math.PI) / 180 + gentleSway + crashRoll;
    const desiredPitch = this.externalView ? 0 : this.targetPitchRad;
    this.currentBankRad = THREE.MathUtils.lerp(this.currentBankRad, desiredBank, 1 - Math.exp(-safeDt / 0.26));
    this.currentPitchRad = THREE.MathUtils.lerp(this.currentPitchRad, desiredPitch, 1 - Math.exp(-safeDt / 0.36));
    this.bankGroup.rotation.z = this.currentBankRad;
    this.bankGroup.rotation.x = this.currentPitchRad;

    // 1b. Dynamic Weather Sky Mood: Clear Stars, Brooding Storm Darkening & Realistic Distant Double-Flash Lightning!
    const targetStarOpacity = this.currentWeather === 'clear' ? 0.92 : 0.0;
    this.starMat.opacity = THREE.MathUtils.lerp(this.starMat.opacity, targetStarOpacity, safeDt * 3.2);
    this.starPoints.visible = this.starMat.opacity > 0.02;

    const targetDarken = this.currentWeather === 'storm' ? 0.44 : this.currentWeather === 'fog' ? 0.14 : 0.0;
    this.skyUniforms.uWeatherDarken.value = THREE.MathUtils.lerp(
      this.skyUniforms.uWeatherDarken.value,
      targetDarken,
      safeDt * 2.5
    );

    if (this.currentWeather === 'storm') {
      if (this.lightningAge >= 0) {
        this.lightningAge += safeDt;
        const a = this.lightningAge;
        // Authentic double-pulse distant sheet lightning waveform (sharp peak -> dip -> stronger peak -> sky fade)
        if (a < 0.08) {
          this.lightningIntensity = (a / 0.08) * 0.82;
        } else if (a < 0.15) {
          this.lightningIntensity = 0.18;
        } else if (a < 0.24) {
          this.lightningIntensity = 1.0;
        } else if (a < 0.56) {
          this.lightningIntensity = Math.max(0, 1.0 - (a - 0.24) / 0.32);
        } else {
          this.lightningAge = -1;
          this.lightningIntensity = 0;
        }
      } else {
        this.lightningIntensity = 0;
        this.lightningCooldown -= safeDt;
        if (this.lightningCooldown <= 0) {
          this.lightningAge = 0;
          this.thunderPendingDelay = 0.36;
          this.lightningCooldown = 7.2 + Math.random() * 6.5;
        }
      }

      if (this.thunderPendingDelay > 0) {
        this.thunderPendingDelay -= safeDt;
        if (this.thunderPendingDelay <= 0) {
          this.thunderPendingDelay = -1;
          this.onThunderCb?.();
        }
      }
    } else {
      this.lightningIntensity = THREE.MathUtils.lerp(this.lightningIntensity, 0, safeDt * 10);
    }
    this.skyUniforms.uLightningFlash.value = this.lightningIntensity;

    // 3. Diorama Approach Descent & Subtle Dotted Cyan-Emerald ILS Glideslope Path
    const rwyDamp = 1 - Math.exp(-safeDt / 0.42);
    this.currentRunwayZ = THREE.MathUtils.lerp(this.currentRunwayZ, this.targetRunwayZ, rwyDamp);
    this.currentRunwayY = THREE.MathUtils.lerp(this.currentRunwayY, this.targetRunwayY, rwyDamp);
    this.runwayGroup.position.set(0, this.currentRunwayY, this.currentRunwayZ);

    const showGlideslope = this.externalView && !this.isWon;
    this.glideslopeInst.visible = showGlideslope;
    if (showGlideslope) {
      const startY = -0.55;
      const startZ = -3.8;
      const endY = this.currentRunwayY + 0.38;
      const endZ = this.currentRunwayZ + 8.5;
      const dy = endY - startY;
      const dz = endZ - startZ;
      const pitch = Math.atan2(dy, -dz); // slopes smoothly down toward runway threshold!
      const pulsePhase = (elapsed * 2.4) % 1.0;

      for (let i = 0; i < this.glideslopeCount; i++) {
        const t = (i + 0.5) / this.glideslopeCount;
        this.scratchDummy.position.set(0, startY + dy * t, startZ + dz * t);
        this.scratchDummy.rotation.set(pitch, 0, 0);
        this.scratchDummy.scale.set(1, 1, 1);
        this.scratchDummy.updateMatrix();
        this.glideslopeInst.setMatrixAt(i, this.scratchDummy.matrix);

        // Chasing luminous cyan-emerald wave guiding the eye down the glideslope!
        const waveDist = Math.abs(((t - pulsePhase + 1) % 1) - 0.5);
        const pulse = 0.42 + 0.58 * Math.max(0, 1 - waveDist * 4.5);
        this.scratchColor.setRGB(0.22 * pulse, 0.88 * pulse, 0.86 * pulse);
        this.glideslopeInst.setColorAt(i, this.scratchColor);
      }
      this.glideslopeInst.instanceMatrix.needsUpdate = true;
      if (this.glideslopeInst.instanceColor) this.glideslopeInst.instanceColor.needsUpdate = true;
    }

    // 4. Animated Airport Beacons, ASR Radar, Follow-Me Van, Windsock & Chasing Rabbit Approach Strobes
    if (this.atcBeaconSprite) {
      const flash = 0.38 + 0.62 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 3.2), 3);
      (this.atcBeaconSprite.material as THREE.SpriteMaterial).opacity = flash;
      const bs = 1.15 + flash * 0.85;
      this.atcBeaconSprite.scale.set(bs, bs, 1);
    }
    if (this.atcRadarPivot) {
      this.atcRadarPivot.rotation.y = elapsed * 1.25;
    }
    if (this.atcRedBeacons.length > 0) {
      const redPulse = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 2.5), 4);
      for (const rb of this.atcRedBeacons) {
        (rb.material as THREE.SpriteMaterial).opacity = redPulse;
      }
    }
    if (this.followMeBeacon) {
      const p = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 7.2), 3);
      (this.followMeBeacon.material as THREE.SpriteMaterial).opacity = p;
    }
    if (this.windsockPivot) {
      const baseAng = this.currentWind !== 0 ? (this.currentWind > 0 ? 0.0 : Math.PI) : 0.35;
      this.windsockPivot.rotation.y = baseAng + Math.sin(elapsed * 3.8) * 0.14;
      this.windsockPivot.rotation.z = -0.18 + Math.sin(elapsed * 5.2) * 0.06;
    }

    // 4b. Living Animated Miniature Airport Ground Life (Shuttle Bus, Taxis, Follow-Me Van, Baggage Tug Train, Marshallers & Walkers!)
    for (let i = 0; i < this.movingVehicles.length; i++) {
      const v = this.movingVehicles[i];
      const u = ((elapsed / v.cycleSec) + v.phaseOffset) % 1.0;
      if (v.pingPong) {
        // Smooth ping-pong back & forth along apron service lane with gentle turnaround deceleration
        const forward = u < 0.5;
        const localT = forward ? u * 2.0 : (u - 0.5) * 2.0;
        const eased = localT * localT * (3 - 2 * localT);
        const z = forward
          ? THREE.MathUtils.lerp(v.zStart, v.zEnd, eased)
          : THREE.MathUtils.lerp(v.zEnd, v.zStart, eased);
        v.group.position.set(v.x, 0.04, z);
        const movingPlusZ = forward ? v.zEnd > v.zStart : v.zStart > v.zEnd;
        v.group.rotation.y = movingPlusZ ? 0 : Math.PI;
      } else {
        // Continuous curbside drop-off loop with smooth ~2.5s passenger stop right at terminal entrance!
        const stopFrac = Math.min(0.85, Math.max(0.15, (v.stopZ - v.zStart) / (v.zEnd - v.zStart)));
        const pauseSpan = 0.14; // ~2.8s stop
        let zNorm: number;
        if (u < stopFrac - pauseSpan * 0.5) {
          const t = u / (stopFrac - pauseSpan * 0.5);
          zNorm = stopFrac * (t * (2 - t)); // smooth deceleration into curb stop
        } else if (u < stopFrac + pauseSpan * 0.5) {
          zNorm = stopFrac; // paused cleanly at terminal curb / crosswalk!
        } else {
          const t = (u - (stopFrac + pauseSpan * 0.5)) / (1 - (stopFrac + pauseSpan * 0.5));
          zNorm = stopFrac + (1 - stopFrac) * (t * t); // smooth acceleration away!
        }
        const z = THREE.MathUtils.lerp(v.zStart, v.zEnd, zNorm);
        v.group.position.set(v.x, 0.04, z);
        v.group.rotation.y = v.zEnd >= v.zStart ? 0 : Math.PI;
      }
    }

    // Waving Twin-Wand High-Vis Aircraft Marshallers!
    for (let i = 0; i < this.marshallers.length; i++) {
      const m = this.marshallers[i];
      const wave = Math.sin(elapsed * 5.2 + m.phase);
      m.leftArm.rotation.z = -2.15 + wave * 0.62;
      m.rightArm.rotation.z = 2.15 - wave * 0.62;
    }

    // Miniature Walking Ground Crew & Crosswalk Passengers (gentle stride bob + turnaround!)
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      const cyc = (elapsed * w.speed + w.phase) % 2.0;
      const forward = cyc < 1.0;
      const t = forward ? cyc : 2.0 - cyc;
      const wx = THREE.MathUtils.lerp(w.x0, w.x1, t);
      const wz = THREE.MathUtils.lerp(w.z0, w.z1, t);
      const bob = Math.abs(Math.sin(elapsed * 9.5 + w.phase * 10)) * 0.075;
      w.group.position.set(wx, 0.02 + bob, wz);
      const dx = forward ? w.x1 - w.x0 : w.x0 - w.x1;
      const dz = forward ? w.z1 - w.z0 : w.z0 - w.z1;
      w.group.rotation.y = Math.atan2(dx, dz);
    }

    // Regional living landmark animations (London Eye wheel, St. Lawrence river barge, Tokyo Bay bridge cars, Blue Lagoon steam!)
    if (this.londonEyeWheel && this.lhrGroup.visible) {
      this.londonEyeWheel.rotation.z = -elapsed * 0.14;
    }
    if (this.stLawrenceBarge && this.yulGroup.visible) {
      const bz = -94.0 + ((elapsed * 2.2) % 108.0);
      this.stLawrenceBarge.position.z = bz;
    }
    if (this.hndGroup.visible && this.bridgeCars.length === 2) {
      this.bridgeCars[0].position.x = 28.0 + ((elapsed * 4.2) % 25.0);
      this.bridgeCars[1].position.x = 53.0 - ((elapsed * 3.6 + 9.0) % 25.0);
    }
    if (this.kefGroup.visible && this.lagoonSteamSprites.length > 0) {
      for (let i = 0; i < this.lagoonSteamSprites.length; i++) {
        const s = this.lagoonSteamSprites[i];
        const t = (elapsed * 0.22 + s.phase) % 1.0;
        s.sprite.position.set(s.baseX + Math.sin(elapsed * 0.7 + i) * 1.1, 0.6 + t * 5.8, s.baseZ);
        const sc = 4.2 + t * 5.5;
        s.sprite.scale.set(sc, sc, 1);
        (s.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.42;
      }
    }

    // Rabbit strobes chase INTO runway threshold (-Z)
    const rabbitPhase = (elapsed * 4.5) % this.rabbitSprites.length;
    for (let i = 0; i < this.rabbitSprites.length; i++) {
      const dist = Math.abs(i - rabbitPhase);
      const pulse = Math.max(0.28, 1.0 - dist * 0.65);
      const sp = this.rabbitSprites[i];
      (sp.material as THREE.SpriteMaterial).opacity = pulse;
      const sc = 0.95 + pulse * 0.75;
      sp.scale.set(sc, sc, 1);
    }

    // Animated wet tarmac puddle raindrop ripples (active strictly in 'rain' & 'storm' weather!)
    if (this.rippleInst) {
      const showRipples = this.currentWeather === 'rain' || this.currentWeather === 'storm';
      this.rippleInst.visible = showRipples;
      if (showRipples) {
        const speedMul = this.currentWeather === 'storm' ? 1.45 : 1.0;
        for (let i = 0; i < this.ripples.length; i++) {
          const rp = this.ripples[i];
          const t = (elapsed * rp.speed * speedMul + rp.phase) % 1.0;
          const sc = 0.2 + t * rp.maxScale;
          const fade = Math.sin(t * Math.PI) * (1.0 - t) * 0.65;
          this.scratchDummy.position.set(rp.x, 0.042, rp.z);
          this.scratchDummy.rotation.set(0, 0, 0);
          this.scratchDummy.scale.set(sc, 1, sc);
          this.scratchDummy.updateMatrix();
          this.rippleInst.setMatrixAt(i, this.scratchDummy.matrix);
          this.scratchColor.setRGB(0.84 * fade, 0.92 * fade, 1.0 * fade);
          this.rippleInst.setColorAt(i, this.scratchColor);
        }
        this.rippleInst.instanceMatrix.needsUpdate = true;
        if (this.rippleInst.instanceColor) this.rippleInst.instanceColor.needsUpdate = true;
      }
    }

    // 5. Aurora curtains (KEF)
    if (this.auroraGroup.visible) {
      for (const mat of this.auroraMaterials) {
        mat.uniforms.uTime.value = elapsed;
      }
    }

    // 6. Subtle Nocturnal Cloud Wisps moving strictly +Z (forward flight!)
    const cloudSpeed = 5.4 * this.flightSpeed;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      if (!c.sprite.visible) continue;
      c.z += cloudSpeed * c.speedMul * safeDt;
      if (c.z > 20) c.z = -140;
      c.sprite.position.set(c.baseX + this.currentWind * 0.4, c.baseY, c.z);
      this.cloudMaterials[i].color.lerp(this.targetAtmosphere.cloudTint, colorLerp);
    }

    // 7. Traffic Aircraft
    for (const plane of this.trafficPool) {
      if (plane.active) {
        const bobY = Math.sin(elapsed * 2.1 + plane.basePhase) * 0.14;
        const bobX = Math.cos(elapsed * 1.4 + plane.basePhase) * 0.18;
        plane.group.position.x = THREE.MathUtils.lerp(plane.group.position.x, plane.targetPos.x + bobX, Math.min(1, safeDt * 3.5));
        plane.group.position.y = THREE.MathUtils.lerp(plane.group.position.y, plane.targetPos.y + bobY, Math.min(1, safeDt * 3.5));
        plane.group.position.z = THREE.MathUtils.lerp(plane.group.position.z, plane.targetPos.z, Math.min(1, safeDt * 3.5));
        plane.group.rotation.z = THREE.MathUtils.lerp(plane.group.rotation.z, Math.sin(elapsed * 1.4 + plane.basePhase) * 0.08, safeDt * 4);
        plane.group.rotation.y = THREE.MathUtils.lerp(plane.group.rotation.y, 0, safeDt * 4);
        plane.group.rotation.x = THREE.MathUtils.lerp(plane.group.rotation.x, 0, safeDt * 4);

        const flash = Math.sin(elapsed * 8.5 + plane.basePhase) > 0.72 ? 1.0 : 0.25;
        (plane.strobeSprite.material as THREE.SpriteMaterial).opacity = flash;
        const s = 0.85 + flash * 0.85;
        plane.strobeSprite.scale.set(s, s, 1);
      } else if (plane.clearing) {
        plane.clearElapsed += safeDt;
        plane.group.position.x += plane.clearDir * 14.5 * safeDt;
        plane.group.position.y += 5.2 * safeDt;
        plane.group.position.z -= 6.0 * safeDt;
        plane.group.rotation.z = THREE.MathUtils.lerp(plane.group.rotation.z, -plane.clearDir * 0.65, Math.min(1, safeDt * 6));
        plane.group.rotation.y = THREE.MathUtils.lerp(plane.group.rotation.y, -plane.clearDir * 0.55, Math.min(1, safeDt * 5));
        plane.group.rotation.x = THREE.MathUtils.lerp(plane.group.rotation.x, 0.25, Math.min(1, safeDt * 5));
        if (plane.clearElapsed > 1.7) {
          plane.clearing = false;
          plane.group.visible = false;
        }
      }
    }

    // 8. Dynamic Weather Precipitation: Rain & Storm Downpour vs Clear / Snow / Fog!
    const targetRainOpacity =
      this.currentWeather === 'storm' ? 0.88 : this.currentWeather === 'rain' ? 0.6 : 0.0;
    this.rainMat.opacity = THREE.MathUtils.lerp(this.rainMat.opacity, targetRainOpacity, safeDt * 4.5);
    this.rainLines.visible = this.rainMat.opacity > 0.025;

    const isStorm = this.currentWeather === 'storm';
    const windTiltX = isStorm
      ? (this.currentWind !== 0 ? this.currentWind * 4.6 : -6.2)
      : (this.currentWind !== 0 ? this.currentWind * 2.8 : -1.1);
    const rainSpdMul = isStorm ? 1.52 : 1.0;
    const rainDriftZ = this.externalView ? (this.isLobby ? 2.0 : 6.2 * this.flightSpeed) : 24.0 * this.flightSpeed;
    // Span BOTH the high approaching airliner (y=0, z=0) AND the entire museum diorama below (runwayY, runwayZ)!
    const minY = this.externalView ? this.currentRunwayY - 0.5 : -4.0;
    const maxY = this.externalView ? Math.max(12.0, this.currentRunwayY + 26.0) : 14.0;
    const minZ = this.externalView ? this.currentRunwayZ - 48.0 : -44.0;
    const maxZ = this.externalView ? 14.0 : -2.2;
    const minX = this.externalView ? -32.0 : -18.0;
    const maxX = this.externalView ? 36.0 : 18.0;

    if (this.rainLines.visible) {
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        const spd = this.rainVelocities[i] * rainSpdMul;
        let hx = this.rainPositions[idx] + windTiltX * safeDt;
        let hy = this.rainPositions[idx + 1] - spd * safeDt;
        let hz = this.rainPositions[idx + 2] + rainDriftZ * safeDt;

        if (hy < minY || hz > maxZ || hz < minZ - 4 || hx < minX - 4 || hx > maxX + 4) {
          hx = minX + Math.random() * (maxX - minX);
          hy = maxY - Math.random() * 5.0;
          hz = minZ + Math.random() * (maxZ - minZ);
        }

        const lenScale = this.externalView ? (isStorm ? 0.08 : 0.068) : 0.054;
        this.rainPositions[idx] = hx;
        this.rainPositions[idx + 1] = hy;
        this.rainPositions[idx + 2] = hz;
        this.rainPositions[idx + 3] = hx - windTiltX * lenScale;
        this.rainPositions[idx + 4] = hy + spd * lenScale;
        this.rainPositions[idx + 5] = hz - rainDriftZ * lenScale;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    // 9. Backlit Swirling Snowflakes (lush snowfall in 'snow' weather; zero snow in 'clear'/'rain'/'storm'/'fog'!)
    const targetSnowOpacity = this.currentWeather === 'snow' ? 0.92 : 0.0;
    this.snowMat.opacity = THREE.MathUtils.lerp(this.snowMat.opacity, targetSnowOpacity, safeDt * 3.8);
    this.snowPoints.visible = this.snowMat.opacity > 0.025;

    if (this.snowPoints.visible) {
      const svxBase = this.currentWind * 4.2 - 0.9;
      const svy = -3.4;
      const svz = this.externalView ? 2.6 * this.flightSpeed : 12.5 * this.flightSpeed;
      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        const swirl = Math.sin(elapsed * 1.8 + i * 0.73) * 1.45;
        this.snowPositions[idx] += (svxBase + swirl) * safeDt;
        this.snowPositions[idx + 1] += svy * safeDt;
        this.snowPositions[idx + 2] += svz * safeDt;
        if (this.snowPositions[idx + 1] < minY || this.snowPositions[idx + 2] > maxZ || this.snowPositions[idx + 2] < minZ - 4) {
          this.snowPositions[idx] = minX + Math.random() * (maxX - minX);
          this.snowPositions[idx + 1] = maxY - Math.random() * 4.0;
          this.snowPositions[idx + 2] = minZ + Math.random() * (maxZ - minZ);
        }
      }
      this.snowGeo.attributes.position.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
