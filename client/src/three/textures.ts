import * as THREE from 'three';
import type { AirportScenario, ClientGameState, Role } from '../../../shared/types';

export type DiceTextureVariant = Role | 'hidden';

/**
 * Face order for BoxGeometry / RoundedBoxGeometry:
 * 0: +X (right)  -> 3
 * 1: -X (left)   -> 4
 * 2: +Y (top)    -> 1
 * 3: -Y (bottom) -> 6
 * 4: +Z (front)  -> 2
 * 5: -Z (back)   -> 5
 */
export const DIE_FACE_VALUES: readonly number[] = [3, 4, 1, 6, 2, 5];

/**
 * Returns Euler angles [rx, ry, rz] rotating a unit die so that `value` (1..6)
 * faces straight up (+Y) with pips cleanly oriented toward the viewer (+Z).
 */
export function getEulerForTopValue(value: number): [number, number, number] {
  const halfPi = Math.PI / 2;
  switch (value) {
    case 1:
      return [0, 0, 0];
    case 6:
      return [Math.PI, 0, 0];
    case 2:
      return [-halfPi, 0, 0];
    case 5:
      return [halfPi, 0, 0];
    case 3:
      return [0, 0, halfPi];
    case 4:
      return [0, 0, -halfPi];
    default:
      return [0, 0, 0];
  }
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.26, 0.26],
    [0.5, 0.5],
    [0.74, 0.74],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.27, 0.23],
    [0.73, 0.23],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.77],
    [0.73, 0.77],
  ],
};

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context for procedural texture.');
  }
  return [canvas, ctx];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class CockpitTextureBank {
  private readonly textures: THREE.Texture[] = [];
  private readonly maxAnisotropy: number;

  public readonly brushedMetalMap: THREE.CanvasTexture;
  public readonly brushedMetalBump: THREE.CanvasTexture;
  public readonly brushedMetalRoughness: THREE.CanvasTexture;

  public readonly glareshieldLeatherMap: THREE.CanvasTexture;
  public readonly glareshieldLeatherBump: THREE.CanvasTexture;
  public readonly glareshieldLeatherRoughness: THREE.CanvasTexture;

  public readonly bulkheadMap: THREE.CanvasTexture;
  public readonly bulkheadBump: THREE.CanvasTexture;
  public readonly bulkheadRoughness: THREE.CanvasTexture;

  public readonly attitudeSphereMap: THREE.CanvasTexture;
  public readonly runwayMap: THREE.CanvasTexture;
  public readonly runwayBump: THREE.CanvasTexture;
  public readonly cloudSpriteMap: THREE.CanvasTexture;
  public readonly glowSpriteMap: THREE.CanvasTexture;
  public readonly steamSpriteMap: THREE.CanvasTexture;
  public readonly hazardStripeMap: THREE.CanvasTexture;
  public readonly skylineFacadeMap: THREE.CanvasTexture;
  public readonly airportConcreteMap: THREE.CanvasTexture;
  public readonly creviceAoMap: THREE.CanvasTexture;
  public readonly apronAlphaMap: THREE.CanvasTexture;

  // Rainy-Night Museum Miniature Airport Diorama textures
  public readonly walnutWoodMap: THREE.CanvasTexture;
  public readonly walnutWoodBump: THREE.CanvasTexture;
  public readonly wetAsphaltMap: THREE.CanvasTexture;
  public readonly wetAsphaltRoughness: THREE.CanvasTexture;
  public readonly wetReflectionStreakMap: THREE.CanvasTexture;
  public readonly rippleRingMap: THREE.CanvasTexture;
  public readonly terminalInteriorMap: THREE.CanvasTexture;
  public readonly hazardPoleStripeMap: THREE.CanvasTexture;

  // Photorealistic exterior panoramas, aerial satellite maps & aerospace riveted aluminum skin
  public readonly skyDuskPanoramaMap: THREE.CanvasTexture;
  public readonly skyAuroraPanoramaMap: THREE.CanvasTexture;
  public readonly aerialCityDuskMap: THREE.CanvasTexture;
  public readonly aerialAlpineDuskMap: THREE.CanvasTexture;
  public readonly aircraftSkinMap: THREE.CanvasTexture;
  public readonly aircraftSkinBump: THREE.CanvasTexture;
  public readonly aircraftSkinRoughness: THREE.CanvasTexture;

  public skyDuskLoaded = false;
  public skyAuroraLoaded = false;
  public aircraftSkinImage: HTMLImageElement | null = null;

  private readonly skyLoadedListeners: Array<() => void> = [];
  private readonly skinLoadedListeners: Array<(img: HTMLImageElement) => void> = [];

  private disposed = false;

  private readonly diceFaceCache = new Map<string, THREE.CanvasTexture>();
  private readonly brassPlaqueCache = new Map<string, THREE.CanvasTexture>();
  private readonly terminalSignCache = new Map<string, THREE.CanvasTexture>();
  private readonly runwayCache = new Map<string, THREE.CanvasTexture>();
  private readonly holdSignCache = new Map<string, THREE.CanvasTexture>();
  private readonly regionalTerrainCache = new Map<string, THREE.CanvasTexture>();
  private runwayAsphaltImage: HTMLImageElement | null = null;

  // Dynamic glass avionics canvases
  public readonly pfdTexture: THREE.CanvasTexture;
  private readonly pfdCanvas: HTMLCanvasElement;
  private readonly pfdCtx: CanvasRenderingContext2D;

  public readonly radarTexture: THREE.CanvasTexture;
  private readonly radarCanvas: HTMLCanvasElement;
  private readonly radarCtx: CanvasRenderingContext2D;

  public readonly ecamTexture: THREE.CanvasTexture;
  private readonly ecamCanvas: HTMLCanvasElement;
  private readonly ecamCtx: CanvasRenderingContext2D;

  private lastAvionicsKey = '';

  constructor(maxAnisotropy = 16) {
    this.maxAnisotropy = Math.min(16, Math.max(1, maxAnisotropy));

    const brushed = this.createBrushedMetalTextures();
    this.brushedMetalMap = brushed.map;
    this.brushedMetalBump = brushed.bump;
    this.brushedMetalRoughness = brushed.roughness;

    const leather = this.createProceduralSurfaceFallback('#141820', 0.84, 5501, 2, 2);
    this.glareshieldLeatherMap = leather.map;
    this.glareshieldLeatherBump = leather.bump;
    this.glareshieldLeatherRoughness = leather.roughness;

    const bulkhead = this.createProceduralSurfaceFallback('#121822', 0.56, 7703, 3, 2);
    this.bulkheadMap = bulkhead.map;
    this.bulkheadBump = bulkhead.bump;
    this.bulkheadRoughness = bulkhead.roughness;

    this.attitudeSphereMap = this.createAttitudeSphereTexture();
    const runway = this.createRunwayTexture();
    this.runwayMap = runway.map;
    this.runwayBump = runway.bump;
    this.cloudSpriteMap = this.createCloudSpriteTexture();
    this.glowSpriteMap = this.createGlowSpriteTexture();
    this.steamSpriteMap = this.createSteamSpriteTexture();
    this.hazardStripeMap = this.createHazardStripeTexture();
    this.skylineFacadeMap = this.createSkylineFacadeTexture();
    this.airportConcreteMap = this.createAirportConcreteTexture();
    this.creviceAoMap = this.createCreviceAoTexture();
    this.apronAlphaMap = this.createApronAlphaTexture();

    const walnut = this.createWalnutWoodTextures();
    this.walnutWoodMap = walnut.map;
    this.walnutWoodBump = walnut.bump;
    const wetAsphalt = this.createWetAsphaltTextures();
    this.wetAsphaltMap = wetAsphalt.map;
    this.wetAsphaltRoughness = wetAsphalt.roughness;
    this.wetReflectionStreakMap = this.createWetReflectionStreakTexture();
    this.rippleRingMap = this.createRippleRingTexture();
    this.terminalInteriorMap = this.createTerminalInteriorTexture();
    this.hazardPoleStripeMap = this.createHazardPoleStripeTexture();

    this.skyDuskPanoramaMap = this.createSkyPanoramaFallback(false);
    this.skyAuroraPanoramaMap = this.createSkyPanoramaFallback(true);
    this.aerialCityDuskMap = this.createAerialTerrainFallback(false);
    this.aerialAlpineDuskMap = this.createAerialTerrainFallback(true);

    const skin = this.createProceduralSurfaceFallback('#dde4ec', 0.34, 8842, 2, 2);
    this.aircraftSkinMap = skin.map;
    this.aircraftSkinBump = skin.bump;
    this.aircraftSkinRoughness = skin.roughness;

    // Seamlessly upgrade procedural fallbacks with Nano Banana 3 PBR albedo maps + luminance-derived bump/roughness
    this.loadNanoPBRTextures();

    // Exact 1:1 square-texel 2x Retina backing canvases matching Tier B MIP PlaneGeometry aspects:
    // PFD & ECAM: 1.00 x 0.38 (2.6316:1) -> 1348x512; ND Radar: 1.06 x 0.38 (2.7895:1) -> 1428x512!
    [this.pfdCanvas, this.pfdCtx] = makeCanvas(1348, 512);
    this.pfdTexture = this.registerTexture(new THREE.CanvasTexture(this.pfdCanvas), true);

    [this.radarCanvas, this.radarCtx] = makeCanvas(1428, 512);
    this.radarTexture = this.registerTexture(new THREE.CanvasTexture(this.radarCanvas), true);

    [this.ecamCanvas, this.ecamCtx] = makeCanvas(1348, 512);
    this.ecamTexture = this.registerTexture(new THREE.CanvasTexture(this.ecamCanvas), true);
  }

  private registerTexture<T extends THREE.Texture>(tex: T, srgb = true): T {
    if (srgb) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.anisotropy = this.maxAnisotropy;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  public getDiceFaceTexture(variant: DiceTextureVariant, value: number): THREE.CanvasTexture {
    const key = variant === 'hidden' ? 'hidden' : `${variant}_${value}`;
    const cached = this.diceFaceCache.get(key);
    if (cached) return cached;

    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);

    if (variant === 'hidden') {
      const grad = ctx.createRadialGradient(size * 0.35, size * 0.3, 12, size * 0.5, size * 0.5, size * 0.72);
      grad.addColorStop(0, '#334155');
      grad.addColorStop(0.55, '#1e293b');
      grad.addColorStop(1, '#0b1120');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Frosted diagonal glass grain
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 4;
      for (let i = -size; i < size * 2; i += 22) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i - size, size);
        ctx.stroke();
      }

      // Inner frosted frame
      drawRoundedRect(ctx, 18, 18, size - 36, size - 36, 28);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Glowing "?" mark
      ctx.save();
      ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 132px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', size / 2, size / 2 + 8);
      ctx.restore();
    } else {
      const isPilot = variant === 'pilot';
      // Rich glossy enamel gradient
      const bg = ctx.createRadialGradient(size * 0.32, size * 0.28, 16, size * 0.5, size * 0.5, size * 0.78);
      if (isPilot) {
        bg.addColorStop(0, '#38bdf8');
        bg.addColorStop(0.45, '#0ea5e9');
        bg.addColorStop(1, '#0369a1');
      } else {
        bg.addColorStop(0, '#fdba74');
        bg.addColorStop(0.42, '#f97316');
        bg.addColorStop(1, '#c2410c');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      // Subtle glossy highlight arc
      const gloss = ctx.createLinearGradient(0, 0, 0, size * 0.55);
      gloss.addColorStop(0, 'rgba(255, 255, 255, 0.32)');
      gloss.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      drawRoundedRect(ctx, 16, 16, size - 32, size * 0.45, 26);
      ctx.fillStyle = gloss;
      ctx.fill();

      // Crisp inner beveled border
      drawRoundedRect(ctx, 14, 14, size - 28, size - 28, 30);
      ctx.strokeStyle = isPilot ? 'rgba(186, 230, 253, 0.48)' : 'rgba(254, 215, 170, 0.50)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Recessed sculpted pips
      const pips = PIP_LAYOUTS[value] ?? PIP_LAYOUTS[1];
      const pipRadius = value === 1 ? 30 : 21;

      for (const [nx, ny] of pips) {
        const px = nx * size;
        const py = ny * size;

        // Subtle recessed socket ring
        ctx.beginPath();
        ctx.arc(px, py + 2.5, pipRadius + 3.5, 0, Math.PI * 2);
        ctx.fillStyle = isPilot ? 'rgba(7, 45, 74, 0.45)' : 'rgba(92, 24, 6, 0.45)';
        ctx.fill();

        // Main crisp pip body
        const pipGrad = ctx.createRadialGradient(
          px - pipRadius * 0.28,
          py - pipRadius * 0.28,
          2,
          px,
          py,
          pipRadius
        );
        pipGrad.addColorStop(0, '#ffffff');
        pipGrad.addColorStop(0.75, '#f1f5f9');
        pipGrad.addColorStop(1, isPilot ? '#bae6fd' : '#fed7aa');

        ctx.beginPath();
        ctx.arc(px, py, pipRadius, 0, Math.PI * 2);
        ctx.fillStyle = pipGrad;
        ctx.fill();

        // Highlight dot on single center pip
        if (value === 1) {
          ctx.beginPath();
          ctx.arc(px, py, pipRadius * 0.82, 0, Math.PI * 2);
          ctx.strokeStyle = isPilot ? 'rgba(2, 132, 199, 0.25)' : 'rgba(234, 88, 12, 0.28)';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }
    }

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    this.diceFaceCache.set(key, tex);
    return tex;
  }

  public createDiceMaterials(variant: DiceTextureVariant): THREE.MeshPhysicalMaterial[] {
    const isHidden = variant === 'hidden';
    return DIE_FACE_VALUES.map((val) => {
      const map = this.getDiceFaceTexture(variant, val);
      return new THREE.MeshPhysicalMaterial({
        map,
        roughness: isHidden ? 0.34 : 0.14,
        metalness: isHidden ? 0.15 : 0.06,
        clearcoat: isHidden ? 0.45 : 1.0,
        clearcoatRoughness: isHidden ? 0.25 : 0.08,
        reflectivity: 0.9,
        emissive: new THREE.Color(
          variant === 'pilot' ? '#075985' : variant === 'copilot' ? '#9a3412' : '#0f172a'
        ),
        emissiveIntensity: isHidden ? 0.12 : 0.08,
      });
    });
  }

  private createBrushedMetalTextures(): {
    map: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
  } {
    // Lightweight instant fallback (128x128); upgraded asynchronously to 1024x1024 Nano Banana 3 PBR map
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const [bumpCanvas, bCtx] = makeCanvas(size, size);
    const [roughCanvas, rCtx] = makeCanvas(size, size);

    ctx.fillStyle = '#202938';
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#9a9a9a';
    rCtx.fillRect(0, 0, size, size);

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let y = 0; y < size; y += 1) {
      const v = Math.floor(28 + rand() * 16);
      const b = Math.floor(114 + rand() * 28);
      const r = Math.floor(132 + rand() * 44);
      ctx.fillStyle = `rgb(${v}, ${v + 7}, ${v + 18})`;
      ctx.fillRect(0, y, size, 1);
      bCtx.fillStyle = `rgb(${b}, ${b}, ${b})`;
      bCtx.fillRect(0, y, size, 1);
      rCtx.fillStyle = `rgb(${r}, ${r}, ${r})`;
      rCtx.fillRect(0, y, size, 1);
    }

    const map = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2, 2);

    const bump = this.registerTexture(new THREE.CanvasTexture(bumpCanvas), false);
    bump.wrapS = THREE.RepeatWrapping;
    bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(2, 2);

    const roughness = this.registerTexture(new THREE.CanvasTexture(roughCanvas), false);
    roughness.wrapS = THREE.RepeatWrapping;
    roughness.wrapT = THREE.RepeatWrapping;
    roughness.repeat.set(2, 2);

    return { map, bump, roughness };
  }

  private createAttitudeSphereTexture(): THREE.CanvasTexture {
    const w = 1024;
    const h = 512;
    const [canvas, ctx] = makeCanvas(w, h);

    // Upper hemisphere: crisp aviation artificial-horizon blue sky
    const sky = ctx.createLinearGradient(0, 0, 0, h / 2);
    sky.addColorStop(0, '#075985');
    sky.addColorStop(0.55, '#0284c7');
    sky.addColorStop(1, '#38bdf8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h / 2);

    // Lower hemisphere: rich cockpit terracotta earth
    const earth = ctx.createLinearGradient(0, h / 2, 0, h);
    earth.addColorStop(0, '#b45309');
    earth.addColorStop(0.25, '#7c2d12');
    earth.addColorStop(1, '#2b1008');
    ctx.fillStyle = earth;
    ctx.fillRect(0, h / 2, w, h / 2);

    // Subtle ground perspective meridians
    ctx.strokeStyle = 'rgba(255, 224, 180, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const x = (i / 16) * w;
      ctx.beginPath();
      ctx.moveTo(x, h / 2);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // Crisp bright white artificial horizon line
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, h / 2 - 3, w, 6);

    // Pitch ladders on both front (u=0.25) and back (u=0.75) so sphere orientation is effortless
    const drawPitchLadder = (centerX: number) => {
      ctx.strokeStyle = '#f8fafc';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 18px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const pitchAngles = [-30, -20, -10, 10, 20, 30];
      for (const deg of pitchAngles) {
        const py = h / 2 - (deg / 90) * (h / 2);
        const halfLen = Math.abs(deg) % 20 === 0 ? 46 : 30;
        ctx.lineWidth = Math.abs(deg) % 20 === 0 ? 3.5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(centerX - halfLen, py);
        ctx.lineTo(centerX + halfLen, py);
        ctx.stroke();

        // Small downward/upward ticks on ends
        const tickDir = deg > 0 ? 6 : -6;
        ctx.beginPath();
        ctx.moveTo(centerX - halfLen, py);
        ctx.lineTo(centerX - halfLen, py + tickDir);
        ctx.moveTo(centerX + halfLen, py);
        ctx.lineTo(centerX + halfLen, py + tickDir);
        ctx.stroke();

        if (Math.abs(deg) !== 5) {
          const label = String(Math.abs(deg));
          ctx.fillText(label, centerX - halfLen - 20, py);
          ctx.fillText(label, centerX + halfLen + 20, py);
        }
      }

      // 5-degree minor ticks
      ctx.lineWidth = 2;
      for (const deg of [-25, -15, -5, 5, 15, 25]) {
        const py = h / 2 - (deg / 90) * (h / 2);
        ctx.beginPath();
        ctx.moveTo(centerX - 14, py);
        ctx.lineTo(centerX + 14, py);
        ctx.stroke();
      }
    };

    // SphereGeometry places u = 0.25 at +Z (facing viewer!)
    drawPitchLadder(w * 0.25);
    drawPitchLadder(w * 0.75);

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  private createProceduralSurfaceFallback(
    baseHex: string,
    roughBase: number,
    seedStart: number,
    repeatX: number,
    repeatY: number
  ): {
    map: THREE.CanvasTexture;
    bump: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
  } {
    // Lightweight instant fallback (128x128); asynchronously upgraded by loadNanoPBRTextures()
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const [bumpCanvas, bCtx] = makeCanvas(size, size);
    const [roughCanvas, rCtx] = makeCanvas(size, size);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    const rByte = Math.round(Math.max(0, Math.min(1, roughBase)) * 255);
    rCtx.fillStyle = `rgb(${rByte},${rByte},${rByte})`;
    rCtx.fillRect(0, 0, size, size);

    let seed = seedStart;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const delta = (rand() - 0.5) * 28;
      ctx.fillStyle = delta > 0 ? `rgba(255,255,255,${delta / 360})` : `rgba(0,0,0,${-delta / 280})`;
      ctx.fillRect(x, y, 2, 2);
      const b = Math.floor(128 + delta * 1.4);
      bCtx.fillStyle = `rgb(${b},${b},${b})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    const map = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);

    const bump = this.registerTexture(new THREE.CanvasTexture(bumpCanvas), false);
    bump.wrapS = THREE.RepeatWrapping;
    bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(repeatX, repeatY);

    const roughness = this.registerTexture(new THREE.CanvasTexture(roughCanvas), false);
    roughness.wrapS = THREE.RepeatWrapping;
    roughness.wrapT = THREE.RepeatWrapping;
    roughness.repeat.set(repeatX, repeatY);

    return { map, bump, roughness };
  }

  /**
   * Safely upgrades a texture's backing image to a new resolution on WebGL2.
   * Disposes the previous immutable `gl.texStorage2D` GPU allocation first while
   * keeping the exact same `THREE.Texture` JS reference bound across all materials/uniforms!
   */
  private upgradeTextureImage(
    tex: THREE.CanvasTexture,
    img: HTMLImageElement | HTMLCanvasElement
  ): void {
    tex.dispose();
    (tex as unknown as { image: HTMLImageElement | HTMLCanvasElement }).image = img;
    tex.needsUpdate = true;
  }

  private loadNanoPBRTextures(): void {
    const loader = new THREE.ImageLoader();
    loader.setCrossOrigin('anonymous');

    // Process at most ONE PBR image derivation per animation frame to prevent main-thread startup stalls
    const workQueue: Array<() => void> = [];
    let draining = false;
    const drainNext = () => {
      if (this.disposed) {
        workQueue.length = 0;
        draining = false;
        return;
      }
      const task = workQueue.shift();
      if (task) {
        task();
      }
      if (workQueue.length > 0) {
        requestAnimationFrame(drainNext);
      } else {
        draining = false;
      }
    };
    const enqueueWork = (fn: () => void) => {
      workQueue.push(fn);
      if (!draining) {
        draining = true;
        requestAnimationFrame(drainNext);
      }
    };

    const applySurface = (
      url: string,
      albedoTex: THREE.CanvasTexture,
      bumpTex: THREE.CanvasTexture,
      roughTex: THREE.CanvasTexture,
      roughMin: number,
      roughMax: number,
      invertRough: boolean
    ) => {
      loader.load(
        url,
        (img) => {
          if (this.disposed) return;
          // Dispose old fallback WebGL2 texStorage2D & bind full-res decoded albedo image directly
          this.upgradeTextureImage(albedoTex, img);

          // Derive bump & roughness maps at fast 256x256 (16x fewer pixels, <2ms!) on its own rAF slice
          enqueueWork(() => {
            if (this.disposed) return;
            const size = 256;
            const [, sampleCtx] = makeCanvas(size, size);
            sampleCtx.drawImage(img, 0, 0, size, size);

            const [bumpC, bCtx] = makeCanvas(size, size);
            const [roughC, rCtx] = makeCanvas(size, size);

            const srcData = sampleCtx.getImageData(0, 0, size, size);
            const bData = bCtx.createImageData(size, size);
            const rData = rCtx.createImageData(size, size);
            const px = srcData.data;

            let sumLum = 0;
            const totalPx = size * size;
            for (let i = 0; i < px.length; i += 4) {
              sumLum += px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
            }
            const avgLum = sumLum / Math.max(1, totalPx);

            for (let i = 0; i < px.length; i += 4) {
              const lum = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
              const normDelta = Math.max(-1, Math.min(1, (lum - avgLum) / 55));

              const bVal = Math.max(0, Math.min(255, Math.round(128 + normDelta * 96)));
              bData.data[i] = bVal;
              bData.data[i + 1] = bVal;
              bData.data[i + 2] = bVal;
              bData.data[i + 3] = 255;

              const t = Math.max(0, Math.min(1, 0.5 + (invertRough ? -normDelta : normDelta) * 0.5));
              const rVal = Math.round((roughMin + t * (roughMax - roughMin)) * 255);
              rData.data[i] = rVal;
              rData.data[i + 1] = rVal;
              rData.data[i + 2] = rVal;
              rData.data[i + 3] = 255;
            }

            bCtx.putImageData(bData, 0, 0);
            rCtx.putImageData(rData, 0, 0);

            this.upgradeTextureImage(bumpTex, bumpC);
            this.upgradeTextureImage(roughTex, roughC);
          });
        },
        undefined,
        () => {
          // Graceful fallback: keep procedural CanvasTextures silently
        }
      );
    };

    const baseUrl = import.meta.env.BASE_URL || '/';

    applySurface(
      `${baseUrl}textures/cockpit-metal.png`,
      this.brushedMetalMap,
      this.brushedMetalBump,
      this.brushedMetalRoughness,
      0.52,
      0.78,
      true
    );
    applySurface(
      `${baseUrl}textures/glareshield-leather.png`,
      this.glareshieldLeatherMap,
      this.glareshieldLeatherBump,
      this.glareshieldLeatherRoughness,
      0.72,
      0.94,
      false
    );
    applySurface(
      `${baseUrl}textures/cockpit-bulkhead.png`,
      this.bulkheadMap,
      this.bulkheadBump,
      this.bulkheadRoughness,
      0.34,
      0.66,
      true
    );

    // Runway asphalt: tile real PBR asphalt + composite markings & derive fast 256x512 bump on its own rAF slice
    loader.load(
      `${baseUrl}textures/runway-asphalt.png`,
      (img) => {
        if (this.disposed) return;
        this.runwayAsphaltImage = img;
        enqueueWork(() => {
          if (this.disposed) return;
          const w = 512;
          const h = 1024;
          const [canvas, ctx] = makeCanvas(w, h);
          ctx.drawImage(img, 0, 0, w, w);
          ctx.drawImage(img, 0, w, w, w);
          this.drawRunwayMarkings(ctx, w, h, '24L', false);
          this.upgradeTextureImage(this.runwayMap, canvas);

          // Upgrade every cached per-airport ICAO runway texture with real asphalt grain too!
          for (const [desig, tex] of this.runwayCache.entries()) {
            const [rc, rctx] = makeCanvas(w, h);
            rctx.drawImage(img, 0, 0, w, w);
            rctx.drawImage(img, 0, w, w, w);
            this.drawRunwayMarkings(rctx, w, h, desig, false);
            this.upgradeTextureImage(tex, rc);
          }

          // Lightweight 256x512 tarmac bump derivation (4x fewer pixels)
          const bw = 256;
          const bh = 512;
          const [bumpC, bCtx] = makeCanvas(bw, bh);
          bCtx.drawImage(img, 0, 0, bw, bw);
          bCtx.drawImage(img, 0, bw, bw, bw);
          const src = bCtx.getImageData(0, 0, bw, bh);
          const px = src.data;
          for (let i = 0; i < px.length; i += 4) {
            const lum = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
            const b = Math.max(0, Math.min(255, Math.round(lum * 1.45)));
            px[i] = b;
            px[i + 1] = b;
            px[i + 2] = b;
            px[i + 3] = 255;
          }
          bCtx.putImageData(src, 0, 0);
          this.upgradeTextureImage(this.runwayBump, bumpC);
        });
      },
      undefined,
      () => {
        // Keep procedural runway texture fallback silently
      }
    );

    // Upgrade skyline skyscrapers & airport structures with Nano Banana 3 architectural PBR maps (instant procedural fallback!)
    const loadDirectAlbedo = (url: string, targetTex: THREE.CanvasTexture) => {
      loader.load(
        url,
        (img) => {
          if (this.disposed) return;
          this.upgradeTextureImage(targetTex, img);
        },
        undefined,
        () => {
          // Keep procedural architectural facade fallback silently
        }
      );
    };
    loadDirectAlbedo(`${baseUrl}textures/city-facade.png`, this.skylineFacadeMap);
    loadDirectAlbedo(`${baseUrl}textures/airport-concrete.png`, this.airportConcreteMap);
    loadDirectAlbedo(`${baseUrl}textures/aerial-city-dusk.jpg`, this.aerialCityDuskMap);
    loadDirectAlbedo(`${baseUrl}textures/aerial-alpine-dusk.jpg`, this.aerialAlpineDuskMap);

    // Photographic 360-degree twilight & arctic aurora sky panoramas (dispose old WebGL2 storage BEFORE triggering PMREM IBL refresh!)
    const loadSkyPanorama = (
      url: string,
      targetTex: THREE.CanvasTexture,
      kind: 'dusk' | 'aurora'
    ) => {
      loader.load(
        url,
        (img) => {
          if (this.disposed) return;
          this.upgradeTextureImage(targetTex, img);
          if (kind === 'dusk') this.skyDuskLoaded = true;
          else this.skyAuroraLoaded = true;
          for (const cb of this.skyLoadedListeners) cb();
        },
        undefined,
        () => {
          // Keep smooth procedural sky gradient fallback silently
        }
      );
    };
    loadSkyPanorama(`${baseUrl}textures/sky-dusk-panorama.jpg`, this.skyDuskPanoramaMap, 'dusk');
    loadSkyPanorama(`${baseUrl}textures/sky-aurora-panorama.jpg`, this.skyAuroraPanoramaMap, 'aurora');

    // Riveted aerospace aluminum skin for 3rd-person commercial airliner (albedo + derived bump/roughness + fuselage composite!)
    applySurface(
      `${baseUrl}textures/aircraft-skin.jpg`,
      this.aircraftSkinMap,
      this.aircraftSkinBump,
      this.aircraftSkinRoughness,
      0.24,
      0.52,
      true
    );
    loader.load(
      `${baseUrl}textures/aircraft-skin.jpg`,
      (img) => {
        if (this.disposed) return;
        this.aircraftSkinImage = img;
        for (const cb of this.skinLoadedListeners) cb(img);
      },
      undefined,
      () => {
        // Keep clean aluminum fallback silently
      }
    );
  }

  public onSkyPanoramaLoaded(cb: () => void): void {
    this.skyLoadedListeners.push(cb);
    if (this.skyDuskLoaded || this.skyAuroraLoaded) {
      cb();
    }
  }

  public onAircraftSkinLoaded(cb: (img: HTMLImageElement) => void): void {
    this.skinLoadedListeners.push(cb);
    if (this.aircraftSkinImage) {
      cb(this.aircraftSkinImage);
    }
  }

  private drawRunwayMarkings(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    designator = '24L',
    includeSyntheticSkid = true
  ): void {
    // Realistic dark rubber touchdown skid wear concentrated around aiming point & TDZ
    const skidGrad = ctx.createLinearGradient(0, h * 0.36, 0, h * 0.72);
    skidGrad.addColorStop(0, 'rgba(4, 6, 10, 0)');
    skidGrad.addColorStop(0.35, includeSyntheticSkid ? 'rgba(4, 6, 10, 0.56)' : 'rgba(4, 6, 10, 0.38)');
    skidGrad.addColorStop(0.7, includeSyntheticSkid ? 'rgba(4, 6, 10, 0.44)' : 'rgba(4, 6, 10, 0.28)');
    skidGrad.addColorStop(1, 'rgba(4, 6, 10, 0)');
    ctx.fillStyle = skidGrad;
    ctx.fillRect(w * 0.28, h * 0.36, w * 0.44, h * 0.36);

    // Subtle dual main-gear tire track streaks inside skid zone
    ctx.fillStyle = 'rgba(4, 6, 10, 0.22)';
    ctx.fillRect(w * 0.37, h * 0.42, 34, h * 0.24);
    ctx.fillRect(w * 0.63 - 34, h * 0.42, 34, h * 0.24);

    // 1. ICAO Yellow Blast Pad / Stopway Chevrons (`>>>`) before approach threshold (bottom of texture = +Z approach end!)
    const blastTop = h - 78;
    ctx.save();
    ctx.beginPath();
    ctx.rect(24, blastTop, w - 48, h - blastTop);
    ctx.clip();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
    ctx.lineWidth = 14;
    for (let cy = blastTop + 14; cy < h + 80; cy += 42) {
      ctx.beginPath();
      ctx.moveTo(40, cy + 56);
      ctx.lineTo(w / 2, cy - 22);
      ctx.lineTo(w - 40, cy + 56);
      ctx.stroke();
    }
    ctx.restore();

    // Threshold cross-bar separating yellow stopway from active runway
    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.fillRect(26, blastTop - 8, w - 52, 8);

    // 2. Crisp ICAO White Side Edge Stripes (from far end down to threshold bar)
    ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.fillRect(26, 0, 11, blastTop);
    ctx.fillRect(w - 37, 0, 11, blastTop);

    // 3. 8-Stripe ICAO Piano-Key Threshold Markings (approach end + subtle far departure end)
    ctx.fillStyle = 'rgba(248, 250, 252, 0.93)';
    const keyW = 22;
    const keyH = 86;
    const threshY = blastTop - keyH - 12;
    for (let i = 0; i < 8; i++) {
      const sideX = i < 4 ? 56 + i * 38 : w - 56 - keyW - (7 - i) * 38;
      ctx.fillRect(sideX, threshY, keyW, keyH);
      // Far end piano keys
      ctx.fillRect(sideX, 16, keyW, 54);
    }

    // 4. Crisp Authentic ICAO Runway Designator (`24L`, `27R`, `34R`, `19R`, `01`, `15`, etc.)
    ctx.save();
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const hasLetter = /[LRC]$/.test(designator);
    const digits = hasLetter ? designator.slice(0, -1) : designator;
    const letter = hasLetter ? designator.slice(-1) : '';
    ctx.save();
    ctx.translate(w / 2, threshY - (hasLetter ? 68 : 54));
    ctx.scale(0.84, 1.18); // tall authentic ICAO pavement numeral proportion
    ctx.font = '900 72px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(digits, 0, 0);
    ctx.restore();
    if (letter) {
      ctx.save();
      ctx.translate(w / 2, threshY - 22);
      ctx.scale(0.95, 1.05);
      ctx.font = '900 38px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(letter, 0, 0);
      ctx.restore();
    }
    ctx.restore();

    // 5. ICAO Paired Touchdown Zone Bars (3-bar -> Aiming Point Blocks -> 2-bar -> 1-bar!)
    ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    // First TDZ 3-bar pair (just past numbers)
    const tdz1Y = threshY - 166;
    for (let b = 0; b < 3; b++) {
      ctx.fillRect(80 + b * 24, tdz1Y, 14, 52);
      ctx.fillRect(w - 94 - b * 24, tdz1Y, 14, 52);
    }
    // Wide Aiming Point Blocks (1000ft marker)
    const aimY = threshY - 300;
    ctx.fillRect(88, aimY, 54, 108);
    ctx.fillRect(w - 142, aimY, 54, 108);
    // Second TDZ 2-bar pair
    const tdz2Y = aimY - 82;
    for (let b = 0; b < 2; b++) {
      ctx.fillRect(92 + b * 26, tdz2Y, 15, 50);
      ctx.fillRect(w - 107 - b * 26, tdz2Y, 15, 50);
    }
    // Third TDZ 1-bar pair
    const tdz3Y = tdz2Y - 86;
    ctx.fillRect(104, tdz3Y, 16, 48);
    ctx.fillRect(w - 120, tdz3Y, 16, 48);

    // 6. Crisp Dashed White ICAO Centerline (stops cleanly above numbers & far piano keys)
    for (let y = 92; y < threshY - 120; y += 92) {
      ctx.fillRect(w / 2 - 7, y, 14, 52);
    }
  }

  /**
   * Returns a cached per-airport ICAO Annex 14 runway texture with authentic designator
   * (`24L`, `27R`, `34R`, `19R`, `01`, `15`, plus secondary `27L`, `19L`, `05`, `10`), blast chevrons,
   * 8-stripe piano keys, paired TDZ bars, aiming blocks & rubber touchdown skid marks!
   */
  public getRunwayTexture(designator: string): THREE.CanvasTexture {
    const cached = this.runwayCache.get(designator);
    if (cached) return cached;

    const w = 512;
    const h = 1024;
    const [canvas, ctx] = makeCanvas(w, h);

    if (this.runwayAsphaltImage) {
      ctx.drawImage(this.runwayAsphaltImage, 0, 0, w, w);
      ctx.drawImage(this.runwayAsphaltImage, 0, w, w, w);
      this.drawRunwayMarkings(ctx, w, h, designator, false);
    } else {
      ctx.fillStyle = '#181c24';
      ctx.fillRect(0, 0, w, h);
      let seed = 4242 + designator.charCodeAt(0) * 13;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 3800; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const shade = Math.floor(18 + rand() * 24);
        ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 6})`;
        ctx.fillRect(x, y, 3, 3);
      }
      this.drawRunwayMarkings(ctx, w, h, designator, true);
    }

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    this.runwayCache.set(designator, tex);
    return tex;
  }

  /**
   * Illuminated ICAO Mandatory Runway Holding-Position Sign (`24L | A1`) — red white-text runway box + yellow black-text taxiway box.
   */
  public getHoldSignTexture(rwyNum: string, twyCode = 'A1'): THREE.CanvasTexture {
    const key = `${rwyNum}_${twyCode}`;
    const cached = this.holdSignCache.get(key);
    if (cached) return cached;

    const w = 256;
    const h = 96;
    const [canvas, ctx] = makeCanvas(w, h);

    // Left red ICAO mandatory instruction half
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, 152, h);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 144, h - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 50px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rwyNum, 76, h / 2 + 2);

    // Right yellow/black ICAO taxiway location half
    ctx.fillStyle = '#111827';
    ctx.fillRect(152, 0, w - 152, h);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 6;
    ctx.strokeRect(156, 4, w - 160, h - 8);
    ctx.fillStyle = '#facc15';
    ctx.font = '900 46px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(twyCode, 152 + (w - 152) / 2, h / 2 + 2);

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    this.holdSignCache.set(key, tex);
    return tex;
  }

  /**
   * Rich seamlessly-tiled miniature diorama outer terrain texture per real-world biome (eliminates flat solid-color ground!).
   */
  public getRegionalTerrainTexture(
    style: 'snow' | 'park' | 'bay' | 'volcanic' | 'valley'
  ): THREE.CanvasTexture {
    const cached = this.regionalTerrainCache.get(style);
    if (cached) return cached;

    const size = 512;
    const [canvas, ctx] = makeCanvas(size, size);
    let seed = style.charCodeAt(0) * 1009 + style.charCodeAt(1) * 37;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    if (style === 'snow') {
      // Crisp Canadian / Nordic snow blanket with wind-sculpted drifts & subtle cold blue shadow pockets
      ctx.fillStyle = '#8faac6';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 140; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rx = 28 + rand() * 72;
        const ry = 14 + rand() * 34;
        const bright = rand() > 0.42;
        const g = ctx.createRadialGradient(x, y, 4, x, y, rx);
        g.addColorStop(0, bright ? 'rgba(235, 246, 255, 0.42)' : 'rgba(54, 78, 108, 0.34)');
        g.addColorStop(1, 'rgba(143, 170, 198, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle plowed snowy perimeter road lanes & frost grain
      ctx.strokeStyle = 'rgba(42, 58, 82, 0.25)';
      ctx.lineWidth = 4;
      for (let r = 80; r < size; r += 168) {
        ctx.beginPath();
        ctx.moveTo(0, r);
        ctx.bezierCurveTo(size * 0.33, r + 14, size * 0.66, r - 12, size, r);
        ctx.stroke();
      }
      for (let i = 0; i < 3200; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(45,66,94,0.12)';
        ctx.fillRect(rand() * size, rand() * size, 2, 2);
      }
    } else if (style === 'park') {
      // Rainy English countryside / Heathrow green meadow turf + hedged pasture mosaics + damp country tracks
      ctx.fillStyle = '#183024';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 95; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rw = 36 + rand() * 88;
        const rh = 24 + rand() * 68;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(34, 72, 48, 0.38)' : 'rgba(14, 34, 24, 0.42)';
        ctx.beginPath();
        ctx.ellipse(x, y, rw, rh, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle organic English hedgerow field borders
      ctx.strokeStyle = 'rgba(10, 26, 18, 0.48)';
      ctx.lineWidth = 5;
      for (let p = 64; p < size; p += 128) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p + (rand() - 0.5) * 26, size);
        ctx.stroke();
      }
      for (let i = 0; i < 3600; i++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(64, 118, 74, 0.16)' : 'rgba(8, 18, 12, 0.22)';
        ctx.fillRect(rand() * size, rand() * size, 2, 2);
      }
    } else if (style === 'bay') {
      // Shimmering deep nocturnal Tokyo Bay ocean wave ripples
      ctx.fillStyle = '#07223e';
      ctx.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 6) {
        for (let x = 0; x < size; x += 28) {
          const ox = (y % 12) * 1.4;
          const bright = rand() > 0.45;
          ctx.fillStyle = bright ? 'rgba(56, 148, 212, 0.22)' : 'rgba(4, 16, 34, 0.32)';
          ctx.fillRect((x + ox) % size, y, 14 + rand() * 14, 2.2);
        }
      }
    } else if (style === 'volcanic') {
      // Icelandic treeless volcanic basalt lava crust dusted with windswept snow veins & tundra lichen
      ctx.fillStyle = '#1b242e';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 160; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 14 + rand() * 44;
        const roll = rand();
        ctx.fillStyle =
          roll < 0.32
            ? 'rgba(186, 224, 242, 0.28)' // windblown snow drift patches
            : roll < 0.65
              ? 'rgba(16, 22, 30, 0.52)' // jagged dark basalt
              : 'rgba(44, 62, 68, 0.34)'; // arctic lichen / wet stone
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.3, r * 0.72, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Basalt lava fracture cracks
      ctx.strokeStyle = 'rgba(7, 12, 18, 0.52)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 48; i++) {
        let px = rand() * size;
        let py = rand() * size;
        ctx.beginPath();
        ctx.moveTo(px, py);
        for (let s = 0; s < 5; s++) {
          px += (rand() - 0.5) * 44;
          py += (rand() - 0.5) * 44;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    } else {
      // Himalayan Paro valley floor: terraced rice paddies, warm alpine earth, stone walls & pine needles
      ctx.fillStyle = '#483529';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 110; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rx = 24 + rand() * 68;
        const ry = 14 + rand() * 38;
        const roll = rand();
        ctx.fillStyle =
          roll < 0.42
            ? 'rgba(52, 76, 48, 0.42)' // alpine valley terraces
            : roll < 0.76
              ? 'rgba(116, 78, 54, 0.36)' // warm Himalayan ochre soil
              : 'rgba(38, 28, 24, 0.42)'; // rocky valley gravel
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle curved agricultural terrace contour ridges
      ctx.strokeStyle = 'rgba(218, 180, 128, 0.16)';
      ctx.lineWidth = 2.5;
      for (let y = 24; y < size; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(size * 0.35, y + 12, size * 0.65, y - 10, size, y);
        ctx.stroke();
      }
    }

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(style === 'bay' ? 8 : 5, style === 'bay' ? 9 : 6);
    this.regionalTerrainCache.set(style, tex);
    return tex;
  }

  private createRunwayTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const w = 512;
    const h = 1024;
    const [canvas, ctx] = makeCanvas(w, h);
    const [bumpCanvas, bCtx] = makeCanvas(w, h);

    // Dark weathered asphalt fallback surface
    ctx.fillStyle = '#181c24';
    ctx.fillRect(0, 0, w, h);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4500; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const shade = Math.floor(18 + rand() * 24);
      ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 6})`;
      ctx.fillRect(x, y, 3, 3);
      const b = Math.floor(96 + rand() * 64);
      bCtx.fillStyle = `rgb(${b},${b},${b})`;
      bCtx.fillRect(x, y, 3, 3);
    }

    this.drawRunwayMarkings(ctx, w, h);

    const map = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.ClampToEdgeWrapping;

    const bump = this.registerTexture(new THREE.CanvasTexture(bumpCanvas), false);
    bump.wrapS = THREE.ClampToEdgeWrapping;
    bump.wrapT = THREE.ClampToEdgeWrapping;

    return { map, bump };
  }

  private createCloudSpriteTexture(): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    const puffs: Array<[number, number, number, number]> = [
      [128, 138, 76, 0.55],
      [82, 146, 56, 0.45],
      [176, 144, 58, 0.45],
      [108, 108, 54, 0.52],
      [152, 114, 50, 0.48],
    ];

    for (const [cx, cy, r, alpha] of puffs) {
      const grad = ctx.createRadialGradient(cx, cy - r * 0.15, r * 0.1, cx, cy, r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(0.55, `rgba(226, 238, 255, ${alpha * 0.65})`);
      grad.addColorStop(1, 'rgba(226, 238, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  private createGlowSpriteTexture(): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.25)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  private createSteamSpriteTexture(): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(255, 250, 240, 0.55)');
    grad.addColorStop(0.5, 'rgba(241, 245, 249, 0.22)');
    grad.addColorStop(1, 'rgba(241, 245, 249, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  private createHazardStripeTexture(): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#0f172a';
    for (let i = -size; i < size * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i - size + 16, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }
    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  /**
   * High-detail dusk architectural skyscraper facade (curtain-wall steel mullions, varied lit office windows, mechanical floors).
   */
  private createSkylineFacadeTexture(): THREE.CanvasTexture {
    const w = 256;
    const h = 512;
    const [canvas, ctx] = makeCanvas(w, h);

    // Dark architectural glass & charcoal concrete spandrel base
    const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
    baseGrad.addColorStop(0, '#18212f');
    baseGrad.addColorStop(0.65, '#121925');
    baseGrad.addColorStop(1, '#0b1019');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    let seed = 8841;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Vertical structural mullions
    ctx.fillStyle = '#0a0f17';
    for (let x = 0; x < w; x += 16) {
      ctx.fillRect(x, 0, 3, h);
    }

    // Horizontal floor spandrels & varied lit office bays (realistic non-uniform dusk occupancy)
    for (let row = 0; row < 32; row++) {
      const y = row * 16;
      const isMechFloor = row === 1 || row === 14 || row === 27;
      ctx.fillStyle = '#0a0f17';
      ctx.fillRect(0, y, w, 5);

      if (isMechFloor) continue;
      const floorLitBias = rand() * 0.55;
      for (let col = 0; col < 16; col++) {
        const x = col * 16 + 3;
        const r = rand();
        if (r < 0.22 + floorLitBias * 0.45) {
          // Warm office tungsten, neutral white, or cool monitor glow
          const tone = rand();
          ctx.fillStyle =
            tone < 0.52
              ? `rgba(251, 211, 141, ${0.42 + rand() * 0.45})`
              : tone < 0.82
                ? `rgba(226, 236, 248, ${0.32 + rand() * 0.38})`
                : `rgba(147, 197, 253, ${0.28 + rand() * 0.35})`;
          ctx.fillRect(x + 1, y + 6, 11, 9);
        } else {
          // Dark reflective twilight window pane
          ctx.fillStyle = 'rgba(46, 62, 86, 0.32)';
          ctx.fillRect(x + 1, y + 6, 11, 9);
        }
      }
    }

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  /**
   * Weathered precast concrete & corrugated steel facade for ATC tower, terminals, and hangars.
   */
  private createAirportConcreteTexture(): THREE.CanvasTexture {
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#384352';
    ctx.fillRect(0, 0, size, size);

    let seed = 3119;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Subtle vertical weathering streaks & panel blocks
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = Math.floor(46 + rand() * 28);
      ctx.fillStyle = `rgba(${v}, ${v + 8}, ${v + 18}, 0.35)`;
      ctx.fillRect(x, y, 2 + rand() * 5, 6 + rand() * 24);
    }

    // Architectural expansion seams & fasteners
    ctx.strokeStyle = 'rgba(12, 18, 28, 0.55)';
    ctx.lineWidth = 2;
    for (let p = 0; p < size; p += 32) {
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
    }

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  }

  /**
   * Soft contact ambient occlusion decal texture grounding bezels, throttles, mugs, and sockets.
   */
  private createCreviceAoTexture(): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
    grad.addColorStop(0, 'rgba(2, 5, 10, 0.72)');
    grad.addColorStop(0.58, 'rgba(2, 5, 10, 0.38)');
    grad.addColorStop(1, 'rgba(2, 5, 10, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return this.registerTexture(new THREE.CanvasTexture(canvas), false);
  }

  /**
   * Generates a restrained, authentic Airbus/Boeing silk-screened cockpit section label plate
   * with EXACT 1:1 square texels matching `worldAspect = effectiveWorldW / effectiveWorldH` (ZERO stretched fonts!).
   */
  public createLabelPlateTexture(
    title: string,
    subtitle: string,
    accentHex: string,
    worldAspect = 8.0
  ): THREE.CanvasTexture {
    const height = 112;
    const width = Math.max(240, Math.min(1800, Math.round(height * worldAspect)));
    const scale = width > 1024 ? 1.5 : 2;
    const [canvas, ctx] = makeCanvas(Math.round(width * scale), Math.round(height * scale));
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#161e2a');
    bg.addColorStop(1, '#101620');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    drawRoundedRect(ctx, 3, 3, width - 6, height - 6, 6);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.92;
    ctx.fillRect(16, 18, 8, height - 36);
    ctx.globalAlpha = 1.0;

    // Wide label plates (> 6:1) place title left & subtitle right-aligned on ONE crisp tall line -> HUGE legibility!
    const singleRowLayout = Boolean(subtitle) && width >= 660;
    ctx.textBaseline = 'middle';
    if (singleRowLayout) {
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '800 48px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(title, 38, height * 0.52);

      ctx.fillStyle = '#b4c2d4';
      ctx.font = '800 30px "Consolas", "Segoe UI", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(subtitle, width - 26, height * 0.52);
    } else {
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '800 42px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(title, 34, subtitle ? height * 0.37 : height * 0.52);

      if (subtitle) {
        ctx.fillStyle = '#b4c2d4';
        ctx.font = '700 26px "Consolas", "Segoe UI", monospace';
        ctx.fillText(subtitle, 34, height * 0.76);
      }
    }

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  /**
   * Generates a realistic machined recessed die socket well with baked inner AO bevel & exact 1:1 square-texel legend.
   */
  public createSocketFloorTexture(
    topLabel: string,
    centerHint: string,
    accentHex: string,
    mandatory = false,
    worldAspect = 1.119
  ): THREE.CanvasTexture {
    const h = 256;
    const w = Math.round(h * worldAspect);
    const [canvas, ctx] = makeCanvas(w * 2, h * 2);
    ctx.setTransform(2, 0, 0, 2, 0, 0);

    ctx.fillStyle = '#0c1118';
    ctx.fillRect(0, 0, w, h);

    const aoTop = ctx.createLinearGradient(0, 0, 0, 34);
    aoTop.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    aoTop.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aoTop;
    ctx.fillRect(0, 0, w, 34);

    const aoLeft = ctx.createLinearGradient(0, 0, 30, 0);
    aoLeft.addColorStop(0, 'rgba(0, 0, 0, 0.75)');
    aoLeft.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aoLeft;
    ctx.fillRect(0, 0, 30, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w / 2, 24);
    ctx.lineTo(w / 2, h - 24);
    ctx.moveTo(24, h / 2);
    ctx.lineTo(w - 24, h / 2);
    ctx.stroke();

    const b = 26;
    const m = 22;
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = mandatory ? 0.78 : 0.5;
    ctx.lineWidth = mandatory ? 4.5 : 3.5;
    ctx.beginPath();
    ctx.moveTo(m, m + b);
    ctx.lineTo(m, m);
    ctx.lineTo(m + b, m);
    ctx.moveTo(w - m - b, m);
    ctx.lineTo(w - m, m);
    ctx.lineTo(w - m, m + b);
    ctx.moveTo(m, h - m - b);
    ctx.lineTo(m, h - m);
    ctx.lineTo(m + b, h - m);
    ctx.moveTo(w - m - b, h - m);
    ctx.lineTo(w - m, h - m);
    ctx.lineTo(w - m, h - m - b);
    ctx.stroke();
    ctx.globalAlpha = 1.0;

    ctx.fillStyle = '#b4c2d4';
    ctx.font = '800 28px "Consolas", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(topLabel, w / 2, 54);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 68px "Consolas", "Segoe UI", sans-serif';
    ctx.fillText(centerHint, w / 2, h * 0.56);

    if (mandatory) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = '800 22px "Segoe UI", sans-serif';
      ctx.fillText('REQUIRED · 必放', w / 2, h - 34);
    }

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  /**
   * Generates a crisp 1:1 square-texel backlit VHF Radio frequency display texture.
   */
  public createRadioDisplayTexture(
    freq: string,
    roleLabel: string,
    accentHex: string,
    worldAspect = 4.62
  ): THREE.CanvasTexture {
    const h = 128;
    const w = Math.max(460, Math.round(h * worldAspect));
    const scale = w > 900 ? 1.5 : 2;
    const [canvas, ctx] = makeCanvas(Math.round(w * scale), Math.round(h * scale));
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    ctx.fillStyle = '#050a12';
    ctx.fillRect(0, 0, w, h);

    drawRoundedRect(ctx, 6, 6, w - 12, h - 12, 10);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.48)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    if (w >= 820) {
      ctx.fillStyle = accentHex;
      ctx.font = '800 32px "Consolas", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(roleLabel, 28, h * 0.52);

      ctx.save();
      ctx.shadowColor = accentHex;
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#f0f9ff';
      ctx.font = '800 64px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${freq} MHz`, w * 0.52, h * 0.53);
      ctx.restore();

      ctx.fillStyle = '#4ade80';
      ctx.font = '800 28px "Consolas", monospace';
      ctx.textAlign = 'right';
      ctx.fillText('ATC ACTIVE', w - 28, h * 0.52);
    } else {
      ctx.fillStyle = accentHex;
      ctx.font = '800 26px "Consolas", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(roleLabel, 24, 34);

      ctx.fillStyle = '#4ade80';
      ctx.font = '800 24px "Consolas", monospace';
      ctx.textAlign = 'right';
      ctx.fillText('ATC ACTIVE', w - 24, 34);

      ctx.save();
      ctx.shadowColor = accentHex;
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#f0f9ff';
      ctx.font = '800 56px "Consolas", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(freq, 24, 88);
      ctx.restore();

      ctx.fillStyle = 'rgba(180, 194, 212, 0.88)';
      ctx.font = '800 26px "Consolas", monospace';
      ctx.textAlign = 'right';
      ctx.fillText('MHz', w - 24, 90);
    }

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  /**
   * Generates the Speed / Aero / Brake gauge scale strip texture (2..12) at exact 7.575:1 square texels!
   */
  public createSpeedScaleTexture(): THREE.CanvasTexture {
    const w = 1212;
    const h = 160;
    const [canvas, ctx] = makeCanvas(Math.round(w * 1.5), Math.round(h * 1.5));
    ctx.setTransform(1.5, 0, 0, 1.5, 0, 0);

    ctx.fillStyle = '#070c16';
    ctx.fillRect(0, 0, w, h);

    drawRoundedRect(ctx, 4, 4, w - 8, h - 8, 14);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 4;
    ctx.stroke();

    const padX = 64;
    const span = w - padX * 2;
    const xForVal = (v: number) => padX + ((v - 2) / 10) * span;

    const grad = ctx.createLinearGradient(padX, 0, w - padX, 0);
    grad.addColorStop(0, 'rgba(34, 197, 94, 0.30)');
    grad.addColorStop(0.35, 'rgba(14, 165, 233, 0.30)');
    grad.addColorStop(0.7, 'rgba(249, 115, 22, 0.30)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0.38)');
    ctx.fillStyle = grad;
    ctx.fillRect(padX, 62, span, 34);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let v = 2; v <= 12; v++) {
      const x = xForVal(v);
      ctx.strokeStyle = v === 4 || v === 8 ? '#f8fafc' : 'rgba(203, 213, 225, 0.65)';
      ctx.lineWidth = v % 2 === 0 ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(x, 54);
      ctx.lineTo(x, 102);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 34px "Consolas", monospace';
      ctx.fillText(String(v), x, 130);
    }

    ctx.fillStyle = '#b4c2d4';
    ctx.font = '800 24px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ENG SPEED 2-12 · AERO / BRAKE', padX, 28);

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  /**
   * Redraws the 3 upper vertical glass avionics displays (PFD, Radar, ECAM) when state changes.
   */
  public updateAvionicsDisplays(state: ClientGameState | null, scenario: AirportScenario): void {
    const key = state
      ? [
          state.scenarioId,
          state.phase,
          state.round,
          state.altitude,
          state.axis,
          state.approachPos,
          state.approachTraffic.join(','),
          state.blueAero,
          state.orangeAero,
          state.brakeThreshold,
          state.gears.join(''),
          state.flaps.join(''),
          state.brakes.join(''),
          state.coffeeTokens,
          state.rerollTokens,
          state.currentWind,
          state.fuel ?? -1,
          state.lastSpeed ?? -1,
        ].join('|')
      : `preview|${scenario.id}`;

    if (key === this.lastAvionicsKey) return;
    this.lastAvionicsKey = key;

    this.drawPfd(state, scenario);
    this.drawRadar(state, scenario);
    this.drawEcam(state, scenario);
  }

  private drawPfd(state: ClientGameState | null, scenario: AirportScenario): void {
    const ctx = this.pfdCtx;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    // Exact 2.6316:1 logical canvas matching 1.00 x 0.38 PFD screen (1:1 upright fonts!)
    const w = 674;
    const h = 256;

    ctx.fillStyle = '#060c18';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = '#0f1d32';
    ctx.fillRect(6, 6, w - 12, 42);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 26px "Consolas", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`PFD · ${scenario.code}`, 20, 27);

    ctx.fillStyle = '#f1f5f9';
    ctx.font = '800 22px "Consolas", monospace';
    ctx.textAlign = 'right';
    const roundText = state && state.phase !== 'lobby' ? `ROUND ${state.round}/7` : 'STANDBY CRUISE';
    ctx.fillText(roundText, w - 20, 27);

    const spd = state?.lastSpeed ?? 6;
    ctx.fillStyle = '#0b1526';
    ctx.fillRect(20, 62, 168, 128);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 62, 168, 128);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 20px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SPD', 104, 84);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 48px "Consolas", monospace';
    ctx.fillText(String(spd), 104, 132);
    ctx.fillStyle = '#b4c2d4';
    ctx.font = '800 18px "Consolas", monospace';
    ctx.fillText(`B${state?.blueAero ?? 4} / O${state?.orangeAero ?? 8}`, 104, 173);

    const axis = state?.axis ?? 0;
    const attX = 208;
    const attW = 258;
    const attCx = attX + attW / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(attX, 62, attW, 128);
    ctx.clip();
    ctx.translate(attCx, 126);
    ctx.rotate((axis * 16 * Math.PI) / 180);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(-180, -100, 360, 100);
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(-180, 0, 360, 100);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-180, -2, 360, 4);
    ctx.restore();

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(attCx - 44, 126);
    ctx.lineTo(attCx - 14, 126);
    ctx.lineTo(attCx - 8, 134);
    ctx.moveTo(attCx + 44, 126);
    ctx.lineTo(attCx + 14, 126);
    ctx.lineTo(attCx + 8, 134);
    ctx.stroke();

    ctx.strokeStyle = Math.abs(axis) >= 2 ? '#ef4444' : 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(attX, 62, attW, 128);

    const alt = state && state.phase !== 'lobby' ? state.altitude : 6000;
    ctx.fillStyle = '#0b1526';
    ctx.fillRect(486, 62, 168, 128);
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(486, 62, 168, 128);
    ctx.fillStyle = '#4ade80';
    ctx.font = '800 20px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ALT FT', 570, 84);
    ctx.fillStyle = alt <= 1000 ? '#fbbf24' : '#ffffff';
    ctx.font = '800 42px "Consolas", monospace';
    ctx.fillText(String(alt), 570, 132);
    ctx.fillStyle = '#b4c2d4';
    ctx.font = '800 18px "Consolas", monospace';
    ctx.fillText(`AXIS ${axis > 0 ? `+${axis}` : axis}`, 570, 173);

    ctx.fillStyle = '#0c1628';
    ctx.fillRect(20, 202, w - 40, 38);
    ctx.font = '800 21px "Consolas", monospace';
    ctx.textAlign = 'left';

    const wind = state?.currentWind ?? (scenario.modules.wind?.[0] ?? 0);
    ctx.fillStyle = wind !== 0 ? '#fbbf24' : '#38bdf8';
    ctx.fillText(
      wind === 0 ? 'WIND CALM' : `XWIND ${wind > 0 ? `+${wind} R` : `${wind} L`}`,
      32,
      221
    );

    if (state?.fuel !== undefined && state.maxFuel) {
      const pct = Math.max(0, Math.min(1, state.fuel / state.maxFuel));
      ctx.fillStyle = pct < 0.25 ? '#f87171' : '#38bdf8';
      ctx.textAlign = 'right';
      ctx.fillText(`FUEL ${state.fuel}/${state.maxFuel}`, w - 32, 221);
    } else if (scenario.modules.iceBrakes) {
      ctx.fillStyle = '#7dd3fc';
      ctx.textAlign = 'right';
      ctx.fillText('ICE RWY (-1 BRK)', w - 32, 221);
    } else {
      ctx.fillStyle = '#4ade80';
      ctx.textAlign = 'right';
      ctx.fillText('ILS RWY 24L LOCK', w - 32, 221);
    }

    this.pfdTexture.needsUpdate = true;
  }

  private drawRadar(state: ClientGameState | null, scenario: AirportScenario): void {
    const ctx = this.radarCtx;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    // Exact 2.7895:1 logical canvas matching 1.06 x 0.38 ND screen (true circular radar rings & 1:1 text!)
    const w = 714;
    const h = 256;

    ctx.fillStyle = '#040a10';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(34, 197, 94, 0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    const cx = w / 2;
    const cy = h - 22;
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.22)';
    ctx.lineWidth = 2;
    for (const r of [68, 134, 200]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    const traffic = state?.approachTraffic ?? scenario.approachTraffic;
    const pos = state?.approachPos ?? 0;
    const total = Math.max(1, traffic.length);

    ctx.fillStyle = '#4ade80';
    ctx.font = '800 24px "Consolas", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`ND APPROACH · ${scenario.code}`, 22, 28);

    const remainingTiles = Math.max(0, total - 1 - pos);
    ctx.fillStyle = remainingTiles === 0 ? '#fbbf24' : '#7dd3fc';
    ctx.textAlign = 'right';
    ctx.fillText(remainingTiles === 0 ? 'AT RUNWAY' : `${remainingTiles} TILES TO RWY`, w - 22, 28);

    const padX = 56;
    const usableW = w - padX * 2;
    const step = total > 1 ? usableW / (total - 1) : usableW;
    const trackY = 148;

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(padX, trackY);
    ctx.lineTo(w - padX, trackY);
    ctx.stroke();

    for (let i = 0; i < total; i++) {
      const tx = padX + i * step;
      const isAirport = i === total - 1;
      const isHere = i === pos;
      const count = traffic[i] ?? 0;

      ctx.beginPath();
      ctx.arc(tx, trackY, isAirport ? 12 : 9, 0, Math.PI * 2);
      ctx.fillStyle = isHere ? '#38bdf8' : isAirport ? '#4ade80' : '#1e293b';
      ctx.fill();
      ctx.strokeStyle = isHere ? '#ffffff' : isAirport ? '#86efac' : '#475569';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      if (count > 0 && i >= pos) {
        for (let t = 0; t < count; t++) {
          const bx = tx + (t - (count - 1) / 2) * 18;
          const by = trackY - 34;
          ctx.fillStyle = '#f87171';
          ctx.beginPath();
          ctx.moveTo(bx, by - 7);
          ctx.lineTo(bx + 7, by);
          ctx.lineTo(bx, by + 7);
          ctx.lineTo(bx - 7, by);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = '#fca5a5';
        ctx.font = '800 20px "Consolas", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`×${count}`, tx, trackY - 56);
      }

      ctx.fillStyle = isAirport ? '#4ade80' : '#b4c2d4';
      ctx.font = '800 18px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(isAirport ? 'RWY' : String(i - pos >= 0 ? `+${i - pos}` : ''), tx, trackY + 26);
    }

    const shipX = padX + Math.min(pos, total - 1) * step;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(shipX, trackY + 46);
    ctx.lineTo(shipX - 11, trackY + 62);
    ctx.lineTo(shipX + 11, trackY + 62);
    ctx.closePath();
    ctx.fill();

    this.radarTexture.needsUpdate = true;
  }

  private drawEcam(state: ClientGameState | null, scenario: AirportScenario): void {
    const ctx = this.ecamCtx;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    // Exact 2.6316:1 logical canvas matching 1.00 x 0.38 ECAM screen (1:1 upright fonts!)
    const w = 674;
    const h = 256;

    ctx.fillStyle = '#060c18';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(249, 115, 22, 0.38)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    ctx.fillStyle = '#1b1410';
    ctx.fillRect(6, 6, w - 12, 42);
    ctx.fillStyle = '#fb923c';
    ctx.font = '800 26px "Consolas", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('ECAM · LANDING CHECKLIST', 22, 27);

    const gearsCount = state ? state.gears.filter(Boolean).length : 0;
    const flapsCount = state ? state.flaps.filter(Boolean).length : 0;
    const brakesCount = state ? state.brakes.filter(Boolean).length : 0;
    const coffee = state?.coffeeTokens ?? 0;
    const rerolls = state?.rerollTokens ?? 0;

    const rows: Array<[string, string, boolean]> = [
      ['LANDING GEAR', `${gearsCount} / 3`, gearsCount === 3],
      ['WING FLAPS', `${flapsCount} / 4`, flapsCount === 4],
      ['AUTOBRAKES', `THR ${state?.brakeThreshold ?? 0}`, brakesCount === 3],
      ['COFFEE / REROLL', `☕${coffee}   ↻${rerolls}`, coffee > 0 || rerolls > 0],
    ];

    rows.forEach(([label, val, done], i) => {
      const y = 76 + i * 40;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 23px "Consolas", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(label, 24, y);

      ctx.fillStyle = done ? '#4ade80' : '#fbbf24';
      ctx.font = '800 25px "Consolas", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(val, w - 24, y);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(24, y + 19);
      ctx.lineTo(w - 24, y + 19);
      ctx.stroke();
    });

    let alertText = `${scenario.nameZh} · READY`;
    let alertColor = '#4ade80';
    if (state?.phase === 'lost') {
      alertText = 'MASTER WARNING · CRASH';
      alertColor = '#ef4444';
    } else if (state?.phase === 'won') {
      alertText = 'TOUCHDOWN COMPLETE · SAFE';
      alertColor = '#4ade80';
    } else if (state && Math.abs(state.axis) >= 2) {
      alertText = 'CAUTION · BANK ANGLE';
      alertColor = '#f87171';
    } else if (state?.phase === 'placement') {
      alertText = 'RADIO SILENCE ACTIVE';
      alertColor = '#fbbf24';
    }

    ctx.fillStyle = alertColor;
    ctx.font = '800 22px "Consolas", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(alertText, w / 2, 236);

    this.ecamTexture.needsUpdate = true;
  }

  /**
   * Generates a crisp 1:1 square-texel Airbus/Boeing MCP Autopilot glareshield panel texture
   * matching exact `mcpFace` 2.96 x 0.15 (19.73:1) aspect ratio — ZERO flat pancaked digits!
   */
  public createMcpPanelTexture(): THREE.CanvasTexture {
    const w = 2210;
    const h = 112;
    const scale = 1.25;
    const [canvas, ctx] = makeCanvas(Math.round(w * scale), Math.round(h * scale));
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    ctx.fillStyle = '#141b26';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // 4 Autopilot digital LED readout windows aligned directly above the 4 machined 3D aluminum rotary knobs!
    const windows: Array<{ x: number; label: string; val: string }> = [
      { x: 194, label: 'IAS / MACH', val: '142' },
      { x: 597, label: 'HDG / TRK', val: '240°' },
      { x: 1613, label: 'ALTITUDE', val: '6000' },
      { x: 2016, label: 'V / S', val: '-0700' },
    ];

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const win of windows) {
      ctx.fillStyle = '#b4c2d4';
      ctx.font = '800 22px "Consolas", monospace';
      ctx.fillText(win.label, win.x, 22);

      ctx.fillStyle = '#05080f';
      drawRoundedRect(ctx, win.x - 108, 38, 216, 62, 7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.font = '800 44px "Consolas", monospace';
      ctx.fillText(win.val, win.x, 70);
    }

    const modes = ['A/P 1', 'A/P 2', 'LOC', 'APPR'];
    const centerStart = w / 2 - 210;
    modes.forEach((m, idx) => {
      const bx = centerStart + idx * 116;
      const by = 40;
      ctx.fillStyle = '#0d1a16';
      drawRoundedRect(ctx, bx, by, 96, 56, 7);
      ctx.fill();
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#4ade80';
      ctx.fillRect(bx + 18, by + 8, 60, 7);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '800 24px "Consolas", monospace';
      ctx.fillText(m, bx + 48, by + 37);
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = '800 20px "Consolas", monospace';
    ctx.fillText('FLIGHT CONTROL UNIT · ILS CAT III', w / 2, 20);

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  /**
   * Generates backlit outer dashboard standby instruments at EXACT 1.421:1 square texels
   * matching 0.54 x 0.38 side MIP planes -> PERFECT circular Chrono clock dial & 1:1 upright letters!
   */
  public createSideInstrumentTexture(side: 'pilot' | 'copilot'): THREE.CanvasTexture {
    const w = 364;
    const h = 256;
    const [canvas, ctx] = makeCanvas(w * 2, h * 2);
    ctx.setTransform(2, 0, 0, 2, 0, 0);

    ctx.fillStyle = '#101722';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = side === 'pilot' ? 'rgba(56, 189, 248, 0.42)' : 'rgba(249, 115, 22, 0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    if (side === 'pilot') {
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '800 24px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CHRONO · QNH', w / 2, 26);

      ctx.beginPath();
      ctx.arc(w / 2, 116, 66, 0, Math.PI * 2);
      ctx.fillStyle = '#070c14';
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 4;
      ctx.stroke();

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.strokeStyle = i % 3 === 0 ? '#f1f5f9' : '#475569';
        ctx.lineWidth = i % 3 === 0 ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(w / 2 + Math.cos(a) * 51, 116 + Math.sin(a) * 51);
        ctx.lineTo(w / 2 + Math.cos(a) * 62, 116 + Math.sin(a) * 62);
        ctx.stroke();
      }
      ctx.fillStyle = '#38bdf8';
      ctx.font = '800 30px "Consolas", monospace';
      ctx.fillText('18:42', w / 2, 118);

      ctx.fillStyle = '#070c14';
      drawRoundedRect(ctx, 48, 196, w - 96, 42, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#4ade80';
      ctx.font = '800 28px "Consolas", monospace';
      ctx.fillText('QNH 1013', w / 2, 218);
    } else {
      ctx.fillStyle = '#fdba74';
      ctx.font = '800 24px "Consolas", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SYS · HYD / CABIN', w / 2, 28);

      const items: Array<[string, string, string]> = [
        ['HYD G+B', '3000 PSI', '#4ade80'],
        ['ELEC AC', 'NORMAL', '#4ade80'],
        ['ANTI-ICE', 'ARMED', '#38bdf8'],
        ['CAB ALT', '1200 FT', '#fbbf24'],
      ];
      items.forEach(([k, v, c], idx) => {
        const y = 70 + idx * 45;
        ctx.fillStyle = '#070c14';
        ctx.fillRect(20, y - 18, w - 40, 36);
        ctx.fillStyle = '#b4c2d4';
        ctx.font = '800 21px "Consolas", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(k, 32, y + 1);
        ctx.fillStyle = c;
        ctx.font = '800 22px "Consolas", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(v, w - 32, y + 1);
      });
    }

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  /**
   * Generates a crisp backlit side-console avionics / circuit-breaker accent texture.
   */
  public createSideConsoleTexture(side: 'pilot' | 'copilot'): THREE.CanvasTexture {
    const w = 256;
    const h = 512;
    const [canvas, ctx] = makeCanvas(w, h);

    ctx.fillStyle = '#18202c';
    ctx.fillRect(0, 0, w, h);

    const accent = side === 'pilot' ? '#38bdf8' : '#fb923c';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.fillStyle = accent;
    ctx.fillRect(14, 18, w - 28, 6);
    ctx.font = '800 22px "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(side === 'pilot' ? 'CAPT SIDE PANEL' : 'F/O SIDE PANEL', w / 2, 52);

    // Backlit avionics toggle matrix & illuminated indicators
    for (let row = 0; row < 7; row++) {
      const y = 92 + row * 56;
      ctx.fillStyle = '#0b111b';
      drawRoundedRect(ctx, 22, y, w - 44, 42, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      for (let col = 0; col < 3; col++) {
        const cx = 56 + col * 72;
        ctx.beginPath();
        ctx.arc(cx, y + 21, 9, 0, Math.PI * 2);
        ctx.fillStyle = (row + col) % 3 === 0 ? accent : '#334155';
        ctx.fill();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  private createApronAlphaTexture(): THREE.CanvasTexture {
    const w = 128;
    const h = 256;
    const [canvas, ctx] = makeCanvas(w, h);
    const img = ctx.createImageData(w, h);
    const data = img.data;

    // Three.js alphaMap reads the GREEN RGB channel (.g), NOT canvas alpha (.a)!
    // Write opaque grayscale RGB with generous cubic smoothstep feathering on ALL 4 edges
    // so airfield perimeter, apron & taxiway dissolve organically into satellite ground with ZERO hard straight cut!
    const smooth = (edge0: number, edge1: number, x: number): number => {
      const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
      return t * t * (3 - 2 * t);
    };

    for (let y = 0; y < h; y++) {
      const ny = y / (h - 1); // 0 = far (-Z), 1 = near (+Z)
      const fyFar = smooth(0.0, 0.24, ny);
      const fyNear = smooth(0.0, 0.28, 1.0 - ny);
      const fy = fyFar * fyNear;
      for (let x = 0; x < w; x++) {
        const nx = x / (w - 1);
        const fx = smooth(0.0, 0.26, nx) * smooth(0.0, 0.26, 1.0 - nx);
        const v = Math.round(fx * fy * 255);
        const idx = (y * w + x) * 4;
        data[idx] = v;
        data[idx + 1] = v;
        data[idx + 2] = v;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    return this.registerTexture(new THREE.CanvasTexture(canvas), false);
  }

  private createSkyPanoramaFallback(isAurora: boolean): THREE.CanvasTexture {
    const w = 256;
    const h = 128;
    const [canvas, ctx] = makeCanvas(w, h);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (isAurora) {
      grad.addColorStop(0, '#071224');
      grad.addColorStop(0.42, '#10314b');
      grad.addColorStop(0.72, '#1f5c63');
      grad.addColorStop(1, '#325368');
    } else {
      grad.addColorStop(0, '#10203a');
      grad.addColorStop(0.45, '#334d6c');
      grad.addColorStop(0.78, '#7e655c');
      grad.addColorStop(1, '#c48660');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private createAerialTerrainFallback(isAlpine: boolean): THREE.CanvasTexture {
    // Soft organic non-grid twilight ground fallback (upgraded seamlessly by aerial-city-dusk.jpg / aerial-alpine-dusk.jpg!)
    const size = 256;
    const [canvas, ctx] = makeCanvas(size, size);
    ctx.fillStyle = isAlpine ? '#1b2836' : '#151b26';
    ctx.fillRect(0, 0, size, size);

    let seed = isAlpine ? 4127 : 2089;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = isAlpine
        ? rand() > 0.5
          ? 'rgba(56, 76, 98, 0.36)'
          : 'rgba(18, 30, 44, 0.45)'
        : rand() > 0.5
          ? 'rgba(34, 42, 58, 0.42)'
          : 'rgba(14, 20, 32, 0.5)';
      ctx.beginPath();
      ctx.ellipse(rand() * size, rand() * size, 16 + rand() * 44, 12 + rand() * 34, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!isAlpine) {
      // Subtle scattered city light specks (NO artificial yellow grid lines!)
      for (let i = 0; i < 180; i++) {
        ctx.fillStyle = rand() > 0.25 ? 'rgba(252, 204, 124, 0.52)' : 'rgba(186, 224, 252, 0.32)';
        ctx.fillRect(rand() * size, rand() * size, 1.8, 1.8);
      }
    }

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return tex;
  }

  /**
   * Returns photorealistic aerial satellite ground map for the active airport
   * (`aerial-alpine-dusk.jpg` for Nordic/Himalayan OSL/KEF/PBH; `aerial-city-dusk.jpg` for YUL/LHR/HND).
   */
  public getAerialTerrainTexture(scenarioId: string): THREE.CanvasTexture {
    if (scenarioId === 'osl' || scenarioId === 'kef' || scenarioId === 'pbh') {
      return this.aerialAlpineDuskMap;
    }
    return this.aerialCityDuskMap;
  }

  private createWalnutWoodTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
    const w = 512;
    const h = 256;
    const [canvas, ctx] = makeCanvas(w, h);
    const [bCanvas, bCtx] = makeCanvas(w, h);

    const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
    baseGrad.addColorStop(0, '#5a3b22');
    baseGrad.addColorStop(0.5, '#462d18');
    baseGrad.addColorStop(1, '#2f1d0f');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    let seed = 3191;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Horizontal brushed museum walnut grain fibers
    for (let y = 0; y < h; y += 2) {
      const wave = Math.sin(y * 0.09) * 0.5 + Math.cos(y * 0.23) * 0.5;
      const dark = rand() > 0.45;
      ctx.strokeStyle = dark
        ? `rgba(24, 13, 6, ${0.14 + Math.abs(wave) * 0.16})`
        : `rgba(148, 102, 58, ${0.08 + Math.abs(wave) * 0.12})`;
      ctx.lineWidth = 1 + rand() * 1.8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.33, y + wave * 3.5, w * 0.66, y - wave * 3.0, w, y);
      ctx.stroke();

      const bv = Math.round(128 + (dark ? -26 : 22) * (0.5 + Math.abs(wave) * 0.5));
      bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.lineWidth = 1.4;
      bCtx.beginPath();
      bCtx.moveTo(0, y);
      bCtx.lineTo(w, y);
      bCtx.stroke();
    }

    const map = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    const bump = this.registerTexture(new THREE.CanvasTexture(bCanvas), false);
    map.wrapS = bump.wrapS = THREE.RepeatWrapping;
    map.wrapT = bump.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 1);
    bump.repeat.set(3, 1);
    return { map, bump };
  }

  private createWetAsphaltTextures(): { map: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
    const size = 512;
    const [canvas, ctx] = makeCanvas(size, size);
    const [rCanvas, rCtx] = makeCanvas(size, size);

    // Sleek uniform rain-soaked midnight-navy charcoal asphalt base (matches ref-c5a4c211 — ZERO polka-dot puddles!)
    ctx.fillStyle = '#0d1522';
    ctx.fillRect(0, 0, size, size);

    // Smooth glossy wet asphalt roughness (~0.32 = rgb(82,82,82), tight low-contrast wet sheen!)
    rCtx.fillStyle = 'rgb(82, 82, 82)';
    rCtx.fillRect(0, 0, size, size);

    let seed = 6421;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Crisp dark airport tarmac concrete expansion slab joints + subtle edge bevel
    ctx.strokeStyle = 'rgba(4, 8, 16, 0.56)';
    ctx.lineWidth = 2;
    for (let i = 64; i < size; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(56, 78, 110, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(i + 2, 0);
      ctx.lineTo(i + 2, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i + 2);
      ctx.lineTo(size, i + 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(4, 8, 16, 0.56)';
      ctx.lineWidth = 2;
    }

    // Fine wet asphalt mineral aggregate & faint rain-washed sheen streaks
    for (let i = 0; i < 4600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const bright = rand() > 0.52;
      ctx.fillStyle = bright ? 'rgba(90, 118, 154, 0.11)' : 'rgba(4, 8, 14, 0.24)';
      ctx.fillRect(x, y, 1.6, 1.6);
    }

    // Subtle low-contrast organic dampness waves (0.24..0.38 roughness, ZERO sharp dark spots!)
    for (let i = 0; i < 14; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const radius = 85 + rand() * 110;
      const wetter = rand() > 0.5;
      const rGrad = rCtx.createRadialGradient(px, py, 8, px, py, radius);
      rGrad.addColorStop(0, wetter ? 'rgba(62, 62, 62, 0.38)' : 'rgba(104, 104, 104, 0.34)');
      rGrad.addColorStop(1, 'rgba(82, 82, 82, 0.0)');
      rCtx.fillStyle = rGrad;
      rCtx.beginPath();
      rCtx.arc(px, py, radius, 0, Math.PI * 2);
      rCtx.fill();
    }

    const map = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    const roughness = this.registerTexture(new THREE.CanvasTexture(rCanvas), false);
    map.wrapS = roughness.wrapS = THREE.RepeatWrapping;
    map.wrapT = roughness.wrapT = THREE.RepeatWrapping;
    map.repeat.set(4, 5);
    roughness.repeat.set(4, 5);
    return { map, roughness };
  }

  private createWetReflectionStreakTexture(): THREE.CanvasTexture {
    const w = 128;
    const h = 256;
    const [canvas, ctx] = makeCanvas(w, h);
    ctx.clearRect(0, 0, w, h);

    // Vertically elongated rippled wet-asphalt reflection column (mirrors lights on rainy pavement!)
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, h * 0.5);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.52)');
    grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');

    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(0.46, 1.0);
    ctx.translate(-w * 0.5, -h * 0.5);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // Fine horizontal rain-ripple shimmer scanlines breaking up the puddle reflection organically
    ctx.globalCompositeOperation = 'destination-out';
    for (let y = 0; y < h; y += 5) {
      const bandAlpha = 0.14 + 0.18 * (0.5 + 0.5 * Math.sin(y * 0.55));
      ctx.fillStyle = `rgba(0, 0, 0, ${bandAlpha.toFixed(2)})`;
      ctx.fillRect(0, y, w, 2);
    }

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  private createRippleRingTexture(): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    ctx.strokeStyle = 'rgba(219, 234, 254, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.41, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.25, 0, Math.PI * 2);
    ctx.stroke();

    return this.registerTexture(new THREE.CanvasTexture(canvas), true);
  }

  private createTerminalInteriorTexture(): THREE.CanvasTexture {
    const w = 512;
    const h = 256;
    const [canvas, ctx] = makeCanvas(w, h);

    // Warm cozy departure lounge lighting (contrasts richly against cool midnight rain!)
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fff7e6');
    bg.addColorStop(0.28, '#fed7aa');
    bg.addColorStop(0.68, '#d97706');
    bg.addColorStop(1, '#3b2414');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Upper mezzanine ceiling strip lights
    ctx.fillStyle = '#ffffff';
    for (let x = 22; x < w; x += 64) {
      ctx.fillRect(x, 16, 40, 8);
      ctx.fillRect(x, 132, 40, 7);
    }

    // Mezzanine floor slab separator
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 114, w, 12);

    // Glowing cyan/blue FIDS Flight Departure Information Boards inside concourse
    for (const fx of [48, 214, 384]) {
      ctx.fillStyle = '#0c192c';
      ctx.fillRect(fx, 40, 82, 46);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(fx + 5, 46, 72, 6);
      ctx.fillStyle = '#fde68a';
      for (let row = 0; row < 4; row++) {
        ctx.fillRect(fx + 6, 57 + row * 7, 46 + (row % 2) * 18, 3.5);
      }
    }

    // Lower floor illuminated check-in desks & departure gates
    for (let x = 24; x < w - 30; x += 96) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x, 198, 62, 34);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(x, 198, 62, 7);
      // Warm desk lamp pools
      ctx.fillStyle = 'rgba(255, 247, 214, 0.65)';
      ctx.fillRect(x + 8, 174, 46, 20);
    }

    // Subtle dark silhouettes of miniature waiting passengers & rolling luggage
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    for (const px of [34, 78, 148, 164, 244, 292, 346, 412, 456]) {
      ctx.beginPath();
      ctx.arc(px, 190, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(px - 4.5, 195, 9, 28);
    }

    // Crisp dark architectural window mullions across glass facade
    ctx.fillStyle = '#0f172a';
    for (let x = 0; x <= w; x += 64) {
      ctx.fillRect(x - 3, 0, 6, h);
    }
    ctx.fillRect(0, 0, w, 8);
    ctx.fillRect(0, h - 10, w, 10);

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    return tex;
  }

  private createHazardPoleStripeTexture(): THREE.CanvasTexture {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#111827';
    for (let i = -size; i < size * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i + 16 - size, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 2);
    return tex;
  }

  /**
   * Dynamic museum engraved brushed-brass nameplate plaque for the walnut diorama plinth (8:1 aspect).
   */
  public getBrassPlaqueTexture(scenarioId: string): THREE.CanvasTexture {
    const cached = this.brassPlaqueCache.get(scenarioId);
    if (cached) return cached;

    const PLAQUE_TITLES: Record<string, { main: string; sub: string }> = {
      yul: { main: '•  YUL  ·  MONTRÉAL-TRUDEAU INT\'L  —  RWY 24L  •', sub: 'SKY TEAM MINIATURE DIORAMA  ·  MIDNIGHT RAIN APPROACH' },
      lhr: { main: '•  LHR  ·  LONDON HEATHROW T5  —  RWY 27R  •', sub: 'SKY TEAM MINIATURE DIORAMA  ·  THAMES TWILIGHT DRIZZLE' },
      hnd: { main: '•  HND  ·  TOKYO HANEDA INT\'L  —  RWY 34R  •', sub: '東京羽田国際空港  ·  RAINY BAY NIGHT APPROACH' },
      osl: { main: '•  OSL  ·  OSLO GARDERMOEN  —  RWY 19R  •', sub: 'SKY TEAM MINIATURE DIORAMA  ·  NORDIC SLEET APPROACH' },
      kef: { main: '•  KEF  ·  KEFLAVÍK ARCTIC INT\'L  —  RWY 01  •', sub: 'SKY TEAM MINIATURE DIORAMA  ·  AURORA ICE APPROACH' },
      pbh: { main: '•  PBH  ·  PARO HIMALAYAN VALLEY  —  RWY 15  •', sub: 'SKY TEAM MINIATURE DIORAMA  ·  MOUNTAIN MIST APPROACH' },
    };
    const info = PLAQUE_TITLES[scenarioId] ?? PLAQUE_TITLES.yul;

    const w = 1024;
    const h = 128;
    const [canvas, ctx] = makeCanvas(w, h);

    // Warm antique brushed-brass metallic gradient
    const brass = ctx.createLinearGradient(0, 0, w, h);
    brass.addColorStop(0, '#a68238');
    brass.addColorStop(0.22, '#e2c26c');
    brass.addColorStop(0.48, '#c59d46');
    brass.addColorStop(0.76, '#ebd07c');
    brass.addColorStop(1, '#9c7830');
    ctx.fillStyle = brass;
    ctx.fillRect(0, 0, w, h);

    // Subtle horizontal brushed-brass hairline sheen
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = y % 4 === 0 ? 'rgba(255, 251, 224, 0.08)' : 'rgba(66, 44, 12, 0.06)';
      ctx.fillRect(0, y, w, 1);
    }

    // Dark recessed double bronze bevel border
    ctx.strokeStyle = '#473010';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.strokeStyle = 'rgba(255, 245, 204, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(13, 13, w - 26, h - 26);

    // 4 Corner engraved brass mounting rivets
    for (const [rx, ry] of [
      [28, 28],
      [w - 28, 28],
      [28, h - 28],
      [w - 28, h - 28],
    ]) {
      ctx.fillStyle = '#5c3f14';
      ctx.beginPath();
      ctx.arc(rx, ry, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f3d988';
      ctx.beginPath();
      ctx.arc(rx - 1.5, ry - 1.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp engraved dark-bronze typography (subtle light bevel highlight underneath for stamped look!)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 36px Georgia, "Times New Roman", "Segoe UI", serif';
    ctx.fillStyle = 'rgba(255, 244, 198, 0.42)';
    ctx.fillText(info.main, w / 2, 51);
    ctx.fillStyle = '#291a06';
    ctx.fillText(info.main, w / 2, 49);

    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(52, 34, 10, 0.85)';
    ctx.fillText(info.sub, w / 2, 92);

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    this.brassPlaqueCache.set(scenarioId, tex);
    return tex;
  }

  /**
   * Luminous retro-modern neon airport terminal fascia sign (8:1 aspect, inspired by YORU MART in ref-c5a4c211.png!).
   */
  public getTerminalSignTexture(scenarioId: string): THREE.CanvasTexture {
    const cached = this.terminalSignCache.get(scenarioId);
    if (cached) return cached;

    const SIGNS: Record<string, { title: string; badge: string; accent: string }> = {
      yul: { title: '✈  YUL  ·  MONTRÉAL INT\'L', badge: '24H OPEN', accent: '#34d399' },
      lhr: { title: '✈  LHR  ·  HEATHROW TERMINAL 5', badge: 'INT\'L T5', accent: '#38bdf8' },
      hnd: { title: '✈  HND  ·  羽田国際空港  HANEDA', badge: '24H  T3', accent: '#2dd4bf' },
      osl: { title: '✈  OSL  ·  OSLO GARDERMOEN', badge: 'NORDIC', accent: '#34d399' },
      kef: { title: '✈  KEF  ·  KEFLAVÍK ARCTIC', badge: 'ARCTIC', accent: '#22d3ee' },
      pbh: { title: '✈  PBH  ·  PARO INT\'L AIRPORT', badge: 'VALLEY', accent: '#fbbf24' },
    };
    const s = SIGNS[scenarioId] ?? SIGNS.yul;

    const w = 1024;
    const h = 128;
    const [canvas, ctx] = makeCanvas(w, h);

    // Bright luminous backlit frosted signboard
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f0fdfa');
    bg.addColorStop(0.55, '#ecfeff');
    bg.addColorStop(1, '#cffafe');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Iconic mint-emerald top neon band + warm coral-orange bottom accent stripe
    ctx.fillStyle = s.accent;
    ctx.fillRect(0, 0, w, 20);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(0, h - 18, w, 18);

    // Crisp airport terminal title
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 46px "Segoe UI", "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.title, 34, 65);

    // Iconic glowing coral-red right status badge (`24H OPEN` / `T3`)
    drawRoundedRect(ctx, w - 224, 30, 196, 68, 12);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.font = '900 32px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(s.badge, w - 126, 66);

    const tex = this.registerTexture(new THREE.CanvasTexture(canvas), true);
    this.terminalSignCache.set(scenarioId, tex);
    return tex;
  }

  public dispose(): void {
    this.disposed = true;
    for (const tex of this.textures) {
      tex.dispose();
    }
    this.textures.length = 0;
    this.diceFaceCache.clear();
    this.brassPlaqueCache.clear();
    this.terminalSignCache.clear();
    this.runwayCache.clear();
    this.holdSignCache.clear();
    this.regionalTerrainCache.clear();
    this.skyLoadedListeners.length = 0;
    this.skinLoadedListeners.length = 0;
  }
}
