import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WeatherType } from '../../../shared/types.js';

export interface RegionalWorldController {
  readonly group: THREE.Group;
  setScenario(scenarioId: string): void;
  setWeather(weather: WeatherType): void;
  update(dt: number, elapsed: number, wind: number): void;
  dispose(): void;
}

export interface CreateRegionalWorldsOptions {
  baseUrl: string;
  cityFacadeTex: THREE.Texture;
  aerialCityTex: THREE.Texture;
  aerialAlpineTex: THREE.Texture;
  concreteTex: THREE.Texture;
  maxAnisotropy: number;
}

interface AnimatedShip {
  group: THREE.Group;
  wakeMesh: THREE.Mesh;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  speed: number;
  phase: number;
  bobPhase: number;
}

interface BridgeCarSpec {
  laneZ: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  isHeadlight: boolean;
}

interface SakuraPetalSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  spin: number;
  scale: number;
}

interface SteamPuffSpec {
  sprite: THREE.Sprite;
  baseX: number;
  baseZ: number;
  phase: number;
}

interface PulsingBeacon {
  sprite: THREE.Sprite;
  baseScale: number;
  freq: number;
  phase: number;
  scenario: string;
}

// ============================================================================
// DETERMINISTIC NOISE & GEOMETRY HELPERS
// ============================================================================

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(x: number, z: number, seed: number): number {
  const h = Math.sin(x * 127.1 + z * 311.7 + seed * 19.37) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, z * freq, seed + i * 31) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.49;
  }
  return sum / norm;
}

function ridgedFbm2D(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(valueNoise2D(x * freq, z * freq, seed + i * 43) * 2.0 - 1.0);
    sum += n * n * amp;
    norm += amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum / norm;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Merges a list of geometries (position + normal only) into one lean non-indexed BufferGeometry
 * and disposes the temporary input parts. Avoids attribute mismatch issues across primitives.
 */
function mergeSimpleGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed: THREE.BufferGeometry[] = [];
  let totalVerts = 0;
  for (const g of parts) {
    const ni = g.index ? g.toNonIndexed() : g;
    if (!ni.attributes.normal) ni.computeVertexNormals();
    totalVerts += ni.attributes.position.count;
    nonIndexed.push(ni);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (let p = 0; p < nonIndexed.length; p++) {
    const ni = nonIndexed[p];
    const posAttr = ni.attributes.position;
    const normAttr = ni.attributes.normal;
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const idx = (offset + i) * 3;
      positions[idx] = posAttr.getX(i);
      positions[idx + 1] = posAttr.getY(i);
      positions[idx + 2] = posAttr.getZ(i);
      normals[idx] = normAttr.getX(i);
      normals[idx + 1] = normAttr.getY(i);
      normals[idx + 2] = normAttr.getZ(i);
    }
    offset += count;
    if (ni !== parts[p]) ni.dispose();
    parts[p].dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

/**
 * Builds a single 4-legged Japanese coastal concrete tetrapod wave-breaker geometry.
 */
function buildTetrapodGeometry(): THREE.BufferGeometry {
  const dirs = [
    new THREE.Vector3(1, 1, 1).normalize(),
    new THREE.Vector3(1, -1, -1).normalize(),
    new THREE.Vector3(-1, 1, -1).normalize(),
    new THREE.Vector3(-1, -1, 1).normalize(),
  ];
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion();
  const parts: THREE.BufferGeometry[] = [];

  for (const dir of dirs) {
    const leg = new THREE.CylinderGeometry(0.18, 0.34, 0.92, 6);
    leg.translate(0, 0.34, 0);
    quat.setFromUnitVectors(up, dir);
    leg.applyQuaternion(quat);
    parts.push(leg);
  }
  parts.push(new THREE.IcosahedronGeometry(0.32, 0));
  return mergeSimpleGeometries(parts);
}

/**
 * Builds an organic gnarled cherry-blossom trunk with 4 spreading forked limbs + twigs.
 */
function buildSakuraTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Flared root collar & gently leaning lower trunk
  const root = new THREE.CylinderGeometry(0.2, 0.34, 0.55, 7);
  root.translate(0, 0.25, 0);
  parts.push(root);

  const lower = new THREE.CylinderGeometry(0.16, 0.21, 1.45, 7);
  lower.rotateZ(0.08);
  lower.translate(-0.04, 1.15, 0.02);
  parts.push(lower);

  // 4 asymmetric spreading primary boughs + forked secondary tips
  const branches: Array<{
    rx: number;
    rz: number;
    ry: number;
    len: number;
    rTop: number;
    rBot: number;
    y0: number;
    twigOffset: [number, number, number];
    twigRot: [number, number];
  }> = [
    { rx: 0.42, rz: 0.62, ry: 0.2, len: 1.55, rTop: 0.055, rBot: 0.12, y0: 1.68, twigOffset: [-0.82, 2.52, 0.48], twigRot: [0.32, 0.92] },
    { rx: -0.48, rz: -0.56, ry: 1.7, len: 1.65, rTop: 0.05, rBot: 0.115, y0: 1.72, twigOffset: [0.85, 2.65, -0.58], twigRot: [-0.45, -0.88] },
    { rx: 0.58, rz: -0.34, ry: 3.1, len: 1.4, rTop: 0.05, rBot: 0.105, y0: 1.62, twigOffset: [0.42, 2.45, 0.78], twigRot: [0.68, -0.4] },
    { rx: -0.36, rz: 0.45, ry: 4.8, len: 1.38, rTop: 0.048, rBot: 0.1, y0: 1.76, twigOffset: [-0.55, 2.62, -0.62], twigRot: [-0.5, 0.62] },
  ];

  for (const b of branches) {
    const limb = new THREE.CylinderGeometry(b.rTop, b.rBot, b.len, 6);
    limb.translate(0, b.len * 0.5, 0);
    limb.rotateX(b.rx);
    limb.rotateZ(b.rz);
    limb.translate(-0.08, b.y0, 0.02);
    parts.push(limb);

    const twig = new THREE.CylinderGeometry(0.025, 0.055, 0.85, 5);
    twig.translate(0, 0.42, 0);
    twig.rotateX(b.twigRot[0]);
    twig.rotateZ(b.twigRot[1]);
    twig.translate(b.twigOffset[0], b.twigOffset[1], b.twigOffset[2]);
    parts.push(twig);
  }

  return mergeSimpleGeometries(parts);
}

/**
 * Builds an organic irregular ruffled sakura blossom cloud puff (NOT a sphere or lollipop!).
 */
function buildSakuraPuffGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const ripple =
      1.0 +
      Math.sin(ang * 5.0 + vy * 3.1) * 0.16 +
      Math.cos(vx * 3.4 - vz * 2.8) * 0.12 +
      Math.sin(vy * 6.0 + ang * 3.0) * 0.08;
    // Gently flattened cloud canopy profile
    const flatY = vy < 0 ? vy * 0.52 : vy * 0.72;
    pos.setXYZ(i, vx * ripple * 1.15, flatY * ripple, vz * ripple * 1.12);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic 3-tier asymmetric snow-dusted conifer (foliage + snow cap pairs, NOT single cones!).
 */
function buildLayeredConiferGeometries(): {
  foliage: THREE.BufferGeometry;
  snowCap: THREE.BufferGeometry;
} {
  const foliageParts: THREE.BufferGeometry[] = [];
  const snowParts: THREE.BufferGeometry[] = [];

  const trunk = new THREE.CylinderGeometry(0.14, 0.22, 1.3, 6);
  trunk.translate(0, 0.65, 0);
  foliageParts.push(trunk);

  const tiers: Array<[number, number, number, number, number]> = [
    // [radius, height, yCenter, offsetX, offsetZ]
    [1.48, 2.0, 1.85, 0.0, 0.0],
    [1.16, 1.85, 3.05, 0.08, -0.05],
    [0.78, 1.55, 4.18, -0.05, 0.06],
  ];

  for (let t = 0; t < tiers.length; t++) {
    const [r, h, yc, ox, oz] = tiers[t];
    const whorl = new THREE.ConeGeometry(r, h, 8, 2);
    const pos = whorl.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const rad = Math.hypot(vx, vz);
      if (rad > 0.05) {
        const ang = Math.atan2(vz, vx);
        const jag = 1.0 + Math.sin(ang * 4.0 + t * 1.7) * 0.14 + Math.cos(ang * 7.0) * 0.08;
        pos.setXYZ(i, vx * jag, vy, vz * jag);
      }
    }
    whorl.rotateY(t * 0.52);
    whorl.translate(ox, yc, oz);
    foliageParts.push(whorl);

    // Matching upper snow-dusted bough mantle
    const cap = new THREE.ConeGeometry(r * 0.82, h * 0.56, 8);
    cap.rotateY(t * 0.52 + 0.18);
    cap.translate(ox, yc + h * 0.24, oz);
    snowParts.push(cap);
  }

  return {
    foliage: mergeSimpleGeometries(foliageParts),
    snowCap: mergeSimpleGeometries(snowParts),
  };
}

// ============================================================================
// PROCEDURAL SPRITE TEXTURE GENERATORS (LIGHTWEIGHT, DISPOSED INTERNALLY)
// ============================================================================

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable for regionalWorlds sprite.');
  return [c, ctx];
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSteamPuffTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const blobs: Array<[number, number, number, number]> = [
    [64, 64, 48, 0.42],
    [48, 58, 32, 0.28],
    [80, 68, 30, 0.28],
    [60, 48, 28, 0.22],
  ];
  for (const [bx, by, br, alpha] of blobs) {
    const g = ctx.createRadialGradient(bx, by, 2, bx, by, br);
    g.addColorStop(0, `rgba(235, 252, 255, ${alpha})`);
    g.addColorStop(0.55, `rgba(190, 240, 250, ${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(180, 235, 250, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterWakeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createLinearGradient(0, 16, 0, 124);
  grad.addColorStop(0, 'rgba(220, 242, 255, 0.65)');
  grad.addColorStop(0.45, 'rgba(180, 224, 250, 0.28)');
  grad.addColorStop(1, 'rgba(150, 200, 240, 0.0)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(64, 14);
  ctx.lineTo(24, 122);
  ctx.moveTo(64, 14);
  ctx.lineTo(104, 122);
  ctx.stroke();

  const innerGrad = ctx.createRadialGradient(64, 30, 2, 64, 62, 46);
  innerGrad.addColorStop(0, 'rgba(230, 246, 255, 0.35)');
  innerGrad.addColorStop(1, 'rgba(180, 220, 250, 0.0)');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// CUSTOM ANIMATED WATER SHADER (SEAMLESS FOG_EXP2 HORIZON + WAVE SPECULAR)
// ============================================================================

function createAnimatedWaterMaterial(params: {
  deepColor: string;
  shallowColor: string;
  specColor: string;
  cityGlowColorA: string;
  cityGlowColorB: string;
  lightDir: THREE.Vector3;
  enableIslandFoam?: boolean;
  enableCityReflections?: boolean;
  enableIcySheen?: boolean;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 },
      uWind: { value: 0 },
      uDeepColor: { value: new THREE.Color(params.deepColor) },
      uShallowColor: { value: new THREE.Color(params.shallowColor) },
      uSpecColor: { value: new THREE.Color(params.specColor) },
      uCityGlowA: { value: new THREE.Color(params.cityGlowColorA) },
      uCityGlowB: { value: new THREE.Color(params.cityGlowColorB) },
      uLightDir: { value: params.lightDir.clone().normalize() },
      uWaveAmp: { value: 1.0 },
      uSpecBoost: { value: 1.0 },
      uRainSheen: { value: 0.25 },
      uIslandFoam: { value: params.enableIslandFoam ? 1.0 : 0.0 },
      uCityRefl: { value: params.enableCityReflections ? 1.0 : 0.0 },
      uIcySheen: { value: params.enableIcySheen ? 1.0 : 0.0 },
    },
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform float uTime;
      uniform float uWind;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSpecColor;
      uniform vec3 uCityGlowA;
      uniform vec3 uCityGlowB;
      uniform vec3 uLightDir;
      uniform float uWaveAmp;
      uniform float uSpecBoost;
      uniform float uRainSheen;
      uniform float uIslandFoam;
      uniform float uCityRefl;
      uniform float uIcySheen;

      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      // Note: CircleGeometry rotated -PI/2 around X maps local (x, y) -> world-plane (x, -z)
      void main() {
        vec2 p = vec2(vLocalPos.x, -vLocalPos.y);
        float t = uTime;
        float windDrift = uWind * 0.45;

        // Multi-directional swell & capillary ripples
        float w1 = sin(p.x * 0.11 + p.y * 0.08 + t * 1.15 + windDrift * t * 0.2);
        float w2 = cos(p.x * 0.19 - p.y * 0.16 + t * 1.65);
        float w3 = sin((p.x + p.y) * 0.34 - t * 2.25) * 0.55;
        float w4 = cos((p.x * 0.47 - p.y * 0.41) + t * 2.95) * 0.32;

        float nx = (w1 * 0.45 + w2 * 0.35 + w3 * 0.25 + w4 * 0.22) * 0.085 * uWaveAmp;
        float nz = (w2 * 0.42 - w1 * 0.32 + w3 * 0.28 - w4 * 0.20) * 0.085 * uWaveAmp;
        vec3 N = normalize(vec3(nx, 1.0, nz));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
        float specTight = pow(max(dot(N, H), 0.0), 76.0) * 1.35 * uSpecBoost;
        float specBroad = pow(max(dot(N, H), 0.0), 14.0) * 0.26 * uSpecBoost;

        float dist = length(p);
        vec3 col = mix(uShallowColor, uDeepColor, smoothstep(32.0, 260.0, dist));

        // Fresnel sky reflection & moonlit glitter corridor
        col += uSpecColor * (fresnel * (0.28 + uRainSheen * 0.24) + specBroad + specTight);

        // Subtle animated Tokyo Bay city & Rainbow Bridge reflection bands on the waves
        if (uCityRefl > 0.5) {
          float rippleJitter = (w2 + w3) * 0.5;
          // Rainbow Bridge cyan-amber reflection streak beneath (+48, -96)
          float bridgeBand = exp(-pow((p.x - 46.0) * 0.028, 2.0)) * exp(-pow((p.y + 92.0) * 0.036, 2.0));
          // Minato / Tokyo Tower rose-gold shoreline reflection along z ~ -118..-85
          float cityBand = exp(-pow((p.x - 16.0) * 0.015, 2.0)) * exp(-pow((p.y + 114.0) * 0.026, 2.0));
          float shimmer = 0.52 + 0.48 * sin(p.x * 0.55 + p.y * 0.85 + t * 2.8 + rippleJitter * 3.0);
          col += uCityGlowA * cityBand * shimmer * 0.42;
          col += uCityGlowB * bridgeBand * shimmer * 0.48;
        }

        // Crisp subtle shoreline foam shimmer hugging the exact reclaimed Haneda island + East Sakura promenade!
        if (uIslandFoam > 0.5) {
          vec2 qMain = abs(p - vec2(1.0, -4.0)) - vec2(33.5, 38.5);
          float sdfMain = length(max(qMain, 0.0)) + min(max(qMain.x, qMain.y), 0.0);
          vec2 qPark = abs(p - vec2(38.9, -4.0)) - vec2(4.6, 24.4);
          float sdfPark = length(max(qPark, 0.0)) + min(max(qPark.x, qPark.y), 0.0);
          float sdf = min(sdfMain, sdfPark);
          float foamBand = smoothstep(3.6, 0.15, abs(sdf)) * step(-0.5, sdf);
          float wavePulse = 0.45 + 0.55 * sin(t * 2.1 - sdf * 1.9 + w1 * 2.4);
          col = mix(col, vec3(0.56, 0.74, 0.90), foamBand * wavePulse * 0.28);
        }

        // Crisp frozen-river / icy glint patches for winter northern rivers (YUL)
        if (uIcySheen > 0.5) {
          float floe = smoothstep(0.58, 0.82, 0.5 + 0.5 * sin(p.x * 0.18 + w1 * 1.6) * cos(p.y * 0.15 - w2 * 1.4));
          col = mix(col, vec3(0.62, 0.78, 0.92), floe * 0.26);
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

// ============================================================================
// MAIN FACTORY: createRegionalWorlds
// ============================================================================

export function createRegionalWorlds(options: CreateRegionalWorldsOptions): RegionalWorldController {
  const root = new THREE.Group();
  root.name = 'RegionalWorldsRoot';

  const base = options.baseUrl.endsWith('/') ? options.baseUrl : `${options.baseUrl}/`;
  const gltfLoader = new GLTFLoader();

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const internalTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    internalTextures.push(t);
    return t;
  };

  let disposed = false;
  let activeScenario = 'hnd';
  let currentWeather: WeatherType = 'rain';

  // Shared internal lightweight sprite textures
  const glowTex = trackTex(createSoftGlowTexture());
  const steamTex = trackTex(createSteamPuffTexture());
  const wakeTex = trackTex(createWaterWakeTexture());

  // Clone caller textures with custom repeat only where needed so caller textures are NEVER mutated
  const cloneRepeatTex = (src: THREE.Texture, rx: number, ry: number): THREE.Texture => {
    const tex = trackTex(src.clone());
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = Math.min(8, Math.max(1, options.maxAnisotropy));
    tex.needsUpdate = true;
    return tex;
  };

  const aerialCityTiled = cloneRepeatTex(options.aerialCityTex, 9, 9);
  const aerialAlpineTiled = cloneRepeatTex(options.aerialAlpineTex, 7, 7);
  const concreteTiled = cloneRepeatTex(options.concreteTex, 8, 2);

  // Reusable scratch objects (ZERO per-frame GC allocations!)
  const dummy = new THREE.Object3D();
  const scratchColor = new THREE.Color();

  // Animated element registries
  const waterMaterials: THREE.ShaderMaterial[] = [];
  const auroraMaterials: THREE.ShaderMaterial[] = [];
  const pulsingBeacons: PulsingBeacon[] = [];
  const hndShips: AnimatedShip[] = [];
  const hndBridgeCars: BridgeCarSpec[] = [];
  let hndBridgeCarInst: THREE.InstancedMesh | null = null;
  let hndBridgeGroup: THREE.Group | null = null;
  let hndYurikamomeTrain: THREE.Group | null = null;
  const hndBridgeSpanHalf = 21.5;
  const hndBridgeDeckY = 3.55;
  let lhrModelsLoaded = false;
  let loadLhrLandmarks: (() => void) | null = null;
  const sakuraPetals: SakuraPetalSpec[] = [];
  let sakuraPetalInst: THREE.InstancedMesh | null = null;
  let londonEyePivot: THREE.Group | null = null;
  let yulBarge: AnimatedShip | null = null;
  const kefSteamSprites: SteamPuffSpec[] = [];

  // Weather-reactive ground / roof material lists
  const weatherWetMats: THREE.MeshStandardMaterial[] = [];
  const weatherSnowTintMats: Array<{ mat: THREE.MeshStandardMaterial; baseColor: THREE.Color }> = [];
  const fujiUniformsList: Array<{ uWeatherMist: { value: number }; uSnowBoost: { value: number } }> = [];

  // Helper: create additive glow sprite (zero extra PointLights!)
  const makeGlowSprite = (hex: string, size: number, opacity = 0.85): THREE.Sprite => {
    const mat = trackMat(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: hex,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const sp = new THREE.Sprite(mat);
    sp.scale.set(size, size, 1);
    return sp;
  };

  const makeWaterReflectionQuad = (
    w: number,
    h: number,
    hex: string,
    opacity: number
  ): THREE.Mesh => {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: hex,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), mat);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };

  // Shared materials across worlds
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const darkRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#141b26', roughness: 0.82, metalness: 0.14 })
  );
  const snowRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dcebf7',
      emissive: '#334e68',
      emissiveIntensity: 0.18,
      roughness: 0.72,
      metalness: 0.06,
    })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#78899c', roughness: 0.38, metalness: 0.68 })
  );
  const concreteSeawallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3c4756',
      map: concreteTiled,
      roughness: 0.76,
      metalness: 0.1,
    })
  );
  weatherWetMats.push(concreteSeawallMat);

  const warmEmissiveMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#fde68a', toneMapped: false })
  );
  const cyanEmissiveMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#67e8f9', toneMapped: false })
  );
  const redPaintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#661212',
      emissiveIntensity: 0.38,
      roughness: 0.34,
      metalness: 0.28,
    })
  );
  const whitePaintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      emissive: '#2c3a4f',
      emissiveIntensity: 0.26,
      roughness: 0.42,
      metalness: 0.18,
    })
  );

  const createCityFacadeMat = (
    baseHex: string,
    emissiveHex: string,
    emissiveIntensity: number
  ): THREE.MeshStandardMaterial =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: baseHex,
        map: options.cityFacadeTex,
        emissive: emissiveHex,
        emissiveMap: options.cityFacadeTex,
        emissiveIntensity,
        roughness: 0.46,
        metalness: 0.32,
      })
    );

  /**
   * Builds a rich varied skyline cluster (main glazed shafts + stepped crowns + red aviation strobes)
   * batched into lean InstancedMeshes.
   */
  const buildSkylineCluster = (
    parent: THREE.Group,
    buildings: Array<[number, number, number, number, number]>, // [x, z, w, h, d]
    facadeMat: THREE.MeshStandardMaterial,
    roofMat: THREE.Material,
    tintHexes: string[],
    scenarioKey: string,
    baseY = -0.32
  ): void => {
    if (buildings.length === 0) return;
    const mats = [facadeMat, facadeMat, roofMat, darkRoofMat, facadeMat, facadeMat];
    const mainInst = new THREE.InstancedMesh(unitBoxGeo, mats, buildings.length);
    const crownSpecs: Array<[number, number, number, number, number, number]> = [];
    const stripSpecs: Array<[number, number, number, number, number]> = [];

    for (let i = 0; i < buildings.length; i++) {
      const [bx, bz, bw, bh, bd] = buildings[i];
      dummy.position.set(bx, baseY + bh * 0.5, bz);
      dummy.rotation.set(0, ((i * 37) % 5 === 0 ? 0.18 : 0), 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      mainInst.setMatrixAt(i, dummy.matrix);
      scratchColor.set(tintHexes[i % tintHexes.length]);
      mainInst.setColorAt(i, scratchColor);

      if (bh >= 12.5) {
        const cw = bw * 0.68;
        const cd = bd * 0.68;
        const ch = bh * 0.16;
        crownSpecs.push([bx, baseY + bh + ch * 0.5, bz, cw, ch, cd]);
        if (bh >= 17.5) {
          stripSpecs.push([bx, baseY + bh + ch + 0.18, bz, cw * 0.92, cd * 0.92]);
        }
        if (bh >= 20.0 && i % 2 === 0) {
          const strobe = makeGlowSprite('#ef4444', 2.4, 0.85);
          strobe.position.set(bx, baseY + bh + ch + 1.1, bz);
          parent.add(strobe);
          pulsingBeacons.push({
            sprite: strobe,
            baseScale: 2.3,
            freq: 2.2 + (i % 3) * 0.35,
            phase: i * 1.1,
            scenario: scenarioKey,
          });
        }
      }
    }
    mainInst.instanceMatrix.needsUpdate = true;
    if (mainInst.instanceColor) mainInst.instanceColor.needsUpdate = true;
    parent.add(mainInst);

    if (crownSpecs.length > 0) {
      const crownInst = new THREE.InstancedMesh(unitBoxGeo, mats, crownSpecs.length);
      for (let i = 0; i < crownSpecs.length; i++) {
        const [cx, cy, cz, cw, ch, cd] = crownSpecs[i];
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(cw, ch, cd);
        dummy.updateMatrix();
        crownInst.setMatrixAt(i, dummy.matrix);
      }
      crownInst.instanceMatrix.needsUpdate = true;
      parent.add(crownInst);
    }

    if (stripSpecs.length > 0) {
      const crownStripMat = trackMat(
        new THREE.MeshBasicMaterial({ color: '#fed7aa', toneMapped: false })
      );
      const stripInst = new THREE.InstancedMesh(unitBoxGeo, crownStripMat, stripSpecs.length);
      for (let i = 0; i < stripSpecs.length; i++) {
        const [sx, sy, sz, sw, sd] = stripSpecs[i];
        dummy.position.set(sx, sy, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(sw, 0.22, sd);
        dummy.updateMatrix();
        stripInst.setMatrixAt(i, dummy.matrix);
      }
      stripInst.instanceMatrix.needsUpdate = true;
      parent.add(stripInst);
    }
  };

  /**
   * Builds a sleek miniature illuminated harbor vessel (Tokyo Bay ferry / Yakata-bune / river barge).
   */
  const createVessel = (kind: 'ferry' | 'cargo' | 'yakatabune' | 'barge'): {
    group: THREE.Group;
    wakeMesh: THREE.Mesh;
  } => {
    const g = new THREE.Group();
    const hullMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: kind === 'yakatabune' ? '#3b2316' : '#182230',
        roughness: 0.56,
        metalness: 0.24,
      })
    );
    const len = kind === 'ferry' ? 9.4 : kind === 'cargo' ? 11.5 : kind === 'barge' ? 10.2 : 6.4;
    const wid = kind === 'ferry' ? 2.4 : kind === 'cargo' ? 2.7 : kind === 'barge' ? 2.6 : 1.9;

    // Tapered bow & main hull
    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid, 0.72, len * 0.78)), hullMat);
    hull.position.set(0, 0.32, -len * 0.08);
    const bow = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(wid * 0.62, len * 0.28, 4)), hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1.0, 1.0, 0.52);
    bow.position.set(0, 0.34, len * 0.44);
    g.add(hull, bow);

    if (kind === 'ferry') {
      const deck1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 0.86, 0.82, len * 0.62)), whitePaintMat);
      deck1.position.set(0, 1.05, -0.35);
      const win1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 0.9, 0.34, len * 0.56)), warmEmissiveMat);
      win1.position.set(0, 1.08, -0.35);
      const bridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 0.68, 0.56, 2.2)), whitePaintMat);
      bridge.position.set(0, 1.72, 1.15);
      const funnel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.36, 1.05, 8)), redPaintMat);
      funnel.position.set(0, 1.85, -1.65);
      g.add(deck1, win1, bridge, funnel);
    } else if (kind === 'yakatabune') {
      // Iconic glowing Tokyo Bay pleasure boat with warm paper lantern string!
      const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 0.82, 0.72, len * 0.64)), warmEmissiveMat);
      cabin.position.set(0, 0.96, 0);
      const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 1.04, 0.16, len * 0.74)), darkRoofMat);
      roof.position.set(0, 1.38, 0);
      const lanternGlow = makeGlowSprite('#fb923c', 4.6, 0.75);
      lanternGlow.position.set(0, 1.25, 0);
      g.add(cabin, roof, lanternGlow);
    } else {
      // Cargo coaster / St. Lawrence barge with colorful container deck & lit wheelhouse
      const cargoA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 0.78, 0.68, len * 0.28)), redPaintMat);
      cargoA.position.set(0, 0.96, 1.2);
      const cargoB = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(wid * 0.78, 0.64, len * 0.24)),
        trackMat(new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.52 }))
      );
      cargoB.position.set(0, 0.94, -1.4);
      const wheel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 0.72, 1.2, 1.8)), whitePaintMat);
      wheel.position.set(0, 1.22, -len * 0.32);
      const wheelWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(wid * 0.76, 0.36, 1.1)), warmEmissiveMat);
      wheelWin.position.set(0, 1.52, -len * 0.32);
      g.add(cargoA, cargoB, wheel, wheelWin);
    }

    // Port (red), Starboard (green), and Masthead (warm white) marine navigation lights
    const portLight = makeGlowSprite('#ef4444', 1.35, 0.85);
    portLight.position.set(-wid * 0.56, 1.15, len * 0.18);
    const stbdLight = makeGlowSprite('#22c55e', 1.35, 0.85);
    stbdLight.position.set(wid * 0.56, 1.15, len * 0.18);
    const mastLight = makeGlowSprite('#fef3c7', 1.7, 0.9);
    mastLight.position.set(0, 2.35, len * 0.12);
    g.add(portLight, stbdLight, mastLight);

    // Subtle trailing V-wake shimmer on water surface
    const wakeMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: wakeTex,
        color: '#bae6fd',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const wakeMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wid * 2.6, len * 1.45)), wakeMat);
    wakeMesh.rotation.x = -Math.PI / 2;
    wakeMesh.position.set(0, 0.05, -len * 1.02);
    g.add(wakeMesh);

    return { group: g, wakeMesh };
  };

  /**
   * Builds a continuous unconfined radial FBM landscape mesh (r = 455) cleanly flattened
   * inside the active airport footprint so zero ridges ever intrude on runways or glideslopes!
   */
  const buildUnconfinedTerrain = (cfg: {
    radius: number;
    segs: number;
    seed: number;
    baseY: number;
    maxHeight: number;
    flatBox: { minX: number; maxX: number; minZ: number; maxZ: number; blend: number };
    channelCut?: (x: number, z: number) => number; // 0 = water cut, 1 = full land height
    valleyBias?: (x: number, z: number) => number; // multiplier >= 0
    terraceStep?: number;
    terraceMix?: number;
    baseColor: string;
    midColor: string;
    peakColor: string;
    snowLine: number;
    ridged?: boolean;
  }): THREE.BufferGeometry => {
    const size = cfg.radius * 2;
    const geo = trackGeo(new THREE.PlaneGeometry(size, size, cfg.segs, cfg.segs));
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(cfg.baseColor);
    const cMid = new THREE.Color(cfg.midColor);
    const cPeak = new THREE.Color(cfg.peakColor);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const dist = Math.hypot(wx, wz);

      // Keep outer rim gracefully tapering slightly toward the horizon fog
      const horizonFalloff = 1.0 - smoothstep(cfg.radius * 0.78, cfg.radius * 1.02, dist) * 0.45;

      // Signed distance outside the protected airfield rectangle
      const dx = Math.max(cfg.flatBox.minX - wx, 0, wx - cfg.flatBox.maxX);
      const dz = Math.max(cfg.flatBox.minZ - wz, 0, wz - cfg.flatBox.maxZ);
      const outsideDist = Math.hypot(dx, dz);
      let landMask = smoothstep(0.0, cfg.flatBox.blend, outsideDist);

      // Also keep southern primary approach glideslope clear of high walls right along x=0, z > 28
      if (wz > 26 && Math.abs(wx) < 34) {
        const approachCorridor = smoothstep(14.0, 34.0, Math.abs(wx));
        landMask *= approachCorridor;
      }

      if (cfg.channelCut) {
        landMask *= cfg.channelCut(wx, wz);
      }

      const bias = cfg.valleyBias ? cfg.valleyBias(wx, wz) : 1.0;
      const nVal = cfg.ridged
        ? ridgedFbm2D(wx * 0.011, wz * 0.011, cfg.seed, 5)
        : fbm2D(wx * 0.012, wz * 0.012, cfg.seed, 4);
      const detail = fbm2D(wx * 0.042, wz * 0.042, cfg.seed + 97, 3) * 0.25;

      let h = Math.max(0, (nVal * 0.85 + detail) * cfg.maxHeight * landMask * bias * horizonFalloff);
      if (cfg.terraceStep && cfg.terraceMix && h > 1.2) {
        const st = cfg.terraceStep;
        const stepped = Math.floor(h / st) * st + Math.pow((h % st) / st, 0.58) * st;
        h = THREE.MathUtils.lerp(h, stepped, cfg.terraceMix);
      }

      const y = cfg.baseY + h;
      pos.setY(i, y);

      const hNorm = Math.min(1, h / Math.max(1, cfg.maxHeight * 0.82));
      const colorNoise = (valueNoise2D(wx * 0.05, wz * 0.05, cfg.seed + 211) - 0.5) * 0.16;
      tmp.copy(cBase).lerp(cMid, smoothstep(0.06, 0.44, hNorm));
      tmp.lerp(cPeak, smoothstep(cfg.snowLine - 0.1, cfg.snowLine + 0.14, hNorm + colorNoise));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  };

  // ==========================================================================
  // SCENARIO GROUPS (ALL 6 PRE-BUILT, INSTANTANEOUS TOGGLE IN setScenario!)
  // ==========================================================================
  const scenarioGroups: Record<string, THREE.Group> = {
    hnd: new THREE.Group(),
    lhr: new THREE.Group(),
    yul: new THREE.Group(),
    osl: new THREE.Group(),
    kef: new THREE.Group(),
    pbh: new THREE.Group(),
  };
  for (const [key, grp] of Object.entries(scenarioGroups)) {
    grp.name = `RegionalWorld_${key.toUpperCase()}`;
    grp.visible = key === activeScenario;
    root.add(grp);
  }

  // ==========================================================================
  // 1. FLAGSHIP WORLD: HND — TOKYO HANEDA INTERNATIONAL (东京羽田 · 东京湾富士山樱花)
  // ==========================================================================
  {
    const hnd = scenarioGroups.hnd;

    // 1A. Vast Shimmering Animated Tokyo Bay Ocean (r = 465, y = -0.38, seamless FogExp2 horizon!)
    const tokyoBayMat = trackMat(
      createAnimatedWaterMaterial({
        deepColor: '#050d1e',
        shallowColor: '#0d2240',
        specColor: '#f8b4cb', // subtle twilight rose-moonlight sheen across Tokyo Bay
        cityGlowColorA: '#f59e0b',
        cityGlowColorB: '#38bdf8',
        lightDir: new THREE.Vector3(-0.34, 0.36, -0.86),
        enableIslandFoam: true,
        enableCityReflections: true,
      })
    );
    waterMaterials.push(tokyoBayMat);
    const tokyoBayOcean = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(465, 72)), tokyoBayMat);
    tokyoBayOcean.rotation.x = -Math.PI / 2;
    tokyoBayOcean.position.set(0, -0.38, -24);
    hnd.add(tokyoBayOcean);

    // 1B. Reclaimed Haneda Island Armored Concrete Rip-Rap Coping & 180+ Japanese Tetrapods!
    // Aligned millimeter-cleanly OUTSIDE worldEnv.ts's reclaimed airfield island (x ∈ [-32.45, +34.45], z ∈ [-42.45, +34.45])
    // and wrapping the raised East Sakura Landside Promenade (x ∈ [+34.45, +43.4], z ∈ [-28.2, +20.2])!
    const seawallSegments: Array<[number, number, number, number]> = [
      // [cx, cz, width, depth] — armored lower water-edge apron bench (y = -0.36) supporting the tetrapods!
      [-33.15, -4.0, 1.4, 77.6], // West bay rip-rap bench
      [1.0, -43.15, 68.4, 1.4], // North bay rip-rap bench (flush outside z=-42.45, clear of D-Runway 05!)
      [-19.8, 35.15, 26.8, 1.4], // South-West bay bench
      [20.8, 35.15, 28.4, 1.4], // South-East bay bench (open gap x ∈ [-6.4, +6.6] for over-water ALSF-2 pier!)
      [35.15, -35.8, 1.4, 14.0], // North-East bench above Sakura park
      [35.15, 27.8, 1.4, 14.0], // South-East bench below Sakura park
      [44.0, -4.0, 1.4, 49.4], // East outer Sakura waterfront bench
    ];
    for (const [sx, sz, sw, sd] of seawallSegments) {
      const wall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(sw, 0.34, sd)),
        concreteSeawallMat
      );
      wall.position.set(sx, -0.32, sz);
      hnd.add(wall);
    }

    // Batched Japanese Concrete Tetrapods lining the outer waterline of the reclaimed airport island!
    const tetrapodGeo = trackGeo(buildTetrapodGeometry());
    const tetrapodMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#4e5968',
        roughness: 0.86,
        metalness: 0.08,
      })
    );
    weatherWetMats.push(tetrapodMat);

    const tetraRand = mulberry32(3411);
    const tetraCoords: Array<[number, number, number]> = [];
    // West seawall waterline (outside x = -32.45)
    for (let z = -42.5; z <= 34.5; z += 1.5) {
      tetraCoords.push([-33.55 - tetraRand() * 0.75, -0.24 + tetraRand() * 0.14, z + (tetraRand() - 0.5) * 0.4]);
    }
    // North seawall waterline (outside z = -42.45)
    for (let x = -32.5; x <= 34.5; x += 1.55) {
      tetraCoords.push([x + (tetraRand() - 0.5) * 0.4, -0.24 + tetraRand() * 0.14, -43.55 - tetraRand() * 0.7]);
    }
    // South seawall waterlines (outside z = +34.45, clean open channel under ALSF-2 approach pier!)
    for (let x = -32.5; x <= -7.0; x += 1.55) {
      tetraCoords.push([x, -0.24 + tetraRand() * 0.14, 35.55 + tetraRand() * 0.7]);
    }
    for (let x = 7.2; x <= 34.5; x += 1.55) {
      tetraCoords.push([x, -0.24 + tetraRand() * 0.14, 35.55 + tetraRand() * 0.7]);
    }
    // East outer Sakura promenade & flank waterlines
    for (let z = -28.0; z <= 20.0; z += 1.65) {
      tetraCoords.push([44.45 + tetraRand() * 0.7, -0.24 + tetraRand() * 0.14, z]);
    }
    for (let z = -42.0; z <= -29.5; z += 1.8) {
      tetraCoords.push([35.55 + tetraRand() * 0.65, -0.24 + tetraRand() * 0.14, z]);
    }
    for (let z = 21.5; z <= 34.2; z += 1.8) {
      tetraCoords.push([35.55 + tetraRand() * 0.65, -0.24 + tetraRand() * 0.14, z]);
    }

    const tetraInst = new THREE.InstancedMesh(tetrapodGeo, tetrapodMat, tetraCoords.length);
    for (let i = 0; i < tetraCoords.length; i++) {
      const [tx, ty, tz] = tetraCoords[i];
      const sc = 0.78 + tetraRand() * 0.48;
      dummy.position.set(tx, ty, tz);
      dummy.rotation.set(tetraRand() * Math.PI, tetraRand() * Math.PI, tetraRand() * Math.PI);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      tetraInst.setMatrixAt(i, dummy.matrix);
      const shade = 0.78 + tetraRand() * 0.28;
      scratchColor.setRGB(shade, shade, shade * 1.03);
      tetraInst.setColorAt(i, scratchColor);
    }
    tetraInst.instanceMatrix.needsUpdate = true;
    if (tetraInst.instanceColor) tetraInst.instanceColor.needsUpdate = true;
    hnd.add(tetraInst);

    // Subtle seawall corner marine warning markers seated cleanly on the outer island corners!
    for (const [bx, bz, col] of [
      [-32.6, -42.5, '#f59e0b'],
      [-32.6, 34.5, '#ef4444'],
      [34.6, -42.5, '#34d399'],
      [34.6, 34.5, '#f59e0b'],
      [43.4, -28.0, '#34d399'],
      [43.4, 20.0, '#f59e0b'],
    ] as Array<[number, number, string]>) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 1.15, 6)), steelMat);
      post.position.set(bx, 0.45, bz);
      const sp = makeGlowSprite(col, 1.8, 0.85);
      sp.position.set(bx, 1.15, bz);
      hnd.add(post, sp);
      pulsingBeacons.push({ sprite: sp, baseScale: 1.75, freq: 1.8, phase: bx * 0.1, scenario: 'hnd' });
    }

    // 1C. Grand Volcanic-Ribbed Snow-Capped MT. FUJI + Misty Western Foothills (x = -74, z = -174)
    const fujiGroup = new THREE.Group();
    fujiGroup.position.set(-74, -0.4, -174);

    // Authentic concave parabolic volcanic silhouette with caldera summit dip
    const fujiPts: THREE.Vector2[] = [];
    const fujiH = 54.0;
    const fujiSteps = 28;
    for (let i = 0; i <= fujiSteps; i++) {
      const t = i / fujiSteps;
      const r = 6.2 + Math.pow(1 - t, 1.72) * 58.0;
      const y = i === fujiSteps ? fujiH - 1.4 : t * fujiH;
      fujiPts.push(new THREE.Vector2(r, y));
    }
    const fujiGeo = trackGeo(new THREE.LatheGeometry(fujiPts, 68));
    const fPos = fujiGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const vx = fPos.getX(i);
      const vy = fPos.getY(i);
      const vz = fPos.getZ(i);
      const rad = Math.hypot(vx, vz);
      if (rad > 1.2) {
        const ang = Math.atan2(vz, vx);
        const hNorm = THREE.MathUtils.clamp(vy / fujiH, 0, 1);
        const env = Math.sin(hNorm * Math.PI);
        const gully =
          (Math.sin(ang * 13.0 + hNorm * 1.6) * 1.45 +
            Math.cos(ang * 21.0 - hNorm * 2.4) * 0.82 +
            Math.sin(ang * 7.0 + 0.5) * 1.65) *
          env;
        // Subtle Hoei-zan volcanic shoulder bulge on the southeast flank!
        const hoeiBulge =
          Math.exp(-Math.pow((ang - 0.65) * 3.2, 2.0)) *
          Math.exp(-Math.pow((hNorm - 0.54) * 5.2, 2.0)) *
          5.2;
        const sc = (rad + gully + hoeiBulge) / rad;
        fPos.setX(i, vx * sc);
        fPos.setZ(i, vz * sc);
      }
    }
    fujiGeo.computeVertexNormals();

    const fujiMat = trackMat(
      new THREE.ShaderMaterial({
        fog: true,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uBaseCol: { value: new THREE.Color('#131932') },
          uSlopeCol: { value: new THREE.Color('#2a2d4e') },
          uSnowCol: { value: new THREE.Color('#fce8f3') },
          uAlpenglowCol: { value: new THREE.Color('#fda4af') },
          uSunDir: { value: new THREE.Vector3(-0.36, 0.42, 0.82).normalize() },
          uWeatherMist: { value: 0.22 },
          uSnowBoost: { value: 0.0 },
        },
        vertexShader: `
          #include <fog_pars_vertex>
          varying vec3 vLocalPos;
          varying vec3 vNormalW;
          void main() {
            vLocalPos = position;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }
        `,
        fragmentShader: `
          #include <fog_pars_fragment>
          uniform vec3 uBaseCol;
          uniform vec3 uSlopeCol;
          uniform vec3 uSnowCol;
          uniform vec3 uAlpenglowCol;
          uniform vec3 uSunDir;
          uniform float uWeatherMist;
          uniform float uSnowBoost;
          varying vec3 vLocalPos;
          varying vec3 vNormalW;
          void main() {
            float y = vLocalPos.y;
            float ang = atan(vLocalPos.z, vLocalPos.x);
            // Natural snow fingers reaching down the volcanic erosion gullies
            float fingers =
              sin(ang * 13.0 + y * 0.045) * 3.8 +
              cos(ang * 21.0 - y * 0.03) * 1.95 +
              sin(ang * 5.0) * 2.2;
            float snowThresh = 32.5 - uSnowBoost * 6.5 + fingers;
            float snow = smoothstep(snowThresh - 2.6, snowThresh + 3.2, y);

            vec3 N = normalize(vNormalW);
            float ndl = max(dot(N, normalize(uSunDir)), 0.0);
            float shade = 0.42 + 0.58 * ndl;

            vec3 rock = mix(uBaseCol, uSlopeCol, smoothstep(4.0, 34.0, y));
            vec3 snowLit = mix(uSnowCol, uAlpenglowCol, smoothstep(0.35, 0.92, ndl) * 0.34);
            vec3 col = mix(rock, snowLit, snow) * shade;

            // Soft low-elevation twilight bay mist hugging Mt. Fuji's base
            float baseMist = 1.0 - smoothstep(0.0, 16.0, y);
            col = mix(col, vec3(0.18, 0.14, 0.28), baseMist * (0.48 + uWeatherMist * 0.3));

            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            // Apply partial scene fog so Mt. Fuji's snowcap stays majestically legible at horizon distance
            #ifdef USE_FOG
              #ifdef FOG_EXP2
                float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
              #else
                float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
              #endif
              float summitProtect = mix(0.86, 0.56, smoothstep(24.0, 50.0, y));
              gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor * summitProtect, 0.0, 0.92));
            #endif
          }
        `,
      })
    );
    fujiUniformsList.push({
      uWeatherMist: fujiMat.uniforms.uWeatherMist,
      uSnowBoost: fujiMat.uniforms.uSnowBoost,
    });
    const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
    fujiGroup.add(fujiMesh);

    // Sculpted rolling western foothills (Hakone / Tanzawa ridges) grounding Mt. Fuji into the western bay shore
    const foothillGeo = trackGeo(new THREE.PlaneGeometry(210, 145, 52, 32));
    foothillGeo.rotateX(-Math.PI / 2);
    const fhPos = foothillGeo.attributes.position;
    const fhCols = new Float32Array(fhPos.count * 3);
    const cFootLow = new THREE.Color('#11182c');
    const cFootHigh = new THREE.Color('#232944');
    for (let i = 0; i < fhPos.count; i++) {
      const lx = fhPos.getX(i);
      const lz = fhPos.getZ(i);
      const edgeX = smoothstep(-105, -72, lx) * smoothstep(105, 68, lx);
      const edgeZ = smoothstep(-72, -45, lz) * smoothstep(72, 32, lz);
      const ridge = ridgedFbm2D((lx - 134) * 0.016, (lz - 184) * 0.016, 419, 4);
      const h = ridge * 19.5 * edgeX * edgeZ;
      fhPos.setY(i, -0.42 + h);
      scratchColor.copy(cFootLow).lerp(cFootHigh, smoothstep(1.0, 14.0, h));
      fhCols[i * 3] = scratchColor.r;
      fhCols[i * 3 + 1] = scratchColor.g;
      fhCols[i * 3 + 2] = scratchColor.b;
    }
    foothillGeo.setAttribute('color', new THREE.BufferAttribute(fhCols, 3));
    foothillGeo.computeVertexNormals();
    const foothillMesh = new THREE.Mesh(
      foothillGeo,
      trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05 }))
    );
    foothillMesh.position.set(-134, 0, -184);
    hnd.add(fujiGroup, foothillMesh);

    // 1D. Glowing Tokyo Waterfront Landmass (Minato / Shinagawa / Odaiba) + Hero Sculta Tokyo Tower!
    // Curving reclaimed bayfront quay along the far north-east shoreline (z = -126..-238, x = -28..+215)
    const tokyoShoreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2a334d',
        map: aerialCityTiled,
        emissive: '#3d2a4e',
        emissiveMap: aerialCityTiled,
        emissiveIntensity: 0.58,
        roughness: 0.78,
        metalness: 0.14,
      })
    );
    weatherSnowTintMats.push({ mat: tokyoShoreMat, baseColor: new THREE.Color('#2a334d') });

    const northQuay = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(250, 0.78, 128)), tokyoShoreMat);
    northQuay.position.set(82, -0.34, -190);
    // Odaiba reclaimed island pier extending closer to the Rainbow Bridge north anchorage
    const odaibaPier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(92, 0.76, 46)), tokyoShoreMat);
    odaibaPier.position.set(86, -0.34, -118);
    // Far Western Yokohama / Kawasaki distant coastal lights peninsula
    const kawasakiShore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(84, 0.72, 185)), tokyoShoreMat);
    kawasakiShore.position.set(-154, -0.36, -54);
    hnd.add(northQuay, odaibaPier, kawasakiShore);

    // Waterfront promenade light strip along the bayfront edge + warm glow reflection on water
    const quayEdgeMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fbbf24', toneMapped: false }));
    const quayStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(210, 0.14, 0.45)), quayEdgeMat);
    quayStrip.position.set(66, 0.12, -126.2);
    const odaibaStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(88, 0.14, 0.45)), cyanEmissiveMat);
    odaibaStrip.position.set(86, 0.12, -95.2);
    const waterfrontRefl = makeWaterReflectionQuad(165, 22, '#f59e0b', 0.24);
    waterfrontRefl.position.set(36, -0.32, -115);
    hnd.add(quayStrip, odaibaStrip, waterfrontRefl);

    // Hero Sculta CAD `landmark-tokyo.glb` (Tokyo Tower, scale = 2.8 -> height ~43.4!)
    const tokyoTowerAnchor = new THREE.Group();
    tokyoTowerAnchor.position.set(14, 0.04, -138);
    tokyoTowerAnchor.scale.setScalar(2.8);
    hnd.add(tokyoTowerAnchor);

    // Procedural fallback Tokyo Tower (hidden seamlessly the moment Sculta CAD `landmark-tokyo.glb` loads!)
    const tokyoFallback = new THREE.Group();
    const ttRedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e03c28',
        emissive: '#6e140a',
        emissiveIntensity: 0.48,
        roughness: 0.36,
        metalness: 0.52,
      })
    );
    const ttWhiteMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#4b5563',
        emissiveIntensity: 0.36,
        roughness: 0.34,
        metalness: 0.44,
      })
    );
    const ttSegs: Array<[number, number, number, number, boolean]> = [
      [2.1, 1.35, 3.4, 1.7, true],
      [1.35, 0.92, 2.8, 4.8, false],
      [0.92, 0.6, 3.2, 7.8, true],
      [0.6, 0.34, 2.4, 10.6, false],
      [0.34, 0.08, 3.7, 13.65, true],
    ];
    for (const [rb, rt, hh, yy, isRed] of ttSegs) {
      const m = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rt, rb, hh, 4)), isRed ? ttRedMat : ttWhiteMat);
      m.rotation.y = Math.PI / 4;
      m.position.y = yy;
      tokyoFallback.add(m);
    }
    tokyoTowerAnchor.add(tokyoFallback);

    // Warm observation deck window bands & red aviation beacon anchored to exact #176 coordinates!
    const ttMainBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.54, 0.42, 2.54)), warmEmissiveMat);
    ttMainBand.position.y = 6.24;
    const ttTopBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.3, 1.3)), warmEmissiveMat);
    ttTopBand.position.y = 10.74;
    const ttSpireStrobe = makeGlowSprite('#ff3b30', 2.2, 0.95);
    ttSpireStrobe.position.set(0, 15.55, 0);
    const ttDeckAura = makeGlowSprite('#fb923c', 5.2, 0.42);
    ttDeckAura.position.set(0, 6.24, 0);
    tokyoTowerAnchor.add(ttMainBand, ttTopBand, ttSpireStrobe, ttDeckAura);
    pulsingBeacons.push({
      sprite: ttSpireStrobe,
      baseScale: 2.2,
      freq: 2.6,
      phase: 0.4,
      scenario: 'hnd',
    });

    // Warm scarlet-amber tower reflection shimmering on Tokyo Bay in front of Minato shore
    const towerWaterRefl = makeWaterReflectionQuad(16, 44, '#fb7185', 0.24);
    towerWaterRefl.position.set(14, -0.31, -108);
    hnd.add(towerWaterRefl);

    // Load museum-grade Sculta CAD `landmark-tokyo.glb`
    gltfLoader.load(
      `${base}models/landmark-tokyo.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        const ttSpireMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: '#e2e8f0',
            emissive: '#334155',
            emissiveIntensity: 0.35,
            roughness: 0.28,
            metalness: 0.72,
          })
        );
        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const nm = mesh.name || obj.parent?.name || '';
          const oldMat = mesh.material;
          if (nm.includes('TowerLegsRed') || nm.includes('TopDeck')) {
            mesh.material = ttRedMat;
          } else if (nm.includes('MainDeck') || nm.includes('TowerShaftWhite')) {
            mesh.material = ttWhiteMat;
          } else if (nm.includes('Spire')) {
            mesh.material = ttSpireMat;
          } else {
            mesh.material = ttRedMat;
          }
          trackGeo(mesh.geometry);
          disposeMaterial(oldMat);
        });
        tokyoFallback.visible = false;
        tokyoTowerAnchor.add(gltf.scene);
      },
      undefined,
      () => {
        // Keep procedural fallback silently on error
      }
    );

    // Layered Tokyo Waterfront Skyline (Minato / Shinagawa / Odaiba / Shibaura — 76 varied towers!)
    const tokyoFacadeMat = createCityFacadeMat('#7c8fb0', '#ffd29d', 0.84);
    const tokyoTints = ['#93a8c9', '#a5b4fc', '#cbd5e1', '#e2c5b8', '#8ba7c7'];
    const cityRand = mulberry32(8023);
    const tokyoBuildings: Array<[number, number, number, number, number]> = [];

    // Hero Minato / Shinagawa high-rise skyline flanking Tokyo Tower (leaving clear visual frame right around Tokyo Tower!)
    const heroClusters: Array<[number, number, number, number]> = [
      // [centerX, centerZ, count, maxH]
      [-18, -148, 12, 22],
      [44, -146, 16, 26],
      [90, -142, 16, 24],
      [138, -148, 12, 18],
      [76, -116, 10, 16], // Odaiba bayfront towers
      [-140, -68, 12, 14], // Distant Kawasaki / Yokohama industrial bayfront
    ];
    for (const [cx, cz, count, maxH] of heroClusters) {
      for (let i = 0; i < count; i++) {
        const bx = cx + (cityRand() - 0.5) * 44;
        const bz = cz + (cityRand() - 0.5) * 28;
        // Keep clear breathing room right around Tokyo Tower base (+14, -138)
        if (Math.hypot(bx - 14, bz + 138) < 13.5) continue;
        const bw = 4.2 + cityRand() * 5.2;
        const bd = 4.0 + cityRand() * 4.8;
        const bh = 6.5 + Math.pow(cityRand(), 0.78) * (maxH - 6.5);
        tokyoBuildings.push([bx, bz, bw, bh, bd]);
      }
    }
    buildSkylineCluster(hnd, tokyoBuildings, tokyoFacadeMat, darkRoofMat, tokyoTints, 'hnd', 0.02);

    // 4 Iconic Oi Container Terminal Red-and-White Port Gantry Cranes on the Eastern Bay Pier!
    const craneGroup = new THREE.Group();
    const portPier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(58, 0.7, 22)), concreteSeawallMat);
    portPier.position.set(118, -0.3, -52);
    craneGroup.add(portPier);
    for (let c = 0; c < 4; c++) {
      const cx = 96 + c * 14.5;
      const cz = -52;
      const legL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 9.8, 0.45)), redPaintMat);
      legL.position.set(cx - 1.6, 4.9, cz);
      const legR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 9.8, 0.45)), whitePaintMat);
      legR.position.set(cx + 1.6, 4.9, cz);
      const boom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.55, 13.5)), redPaintMat);
      boom.position.set(cx, 8.6, cz - 2.6);
      const apex = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.0, 0.45, 0.45)), whitePaintMat);
      apex.position.set(cx, 9.9, cz);
      const flood = makeGlowSprite('#fde68a', 2.6, 0.65);
      flood.position.set(cx, 8.3, cz - 5.2);
      craneGroup.add(legL, legR, boom, apex, flood);
    }
    hnd.add(craneGroup);

    // 1E. Illuminated TOKYO BAY RAINBOW SUSPENSION BRIDGE (`landmark-bridge.glb` + gliding car headlights!)
    // Placed cleanly across the East-North Tokyo Bay shipping channel (+48, -0.35, -96), rotY = -0.30, scale = 1.65!
    // 100% clear of D-Runway 05 departure climb corridor and heroically visible from Lobby & Cockpit!
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(48, -0.35, -96);
    bridgeGroup.rotation.y = -0.3;
    const bridgeScale = 1.65;
    bridgeGroup.scale.setScalar(bridgeScale);
    hnd.add(bridgeGroup);
    hndBridgeGroup = bridgeGroup;

    const bridgeTowerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        emissive: '#385d87',
        emissiveIntensity: 0.46,
        roughness: 0.36,
        metalness: 0.56,
      })
    );
    const bridgeDeckMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1e293b',
        emissive: '#172554',
        emissiveIntensity: 0.28,
        roughness: 0.54,
        metalness: 0.48,
      })
    );
    const bridgeCableMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#dbeafe',
        emissive: '#38bdf8',
        emissiveIntensity: 0.62,
        roughness: 0.28,
        metalness: 0.64,
      })
    );

    // High-craft Procedural Suspension Bridge Fallback (hidden seamlessly when `landmark-bridge.glb` loads!)
    const bridgeFallback = new THREE.Group();
    const deckMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44.0, 0.62, 3.2)), bridgeDeckMat);
    deckMesh.position.y = 3.4;
    bridgeFallback.add(deckMesh);

    // Glowing expressway side fascia lights
    for (const sz of [-1.62, 1.62]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44.0, 0.14, 0.1)), warmEmissiveMat);
      strip.position.set(0, 3.62, sz);
      bridgeFallback.add(strip);
    }

    // Twin tapered H-frame suspension towers at x = ±11.2
    for (const tx of [-11.2, 11.2]) {
      // Concrete water caisson footing
      const caisson = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.6, 5.4)), concreteSeawallMat);
      caisson.position.set(tx, 0.4, 0);
      bridgeFallback.add(caisson);

      for (const tz of [-1.72, 1.72]) {
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.44, 11.4, 8)), bridgeTowerMat);
        leg.position.set(tx, 5.8, tz);
        bridgeFallback.add(leg);
      }
      for (const cy of [5.8, 8.6, 11.1]) {
        const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.42, 3.65)), bridgeTowerMat);
        beam.position.set(tx, cy, 0);
        bridgeFallback.add(beam);
      }
    }

    // Smooth catenary main suspension cables & vertical suspender hangers on BOTH sides (z = ±1.72)
    const buildCatenarySpan = (x0: number, x1: number, y0: number, y1: number, sag: number, zOff: number): void => {
      const pts: THREE.Vector3[] = [];
      const segs = 16;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const x = THREE.MathUtils.lerp(x0, x1, u);
        const yLin = THREE.MathUtils.lerp(y0, y1, u);
        const y = yLin - Math.sin(u * Math.PI) * sag;
        pts.push(new THREE.Vector3(x, y, zOff));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 18, 0.11, 6, false)), bridgeCableMat);
      bridgeFallback.add(tube);

      // Vertical suspender hangers down to deck (y = 3.5)
      for (let s = 2; s < segs; s += 2) {
        const p = pts[s];
        const hLen = Math.max(0.2, p.y - 3.5);
        const hanger = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, hLen, 4)), bridgeCableMat);
        hanger.position.set(p.x, 3.5 + hLen * 0.5, zOff);
        bridgeFallback.add(hanger);
      }
    };
    for (const zOff of [-1.72, 1.72]) {
      buildCatenarySpan(-11.2, 11.2, 11.3, 11.3, 6.2, zOff); // Center main span
      buildCatenarySpan(-22.0, -11.2, 3.8, 11.3, 1.6, zOff); // Left side span
      buildCatenarySpan(11.2, 22.0, 11.3, 3.8, 1.6, zOff); // Right side span
    }
    bridgeGroup.add(bridgeFallback);

    // Approach viaduct piers joining seamlessly to `landmark-bridge.glb` anchorages (x = ±22.2, y = 3.46)
    for (const endSign of [-1, 1]) {
      const ramp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.0, 0.48, 2.75)), bridgeDeckMat);
      ramp.position.set(endSign * 29.8, 2.38, 0);
      ramp.rotation.z = -endSign * 0.13;
      const pierA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 3.1, 2.9)), concreteSeawallMat);
      pierA.position.set(endSign * 25.0, 1.35, 0);
      const pierB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 2.1, 2.9)), concreteSeawallMat);
      pierB.position.set(endSign * 34.8, 0.85, 0);
      bridgeGroup.add(ramp, pierA, pierB);
    }

    // Exact #184 Tower Aviation Beacons (x = ±10.50, y = 11.95, z = ±1.60) & Pier Waterline Uplights!
    let beaconIdx = 0;
    for (const tx of [-10.5, 10.5]) {
      for (const tz of [-1.6, 1.6]) {
        const strobe = makeGlowSprite('#ff3b30', 1.45, 0.94);
        strobe.position.set(tx, 11.95, tz);
        bridgeGroup.add(strobe);
        pulsingBeacons.push({
          sprite: strobe,
          baseScale: 1.45,
          freq: 2.15,
          phase: beaconIdx * 0.75,
          scenario: 'hnd',
        });
        beaconIdx += 1;
      }
      // Subtle cyan-white architectural uplight halos on the twin H-frame towers & maritime caissons
      const towerHalo = makeGlowSprite('#38bdf8', 7.0, 0.34);
      towerHalo.position.set(tx, 7.2, 0);
      bridgeGroup.add(towerHalo);
      for (const pz of [-2.8, 2.8]) {
        const pierHalo = makeGlowSprite('#bae6fd', 3.4, 0.36);
        pierHalo.position.set(tx, 0.5, pz);
        bridgeGroup.add(pierHalo);
      }
    }

    // Exact #184 Double-Arm Expressway Streetlamp Glow Sprites (16 warm lamps at y = 4.45, z = ±0.32!)
    const lampXs = [-18, -13.5, -7.5, -2.5, 2.5, 7.5, 13.5, 18];
    for (let i = 0; i < lampXs.length; i++) {
      const lx = lampXs[i];
      for (const lz of [-0.32, 0.32]) {
        const lamp = makeGlowSprite('#fde68a', 1.35, 0.72);
        lamp.position.set(lx, 4.45, lz);
        bridgeGroup.add(lamp);
      }
    }

    // 14 Gliding Express Car Headlights & Taillights locked to exact #184 lanes (y = 3.55, z = ±0.65, x ∈ [-21.5, +21.5])!
    const carMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    const carCount = 14;
    hndBridgeCarInst = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(0.68, 0.22, 0.36)), carMat, carCount);
    for (let i = 0; i < carCount; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const isHeadlight = i < carCount / 2;
      hndBridgeCars.push({
        laneZ: dir > 0 ? -0.65 : 0.65,
        dir,
        speed: 4.8 + (i % 4) * 1.15,
        phase: (i / carCount) * 43.0,
        isHeadlight,
      });
      scratchColor.set(isHeadlight ? '#fef3c7' : '#fb7185');
      hndBridgeCarInst.setColorAt(i, scratchColor);
    }
    if (hndBridgeCarInst.instanceColor) hndBridgeCarInst.instanceColor.needsUpdate = true;
    bridgeGroup.add(hndBridgeCarInst);

    // Authentic Glowing Yurikamome Bay Transit Train gliding through the open lower truss deck (#184: y = 2.52, z = +0.55)!
    const yuriTrain = new THREE.Group();
    const yuriBodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        emissive: '#38bdf8',
        emissiveIntensity: 0.42,
        roughness: 0.32,
        metalness: 0.45,
      })
    );
    for (let car = 0; car < 4; car++) {
      const cx = (car - 1.5) * 1.35;
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.44, 0.46)), yuriBodyMat);
      body.position.set(cx, 0.22, 0);
      const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 0.18, 0.5)), warmEmissiveMat);
      win.position.set(cx, 0.28, 0);
      yuriTrain.add(body, win);
    }
    const yuriHead = makeGlowSprite('#e0f2fe', 1.5, 0.85);
    yuriHead.position.set(2.7, 0.24, 0);
    yuriTrain.add(yuriHead);
    yuriTrain.position.set(0, 2.52, 0.55);
    bridgeGroup.add(yuriTrain);
    hndYurikamomeTrain = yuriTrain;

    // Shimmering Rainbow Bridge reflection streak on Tokyo Bay water directly below
    const bridgeRefl = makeWaterReflectionQuad(76, 16, '#38bdf8', 0.28);
    bridgeRefl.position.set(48, -0.31, -96);
    bridgeRefl.rotation.z = -0.3;
    hnd.add(bridgeRefl);

    // Seamlessly upgrade bridge to museum-grade Sculta CAD `public/models/landmark-bridge.glb` (#184)!
    gltfLoader.load(
      `${base}models/landmark-bridge.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const nm = mesh.name || obj.parent?.name || '';
          const oldMat = mesh.material;
          if (nm.includes('BridgeTowers') || nm.includes('Tower')) {
            mesh.material = bridgeTowerMat;
          } else if (nm.includes('BridgeCables') || nm.includes('Cable') || nm.includes('Hanger')) {
            mesh.material = bridgeCableMat;
          } else {
            mesh.material = bridgeDeckMat;
          }
          trackGeo(mesh.geometry);
          disposeMaterial(oldMat);
        });
        bridgeFallback.visible = false;
        bridgeGroup.add(gltf.scene);
      },
      undefined,
      () => {
        // Gracefully keep our high-craft sculpted procedural suspension bridge fallback!
      }
    );

    // 1F. 3 Living Animated Tokyo Bay Harbor Ferries & Yakata-bune Boat gliding across the bay!
    const shipConfigs: Array<{
      kind: 'ferry' | 'cargo' | 'yakatabune';
      startX: number;
      startZ: number;
      endX: number;
      endZ: number;
      speed: number;
      phase: number;
    }> = [
      // Bay ferry gliding smoothly right under the Rainbow Bridge channel!
      { kind: 'ferry', startX: 12, startZ: -74, endX: 96, endZ: -116, speed: 0.022, phase: 0.15 },
      // Cargo coaster cruising the open western Tokyo Bay channel toward Mt. Fuji horizon!
      { kind: 'cargo', startX: -66, startZ: 62, endX: -54, endZ: -115, speed: 0.017, phase: 0.42 },
      // Warm lantern-lit Japanese Yakata-bune pleasure boat gliding along the eastern bay!
      { kind: 'yakatabune', startX: 74, startZ: 36, endX: 62, endZ: -64, speed: 0.026, phase: 0.72 },
    ];
    for (let i = 0; i < shipConfigs.length; i++) {
      const sc = shipConfigs[i];
      const { group: shipGroup, wakeMesh } = createVessel(sc.kind);
      shipGroup.position.set(sc.startX, -0.34, sc.startZ);
      hnd.add(shipGroup);
      hndShips.push({
        group: shipGroup,
        wakeMesh,
        startX: sc.startX,
        startZ: sc.startZ,
        endX: sc.endX,
        endZ: sc.endZ,
        speed: sc.speed,
        phase: sc.phase,
        bobPhase: i * 2.1,
      });
    }

    // 1G. Twin Red-and-White Harbor Breakwater Lighthouses on Armored Stone Piers!
    const lighthouses: Array<[number, number, string]> = [
      [-44, -56, '#ef4444'], // West breakwater (port red)
      [42, -74, '#34d399'], // East channel breakwater (starboard emerald, clear of D-Runway!)
    ];
    for (let i = 0; i < lighthouses.length; i++) {
      const [lx, lz, beaconHex] = lighthouses[i];
      const lh = new THREE.Group();
      lh.position.set(lx, -0.35, lz);
      const stoneMound = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 4.1, 1.0, 9)), concreteSeawallMat);
      stoneMound.position.y = 0.4;
      const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.55, 0.88, 5.2, 12)), whitePaintMat);
      shaft.position.y = 3.2;
      const bandA = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.68, 0.76, 1.1, 12)), redPaintMat);
      bandA.position.y = 2.6;
      const bandB = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.58, 0.64, 0.9, 12)), redPaintMat);
      bandB.position.y = 4.6;
      const lanternRoom = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.56, 0.56, 0.78, 10)), warmEmissiveMat);
      lanternRoom.position.y = 6.15;
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.72, 0.65, 10)), redPaintMat);
      cap.position.y = 6.85;
      const glow = makeGlowSprite(beaconHex, 4.2, 0.95);
      glow.position.y = 6.2;
      const refl = makeWaterReflectionQuad(7.5, 7.5, beaconHex, 0.34);
      refl.position.y = 0.06;
      lh.add(stoneMound, shaft, bandA, bandB, lanternRoom, cap, glow, refl);
      hnd.add(lh);
      pulsingBeacons.push({
        sprite: glow,
        baseScale: 4.2,
        freq: 1.5 + i * 0.4,
        phase: i * 1.9,
        scenario: 'hnd',
      });
    }

    // 1H. Organic Multi-Cluster Branching SAKURA CHERRY-BLOSSOM PARK & 160 Drifting Petals!
    // Solid reclaimed waterfront garden terrace abutting east seawall (x ∈ [+34.45, +43.4], z ∈ [-28.2, +20.2])
    const parkBaseMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#1b2c24', roughness: 0.9, metalness: 0.04 })
    );
    weatherSnowTintMats.push({ mat: parkBaseMat, baseColor: new THREE.Color('#1b2c24') });

    const parkFoundation = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 0.62, 48.6)), concreteSeawallMat);
    parkFoundation.position.set(38.9, -0.28, -4.0);
    const parkBed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 0.16, 47.4)), parkBaseMat);
    parkBed.position.set(38.9, 0.04, -4.0);
    const walkway = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.18, 45.2)), concreteSeawallMat);
    walkway.position.set(36.0, 0.045, -4.0);
    const pinkSheen = makeWaterReflectionQuad(9.2, 46.0, '#f472b6', 0.2);
    pinkSheen.position.set(38.9, 0.135, -4.0);
    hnd.add(parkFoundation, parkBed, walkway, pinkSheen);

    // 18 Organic Branching Sakura Trees (gnarled trunks + spreading limbs + 5 irregular blossom clouds each!)
    const sakuraSpots: Array<[number, number, number]> = [
      [39.8, -24.5, 1.18], [37.4, -21.2, 1.02], [40.4, -17.4, 1.24], [37.9, -13.6, 1.08],
      [40.6, -9.8, 1.28], [37.5, -5.8, 1.12], [40.2, -1.8, 1.22], [37.6, 2.2, 1.05],
      [40.5, 6.2, 1.26], [37.8, 10.2, 1.14], [40.1, 14.0, 1.2], [37.4, 17.6, 1.02],
      // Secondary outer waterfront garden row
      [41.4, -21.8, 0.96], [41.5, -13.2, 1.04], [41.3, -4.4, 1.06], [41.4, 4.0, 0.98],
      [41.2, 11.8, 1.05], [34.4, 16.5, 0.92],
    ];

    const sakuraTrunkGeo = trackGeo(buildSakuraTrunkGeometry());
    const sakuraPuffGeo = trackGeo(buildSakuraPuffGeometry());
    const sakuraBarkMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#3b241f', roughness: 0.88, metalness: 0.04 })
    );
    const sakuraBlossomMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#be185d',
        emissiveIntensity: 0.26,
        roughness: 0.78,
        metalness: 0.02,
      })
    );

    const sakuraTrunkInst = new THREE.InstancedMesh(sakuraTrunkGeo, sakuraBarkMat, sakuraSpots.length);
    const puffsPerTree = 5;
    const sakuraPuffInst = new THREE.InstancedMesh(
      sakuraPuffGeo,
      sakuraBlossomMat,
      sakuraSpots.length * puffsPerTree
    );

    const puffOffsets: Array<[number, number, number, number]> = [
      // [dx, dy, dz, radiusScale]
      [0.0, 3.25, 0.0, 1.18],
      [-0.95, 2.75, 0.55, 0.94],
      [0.98, 2.86, -0.58, 0.96],
      [0.52, 2.68, 0.88, 0.88],
      [-0.64, 2.82, -0.74, 0.86],
    ];
    const sakuraPalette = ['#fff1f2', '#fce7f3', '#fbcfe8', '#f9a8d4', '#f472b6'];
    const sRand = mulberry32(9917);

    for (let i = 0; i < sakuraSpots.length; i++) {
      const [tx, tz, sc] = sakuraSpots[i];
      const rotY = sRand() * Math.PI * 2;
      dummy.position.set(tx, 0.08, tz);
      dummy.rotation.set((sRand() - 0.5) * 0.08, rotY, (sRand() - 0.5) * 0.08);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      sakuraTrunkInst.setMatrixAt(i, dummy.matrix);

      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      for (let p = 0; p < puffsPerTree; p++) {
        const [ox, oy, oz, ps] = puffOffsets[p];
        const rx = (ox * cosR - oz * sinR) * sc;
        const rz = (ox * sinR + oz * cosR) * sc;
        const pScale = sc * ps * (0.88 + sRand() * 0.24);
        dummy.position.set(tx + rx, 0.08 + oy * sc, tz + rz);
        dummy.rotation.set(sRand() * 0.4, sRand() * Math.PI * 2, sRand() * 0.4);
        dummy.scale.set(pScale, pScale * 0.86, pScale);
        dummy.updateMatrix();
        const idx = i * puffsPerTree + p;
        sakuraPuffInst.setMatrixAt(idx, dummy.matrix);
        scratchColor.set(sakuraPalette[(i + p) % sakuraPalette.length]);
        sakuraPuffInst.setColorAt(idx, scratchColor);
      }
    }
    sakuraTrunkInst.instanceMatrix.needsUpdate = true;
    sakuraPuffInst.instanceMatrix.needsUpdate = true;
    if (sakuraPuffInst.instanceColor) sakuraPuffInst.instanceColor.needsUpdate = true;
    hnd.add(sakuraTrunkInst, sakuraPuffInst);

    // 9 Warm Japanese Stone Garden Lanterns (Tōrō) illuminating the Sakura promenade!
    const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.86 }));
    for (let l = 0; l < 9; l++) {
      const lz = -24 + l * 5.4;
      const lx = 36.2;
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.78, 0.28)), stoneMat);
      post.position.set(lx, 0.48, lz);
      const fireBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.28, 0.32)), warmEmissiveMat);
      fireBox.position.set(lx, 0.96, lz);
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.42, 0.24, 4)), stoneMat);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(lx, 1.2, lz);
      const halo = makeGlowSprite('#fcd34d', 1.9, 0.56);
      halo.position.set(lx, 1.0, lz);
      hnd.add(post, fireBox, cap, halo);
    }

    // 160 Gently Drifting Sakura Petals swirling in the Tokyo Bay breeze (1 InstancedMesh, 0 GC!)
    const petalCount = 160;
    const petalGeo = trackGeo(new THREE.PlaneGeometry(0.2, 0.13));
    const petalMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#fbcfe8',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
      })
    );
    sakuraPetalInst = new THREE.InstancedMesh(petalGeo, petalMat, petalCount);
    for (let i = 0; i < petalCount; i++) {
      sakuraPetals.push({
        baseX: 33.5 + sRand() * 10.0,
        baseY: 0.6 + sRand() * 4.4,
        baseZ: -25.0 + sRand() * 45.0,
        phase: sRand() * Math.PI * 2,
        speed: 0.38 + sRand() * 0.45,
        spin: 1.4 + sRand() * 2.2,
        scale: 0.7 + sRand() * 0.7,
      });
    }
    hnd.add(sakuraPetalInst);
  }

  // ==========================================================================
  // 2. LHR — LONDON HEATHROW (Misty Greater London Basin + Thames + Big Ben + Rotating London Eye)
  // ==========================================================================
  {
    const lhr = scenarioGroups.lhr;

    // Vast misty Greater London basin fading seamlessly into FogExp2 (r = 455)
    const londonBasinMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#20332b',
        map: aerialCityTiled,
        emissive: '#122229',
        emissiveMap: aerialCityTiled,
        emissiveIntensity: 0.42,
        roughness: 0.82,
        metalness: 0.1,
      })
    );
    weatherWetMats.push(londonBasinMat);
    weatherSnowTintMats.push({ mat: londonBasinMat, baseColor: new THREE.Color('#20332b') });

    const londonBasin = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(455, 56)), londonBasinMat);
    londonBasin.rotation.x = -Math.PI / 2;
    londonBasin.position.set(0, -0.34, -20);
    lhr.add(londonBasin);

    // Winding Reflective River Thames ribbon (y = -0.18, safely north of both parallel runways!)
    const thamesMat = trackMat(
      createAnimatedWaterMaterial({
        deepColor: '#07141b',
        shallowColor: '#112933',
        specColor: '#ffba6b',
        cityGlowColorA: '#f59e0b',
        cityGlowColorB: '#38bdf8',
        lightDir: new THREE.Vector3(0.28, 0.3, -0.9),
      })
    );
    waterMaterials.push(thamesMat);
    const thamesGeo = trackGeo(new THREE.PlaneGeometry(520, 26, 48, 4));
    const tPos = thamesGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const lx = tPos.getX(i);
      const ly = tPos.getY(i);
      const meander = Math.sin(lx * 0.018) * 14.0 + Math.cos(lx * 0.008) * 8.0;
      tPos.setY(i, ly + meander);
    }
    thamesGeo.computeVertexNormals();
    const thamesMesh = new THREE.Mesh(thamesGeo, thamesMat);
    thamesMesh.rotation.x = -Math.PI / 2;
    thamesMesh.position.set(0, -0.18, -92);
    lhr.add(thamesMesh);

    // Illuminated Westminster-style Arched Thames Bridge
    const lhrBridge = new THREE.Group();
    lhrBridge.position.set(-4, -0.18, -94);
    const lbDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 0.55, 32.0)), steelMat);
    lbDeck.position.y = 2.6;
    const lbStripL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.16, 32.0)), warmEmissiveMat);
    lbStripL.position.set(-3.1, 2.95, 0);
    const lbStripR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.16, 32.0)), warmEmissiveMat);
    lbStripR.position.set(3.1, 2.95, 0);
    lhrBridge.add(lbDeck, lbStripL, lbStripR);
    for (const az of [-9.0, 0.0, 9.0]) {
      const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.4, 0.36, 6, 16, Math.PI)), steelMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(0, 0.3, az);
      lhrBridge.add(arch);
    }
    lhr.add(lhrBridge);

    // Sculta `landmark-bigben.glb` (scale = 2.6, seated cleanly on north bank!)
    const bigBenAnchor = new THREE.Group();
    bigBenAnchor.position.set(-24, -0.15, -118);
    bigBenAnchor.scale.setScalar(2.6);
    lhr.add(bigBenAnchor);

    const bbStoneMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b09a7e',
        emissive: '#3b2c1a',
        emissiveIntensity: 0.34,
        roughness: 0.72,
      })
    );
    const bbDialMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#fbbf24',
        emissiveIntensity: 1.4,
        roughness: 0.25,
      })
    );
    const bbFallback = new THREE.Group();
    const bbShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 9.2, 2.1)), bbStoneMat);
    bbShaft.position.y = 4.6;
    const bbDial = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 1.5, 2.35)), bbDialMat);
    bbDial.position.y = 8.22;
    const bbSpire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.4, 3.2, 4)), darkRoofMat);
    bbSpire.rotation.y = Math.PI / 4;
    bbSpire.position.y = 10.9;
    bbFallback.add(bbShaft, bbDial, bbSpire);
    bigBenAnchor.add(bbFallback);

    const bbLantern = makeGlowSprite('#fde68a', 2.8, 0.85);
    bbLantern.position.set(0, 9.86, 0);
    bigBenAnchor.add(bbLantern);

    // Sculta slowly rotating `landmark-londoneye.glb` (scale = 2.4, exact hub pivot (0, 6.20, 0)!)
    const eyeAnchor = new THREE.Group();
    eyeAnchor.position.set(24, -0.15, -110);
    eyeAnchor.scale.setScalar(2.4);
    lhr.add(eyeAnchor);

    const eyeFallback = new THREE.Group();
    const eyeLegL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 7.2, 8)), steelMat);
    eyeLegL.position.set(-1.8, 3.4, 1.4);
    eyeLegL.rotation.z = -0.26;
    const eyeLegR = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.28, 7.2, 8)), steelMat);
    eyeLegR.position.set(1.8, 3.4, 1.4);
    eyeLegR.rotation.z = 0.26;
    const fbPivot = new THREE.Group();
    fbPivot.position.set(0, 6.2, 0);
    const fbRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(5.2, 0.18, 8, 28)), cyanEmissiveMat);
    fbPivot.add(fbRim);
    eyeFallback.add(eyeLegL, eyeLegR, fbPivot);
    eyeAnchor.add(eyeFallback);
    londonEyePivot = fbPivot;

    const eyeRefl = makeWaterReflectionQuad(26, 18, '#38bdf8', 0.28);
    eyeRefl.position.set(24, -0.12, -96);
    lhr.add(eyeRefl);

    // Lazy-load LHR Sculta CAD landmarks (`landmark-bigben.glb` & `landmark-londoneye.glb`) on first LHR selection
    // so Flagship HND initial startup stays ultra-lean with zero unused downloads!
    loadLhrLandmarks = () => {
      if (lhrModelsLoaded || disposed) return;
      lhrModelsLoaded = true;

      gltfLoader.load(
        `${base}models/landmark-bigben.glb`,
        (gltf) => {
          if (disposed) {
            disposeObject3D(gltf.scene);
            return;
          }
          const bbSlateMat = trackMat(
            new THREE.MeshStandardMaterial({ color: '#27313d', roughness: 0.62, metalness: 0.24 })
          );
          gltf.scene.traverse((obj) => {
            if (!(obj as THREE.Mesh).isMesh) return;
            const mesh = obj as THREE.Mesh;
            const nm = mesh.name || obj.parent?.name || '';
            const oldMat = mesh.material;
            if (nm.includes('ClockDials')) {
              mesh.material = bbDialMat;
            } else if (nm.includes('GothicSpire')) {
              mesh.material = bbSlateMat;
            } else {
              mesh.material = bbStoneMat;
            }
            trackGeo(mesh.geometry);
            disposeMaterial(oldMat);
          });
          bbFallback.visible = false;
          bigBenAnchor.add(gltf.scene);
        },
        undefined,
        () => {}
      );

      gltfLoader.load(
        `${base}models/landmark-londoneye.glb`,
        (gltf) => {
          if (disposed) {
            disposeObject3D(gltf.scene);
            return;
          }
          const eyeWheelMat = trackMat(
            new THREE.MeshStandardMaterial({
              color: '#e2e8f0',
              emissive: '#38bdf8',
              emissiveIntensity: 0.58,
              roughness: 0.3,
              metalness: 0.65,
            })
          );
          const eyeCapsuleMat = trackMat(
            new THREE.MeshStandardMaterial({
              color: '#fef3c7',
              emissive: '#fbbf24',
              emissiveIntensity: 0.72,
              roughness: 0.2,
              metalness: 0.15,
            })
          );

          const staticGroup = new THREE.Group();
          const wheelPivot = new THREE.Group();
          wheelPivot.position.set(0, 6.2, 0);

          const toMoveToWheel: THREE.Object3D[] = [];
          const toMoveToStatic: THREE.Object3D[] = [];

          gltf.scene.traverse((obj) => {
            if (!(obj as THREE.Mesh).isMesh) return;
            const mesh = obj as THREE.Mesh;
            const nm = mesh.name || obj.parent?.name || '';
            const oldMat = mesh.material;
            if (nm.includes('Capsules')) {
              mesh.material = eyeCapsuleMat;
              toMoveToWheel.push(mesh);
            } else if (nm.includes('WheelFrame')) {
              mesh.material = eyeWheelMat;
              toMoveToWheel.push(mesh);
            } else {
              mesh.material = steelMat;
              toMoveToStatic.push(mesh);
            }
            trackGeo(mesh.geometry);
            disposeMaterial(oldMat);
          });

          for (const obj of toMoveToStatic) {
            staticGroup.add(obj);
          }
          for (const obj of toMoveToWheel) {
            obj.position.y -= 6.2;
            wheelPivot.add(obj);
          }

          eyeFallback.visible = false;
          eyeAnchor.add(staticGroup, wheelPivot);
          londonEyePivot = wheelPivot;
        },
        undefined,
        () => {}
      );
    };

    // Stepped London riverside skyline strictly outside parallel runways (z < -126 or x < -62)
    const lhrFacade = createCityFacadeMat('#7c8fa3', '#ffcf86', 0.76);
    const lhrRand = mulberry32(4419);
    const lhrBuildings: Array<[number, number, number, number, number]> = [];
    for (let i = 0; i < 34; i++) {
      const bx = -105 + i * 6.8 + (lhrRand() - 0.5) * 3.5;
      const bz = -132 - lhrRand() * 34;
      if (Math.hypot(bx + 24, bz + 118) < 12 || Math.hypot(bx - 24, bz + 110) < 16) continue;
      lhrBuildings.push([bx, bz, 4.4 + lhrRand() * 4.5, 7.5 + lhrRand() * 14.5, 4.2 + lhrRand() * 4.2]);
    }
    buildSkylineCluster(lhr, lhrBuildings, lhrFacade, darkRoofMat, ['#8da1b8', '#a3b3c4', '#7e93a8'], 'lhr', -0.25);

    // Classic Red British K6 Phone Booth beside terminal landside edge (x = +34, clear of x = +46 parallel runway!)
    const k6 = new THREE.Group();
    k6.position.set(34.2, 0.02, -8.5);
    const k6Body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 1.72, 0.72)), redPaintMat);
    k6Body.position.y = 0.86;
    const k6Glass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 0.96, 0.48)), warmEmissiveMat);
    k6Glass.position.y = 0.98;
    const k6Dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.38, 10, 6)), redPaintMat);
    k6Dome.scale.set(1, 0.55, 1);
    k6Dome.position.y = 1.72;
    k6.add(k6Body, k6Glass, k6Dome);
    lhr.add(k6);
  }

  // ==========================================================================
  // 3. YUL — MONTRÉAL-TRUDEAU (Snowy Plain + Icy St. Lawrence + Bridge + Barge + 3-Tier Conifers)
  // ==========================================================================
  const coniferGeos = buildLayeredConiferGeometries();
  trackGeo(coniferGeos.foliage);
  trackGeo(coniferGeos.snowCap);
  const pineFoliageMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b3a34', roughness: 0.86, metalness: 0.04 })
  );

  {
    const yul = scenarioGroups.yul;

    const yulPlainMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b7cde0',
        map: aerialCityTiled,
        emissive: '#19324d',
        emissiveMap: aerialCityTiled,
        emissiveIntensity: 0.34,
        roughness: 0.78,
        metalness: 0.08,
      })
    );
    const yulPlain = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(455, 52)), yulPlainMat);
    yulPlain.rotation.x = -Math.PI / 2;
    yulPlain.position.set(0, -0.34, -20);
    yul.add(yulPlain);

    // Wide Icy St. Lawrence River curving along West (x = -68) & North (z = -88) — clear of crossing runway!
    const stLawMat = trackMat(
      createAnimatedWaterMaterial({
        deepColor: '#081b33',
        shallowColor: '#16385c',
        specColor: '#d6ecff',
        cityGlowColorA: '#fbbf24',
        cityGlowColorB: '#7dd3fc',
        lightDir: new THREE.Vector3(-0.32, 0.34, -0.88),
        enableIcySheen: true,
      })
    );
    waterMaterials.push(stLawMat);
    const stLawWest = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(34, 480)), stLawMat);
    stLawWest.rotation.x = -Math.PI / 2;
    stLawWest.position.set(-70, -0.2, -30);
    const stLawNorth = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(500, 32)), stLawMat);
    stLawNorth.rotation.x = -Math.PI / 2;
    stLawNorth.position.set(30, -0.2, -88);
    yul.add(stLawWest, stLawNorth);

    // Illuminated Jacques-Cartier Steel Truss Bridge spanning western St. Lawrence channel (x = -70, z = -34)
    const jcBridge = new THREE.Group();
    jcBridge.position.set(-70, -0.2, -34);
    const jcDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(44, 0.65, 3.6)), steelMat);
    jcDeck.position.y = 3.2;
    const jcArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(15.5, 0.36, 6, 22, Math.PI)), steelMat);
    jcArch.scale.set(1.0, 0.45, 1.0);
    jcArch.position.set(0, 3.2, 0);
    jcBridge.add(jcDeck, jcArch);
    for (const px of [-15.5, 15.5]) {
      const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 3.5, 4.2)), concreteSeawallMat);
      pier.position.set(px, 1.6, 0);
      jcBridge.add(pier);
    }
    for (let l = -16; l <= 16; l += 8) {
      const lamp = makeGlowSprite('#fbbf24', 2.0, 0.8);
      lamp.position.set(l, 4.0, 0);
      jcBridge.add(lamp);
    }
    yul.add(jcBridge);

    // Gliding Illuminated St. Lawrence Cargo Barge
    const { group: bargeGrp, wakeMesh: bargeWake } = createVessel('barge');
    bargeGrp.position.set(-70, -0.16, -90);
    yul.add(bargeGrp);
    yulBarge = {
      group: bargeGrp,
      wakeMesh: bargeWake,
      startX: -70,
      startZ: -145,
      endX: -70,
      endZ: 85,
      speed: 0.016,
      phase: 0.25,
      bobPhase: 0.7,
    };

    // Snow-roofed Montréal downtown skyline along northern shore (z < -114)
    const yulFacade = createCityFacadeMat('#8aa1bc', '#ffe0a3', 0.78);
    const yulRand = mulberry32(5521);
    const yulBuildings: Array<[number, number, number, number, number]> = [];
    for (let i = 0; i < 32; i++) {
      const bx = -46 + i * 5.6 + (yulRand() - 0.5) * 3.0;
      const bz = -118 - yulRand() * 32;
      yulBuildings.push([bx, bz, 4.2 + yulRand() * 4.2, 7.2 + yulRand() * 14.0, 4.0 + yulRand() * 4.0]);
    }
    buildSkylineCluster(yul, yulBuildings, yulFacade, snowRoofMat, ['#b0c6db', '#cbd5e1', '#9db8d2'], 'yul', -0.25);

    // 3-Tier Snow-Dusted Conifer Groves strictly outside airfield & crossing runway
    const yulTreeCoords: Array<[number, number, number]> = [];
    for (let i = 0; i < 64; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const tx = side > 0 ? 44 + yulRand() * 64 : -96 - yulRand() * 48;
      const tz = -72 + yulRand() * 124;
      yulTreeCoords.push([tx, tz, 1.15 + yulRand() * 0.85]);
    }
    const yulTreeBody = new THREE.InstancedMesh(coniferGeos.foliage, pineFoliageMat, yulTreeCoords.length);
    const yulTreeSnow = new THREE.InstancedMesh(coniferGeos.snowCap, snowRoofMat, yulTreeCoords.length);
    for (let i = 0; i < yulTreeCoords.length; i++) {
      const [tx, tz, sc] = yulTreeCoords[i];
      dummy.position.set(tx, -0.3, tz);
      dummy.rotation.set(0, yulRand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      yulTreeBody.setMatrixAt(i, dummy.matrix);
      yulTreeSnow.setMatrixAt(i, dummy.matrix);
    }
    yulTreeBody.instanceMatrix.needsUpdate = true;
    yulTreeSnow.instanceMatrix.needsUpdate = true;
    yul.add(yulTreeBody, yulTreeSnow);
  }

  // ==========================================================================
  // 4. OSL — OSLO GARDERMOEN (Rolling FBM Snow Granite Hills + Oslo Fjord + Spruce Forest + Cabins)
  // ==========================================================================
  {
    const osl = scenarioGroups.osl;

    const oslTerrainGeo = buildUnconfinedTerrain({
      radius: 455,
      segs: 72,
      seed: 311,
      baseY: -0.34,
      maxHeight: 28.0,
      flatBox: { minX: -42, maxX: 62, minZ: -54, maxZ: 46, blend: 38 },
      channelCut: (x, z) => {
        // Carve Oslo Fjord inlet cleanly in the north-east bay
        const fjordDist = Math.hypot((x - 42) * 0.72, (z + 116) * 0.92);
        return smoothstep(26.0, 56.0, fjordDist);
      },
      baseColor: '#243548',
      midColor: '#566b80',
      peakColor: '#e6f3ff',
      snowLine: 0.34,
      ridged: false,
    });
    const oslTerrain = new THREE.Mesh(
      oslTerrainGeo,
      trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.06 }))
    );
    osl.add(oslTerrain);

    // Deep Oslo Fjord Inlet Water
    const fjordMat = trackMat(
      createAnimatedWaterMaterial({
        deepColor: '#041226',
        shallowColor: '#0c284a',
        specColor: '#ffe2a8',
        cityGlowColorA: '#fbbf24',
        cityGlowColorB: '#38bdf8',
        lightDir: new THREE.Vector3(0.38, 0.3, -0.87),
      })
    );
    waterMaterials.push(fjordMat);
    const fjordWater = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(78, 36)), fjordMat);
    fjordWater.rotation.x = -Math.PI / 2;
    fjordWater.position.set(42, -0.24, -116);
    osl.add(fjordWater);

    // Dense 3-Tier Snow-Laden Nordic Spruce Forest
    const oslRand = mulberry32(6191);
    const oslTrees: Array<[number, number, number]> = [];
    for (let i = 0; i < 96; i++) {
      const ang = oslRand() * Math.PI * 2;
      const r = 64 + oslRand() * 115;
      const tx = Math.cos(ang) * r;
      const tz = Math.sin(ang) * r - 12;
      if (tx > -44 && tx < 64 && tz > -56 && tz < 48) continue;
      if (Math.hypot((tx - 42) * 0.72, (tz + 116) * 0.92) < 42) continue;
      if (tz > 24 && Math.abs(tx) < 28) continue;
      oslTrees.push([tx, tz, 1.2 + oslRand() * 0.95]);
    }
    const oslTreeBody = new THREE.InstancedMesh(coniferGeos.foliage, pineFoliageMat, oslTrees.length);
    const oslTreeSnow = new THREE.InstancedMesh(coniferGeos.snowCap, snowRoofMat, oslTrees.length);
    for (let i = 0; i < oslTrees.length; i++) {
      const [tx, tz, sc] = oslTrees[i];
      dummy.position.set(tx, -0.2, tz);
      dummy.rotation.set(0, oslRand() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      oslTreeBody.setMatrixAt(i, dummy.matrix);
      oslTreeSnow.setMatrixAt(i, dummy.matrix);
    }
    oslTreeBody.instanceMatrix.needsUpdate = true;
    oslTreeSnow.instanceMatrix.needsUpdate = true;
    osl.add(oslTreeBody, oslTreeSnow);

    // Glowing Warm Scandinavian Timber Fjord Cabins
    const cabinWoodMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#a85a2a',
        emissive: '#4d230a',
        emissiveIntensity: 0.35,
        roughness: 0.68,
      })
    );
    const cabinSpots: Array<[number, number, number]> = [
      [4, -84, 0.3], [18, -76, -0.2], [74, -82, 0.5], [86, -98, -0.4], [-48, -68, 0.6], [-54, -22, 0.15],
    ];
    for (const [cx, cz, ry] of cabinSpots) {
      const cab = new THREE.Group();
      cab.position.set(cx, -0.15, cz);
      cab.rotation.y = ry;
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 2.2, 3.0)), cabinWoodMat);
      body.position.y = 1.1;
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.1, 1.8, 4)), snowRoofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 2.95;
      const win = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 0.85, 3.08)), warmEmissiveMat);
      win.position.y = 1.15;
      const glow = makeGlowSprite('#fbbf24', 3.6, 0.52);
      glow.position.set(0, 1.4, 1.8);
      cab.add(body, roof, win, glow);
      osl.add(cab);
    }
  }

  // ==========================================================================
  // 5. KEF — REYKJAVÍK KEFLAVÍK (Treeless Basalt Peninsula + Blue Lagoon + 3D Aurora Curtains!)
  // ==========================================================================
  {
    const kef = scenarioGroups.kef;

    // Dark North Atlantic coastal water encircling the outer volcanic peninsula
    const atlanticMat = trackMat(
      createAnimatedWaterMaterial({
        deepColor: '#020b14',
        shallowColor: '#07222c',
        specColor: '#67e8f9',
        cityGlowColorA: '#10b981',
        cityGlowColorB: '#22d3ee',
        lightDir: new THREE.Vector3(-0.15, 0.34, -0.92),
      })
    );
    waterMaterials.push(atlanticMat);
    const atlantic = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(460, 56)), atlanticMat);
    atlantic.rotation.x = -Math.PI / 2;
    atlantic.position.set(0, -0.38, -20);
    kef.add(atlantic);

    // Treeless Multi-Octave Sculpted Dark Volcanic Basalt Peninsula with windswept snow patches!
    const kefTerrainGeo = buildUnconfinedTerrain({
      radius: 265,
      segs: 72,
      seed: 709,
      baseY: -0.28,
      maxHeight: 22.0,
      flatBox: { minX: -44, maxX: 42, minZ: -54, maxZ: 46, blend: 34 },
      channelCut: (x, z) => {
        // Crater cutout for Blue Lagoon at (-58, -78) & coastal slope down into North Atlantic
        const lagoonCut = smoothstep(14.0, 26.0, Math.hypot(x + 58, z + 78));
        const coastFade = 1.0 - smoothstep(175, 255, Math.hypot(x, z + 15));
        return lagoonCut * coastFade;
      },
      baseColor: '#131b24',
      midColor: '#253340',
      peakColor: '#d4f3fc',
      snowLine: 0.46,
      ridged: true,
    });
    const kefTerrain = new THREE.Mesh(
      kefTerrainGeo,
      trackMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.14 }))
    );
    kef.add(kefTerrain);

    // Glowing Milky-Turquoise Blue Lagoon Geothermal Pool framed by black lava rocks & boardwalk!
    const lagoonMat = trackMat(new THREE.MeshBasicMaterial({ color: '#22d3ee', toneMapped: false }));
    const lagoonPool = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(18.5, 28)), lagoonMat);
    lagoonPool.rotation.x = -Math.PI / 2;
    lagoonPool.scale.set(1.22, 0.84, 1.0);
    lagoonPool.position.set(-58, -0.16, -78);
    const lagoonHalo = makeWaterReflectionQuad(46, 34, '#22d3ee', 0.36);
    lagoonHalo.position.set(-58, -0.1, -78);
    kef.add(lagoonPool, lagoonHalo);

    // Jagged black lava boulders + wooden geothermal boardwalk along Blue Lagoon edge
    const lavaMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#141921', roughness: 0.92, metalness: 0.12 })
    );
    const lavaGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
    const lavaInst = new THREE.InstancedMesh(lavaGeo, lavaMat, 26);
    const kRand = mulberry32(8123);
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2;
      const rx = Math.cos(ang) * (20.5 + kRand() * 3.5);
      const rz = Math.sin(ang) * (14.5 + kRand() * 2.8);
      dummy.position.set(-58 + rx, 0.3 + kRand() * 0.7, -78 + rz);
      dummy.rotation.set(kRand() * 3, kRand() * 3, kRand() * 3);
      dummy.scale.set(1.6 + kRand() * 1.8, 0.8 + kRand() * 1.1, 1.4 + kRand() * 1.6);
      dummy.updateMatrix();
      lavaInst.setMatrixAt(i, dummy.matrix);
    }
    lavaInst.instanceMatrix.needsUpdate = true;
    const boardwalk = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(16.0, 0.22, 2.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.82 }))
    );
    boardwalk.position.set(-44, 0.08, -68);
    boardwalk.rotation.y = 0.55;
    kef.add(lavaInst, boardwalk);

    // Animated rising geothermal steam sprites
    for (let s = 0; s < 8; s++) {
      const ang = (s / 8) * Math.PI * 2;
      const sx = -58 + Math.cos(ang) * 9.0;
      const sz = -78 + Math.sin(ang) * 6.5;
      const stMat = trackMat(
        new THREE.SpriteMaterial({
          map: steamTex,
          color: '#cffafe',
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const sp = new THREE.Sprite(stMat);
      sp.scale.set(7.5, 7.5, 1);
      sp.position.set(sx, 1.8, sz);
      kef.add(sp);
      kefSteamSprites.push({ sprite: sp, baseX: sx, baseZ: sz, phase: s / 8 });
    }

    // Sweeping 3D Emerald-Cyan-Violet Aurora Borealis Curtains arching high across KEF northern sky!
    const auroraGeo = trackGeo(new THREE.PlaneGeometry(240, 44, 48, 6));
    for (let i = 0; i < 3; i++) {
      const aMat = trackMat(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: { value: 0 },
            uOffset: { value: i * 2.25 },
            uOpacity: { value: 0.72 },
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
              pos.z += sin(pos.x * 0.035 + uTime * 0.55 + uOffset) * 16.0;
              pos.y += cos(pos.x * 0.025 - uTime * 0.42 + uOffset) * 5.2;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform float uOffset;
            uniform float uOpacity;
            uniform vec3 uColorA;
            uniform vec3 uColorB;
            varying vec2 vUv;
            void main() {
              float vFade = sin(vUv.y * 3.14159);
              float hFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
              float ribbons = 0.48 + 0.52 * sin(vUv.x * 46.0 + uTime * 0.85 + uOffset);
              float alpha = vFade * vFade * hFade * ribbons * uOpacity;
              vec3 col = mix(uColorA, uColorB, vUv.y);
              gl_FragColor = vec4(col, alpha);
            }
          `,
        })
      );
      auroraMaterials.push(aMat);
      const ribbon = new THREE.Mesh(auroraGeo, aMat);
      ribbon.position.set(i === 0 ? -18 : i === 1 ? 24 : 4, 34 + i * 11, -152 - i * 26);
      ribbon.rotation.y = i === 0 ? 0.16 : i === 1 ? -0.18 : 0.04;
      kef.add(ribbon);
    }
  }

  // ==========================================================================
  // 6. PBH — PARO, BHUTAN (Unconfined FBM Himalayan Valley + Paro Chhu + Tiger's Nest + Prayer Flags)
  // ==========================================================================
  {
    const pbh = scenarioGroups.pbh;

    // Epic unconfined terraced multi-octave FBM Himalayan valley ridges rising on Left, Right, and Rear!
    const pbhTerrainGeo = buildUnconfinedTerrain({
      radius: 455,
      segs: 84,
      seed: 919,
      baseY: -0.34,
      maxHeight: 68.0,
      flatBox: { minX: -46, maxX: 36, minZ: -52, maxZ: 46, blend: 26 },
      valleyBias: (x, z) => {
        // Dramatic towering Himalayan canyon walls flanking left & right and wrapping rear horizon
        const flank = smoothstep(34, 98, Math.abs(x));
        const rear = smoothstep(-48, -120, z);
        return Math.max(flank, rear * 1.15);
      },
      terraceStep: 3.4,
      terraceMix: 0.24,
      baseColor: '#2c362e',
      midColor: '#7a4f3d',
      peakColor: '#f5f2eb',
      snowLine: 0.54,
      ridged: true,
    });
    const pbhTerrain = new THREE.Mesh(
      pbhTerrainGeo,
      trackMat(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          map: aerialAlpineTiled,
          roughness: 0.88,
          metalness: 0.05,
        })
      )
    );
    pbh.add(pbhTerrain);

    // Winding Turquoise Paro Chhu Himalayan Valley River flowing right alongside the west airfield rim (x ≈ -39)!
    const paroMat = trackMat(
      createAnimatedWaterMaterial({
        deepColor: '#0d3f4a',
        shallowColor: '#1f6c78',
        specColor: '#ffcb80',
        cityGlowColorA: '#f59e0b',
        cityGlowColorB: '#38bdf8',
        lightDir: new THREE.Vector3(0.22, 0.28, -0.92),
      })
    );
    waterMaterials.push(paroMat);
    const paroGeo = trackGeo(new THREE.PlaneGeometry(11.5, 460, 6, 48));
    const pPos = paroGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const lx = pPos.getX(i);
      const ly = pPos.getY(i);
      pPos.setX(i, lx + Math.sin(ly * 0.024) * 2.8);
    }
    paroGeo.computeVertexNormals();
    const paroRiver = new THREE.Mesh(paroGeo, paroMat);
    paroRiver.rotation.x = -Math.PI / 2;
    paroRiver.position.set(-39, -0.22, -16);
    pbh.add(paroRiver);

    // Traditional Bhutanese Wooden Cantilever Bridge crossing Paro Chhu
    const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: '#6b3a24', roughness: 0.82 }));
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#b45309',
        emissiveIntensity: 0.56,
        roughness: 0.34,
        metalness: 0.54,
      })
    );
    const crimsonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        emissive: '#6e1111',
        emissiveIntensity: 0.44,
        roughness: 0.54,
      })
    );
    const whitewashMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5efe6',
        emissive: '#4d3a28',
        emissiveIntensity: 0.34,
        roughness: 0.72,
      })
    );

    const cantBridge = new THREE.Group();
    cantBridge.position.set(-39, -0.22, -48);
    const cbSpan = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.5, 0.45, 2.6)), woodMat);
    cbSpan.position.y = 1.65;
    const cbRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.2, 0.35, 3.2)), goldMat);
    cbRoof.position.y = 3.1;
    const cbGateL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 3.8, 3.4)), whitewashMat);
    cbGateL.position.set(-7.6, 1.9, 0);
    const cbGateR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 3.8, 3.4)), whitewashMat);
    cbGateR.position.set(7.6, 1.9, 0);
    const cbGlow = makeGlowSprite('#fbbf24', 3.4, 0.65);
    cbGlow.position.set(0, 2.4, 0);
    cantBridge.add(cbSpan, cbRoof, cbGateL, cbGateR, cbGlow);
    pbh.add(cantBridge);

    // Cliffside Glowing Tiger's Nest Monastery (optional `landmark-monastery.glb` + rich sculpted fallback!)
    const monasteryAnchor = new THREE.Group();
    monasteryAnchor.position.set(-56, 15.5, -86);
    monasteryAnchor.rotation.y = 0.55;
    monasteryAnchor.scale.setScalar(1.6);
    pbh.add(monasteryAnchor);

    // Deep stone cliff retaining terrace so monastery anchors solidly into mountain rock (zero floating!)
    const retainingWall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(8.8, 18.0, 6.4)),
      trackMat(new THREE.MeshStandardMaterial({ color: '#594136', roughness: 0.9 }))
    );
    retainingWall.position.y = -8.8;
    monasteryAnchor.add(retainingWall);

    const monFallback = new THREE.Group();
    const mTier1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 3.4, 5.2)), whitewashMat);
    mTier1.position.y = 1.7;
    const mFrieze = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.9, 0.65, 5.5)), crimsonMat);
    mFrieze.position.y = 3.45;
    const mRoof1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.6, 0.48, 6.1)), goldMat);
    mRoof1.position.y = 3.95;
    const mTier2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 2.0, 3.6)), whitewashMat);
    mTier2.position.y = 5.1;
    const mRoof2 = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.3, 1.7, 4)), goldMat);
    mRoof2.rotation.y = Math.PI / 4;
    mRoof2.position.y = 6.75;
    const mWins = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 0.72, 5.32)), warmEmissiveMat);
    mWins.position.y = 2.25;
    monFallback.add(mTier1, mFrieze, mRoof1, mTier2, mRoof2, mWins);
    monasteryAnchor.add(monFallback);

    const monGlow = makeGlowSprite('#fbbf24', 5.8, 0.72);
    monGlow.position.set(0, 4.2, 3.2);
    monasteryAnchor.add(monGlow);

    // Colorful Himalayan Prayer Flags along the valley riverside promenade
    const flagColors = ['#2563eb', '#f8fafc', '#dc2626', '#16a34a', '#facc15'];
    const flagGeo = trackGeo(new THREE.PlaneGeometry(0.65, 0.72));
    const flagMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
    const flagInst = new THREE.InstancedMesh(flagGeo, flagMat, 25);
    for (let i = 0; i < 25; i++) {
      const fz = -38 + i * 3.1;
      dummy.position.set(-15.6, 2.2 - Math.abs(Math.sin(i * 0.6)) * 0.32, fz);
      dummy.rotation.set(0, Math.PI / 2 + 0.15, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flagInst.setMatrixAt(i, dummy.matrix);
      scratchColor.set(flagColors[i % 5]);
      flagInst.setColorAt(i, scratchColor);
    }
    flagInst.instanceMatrix.needsUpdate = true;
    if (flagInst.instanceColor) flagInst.instanceColor.needsUpdate = true;
    pbh.add(flagInst);
  }

  // ==========================================================================
  // DISPOSAL HELPERS
  // ==========================================================================
  function disposeMaterial(mat: THREE.Material | THREE.Material[]): void {
    if (Array.isArray(mat)) {
      for (const m of mat) m.dispose();
    } else {
      mat.dispose();
    }
  }

  function disposeObject3D(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry.dispose();
        disposeMaterial(m.material);
      }
    });
  }

  // ==========================================================================
  // WEATHER RESPONSE (seamless sheen / choppiness / frost / mist modulation)
  // ==========================================================================
  function applyWeather(weather: WeatherType): void {
    currentWeather = weather;

    const waveAmp = weather === 'storm' ? 1.75 : weather === 'rain' ? 1.25 : weather === 'clear' ? 0.78 : 0.95;
    const specBoost = weather === 'clear' ? 1.38 : weather === 'fog' ? 0.55 : weather === 'storm' ? 0.92 : 1.08;
    const rainSheen = weather === 'storm' ? 0.72 : weather === 'rain' ? 0.55 : weather === 'fog' ? 0.35 : 0.14;

    for (let i = 0; i < waterMaterials.length; i++) {
      const u = waterMaterials[i].uniforms;
      u.uWaveAmp.value = waveAmp;
      u.uSpecBoost.value = specBoost;
      u.uRainSheen.value = rainSheen;
    }

    const wetRough = weather === 'rain' || weather === 'storm' ? 0.38 : weather === 'snow' ? 0.82 : 0.72;
    for (let i = 0; i < weatherWetMats.length; i++) {
      weatherWetMats[i].roughness = wetRough;
    }

    const snowMix = weather === 'snow' ? 0.42 : 0.0;
    for (let i = 0; i < weatherSnowTintMats.length; i++) {
      const item = weatherSnowTintMats[i];
      item.mat.color.copy(item.baseColor);
      if (snowMix > 0) {
        scratchColor.set('#cbdce8');
        item.mat.color.lerp(scratchColor, snowMix);
      }
    }

    const mistVal = weather === 'fog' ? 0.65 : weather === 'storm' ? 0.45 : weather === 'clear' ? 0.08 : 0.22;
    const snowBoost = weather === 'snow' ? 1.0 : 0.0;
    for (let i = 0; i < fujiUniformsList.length; i++) {
      fujiUniformsList[i].uWeatherMist.value = mistVal;
      fujiUniformsList[i].uSnowBoost.value = snowBoost;
    }

    const auroraOp = weather === 'clear' ? 0.85 : weather === 'fog' ? 0.38 : 0.64;
    for (let i = 0; i < auroraMaterials.length; i++) {
      auroraMaterials[i].uniforms.uOpacity.value = auroraOp;
    }
  }

  // Initialize weather defaults cleanly
  applyWeather(currentWeather);

  // ==========================================================================
  // CONTROLLER API
  // ==========================================================================
  return {
    group: root,

    setScenario(scenarioId: string): void {
      const key = scenarioId.toLowerCase();
      activeScenario = key in scenarioGroups ? key : 'hnd';
      for (const [id, grp] of Object.entries(scenarioGroups)) {
        grp.visible = id === activeScenario;
      }
      if (activeScenario === 'lhr' && !lhrModelsLoaded) {
        loadLhrLandmarks?.();
      }
    },

    setWeather(weather: WeatherType): void {
      if (weather === currentWeather) return;
      applyWeather(weather);
    },

    update(dt: number, elapsed: number, wind: number): void {
      const safeDt = Math.min(Math.max(dt, 0), 0.05);

      // 1. Animated Water Shaders (update only active scenario water uniforms cleanly)
      for (let i = 0; i < waterMaterials.length; i++) {
        waterMaterials[i].uniforms.uTime.value = elapsed;
        waterMaterials[i].uniforms.uWind.value = wind;
      }

      // 2. Pulsing Marine & Aviation Beacons for active scenario
      for (let i = 0; i < pulsingBeacons.length; i++) {
        const b = pulsingBeacons[i];
        if (b.scenario !== activeScenario) continue;
        const pulse = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * b.freq + b.phase), 3);
        (b.sprite.material as THREE.SpriteMaterial).opacity = pulse;
        const s = b.baseScale * (0.78 + pulse * 0.38);
        b.sprite.scale.set(s, s, 1);
      }

      // 3. Flagship HND Living World Animations (Bridge Cars, Bay Ships, Drifting Sakura Petals!)
      if (activeScenario === 'hnd') {
        // Gliding Rainbow Bridge car headlights & taillights (0 GC!)
        if (hndBridgeCarInst && hndBridgeGroup) {
          const span = hndBridgeSpanHalf * 2.0;
          for (let i = 0; i < hndBridgeCars.length; i++) {
            const c = hndBridgeCars[i];
            const dist = (elapsed * c.speed + c.phase) % span;
            const lx = c.dir > 0 ? -hndBridgeSpanHalf + dist : hndBridgeSpanHalf - dist;
            dummy.position.set(lx, hndBridgeDeckY + 0.14, c.laneZ);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            hndBridgeCarInst.setMatrixAt(i, dummy.matrix);
          }
          hndBridgeCarInst.instanceMatrix.needsUpdate = true;
        }

        // Gliding Yurikamome Bay Transit Train through open lower truss deck!
        if (hndYurikamomeTrain) {
          const uTrain = (elapsed * 0.095) % 2.0;
          const goingPos = uTrain < 1.0;
          const frac = goingPos ? uTrain : 2.0 - uTrain;
          const tx = THREE.MathUtils.lerp(-18.2, 18.2, frac);
          hndYurikamomeTrain.position.set(tx, 2.52, goingPos ? 0.55 : -0.55);
          hndYurikamomeTrain.rotation.y = goingPos ? 0 : Math.PI;
        }

        // Gliding Tokyo Bay Ferries & Lantern Boat with gentle swell bobbing
        for (let i = 0; i < hndShips.length; i++) {
          const sh = hndShips[i];
          const u = (elapsed * sh.speed + sh.phase) % 1.0;
          const x = THREE.MathUtils.lerp(sh.startX, sh.endX, u);
          const z = THREE.MathUtils.lerp(sh.startZ, sh.endZ, u);
          const bob = Math.sin(elapsed * 1.8 + sh.bobPhase) * 0.08;
          const roll = Math.cos(elapsed * 1.4 + sh.bobPhase) * 0.035;
          sh.group.position.set(x, -0.34 + bob, z);
          sh.group.rotation.set(0, Math.atan2(sh.endX - sh.startX, sh.endZ - sh.startZ), roll);
          const wakeMat = sh.wakeMesh.material as THREE.MeshBasicMaterial;
          wakeMat.opacity = 0.28 + 0.14 * Math.sin(elapsed * 2.6 + sh.bobPhase);
        }

        // Drifting Sakura Cherry-Blossom Petals swaying in the Tokyo Bay wind!
        if (sakuraPetalInst) {
          const windPush = (wind !== 0 ? wind * 0.85 : -0.45);
          for (let i = 0; i < sakuraPetals.length; i++) {
            const p = sakuraPetals[i];
            const cycle = (elapsed * p.speed * 0.24 + p.phase) % 1.0;
            const py = 0.2 + (1.0 - cycle) * p.baseY;
            const px = p.baseX + Math.sin(elapsed * 1.3 + p.phase) * 1.4 + cycle * windPush * 4.2;
            const pz = p.baseZ + Math.cos(elapsed * 1.1 + p.phase * 1.3) * 1.2;
            dummy.position.set(px, py, pz);
            dummy.rotation.set(
              elapsed * p.spin + p.phase,
              elapsed * p.spin * 0.7 + p.phase,
              Math.sin(elapsed * 2.1 + p.phase) * 0.8
            );
            dummy.scale.setScalar(p.scale);
            dummy.updateMatrix();
            sakuraPetalInst.setMatrixAt(i, dummy.matrix);
          }
          sakuraPetalInst.instanceMatrix.needsUpdate = true;
        }
      }

      // 4. LHR Slowly Rotating London Eye Ferris Wheel (Z axis around exact hub (0, 6.20, 0)!)
      if (activeScenario === 'lhr' && londonEyePivot) {
        londonEyePivot.rotation.z += safeDt * 0.075;
      }

      // 5. YUL Gliding St. Lawrence River Barge
      if (activeScenario === 'yul' && yulBarge) {
        const u = (elapsed * yulBarge.speed + yulBarge.phase) % 1.0;
        const z = THREE.MathUtils.lerp(yulBarge.startZ, yulBarge.endZ, u);
        yulBarge.group.position.set(yulBarge.startX, -0.16 + Math.sin(elapsed * 1.5) * 0.05, z);
        yulBarge.group.rotation.y = 0;
      }

      // 6. KEF Rising Geothermal Blue Lagoon Steam & Undulating 3D Aurora Curtains
      if (activeScenario === 'kef') {
        for (let i = 0; i < kefSteamSprites.length; i++) {
          const st = kefSteamSprites[i];
          const t = (elapsed * 0.18 + st.phase) % 1.0;
          st.sprite.position.set(
            st.baseX + Math.sin(elapsed * 0.65 + i) * 1.8 + wind * t * 2.5,
            0.8 + t * 7.8,
            st.baseZ + Math.cos(elapsed * 0.55 + i) * 1.2
          );
          const sc = 5.5 + t * 7.2;
          st.sprite.scale.set(sc, sc, 1);
          (st.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.44;
        }
        for (let i = 0; i < auroraMaterials.length; i++) {
          auroraMaterials[i].uniforms.uTime.value = elapsed;
        }
      }
    },

    dispose(): void {
      disposed = true;
      for (let i = 0; i < geometries.length; i++) geometries[i].dispose();
      for (let i = 0; i < materials.length; i++) materials[i].dispose();
      for (let i = 0; i < internalTextures.length; i++) internalTextures[i].dispose();
      geometries.length = 0;
      materials.length = 0;
      internalTextures.length = 0;
    },
  };
}
