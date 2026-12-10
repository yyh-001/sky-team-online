import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AirportScenario, ClientGameState, WeatherType } from '../../../shared/types';
import { createAirportTraffic, type AirportTrafficController } from './airportTraffic';
import { createRegionalWorlds, type RegionalWorldController } from './regionalWorlds';
import type { CockpitTextureBank } from './textures';

interface AirportAtmosphere {
  rwyNum: string;
  topColor: THREE.Color;
  midColor: THREE.Color;
  horizonColor: THREE.Color;
  groundColor: THREE.Color;
  sunColor: THREE.Color;
  sunDirection: THREE.Vector3;
  skyTint: THREE.Color;
  useAurora: boolean;
  cloudTint: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  tarmacColor: THREE.Color;
  tarmacEmissive: THREE.Color;
  runwayEmissive: THREE.Color;
  shoulderColor: THREE.Color;
  floodlightColor: THREE.Color;
  floodConeOpacity: number;
  terminalRoofColor: THREE.Color;
  terminalRoofEmissive: THREE.Color;
  snowColor: THREE.Color;
}

const ATMOSPHERES: Record<string, AirportAtmosphere> = {
  hnd: {
    // 东京羽田 · Flagship Twilight Sakura Bay (deep indigo twilight + luminous violet-rose backlit cloud horizon + crisp cyan-amber harbor lights)
    rwyNum: '34R',
    topColor: new THREE.Color('#0c0a24'),
    midColor: new THREE.Color('#23184a'),
    horizonColor: new THREE.Color('#5a2d62'),
    groundColor: new THREE.Color('#090d1f'),
    sunColor: new THREE.Color('#ffbac8'),
    sunDirection: new THREE.Vector3(-0.26, 0.24, -0.93).normalize(),
    skyTint: new THREE.Color('#b88ec6'),
    useAurora: false,
    cloudTint: new THREE.Color('#6a457c'),
    fogColor: new THREE.Color('#191736'),
    fogDensity: 0.0021,
    tarmacColor: new THREE.Color('#1c2238'),
    tarmacEmissive: new THREE.Color('#0a0c20'),
    runwayEmissive: new THREE.Color('#08091a'),
    shoulderColor: new THREE.Color('#1a332d'),
    floodlightColor: new THREE.Color('#ffbd78'),
    floodConeOpacity: 0.4,
    terminalRoofColor: new THREE.Color('#38485e'),
    terminalRoofEmissive: new THREE.Color('#0c1e34'),
    snowColor: new THREE.Color('#fbcfe8'),
  },
  yul: {
    // 蒙特利尔 · 雪夜运河
    rwyNum: '24L',
    topColor: new THREE.Color('#071426'),
    midColor: new THREE.Color('#132c4c'),
    horizonColor: new THREE.Color('#2a5586'),
    groundColor: new THREE.Color('#091628'),
    sunColor: new THREE.Color('#ffd396'),
    sunDirection: new THREE.Vector3(-0.32, 0.3, -0.9).normalize(),
    skyTint: new THREE.Color('#80aad8'),
    useAurora: false,
    cloudTint: new THREE.Color('#50749c'),
    fogColor: new THREE.Color('#122640'),
    fogDensity: 0.0026,
    tarmacColor: new THREE.Color('#223248'),
    tarmacEmissive: new THREE.Color('#081322'),
    runwayEmissive: new THREE.Color('#07111e'),
    shoulderColor: new THREE.Color('#cadcf0'),
    floodlightColor: new THREE.Color('#ffc470'),
    floodConeOpacity: 0.38,
    terminalRoofColor: new THREE.Color('#475569'),
    terminalRoofEmissive: new THREE.Color('#122236'),
    snowColor: new THREE.Color('#e2f2ff'),
  },
  lhr: {
    // 伦敦希思罗 · 泰晤士雾雨夜
    rwyNum: '27R',
    topColor: new THREE.Color('#050c12'),
    midColor: new THREE.Color('#0f2028'),
    horizonColor: new THREE.Color('#23424a'),
    groundColor: new THREE.Color('#060d12'),
    sunColor: new THREE.Color('#ffaa50'),
    sunDirection: new THREE.Vector3(0.28, 0.24, -0.92).normalize(),
    skyTint: new THREE.Color('#6f949e'),
    useAurora: false,
    cloudTint: new THREE.Color('#2d4d54'),
    fogColor: new THREE.Color('#142830'),
    fogDensity: 0.0034,
    tarmacColor: new THREE.Color('#141d28'),
    tarmacEmissive: new THREE.Color('#050910'),
    runwayEmissive: new THREE.Color('#05080e'),
    shoulderColor: new THREE.Color('#1b3e29'),
    floodlightColor: new THREE.Color('#ff9d42'),
    floodConeOpacity: 0.46,
    terminalRoofColor: new THREE.Color('#334155'),
    terminalRoofEmissive: new THREE.Color('#0c1722'),
    snowColor: new THREE.Color('#cbd5e1'),
  },
  osl: {
    // 奥斯陆 · 北欧雪松暖木
    rwyNum: '19R',
    topColor: new THREE.Color('#030d20'),
    midColor: new THREE.Color('#0e294e'),
    horizonColor: new THREE.Color('#225888'),
    groundColor: new THREE.Color('#061226'),
    sunColor: new THREE.Color('#ffd996'),
    sunDirection: new THREE.Vector3(0.36, 0.28, -0.88).normalize(),
    skyTint: new THREE.Color('#84bce0'),
    useAurora: true,
    cloudTint: new THREE.Color('#34638f'),
    fogColor: new THREE.Color('#0f2644'),
    fogDensity: 0.0025,
    tarmacColor: new THREE.Color('#243852'),
    tarmacEmissive: new THREE.Color('#0a1a2e'),
    runwayEmissive: new THREE.Color('#0a1829'),
    shoulderColor: new THREE.Color('#dceafa'),
    floodlightColor: new THREE.Color('#ffd37a'),
    floodConeOpacity: 0.4,
    terminalRoofColor: new THREE.Color('#c97c3b'),
    terminalRoofEmissive: new THREE.Color('#5c2e0c'),
    snowColor: new THREE.Color('#f0f9ff'),
  },
  kef: {
    // 雷克雅未克 · 极地极光冰原
    rwyNum: '01',
    topColor: new THREE.Color('#010c14'),
    midColor: new THREE.Color('#062c34'),
    horizonColor: new THREE.Color('#106864'),
    groundColor: new THREE.Color('#03131c'),
    sunColor: new THREE.Color('#67e8f9'),
    sunDirection: new THREE.Vector3(-0.15, 0.3, -0.94).normalize(),
    skyTint: new THREE.Color('#92f2e4'),
    useAurora: true,
    cloudTint: new THREE.Color('#1c6468'),
    fogColor: new THREE.Color('#092c34'),
    fogDensity: 0.0022,
    tarmacColor: new THREE.Color('#2a546a'),
    tarmacEmissive: new THREE.Color('#10364a'),
    runwayEmissive: new THREE.Color('#124458'),
    shoulderColor: new THREE.Color('#283c4c'),
    floodlightColor: new THREE.Color('#7dd3fc'),
    floodConeOpacity: 0.42,
    terminalRoofColor: new THREE.Color('#3b566e'),
    terminalRoofEmissive: new THREE.Color('#0e2f42'),
    snowColor: new THREE.Color('#cffafe'),
  },
  pbh: {
    // 不丹帕罗 · 喜马拉雅金红暮谷
    rwyNum: '15',
    topColor: new THREE.Color('#1c0c1c'),
    midColor: new THREE.Color('#54222c'),
    horizonColor: new THREE.Color('#c25d3b'),
    groundColor: new THREE.Color('#1d1016'),
    sunColor: new THREE.Color('#ffbd6b'),
    sunDirection: new THREE.Vector3(0.22, 0.22, -0.94).normalize(),
    skyTint: new THREE.Color('#e89874'),
    useAurora: false,
    cloudTint: new THREE.Color('#964b3e'),
    fogColor: new THREE.Color('#3f1f24'),
    fogDensity: 0.0022,
    tarmacColor: new THREE.Color('#36282e'),
    tarmacEmissive: new THREE.Color('#1a0e10'),
    runwayEmissive: new THREE.Color('#140b0e'),
    shoulderColor: new THREE.Color('#2b472b'),
    floodlightColor: new THREE.Color('#ffaa3b'),
    floodConeOpacity: 0.42,
    terminalRoofColor: new THREE.Color('#b45309'),
    terminalRoofEmissive: new THREE.Color('#662808'),
    snowColor: new THREE.Color('#fde68a'),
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

export class WorldEnvironment {
  public readonly root = new THREE.Group();
  private readonly bankGroup = new THREE.Group();

  // 1. Photographic 2048x1024 Backlit Cloud & Aurora Sky Dome (`r = 680` unconfined horizon!)
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly skyUniforms: {
    uSkyMap: { value: THREE.Texture };
    uSkyPhotoMix: { value: number };
    uSkyTint: { value: THREE.Color };
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uEmergencyTint: { value: number };
    uLightningFlash: { value: number };
    uWeatherDarken: { value: number };
    uMoonAmount: { value: number };
    uTime: { value: number };
  };
  private useAuroraSky = false;
  private readonly targetSkyTint = new THREE.Color('#b88ec6');
  private readonly skyCaptureScene: THREE.Scene;
  private readonly skyCaptureMesh: THREE.Mesh;
  private readonly starPoints: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly glideslopeInst: THREE.InstancedMesh;
  private readonly glideslopeCount = 16;

  // 2. Real-World Unconfined ICAO Multi-Runway Airfield Core + Delegated Regional World & Living Traffic
  private readonly runwayGroup = new THREE.Group();
  private readonly regionalWorlds: RegionalWorldController;
  private readonly airportTraffic: AirportTrafficController;

  // Dynamic airport materials & swappable layout groups
  private readonly welcomePlaqueMat: THREE.MeshStandardMaterial;
  private readonly terminalSignMat: THREE.MeshStandardMaterial;
  private readonly holdSignMats: Array<{ code: string; mat: THREE.MeshStandardMaterial }> = [];
  private wetTarmacMat: THREE.MeshStandardMaterial | null = null;
  private rwyMat: THREE.MeshStandardMaterial | null = null;
  private shoulderMat: THREE.MeshStandardMaterial | null = null;
  private terminalRoofMat: THREE.MeshStandardMaterial | null = null;
  private highConeMat: THREE.ShaderMaterial | null = null;
  private streetConeMat: THREE.ShaderMaterial | null = null;
  private floodPoolMat: THREE.MeshBasicMaterial | null = null;

  // Per-airport structural toggles (HND over-water pier + D-runway, LHR/OSL parallel, YUL/KEF crosswind, PBH Dzong layout!)
  private readonly modernTerminalGroup = new THREE.Group();
  private readonly pbhTerminalGroup = new THREE.Group();
  private readonly modernLeftIndustrialGroup = new THREE.Group();
  private readonly hndMarinePierGroup = new THREE.Group();
  private readonly hndDRunwayGroup = new THREE.Group();
  private readonly lhrParallelGroup = new THREE.Group();
  private readonly oslParallelGroup = new THREE.Group();
  private readonly crosswindRunwayGroup = new THREE.Group();

  // Animated airfield elements
  private readonly rabbitSprites: THREE.Sprite[] = [];
  private readonly papiSprites: THREE.Sprite[] = [];
  private atcBeaconSprite: THREE.Sprite | null = null;
  private atcRadarPivot: THREE.Group | null = null;
  private readonly atcRedBeacons: THREE.Sprite[] = [];
  private windsockPivot: THREE.Group | null = null;
  private readonly ripples: RippleInstance[] = [];
  private rippleInst: THREE.InstancedMesh | null = null;
  private readonly scratchDummy = new THREE.Object3D();
  private readonly scratchColor = new THREE.Color();

  // Drifting 3D volumetric cloud puffs along approach & high sky
  private readonly clouds: CloudInstance[] = [];
  private readonly cloudMaterials: THREE.SpriteMaterial[] = [];

  // Pooled 3D Approach Glideslope Traffic Aircraft (cleared by Radio dice!)
  private readonly trafficPool: TrafficPlaneInstance[] = [];
  private lastTrafficKey = '';

  // Dense Crisp Slanting Falling Rain Streaks (1 LineSegments draw call!)
  private readonly rainLines: THREE.LineSegments;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainPositions: Float32Array;
  private readonly rainVelocities: Float32Array;
  private readonly rainCount = 720;

  // Backlit Swirling Snowflakes (active in 'snow' weather!)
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
  private targetAtmosphere: AirportAtmosphere = ATMOSPHERES.hnd;
  private targetAxis = 0;
  private currentBankRad = 0;
  private targetRunwayZ = -52.0;
  private targetRunwayY = -10.5;
  private currentRunwayZ = -52.0;
  private currentRunwayY = -10.5;
  private targetPitchRad = 0.015;
  private currentPitchRad = 0.015;
  private flightSpeed = 1.0;
  private currentWind = 0;
  private isCrashed = false;
  private isWon = false;
  private isLobby = true;
  private externalView = false;
  private emergencyTint = 0;

  // Storm double-flash lightning + delayed distant thunder trigger
  private lightningCooldown = 3.5;
  private lightningAge = -1;
  private thunderPendingDelay = -1;
  private lightningIntensity = 0;
  private onThunderCb?: () => void;

  constructor(private readonly textures: CockpitTextureBank, onThunder?: () => void) {
    this.onThunderCb = onThunder;
    this.root.add(this.bankGroup);

    const initialAtmo = ATMOSPHERES.hnd;

    // 1. Photographic 2048x1024 Backlit Cloud & Aurora Sky Dome (`r = 680`, seamless horizon fog blend!)
    this.skyUniforms = {
      uSkyMap: { value: this.textures.skyDuskPanoramaMap },
      uSkyPhotoMix: { value: this.textures.skyDuskLoaded ? 1.0 : 0.0 },
      uSkyTint: { value: initialAtmo.skyTint.clone() },
      uTopColor: { value: initialAtmo.topColor.clone() },
      uMidColor: { value: initialAtmo.midColor.clone() },
      uHorizonColor: { value: initialAtmo.horizonColor.clone() },
      uGroundColor: { value: initialAtmo.groundColor.clone() },
      uSunColor: { value: initialAtmo.sunColor.clone() },
      uSunDir: { value: initialAtmo.sunDirection.clone() },
      uEmergencyTint: { value: 0 },
      uLightningFlash: { value: 0 },
      uWeatherDarken: { value: 0 },
      uMoonAmount: { value: 0.28 },
      uTime: { value: 0 },
    };

    this.skyMaterial = this.trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        fog: false,
        uniforms: this.skyUniforms,
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D uSkyMap;
          uniform float uSkyPhotoMix;
          uniform vec3 uSkyTint;
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uGroundColor;
          uniform vec3 uSunColor;
          uniform vec3 uSunDir;
          uniform float uEmergencyTint;
          uniform float uLightningFlash;
          uniform float uWeatherDarken;
          uniform float uMoonAmount;
          uniform float uTime;
          varying vec3 vWorldDir;

          void main() {
            vec3 dir = normalize(vWorldDir);
            vec3 sunDir = normalize(uSunDir);
            float h = dir.y;

            // Smooth procedural twilight gradient fallback (visible only ~100ms before 2048x1024 JPEG decodes)
            vec3 procCol;
            if (h >= -0.06) {
              float hu = clamp((h + 0.06) / 0.88, 0.0, 1.0);
              procCol = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.36, hu));
              procCol = mix(procCol, uTopColor, smoothstep(0.30, 0.86, hu));
            } else {
              procCol = mix(uHorizonColor, uGroundColor, smoothstep(-0.06, -0.35, h));
            }

            // Sample real 2048x1024 photographic backlit cloud / aurora sky panorama cleanly down to the natural horizon!
            float az = atan(dir.x, -dir.z) / 6.28318530718 + 0.42;
            float panoU = fract(az + uTime * 0.00042);
            float hCloud = clamp((h + 0.08) / 0.86, 0.0, 1.0);
            float panoV = clamp(pow(hCloud, 0.78) * 0.94 + 0.03, 0.02, 0.98);
            vec3 photoRaw = texture2D(uSkyMap, vec2(panoU, panoV)).rgb;

            float cloudLum = dot(photoRaw, vec3(0.299, 0.587, 0.114));
            vec3 photoGraded = photoRaw * uSkyTint * 0.92 + mix(uMidColor, uHorizonColor, smoothstep(0.62, 0.04, hCloud)) * 0.22;
            // Atmospheric horizon mist band seamlessly marrying the r=450 regional ocean/terrain to the cloud sky!
            float horizonBand = 1.0 - smoothstep(-0.02, 0.11, abs(h - 0.01));
            photoGraded = mix(photoGraded, uHorizonColor * 0.82, horizonBand * 0.36);
            vec3 photoCol = mix(photoGraded, uGroundColor, smoothstep(-0.04, -0.26, h));

            vec3 col = mix(procCol, photoCol, clamp(uSkyPhotoMix, 0.0, 1.0));

            // Brooding storm cloud darkening in 'storm' weather (preserving dramatic backlit cloud contrast!)
            col *= (1.0 - clamp(uWeatherDarken, 0.0, 0.56));

            // Crisp luminous Moon disc + atmospheric halo on clear / light-cloud skies
            float moonDot = max(dot(dir, sunDir), 0.0);
            float moonHalo = pow(moonDot, 10.0) * 0.08 + pow(moonDot, 64.0) * 0.24;
            float moonDisc = smoothstep(0.9986, 0.9994, moonDot) * 1.5;
            col += uSunColor * (moonHalo * (0.52 + uMoonAmount * 0.65) + moonDisc * uMoonAmount) * smoothstep(-0.05, 0.08, h);

            // Electric distant sheet-lightning illuminating real photographic storm clouds from behind!
            if (uLightningFlash > 0.005) {
              float fwdGlow = pow(max(dot(dir, normalize(vec3(0.0, 0.06, -1.0))), 0.0), 1.8);
              float cloudBoost = 0.48 + cloudLum * 1.45;
              col += vec3(0.76, 0.90, 1.0) * uLightningFlash * cloudBoost * (0.45 + 0.55 * fwdGlow) * smoothstep(-0.12, 0.15, h);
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

    const skyGeo = this.trackGeo(new THREE.SphereGeometry(680, 36, 24));
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    skyMesh.renderOrder = 2;
    this.bankGroup.add(skyMesh);

    this.skyCaptureScene = new THREE.Scene();
    this.skyCaptureMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyCaptureScene.add(this.skyCaptureMesh);

    // 1b. Crisp Starry Sky Field (340 stars in upper hemisphere, visible during 'clear' weather!)
    const starCount = 340;
    const starPos = new Float32Array(starCount * 3);
    const starCols = new Float32Array(starCount * 3);
    let sSeed = 7109;
    const sRand = () => {
      sSeed = (sSeed * 16807) % 2147483647;
      return (sSeed - 1) / 2147483646;
    };
    for (let i = 0; i < starCount; i++) {
      const theta = sRand() * Math.PI * 2;
      const phi = 0.07 + Math.pow(sRand(), 0.72) * (Math.PI * 0.44);
      const r = 460;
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
        size: 3.1,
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

    // 1c. Subtle Dotted Cyan-Emerald ILS Glideslope Approach Path (visible in External view!)
    const glideGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 0.06, 1.35));
    const glideMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.64,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this.glideslopeInst = new THREE.InstancedMesh(glideGeo, glideMat, this.glideslopeCount);
    this.glideslopeInst.frustumCulled = false;
    this.glideslopeInst.visible = false;
    this.bankGroup.add(this.glideslopeInst);

    // Dynamic airport signboard & welcome monument materials
    this.welcomePlaqueMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.getBrassPlaqueTexture('hnd'),
        emissiveMap: this.textures.getBrassPlaqueTexture('hnd'),
        emissive: '#e8bf64',
        emissiveIntensity: 0.72,
        roughness: 0.3,
        metalness: 0.66,
      })
    );
    this.terminalSignMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.getTerminalSignTexture('hnd'),
        emissiveMap: this.textures.getTerminalSignTexture('hnd'),
        emissive: '#ffffff',
        emissiveIntensity: 1.42,
        roughness: 0.18,
        metalness: 0.06,
      })
    );

    // 2. Build Real-World ICAO Multi-Runway Airfield Core + Mount Regional Worlds (#177) & Airport Traffic (#178)!
    this.buildAirfieldCore();

    const baseUrl = import.meta.env.BASE_URL || '/';
    this.regionalWorlds = createRegionalWorlds({
      baseUrl,
      cityFacadeTex: this.textures.skylineFacadeMap,
      aerialCityTex: this.textures.aerialCityDuskMap,
      aerialAlpineTex: this.textures.aerialAlpineDuskMap,
      concreteTex: this.textures.airportConcreteMap,
      maxAnisotropy: Math.max(4, this.textures.runwayMap.anisotropy),
    });
    this.runwayGroup.add(this.regionalWorlds.group);

    this.airportTraffic = createAirportTraffic({
      baseUrl,
      aircraftSkinTex: this.textures.aircraftSkinMap,
    });
    this.runwayGroup.add(this.airportTraffic.group);

    this.bankGroup.add(this.runwayGroup);

    // 3. Drifting 3D Volumetric Cloud Puffs along glideslope & high sky
    this.buildClouds();

    // 4. Pooled 3D Approach Corridor Traffic Aircraft (cleared by Radio!)
    this.buildTrafficPool();

    // 5. Dense Crisp Slanting Falling Rain Streaks (1 ultra-fast LineSegments draw call!)
    this.rainPositions = new Float32Array(this.rainCount * 2 * 3);
    this.rainVelocities = new Float32Array(this.rainCount);
    const rainColors = new Float32Array(this.rainCount * 2 * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 84;
      const ry = -6 + Math.random() * 32;
      const rz = -74 + Math.random() * 96;
      const len = 1.05 + Math.random() * 0.95;
      this.rainVelocities[i] = 20 + Math.random() * 12;

      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx;
      this.rainPositions[idx + 4] = ry + len;
      this.rainPositions[idx + 5] = rz;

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

    // 6. Backlit Swirling Snowflakes (active in 'snow' weather!)
    this.snowPositions = new Float32Array(this.snowCount * 3);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 76;
      this.snowPositions[i * 3 + 1] = -4 + Math.random() * 28;
      this.snowPositions[i * 3 + 2] = -70 + Math.random() * 90;
    }
    this.snowGeo = this.trackGeo(new THREE.BufferGeometry());
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = this.trackMat(
      new THREE.PointsMaterial({
        color: '#e0f2fe',
        size: 0.2,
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

  private disposeSceneObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });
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
            vec3 viewDir = normalize(vViewPos);
            float ndotv = abs(dot(normalize(vNormalView), viewDir));
            float edgeSoft = pow(ndotv, 1.55);
            float vertFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
            float alpha = edgeSoft * vertFade * uOpacity;
            gl_FragColor = vec4(uColor, alpha);
          }
        `,
      })
    );
  }

  /**
   * Builds the authentic ICAO Annex 14 Multi-Runway Airfield Core matching the exact `#177`/`#178` coordinate frame:
   * - Reclaimed concrete-seawall airport island: `x ∈ [-32, +34]`, `z ∈ [-42, +34]`
   * - Primary Arrival Runway: `x = 0`, `z ∈ [-34, +26]` (`6.8 × 60.0`) with dynamic real ICAO markings (`34R/24L/27R/19R/01/15`)
   * - Parallel Taxiway `TWY A`: `x = +9.2`, `z ∈ [-32, +24]` + 30° high-speed exits + embedded green centerline LEDs + red holding signs
   * - Terminal Gate Apron (`G1–G4`): `x ≈ +14..+21`, `z ∈ [-20, +6]` + Sculta `terminal-modern.glb` at `x = +23.2, z = -7.0`
   * - Secondary Multi-Runways: HND pile-supported Bay D-Runway `05` (`(-26,-44)→(+24,-56)`) + Over-Water ALSF-2 Pier,
   *   LHR/OSL Parallel `27L`/`19L` (`x = +46`), YUL/KEF Crosswind `10` (`(-32,-28)→(+26,-40)`), PBH single strip!
   */
  private buildAirfieldCore(): void {
    const cx = 1.0;
    const cz = -4.0;
    const islandW = 66.0;
    const islandL = 76.0;

    // -------------------------------------------------------------------------
    // A. RECLAIMED CONCRETE-SEAWALL AIRFIELD PLATFORM & SLEEK WET MIDNIGHT TARMAC
    // -------------------------------------------------------------------------
    const seawallMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3f4b5c',
        map: this.textures.airportConcreteMap,
        roughness: 0.66,
        metalness: 0.18,
      })
    );
    // Concrete seawall retaining rim lifting the reclaimed airport island cleanly above Tokyo Bay / regional terrain!
    const seawallSlab = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(islandW + 0.9, 0.52, islandL + 0.9)),
      seawallMat
    );
    seawallSlab.position.set(cx, -0.29, cz);
    this.runwayGroup.add(seawallSlab);

    const wetTarmacMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1c2238',
        emissive: '#0a0c20',
        emissiveIntensity: 0.72,
        map: this.textures.wetAsphaltMap,
        roughnessMap: this.textures.wetAsphaltRoughness,
        roughness: 1.0,
        metalness: 0.34,
        envMapIntensity: 1.5,
      })
    );
    this.wetTarmacMat = wetTarmacMat;
    const tarmacDeck = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(islandW, islandL)), wetTarmacMat);
    tarmacDeck.rotation.x = -Math.PI / 2;
    tarmacDeck.position.set(cx, -0.02, cz);
    this.runwayGroup.add(tarmacDeck);

    // Raised wet concrete terminal plaza sidewalk (x = 23.6, width = 9.4 -> curb at +28.3 clears bus at +29.0 & supports walkers at +27.9, y=0.12!)
    const curbMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3a4658',
        map: this.textures.airportConcreteMap,
        roughness: 0.42,
        metalness: 0.14,
      })
    );
    const termSidewalk = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.4, 0.16, 36.5)), curbMat);
    termSidewalk.position.set(23.6, 0.04, -6.8);
    this.runwayGroup.add(termSidewalk);

    // Sleek Illuminated International Airport Welcome Monument Sign at Terminal Arrival Plaza!
    const pylonMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.36, metalness: 0.72 }));
    const welcomeSign = new THREE.Group();
    welcomeSign.position.set(25.0, 0, 15.8);
    welcomeSign.rotation.y = -0.32;
    const wPostL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 2.2, 0.24)), pylonMat);
    wPostL.position.set(-4.3, 1.1, 0);
    const wPostR = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 2.2, 0.24)), pylonMat);
    wPostR.position.set(4.3, 1.1, 0);
    const wBack = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.9, 1.24, 0.2)), pylonMat);
    wBack.position.set(0, 1.55, 0);
    const wFace = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(8.6, 1.08)), this.welcomePlaqueMat);
    wFace.position.set(0, 1.55, 0.12);
    welcomeSign.add(wPostL, wPostR, wBack, wFace);
    this.runwayGroup.add(welcomeSign);

    // -------------------------------------------------------------------------
    // B. PRIMARY ICAO RUNWAY (`x = 0, z ∈ [-34, +26]`, `6.8 × 60.0`) + GRADED SAFETY STRIPS
    // -------------------------------------------------------------------------
    const shoulderMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1a332d',
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    this.shoulderMat = shoulderMat;
    for (const sx of [-5.1, 5.1]) {
      const strip = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(3.2, 62.0)), shoulderMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(sx, -0.005, -4.0);
      this.runwayGroup.add(strip);
    }

    const rwyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.getRunwayTexture('34R'),
        bumpMap: this.textures.runwayBump,
        bumpScale: 0.035,
        roughnessMap: this.textures.wetAsphaltRoughness,
        emissive: '#08091a',
        emissiveIntensity: 0.72,
        roughness: 0.76,
        metalness: 0.24,
        envMapIntensity: 1.48,
      })
    );
    this.rwyMat = rwyMat;
    const rwy = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(6.8, 60.0)), rwyMat);
    rwy.rotation.x = -Math.PI / 2;
    rwy.position.set(0, 0.015, -4.0);
    this.runwayGroup.add(rwy);

    // -------------------------------------------------------------------------
    // C. PARALLEL TAXIWAY `TWY A` (`x = +9.2`), 30° HIGH-SPEED EXITS, GREEN CENTERLINE LEDs, HOLD SIGNS & GATE STANDS `G1–G4`
    // -------------------------------------------------------------------------
    const taxiMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#151e2d',
        roughnessMap: this.textures.wetAsphaltRoughness,
        roughness: 0.74,
        metalness: 0.28,
      })
    );
    const taxiStrip = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(3.2, 58.0)), taxiMat);
    taxiStrip.rotation.x = -Math.PI / 2;
    taxiStrip.position.set(9.2, 0.008, -4.0);
    this.runwayGroup.add(taxiStrip);

    // 3× 30° Angled High-Speed Exit Taxiways linking Primary Runway (`x=0`) to `TWY A` (`x=+9.2`)
    const exitZs = [20.0, -2.0, -24.0];
    const exitGeo = this.trackGeo(new THREE.PlaneGeometry(2.2, 8.2));
    for (const ez of exitZs) {
      const exitMesh = new THREE.Mesh(exitGeo, taxiMat);
      exitMesh.rotation.x = -Math.PI / 2;
      exitMesh.rotation.z = -0.62;
      exitMesh.position.set(4.8, 0.01, ez);
      this.runwayGroup.add(exitMesh);
    }

    // Batched Yellow ICAO Taxiway Centerlines, Holding-Position Double Bars, Gate Stand Lead-ins & Service Lanes!
    const unitPlaneGeo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    unitPlaneGeo.rotateX(-Math.PI / 2);
    const yellowLineMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.86 })
    );
    const yellowLines: Array<[number, number, number, number, number]> = [
      // TWY A continuous centerline
      [9.2, -4.0, 0.16, 56.0, 0],
      // Left cargo / hangar service lane (x = -11.5 matching @world-traffic!)
      [-10.2, -4.0, 0.14, 58.0, 0],
      [-13.0, -4.0, 0.14, 58.0, 0],
      // Curbside drop-off road lane divider (`x = +29.8` separating inner bus/taxi lane `29.0` & outer taxi lane `30.6`!)
      [29.8, -4.0, 0.14, 58.0, 0],
    ];
    // Angled exit yellow lines + ICAO double holding-position bars at each runway entry!
    for (const ez of exitZs) {
      yellowLines.push([4.8, ez, 0.15, 7.2, -0.62]);
      yellowLines.push([6.2, ez - 0.9, 0.14, 2.8, 0]);
      yellowLines.push([6.5, ez - 0.9, 0.14, 2.8, 0]);
    }
    // 4 Real Apron Gate Stands locked EXACTLY to Sculta Rotundas & airportTraffic parked jets (`x=15.0, nose=17.4, z=[-17.6,-10.4,-3.2,+4.0]`)!
    const gateZs = [4.0, -3.2, -10.4, -17.6];
    for (const gz of gateZs) {
      yellowLines.push([15.2, gz, 5.4, 0.15, 0], [17.4, gz, 0.15, 1.6, 0]);
    }

    const yellowInst = new THREE.InstancedMesh(unitPlaneGeo, yellowLineMat, yellowLines.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < yellowLines.length; i++) {
      const [lx, lz, lw, ll, ry] = yellowLines[i];
      dummy.position.set(lx, 0.024, lz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(lw, 1, ll);
      dummy.updateMatrix();
      yellowInst.setMatrixAt(i, dummy.matrix);
    }
    yellowInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(yellowInst);

    // Red ICAO Gate Safety Clearance Envelope Boxes around Gates G1–G4 + White Apron Perimeter Road & Zebra Crosswalks!
    const redBoxMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ef4444', transparent: true, opacity: 0.72 }));
    const redLines: Array<[number, number, number, number]> = [];
    for (const gz of gateZs) {
      redLines.push(
        [15.6, gz - 2.9, 5.6, 0.11],
        [15.6, gz + 2.9, 5.6, 0.11],
        [12.8, gz, 0.11, 5.8]
      );
    }
    const redBoxInst = new THREE.InstancedMesh(unitPlaneGeo, redBoxMat, redLines.length);
    for (let i = 0; i < redLines.length; i++) {
      const [rx, rz, rw, rl] = redLines[i];
      dummy.position.set(rx, 0.023, rz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(rw, 1, rl);
      dummy.updateMatrix();
      redBoxInst.setMatrixAt(i, dummy.matrix);
    }
    redBoxInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(redBoxInst);

    // Crisp White Zebra Crosswalks right at airportTraffic bus/taxi stops & crossing passengers (`z = +1.5` & `-16.0`) + White Apron Service Road (`x = 12.0`)!
    const whitePaintMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#dbeafe', transparent: true, opacity: 0.85 }));
    const whiteStripes: Array<[number, number, number, number]> = [
      [11.35, -6.8, 0.14, 36.0], // borders baggage tug lane dead-center at x = 12.0!
      [12.65, -6.8, 0.14, 36.0],
    ];
    for (const czCross of [1.5, -16.0]) {
      for (let s = 0; s < 5; s++) {
        whiteStripes.push([29.8, czCross + (s - 2) * 0.68, 3.2, 0.36]);
      }
    }
    const whiteInst = new THREE.InstancedMesh(unitPlaneGeo, whitePaintMat, whiteStripes.length);
    for (let i = 0; i < whiteStripes.length; i++) {
      const [wx, wz, ww, wl] = whiteStripes[i];
      dummy.position.set(wx, 0.025, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(ww, 1, wl);
      dummy.updateMatrix();
      whiteInst.setMatrixAt(i, dummy.matrix);
    }
    whiteInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(whiteInst);

    // 3 Tiny Glowing Backlit Red/Yellow ICAO Mandatory Runway Holding-Position Signs (`34R | A1`, `A2`, `A3`)!
    const signBoxMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.5 }));
    const signCodes = ['A1', 'A2', 'A3'];
    for (let i = 0; i < exitZs.length; i++) {
      const code = signCodes[i];
      const tex = this.textures.getHoldSignTexture('34R', code);
      const faceMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: '#ffffff',
          emissiveIntensity: 1.5,
          roughness: 0.22,
        })
      );
      this.holdSignMats.push({ code, mat: faceMat });
      const sg = new THREE.Group();
      sg.position.set(6.9, 0.34, exitZs[i] + 1.55);
      const box = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.18, 0.46, 0.22)), signBoxMat);
      const front = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.12, 0.42)), faceMat);
      front.position.z = 0.12;
      const back = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.12, 0.42)), faceMat);
      back.rotation.y = Math.PI;
      back.position.z = -0.12;
      sg.add(box, front, back);
      this.runwayGroup.add(sg);
    }

    // -------------------------------------------------------------------------
    // D. BATCHED RUNWAY, TAXIWAY GREEN CENTERLINE, BLUE EDGE, PAPI & OVER-WATER ALSF-2 PIER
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
    const edgePairs = 15;
    const edgeReflInst = new THREE.InstancedMesh(unitPlaneGeo, edgeReflWarmMat, edgePairs * 2);

    // Batch Runway Edge (30) + Green Threshold (7) + Centerline (13) + Red ALSF-2 Wing Bars (6) + Embedded Green TWY A Centerline (28) into 1 InstancedMesh!
    const staticLedGeo = this.trackGeo(new THREE.SphereGeometry(0.17, 7, 6));
    const staticLedMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    const staticLedInst = new THREE.InstancedMesh(staticLedGeo, staticLedMat, edgePairs * 2 + 7 + 13 + 6 + 28);

    const cWarm = new THREE.Color('#fff7ed').multiplyScalar(1.55);
    const cAmber = new THREE.Color('#fbbf24').multiplyScalar(1.65);
    const cGreen = new THREE.Color('#22c55e').multiplyScalar(1.85);
    const cCool = new THREE.Color('#e0f2fe').multiplyScalar(1.42);
    const cRed = new THREE.Color('#ef4444').multiplyScalar(1.78);

    let ledIdx = 0;
    for (let i = 0; i < edgePairs; i++) {
      const z = 24.5 - i * 4.05;
      const col = i >= 12 ? cAmber : cWarm;

      dummy.position.set(-3.55, 0.18, z);
      dummy.scale.setScalar(1.0);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, col);

      dummy.position.set(3.55, 0.18, z);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, col);

      dummy.position.set(-3.55, 0.032, z + 0.35);
      dummy.scale.set(1.08, 1, 2.65);
      dummy.updateMatrix();
      edgeReflInst.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(3.55, 0.032, z + 0.35);
      dummy.updateMatrix();
      edgeReflInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    edgeReflInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(edgeReflInst);

    // 7 Green Threshold LEDs (z = +26.0) + Emerald Wet-Puddle Wash!
    for (let i = -3; i <= 3; i++) {
      dummy.position.set(i * 0.96, 0.2, 26.0);
      dummy.scale.setScalar(1.22);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, cGreen);
    }
    const greenWash = this.makeWetReflectionQuad(7.4, 4.4, '#22c55e', 0.44);
    greenWash.position.set(0, 0.034, 26.5);
    this.runwayGroup.add(greenWash);

    // 13 Centerline Runway LEDs
    for (let i = 0; i < 13; i++) {
      dummy.position.set(0, 0.12, 22.5 - i * 4.5);
      dummy.scale.setScalar(0.75);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, cCool);
    }

    // 28 Embedded Emerald Green Taxiway Centerline LEDs along TWY A (`x = +9.2`) & 3 High-Speed Exits!
    for (let i = 0; i < 19; i++) {
      dummy.position.set(9.2, 0.11, 23.0 - i * 3.0);
      dummy.scale.setScalar(0.68);
      dummy.updateMatrix();
      staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
      staticLedInst.setColorAt(ledIdx++, cGreen);
    }
    for (const ez of exitZs) {
      for (let s = 0; s < 3; s++) {
        const t = (s + 0.5) / 3;
        dummy.position.set(THREE.MathUtils.lerp(2.2, 8.6, t), 0.11, ez + (0.5 - t) * 4.4);
        dummy.scale.setScalar(0.66);
        dummy.updateMatrix();
        staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
        staticLedInst.setColorAt(ledIdx++, cGreen);
      }
    }

    // ALSF-2 Approach Lead-in Rabbit Strobes (7 animated Sprites extending z = +43.5 -> +28.5!) + 6 Red Wing Bar LEDs!
    for (let i = 0; i < 7; i++) {
      const z = 43.5 - i * 2.5;
      const strobe = this.makeLightSprite('#ffffff', 1.15, 2.3);
      strobe.position.set(0, 0.28, z);
      this.rabbitSprites.push(strobe);
      this.runwayGroup.add(strobe);

      if (i >= 4) {
        dummy.position.set(-2.3, 0.2, z);
        dummy.scale.setScalar(1.15);
        dummy.updateMatrix();
        staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
        staticLedInst.setColorAt(ledIdx++, cRed);

        dummy.position.set(2.3, 0.2, z);
        dummy.updateMatrix();
        staticLedInst.setMatrixAt(ledIdx, dummy.matrix);
        staticLedInst.setColorAt(ledIdx++, cRed);
      }
    }
    staticLedInst.instanceMatrix.needsUpdate = true;
    if (staticLedInst.instanceColor) staticLedInst.instanceColor.needsUpdate = true;
    this.runwayGroup.add(staticLedInst);

    const redApproachWash = this.makeWetReflectionQuad(6.2, 4.4, '#ef4444', 0.34);
    redApproachWash.position.set(0, 0.033, 29.5);
    this.runwayGroup.add(redApproachWash);

    // Haneda's Real Signature Over-Water ALSF-2 Approach Light Pier on Concrete Marine Pilings (visible on HND!)
    const pierDeck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.1, 0.28, 17.5)), seawallMat);
    pierDeck.position.set(0, 0.06, 37.0);
    const pierCrossA = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.2, 0.24, 0.78)), seawallMat);
    pierCrossA.position.set(0, 0.06, 33.5);
    const pierCrossB = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.6, 0.24, 0.72)), seawallMat);
    pierCrossB.position.set(0, 0.06, 38.5);
    const pierPilingGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 1.85, 6));
    const pierPilings = new THREE.InstancedMesh(pierPilingGeo, seawallMat, 20);
    for (let i = 0; i < 20; i++) {
      const side = i % 2 === 0 ? -0.82 : 0.82;
      const pz = 29.0 + Math.floor(i / 2) * 1.78;
      dummy.position.set(side, -0.78, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      pierPilings.setMatrixAt(i, dummy.matrix);
    }
    pierPilings.instanceMatrix.needsUpdate = true;
    const bayPierGlow = this.makeWetReflectionQuad(9.2, 19.0, '#fef08a', 0.36);
    bayPierGlow.position.set(0, -0.32, 37.5);
    this.hndMarinePierGroup.add(pierDeck, pierCrossA, pierCrossB, pierPilings, bayPierGlow);
    this.runwayGroup.add(this.hndMarinePierGroup);

    // 4-Bulb PAPI Glide Slope Array + Wet Reflections (`z = +18.0`)
    for (let i = 0; i < 4; i++) {
      const papi = this.makeLightSprite(i < 2 ? '#ffffff' : '#ef4444', 1.0, 2.25);
      papi.position.set(-4.85 - i * 0.82, 0.36, 18.0);
      this.papiSprites.push(papi);
      this.runwayGroup.add(papi);
    }
    const papiWash = this.makeWetReflectionQuad(4.2, 2.6, '#f87171', 0.32);
    papiWash.position.set(-6.1, 0.032, 18.5);
    this.runwayGroup.add(papiWash);

    // Instanced Blue Taxiway Edge Lights + Cobalt Wet Reflections flanking `TWY A` (`x = 7.6 & 10.8`)
    const taxiLightGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 6, 6));
    const taxiLightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8', toneMapped: false }));
    const taxiLights = new THREE.InstancedMesh(taxiLightGeo, taxiLightMat, 26);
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
    const blueReflInst = new THREE.InstancedMesh(unitPlaneGeo, blueReflMat, 26);
    for (let i = 0; i < 13; i++) {
      const tz = 23.0 - i * 4.55;
      for (let s = 0; s < 2; s++) {
        const tx = s === 0 ? 7.6 : 10.8;
        dummy.position.set(tx, 0.14, tz);
        dummy.scale.setScalar(1);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        taxiLights.setMatrixAt(i * 2 + s, dummy.matrix);

        dummy.position.set(tx, 0.031, tz + 0.28);
        dummy.scale.set(0.7, 1, 2.0);
        dummy.updateMatrix();
        blueReflInst.setMatrixAt(i * 2 + s, dummy.matrix);
      }
    }
    taxiLights.instanceMatrix.needsUpdate = true;
    blueReflInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(taxiLights, blueReflInst);

    // -------------------------------------------------------------------------
    // E. SECONDARY MULTI-RUNWAYS PER HUB (EXACT MATCH TO `#177` & `#178`!)
    // -------------------------------------------------------------------------
    // 1. HND Pile-Supported Tokyo Bay D-Runway `05`: (-26, -44) -> (+24, -56), center (-1, -50), rotY = -1.335!
    this.buildSecondaryRunway(this.hndDRunwayGroup, {
      designator: '05',
      x: -1.0,
      y: 0.3,
      z: -50.0,
      width: 5.4,
      length: 62.0,
      rotY: -1.335,
      shoulderColor: '#364152',
      shoulderWidth: 8.8,
      marinePilings: true,
    });
    // Concrete Taxiway Viaduct bridging Haneda Island north edge (`x = +9.2, z = -34`) out to D-Runway `05`!
    const dViaduct = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.4, 0.44, 16.0)), seawallMat);
    dViaduct.position.set(9.2, 0.08, -42.5);
    const dViaductLine = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(0.16, 15.0)), yellowLineMat);
    dViaductLine.rotation.x = -Math.PI / 2;
    dViaductLine.position.set(9.2, 0.32, -42.5);
    this.hndDRunwayGroup.add(dViaduct, dViaductLine);
    this.runwayGroup.add(this.hndDRunwayGroup);

    // 2. LHR Dual Parallel Departure Runway `27L` (`x = +46, z ∈ [-34, +26]`)
    this.buildSecondaryRunway(this.lhrParallelGroup, {
      designator: '27L',
      x: 46.0,
      y: 0.015,
      z: -4.0,
      width: 5.6,
      length: 60.0,
      rotY: 0,
      shoulderColor: '#1b3e29',
      shoulderWidth: 11.2,
      connectEastParallel: true,
    });
    this.lhrParallelGroup.visible = false;
    this.runwayGroup.add(this.lhrParallelGroup);

    // 3. OSL Dual Parallel Departure Runway `19L` (`x = +46, z ∈ [-34, +26]`)
    this.buildSecondaryRunway(this.oslParallelGroup, {
      designator: '19L',
      x: 46.0,
      y: 0.015,
      z: -4.0,
      width: 5.6,
      length: 60.0,
      rotY: 0,
      shoulderColor: '#dceafa',
      shoulderWidth: 11.2,
      connectEastParallel: true,
    });
    this.oslParallelGroup.visible = false;
    this.runwayGroup.add(this.oslParallelGroup);

    // 4. YUL & KEF Angled Crossing Crosswind Runway `10`: (-32, -28) -> (+26, -40), center (-3, -34), rotY = -1.367!
    this.buildSecondaryRunway(this.crosswindRunwayGroup, {
      designator: '10',
      x: -3.0,
      y: 0.024,
      z: -34.0,
      width: 5.0,
      length: 64.0,
      rotY: -1.367,
      shoulderColor: '#2c3d52',
      shoulderWidth: 8.6,
    });
    this.crosswindRunwayGroup.visible = false;
    this.runwayGroup.add(this.crosswindRunwayGroup);

    // -------------------------------------------------------------------------
    // F. SCULTA CAD ARCHITECTURE (`terminal-modern.glb`, `atc-tower.glb`, `hangar-bay.glb`), VOLUMETRIC LAMPS & WET RIPPLES
    // -------------------------------------------------------------------------
    this.buildTerminalArchitecture();
    this.buildAtcTower();
    this.buildHangarsAndLeftRamp();
    this.buildFloodlightMastsAndStreetlamps();
    this.buildPerimeterGuardrailsAndWindsock();
    this.buildWetPuddleRipples();

    this.runwayGroup.position.set(0, this.currentRunwayY, this.currentRunwayZ);
  }

  private buildSecondaryRunway(
    target: THREE.Group,
    opts: {
      designator: string;
      x: number;
      y: number;
      z: number;
      width: number;
      length: number;
      rotY: number;
      shoulderColor: string;
      shoulderWidth?: number;
      marinePilings?: boolean;
      connectEastParallel?: boolean;
    }
  ): void {
    const grp = new THREE.Group();
    grp.position.set(opts.x, opts.y, opts.z);
    grp.rotation.y = opts.rotY;

    const sw = opts.shoulderWidth ?? opts.width + 4.4;
    if (opts.marinePilings) {
      const deckMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#3f4b5c',
          map: this.textures.airportConcreteMap,
          roughness: 0.58,
          metalness: 0.22,
        })
      );
      const deck = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(sw, 0.5, opts.length + 3.2)),
        deckMat
      );
      deck.position.y = -0.26;
      grp.add(deck);

      const pilingGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 2.2, 8));
      const rows = 15;
      const pilingInst = new THREE.InstancedMesh(pilingGeo, deckMat, rows * 3);
      const d = new THREE.Object3D();
      let pi = 0;
      for (let r = 0; r < rows; r++) {
        const pz = -opts.length * 0.46 + (r / (rows - 1)) * (opts.length * 0.92);
        for (const px of [-sw * 0.38, 0, sw * 0.38]) {
          d.position.set(px, -1.25, pz);
          d.rotation.set(0, 0, 0);
          d.scale.setScalar(1);
          d.updateMatrix();
          pilingInst.setMatrixAt(pi++, d.matrix);
        }
      }
      pilingInst.instanceMatrix.needsUpdate = true;
      grp.add(pilingInst);
    } else {
      const shMat = this.trackMat(new THREE.MeshStandardMaterial({ color: opts.shoulderColor, roughness: 0.86, metalness: 0.06 }));
      const sh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(sw, opts.length + 4.5)), shMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = -0.014;
      grp.add(sh);
    }

    const rwyTex = this.textures.getRunwayTexture(opts.designator);
    const secRwyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: rwyTex,
        bumpMap: this.textures.runwayBump,
        bumpScale: 0.03,
        roughnessMap: this.textures.wetAsphaltRoughness,
        emissive: '#081220',
        emissiveIntensity: 0.65,
        roughness: 0.76,
        metalness: 0.24,
      })
    );
    const rwyMesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(opts.width, opts.length)), secRwyMat);
    rwyMesh.rotation.x = -Math.PI / 2;
    rwyMesh.position.y = 0.012;
    grp.add(rwyMesh);

    // Batched Edge + Green Threshold + Red Departure End LEDs (1 InstancedMesh!)
    const ledGeo = this.trackGeo(new THREE.SphereGeometry(0.15, 6, 5));
    const ledMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    const pairs = 13;
    const ledInst = new THREE.InstancedMesh(ledGeo, ledMat, pairs * 2 + 12);
    const d = new THREE.Object3D();
    const cWarm = new THREE.Color('#fff7ed').multiplyScalar(1.52);
    const cAmber = new THREE.Color('#fbbf24').multiplyScalar(1.62);
    const cGreen = new THREE.Color('#22c55e').multiplyScalar(1.75);
    const cRed = new THREE.Color('#ef4444').multiplyScalar(1.75);
    const halfW = opts.width * 0.52;
    let idx = 0;

    for (let i = 0; i < pairs; i++) {
      const z = opts.length * 0.44 - (i / (pairs - 1)) * (opts.length * 0.88);
      const col = i >= pairs - 3 ? cAmber : cWarm;
      for (const side of [-1, 1] as const) {
        d.position.set(side * halfW, 0.16, z);
        d.scale.setScalar(1);
        d.updateMatrix();
        ledInst.setMatrixAt(idx, d.matrix);
        ledInst.setColorAt(idx++, col);
      }
    }
    for (let t = 0; t < 6; t++) {
      const tx = -opts.width * 0.42 + (t / 5) * (opts.width * 0.84);
      d.position.set(tx, 0.18, opts.length * 0.47);
      d.updateMatrix();
      ledInst.setMatrixAt(idx, d.matrix);
      ledInst.setColorAt(idx++, cGreen);

      d.position.set(tx, 0.18, -opts.length * 0.47);
      d.updateMatrix();
      ledInst.setMatrixAt(idx, d.matrix);
      ledInst.setColorAt(idx++, cRed);
    }
    ledInst.instanceMatrix.needsUpdate = true;
    if (ledInst.instanceColor) ledInst.instanceColor.needsUpdate = true;
    grp.add(ledInst);
    target.add(grp);

    if (opts.connectEastParallel) {
      const taxiMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#17202e',
          roughnessMap: this.textures.wetAsphaltRoughness,
          roughness: 0.74,
          metalness: 0.28,
        })
      );
      const yellowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.84 }));
      const greenMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#22c55e', toneMapped: false }));
      const crossZs = [25.0, -33.0];
      const greenLeds = new THREE.InstancedMesh(ledGeo, greenMat, crossZs.length * 10);
      let gi = 0;
      for (const cz of crossZs) {
        const link = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(37.0, 2.9)), taxiMat);
        link.rotation.x = -Math.PI / 2;
        link.position.set(27.5, 0.012, cz);
        const yLine = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(36.0, 0.14)), yellowMat);
        yLine.rotation.x = -Math.PI / 2;
        yLine.position.set(27.5, 0.024, cz);
        target.add(link, yLine);

        for (let k = 0; k < 10; k++) {
          d.position.set(10.5 + k * 3.7, 0.12, cz);
          d.scale.setScalar(0.68);
          d.updateMatrix();
          greenLeds.setMatrixAt(gi++, d.matrix);
        }
      }
      greenLeds.instanceMatrix.needsUpdate = true;
      target.add(greenLeds);
    }
  }

  private buildTerminalArchitecture(): void {
    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8e9cad',
        map: this.textures.airportConcreteMap,
        roughness: 0.58,
        metalness: 0.18,
      })
    );
    const waveRoofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#38485e',
        emissive: '#0c1e34',
        emissiveIntensity: 0.45,
        roughnessMap: this.textures.wetAsphaltRoughness,
        roughness: 0.42,
        metalness: 0.48,
      })
    );
    this.terminalRoofMat = waveRoofMat;

    const mullionSteelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1b2636', roughness: 0.34, metalness: 0.74 })
    );
    const canopySteelMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.32, metalness: 0.56 })
    );
    const acUnitMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.52, metalness: 0.28 })
    );
    const interiorGlassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.terminalInteriorMap,
        emissiveMap: this.textures.terminalInteriorMap,
        emissive: '#ffdca8',
        emissiveIntensity: 1.24,
        roughness: 0.14,
        metalness: 0.36,
      })
    );

    const term = new THREE.Group();
    // Anchored at x = +23.2, z = -6.8 -> scaled (1.12, 1.15, 1.80) locks all 4 JetbridgeRotundas to EXACT z = [-17.6, -10.4, -3.2, +4.0] & x = +17.62!
    term.position.set(23.2, 0.08, -6.8);

    // Procedural fallback concourse (hidden seamlessly once watertight Sculta CAD `terminal-modern.glb` finishes loading!)
    const procTerminal = new THREE.Group();
    const concourseBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.2, 3.6, 33.4)), interiorGlassMat);
    concourseBody.position.y = 1.8;
    const basePlinth = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.5, 0.36, 33.8)), concreteMat);
    basePlinth.position.y = 0.18;
    const roofOverhang = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.6, 0.42, 35.2)), waveRoofMat);
    roofOverhang.position.y = 3.82;
    procTerminal.add(concourseBody, basePlinth, roofOverhang);
    term.add(procTerminal);

    // Luminous Retro-Modern Airport Neon Fascia Signboards (mounted flush on Sculta WaveRoof fascia at local x=-4.88, y=4.04 scaled!)
    const airsideSign = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(18.4, 2.3)), this.terminalSignMat);
    airsideSign.rotation.y = -Math.PI / 2;
    airsideSign.position.set(-5.52, 4.68, 0);
    const frontSign = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(8.8, 1.1)), this.terminalSignMat);
    frontSign.position.set(0, 4.68, 17.75);
    const curbSign = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(16.8, 2.1)), this.terminalSignMat);
    curbSign.rotation.y = Math.PI / 2;
    curbSign.position.set(5.52, 4.68, 0);
    term.add(airsideSign, frontSign, curbSign);

    // Blinking Red Aviation Roof Obstruction Beacons (including exact VHF Comm Mast tip at local +0.56, 5.20, -8.32!)
    for (const [bx, by, bz] of [
      [-4.9, 5.45, 17.0],
      [4.9, 5.45, 17.0],
      [0.56 * 1.12, 5.2 * 1.15 + 0.12, -8.32 * 1.8],
    ]) {
      const ob = this.makeLightSprite('#ef4444', 0.78, 2.2);
      ob.position.set(bx, by, bz);
      this.atcRedBeacons.push(ob);
      term.add(ob);
    }

    // 4 Illuminated Glass Passenger Jetbridges locked FLUSH to Sculta JetbridgeRotundas (`local z = ±3.6, ±10.8`, outer face `x = -5.58`)
    // docking cleanly onto each parked airliner's port-side forward cabin door (`world x ≈ 16.7`)!
    const jbTunnelGeo = this.trackGeo(new THREE.BoxGeometry(1.45, 0.84, 0.86));
    const jbGlowGeo = this.trackGeo(new THREE.BoxGeometry(1.32, 0.34, 0.9));
    const jbGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fde68a', toneMapped: false }));
    const jbLegGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 1.85, 8));
    for (const localGz of [10.8, 3.6, -3.6, -10.8]) {
      const jb = new THREE.Mesh(jbTunnelGeo, concreteMat);
      jb.position.set(-5.96, 2.15, localGz + 0.42);
      jb.rotation.y = 0.28;
      const jbWin = new THREE.Mesh(jbGlowGeo, jbGlowMat);
      jbWin.position.set(-5.96, 2.19, localGz + 0.42);
      jbWin.rotation.y = 0.28;
      const cab = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.76, 0.96, 0.94)), mullionSteelMat);
      cab.position.set(-6.58, 2.12, localGz + 0.62);
      const leg = new THREE.Mesh(jbLegGeo, mullionSteelMat);
      leg.position.set(-6.32, 0.92, localGz + 0.54);
      term.add(jb, jbWin, cab, leg);
    }

    // Upgrade seamlessly to watertight Sculta CAD B-rep `public/models/terminal-modern.glb` (6 named parts, exact #183 anchors!)
    const base = import.meta.env.BASE_URL || '/';
    const loader = new GLTFLoader();
    loader.load(
      `${base}models/terminal-modern.glb`,
      (gltf) => {
        if (this.disposed) {
          this.disposeSceneObject(gltf.scene);
          return;
        }
        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const name = mesh.name || obj.parent?.name || '';
          const old = mesh.material;

          if (name.includes('WaveRoof')) mesh.material = waveRoofMat;
          else if (name.includes('GlassMullions')) mesh.material = mullionSteelMat;
          else if (name.includes('ArrivalCanopy')) mesh.material = canopySteelMat;
          else if (name.includes('RooftopEquipment')) mesh.material = acUnitMat;
          else if (name.includes('JetbridgeRotundas')) mesh.material = canopySteelMat;
          else mesh.material = concreteMat;

          this.geometries.push(mesh.geometry);
          if (Array.isArray(old)) old.forEach((m) => m.dispose());
          else old.dispose();
        });

        const cadTerm = new THREE.Group();
        // Exact #183 BBox: x∈[-4.985,+5.16], y∈[0,5.20], z∈[-9.8,+9.8] -> scaled (1.12, 1.15, 1.80) locks rotundas to exact [-17.6,-10.4,-3.2,+4.0]!
        cadTerm.scale.set(1.12, 1.15, 1.8);
        cadTerm.add(gltf.scene);

        // Exact #183 Recessed Departure-Lounge Glow Planes tucked cleanly BEHIND 3D mullions (`x=±3.28`) & mezzanine slab!
        const sideGlassGeo = this.trackGeo(new THREE.PlaneGeometry(15.8, 2.86));
        const airsideGlass = new THREE.Mesh(sideGlassGeo, interiorGlassMat);
        airsideGlass.rotation.y = -Math.PI / 2;
        airsideGlass.position.set(-2.74, 2.11, 0);
        const curbGlass = new THREE.Mesh(sideGlassGeo, interiorGlassMat);
        curbGlass.rotation.y = Math.PI / 2;
        curbGlass.position.set(2.74, 2.11, 0);

        const endGlassGeo = this.trackGeo(new THREE.PlaneGeometry(4.6, 2.86));
        const frontGlass = new THREE.Mesh(endGlassGeo, interiorGlassMat);
        frontGlass.position.set(0, 2.11, 8.35);
        const rearGlass = new THREE.Mesh(endGlassGeo, interiorGlassMat);
        rearGlass.rotation.y = Math.PI;
        rearGlass.position.set(0, 2.11, -8.35);

        // Exact #183 Rooftop Skylight Spine glow strip (`x∈[-0.92,+0.92], y=4.36, z∈[-7.30,+7.30]`) under the 7 real 3D skylight ribs!
        const skylightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffdfa0', toneMapped: false }));
        const skylightStrip = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(1.84, 14.6)), skylightMat);
        skylightStrip.rotation.x = -Math.PI / 2;
        skylightStrip.position.set(0, 4.37, 0);

        // Glowing recessed rotunda boarding windows on all 4 airside JetbridgeRotundas (`z = -6, -2, +2, +6`)!
        const rotWinGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.66, 0.92));
        for (const rz of [-6.0, -2.0, 2.0, 6.0]) {
          const rw = new THREE.Mesh(rotWinGeo, jbGlowMat);
          rw.position.set(-4.92, 2.3, rz);
          cadTerm.add(rw);
        }

        cadTerm.add(airsideGlass, curbGlass, frontGlass, rearGlass, skylightStrip);
        term.add(cadTerm);
        procTerminal.visible = false;
      },
      undefined,
      () => {
        // Silently keep procedural terminal if GLB unavailable
      }
    );

    this.modernTerminalGroup.add(term);

    // Shimmering Wet-Apron Mirror Reflections directly in front of Terminal Neon Sign, Gates & Curbside!
    const termWarmRefl = this.makeWetReflectionQuad(8.2, 29.0, '#ffbe66', 0.36);
    termWarmRefl.position.set(16.6, 0.033, -7.0);
    const termCyanRefl = this.makeWetReflectionQuad(5.2, 22.0, '#2dd4bf', 0.28);
    termCyanRefl.position.set(14.8, 0.035, -7.0);
    const termFrontRefl = this.makeWetReflectionQuad(8.4, 4.8, '#fde68a', 0.3);
    termFrontRefl.position.set(23.2, 0.034, 10.2);
    const termCurbRefl = this.makeWetReflectionQuad(4.8, 28.0, '#fcd34d', 0.32);
    termCurbRefl.position.set(29.2, 0.033, -7.0);
    this.modernTerminalGroup.add(termWarmRefl, termCyanRefl, termFrontRefl, termCurbRefl);
    this.runwayGroup.add(this.modernTerminalGroup);

    // Compact Traditional Bhutanese Dzong Terminal exclusively for PBH (when modernTerminalGroup is hidden!)
    const whitewashMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f5efe6', emissive: '#4d3a28', emissiveIntensity: 0.4, roughness: 0.72 })
    );
    const crimsonMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#b91c1c', emissive: '#6e1111', emissiveIntensity: 0.5, roughness: 0.54 })
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#b45309', emissiveIntensity: 0.65, roughness: 0.34, metalness: 0.56 })
    );
    const pbhTerm = new THREE.Group();
    pbhTerm.position.set(22.5, 0.12, -7.0);
    const pbhFallback = new THREE.Group();
    const pBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.0, 3.4, 21.0)), whitewashMat);
    pBase.position.y = 1.7;
    const pBand = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.3, 0.52, 21.4)), crimsonMat);
    pBand.position.y = 3.52;
    const pRoof1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.6, 0.42, 22.8)), goldMat);
    pRoof1.position.y = 4.02;
    const pRoof2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.2, 0.56, 18.8)), crimsonMat);
    pRoof2.position.y = 4.54;
    const pRoof3 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.6, 0.42, 16.8)), goldMat);
    pRoof3.position.y = 5.02;
    const pWins = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(8.16, 1.35, 17.6)), interiorGlassMat);
    pWins.position.y = 1.9;
    pbhFallback.add(pBase, pBand, pRoof1, pRoof2, pRoof3, pWins);
    pbhTerm.add(pbhFallback);

    // Bonus watertight Sculta CAD Bhutanese Dzong Terminal (`public/models/terminal-bhutan.glb`, #183)!
    const timberDarkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#452414', roughness: 0.74 }));
    loader.load(
      `${base}models/terminal-bhutan.glb`,
      (gltf) => {
        if (this.disposed) {
          this.disposeSceneObject(gltf.scene);
          return;
        }
        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const name = mesh.name || obj.parent?.name || '';
          const old = mesh.material;
          if (name.includes('CrimsonFrieze')) mesh.material = crimsonMat;
          else if (name.includes('TimberFrames')) mesh.material = timberDarkMat;
          else if (name.includes('PagodaRoofs') || name.includes('GoldenSpires')) mesh.material = goldMat;
          else mesh.material = whitewashMat;
          this.geometries.push(mesh.geometry);
          if (Array.isArray(old)) old.forEach((m) => m.dispose());
          else old.dispose();
        });
        const cadDzong = new THREE.Group();
        cadDzong.scale.set(1.12, 1.15, 1.24);
        cadDzong.add(gltf.scene);
        const dzongGlow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.4, 2.2, 14.5)), interiorGlassMat);
        dzongGlow.position.set(0, 1.85, 0);
        cadDzong.add(dzongGlow);
        pbhTerm.add(cadDzong);
        pbhFallback.visible = false;
      },
      undefined,
      () => {}
    );

    this.pbhTerminalGroup.add(pbhTerm);
    this.pbhTerminalGroup.visible = false;
    this.runwayGroup.add(this.pbhTerminalGroup);
  }

  private buildAtcTower(): void {
    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8896a8',
        emissive: '#1d1a16',
        emissiveIntensity: 0.28,
        map: this.textures.airportConcreteMap,
        roughness: 0.6,
        metalness: 0.16,
      })
    );
    const roofMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#1b2433', roughness: 0.36, metalness: 0.52 }));
    const whiteRailMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#dbeafe', roughness: 0.36, metalness: 0.48 }));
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
    // Prominent ATC Tower position overlooking Runway 34R, TWY A & Terminal Gates!
    tower.position.set(17.8, 0, 16.5);

    const procAtc = new THREE.Group();
    const shaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.75, 1.15, 6.2, 8)), concreteMat);
    shaft.position.y = 3.1;
    const cab = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.75, 1.4, 1.15, 8)), cabGlassMat);
    cab.position.y = 6.95;
    const cap = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.96, 1.75, 0.28, 8)), roofMat);
    cap.position.y = 7.65;
    procAtc.add(shaft, cab, cap);

    const radarPivot = new THREE.Group();
    radarPivot.position.set(0, 8.38, 0);
    const radarPedestal = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 0.4, 8)), roofMat);
    radarPedestal.position.y = -0.1;
    const radarDish = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.7, 0.34, 0.11)), whiteRailMat);
    radarDish.position.y = 0.12;
    radarPivot.add(radarPedestal, radarDish);
    this.atcRadarPivot = radarPivot;

    const beacon = this.makeLightSprite('#4ade80', 1.45, 2.35);
    beacon.position.y = 9.05;
    this.atcBeaconSprite = beacon;

    const towerRedObs: THREE.Sprite[] = [];
    for (const rx of [-1.52, 1.52]) {
      const redOb = this.makeLightSprite('#ef4444', 0.75, 2.15);
      redOb.position.set(rx, 7.95, 0);
      this.atcRedBeacons.push(redOb);
      towerRedObs.push(redOb);
      tower.add(redOb);
    }

    tower.add(procAtc, radarPivot, beacon);
    this.runwayGroup.add(tower);

    const towerPool = this.makeWetReflectionQuad(5.4, 5.4, '#fbbf24', 0.36);
    towerPool.position.set(17.8, 0.032, 16.9);
    this.runwayGroup.add(towerPool);

    // Upgrade seamlessly to watertight Sculta CAD `public/models/atc-tower.glb`!
    const base = import.meta.env.BASE_URL || '/';
    const loader = new GLTFLoader();
    loader.load(
      `${base}models/atc-tower.glb`,
      (gltf) => {
        if (this.disposed) {
          this.disposeSceneObject(gltf.scene);
          return;
        }
        const cabFrameMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#222e3e', roughness: 0.32, metalness: 0.68 }));
        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const name = mesh.name || obj.parent?.name || '';
          const old = mesh.material;
          if (name.includes('Catwalk')) mesh.material = whiteRailMat;
          else if (name.includes('CabStructure')) mesh.material = cabFrameMat;
          else if (name.includes('CabRoof')) mesh.material = roofMat;
          else mesh.material = concreteMat;
          this.geometries.push(mesh.geometry);
          if (Array.isArray(old)) old.forEach((m) => m.dispose());
          else old.dispose();
        });

        const cadAtc = new THREE.Group();
        cadAtc.add(gltf.scene);
        const cadCabGlow = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.12, 1.16, 0.84, 8)), warmInteriorMat);
        cadCabGlow.position.y = 7.36;
        const cadCabGlass = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.66, 1.44, 1.0, 8, 1, true)), cabGlassMat);
        cadCabGlass.position.y = 7.35;
        const cadStairGlow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 4.1, 0.28)), warmInteriorMat);
        cadStairGlow.position.set(-1.16, 3.65, 0);
        cadAtc.add(cadCabGlow, cadCabGlass, cadStairGlow);
        tower.add(cadAtc);

        radarPivot.position.set(0, 9.62, 0);
        beacon.position.set(0, 10.32, 0);
        if (towerRedObs.length === 2) {
          towerRedObs[0].position.set(-1.77, 8.88, 0.74);
          towerRedObs[1].position.set(1.77, 8.88, -0.74);
        }
        procAtc.visible = false;
      },
      undefined,
      () => {}
    );
  }

  private buildHangarsAndLeftRamp(): void {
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
      new THREE.MeshStandardMaterial({ map: this.textures.hazardPoleStripeMap, roughness: 0.45, metalness: 0.18 })
    );
    const bayGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffbe55', toneMapped: false }));
    const warmWindowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false }));
    const darkMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.48, metalness: 0.6 }));

    // Twin Illuminated Open Maintenance Hangars on Left Ramp (`x = -19.5`, behind left service lane `x = -11.5`!)
    const hangarZs = [-4.0, -20.0];
    const hangarAnchors: Array<{ group: THREE.Group; proc: THREE.Group }> = [];
    for (const hz of hangarZs) {
      const hg = new THREE.Group();
      hg.position.set(-19.5, 0, hz);

      const proc = new THREE.Group();
      const mainBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.6, 2.6, 10.6)), wallMat);
      mainBox.position.y = 1.3;
      const bayGlow = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(7.2, 2.05)), bayGlowMat);
      bayGlow.rotation.y = Math.PI / 2;
      bayGlow.position.set(3.84, 1.08, 0);
      proc.add(mainBox, bayGlow);
      hg.add(proc);
      this.modernLeftIndustrialGroup.add(hg);
      hangarAnchors.push({ group: hg, proc });

      const spill = this.makeWetReflectionQuad(6.8, 10.0, '#ffad42', 0.46);
      spill.position.set(-13.4, 0.034, hz - 0.5);
      this.modernLeftIndustrialGroup.add(spill);
    }

    // Upgrade BOTH hangars seamlessly with ONE shared watertight Sculta CAD `public/models/hangar-bay.glb`!
    const base = import.meta.env.BASE_URL || '/';
    const loader = new GLTFLoader();
    loader.load(
      `${base}models/hangar-bay.glb`,
      (gltf) => {
        if (this.disposed) {
          this.disposeSceneObject(gltf.scene);
          return;
        }
        const trussWarmMat = this.trackMat(
          new THREE.MeshStandardMaterial({ color: '#4b5563', emissive: '#8f5516', emissiveIntensity: 0.65, roughness: 0.44, metalness: 0.56 })
        );
        const doorSteelMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#263244', roughness: 0.4, metalness: 0.62 }));
        const hvacMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.42, metalness: 0.42 }));

        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const name = mesh.name || obj.parent?.name || '';
          const old = mesh.material;
          if (name.includes('RoofTruss')) mesh.material = trussWarmMat;
          else if (name.includes('DoorFrame')) mesh.material = doorSteelMat;
          else if (name.includes('RooftopHVAC')) mesh.material = hvacMat;
          else mesh.material = wallMat;
          this.geometries.push(mesh.geometry);
          if (Array.isArray(old)) old.forEach((m) => m.dispose());
          else old.dispose();
        });

        const backGlowGeo = this.trackGeo(new THREE.PlaneGeometry(6.2, 3.1));
        const floorGlowGeo = this.trackGeo(new THREE.PlaneGeometry(7.6, 6.2));
        floorGlowGeo.rotateX(-Math.PI / 2);
        const ceilStripGeo = this.trackGeo(new THREE.BoxGeometry(6.4, 0.08, 0.24));
        const annexWinGeo = this.trackGeo(new THREE.PlaneGeometry(1.12, 0.82));
        const doorWinGeo = this.trackGeo(new THREE.PlaneGeometry(0.72, 1.38));
        const bayFloorMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#e59a38', transparent: true, opacity: 0.72 }));

        hangarAnchors.forEach((anchor, idx) => {
          const model = idx === 0 ? gltf.scene : gltf.scene.clone(true);
          anchor.group.add(model);

          const backGlow = new THREE.Mesh(backGlowGeo, bayGlowMat);
          backGlow.rotation.y = Math.PI / 2;
          backGlow.position.set(-3.82, 1.65, -0.65);
          const floorGlow = new THREE.Mesh(floorGlowGeo, bayFloorMat);
          floorGlow.position.set(0.2, 0.14, -0.65);
          const stripA = new THREE.Mesh(ceilStripGeo, warmWindowMat);
          stripA.position.set(0.2, 3.25, -1.9);
          const stripB = new THREE.Mesh(ceilStripGeo, warmWindowMat);
          stripB.position.set(0.2, 3.25, 0.6);

          for (const wx of [-2.65, -1.15, 0.35, 1.85]) {
            const wp = new THREE.Mesh(annexWinGeo, warmWindowMat);
            wp.position.set(wx, 1.35, 4.58);
            anchor.group.add(wp);
          }
          const crewDoor = new THREE.Mesh(doorWinGeo, warmWindowMat);
          crewDoor.rotation.y = Math.PI / 2;
          crewDoor.position.set(3.06, 0.82, 3.94);

          anchor.group.add(backGlow, floorGlow, stripA, stripB, crewDoor);
          anchor.proc.visible = false;
        });
      },
      undefined,
      () => {}
    );

    // Aviation Fuel Farm (`x = -19.5, z = +10.0`) — 3 Pressurized Jet-A1 Tanks on Steel Cradles + Berm!
    const fuelFarm = new THREE.Group();
    fuelFarm.position.set(-19.5, 0, 10.0);
    const berm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.8, 0.28, 7.6)), darkMat);
    berm.position.y = 0.14;
    const tankGeo = this.trackGeo(new THREE.CylinderGeometry(0.72, 0.72, 4.6, 14));
    tankGeo.rotateZ(Math.PI / 2);
    const fuelTankMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#dce5f0', emissive: '#1d2636', emissiveIntensity: 0.28, roughness: 0.36, metalness: 0.34 })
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
    this.modernLeftIndustrialGroup.add(fuelFarm);
    const fuelPool = this.makeWetReflectionQuad(4.8, 6.8, '#ffbe66', 0.38);
    fuelPool.position.set(-15.2, 0.034, 10.0);
    this.modernLeftIndustrialGroup.add(fuelPool);

    // Illuminated Cargo / Ground-Ops Dispatch Shed (`x = -19.5, z = +21.0`)
    const cargo = new THREE.Group();
    cargo.position.set(-19.5, 0, 21.0);
    const cargoBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.4, 2.2, 7.4)), wallMat);
    cargoBody.position.y = 1.1;
    const cargoRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.8, 0.24, 7.8)), archRoofMat);
    cargoRoof.position.y = 2.28;
    const cargoBay = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(4.6, 1.6)), bayGlowMat);
    cargoBay.rotation.y = Math.PI / 2;
    cargoBay.position.set(3.24, 0.88, 0);
    const cargoTrim = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.24, 5.0)), hazardMat);
    cargoTrim.position.set(3.25, 1.82, 0);
    cargo.add(cargoBody, cargoRoof, cargoBay, cargoTrim);
    this.modernLeftIndustrialGroup.add(cargo);
    const cargoPool = this.makeWetReflectionQuad(5.2, 6.4, '#ffbb5c', 0.42);
    cargoPool.position.set(-14.2, 0.034, 21.0);
    this.modernLeftIndustrialGroup.add(cargoPool);

    this.runwayGroup.add(this.modernLeftIndustrialGroup);
  }

  private buildFloodlightMastsAndStreetlamps(): void {
    // 9 Iconic Warm-Amber Volumetric Floodlight Masts & Curbside Streetlamps — batched via InstancedMesh, ZERO PointLights!
    const poleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.42, metalness: 0.68 }));
    const stripeMat = this.trackMat(
      new THREE.MeshStandardMaterial({ map: this.textures.hazardPoleStripeMap, roughness: 0.48, metalness: 0.16 })
    );
    const lampHeadMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fffbeb', toneMapped: false }));

    const highConeMat = this.createVolumetricConeMaterial('#ffbe66', 0.38);
    const streetConeMat = this.createVolumetricConeMaterial('#ffc470', 0.42);
    this.highConeMat = highConeMat;
    this.streetConeMat = streetConeMat;
    const highConeGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 3.8, 6.8, 16, 1, true));
    const streetConeGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 2.6, 4.8, 14, 1, true));

    const lamps: Array<{ x: number; z: number; armX: number; high: boolean }> = [
      // Left Hangar / Fuel / Cargo High-Mast Floodlights
      { x: -14.2, z: 18.0, armX: 0.75, high: false },
      { x: -14.2, z: 4.0, armX: 0.75, high: true },
      { x: -14.2, z: -12.0, armX: 0.75, high: true },
      { x: -14.2, z: -27.5, armX: 0.75, high: true },
      // Right Terminal Apron High-Mast Floodlights
      { x: 16.5, z: 8.5, armX: -0.75, high: true },
      { x: 16.5, z: -23.0, armX: -0.75, high: true },
      // Curbside Drop-Off Streetlamps (`x = +32.5` cleanly outside outer taxi drop-off lane `x = +30.8`!)
      { x: 32.5, z: 6.5, armX: -0.95, high: false },
      { x: 32.5, z: -7.5, armX: -0.95, high: false },
      { x: 32.5, z: -21.5, armX: -0.95, high: false },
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
      const h = lp.high ? 6.8 : 4.8;

      dummy.position.set(lp.x, 0.68, lp.z);
      dummy.scale.setScalar(1);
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
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      headInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lp.x + lp.armX, 0.036, lp.z + 0.15);
      dummy.scale.set(lp.high ? 6.0 : 4.4, 1, lp.high ? 7.0 : 5.0);
      dummy.updateMatrix();
      poolInst.setMatrixAt(i, dummy.matrix);

      const glow = this.makeLightSprite('#ffd58a', lp.high ? 2.4 : 1.9, 2.15);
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

  private buildPerimeterGuardrailsAndWindsock(): void {
    // Low realistic brushed-steel airfield perimeter safety guardrails (1 InstancedMesh!)
    const railMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.36, metalness: 0.48 }));
    const segments: Array<[number, number, number, number]> = [
      [28.5, 10.5, 28.5, -24.5],
      [33.2, 28.0, 33.2, -36.0],
      [8.5, 31.2, 32.4, 31.2],
      [-28.0, 31.2, -8.5, 31.2],
    ];
    const dummy = new THREE.Object3D();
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

      const postCount = Math.max(2, Math.floor(len / 3.2) + 1);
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
    for (let i = 0; i < matrices.length; i++) railInst.setMatrixAt(i, matrices[i]);
    railInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(railInst);

    // Illuminated Wind-Animated Orange-and-White Windsock beside Primary Threshold (`x = -8.6, z = +23.0`)!
    const mastMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.34, metalness: 0.44 }));
    const sockMast = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.07, 3.0, 8)), mastMat);
    sockMast.position.set(-8.6, 1.5, 23.0);
    this.runwayGroup.add(sockMast);

    const sockPivot = new THREE.Group();
    sockPivot.position.set(-8.6, 2.92, 23.0);
    const sockMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#fb923c', emissiveIntensity: 0.56, roughness: 0.72 })
    );
    const sockCone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.26, 1.55, 10, 1, true)), sockMat);
    sockCone.rotation.z = -Math.PI / 2;
    sockCone.position.x = 0.78;
    sockPivot.add(sockCone);
    this.windsockPivot = sockPivot;
    this.runwayGroup.add(sockPivot);
  }

  private buildWetPuddleRipples(): void {
    const geo = this.trackGeo(new THREE.PlaneGeometry(1, 1));
    geo.rotateX(-Math.PI / 2);

    const spots: Array<[number, number]> = [
      [-2.4, 21.0], [2.4, 15.5], [-2.0, 6.0], [4.2, -1.5],
      [11.8, 3.5], [13.5, -5.0], [12.4, -14.0], [29.2, 5.0],
      [29.4, -7.5], [29.0, -18.5], [-9.2, -3.0], [-11.5, -14.5],
      [-9.8, -24.0], [1.8, -13.0], [-2.2, -24.0], [8.8, 12.0],
      [15.5, 19.0], [-12.5, 14.0],
    ];

    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.rippleRingMap,
        color: '#ffffff',
        transparent: true,
        opacity: 0.76,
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
        maxScale: 0.92 + (i % 3) * 0.36,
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

  private buildClouds(): void {
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const cloudCount = 24;
    for (let i = 0; i < cloudCount; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.cloudSpriteMap,
          color: ATMOSPHERES.hnd.cloudTint.clone(),
          transparent: true,
          opacity: 0.22 + rand() * 0.18,
          depthWrite: false,
        })
      );
      this.cloudMaterials.push(mat);
      const sprite = new THREE.Sprite(mat);
      const baseX = (rand() - 0.5) * 185;
      const baseY = i < 8 ? -2.0 + rand() * 11.0 : 12.0 + rand() * 24.0;
      const z = -15 - rand() * 195;
      const scaleW = 24 + rand() * 34;
      sprite.scale.set(scaleW, scaleW * (0.3 + rand() * 0.14), 1);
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
    const bodyMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.36, metalness: 0.45 }));
    const wingMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.42, metalness: 0.4 }));
    const tailMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.3 }));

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
    const atmo = ATMOSPHERES[scenario.id] ?? ATMOSPHERES.hnd;
    this.targetAtmosphere = atmo;
    const prevWeather = this.currentWeather;
    const nextWeather: WeatherType = weatherOverride ?? state?.weather ?? 'rain';
    this.currentWeather = nextWeather;
    const weatherChanged = prevWeather !== nextWeather;
    const scenarioChanged = this.currentScenarioId !== scenario.id;

    if (nextWeather === 'storm' && prevWeather !== 'storm') {
      this.lightningCooldown = 2.8;
    } else if (nextWeather !== 'storm') {
      this.lightningAge = -1;
      this.thunderPendingDelay = -1;
      this.lightningIntensity = 0;
    }

    if (scenarioChanged) {
      this.currentScenarioId = scenario.id;
      const isPbh = scenario.id === 'pbh';

      // Swap photographic sky panorama (`sky-aurora-panorama.jpg` for KEF/OSL, `sky-dusk-panorama.jpg` for HND/YUL/LHR/PBH!)
      this.useAuroraSky = atmo.useAurora;
      this.skyUniforms.uSkyMap.value = this.useAuroraSky
        ? this.textures.skyAuroraPanoramaMap
        : this.textures.skyDuskPanoramaMap;
      this.targetSkyTint.copy(atmo.skyTint);
      this.skyUniforms.uSkyTint.value.copy(atmo.skyTint);
      this.skyUniforms.uTopColor.value.copy(atmo.topColor);
      this.skyUniforms.uMidColor.value.copy(atmo.midColor);
      this.skyUniforms.uHorizonColor.value.copy(atmo.horizonColor);
      this.skyUniforms.uGroundColor.value.copy(atmo.groundColor);

      // Update per-airport ICAO Annex 14 primary runway markings, holding signs, terminal neon sign & welcome plaque!
      if (this.rwyMat) {
        this.rwyMat.map = this.textures.getRunwayTexture(atmo.rwyNum);
        this.rwyMat.needsUpdate = true;
      }
      if (this.shoulderMat) {
        this.shoulderMat.color.copy(atmo.shoulderColor);
      }
      if (this.terminalRoofMat) {
        this.terminalRoofMat.color.copy(atmo.terminalRoofColor);
        this.terminalRoofMat.emissive.copy(atmo.terminalRoofEmissive);
      }
      for (const hs of this.holdSignMats) {
        const hTex = this.textures.getHoldSignTexture(atmo.rwyNum, hs.code);
        hs.mat.map = hTex;
        hs.mat.emissiveMap = hTex;
        hs.mat.needsUpdate = true;
      }
      const plaqueTex = this.textures.getBrassPlaqueTexture(scenario.id);
      this.welcomePlaqueMat.map = plaqueTex;
      this.welcomePlaqueMat.emissiveMap = plaqueTex;
      this.welcomePlaqueMat.needsUpdate = true;

      const signTex = this.textures.getTerminalSignTexture(scenario.id);
      this.terminalSignMat.map = signTex;
      this.terminalSignMat.emissiveMap = signTex;
      this.terminalSignMat.needsUpdate = true;

      // Toggle airport-specific multi-runway & terminal architecture!
      this.modernTerminalGroup.visible = !isPbh;
      this.pbhTerminalGroup.visible = isPbh;
      this.modernLeftIndustrialGroup.visible = !isPbh;
      this.hndMarinePierGroup.visible = scenario.id === 'hnd';
      this.hndDRunwayGroup.visible = scenario.id === 'hnd';
      this.lhrParallelGroup.visible = scenario.id === 'lhr';
      this.oslParallelGroup.visible = scenario.id === 'osl';
      this.crosswindRunwayGroup.visible = scenario.id === 'yul' || scenario.id === 'kef';

      // Sync delegated modular regional world & living traffic!
      this.regionalWorlds.setScenario(scenario.id);
      this.airportTraffic.setScenario(scenario.id);
    }

    if (scenarioChanged || weatherChanged) {
      this.regionalWorlds.setWeather(nextWeather);

      const snowTint = nextWeather === 'snow' ? 0.44 : 0.0;
      const coneMul =
        nextWeather === 'fog' ? 1.48 : nextWeather === 'clear' ? 0.72 : nextWeather === 'storm' ? 1.18 : 1.0;

      // Crisp moon visibility per weather
      this.skyUniforms.uMoonAmount.value =
        nextWeather === 'clear' ? 1.0 : nextWeather === 'rain' ? 0.26 : nextWeather === 'storm' ? 0.0 : 0.14;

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
    this.currentWind = state ? state.currentWind : 0;
    this.isCrashed = state?.phase === 'lost';
    this.isWon = state?.phase === 'won';

    if (isLobby) {
      this.targetAxis = 0;
      // Airborne final approach glideslope overlooking Runway 34R threshold (+26 local -> -26 world!) & vast Tokyo Bay!
      this.targetRunwayZ = -52.0;
      this.targetRunwayY = -10.5;
      this.targetPitchRad = 0.015;
      this.flightSpeed = 0.9;
      this.setPapiMode('ideal');
    } else if (state.phase === 'won') {
      this.targetAxis = 0;
      // Main landing gear tires settle flush onto the glistening wet aiming point (`local z = +16.0`)!
      this.targetRunwayZ = -16.0;
      this.targetRunwayY = -0.82;
      this.targetPitchRad = 0.032;
      this.flightSpeed = 0.35;
      this.setPapiMode('ideal');
    } else {
      this.targetAxis = state.axis;
      const lastTileIdx = Math.max(1, scenario.approachTraffic.length - 1);
      const remainingTiles = Math.max(0, lastTileIdx - state.approachPos);
      const distNorm = Math.min(1, remainingTiles / lastTileIdx);
      const altNorm = Math.min(1, Math.max(0, state.altitude / 6000));

      // True 3D Glideslope Distance & Altitude Progression aligned to threshold `local z = +26.0`:
      // Round 1 (6 tiles, 6000ft) -> runwayZ = -68 (threshold 42u ahead!), runwayY = -13.5 high!
      // Short Final (0 tiles, 1000ft) -> runwayZ = -26, runwayY = -2.2 -> Touchdown (-16, -0.82)!
      this.targetRunwayZ = THREE.MathUtils.lerp(-26.0, -68.0, distNorm * 0.78 + altNorm * 0.22);
      this.targetRunwayY = THREE.MathUtils.lerp(-2.2, -13.5, altNorm * 0.78 + distNorm * 0.22);
      this.targetPitchRad = THREE.MathUtils.lerp(0.01, -0.028, 1 - altNorm);

      const spd = state.lastSpeed ?? 6;
      this.flightSpeed = 0.75 + (spd / 12) * 1.05;

      const approachProgress = 1 - distNorm;
      if (altNorm > 1 - approachProgress + 0.3) this.setPapiMode('high');
      else if (1 - approachProgress > altNorm + 0.3) this.setPapiMode('low');
      else this.setPapiMode('ideal');
    }

    const trafficArr = isLobby ? [] : state.approachTraffic;
    const pos = state && !isLobby ? state.approachPos : 0;
    this.syncTrafficPlanes(trafficArr, pos, isLobby);
  }

  private setPapiMode(mode: 'ideal' | 'high' | 'low'): void {
    this.papiSprites.forEach((sp, i) => {
      const mat = sp.material as THREE.SpriteMaterial;
      if (mode === 'high') mat.color.set(i < 3 ? '#ffffff' : '#ef4444').multiplyScalar(2.3);
      else if (mode === 'low') mat.color.set('#ef4444').multiplyScalar(2.5);
      else mat.color.set(i < 2 ? '#ffffff' : '#ef4444').multiplyScalar(2.3);
    });
  }

  public captureSkyPMREM(
    pmremGenerator: THREE.PMREMGenerator,
    scenarioId: string
  ): THREE.WebGLRenderTarget {
    const atmo = ATMOSPHERES[scenarioId] ?? ATMOSPHERES.hnd;
    const prevMap = this.skyUniforms.uSkyMap.value;
    const prevMix = this.skyUniforms.uSkyPhotoMix.value;
    const prevTint = this.skyUniforms.uSkyTint.value.clone();
    const prevTop = this.skyUniforms.uTopColor.value.clone();
    const prevMid = this.skyUniforms.uMidColor.value.clone();
    const prevHor = this.skyUniforms.uHorizonColor.value.clone();
    const prevGnd = this.skyUniforms.uGroundColor.value.clone();
    const prevSun = this.skyUniforms.uSunColor.value.clone();
    const prevDir = this.skyUniforms.uSunDir.value.clone();

    // Capture REAL 2048x1024 photographic backlit cloud/aurora panorama directly into PMREM IBL!
    const useAurora = atmo.useAurora;
    const hasPhoto = useAurora ? this.textures.skyAuroraLoaded : this.textures.skyDuskLoaded;
    this.skyUniforms.uSkyMap.value = useAurora
      ? this.textures.skyAuroraPanoramaMap
      : this.textures.skyDuskPanoramaMap;
    this.skyUniforms.uSkyPhotoMix.value = hasPhoto ? 1.0 : 0.0;
    this.skyUniforms.uSkyTint.value.copy(atmo.skyTint).lerp(new THREE.Color('#ffffff'), 0.22);
    this.skyUniforms.uTopColor.value.copy(atmo.topColor).lerp(new THREE.Color('#13294d'), 0.42);
    this.skyUniforms.uMidColor.value.copy(atmo.midColor).lerp(new THREE.Color('#1e3a66'), 0.42);
    this.skyUniforms.uHorizonColor.value.copy(atmo.horizonColor).lerp(new THREE.Color('#3b5582'), 0.42);
    this.skyUniforms.uGroundColor.value.set('#182436');
    this.skyUniforms.uSunColor.value.copy(atmo.sunColor);
    this.skyUniforms.uSunDir.value.copy(atmo.sunDirection);

    const rt = pmremGenerator.fromScene(this.skyCaptureScene, 0.04);

    this.skyUniforms.uSkyMap.value = prevMap;
    this.skyUniforms.uSkyPhotoMix.value = prevMix;
    this.skyUniforms.uSkyTint.value.copy(prevTint);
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
        return this.externalView ? 0.0014 : 0.0018;
      case 'fog':
        return this.externalView ? 0.0068 : 0.0138;
      case 'storm':
        return this.externalView ? 0.0036 : 0.0058;
      case 'snow':
        return this.externalView ? 0.0032 : 0.0048;
      case 'rain':
      default:
        return this.externalView ? this.targetAtmosphere.fogDensity : this.targetAtmosphere.fogDensity * 1.35;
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
      this.clouds[i].sprite.visible = !fast || i < 10;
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

    const remainingSpan = Math.max(1, approachTraffic.length - approachPos);
    const threshZ = this.targetRunwayZ + 26.0;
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
        const z = THREE.MathUtils.lerp(-8.0, threshZ - 2.0, t) - k * 2.2;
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

    // 1. Photographic Sky Panorama Blend + Smooth Nocturnal Atmospheric Colors
    const photoReady = this.useAuroraSky ? this.textures.skyAuroraLoaded : this.textures.skyDuskLoaded;
    this.skyUniforms.uSkyPhotoMix.value = THREE.MathUtils.lerp(
      this.skyUniforms.uSkyPhotoMix.value,
      photoReady ? 1.0 : 0.0,
      Math.min(1, safeDt * 4.5)
    );
    this.skyUniforms.uSkyTint.value.lerp(this.targetSkyTint, colorLerp);
    this.skyUniforms.uTopColor.value.lerp(this.targetAtmosphere.topColor, colorLerp);
    this.skyUniforms.uMidColor.value.lerp(this.targetAtmosphere.midColor, colorLerp);
    this.skyUniforms.uHorizonColor.value.lerp(this.targetAtmosphere.horizonColor, colorLerp);
    this.skyUniforms.uGroundColor.value.lerp(this.targetAtmosphere.groundColor, colorLerp);
    this.skyUniforms.uSunColor.value.lerp(this.targetAtmosphere.sunColor, colorLerp);
    this.skyUniforms.uSunDir.value.lerp(this.targetAtmosphere.sunDirection, colorLerp).normalize();

    const targetEmergency = this.isCrashed ? 0.52 + 0.14 * Math.sin(elapsed * 7) : 0;
    this.emergencyTint = THREE.MathUtils.lerp(this.emergencyTint, targetEmergency, 1 - Math.exp(-safeDt / 0.25));
    this.skyUniforms.uEmergencyTint.value = this.emergencyTint;

    // 1b. Dynamic Weather Sky Mood: Clear Stars, Storm Darkening & Realistic Double-Flash Sheet Lightning!
    const targetStarOpacity = this.currentWeather === 'clear' ? 0.94 : 0.0;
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
        if (a < 0.08) this.lightningIntensity = (a / 0.08) * 0.82;
        else if (a < 0.15) this.lightningIntensity = 0.18;
        else if (a < 0.24) this.lightningIntensity = 1.0;
        else if (a < 0.56) this.lightningIntensity = Math.max(0, 1.0 - (a - 0.24) / 0.32);
        else {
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

    // 2. Smooth Aircraft Bank (interior cockpit tilts world; external stays gracefully level!)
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

    // 3. Approach Glideslope Descent & Chasing Dotted Cyan-Emerald ILS Path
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
      const endZ = this.currentRunwayZ + 24.5;
      const dy = endY - startY;
      const dz = endZ - startZ;
      const pitch = Math.atan2(dy, -dz);
      const pulsePhase = (elapsed * 2.4) % 1.0;

      for (let i = 0; i < this.glideslopeCount; i++) {
        const t = (i + 0.5) / this.glideslopeCount;
        this.scratchDummy.position.set(0, startY + dy * t, startZ + dz * t);
        this.scratchDummy.rotation.set(pitch, 0, 0);
        this.scratchDummy.scale.setScalar(1);
        this.scratchDummy.updateMatrix();
        this.glideslopeInst.setMatrixAt(i, this.scratchDummy.matrix);

        const waveDist = Math.abs(((t - pulsePhase + 1) % 1) - 0.5);
        const pulse = 0.42 + 0.58 * Math.max(0, 1 - waveDist * 4.5);
        this.scratchColor.setRGB(0.22 * pulse, 0.88 * pulse, 0.86 * pulse);
        this.glideslopeInst.setColorAt(i, this.scratchColor);
      }
      this.glideslopeInst.instanceMatrix.needsUpdate = true;
      if (this.glideslopeInst.instanceColor) this.glideslopeInst.instanceColor.needsUpdate = true;
    }

    // 4. Update Delegated Unconfined Regional Worlds & Living Multi-Aircraft / Vehicle Ecosystem!
    this.regionalWorlds.update(safeDt, elapsed, this.currentWind);
    this.airportTraffic.update(safeDt, elapsed, this.currentWind);

    // 5. Animated ATC Beacons, ASR Radar, Windsock, Chasing ALSF-2 Rabbit Strobes & Wet Puddle Ripples
    if (this.atcBeaconSprite) {
      const flash = 0.38 + 0.62 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 3.2), 3);
      (this.atcBeaconSprite.material as THREE.SpriteMaterial).opacity = flash;
      const bs = 1.2 + flash * 0.85;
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
    if (this.windsockPivot) {
      const baseAng = this.currentWind !== 0 ? (this.currentWind > 0 ? 0.0 : Math.PI) : 0.35;
      this.windsockPivot.rotation.y = baseAng + Math.sin(elapsed * 3.8) * 0.14;
      this.windsockPivot.rotation.z = -0.18 + Math.sin(elapsed * 5.2) * 0.06;
    }

    const rabbitPhase = (elapsed * 5.2) % this.rabbitSprites.length;
    for (let i = 0; i < this.rabbitSprites.length; i++) {
      const dist = Math.abs(i - rabbitPhase);
      const pulse = Math.max(0.26, 1.0 - dist * 0.65);
      const sp = this.rabbitSprites[i];
      (sp.material as THREE.SpriteMaterial).opacity = pulse;
      const sc = 0.98 + pulse * 0.8;
      sp.scale.set(sc, sc, 1);
    }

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

    // 6. Drifting 3D Nocturnal Cloud Puffs (+Z forward flight!)
    const cloudSpeed = 5.4 * this.flightSpeed;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      if (!c.sprite.visible) continue;
      c.z += cloudSpeed * c.speedMul * safeDt;
      if (c.z > 25) c.z = -185;
      c.sprite.position.set(c.baseX + this.currentWind * 0.4, c.baseY, c.z);
      this.cloudMaterials[i].color.lerp(this.targetAtmosphere.cloudTint, colorLerp);
    }

    // 7. Approach Glideslope Traffic Aircraft (cleared by Radio!)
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
    const minY = this.externalView ? this.currentRunwayY - 0.5 : -4.0;
    const maxY = this.externalView ? Math.max(14.0, this.currentRunwayY + 30.0) : 14.0;
    const minZ = this.externalView ? this.currentRunwayZ - 58.0 : -44.0;
    const maxZ = this.externalView ? 18.0 : -2.2;
    const minX = this.externalView ? -40.0 : -18.0;
    const maxX = this.externalView ? 44.0 : 18.0;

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

    // 9. Backlit Swirling Snowflakes (active strictly in 'snow' weather!)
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
    this.regionalWorlds.dispose();
    this.airportTraffic.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
