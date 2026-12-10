import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface AirportTrafficController {
  readonly group: THREE.Group;
  setScenario(scenarioId: string): void;
  update(dt: number, elapsed: number, wind: number): void;
  dispose(): void;
}

type LiveryId = 'skyteam' | 'ana' | 'jal' | 'british' | 'nordic' | 'bhutan';

interface LiveryPalette {
  id: LiveryId;
  primary: string;
  secondary: string;
  accent: string;
  winglet: string;
  cowling: string;
  cheatTop: string;
  cheatBottom: string;
}

const LIVERY_PALETTES: Record<LiveryId, LiveryPalette> = {
  skyteam: {
    id: 'skyteam',
    primary: '#0284c7',
    secondary: '#0f2747',
    accent: '#f97316',
    winglet: '#0284c7',
    cowling: '#e6edf6',
    cheatTop: '#0284c7',
    cheatBottom: '#f97316',
  },
  ana: {
    id: 'ana',
    primary: '#0b2c6b',
    secondary: '#0078d4',
    accent: '#f8fafc',
    winglet: '#0b2c6b',
    cowling: '#0e357d',
    cheatTop: '#0b2c6b',
    cheatBottom: '#0078d4',
  },
  jal: {
    id: 'jal',
    primary: '#f8fafc',
    secondary: '#d91b24',
    accent: '#991b1b',
    winglet: '#d91b24',
    cowling: '#f1f5f9',
    cheatTop: '#d91b24',
    cheatBottom: '#cbd5e1',
  },
  british: {
    id: 'british',
    primary: '#10244a',
    secondary: '#dc2626',
    accent: '#f8fafc',
    winglet: '#dc2626',
    cowling: '#172e5c',
    cheatTop: '#dc2626',
    cheatBottom: '#10244a',
  },
  nordic: {
    id: 'nordic',
    primary: '#e11d48',
    secondary: '#1e293b',
    accent: '#f8fafc',
    winglet: '#e11d48',
    cowling: '#e11d48',
    cheatTop: '#e11d48',
    cheatBottom: '#334155',
  },
  bhutan: {
    id: 'bhutan',
    primary: '#ea580c',
    secondary: '#fbbf24',
    accent: '#b91c1c',
    winglet: '#ea580c',
    cowling: '#f59e0b',
    cheatTop: '#ea580c',
    cheatBottom: '#fbbf24',
  },
};

interface DepartureRunwaySpec {
  enabled: boolean;
  startX: number;
  startY: number;
  startZ: number;
  dirX: number;
  dirZ: number;
  headingY: number; // rotY such that local -Z points along (dirX, dirZ)
  rollDist: number;
  climbDist: number;
  climbAlt: number;
  bankSign: -1 | 1; // -1 = right bank turn, +1 = left bank turn
}

interface ScenarioTrafficProfile {
  gateLiveries: readonly [LiveryId, LiveryId, LiveryId, LiveryId];
  taxiLivery: LiveryId;
  departLivery: LiveryId;
  departure: DepartureRunwaySpec;
  isPbh: boolean;
  busStyle: 'hnd' | 'lhr' | 'standard';
  taxiColors: readonly [string, string];
  taxiRoofGlow: string;
}

function makeDepartureSpec(
  startX: number,
  startY: number,
  startZ: number,
  endX: number,
  endZ: number,
  rollDist: number,
  climbDist: number,
  climbAlt: number,
  bankSign: -1 | 1
): DepartureRunwaySpec {
  const dx = endX - startX;
  const dz = endZ - startZ;
  const len = Math.hypot(dx, dz) || 1;
  const dirX = dx / len;
  const dirZ = dz / len;
  // Local nose is -Z -> rotated by rotY gives (-sin(rotY), -cos(rotY))
  const headingY = Math.atan2(-dirX, -dirZ);
  return {
    enabled: true,
    startX,
    startY,
    startZ,
    dirX,
    dirZ,
    headingY,
    rollDist,
    climbDist,
    climbAlt,
    bankSign,
  };
}

const DISABLED_DEPARTURE: DepartureRunwaySpec = {
  enabled: false,
  startX: 0,
  startY: 0,
  startZ: 0,
  dirX: 0,
  dirZ: -1,
  headingY: 0,
  rollDist: 38,
  climbDist: 140,
  climbAlt: 36,
  bankSign: -1,
};

const SCENARIO_PROFILES: Record<string, ScenarioTrafficProfile> = {
  // Flagship Tokyo Haneda International (Terminal 3 + Elevated Marine-Piling Bay D-Runway 05 at y=+0.315!)
  hnd: {
    gateLiveries: ['ana', 'jal', 'skyteam', 'british'],
    taxiLivery: 'ana',
    departLivery: 'jal',
    departure: makeDepartureSpec(-27.25, 0.315, -43.69, 25.25, -56.31, 43.0, 162, 40, -1),
    isPbh: false,
    busStyle: 'hnd',
    taxiColors: ['#111827', '#f59e0b'], // Authentic Tokyo JPN Taxi deep-indigo & classic saffron taxi
    taxiRoofGlow: '#fde047',
  },
  // London Heathrow (Dual parallel 27L at x=+46 + iconic crimson 2-story London double-decker & Black Cabs!)
  lhr: {
    gateLiveries: ['british', 'skyteam', 'british', 'ana'],
    taxiLivery: 'british',
    departLivery: 'skyteam',
    departure: makeDepartureSpec(46, 0.025, 23, 46, -32, 43.0, 165, 40, -1),
    isPbh: false,
    busStyle: 'lhr',
    taxiColors: ['#18181b', '#1f2937'], // Iconic London Black Cabs
    taxiRoofGlow: '#fb923c',
  },
  // Montréal-Trudeau (Crossing crosswind runway 10/28 clear of primary glideslope)
  yul: {
    gateLiveries: ['skyteam', 'jal', 'british', 'nordic'],
    taxiLivery: 'skyteam',
    departLivery: 'nordic',
    departure: makeDepartureSpec(-29.44, 0.032, -28.54, 23.44, -39.46, 43.0, 160, 38, 1),
    isPbh: false,
    busStyle: 'standard',
    taxiColors: ['#facc15', '#38bdf8'],
    taxiRoofGlow: '#fef08a',
  },
  // Oslo Gardermoen (Dual parallel 19L at x=+46)
  osl: {
    gateLiveries: ['nordic', 'skyteam', 'nordic', 'british'],
    taxiLivery: 'nordic',
    departLivery: 'skyteam',
    departure: makeDepartureSpec(46, 0.025, 23, 46, -32, 43.0, 165, 39, -1),
    isPbh: false,
    busStyle: 'standard',
    taxiColors: ['#e2e8f0', '#facc15'],
    taxiRoofGlow: '#fef08a',
  },
  // Reykjavík Keflavík (Crossing crosswind runway 10/28)
  kef: {
    gateLiveries: ['nordic', 'skyteam', 'british', 'nordic'],
    taxiLivery: 'nordic',
    departLivery: 'skyteam',
    departure: makeDepartureSpec(-29.44, 0.032, -28.54, 23.44, -39.46, 43.0, 160, 38, 1),
    isPbh: false,
    busStyle: 'standard',
    taxiColors: ['#38bdf8', '#facc15'],
    taxiRoofGlow: '#bae6fd',
  },
  // Paro, Bhutan (Single valley runway — no secondary departure, 2 open-apron regional jets + airstairs!)
  pbh: {
    gateLiveries: ['bhutan', 'jal', 'bhutan', 'skyteam'],
    taxiLivery: 'bhutan',
    departLivery: 'bhutan',
    departure: DISABLED_DEPARTURE,
    isPbh: true,
    busStyle: 'standard',
    taxiColors: ['#f59e0b', '#e2e8f0'],
    taxiRoofGlow: '#fde68a',
  },
};

interface TemplateMeshSpec {
  name: string;
  geo: THREE.BufferGeometry;
  pos: THREE.Vector3;
  rot: THREE.Euler;
  scale: THREE.Vector3;
}

interface BuiltAirliner {
  group: THREE.Group;
  tailMesh: THREE.Mesh | null;
  wingletMesh: THREE.Mesh | null;
  engineMeshes: THREE.Mesh[];
  cheatTopMeshes: THREE.Mesh[];
  cheatBottomMeshes: THREE.Mesh[];
  beacons: THREE.Sprite[];
  strobes: THREE.Sprite[];
  landingLights: THREE.Sprite[];
  landingBeams: THREE.Mesh[];
  groundPools: THREE.Mesh[];
  contrails: THREE.Mesh[];
  fadeMaterials: THREE.Material[];
  baseOpacities: number[];
  baseTransparent: boolean[];
  phase: number;
}

interface CurbsideVehicle {
  group: THREE.Group;
  x: number;
  zStart: number;
  zEnd: number;
  stopZ: number;
  cycleSec: number;
  phaseOffset: number;
  brakeLights: THREE.MeshBasicMaterial[];
  fadeMaterials: THREE.Material[];
  baseOpacities: number[];
}

interface PingPongVehicle {
  group: THREE.Group;
  x: number;
  zStart: number;
  zEnd: number;
  cycleSec: number;
  phaseOffset: number;
}

interface AnimatedMarshaller {
  root: THREE.Group;
  torso: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  wandGlowL: THREE.Sprite;
  wandGlowR: THREE.Sprite;
  phase: number;
}

interface AnimatedWalker {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  baseY: number;
  speed: number;
  phase: number;
  strideFreq: number;
}

// Local Y offset from airliner CAD origin down to tire bottom so grounded jets sit flush on y = 0
const AIRLINER_GEAR_BOTTOM_Y = 1.38;
const GATE_JET_SCALE = 0.54;
const TAXI_JET_SCALE = 0.54;
const DEPART_JET_SCALE = 0.58;
const PBH_JET_SCALE = 0.46;

// Exact Gate G1-G4 centers matching worldEnv.ts jetbridges, red ICAO gate boxes (gz ± 2.9) & nose T-stop bar (x = +17.4)!
const GATE_Z_SLOTS: readonly [number, number, number, number] = [-17.6, -10.4, -3.2, 4.0];
const GATE_CENTER_X = 15.0; // nose at +17.39 right on T-bar (clears terminal rotunda at +17.61), tail at +12.38 (clears apron road!)

export function createAirportTraffic(options: {
  baseUrl: string;
  aircraftSkinTex: THREE.Texture;
}): AirportTrafficController {
  const normalizedBase = options.baseUrl
    ? options.baseUrl.endsWith('/')
      ? options.baseUrl
      : `${options.baseUrl}/`
    : '/';

  const root = new THREE.Group();
  root.name = 'AirportTrafficRoot';

  const hubAircraftGroup = new THREE.Group();
  hubAircraftGroup.name = 'HubAircraftFleet';
  const pbhAircraftGroup = new THREE.Group();
  pbhAircraftGroup.name = 'PbhApronFleet';
  pbhAircraftGroup.visible = false;

  const vehiclesGroup = new THREE.Group();
  vehiclesGroup.name = 'AirportGroundVehicles';
  const crewGroup = new THREE.Group();
  crewGroup.name = 'AirportGroundCrew';

  root.add(hubAircraftGroup, pbhAircraftGroup, vehiclesGroup, crewGroup);

  // Resource tracking for leak-free dispose() (never disposes caller's aircraftSkinTex)
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return t;
  };

  // --- Procedural High-Craft Textures (lightweight, crisp, zero external 404s) ---
  const createRadialGlowTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.32)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.08)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const createWetPoolTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 128, 4, 64, 128, 118);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.92)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.48)');
    grad.addColorStop(0.68, 'rgba(255,255,255,0.14)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.save();
    ctx.translate(64, 128);
    ctx.scale(0.54, 1.0);
    ctx.translate(-64, -128);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 256);
    ctx.restore();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const createLightConeTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, 'rgba(255, 252, 236, 0.85)');
    grad.addColorStop(0.2, 'rgba(254, 243, 199, 0.44)');
    grad.addColorStop(0.62, 'rgba(254, 243, 199, 0.12)');
    grad.addColorStop(1.0, 'rgba(254, 243, 199, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const createCabinWindowStripTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 32);
    const count = 24;
    for (let i = 0; i < count; i++) {
      // Leave tiny emergency-exit gap mid-cabin for realism
      if (i === 11) continue;
      const x = 10 + i * 20.6;
      const warmShift = (i * 37) % 10;
      const lum = warmShift > 7 ? 0.65 : 1.0;
      ctx.fillStyle = `rgba(255, ${Math.round(226 * lum)}, ${Math.round(150 * lum)}, ${0.95 * lum})`;
      ctx.beginPath();
      ctx.roundRect(x, 6, 11.5, 19, 4.5);
      ctx.fill();
      // Crisp bright inner core
      ctx.fillStyle = `rgba(255, 248, 220, ${0.75 * lum})`;
      ctx.beginPath();
      ctx.roundRect(x + 2.2, 9, 7.1, 12, 3);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const createTailLiveryTexture = (palette: LiveryPalette): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    // Base coat
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, 256, 256);

    if (palette.id === 'ana') {
      // Iconic ANA deep-navy + sweeping Triton blue diagonal wave & crisp white slash
      ctx.fillStyle = '#0078d4';
      ctx.beginPath();
      ctx.moveTo(0, 256);
      ctx.lineTo(155, 0);
      ctx.lineTo(256, 0);
      ctx.lineTo(140, 256);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(118, 256);
      ctx.lineTo(222, 26);
      ctx.lineTo(240, 26);
      ctx.lineTo(140, 256);
      ctx.closePath();
      ctx.fill();

      // Subtle bold stylized wing emblem
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('ANA', 66, 146);
    } else if (palette.id === 'jal') {
      // Iconic JAL pearl-white tail with bold crimson Tsurumaru crane-circle crest
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 256, 256);

      ctx.strokeStyle = '#d91b24';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.arc(138, 128, 66, 0, Math.PI * 2);
      ctx.stroke();

      // Stylized crane wing silhouette inside circle
      ctx.fillStyle = '#d91b24';
      ctx.beginPath();
      ctx.moveTo(92, 132);
      ctx.quadraticCurveTo(138, 86, 184, 124);
      ctx.quadraticCurveTo(144, 124, 136, 166);
      ctx.quadraticCurveTo(124, 134, 92, 132);
      ctx.fill();
    } else if (palette.id === 'british') {
      // Flowing British navy + crimson + pearl-white Speedmarque ribbon
      ctx.fillStyle = '#10244a';
      ctx.fillRect(0, 0, 256, 256);

      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.moveTo(0, 175);
      ctx.bezierCurveTo(85, 110, 170, 140, 256, 58);
      ctx.lineTo(256, 126);
      ctx.bezierCurveTo(165, 198, 90, 172, 0, 232);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(0, 152);
      ctx.bezierCurveTo(88, 92, 170, 118, 256, 38);
      ctx.lineTo(256, 62);
      ctx.bezierCurveTo(170, 140, 88, 112, 0, 176);
      ctx.closePath();
      ctx.fill();
    } else if (palette.id === 'nordic') {
      // Crisp Nordic red upper fin + slate base + angled white Nordic chevron
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(0, 0, 256, 185);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 185, 256, 71);
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(0, 162);
      ctx.lineTo(256, 118);
      ctx.lineTo(256, 156);
      ctx.lineTo(0, 200);
      ctx.closePath();
      ctx.fill();
    } else if (palette.id === 'bhutan') {
      // Drukair Bhutan saffron-orange + golden sun crest + crimson wave
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, '#f59e0b');
      grad.addColorStop(0.55, '#ea580c');
      grad.addColorStop(1, '#991b1b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(136, 116, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(26, 205);
      ctx.bezierCurveTo(96, 168, 152, 198, 232, 146);
      ctx.stroke();
    } else {
      // Sky Team cobalt & amber dual diagonal ribbons + twin-wing crest
      const grad = ctx.createLinearGradient(0, 0, 256, 256);
      grad.addColorStop(0, '#0284c7');
      grad.addColorStop(1, '#0c274d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(0, 200);
      ctx.bezierCurveTo(95, 130, 165, 140, 256, 62);
      ctx.lineTo(256, 114);
      ctx.bezierCurveTo(165, 188, 95, 178, 0, 245);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(25, 165);
      ctx.bezierCurveTo(105, 108, 168, 112, 244, 42);
      ctx.lineTo(244, 58);
      ctx.bezierCurveTo(168, 128, 105, 124, 25, 182);
      ctx.closePath();
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return trackTex(tex);
  };

  const createFollowMeSignTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0b0f17';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 250, 58);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 31px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FOLLOW ME', 128, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return trackTex(tex);
  };

  const createCheckerStripeTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#111827';
      ctx.fillRect(i * 16, 0, 16, 16);
      ctx.fillStyle = i % 2 === 0 ? '#111827' : '#facc15';
      ctx.fillRect(i * 16, 16, 16, 16);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return trackTex(tex);
  };

  const glowSpriteTex = createRadialGlowTexture();
  const wetPoolTex = createWetPoolTexture();
  const lightConeTex = createLightConeTexture();
  const cabinWinTex = createCabinWindowStripTexture();
  const followMeSignTex = createFollowMeSignTexture();
  const checkerStripeTex = createCheckerStripeTexture();

  // Pre-build tail livery textures once (6 tiny 256x256 CanvasTextures)
  const tailTextures: Record<LiveryId, THREE.CanvasTexture> = {
    skyteam: createTailLiveryTexture(LIVERY_PALETTES.skyteam),
    ana: createTailLiveryTexture(LIVERY_PALETTES.ana),
    jal: createTailLiveryTexture(LIVERY_PALETTES.jal),
    british: createTailLiveryTexture(LIVERY_PALETTES.british),
    nordic: createTailLiveryTexture(LIVERY_PALETTES.nordic),
    bhutan: createTailLiveryTexture(LIVERY_PALETTES.bhutan),
  };

  // Helper factories
  const makeGlowSprite = (color: string, scale: number, hdrBoost = 2.1): THREE.Sprite => {
    const mat = trackMat(
      new THREE.SpriteMaterial({
        map: glowSpriteTex,
        color: new THREE.Color(color).multiplyScalar(hdrBoost),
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
  };

  const makeWetPool = (width: number, length: number, color: string, opacity: number): THREE.Mesh => {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: wetPoolTex,
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(width, length)), mat);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };

  // --- Shared Aircraft Materials (reused across parked airliners for minimal draw overhead) ---
  const sharedFuseMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: options.aircraftSkinTex,
      color: '#f3f7fc',
      emissive: '#1e293b',
      emissiveIntensity: 0.28,
      roughness: 0.24,
      metalness: 0.24,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.4,
    })
  );
  const sharedWingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: options.aircraftSkinTex,
      color: '#dce5f0',
      emissive: '#172030',
      emissiveIntensity: 0.22,
      roughness: 0.3,
      metalness: 0.36,
      clearcoat: 0.56,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.3,
    })
  );
  const sharedBellyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: options.aircraftSkinTex,
      color: '#b4c2d4',
      roughness: 0.36,
      metalness: 0.4,
    })
  );
  const sharedCockpitGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#071324',
      emissive: '#1d406b',
      emissiveIntensity: 0.45,
      roughness: 0.06,
      metalness: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    })
  );
  const sharedGearStrutMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.28, metalness: 0.85 })
  );
  const sharedTireMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#11161f', roughness: 0.9, metalness: 0.08 })
  );
  const sharedEngineLipMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.18, metalness: 0.9 })
  );
  const sharedEngineFanMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.75 })
  );
  const sharedCabinWinMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: cabinWinTex,
      transparent: true,
      opacity: 0.96,
      toneMapped: false,
      depthWrite: false,
    })
  );
  const sharedCockpitGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#fde68a', transparent: true, opacity: 0.38, toneMapped: false })
  );

  // Reusable livery material bundles for parked jets (swapped instantaneously on setScenario)
  interface LiveryMaterials {
    tail: THREE.MeshStandardMaterial;
    winglet: THREE.MeshPhysicalMaterial;
    cowling: THREE.MeshPhysicalMaterial;
    cheatTop: THREE.MeshStandardMaterial;
    cheatBottom: THREE.MeshStandardMaterial;
  }

  const createLiveryMaterialBundle = (liveryId: LiveryId): LiveryMaterials => {
    const pal = LIVERY_PALETTES[liveryId];
    return {
      tail: trackMat(
        new THREE.MeshStandardMaterial({
          map: tailTextures[liveryId],
          emissiveMap: tailTextures[liveryId],
          emissive: '#dbeafe',
          emissiveIntensity: 0.48,
          roughness: 0.28,
          metalness: 0.22,
        })
      ),
      winglet: trackMat(
        new THREE.MeshPhysicalMaterial({
          color: pal.winglet,
          emissive: pal.winglet,
          emissiveIntensity: 0.26,
          roughness: 0.25,
          metalness: 0.26,
          clearcoat: 0.75,
        })
      ),
      cowling: trackMat(
        new THREE.MeshPhysicalMaterial({
          map: options.aircraftSkinTex,
          color: pal.cowling,
          roughness: 0.3,
          metalness: 0.34,
          clearcoat: 0.55,
        })
      ),
      cheatTop: trackMat(
        new THREE.MeshStandardMaterial({
          color: pal.cheatTop,
          emissive: pal.cheatTop,
          emissiveIntensity: 0.22,
          roughness: 0.3,
          metalness: 0.25,
        })
      ),
      cheatBottom: trackMat(
        new THREE.MeshStandardMaterial({
          color: pal.cheatBottom,
          emissive: pal.cheatBottom,
          emissiveIntensity: 0.18,
          roughness: 0.32,
          metalness: 0.22,
        })
      ),
    };
  };

  const liveryBundles: Record<LiveryId, LiveryMaterials> = {
    skyteam: createLiveryMaterialBundle('skyteam'),
    ana: createLiveryMaterialBundle('ana'),
    jal: createLiveryMaterialBundle('jal'),
    british: createLiveryMaterialBundle('british'),
    nordic: createLiveryMaterialBundle('nordic'),
    bhutan: createLiveryMaterialBundle('bhutan'),
  };

  // Shared landing gear & detail geometries for all airliners
  const noseStrutGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.78, 8));
  const mainStrutGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.085, 0.88, 8));
  const noseWheelGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 10));
  noseWheelGeo.rotateZ(Math.PI / 2);
  const mainWheelGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.13, 10));
  mainWheelGeo.rotateZ(Math.PI / 2);
  const gearDoorGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.38, 0.42));
  const engLipGeo = trackGeo(new THREE.TorusGeometry(0.41, 0.045, 8, 16));
  const engFanGeo = trackGeo(new THREE.CircleGeometry(0.37, 14));
  const winStripGeo = trackGeo(new THREE.PlaneGeometry(5.1, 0.14));
  const cheatTopGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.065, 5.4));
  const cheatBotGeo = trackGeo(new THREE.BoxGeometry(0.02, 0.042, 5.1));
  const cockpitGlowGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.16, 0.24));

  // Volumetric nose taxi beam cone geometry (apex at origin pointing toward -Z!)
  const taxiConeGeo = trackGeo(new THREE.ConeGeometry(1.65, 9.4, 16, 1, true));
  taxiConeGeo.translate(0, -4.7, 0);
  taxiConeGeo.rotateX(Math.PI / 2); // apex at (0,0,0), wide base at (0,0,-9.4)

  const landingBeamGeo = trackGeo(new THREE.ConeGeometry(1.15, 7.8, 12, 1, true));
  landingBeamGeo.translate(0, -3.9, 0);
  landingBeamGeo.rotateX(Math.PI / 2);

  const contrailGeo = trackGeo(new THREE.PlaneGeometry(0.14, 5.6));
  contrailGeo.rotateX(-Math.PI / 2);

  // State holders for aircraft
  const parkedGateJets: BuiltAirliner[] = [];
  const pbhApronJets: BuiltAirliner[] = [];
  let taxiJet: BuiltAirliner | null = null;
  let departingJet: BuiltAirliner | null = null;
  const allBeacons: Array<{ sprite: THREE.Sprite; phase: number; baseScale: number }> = [];
  const allStrobes: Array<{ sprite: THREE.Sprite; phase: number; baseScale: number; activeOnlyMoving: boolean }> = [];

  // Dedicated mutable materials for taxiing & departing jets (so smooth opacity fade never affects parked jets!)
  let taxiLiveryMats: LiveryMaterials | null = null;
  let departLiveryMats: LiveryMaterials | null = null;

  const applyLiveryToDedicatedBundle = (bundle: LiveryMaterials, liveryId: LiveryId): void => {
    const pal = LIVERY_PALETTES[liveryId];
    bundle.tail.map = tailTextures[liveryId];
    bundle.tail.emissiveMap = tailTextures[liveryId];
    bundle.tail.needsUpdate = true;
    bundle.winglet.color.set(pal.winglet);
    bundle.winglet.emissive.set(pal.winglet);
    bundle.cowling.color.set(pal.cowling);
    bundle.cheatTop.color.set(pal.cheatTop);
    bundle.cheatTop.emissive.set(pal.cheatTop);
    bundle.cheatBottom.color.set(pal.cheatBottom);
    bundle.cheatBottom.emissive.set(pal.cheatBottom);
  };

  const applyLiveryToParkedJet = (jet: BuiltAirliner, liveryId: LiveryId): void => {
    const bundle = liveryBundles[liveryId];
    if (jet.tailMesh) jet.tailMesh.material = bundle.tail;
    if (jet.wingletMesh) jet.wingletMesh.material = bundle.winglet;
    for (let i = 0; i < jet.engineMeshes.length; i++) {
      jet.engineMeshes[i].material = bundle.cowling;
    }
    for (let i = 0; i < jet.cheatTopMeshes.length; i++) {
      jet.cheatTopMeshes[i].material = bundle.cheatTop;
    }
    for (let i = 0; i < jet.cheatBottomMeshes.length; i++) {
      jet.cheatBottomMeshes[i].material = bundle.cheatBottom;
    }
  };

  const setGroupAlpha = (
    materials: THREE.Material[],
    baseOpacities: number[],
    baseTransparent: boolean[],
    alpha: number
  ): void => {
    const clamped = Math.max(0, Math.min(1, alpha));
    const fading = clamped < 0.992;
    for (let i = 0; i < materials.length; i++) {
      const m = materials[i];
      const base = baseOpacities[i];
      const shouldBeTransparent = baseTransparent[i] || fading;
      if (m.transparent !== shouldBeTransparent) {
        m.transparent = shouldBeTransparent;
        m.needsUpdate = true;
      }
      m.opacity = base * clamped;
    }
  };

  // Build one airliner from the single loaded CAD template
  const buildAirlinerFromTemplate = (
    templateMeshes: TemplateMeshSpec[],
    liveryId: LiveryId,
    scale: number,
    cfg: {
      dedicatedFadeMats?: boolean;
      withTaxiCone?: boolean;
      withLandingLights?: boolean;
      withStrobes?: boolean;
      withContrails?: boolean;
      withUnderGlow?: boolean;
      phase: number;
    }
  ): { jet: BuiltAirliner; dedicatedBundle?: LiveryMaterials } => {
    const group = new THREE.Group();
    group.scale.setScalar(scale);

    const fadeMaterials: THREE.Material[] = [];
    const baseOpacities: number[] = [];
    const baseTransparent: boolean[] = [];
    const registerFadeMat = (m: THREE.Material): THREE.Material => {
      fadeMaterials.push(m);
      baseOpacities.push(m.opacity);
      baseTransparent.push(m.transparent);
      return m;
    };

    const dedicated = cfg.dedicatedFadeMats === true;
    const bundle = dedicated ? createLiveryMaterialBundle(liveryId) : liveryBundles[liveryId];

    const fuseMat = dedicated ? trackMat(sharedFuseMat.clone()) : sharedFuseMat;
    const wingMat = dedicated ? trackMat(sharedWingMat.clone()) : sharedWingMat;
    const bellyMat = dedicated ? trackMat(sharedBellyMat.clone()) : sharedBellyMat;
    const glassMat = dedicated ? trackMat(sharedCockpitGlassMat.clone()) : sharedCockpitGlassMat;
    const strutMat = dedicated ? trackMat(sharedGearStrutMat.clone()) : sharedGearStrutMat;
    const tireMat = dedicated ? trackMat(sharedTireMat.clone()) : sharedTireMat;
    const lipMat = dedicated ? trackMat(sharedEngineLipMat.clone()) : sharedEngineLipMat;
    const fanMat = dedicated ? trackMat(sharedEngineFanMat.clone()) : sharedEngineFanMat;
    const winMat = dedicated ? trackMat(sharedCabinWinMat.clone()) : sharedCabinWinMat;
    const cGlowMat = dedicated ? trackMat(sharedCockpitGlowMat.clone()) : sharedCockpitGlowMat;

    if (dedicated) {
      registerFadeMat(fuseMat);
      registerFadeMat(wingMat);
      registerFadeMat(bellyMat);
      registerFadeMat(glassMat);
      registerFadeMat(strutMat);
      registerFadeMat(tireMat);
      registerFadeMat(lipMat);
      registerFadeMat(fanMat);
      registerFadeMat(winMat);
      registerFadeMat(cGlowMat);
      registerFadeMat(bundle.tail);
      registerFadeMat(bundle.winglet);
      registerFadeMat(bundle.cowling);
      registerFadeMat(bundle.cheatTop);
      registerFadeMat(bundle.cheatBottom);
    }

    let tailMesh: THREE.Mesh | null = null;
    let wingletMesh: THREE.Mesh | null = null;
    const engineMeshes: THREE.Mesh[] = [];

    for (let i = 0; i < templateMeshes.length; i++) {
      const tm = templateMeshes[i];
      let mat: THREE.Material = wingMat;
      if (tm.name.includes('Fuselage')) mat = fuseMat;
      else if (tm.name.includes('Windshield')) mat = glassMat;
      else if (tm.name.includes('Belly')) mat = bellyMat;
      else if (tm.name.includes('TailFin')) mat = bundle.tail;
      else if (tm.name.includes('Winglet')) mat = bundle.winglet;
      else if (tm.name.includes('Engine')) mat = bundle.cowling;

      const mesh = new THREE.Mesh(tm.geo, mat);
      mesh.position.copy(tm.pos);
      mesh.rotation.copy(tm.rot);
      mesh.scale.copy(tm.scale);
      group.add(mesh);

      if (tm.name.includes('TailFin')) tailMesh = mesh;
      else if (tm.name.includes('Winglet')) wingletMesh = mesh;
      else if (tm.name.includes('Engine')) engineMeshes.push(mesh);
    }

    // Engine chrome intake lips & dark fan blades (EngineLeft/Right centered around x=±1.88, y=-0.52, z=-1.16)
    for (const side of [-1, 1] as const) {
      const lip = new THREE.Mesh(engLipGeo, lipMat);
      lip.position.set(side * 1.88, -0.52, -1.16);
      const fan = new THREE.Mesh(engFanGeo, fanMat);
      fan.position.set(side * 1.88, -0.52, -1.04);
      fan.rotation.y = Math.PI;
      group.add(lip, fan);
    }

    // Crisp individual glowing passenger cabin windows + dual airline cheatline stripes along fuselage flanks
    const cheatTopMeshes: THREE.Mesh[] = [];
    const cheatBottomMeshes: THREE.Mesh[] = [];
    for (const side of [-1, 1] as const) {
      const winPlane = new THREE.Mesh(winStripGeo, winMat);
      winPlane.position.set(side * 0.628, 0.13, 0.05);
      winPlane.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(winPlane);

      const topStripe = new THREE.Mesh(cheatTopGeo, bundle.cheatTop);
      topStripe.position.set(side * 0.622, -0.01, 0.08);
      const botStripe = new THREE.Mesh(cheatBotGeo, bundle.cheatBottom);
      botStripe.position.set(side * 0.618, -0.09, 0.12);
      group.add(topStripe, botStripe);
      cheatTopMeshes.push(topStripe);
      cheatBottomMeshes.push(botStripe);
    }

    // Subtle warm cockpit interior glow behind windshield
    const cockpitGlow = new THREE.Mesh(cockpitGlowGeo, cGlowMat);
    cockpitGlow.position.set(0, 0.25, -3.52);
    group.add(cockpitGlow);

    // Realistic 3-strut landing gear (bottom of tires strictly at local y = -AIRLINER_GEAR_BOTTOM_Y = -1.38!)
    // Nose gear
    const noseStrut = new THREE.Mesh(noseStrutGeo, strutMat);
    noseStrut.position.set(0, -0.84, -2.72);
    const noseTireL = new THREE.Mesh(noseWheelGeo, tireMat);
    noseTireL.position.set(-0.09, -1.22, -2.72);
    const noseTireR = new THREE.Mesh(noseWheelGeo, tireMat);
    noseTireR.position.set(0.09, -1.22, -2.72);
    const noseDoor = new THREE.Mesh(gearDoorGeo, fuseMat);
    noseDoor.position.set(0.14, -0.78, -2.62);
    group.add(noseStrut, noseTireL, noseTireR, noseDoor);

    // Main left & right bogies
    for (const side of [-1, 1] as const) {
      const mx = side * 1.12;
      const mStrut = new THREE.Mesh(mainStrutGeo, strutMat);
      mStrut.position.set(mx, -0.76, 0.42);
      const tireOut = new THREE.Mesh(mainWheelGeo, tireMat);
      tireOut.position.set(mx + side * 0.14, -1.16, 0.42);
      const tireIn = new THREE.Mesh(mainWheelGeo, tireMat);
      tireIn.position.set(mx - side * 0.14, -1.16, 0.42);
      const mDoor = new THREE.Mesh(gearDoorGeo, fuseMat);
      mDoor.position.set(mx + side * 0.22, -0.66, 0.42);
      group.add(mStrut, tireOut, tireIn, mDoor);
    }

    // Aviation navigation lights (port red, starboard green, tail white)
    const navL = makeGlowSprite('#ef4444', 0.92, 2.25);
    navL.position.set(-5.16, 0.26, 0.94);
    const navR = makeGlowSprite('#22c55e', 0.92, 2.25);
    navR.position.set(5.16, 0.26, 0.94);
    const tailNav = makeGlowSprite('#f8fafc', 0.68, 1.85);
    tailNav.position.set(0, 0.28, 4.92);
    group.add(navL, navR, tailNav);
    if (dedicated) {
      registerFadeMat(navL.material);
      registerFadeMat(navR.material);
      registerFadeMat(tailNav.material);
    }

    // Top dorsal + belly red anti-collision beacons
    const topBeacon = makeGlowSprite('#ff3b30', 1.38, 2.6);
    topBeacon.position.set(0, 0.74, -0.35);
    const botBeacon = makeGlowSprite('#ff3b30', 1.1, 2.3);
    botBeacon.position.set(0, -0.74, 0.45);
    group.add(topBeacon, botBeacon);
    const beacons = [topBeacon, botBeacon];
    allBeacons.push({ sprite: topBeacon, phase: cfg.phase, baseScale: 1.38 });
    allBeacons.push({ sprite: botBeacon, phase: cfg.phase + 0.18, baseScale: 1.08 });

    // Wingtip double-flash white strobes (optional for active moving jets)
    const strobes: THREE.Sprite[] = [];
    if (cfg.withStrobes) {
      const strobeL = makeGlowSprite('#ffffff', 1.5, 3.0);
      strobeL.position.set(-5.22, 0.36, 1.08);
      const strobeR = makeGlowSprite('#ffffff', 1.5, 3.0);
      strobeR.position.set(5.22, 0.36, 1.08);
      group.add(strobeL, strobeR);
      strobes.push(strobeL, strobeR);
      allStrobes.push({ sprite: strobeL, phase: cfg.phase, baseScale: 1.55, activeOnlyMoving: true });
      allStrobes.push({ sprite: strobeR, phase: cfg.phase, baseScale: 1.55, activeOnlyMoving: true });
    }

    // Warm ground glow pool underneath parked jets so they nest naturally onto wet tarmac
    const groundPools: THREE.Mesh[] = [];
    if (cfg.withUnderGlow) {
      const underPool = makeWetPool(4.2, 7.2, '#fde68a', 0.16);
      underPool.position.set(0, -AIRLINER_GEAR_BOTTOM_Y + 0.04, 0.1);
      group.add(underPool);
      groundPools.push(underPool);
    }

    // Nosewheel warm taxi headlight cone + wet-tarmac puddle reflection
    const landingLights: THREE.Sprite[] = [];
    const landingBeams: THREE.Mesh[] = [];
    if (cfg.withTaxiCone) {
      const taxiLamp = makeGlowSprite('#fffbeb', 1.35, 2.5);
      taxiLamp.position.set(0, -0.96, -2.92);
      group.add(taxiLamp);
      landingLights.push(taxiLamp);

      const coneMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: lightConeTex,
          color: '#fef3c7',
          transparent: true,
          opacity: 0.34,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const cone = new THREE.Mesh(taxiConeGeo, coneMat);
      cone.position.set(0, -0.98, -2.92);
      cone.rotation.x = -0.042; // kisses wet tarmac smoothly ahead of nosewheel without dipping under ground
      group.add(cone);
      landingBeams.push(cone);

      const taxiPool = makeWetPool(3.1, 10.5, '#fef08a', 0.5);
      taxiPool.position.set(0, -AIRLINER_GEAR_BOTTOM_Y + 0.05, -7.8);
      group.add(taxiPool);
      groundPools.push(taxiPool);

      if (dedicated) {
        registerFadeMat(taxiLamp.material);
        registerFadeMat(coneMat);
        registerFadeMat(taxiPool.material as THREE.Material);
      }
    }

    // Twin wing-root landing lights + takeoff cones + runway reflection pools
    if (cfg.withLandingLights) {
      for (const side of [-1, 1] as const) {
        const lamp = makeGlowSprite('#fffbeb', 2.05, 2.9);
        lamp.position.set(side * 1.25, -0.22, -1.05);
        group.add(lamp);
        landingLights.push(lamp);

        const beamMat = trackMat(
          new THREE.MeshBasicMaterial({
            map: lightConeTex,
            color: '#fffbeb',
            transparent: true,
            opacity: 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        const beam = new THREE.Mesh(landingBeamGeo, beamMat);
        beam.position.set(side * 1.25, -0.22, -1.05);
        beam.rotation.x = -0.11;
        group.add(beam);
        landingBeams.push(beam);
      }
      const runwayPool = makeWetPool(4.6, 13.5, '#fef3c7', 0.48);
      runwayPool.position.set(0, -AIRLINER_GEAR_BOTTOM_Y + 0.05, -8.2);
      group.add(runwayPool);
      groundPools.push(runwayPool);
    }

    // Translucent aerodynamic wingtip vapor trails during climbout
    const contrails: THREE.Mesh[] = [];
    if (cfg.withContrails) {
      const vaporMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: lightConeTex,
          color: '#e0f2fe',
          transparent: true,
          opacity: 0.0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      for (const side of [-1, 1] as const) {
        const ribbon = new THREE.Mesh(contrailGeo, vaporMat);
        ribbon.position.set(side * 5.18, 0.36, 3.85);
        group.add(ribbon);
        contrails.push(ribbon);
      }
    }

    return {
      jet: {
        group,
        tailMesh,
        wingletMesh,
        engineMeshes,
        cheatTopMeshes,
        cheatBottomMeshes,
        beacons,
        strobes,
        landingLights,
        landingBeams,
        groundPools,
        contrails,
        fadeMaterials,
        baseOpacities,
        baseTransparent,
        phase: cfg.phase,
      },
      dedicatedBundle: dedicated ? bundle : undefined,
    };
  };

  // --- Static Gate Apron Micro-Props (GPU carts & PBH Mobile Boarding Airstairs) ---
  const gpuBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.36, metalness: 0.28 }));
  const gpuFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55, metalness: 0.6 }));
  const gpuBeaconMat = trackMat(new THREE.MeshBasicMaterial({ color: '#f59e0b', toneMapped: false }));
  const stairMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.42, metalness: 0.42 }));
  const stairAccentMat = trackMat(new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4, metalness: 0.3 }));

  const buildGpuCart = (x: number, z: number, rotY: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, 0.02, z);
    g.rotation.y = rotY;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.34, 0.72)), gpuBodyMat);
    body.position.y = 0.25;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.08, 0.78)), gpuFrameMat);
    base.position.y = 0.09;
    const lamp = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.045, 6, 6)), gpuBeaconMat);
    lamp.position.set(0, 0.46, 0.18);
    g.add(base, body, lamp);
    return g;
  };

  // Compact Ground Power Units parked beside Gate 1 & Gate 3 nosegear (inside red safety box, clear of terminal!)
  hubAircraftGroup.add(buildGpuCart(17.1, -15.6, 0.35));
  hubAircraftGroup.add(buildGpuCart(17.1, -1.2, -0.25));

  // Detailed stepped Mobile Boarding Airstairs for PBH Paro open walk-on Dzong tarmac!
  const buildBoardingAirstairs = (x: number, z: number, rotY: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, 0.02, z);
    g.rotation.y = rotY;
    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.14, 1.65)), gpuFrameMat);
    chassis.position.y = 0.14;
    g.add(chassis);

    const stepGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.08, 0.2));
    for (let s = 0; s < 6; s++) {
      const step = new THREE.Mesh(stepGeo, stairMetalMat);
      step.position.set(0, 0.24 + s * 0.11, 0.56 - s * 0.21);
      g.add(step);
    }
    const platform = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.1, 0.42)), stairMetalMat);
    platform.position.set(0, 0.88, -0.68);
    g.add(platform);

    // Side safety rails with airline accent stripes
    const railGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.26, 1.48));
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(railGeo, stairAccentMat);
      rail.position.set(side * 0.25, 0.68, -0.02);
      rail.rotation.x = 0.46;
      g.add(rail);
    }
    return g;
  };

  // --- Load Sculta CAD airliner-hull.glb ONCE & Clone All Airport Airliners ---
  let disposed = false;
  let activeScenarioId = 'hnd';
  let activeProfile: ScenarioTrafficProfile = SCENARIO_PROFILES.hnd;

  const syncFleetLiveries = (): void => {
    const prof = activeProfile;
    hubAircraftGroup.visible = !prof.isPbh;
    pbhAircraftGroup.visible = prof.isPbh;

    for (let i = 0; i < parkedGateJets.length; i++) {
      applyLiveryToParkedJet(parkedGateJets[i], prof.gateLiveries[i % 4]);
    }
    if (taxiLiveryMats) {
      applyLiveryToDedicatedBundle(taxiLiveryMats, prof.taxiLivery);
    }
    if (departLiveryMats) {
      applyLiveryToDedicatedBundle(departLiveryMats, prof.departLivery);
    }
    if (departingJet) {
      departingJet.group.visible = !prof.isPbh && prof.departure.enabled;
    }
  };

  const loader = new GLTFLoader();
  loader.load(
    `${normalizedBase}models/airliner-hull.glb`,
    (gltf) => {
      if (disposed) {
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

      const templateMeshes: TemplateMeshSpec[] = [];
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const m = obj as THREE.Mesh;
        const name = m.name || obj.parent?.name || '';

        // Project clean planar side UVs on TailFin once so every airline tail logo maps razor-sharp
        if (name.includes('TailFin')) {
          const posAttr = m.geometry.attributes.position;
          if (posAttr) {
            const uvs = new Float32Array(posAttr.count * 2);
            for (let i = 0; i < posAttr.count; i++) {
              const u = THREE.MathUtils.clamp((posAttr.getZ(i) - 2.79) / 2.25, 0, 1);
              const v = THREE.MathUtils.clamp((posAttr.getY(i) - 0.33) / 2.01, 0, 1);
              uvs[i * 2] = u;
              uvs[i * 2 + 1] = v;
            }
            m.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
          }
        }

        // Track each GPU BufferGeometry ONCE (all cloned airliners share these geometries!)
        ownedGeometries.push(m.geometry);
        templateMeshes.push({
          name,
          geo: m.geometry,
          pos: m.position.clone(),
          rot: m.rotation.clone(),
          scale: m.scale.clone(),
        });

        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      });

      // 1. 4 Parked Gate Airliners docked nose-in at Terminal Gates G1-G4 (x=+16.4, nose at +18.88, tail at +13.68!)
      for (let i = 0; i < GATE_Z_SLOTS.length; i++) {
        const livery = activeProfile.gateLiveries[i];
        const { jet } = buildAirlinerFromTemplate(templateMeshes, livery, GATE_JET_SCALE, {
          withUnderGlow: true,
          phase: i * 1.65 + 0.3,
        });
        jet.group.position.set(GATE_CENTER_X, AIRLINER_GEAR_BOTTOM_Y * GATE_JET_SCALE, GATE_Z_SLOTS[i]);
        jet.group.rotation.y = -Math.PI / 2; // Nose pointing +X into terminal jetbridges!
        hubAircraftGroup.add(jet.group);
        parkedGateJets.push(jet);
      }

      // 2. 1 Live Taxiing Airliner rolling along parallel TWY A (x=+9.2), turning cleanly from north apron,
      //    shining warm nosewheel taxi cone onto wet tarmac, pausing ~3.5s at z=+20 hold-short bar!
      const taxiBuilt = buildAirlinerFromTemplate(templateMeshes, activeProfile.taxiLivery, TAXI_JET_SCALE, {
        dedicatedFadeMats: true,
        withTaxiCone: true,
        withStrobes: true,
        phase: 0.9,
      });
      taxiJet = taxiBuilt.jet;
      taxiLiveryMats = taxiBuilt.dedicatedBundle ?? null;
      taxiJet.group.rotation.order = 'YXZ';
      taxiJet.group.position.set(9.2, AIRLINER_GEAR_BOTTOM_Y * TAXI_JET_SCALE, -24.5);
      taxiJet.group.rotation.y = Math.PI;
      hubAircraftGroup.add(taxiJet.group);

      // 3. 1 Live Departing / Climbing Airliner on each multi-runway hub's exact secondary runway!
      const depBuilt = buildAirlinerFromTemplate(templateMeshes, activeProfile.departLivery, DEPART_JET_SCALE, {
        dedicatedFadeMats: true,
        withLandingLights: true,
        withStrobes: true,
        withContrails: true,
        phase: 2.7,
      });
      departingJet = depBuilt.jet;
      departLiveryMats = depBuilt.dedicatedBundle ?? null;
      departingJet.group.rotation.order = 'YXZ';
      hubAircraftGroup.add(departingJet.group);

      // 4. 2 Compact Regional Jets + Mobile Boarding Airstairs on PBH Paro open walk-on Dzong tarmac (x≈+12.5)
      const pbhConfigs: ReadonlyArray<{ x: number; z: number; rotY: number; livery: LiveryId; phase: number }> = [
        { x: 12.5, z: -11.5, rotY: -1.18, livery: 'bhutan', phase: 0.5 },
        { x: 12.7, z: -2.2, rotY: -1.92, livery: 'jal', phase: 3.1 },
      ];
      for (let i = 0; i < pbhConfigs.length; i++) {
        const pc = pbhConfigs[i];
        const { jet } = buildAirlinerFromTemplate(templateMeshes, pc.livery, PBH_JET_SCALE, {
          withUnderGlow: true,
          phase: pc.phase,
        });
        jet.group.position.set(pc.x, AIRLINER_GEAR_BOTTOM_Y * PBH_JET_SCALE, pc.z);
        jet.group.rotation.y = pc.rotY;
        pbhAircraftGroup.add(jet.group);
        pbhApronJets.push(jet);

        // Mobile boarding airstairs parked neatly at forward port cabin door
        const stairs = buildBoardingAirstairs(pc.x + 1.05, pc.z + 1.15, pc.rotY + 0.45);
        pbhAircraftGroup.add(stairs);
      }

      syncFleetLiveries();
    },
    undefined,
    () => {
      // Gracefully keep ground vehicles & crew active if GLB is unavailable
    }
  );

  // =========================================================================
  // 2. LIVING GROUND VEHICLES (Shuttle/London Bus, 2 Taxis, Follow-Me, Baggage Tug!)
  // =========================================================================
  const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 10));
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.13, 8));
  rimGeo.rotateZ(Math.PI / 2);
  const wheelRubberMat = trackMat(new THREE.MeshStandardMaterial({ color: '#11161f', roughness: 0.9 }));
  const wheelRimMat = trackMat(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 }));
  const darkTrimMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.48, metalness: 0.45 }));
  const glassDarkMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#0b1829',
      emissive: '#1e3a5f',
      emissiveIntensity: 0.28,
      roughness: 0.1,
      metalness: 0.78,
      clearcoat: 0.9,
    })
  );
  const warmCoachWinMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#fde68a', toneMapped: false })
  );
  const headlightBasicMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fffbeb', toneMapped: false }));

  const addWheelPair = (parent: THREE.Group, halfTrackX: number, z: number, radiusScale = 1): void => {
    for (const side of [-1, 1] as const) {
      const w = new THREE.Mesh(wheelGeo, wheelRubberMat);
      w.scale.setScalar(radiusScale);
      w.position.set(side * halfTrackX, 0.15 * radiusScale, z);
      const r = new THREE.Mesh(rimGeo, wheelRimMat);
      r.scale.setScalar(radiusScale);
      r.position.set(side * halfTrackX, 0.15 * radiusScale, z);
      parent.add(w, r);
    }
  };

  const curbsideVehicles: CurbsideVehicle[] = [];
  const pingPongVehicles: PingPongVehicle[] = [];

  // A. MOVING CURBSIDE AIRPORT SHUTTLE BUS (Haneda Limousine Bus on HND -> 2-Story Crimson London Double-Decker on LHR!)
  const busBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f8fafc',
      roughness: 0.28,
      metalness: 0.22,
      clearcoat: 0.65,
    })
  );
  const busStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#ea580c',
      emissiveIntensity: 0.2,
      roughness: 0.34,
    })
  );
  const busBrakeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ef4444', toneMapped: false }));
  const busDestMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fbbf24', toneMapped: false }));

  const bus = new THREE.Group();
  bus.position.set(29.2, 0.02, -6.5);
  const busChassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.16, 0.22, 3.55)), darkTrimMat);
  busChassis.position.y = 0.24;
  const busLowerBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.14, 0.94, 3.5)), busBodyMat);
  busLowerBody.position.y = 0.72;
  const busLiveryStripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.17, 0.16, 3.52)), busStripeMat);
  busLiveryStripe.position.y = 0.56;
  const busSideWins = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.36, 2.82)), warmCoachWinMat);
  busSideWins.position.set(0, 0.88, -0.05);
  const busWindshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.06, 0.44, 0.08)), glassDarkMat);
  busWindshield.position.set(0, 0.86, 1.74);
  const busDestSign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.12, 0.06)), busDestMat);
  busDestSign.position.set(0, 1.12, 1.75);
  const busRoofAc = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.14, 1.35)), darkTrimMat);
  busRoofAc.position.set(0, 1.24, -0.2);

  // Twin headlights + brake taillights + wet tarmac pools
  const busHlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.12, 0.06)), headlightBasicMat);
  busHlL.position.set(-0.38, 0.36, 1.77);
  const busHlR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.12, 0.06)), headlightBasicMat);
  busHlR.position.set(0.38, 0.36, 1.77);
  const busTlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.13, 0.06)), busBrakeMat);
  busTlL.position.set(-0.38, 0.4, -1.77);
  const busTlR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.13, 0.06)), busBrakeMat);
  busTlR.position.set(0.38, 0.4, -1.77);
  const busHeadPool = makeWetPool(1.55, 3.6, '#fef08a', 0.42);
  busHeadPool.position.set(0, 0.025, 3.35);
  const busTailPool = makeWetPool(1.3, 2.2, '#ef4444', 0.36);
  busTailPool.position.set(0, 0.025, -2.7);
  addWheelPair(bus, 0.56, 1.08, 1.05);
  addWheelPair(bus, 0.56, -1.05, 1.05);

  // Authentic 2-Story Crimson London Double-Decker Upper Deck (toggled cleanly on LHR!)
  const londonUpperDeck = new THREE.Group();
  const ddBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.14, 0.86, 3.46)), busBodyMat);
  ddBody.position.y = 1.62;
  const ddCreamBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.17, 0.12, 3.48)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.38 }))
  );
  ddCreamBand.position.y = 1.24;
  const ddWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.38, 2.95)), warmCoachWinMat);
  ddWin.position.y = 1.7;
  const ddFrontWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.04, 0.38, 0.08)), glassDarkMat);
  ddFrontWin.position.set(0, 1.7, 1.73);
  const ddRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.08, 0.1, 3.36)), busBodyMat);
  ddRoof.position.y = 2.08;
  londonUpperDeck.add(ddBody, ddCreamBand, ddWin, ddFrontWin, ddRoof);
  londonUpperDeck.visible = false;

  bus.add(
    busChassis,
    busLowerBody,
    busLiveryStripe,
    busSideWins,
    busWindshield,
    busDestSign,
    busRoofAc,
    busHlL,
    busHlR,
    busTlL,
    busTlR,
    busHeadPool,
    busTailPool,
    londonUpperDeck
  );
  vehiclesGroup.add(bus);

  curbsideVehicles.push({
    group: bus,
    x: 29.0,
    zStart: -26.5,
    zEnd: 10.5,
    stopZ: -1.4, // nose pauses cleanly right behind the south zebra crosswalk at z = +1.5!
    cycleSec: 24.0,
    phaseOffset: 0.0,
    brakeLights: [busBrakeMat],
    fadeMaterials: [busHeadPool.material as THREE.Material, busTailPool.material as THREE.Material],
    baseOpacities: [0.42, 0.36],
  });

  // B. 2 MOVING CURBSIDE TAXIS (Inner curb synchronized half-cycle away from bus + Outer lane pass-by!)
  const taxiBodyMats: THREE.MeshPhysicalMaterial[] = [];
  const taxiRoofSignMats: THREE.MeshBasicMaterial[] = [];
  const taxiConfigs: ReadonlyArray<{
    x: number;
    stopZ: number;
    cycleSec: number;
    phaseOffset: number;
  }> = [
    { x: 29.0, stopZ: -1.4, cycleSec: 24.0, phaseOffset: 0.5 }, // Exact half-cycle from bus -> 0 collision forever!
    { x: 30.6, stopZ: -18.2, cycleSec: 19.5, phaseOffset: 0.24 }, // Outer lane pausing before north crosswalk z = -16.0!
  ];

  const taxiLowerGeo = trackGeo(new THREE.BoxGeometry(0.84, 0.34, 1.88));
  const taxiCabinGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.3, 0.96));
  const taxiWinGeo = trackGeo(new THREE.BoxGeometry(0.79, 0.2, 0.82));
  const taxiRoofGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.1, 0.16));

  for (let i = 0; i < taxiConfigs.length; i++) {
    const tc = taxiConfigs[i];
    const bodyMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: activeProfile.taxiColors[i],
        roughness: 0.25,
        metalness: 0.32,
        clearcoat: 0.72,
      })
    );
    const roofSignMat = trackMat(
      new THREE.MeshBasicMaterial({ color: activeProfile.taxiRoofGlow, toneMapped: false })
    );
    const brakeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ef4444', toneMapped: false }));
    taxiBodyMats.push(bodyMat);
    taxiRoofSignMats.push(roofSignMat);

    const car = new THREE.Group();
    car.position.set(tc.x, 0.02, tc.stopZ);
    const lower = new THREE.Mesh(taxiLowerGeo, bodyMat);
    lower.position.y = 0.28;
    const cabin = new THREE.Mesh(taxiCabinGeo, bodyMat);
    cabin.position.set(0, 0.56, -0.06);
    const winBand = new THREE.Mesh(taxiWinGeo, glassDarkMat);
    winBand.position.set(0, 0.58, -0.06);
    const roofLamp = new THREE.Mesh(taxiRoofGeo, roofSignMat);
    roofLamp.position.set(0, 0.76, -0.02);

    const hlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.05)), headlightBasicMat);
    hlL.position.set(-0.27, 0.3, 0.95);
    const hlR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.05)), headlightBasicMat);
    hlR.position.set(0.27, 0.3, 0.95);
    const tlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.08, 0.05)), brakeMat);
    tlL.position.set(-0.27, 0.31, -0.95);
    const tlR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.08, 0.05)), brakeMat);
    tlR.position.set(0.27, 0.31, -0.95);

    const headPool = makeWetPool(1.1, 2.3, '#fef08a', 0.34);
    headPool.position.set(0, 0.025, 2.0);
    const tailPool = makeWetPool(0.95, 1.5, '#ef4444', 0.32);
    tailPool.position.set(0, 0.025, -1.55);

    addWheelPair(car, 0.42, 0.58, 0.85);
    addWheelPair(car, 0.42, -0.56, 0.85);

    car.add(lower, cabin, winBand, roofLamp, hlL, hlR, tlL, tlR, headPool, tailPool);
    vehiclesGroup.add(car);

    curbsideVehicles.push({
      group: car,
      x: tc.x,
      zStart: -26.5,
      zEnd: 10.5,
      stopZ: tc.stopZ,
      cycleSec: tc.cycleSec,
      phaseOffset: tc.phaseOffset,
      brakeLights: [brakeMat],
      fadeMaterials: [headPool.material as THREE.Material, tailPool.material as THREE.Material],
      baseOpacities: [0.34, 0.32],
    });
  }

  // C. PATROLLING YELLOW "FOLLOW-ME" APRON TRUCK (Left cargo/hangar service lane x = -11.5!)
  const followMeYellowMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#facc15',
      roughness: 0.3,
      metalness: 0.24,
      clearcoat: 0.6,
    })
  );
  const checkerMat = trackMat(
    new THREE.MeshStandardMaterial({ map: checkerStripeTex, roughness: 0.45 })
  );
  const followMeSignMat = trackMat(
    new THREE.MeshBasicMaterial({ map: followMeSignTex, toneMapped: false })
  );
  const followMeBrakeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ef4444', toneMapped: false }));
  const strobeBarMatL = trackMat(new THREE.MeshBasicMaterial({ color: '#f59e0b', toneMapped: false }));
  const strobeBarMatR = trackMat(new THREE.MeshBasicMaterial({ color: '#fde047', toneMapped: false }));

  const followMe = new THREE.Group();
  followMe.position.set(-11.5, 0.02, -4.0);
  const fmBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.42, 2.02)), followMeYellowMat);
  fmBody.position.y = 0.34;
  const fmStripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.14, 1.92)), checkerMat);
  fmStripe.position.y = 0.34;
  const fmCab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.84, 0.36, 0.92)), followMeYellowMat);
  fmCab.position.set(0, 0.68, 0.18);
  const fmGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.87, 0.24, 0.78)), glassDarkMat);
  fmGlass.position.set(0, 0.7, 0.18);
  // Roof LED "FOLLOW ME" signboard + twin flashing amber lightbar
  const fmSignBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.22, 0.08)), darkTrimMat);
  fmSignBoard.position.set(0, 0.98, -0.08);
  const fmSignFront = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.72, 0.18)), followMeSignMat);
  fmSignFront.position.set(0, 0.98, -0.035);
  const fmSignBack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.72, 0.18)), followMeSignMat);
  fmSignBack.position.set(0, 0.98, -0.125);
  fmSignBack.rotation.y = Math.PI;
  const fmBarL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.14)), strobeBarMatL);
  fmBarL.position.set(-0.2, 0.91, 0.32);
  const fmBarR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.14)), strobeBarMatR);
  fmBarR.position.set(0.2, 0.91, 0.32);
  const followMeStrobeSprite = makeGlowSprite('#f59e0b', 1.15, 2.5);
  followMeStrobeSprite.position.set(0, 1.08, 0.32);
  // Traffic cones in rear truck bed
  const coneOrangeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 }));
  const tinyConeGeo = trackGeo(new THREE.ConeGeometry(0.08, 0.22, 6));
  const fmCone1 = new THREE.Mesh(tinyConeGeo, coneOrangeMat);
  fmCone1.position.set(-0.22, 0.62, -0.66);
  const fmCone2 = new THREE.Mesh(tinyConeGeo, coneOrangeMat);
  fmCone2.position.set(0.2, 0.62, -0.7);
  // Headlights, taillights & wet ground light pools
  const fmHlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.09, 0.05)), headlightBasicMat);
  fmHlL.position.set(-0.3, 0.35, 1.02);
  const fmHlR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.09, 0.05)), headlightBasicMat);
  fmHlR.position.set(0.3, 0.35, 1.02);
  const fmTlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.09, 0.05)), followMeBrakeMat);
  fmTlL.position.set(-0.3, 0.35, -1.02);
  const fmTlR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.09, 0.05)), followMeBrakeMat);
  fmTlR.position.set(0.3, 0.35, -1.02);
  const fmHeadPool = makeWetPool(1.3, 2.7, '#fef08a', 0.38);
  fmHeadPool.position.set(0, 0.025, 2.3);
  const fmAmberPool = makeWetPool(1.9, 2.4, '#fbbf24', 0.28);
  fmAmberPool.position.set(0, 0.022, 0.1);
  addWheelPair(followMe, 0.46, 0.64, 0.92);
  addWheelPair(followMe, 0.46, -0.64, 0.92);

  followMe.add(
    fmBody,
    fmStripe,
    fmCab,
    fmGlass,
    fmSignBoard,
    fmSignFront,
    fmSignBack,
    fmBarL,
    fmBarR,
    followMeStrobeSprite,
    fmCone1,
    fmCone2,
    fmHlL,
    fmHlR,
    fmTlL,
    fmTlR,
    fmHeadPool,
    fmAmberPool
  );
  vehiclesGroup.add(followMe);
  pingPongVehicles.push({
    group: followMe,
    x: -11.5,
    zStart: 15.0,
    zEnd: -28.5,
    cycleSec: 26.0,
    phaseOffset: 0.16,
  });

  // D. ROLLING BAGGAGE TUG TRAIN (Compact yellow tractor + 2 linked luggage carts loaded with colorful suitcases!)
  const tugTrain = new THREE.Group();
  tugTrain.position.set(12.85, 0.02, -8.0);
  const tugHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.42, 1.24)), followMeYellowMat);
  tugHood.position.set(0, 0.3, 1.95);
  const tugCabRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.08, 0.64)), stairMetalMat);
  tugCabRoof.position.set(0, 0.84, 1.88);
  const tugPillarGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.36, 0.045));
  for (const sx of [-0.3, 0.3]) {
    for (const sz of [1.62, 2.14]) {
      const p = new THREE.Mesh(tugPillarGeo, darkTrimMat);
      p.position.set(sx, 0.66, sz);
      tugTrain.add(p);
    }
  }
  const tugBeaconSprite = makeGlowSprite('#f59e0b', 0.68, 2.2);
  tugBeaconSprite.position.set(0, 0.94, 1.88);
  const tugHl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.08, 0.05)), headlightBasicMat);
  tugHl.position.set(0, 0.32, 2.58);
  const tugHeadPool = makeWetPool(1.0, 2.0, '#fef08a', 0.34);
  tugHeadPool.position.set(0, 0.025, 3.45);
  addWheelPair(tugTrain, 0.35, 2.3, 0.72);
  addWheelPair(tugTrain, 0.35, 1.62, 0.72);
  tugTrain.add(tugHood, tugCabRoof, tugBeaconSprite, tugHl, tugHeadPool);

  // 2 Linked Luggage Carts stacked with miniature colorful suitcases
  const suitcaseMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.42 })),
    trackMat(new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.42 })),
    trackMat(new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.42 })),
    trackMat(new THREE.MeshStandardMaterial({ color: '#14b8a6', roughness: 0.42 })),
    trackMat(new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.36, metalness: 0.35 })),
    trackMat(new THREE.MeshStandardMaterial({ color: '#7c3aed', roughness: 0.42 })),
  ];
  const cartBedGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.12, 1.28));
  const cartRoofGeo = trackGeo(new THREE.BoxGeometry(0.7, 0.04, 1.24));
  const hitchGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.06, 0.5));
  const bagLargeGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.44));
  const bagMedGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.2, 0.38));

  for (let c = 0; c < 2; c++) {
    const cz = 0.25 - c * 1.68;
    const bed = new THREE.Mesh(cartBedGeo, stairMetalMat);
    bed.position.set(0, 0.19, cz);
    const hitch = new THREE.Mesh(hitchGeo, darkTrimMat);
    hitch.position.set(0, 0.18, cz + 0.86);
    const cartRoof = new THREE.Mesh(cartRoofGeo, stairMetalMat);
    cartRoof.position.set(0, 0.76, cz);
    tugTrain.add(bed, hitch, cartRoof);
    for (const sx of [-0.32, 0.32]) {
      for (const sz of [cz - 0.58, cz + 0.58]) {
        const post = new THREE.Mesh(tugPillarGeo, darkTrimMat);
        post.scale.y = 1.48;
        post.position.set(sx, 0.48, sz);
        tugTrain.add(post);
      }
    }
    addWheelPair(tugTrain, 0.34, cz + 0.42, 0.56);
    addWheelPair(tugTrain, 0.34, cz - 0.42, 0.56);

    // 4 stacked miniature suitcases per cart
    const b1 = new THREE.Mesh(bagLargeGeo, suitcaseMats[(c * 3 + 0) % suitcaseMats.length]);
    b1.position.set(-0.15, 0.37, cz + 0.28);
    const b2 = new THREE.Mesh(bagLargeGeo, suitcaseMats[(c * 3 + 1) % suitcaseMats.length]);
    b2.position.set(0.16, 0.37, cz + 0.24);
    const b3 = new THREE.Mesh(bagMedGeo, suitcaseMats[(c * 3 + 2) % suitcaseMats.length]);
    b3.position.set(-0.14, 0.35, cz - 0.26);
    const b4 = new THREE.Mesh(bagMedGeo, suitcaseMats[(c * 3 + 3) % suitcaseMats.length]);
    b4.position.set(0.15, 0.35, cz - 0.24);
    const b5 = new THREE.Mesh(bagMedGeo, suitcaseMats[(c * 3 + 4) % suitcaseMats.length]);
    b5.position.set(0.0, 0.57, cz + 0.04);
    b5.rotation.y = 0.28;
    tugTrain.add(b1, b2, b3, b4, b5);
  }
  const tugTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.07, 0.04)), followMeBrakeMat);
  tugTail.position.set(0, 0.2, -2.08);
  tugTrain.add(tugTail);
  vehiclesGroup.add(tugTrain);

  const tugVehicleEntry: PingPongVehicle = {
    group: tugTrain,
    x: 12.0, // dead-center inside worldEnv.ts white painted apron perimeter road [11.6, 12.4]!
    zStart: -21.0,
    zEnd: 7.5,
    cycleSec: 25.0,
    phaseOffset: 0.48,
  };
  pingPongVehicles.push(tugVehicleEntry);

  // =========================================================================
  // 3. ANIMATED MINIATURE GROUND CREW & LUMINOUS-WAND AIRCRAFT MARSHALLERS
  // =========================================================================
  const vestMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#bef264',
      emissive: '#84cc16',
      emissiveIntensity: 0.68,
      roughness: 0.48,
    })
  );
  const reflectStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#e2e8f0',
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.6,
    })
  );
  const pantsMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.82 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.68 }));
  const headsetMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.4 }));
  const wandCoreMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff5722', toneMapped: false }));
  const wandHandleMat = trackMat(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.6 }));

  const marshallers: AnimatedMarshaller[] = [];
  const legGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.44, 0.12));
  const torsoGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.44, 0.2));
  const stripeVestGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.055, 0.22));
  const headGeo = trackGeo(new THREE.SphereGeometry(0.125, 8, 8));
  const earMuffGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 6));
  earMuffGeo.rotateZ(Math.PI / 2);
  const armGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.34, 0.095));
  const wandHandleGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.14, 6));
  const wandRodGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.026, 0.42, 6));

  const buildMarshaller = (mx: number, mz: number, rotY: number, phase: number): AnimatedMarshaller => {
    const mRoot = new THREE.Group();
    mRoot.position.set(mx, 0.02, mz);
    mRoot.rotation.y = rotY;

    const legL = new THREE.Mesh(legGeo, pantsMat);
    legL.position.set(-0.08, 0.22, 0);
    const legR = new THREE.Mesh(legGeo, pantsMat);
    legR.position.set(0.08, 0.22, 0);
    mRoot.add(legL, legR);

    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.44;
    const torsoMesh = new THREE.Mesh(torsoGeo, vestMat);
    torsoMesh.position.y = 0.22;
    const refStrip1 = new THREE.Mesh(stripeVestGeo, reflectStripeMat);
    refStrip1.position.y = 0.15;
    const refStrip2 = new THREE.Mesh(stripeVestGeo, reflectStripeMat);
    refStrip2.position.y = 0.3;
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 0.56;
    const earL = new THREE.Mesh(earMuffGeo, headsetMat);
    earL.position.set(-0.13, 0.56, 0);
    const earR = new THREE.Mesh(earMuffGeo, headsetMat);
    earR.position.set(0.13, 0.56, 0);
    torsoGroup.add(torsoMesh, refStrip1, refStrip2, head, earL, earR);

    const makeWandArm = (side: -1 | 1): { pivot: THREE.Group; glow: THREE.Sprite } => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.2, 0.4, 0);
      const arm = new THREE.Mesh(armGeo, vestMat);
      arm.position.y = -0.15;
      const handle = new THREE.Mesh(wandHandleGeo, wandHandleMat);
      handle.position.y = -0.34;
      const wand = new THREE.Mesh(wandRodGeo, wandCoreMat);
      wand.position.y = -0.59;
      const glow = makeGlowSprite('#ff6b2b', 0.72, 2.5);
      glow.position.y = -0.68;
      pivot.add(arm, handle, wand, glow);
      return { pivot, glow };
    };

    const armL = makeWandArm(-1);
    const armR = makeWandArm(1);
    torsoGroup.add(armL.pivot, armR.pivot);
    mRoot.add(torsoGroup);

    // Subtle warm orange bounce glow on wet tarmac right under waving wands
    const wandPool = makeWetPool(1.2, 1.2, '#ff6b2b', 0.24);
    wandPool.position.set(0, 0.015, 0.15);
    mRoot.add(wandPool);

    crewGroup.add(mRoot);
    const entry: AnimatedMarshaller = {
      root: mRoot,
      torso: torsoGroup,
      leftArm: armL.pivot,
      rightArm: armR.pivot,
      wandGlowL: armL.glow,
      wandGlowR: armR.glow,
      phase,
    };
    marshallers.push(entry);
    return entry;
  };

  // Marshaller 1: outside Hangar 1 (z=-4.0) facing glowing hangar bay, clear of Follow-Me road at x=-11.5!
  buildMarshaller(-14.2, -4.0, -Math.PI / 2, 0.0);
  // Marshaller 2: at Terminal Gate 1 (z=-17.6) beside nosewheel stop bar guiding ANA flagship jet (shifts on PBH!)
  const gateMarshaller = buildMarshaller(17.25, -16.4, -Math.PI / 2, 1.6);

  // 6 Miniature Walking Ground Crew (3 high-vis ramp crew) & Passengers (3 terminal walkway / zebra crosswalk!)
  const walkers: AnimatedWalker[] = [];
  const wLegGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.38, 0.1));
  const wTorsoGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.38, 0.18));
  const wArmGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.3, 0.08));
  const wHeadGeo = trackGeo(new THREE.SphereGeometry(0.11, 7, 7));
  const carryOnGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.28, 0.22));

  const walkerSpecs: ReadonlyArray<{
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    baseY: number;
    speed: number;
    phase: number;
    isCrew: boolean;
    coatColor: string;
    hasSuitcase?: boolean;
  }> = [
    // 3 High-vis Ground Crew along fuel/cargo ramp & twin hangar aprons (clear of Follow-Me at x=-11.5!)
    { x0: -14.2, z0: 13.0, x1: -14.2, z1: 6.5, baseY: 0.02, speed: 0.22, phase: 0.05, isCrew: true, coatColor: '#bef264' },
    { x0: -14.2, z0: -0.5, x1: -14.2, z1: -8.2, baseY: 0.02, speed: 0.19, phase: 0.42, isCrew: true, coatColor: '#bef264' },
    { x0: -14.2, z0: -16.5, x1: -14.2, z1: -24.0, baseY: 0.02, speed: 0.21, phase: 0.74, isCrew: true, coatColor: '#bef264' },
    // 3 Terminal Passengers: 2 on raised concrete terminal sidewalk (y=0.12) + 1 crossing white Zebra Crosswalk at z=+1.5!
    { x0: 27.9, z0: -2.0, x1: 27.9, z1: -13.5, baseY: 0.12, speed: 0.24, phase: 0.18, isCrew: false, coatColor: '#38bdf8', hasSuitcase: true },
    { x0: 28.65, z0: 1.5, x1: 31.35, z1: 1.5, baseY: 0.02, speed: 0.27, phase: 0.56, isCrew: false, coatColor: '#f472b6', hasSuitcase: true },
    { x0: 27.9, z0: 6.8, x1: 27.9, z1: 1.8, baseY: 0.12, speed: 0.21, phase: 0.85, isCrew: false, coatColor: '#e2e8f0' },
  ];

  for (let i = 0; i < walkerSpecs.length; i++) {
    const ws = walkerSpecs[i];
    const coatMat = ws.isCrew
      ? vestMat
      : trackMat(
          new THREE.MeshStandardMaterial({
            color: ws.coatColor,
            emissive: ws.coatColor,
            emissiveIntensity: 0.22,
            roughness: 0.62,
          })
        );

    const wg = new THREE.Group();
    wg.position.set(ws.x0, ws.baseY, ws.z0);

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.075, 0.38, 0);
    const llMesh = new THREE.Mesh(wLegGeo, pantsMat);
    llMesh.position.y = -0.19;
    leftLeg.add(llMesh);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.075, 0.38, 0);
    const rlMesh = new THREE.Mesh(wLegGeo, pantsMat);
    rlMesh.position.y = -0.19;
    rightLeg.add(rlMesh);

    const torso = new THREE.Mesh(wTorsoGeo, coatMat);
    torso.position.y = 0.57;
    const head = new THREE.Mesh(wHeadGeo, skinMat);
    head.position.y = 0.87;

    const leftArm = new THREE.Group();
    leftArm.position.set(-0.18, 0.72, 0);
    const laMesh = new THREE.Mesh(wArmGeo, coatMat);
    laMesh.position.y = -0.14;
    leftArm.add(laMesh);

    const rightArm = new THREE.Group();
    rightArm.position.set(0.18, 0.72, 0);
    const raMesh = new THREE.Mesh(wArmGeo, coatMat);
    raMesh.position.y = -0.14;
    rightArm.add(raMesh);

    wg.add(leftLeg, rightLeg, torso, head, leftArm, rightArm);

    if (ws.isCrew) {
      const crewStrip = new THREE.Mesh(stripeVestGeo, reflectStripeMat);
      crewStrip.scale.set(0.88, 0.85, 0.88);
      crewStrip.position.y = 0.54;
      wg.add(crewStrip);
    } else if (ws.hasSuitcase) {
      const suitcase = new THREE.Mesh(carryOnGeo, suitcaseMats[i % suitcaseMats.length]);
      suitcase.position.set(0.24, 0.16, -0.2);
      wg.add(suitcase);
    }

    crewGroup.add(wg);
    walkers.push({
      group: wg,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      x0: ws.x0,
      z0: ws.z0,
      x1: ws.x1,
      z1: ws.z1,
      baseY: ws.baseY,
      speed: ws.speed,
      phase: ws.phase,
      strideFreq: 8.6 + (i % 3) * 0.7,
    });
  }

  // --- Scenario Sync (Instantaneous Toggle & Livery/Bus/Taxi Swap) ---
  const setScenario = (scenarioId: string): void => {
    const key = (scenarioId || 'hnd').toLowerCase();
    activeScenarioId = key;
    activeProfile = SCENARIO_PROFILES[key] ?? SCENARIO_PROFILES.hnd;

    // 1. Aircraft fleet & liveries
    syncFleetLiveries();

    // 2. Curbside Shuttle Bus transformation (Tokyo Limousine on HND vs 2-Story Crimson London Double-Decker on LHR!)
    if (activeProfile.busStyle === 'lhr') {
      busBodyMat.color.set('#c81e1e');
      busStripeMat.color.set('#fef3c7');
      busStripeMat.emissive.set('#92400e');
      busRoofAc.visible = false;
      londonUpperDeck.visible = true;
    } else if (activeProfile.busStyle === 'hnd') {
      busBodyMat.color.set('#f8fafc');
      busStripeMat.color.set('#f97316'); // Iconic Tokyo Airport Limousine vivid orange band!
      busStripeMat.emissive.set('#ea580c');
      busRoofAc.visible = true;
      londonUpperDeck.visible = false;
    } else {
      busBodyMat.color.set('#e2e8f0');
      busStripeMat.color.set('#0284c7');
      busStripeMat.emissive.set('#0369a1');
      busRoofAc.visible = true;
      londonUpperDeck.visible = false;
    }

    // 3. Local authentic Taxi colors (Tokyo JPN Taxi on HND, London Black Cabs on LHR, etc.)
    for (let i = 0; i < taxiBodyMats.length; i++) {
      taxiBodyMats[i].color.set(activeProfile.taxiColors[i]);
      taxiRoofSignMats[i].color.set(activeProfile.taxiRoofGlow);
    }

    // 4. PBH compact mountain valley apron adjustments
    if (activeProfile.isPbh) {
      tugVehicleEntry.x = 9.8;
      tugVehicleEntry.zStart = -14.5;
      tugVehicleEntry.zEnd = 1.5;
      gateMarshaller.root.position.set(10.1, 0.02, -11.5);
      gateMarshaller.root.rotation.y = Math.PI / 2;
    } else {
      tugVehicleEntry.x = 12.0;
      tugVehicleEntry.zStart = -21.0;
      tugVehicleEntry.zEnd = 7.5;
      gateMarshaller.root.position.set(17.25, 0.02, -16.4);
      gateMarshaller.root.rotation.y = -Math.PI / 2;
    }
  };

  // Initialize default state cleanly for flagship HND
  setScenario(activeScenarioId);

  // =========================================================================
  // 4. ZERO-GC PER-FRAME ANIMATION UPDATE LOOP
  // =========================================================================
  // Pre-allocated scratch variables (0 allocations per frame!)
  const TAXI_CYCLE_SEC = 34.0;
  const DEPART_CYCLE_SEC = 24.0;
  const TAXI_ARC_CX = 14.2;
  const TAXI_ARC_CZ = -25.5;
  const TAXI_ARC_R = 5.0; // connects (14.2, -30.5) smoothly onto TWY A (9.2, -25.5)!
  const TAXI_HOLD_Z = 17.4; // nosecone sits cleanly at z ≈ +19.88 right behind the z=+20 hold-short bar!
  const TAXI_END_Z = 25.8;

  const update = (_dt: number, elapsed: number, wind: number): void => {
    if (disposed) return;

    // 4a. Red Anti-Collision Beacons (slow realistic aviation beacon sweep)
    for (let i = 0; i < allBeacons.length; i++) {
      const b = allBeacons[i];
      const wave = Math.sin(elapsed * 4.4 + b.phase);
      const pulse = wave > 0.78 ? 1.0 : 0.1;
      (b.sprite.material as THREE.SpriteMaterial).opacity = pulse;
      const sc = b.baseScale * (0.72 + pulse * 0.48);
      b.sprite.scale.set(sc, sc, 1);
    }

    // 4b. Wingtip Double-Flash White Aviation Strobes (authentic 2-pulse ICAO strobe cadence!)
    for (let i = 0; i < allStrobes.length; i++) {
      const st = allStrobes[i];
      const cyc = (elapsed * 0.82 + st.phase * 0.2) % 1.0;
      const flash = (cyc < 0.065) || (cyc > 0.13 && cyc < 0.195);
      const opacity = flash ? 1.0 : 0.0;
      (st.sprite.material as THREE.SpriteMaterial).opacity = opacity;
      const sc = flash ? st.baseScale * 1.15 : 0.01;
      st.sprite.scale.set(sc, sc, 1);
    }

    // 4c. Live Taxiing Airliner along apron entry curve -> TWY A (x=+9.2) -> ~3.5s hold-short at z≈+20 -> smooth loop!
    if (taxiJet && hubAircraftGroup.visible) {
      const u = (elapsed / TAXI_CYCLE_SEC) % 1.0;
      const groundY = AIRLINER_GEAR_BOTTOM_Y * TAXI_JET_SCALE;
      let tx = 9.2;
      let tz = -25.5;
      let heading = Math.PI; // nose pointing +Z
      let brakePitch = 0;
      let alpha = 1.0;

      if (u < 0.15) {
        // Phase 1: Emerge smoothly from north apron & sweep 90° onto parallel TWY A (x=+9.2)!
        const t = u / 0.15;
        const arcAngle = 1.5 * Math.PI - t * (0.5 * Math.PI); // 270° -> 180°
        tx = TAXI_ARC_CX + TAXI_ARC_R * Math.cos(arcAngle);
        tz = TAXI_ARC_CZ + TAXI_ARC_R * Math.sin(arcAngle);
        // Tangent direction as arcAngle decreases: (sin(a), -cos(a))
        const dirX = Math.sin(arcAngle);
        const dirZ = -Math.cos(arcAngle);
        heading = Math.atan2(-dirX, -dirZ);
        alpha = t < 0.28 ? t / 0.28 : 1.0;
      } else if (u < 0.69) {
        // Phase 2: Roll smoothly down TWY A (x=+9.2), C1-smooth deceleration into the hold-short bar!
        const t = (u - 0.15) / 0.54;
        const c = 0.65;
        const vCruise = 2 / (1 + c);
        const ease =
          t < c
            ? vCruise * t
            : vCruise * c + (1 - vCruise * c) * (1 - Math.pow(1 - (t - c) / (1 - c), 2));
        tx = 9.2;
        tz = THREE.MathUtils.lerp(-25.5, TAXI_HOLD_Z, Math.min(1, ease));
        heading = Math.PI;
        // Subtle realistic nose-gear braking compression dip during final deceleration
        if (t > 0.72) {
          const bt = (t - 0.72) / 0.28;
          brakePitch = -Math.sin(bt * Math.PI) * 0.018;
        }
      } else if (u < 0.795) {
        // Phase 3: Pause ~3.57s cleanly at the runway holding-position bar (nose at z≈+19.88)!
        tx = 9.2;
        tz = TAXI_HOLD_Z;
        heading = Math.PI;
      } else {
        // Phase 4: Cleared forward down south TWY A with smooth fade-out at loop boundary
        const t = (u - 0.795) / 0.205;
        const accel = t * t;
        tx = 9.2;
        tz = THREE.MathUtils.lerp(TAXI_HOLD_Z, TAXI_END_Z, accel);
        heading = Math.PI;
        alpha = t > 0.55 ? Math.max(0, 1 - (t - 0.55) / 0.45) : 1.0;
      }

      taxiJet.group.visible = alpha > 0.01;
      taxiJet.group.position.set(tx, groundY, tz);
      taxiJet.group.rotation.set(brakePitch, heading, 0);
      setGroupAlpha(taxiJet.fadeMaterials, taxiJet.baseOpacities, taxiJet.baseTransparent, alpha);
      for (let i = 0; i < taxiJet.beacons.length; i++) {
        (taxiJet.beacons[i].material as THREE.SpriteMaterial).opacity *= alpha;
      }
      for (let i = 0; i < taxiJet.strobes.length; i++) {
        (taxiJet.strobes[i].material as THREE.SpriteMaterial).opacity *= alpha;
      }
    }

    // 4d. Live Departing / Climbing Airliner on secondary runway (HND D-Runway 05, LHR/OSL 27L/19L, YUL/KEF 10)
    if (departingJet && hubAircraftGroup.visible && activeProfile.departure.enabled) {
      const p = activeProfile.departure;
      const u = (elapsed / DEPART_CYCLE_SEC) % 1.0;
      const groundY = p.startY + AIRLINER_GEAR_BOTTOM_Y * DEPART_JET_SCALE;

      let px = p.startX;
      let pz = p.startZ;
      let alt = 0;
      let pitch = 0;
      let yaw = p.headingY;
      let roll = 0;
      let alpha = 1.0;
      let poolAlpha = 1.0;
      let vaporAlpha = 0.0;

      const tFadeInEnd = 0.04;
      const tHoldEnd = 0.105; // ~1.56s hold on runway threshold
      const tRollEnd = 0.385; // ~6.7s accelerating takeoff roll
      const tClimbEnd = 0.89; // ~12.1s steady climb & banking turn
      const tFadeOutEnd = 0.965; // ~1.8s smooth fade at high altitude

      if (u < tHoldEnd) {
        // Line up & hold 1.5s spooling engines with bright landing lights!
        alpha = u < tFadeInEnd ? u / tFadeInEnd : 1.0;
        px = p.startX;
        pz = p.startZ;
        alt = 0;
        pitch = 0;
        poolAlpha = alpha;
      } else if (u < tRollEnd) {
        // Accelerating takeoff ground roll + smooth VR nose rotation to +14 deg (+0.244 rad)
        const t = (u - tHoldEnd) / (tRollEnd - tHoldEnd);
        const dist = p.rollDist * (t * t);
        px = p.startX + p.dirX * dist;
        pz = p.startZ + p.dirZ * dist;
        if (t > 0.78) {
          const rotT = (t - 0.78) / 0.22;
          const smoothRot = rotT * rotT * (3 - 2 * rotT);
          pitch = smoothRot * 0.244; // +14 deg nose-up rotation!
          alt = Math.max(0, (rotT - 0.35) / 0.65) * 0.55;
        }
        poolAlpha = Math.max(0, 1 - alt * 0.7);
      } else if (u < tFadeOutEnd) {
        // Steady positive-rate climbout + gentle +-10 deg banking turn + subtle wind wing-rock!
        const t = (u - tRollEnd) / (tFadeOutEnd - tRollEnd);
        const climbDist = p.climbDist * (t * (0.84 + 0.16 * t));

        // Gentle banking departure turn beginning smoothly after initial climbout
        const bankRamp = t < 0.14 ? 0 : t < 0.34 ? (t - 0.14) / 0.2 : t < 0.78 ? 1 : Math.max(0, 1 - (t - 0.78) / 0.22);
        const smoothBank = bankRamp * bankRamp * (3 - 2 * bankRamp);
        const windGust = Math.sin(elapsed * 2.4 + 1.3) * Math.min(0.04, Math.abs(wind) * 0.015);
        roll = p.bankSign * smoothBank * 0.1745 + windGust; // +-10 deg bank!

        // Exact tangent-aligned curved climbout path matching bank direction
        const turnProgress = Math.max(0, t - 0.14) / 0.86;
        const perpX = -p.dirZ;
        const perpZ = p.dirX;
        const lateralShift = -p.bankSign * 0.22 * p.climbDist * (turnProgress * turnProgress * turnProgress);
        const dsDt = p.climbDist * (0.84 + 0.32 * t);
        const dlDt =
          t > 0.14
            ? -p.bankSign * 0.22 * p.climbDist * ((3 * turnProgress * turnProgress) / 0.86)
            : 0;
        const vx = p.dirX * dsDt + perpX * dlDt;
        const vz = p.dirZ * dsDt + perpZ * dlDt;
        yaw = Math.atan2(-vx, -vz);

        px = p.startX + p.dirX * (p.rollDist + climbDist) + perpX * lateralShift;
        pz = p.startZ + p.dirZ * (p.rollDist + climbDist) + perpZ * lateralShift;

        alt = 0.55 + p.climbAlt * Math.pow(t, 1.06);
        pitch = 0.244 * (1 - 0.18 * t); // +14 deg holding steady positive climb angle
        poolAlpha = Math.max(0, 1 - alt * 0.38);
        vaporAlpha = t < 0.65 ? Math.min(0.24, t * 0.55) : Math.max(0, 0.24 * (1 - (t - 0.65) / 0.35));

        if (u > tClimbEnd) {
          alpha = Math.max(0, 1 - (u - tClimbEnd) / (tFadeOutEnd - tClimbEnd));
        }
      } else {
        alpha = 0;
        poolAlpha = 0;
      }

      departingJet.group.visible = alpha > 0.01;
      if (departingJet.group.visible) {
        departingJet.group.position.set(px, groundY + alt, pz);
        departingJet.group.rotation.set(pitch, yaw, roll);
        setGroupAlpha(departingJet.fadeMaterials, departingJet.baseOpacities, departingJet.baseTransparent, alpha);

        // Beacons, strobes, landing lights & beams scale cleanly with high-altitude fade alpha
        for (let i = 0; i < departingJet.beacons.length; i++) {
          (departingJet.beacons[i].material as THREE.SpriteMaterial).opacity *= alpha;
        }
        for (let i = 0; i < departingJet.strobes.length; i++) {
          (departingJet.strobes[i].material as THREE.SpriteMaterial).opacity *= alpha;
        }
        for (let i = 0; i < departingJet.landingLights.length; i++) {
          (departingJet.landingLights[i].material as THREE.SpriteMaterial).opacity = 0.95 * alpha;
        }
        for (let i = 0; i < departingJet.landingBeams.length; i++) {
          (departingJet.landingBeams[i].material as THREE.MeshBasicMaterial).opacity = 0.28 * alpha * Math.max(0.25, poolAlpha);
        }
        for (let i = 0; i < departingJet.groundPools.length; i++) {
          (departingJet.groundPools[i].material as THREE.MeshBasicMaterial).opacity = 0.48 * poolAlpha * alpha;
        }
        for (let i = 0; i < departingJet.contrails.length; i++) {
          (departingJet.contrails[i].material as THREE.MeshBasicMaterial).opacity = vaporAlpha * alpha;
        }
      }
    }

    // 4e. Curbside Airport Shuttle Bus / London Double-Decker & 2 Moving Taxis (pausing ~2.5s at terminal crosswalk!)
    for (let i = 0; i < curbsideVehicles.length; i++) {
      const v = curbsideVehicles[i];
      const u = ((elapsed / v.cycleSec) + v.phaseOffset) % 1.0;
      const stopFrac = THREE.MathUtils.clamp((v.stopZ - v.zStart) / (v.zEnd - v.zStart), 0.16, 0.84);
      const pauseSpan = 2.55 / v.cycleSec; // exact ~2.55s passenger drop-off stop!
      const stopStart = stopFrac - pauseSpan * 0.5;
      const stopEnd = stopFrac + pauseSpan * 0.5;

      let zNorm: number;
      let braking = false;
      if (u < stopStart) {
        const t = u / stopStart;
        zNorm = stopFrac * (t * (2 - t)); // smooth braking approach into crosswalk
        braking = t > 0.72;
      } else if (u < stopEnd) {
        zNorm = stopFrac; // smoothly stopped at terminal entrance crosswalk!
        braking = true;
      } else {
        const t = (u - stopEnd) / (1 - stopEnd);
        zNorm = stopFrac + (1 - stopFrac) * (t * t); // smooth acceleration away!
        braking = false;
      }

      const z = THREE.MathUtils.lerp(v.zStart, v.zEnd, zNorm);
      v.group.position.set(v.x, 0.02, z);
      v.group.rotation.y = v.zEnd >= v.zStart ? 0 : Math.PI;

      // Brighten brake lights subtly when braking / stopped at crosswalk
      for (let b = 0; b < v.brakeLights.length; b++) {
        v.brakeLights[b].color.setHex(braking ? 0xff2a2a : 0xb91c1c);
      }

      // Softly hide only during the tiny wrap edge outside terminal zone
      const edgeFade = u < 0.03 ? u / 0.03 : u > 0.97 ? (1 - u) / 0.03 : 1.0;
      v.group.visible = edgeFade > 0.02;
      for (let f = 0; f < v.fadeMaterials.length; f++) {
        v.fadeMaterials[f].opacity = v.baseOpacities[f] * edgeFade;
      }
    }

    // 4f. Patrolling Follow-Me Truck & Rolling Baggage Tug Train (smooth ping-pong turnaround!)
    for (let i = 0; i < pingPongVehicles.length; i++) {
      const pv = pingPongVehicles[i];
      const u = ((elapsed / pv.cycleSec) + pv.phaseOffset) % 1.0;
      const forward = u < 0.5;
      const localT = forward ? u * 2.0 : (u - 0.5) * 2.0;
      const eased = localT * localT * (3 - 2 * localT);
      const z = forward
        ? THREE.MathUtils.lerp(pv.zStart, pv.zEnd, eased)
        : THREE.MathUtils.lerp(pv.zEnd, pv.zStart, eased);
      pv.group.position.set(pv.x, 0.02, z);
      const movingPlusZ = forward ? pv.zEnd > pv.zStart : pv.zStart > pv.zEnd;
      pv.group.rotation.y = movingPlusZ ? 0 : Math.PI;
    }

    // Flashing Follow-Me & Baggage Tug amber roof strobes
    const fmPulse = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 8.2), 3);
    (followMeStrobeSprite.material as THREE.SpriteMaterial).opacity = fmPulse;
    const fmScale = 0.92 + fmPulse * 0.45;
    followMeStrobeSprite.scale.set(fmScale, fmScale, 1);
    const altFlash = Math.sin(elapsed * 10.5) > 0;
    strobeBarMatL.color.setHex(altFlash ? 0xffb703 : 0x78350f);
    strobeBarMatR.color.setHex(altFlash ? 0x78350f : 0xfde047);

    const tugPulse = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 6.4 + 1.1), 2);
    (tugBeaconSprite.material as THREE.SpriteMaterial).opacity = tugPulse;

    // 4g. 2 High-Vis Luminous-Wand Aircraft Marshallers (smooth alternating overhead marshalling arcs!)
    for (let i = 0; i < marshallers.length; i++) {
      const m = marshallers[i];
      const t = elapsed * 4.8 + m.phase;
      // Alternating overhead beckoning arcs (arms raised overhead sweeping smoothly inward & outward)
      const waveL = Math.sin(t);
      const waveR = Math.sin(t + 0.85);
      m.leftArm.rotation.z = -2.25 + waveL * 0.68;
      m.leftArm.rotation.x = -0.24 + Math.cos(t) * 0.22;
      m.rightArm.rotation.z = 2.25 - waveR * 0.68;
      m.rightArm.rotation.x = -0.24 + Math.cos(t + 0.85) * 0.22;
      m.torso.rotation.y = Math.sin(t * 0.5) * 0.12;

      const glowScaleL = 0.66 + (0.5 + 0.5 * waveL) * 0.26;
      const glowScaleR = 0.66 + (0.5 + 0.5 * waveR) * 0.26;
      m.wandGlowL.scale.set(glowScaleL, glowScaleL, 1);
      m.wandGlowR.scale.set(glowScaleR, glowScaleR, 1);
    }

    // 4h. 6 Miniature Walking Ground Crew & Passengers (animated stride legs, arms & gentle bobbing!)
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      const cyc = (elapsed * w.speed + w.phase) % 2.0;
      const forward = cyc < 1.0;
      const t = forward ? cyc : 2.0 - cyc;
      const wx = THREE.MathUtils.lerp(w.x0, w.x1, t);
      const wz = THREE.MathUtils.lerp(w.z0, w.z1, t);
      const stride = Math.sin(elapsed * w.strideFreq + w.phase * 12.0);
      const bob = Math.abs(stride) * 0.068;

      w.group.position.set(wx, w.baseY + bob, wz);
      const dx = forward ? w.x1 - w.x0 : w.x0 - w.x1;
      const dz = forward ? w.z1 - w.z0 : w.z0 - w.z1;
      w.group.rotation.y = Math.atan2(dx, dz);

      w.leftLeg.rotation.x = stride * 0.52;
      w.rightLeg.rotation.x = -stride * 0.52;
      w.leftArm.rotation.x = -stride * 0.42;
      w.rightArm.rotation.x = stride * 0.42;
    }
  };

  const dispose = (): void => {
    disposed = true;
    for (let i = 0; i < ownedGeometries.length; i++) {
      ownedGeometries[i].dispose();
    }
    ownedGeometries.length = 0;

    for (let i = 0; i < ownedMaterials.length; i++) {
      ownedMaterials[i].dispose();
    }
    ownedMaterials.length = 0;

    for (let i = 0; i < ownedTextures.length; i++) {
      ownedTextures[i].dispose();
    }
    ownedTextures.length = 0;

    root.clear();
  };

  return {
    group: root,
    setScenario,
    update,
    dispose,
  };
}
