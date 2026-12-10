import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ClientGameState } from '../../../shared/types';
import type { CockpitTextureBank } from './textures';

interface AnimatedGearRig {
  pivot: THREE.Group;
  doorPivot: THREE.Group;
  lightSprite?: THREE.Sprite;
  beamMat?: THREE.MeshBasicMaterial;
  currentDeploy: number;
  targetDeploy: number;
  retractAxis: 'x' | 'z';
  retractAngle: number;
}

interface AnimatedFlapRig {
  pivot: THREE.Group;
  currentDeploy: number;
  targetDeploy: number;
}

export class Aircraft3D {
  public readonly root = new THREE.Group();
  private readonly airframe = new THREE.Group();
  private readonly proceduralHull = new THREE.Group();
  private readonly proceduralHullParts: THREE.Object3D[] = [];
  private readonly cadHullGroup = new THREE.Group();
  private disposed = false;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly ownTextures: THREE.Texture[] = [];
  private readonly fuselageCanvas: HTMLCanvasElement;
  private readonly fuselageCtx: CanvasRenderingContext2D;
  private readonly fuselageTex: THREE.CanvasTexture;
  private readonly fuselageEmissiveTex: THREE.CanvasTexture;

  // Animated surfaces & propulsion
  private readonly fans: THREE.Group[] = [];
  private readonly exhaustMats: THREE.MeshBasicMaterial[] = [];
  private readonly exhaustCones: THREE.Mesh[] = [];
  private readonly gearRigs: AnimatedGearRig[] = [];
  private readonly flapRigs: AnimatedFlapRig[] = [];
  private readonly spoilerPivots: THREE.Group[] = [];

  // Navigation & anti-collision strobe lights + volumetric haze effects
  private readonly topBeacon: THREE.Sprite;
  private readonly bottomBeacon: THREE.Sprite;
  private readonly wingStrobes: THREE.Sprite[] = [];
  private readonly navLights: THREE.Sprite[] = [];
  private readonly vaporMeshes: THREE.Mesh[] = [];
  private readonly vaporMats: THREE.MeshBasicMaterial[] = [];
  private readonly tireSmokeSprites: THREE.Sprite[] = [];

  // Smooth flight dynamics targets
  private targetBankRad = 0;
  private currentBankRad = 0;
  private targetPitchRad = 0.025;
  private currentPitchRad = 0.025;
  private targetEnginePower = 0.5;
  private currentEnginePower = 0.5;
  private targetSpoilerDeploy = 0;
  private currentSpoilerDeploy = 0;
  private isWon = false;
  private isCrashed = false;
  private touchdownElapsed = -1;
  private activeFlapCount = 0;

  constructor(private readonly textures: CockpitTextureBank) {
    // Proportional museum-diorama airliner scale (0.68 -> 7.07 wingspan, 6.43 length against 5.8x56 runway!)
    this.airframe.scale.setScalar(0.68);
    this.root.add(this.airframe);
    this.airframe.add(this.proceduralHull);
    this.cadHullGroup.visible = false;
    this.airframe.add(this.cadHullGroup);
    this.root.visible = false;

    this.fuselageCanvas = document.createElement('canvas');
    this.fuselageCanvas.width = 1024;
    this.fuselageCanvas.height = 512;
    this.fuselageCtx = this.fuselageCanvas.getContext('2d')!;
    this.fuselageTex = new THREE.CanvasTexture(this.fuselageCanvas);
    this.fuselageTex.colorSpace = THREE.SRGBColorSpace;
    this.fuselageTex.anisotropy = 4;
    this.ownTextures.push(this.fuselageTex);
    this.fuselageEmissiveTex = this.createFuselageWindowEmissiveTexture();
    this.drawFuselageLivery(null);
    textures.onAircraftSkinLoaded((img) => this.drawFuselageLivery(img));

    const tailTex = this.createTailLiveryTexture();

    const bodyMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: this.fuselageTex,
        emissiveMap: this.fuselageEmissiveTex,
        emissive: '#ffd27d',
        emissiveIntensity: 1.55,
        bumpMap: textures.aircraftSkinBump,
        bumpScale: 0.014,
        roughnessMap: textures.aircraftSkinRoughness,
        color: '#f1f5f9',
        roughness: 0.28,
        metalness: 0.28,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.55,
      })
    );

    const cowlingMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: textures.aircraftSkinMap,
        bumpMap: textures.aircraftSkinBump,
        bumpScale: 0.015,
        roughnessMap: textures.aircraftSkinRoughness,
        color: '#e8eef5',
        roughness: 0.32,
        metalness: 0.3,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.2,
      })
    );

    const wingMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: textures.aircraftSkinMap,
        bumpMap: textures.aircraftSkinBump,
        bumpScale: 0.018,
        roughnessMap: textures.aircraftSkinRoughness,
        color: '#dbe4ee',
        roughness: 0.3,
        metalness: 0.4,
        clearcoat: 0.62,
        clearcoatRoughness: 0.16,
        envMapIntensity: 1.45,
      })
    );

    const darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2c3747',
        roughness: 0.36,
        metalness: 0.8,
      })
    );

    const chromeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        roughness: 0.16,
        metalness: 0.94,
        envMapIntensity: 1.3,
      })
    );

    const tireMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#11161f',
        roughness: 0.9,
        metalness: 0.06,
      })
    );

    const pilotAccentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0ea5e9',
        roughness: 0.28,
        metalness: 0.28,
      })
    );

    const copilotAccentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f97316',
        roughness: 0.28,
        metalness: 0.28,
      })
    );

    const flapMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.aircraftSkinMap,
        bumpMap: textures.aircraftSkinBump,
        bumpScale: 0.014,
        roughnessMap: textures.aircraftSkinRoughness,
        color: '#a8b6c7',
        roughness: 0.42,
        metalness: 0.48,
      })
    );

    const spoilerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.aircraftSkinMap,
        bumpMap: textures.aircraftSkinBump,
        bumpScale: 0.012,
        color: '#5a687c',
        roughness: 0.48,
        metalness: 0.54,
      })
    );

    // 1. Sculpted Aerodynamic Fuselage via LatheGeometry (nose at -Z, tailcone at +Z)
    this.buildFuselage(bodyMat, darkMetalMat);

    // 2. Swept Main Wings, Sharklet Winglets, Animated Flaps & Speedbrake Spoilers
    this.buildWingsAndSurfaces(wingMat, flapMat, spoilerMat, pilotAccentMat, copilotAccentMat);

    // 3. Vertical Tail Fin (Sky Team livery) & Horizontal Stabilizers
    this.buildEmpennage(wingMat, tailTex);

    // 4. Twin Under-Wing High-Bypass Turbofan Engines (spinning fan blades + subtle heat exhaust)
    this.buildEngines(cowlingMat, chromeMat, darkMetalMat, pilotAccentMat, copilotAccentMat);

    // 5. 3 Animated Landing Gear Assemblies (Nose + Left Main + Right Main)
    this.buildLandingGear(chromeMat, darkMetalMat, tireMat, cowlingMat);

    // 6. Navigation, Anti-Collision Beacon & Wingtip Strobe Lights + Aerodynamic Wingtip Vapor & Touchdown Smoke
    const lights = this.buildAviationLights();
    this.topBeacon = lights.topBeacon;
    this.bottomBeacon = lights.bottomBeacon;
    this.buildVaporAndSmokeEffects();

    // 7. Upgrade procedural hull seamlessly with watertight CAD-grade Sculta B-rep airliner-hull.glb!
    this.loadCadAirlinerHull(cowlingMat, wingMat, tailTex);
  }

  private createSoftBeamTexture(): THREE.CanvasTexture {
    const w = 64;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    // Smooth linear falloff from bright lamp apex (top v=1) to 0 at beam tail (bottom v=0)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, 'rgba(255, 251, 235, 0.85)');
    grad.addColorStop(0.22, 'rgba(254, 243, 199, 0.44)');
    grad.addColorStop(0.65, 'rgba(254, 243, 199, 0.12)');
    grad.addColorStop(1.0, 'rgba(254, 243, 199, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    this.ownTextures.push(tex);
    return tex;
  }

  private buildVaporAndSmokeEffects(): void {
    const vaporTex = this.createSoftBeamTexture();
    const vaporGeo = this.trackGeo(new THREE.PlaneGeometry(0.11, 4.8));
    // rotateX(-PI/2) puts bright v=1 (+Y) at wingtip (-Z) and faded v=0 (-Y) trailing aft (+Z)!
    vaporGeo.rotateX(-Math.PI / 2);

    for (const side of [-1, 1] as const) {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: vaporTex,
          color: '#e2f1ff',
          transparent: true,
          opacity: 0.12,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      this.vaporMats.push(mat);

      // Crossed double-ribbon behind each Sharklet wingtip for crisp condensation trails from any orbit angle!
      const hRibbon = new THREE.Mesh(vaporGeo, mat);
      hRibbon.position.set(side * 4.98, 0.34, 3.45);
      const vRibbon = new THREE.Mesh(vaporGeo, mat);
      vRibbon.rotation.z = Math.PI / 2;
      vRibbon.position.set(side * 4.98, 0.34, 3.45);
      this.vaporMeshes.push(hRibbon, vRibbon);
      this.airframe.add(hRibbon, vRibbon);
    }

    // Twin pooled main-bogie touchdown tire-smoke puffs (hidden until 'won' touchdown!)
    for (const side of [-1, 1] as const) {
      const sMat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.cloudSpriteMap,
          color: '#f1f5f9',
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      const puff = new THREE.Sprite(sMat);
      puff.position.set(side * 1.12, -1.16, 0.48);
      puff.scale.set(0.4, 0.4, 1);
      puff.visible = false;
      this.tireSmokeSprites.push(puff);
      this.airframe.add(puff);
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private createFuselageWindowEmissiveTexture(): THREE.CanvasTexture {
    // Pure black background + warm amber self-luminous passenger cabin oval windows matching drawFuselageLivery exact coords!
    const w = 1024;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const drawWindowRow = (centerX: number, upDir: 1 | -1) => {
      for (let y = h * 0.22; y < h * 0.78; y += 15) {
        ctx.fillStyle = '#ffe59e';
        ctx.beginPath();
        ctx.ellipse(centerX + upDir * 18, y, 4.6, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawWindowRow(w * 0.25, 1);
    drawWindowRow(w * 0.75, -1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.ownTextures.push(tex);
    return tex;
  }

  private drawFuselageLivery(skinImg: HTMLImageElement | null): void {
    const w = this.fuselageCanvas.width;
    const h = this.fuselageCanvas.height;
    const ctx = this.fuselageCtx;

    // Base aerospace aluminum skin (real photographic riveted aluminum once loaded, satin pearlescent fallback before)
    if (skinImg) {
      ctx.drawImage(skinImg, 0, 0, 512, 512);
      ctx.drawImage(skinImg, 512, 0, 512, 512);
      // Soft airline white paint overcoat keeping fine flush panel seams & rivets clearly visible!
      ctx.fillStyle = 'rgba(244, 248, 252, 0.34)';
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#edf2f7';
      ctx.fillRect(0, 0, w, h);
    }

    // Metallic titanium grey underside belly fairing wrap (u ≈ 0..0.14 & 0.86..1.0)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.48)';
    ctx.fillRect(0, 0, w * 0.14, h);
    ctx.fillRect(w * 0.86, 0, w * 0.14, h);

    // Sky Team twin cobalt-blue & aviation-amber cheatline ribbons along both fuselage flanks!
    // upDir points toward top crown (u = 0.5): +1 on right flank (0.25), -1 on left flank (0.75)
    const drawFlank = (centerX: number, upDir: 1 | -1) => {
      // Cobalt stripe slightly below window belt
      ctx.fillStyle = 'rgba(2, 132, 199, 0.92)';
      ctx.fillRect(centerX - upDir * 14 - 7, h * 0.14, 14, h * 0.72);
      // Aviation amber accent pinstripe just above cobalt stripe
      ctx.fillStyle = 'rgba(249, 115, 22, 0.92)';
      ctx.fillRect(centerX - upDir * 3 - 3.5, h * 0.15, 7, h * 0.71);

      // Warm illuminated passenger cabin oval windows running cleanly ABOVE the cheatline on both flanks!
      ctx.fillStyle = '#fde68a';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      for (let y = h * 0.22; y < h * 0.78; y += 15) {
        ctx.beginPath();
        ctx.ellipse(centerX + upDir * 18, y, 5, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    };

    drawFlank(w * 0.25, 1);
    drawFlank(w * 0.75, -1);

    // Subtle fuselage frame panel lines
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.16)';
    ctx.lineWidth = 1.4;
    for (let y = 40; y < h; y += 52) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    this.fuselageTex.needsUpdate = true;
  }

  private createTailLiveryTexture(): THREE.CanvasTexture {
    const w = 256;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#0c2348');
    grad.addColorStop(0.55, '#0284c7');
    grad.addColorStop(1, '#0369a1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Crisp golden-amber diagonal aviation sweep chevron
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.lineTo(w, h * 0.24);
    ctx.lineTo(w, h * 0.39);
    ctx.lineTo(0, h * 0.87);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.62);
    ctx.lineTo(w, h * 0.14);
    ctx.lineTo(w, h * 0.21);
    ctx.lineTo(0, h * 0.69);
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.ownTextures.push(tex);
    return tex;
  }

  private buildFuselage(bodyMat: THREE.Material, darkMetalMat: THREE.Material): void {
    // Profile along Y (0 = nose tip, 9.2 = tail tip), then rotated so nose faces -Z
    const pts: THREE.Vector2[] = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.16, 0.14),
      new THREE.Vector2(0.36, 0.42),
      new THREE.Vector2(0.52, 0.82),
      new THREE.Vector2(0.61, 1.35),
      new THREE.Vector2(0.62, 2.2),
      new THREE.Vector2(0.62, 6.2),
      new THREE.Vector2(0.55, 7.1),
      new THREE.Vector2(0.4, 8.0),
      new THREE.Vector2(0.2, 8.85),
      new THREE.Vector2(0.06, 9.25),
    ];
    const fuseGeo = this.trackGeo(new THREE.LatheGeometry(pts, 28));
    // Shift so center of mass / wingbox is at z = 0
    fuseGeo.translate(0, -4.4, 0);
    fuseGeo.rotateX(Math.PI / 2); // +Y becomes +Z (tail), -Y becomes -Z (nose)!

    const fuselage = new THREE.Mesh(fuseGeo, bodyMat);
    this.proceduralHull.add(fuselage);

    // Smooth Sculpted Aerodynamic Wing-Root Belly Fairing Canoe (replaces boxy cube under belly!)
    const fairingGeo = this.trackGeo(new THREE.CapsuleGeometry(0.44, 2.25, 10, 18));
    fairingGeo.rotateX(Math.PI / 2);
    const fairing = new THREE.Mesh(fairingGeo, bodyMat);
    fairing.scale.set(1.26, 0.56, 1.0);
    fairing.position.set(0, -0.34, 0.05);
    this.proceduralHull.add(fairing);

    // Recessed dark interior flight deck cavity behind the exterior glass brow
    const cockpitInnerGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.46, 0.575, 0.42, 18, 1, true, -Math.PI * 0.35, Math.PI * 0.7)
    );
    cockpitInnerGeo.rotateX(-Math.PI / 2);
    const cockpitInner = new THREE.Mesh(cockpitInnerGeo, darkMetalMat);
    cockpitInner.position.set(0, 0.02, -3.58);
    this.proceduralHull.add(cockpitInner);

    // Subtle stylized twin crew silhouettes (Pilot & Co-Pilot white collars + heads + headsets) visible behind exterior glass!
    const extShirtMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#dbeafe', roughness: 0.75 })
    );
    const extHeadMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#d4a17e', roughness: 0.72 })
    );
    const extHeadGeo = this.trackGeo(new THREE.SphereGeometry(0.052, 10, 8));
    const extTorsoGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 0.08, 0.08));
    const extBandGeo = this.trackGeo(new THREE.TorusGeometry(0.055, 0.007, 6, 12, Math.PI));
    for (const cx of [-0.14, 0.14]) {
      const torso = new THREE.Mesh(extTorsoGeo, extShirtMat);
      torso.position.set(cx, 0.43, -3.51);
      const head = new THREE.Mesh(extHeadGeo, extHeadMat);
      head.position.set(cx, 0.49, -3.54);
      const band = new THREE.Mesh(extBandGeo, darkMetalMat);
      band.position.set(cx, 0.495, -3.54);
      this.proceduralHull.add(torso, head, band);
    }

    // Dark Reflective Wrap-Around A350/A320 Cockpit Windshield Glass over the twin crew cavity
    const glassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#061120',
        emissive: '#0c2744',
        emissiveIntensity: 0.22,
        roughness: 0.08,
        metalness: 0.45,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
      })
    );
    const cockpitGeo = this.trackGeo(
      new THREE.CylinderGeometry(0.495, 0.605, 0.44, 18, 1, true, -Math.PI * 0.36, Math.PI * 0.72)
    );
    cockpitGeo.rotateX(-Math.PI / 2);
    const cockpitBand = new THREE.Mesh(cockpitGeo, glassMat);
    cockpitBand.position.set(0, 0.025, -3.59);
    this.proceduralHull.add(cockpitBand);

    // Subtle dark metallic windshield center post mullion
    const mullion = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.032, 0.22, 0.44)),
      darkMetalMat
    );
    mullion.position.set(0, 0.47, -3.59);
    mullion.rotation.x = 0.24;
    this.proceduralHull.add(mullion);

    // Nose radome weather-radar tip cap & tail APU exhaust nozzle
    const apu = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.22, 12)),
      darkMetalMat
    );
    apu.rotation.x = Math.PI / 2;
    apu.position.set(0, 0.04, 4.86);
    this.proceduralHull.add(apu);
  }

  private buildWingsAndSurfaces(
    wingMat: THREE.Material,
    flapMat: THREE.Material,
    spoilerMat: THREE.Material,
    pilotAccentMat: THREE.Material,
    copilotAccentMat: THREE.Material
  ): void {
    // Extrude swept wing planform cleanly for left (-1) and right (+1) wings
    const buildWingSide = (side: -1 | 1) => {
      const wingGroup = new THREE.Group();
      wingGroup.position.set(side * 0.55, -0.18, -0.35);
      // Authentic upward dihedral (+4 deg)
      wingGroup.rotation.z = side * 0.07;
      this.airframe.add(wingGroup);

      // Swept trapezoidal main wing shape in XZ plane (extruded thinly along Y)
      const shape = new THREE.Shape();
      shape.moveTo(0, -0.95);
      shape.lineTo(side * 4.35, 0.85);
      shape.lineTo(side * 4.35, 1.38);
      shape.lineTo(0, 1.08);
      shape.closePath();

      const wingGeo = this.trackGeo(
        new THREE.ExtrudeGeometry(shape, {
          depth: 0.14,
          bevelEnabled: true,
          bevelThickness: 0.035,
          bevelSize: 0.035,
          bevelSegments: 2,
        })
      );
      // Scale ExtrudeGeometry planar UVs so riveted aluminum skin panels tile with realistic aerospace density!
      const wUv = wingGeo.attributes.uv;
      if (wUv) {
        for (let i = 0; i < wUv.count; i++) {
          wUv.setXY(i, wUv.getX(i) * 0.34, wUv.getY(i) * 0.34);
        }
        wUv.needsUpdate = true;
      }
      wingGeo.rotateX(Math.PI / 2);
      const wingMesh = new THREE.Mesh(wingGeo, wingMat);
      wingMesh.position.y = 0.07;
      wingGroup.add(wingMesh);
      this.proceduralHullParts.push(wingMesh);

      // Upturned Sharklet Winglet painted Pilot Cobalt (left) / Co-Pilot Amber (right)
      const wingletMat = side === -1 ? pilotAccentMat : copilotAccentMat;
      const winglet = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.06, 0.68, 0.44)),
        wingletMat
      );
      winglet.position.set(side * 4.44, 0.32, 1.18);
      winglet.rotation.z = -side * 0.24;
      winglet.rotation.x = -0.22;
      wingGroup.add(winglet);
      this.proceduralHullParts.push(winglet);

      // 2 Animated Trailing-Edge Flap Segments per wing (tucked cleanly flush under wing trailing edge!)
      const flapConfigs = [
        { x: side * 1.15, z: 1.06, w: 1.55, d: 0.34 }, // inboard flap
        { x: side * 2.85, z: 1.19, w: 1.48, d: 0.28 }, // outboard flap
      ];
      for (const cfg of flapConfigs) {
        const pivot = new THREE.Group();
        pivot.position.set(cfg.x, -0.02, cfg.z);
        pivot.rotation.y = -side * 0.07;
        const panel = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(cfg.w, 0.045, cfg.d)),
          flapMat
        );
        panel.position.z = cfg.d * 0.45;
        pivot.add(panel);
        wingGroup.add(pivot);

        this.flapRigs.push({
          pivot,
          currentDeploy: 0,
          targetDeploy: 0,
        });
      }

      // 2 Animated Upper-Wing Speedbrake Spoilers per wing (deploy up when brakes armed / touchdown!)
      const spoilerConfigs = [
        { x: side * 1.35, z: 0.62, w: 1.05, d: 0.28 },
        { x: side * 2.6, z: 0.85, w: 0.95, d: 0.24 },
      ];
      for (const sc of spoilerConfigs) {
        const spPivot = new THREE.Group();
        spPivot.position.set(sc.x, 0.074, sc.z);
        spPivot.rotation.y = -side * 0.14;
        const spMesh = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(sc.w, 0.024, sc.d)),
          spoilerMat
        );
        spMesh.position.z = sc.d * 0.5;
        spPivot.add(spMesh);
        wingGroup.add(spPivot);
        this.spoilerPivots.push(spPivot);
      }
    };

    buildWingSide(-1);
    buildWingSide(1);
  }

  private buildEmpennage(wingMat: THREE.Material, tailTex: THREE.CanvasTexture): void {
    // Tall Swept Vertical Tail Fin with Sky Team livery
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(1.55, 0);
    finShape.lineTo(2.25, 2.05);
    finShape.lineTo(1.42, 2.05);
    finShape.closePath();

    const finGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(finShape, {
        depth: 0.11,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2,
      })
    );
    // Normalize ExtrudeGeometry planar UVs from world units [0..2.25, 0..2.05] to [0..1] for crisp tail livery!
    const finUv = finGeo.attributes.uv;
    if (finUv) {
      for (let i = 0; i < finUv.count; i++) {
        finUv.setXY(i, finUv.getX(i) / 2.25, finUv.getY(i) / 2.05);
      }
      finUv.needsUpdate = true;
    }
    finGeo.translate(-0.7, 0, -0.055);
    finGeo.rotateY(-Math.PI / 2);

    const finMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tailTex,
        emissiveMap: tailTex,
        emissive: '#e8f4ff',
        emissiveIntensity: 0.78,
        roughness: 0.26,
        metalness: 0.22,
      })
    );
    const fin = new THREE.Mesh(finGeo, finMat);
    fin.position.set(0, 0.26, 3.6);
    this.proceduralHull.add(fin);

    // Real Airliner Night Tail-Logo Floodlights mounted on horizontal stabilizer roots shining up onto Sky Team fin!
    const logoBeamTex = this.createSoftBeamTexture();
    const logoBeamGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.78, 2.05, 12, 1, true));
    logoBeamGeo.rotateX(Math.PI); // puts bright narrow apex (v=1) at bottom (-Y) and wide soft flare (v=0) at top (+Y)!
    logoBeamGeo.translate(0, 1.02, 0);
    const logoBeamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: logoBeamTex,
        color: '#fff7e0',
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    for (const side of [-1, 1] as const) {
      const lamp = new THREE.Sprite(
        this.trackMat(
          new THREE.SpriteMaterial({
            map: this.textures.glowSpriteMap,
            color: new THREE.Color('#fffbeb').multiplyScalar(1.6),
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          })
        )
      );
      lamp.scale.set(0.26, 0.26, 1);
      lamp.position.set(side * 0.62, 0.28, 4.02);
      const cone = new THREE.Mesh(logoBeamGeo, logoBeamMat);
      cone.position.set(side * 0.62, 0.26, 4.02);
      cone.rotation.z = side * 0.28;
      cone.rotation.x = -0.18;
      this.airframe.add(lamp, cone);
    }

    // Sleek aerodynamic vertical tailfin dorsal spine fillet blending fin cleanly into fuselage crown!
    const filletShape = new THREE.Shape();
    filletShape.moveTo(0, 0);
    filletShape.lineTo(1.25, 0);
    filletShape.lineTo(1.25, 0.42);
    filletShape.closePath();
    const filletGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(filletShape, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 })
    );
    filletGeo.translate(-1.25, 0, -0.055);
    filletGeo.rotateY(-Math.PI / 2);
    const fillet = new THREE.Mesh(filletGeo, wingMat);
    fillet.position.set(0, 0.26, 2.96);
    this.proceduralHull.add(fillet);

    // Swept Left & Right Horizontal Tail Stabilizers
    for (const side of [-1, 1] as const) {
      const stabShape = new THREE.Shape();
      stabShape.moveTo(0, -0.35);
      stabShape.lineTo(side * 1.85, 0.45);
      stabShape.lineTo(side * 1.85, 0.82);
      stabShape.lineTo(0, 0.62);
      stabShape.closePath();

      const stabGeo = this.trackGeo(
        new THREE.ExtrudeGeometry(stabShape, {
          depth: 0.075,
          bevelEnabled: true,
          bevelThickness: 0.02,
          bevelSize: 0.02,
          bevelSegments: 1,
        })
      );
      const sUv = stabGeo.attributes.uv;
      if (sUv) {
        for (let i = 0; i < sUv.count; i++) {
          sUv.setXY(i, sUv.getX(i) * 0.42, sUv.getY(i) * 0.42);
        }
        sUv.needsUpdate = true;
      }
      stabGeo.rotateX(Math.PI / 2);
      const stab = new THREE.Mesh(stabGeo, wingMat);
      stab.position.set(side * 0.22, 0.18, 3.92);
      stab.rotation.z = side * 0.08;
      this.proceduralHull.add(stab);
    }
  }

  private buildEngines(
    bodyMat: THREE.Material,
    chromeMat: THREE.Material,
    darkMetalMat: THREE.Material,
    pilotAccentMat: THREE.Material,
    copilotAccentMat: THREE.Material
  ): void {
    const cowlingGeo = this.trackGeo(new THREE.CylinderGeometry(0.36, 0.39, 1.38, 22, 1, true));
    cowlingGeo.rotateX(Math.PI / 2);
    const intakeLipGeo = this.trackGeo(new THREE.TorusGeometry(0.36, 0.036, 10, 24));
    const coreConeGeo = this.trackGeo(new THREE.ConeGeometry(0.22, 0.65, 16));
    coreConeGeo.rotateX(Math.PI / 2);
    const pylonGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.42, 1.18));
    const bladeGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.32, 0.015));
    const exhaustPlumeGeo = this.trackGeo(new THREE.ConeGeometry(0.145, 0.72, 14, 1, true));
    exhaustPlumeGeo.rotateX(-Math.PI / 2);

    for (const side of [-1, 1] as const) {
      const engGroup = new THREE.Group();
      engGroup.position.set(side * 1.88, -0.52, -0.45);
      this.airframe.add(engGroup);

      // Under-wing pylon strut & sculpted nacelle cowling (hidden when watertight CAD EngineLeft/Right load!)
      const pylon = new THREE.Mesh(pylonGeo, bodyMat);
      pylon.position.set(0, 0.34, 0.24);
      engGroup.add(pylon);

      const cowl = new THREE.Mesh(cowlingGeo, bodyMat);
      engGroup.add(cowl);

      const accentBand = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.392, 0.395, 0.16, 22, 1, true)),
        side === -1 ? pilotAccentMat : copilotAccentMat
      );
      accentBand.rotation.x = Math.PI / 2;
      accentBand.position.z = -0.18;
      engGroup.add(accentBand);

      const intakeLip = new THREE.Mesh(intakeLipGeo, chromeMat);
      intakeLip.position.z = -0.68;
      engGroup.add(intakeLip);
      this.proceduralHullParts.push(pylon, cowl, accentBand, intakeLip);

      // Spinning Turbofan Intake Fan Hub & 10 Blades
      const fanGroup = new THREE.Group();
      fanGroup.position.z = -0.52;
      const spinner = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.09, 0.22, 12)), darkMetalMat);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.z = -0.06;
      fanGroup.add(spinner);

      for (let b = 0; b < 10; b++) {
        const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
        const a = (b / 10) * Math.PI * 2;
        blade.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0);
        blade.rotation.z = a + Math.PI / 2;
        blade.rotation.y = 0.35;
        fanGroup.add(blade);
      }
      engGroup.add(fanGroup);
      this.fans.push(fanGroup);

      // Rear turbine nozzle + reactive glowing warm jet exhaust plume!
      const nozzle = new THREE.Mesh(coreConeGeo, darkMetalMat);
      nozzle.position.z = 0.85;
      engGroup.add(nozzle);
      this.proceduralHullParts.push(nozzle);

      const plumeMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const plume = new THREE.Mesh(exhaustPlumeGeo, plumeMat);
      plume.position.z = 1.08;
      engGroup.add(plume);
      this.exhaustMats.push(plumeMat);
      this.exhaustCones.push(plume);
    }
  }

  private buildLandingGear(
    chromeMat: THREE.Material,
    darkMetalMat: THREE.Material,
    tireMat: THREE.Material,
    bodyMat: THREE.Material
  ): void {
    const tireGeo = this.trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.095, 16));
    tireGeo.rotateZ(Math.PI / 2);
    const noseTireGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.075, 14));
    noseTireGeo.rotateZ(Math.PI / 2);

    const makeLandingGlow = (scale: number) => {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSpriteMap,
          color: new THREE.Color('#fffbeb').multiplyScalar(2.4),
          transparent: true,
          opacity: 0.0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
      );
      const sp = new THREE.Sprite(mat);
      sp.scale.set(scale, scale, 1);
      return sp;
    };

    const beamTex = this.createSoftBeamTexture();
    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 1.65, 10.6, 14, 1, true));
    // Cylinder +Y points forward (-Z) after rotateX(PI/2); shift so apex starts right at lamp!
    beamGeo.translate(0, -5.3, 0);
    beamGeo.rotateX(Math.PI / 2);

    const makeLandingBeam = (): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } => {
      const mat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: beamTex,
          color: '#fffbeb',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      const mesh = new THREE.Mesh(beamGeo, mat);
      return { mesh, mat };
    };

    // Gear 0: Nose Landing Gear (swings forward/down around X)
    const nosePivot = new THREE.Group();
    nosePivot.position.set(0, -0.45, -2.95);
    const noseStrut = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.042, 0.036, 0.72, 10)), chromeMat);
    noseStrut.position.y = -0.36;
    const noseWheelL = new THREE.Mesh(noseTireGeo, tireMat);
    noseWheelL.position.set(-0.07, -0.72, 0);
    const noseWheelR = new THREE.Mesh(noseTireGeo, tireMat);
    noseWheelR.position.set(0.07, -0.72, 0);
    const noseLight = makeLandingGlow(0.95);
    noseLight.position.set(0, -0.52, -0.09);
    const noseBeam = makeLandingBeam();
    noseBeam.mesh.position.set(0, -0.52, -0.1);
    noseBeam.mesh.rotation.x = -0.09; // angled gently downward along approach glideslope!
    nosePivot.add(noseStrut, noseWheelL, noseWheelR, noseLight, noseBeam.mesh);
    this.airframe.add(nosePivot);

    const noseDoorPivot = new THREE.Group();
    noseDoorPivot.position.set(0.15, -0.56, -2.95);
    const noseDoor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.03, 0.24, 0.65)), bodyMat);
    noseDoor.position.y = -0.12;
    noseDoorPivot.add(noseDoor);
    this.airframe.add(noseDoorPivot);

    this.gearRigs.push({
      pivot: nosePivot,
      doorPivot: noseDoorPivot,
      lightSprite: noseLight,
      beamMat: noseBeam.mat,
      currentDeploy: 0,
      targetDeploy: 0,
      retractAxis: 'x',
      retractAngle: -Math.PI * 0.52,
    });

    // Gears 1 & 2: Left & Right Main Wing Bogie Assemblies (swing inward/down around Z)
    for (const side of [-1, 1] as const) {
      const mainPivot = new THREE.Group();
      mainPivot.position.set(side * 1.12, -0.35, 0.25);
      const mainStrut = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.052, 0.046, 0.84, 10)), chromeMat);
      mainStrut.position.y = -0.42;
      const bogieBeam = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.06, 0.36)), darkMetalMat);
      bogieBeam.position.y = -0.82;

      for (const wx of [-0.14, 0.14]) {
        for (const wz of [-0.13, 0.13]) {
          const w = new THREE.Mesh(tireGeo, tireMat);
          w.position.set(wx, -0.82, wz);
          mainPivot.add(w);
        }
      }
      const wingLight = makeLandingGlow(0.75);
      wingLight.position.set(side * 0.12, -0.32, -0.08);
      const wingBeam = makeLandingBeam();
      wingBeam.mesh.position.set(side * 0.12, -0.32, -0.1);
      wingBeam.mesh.rotation.x = -0.11;
      wingBeam.mesh.rotation.y = -side * 0.05;
      mainPivot.add(mainStrut, bogieBeam, wingLight, wingBeam.mesh);
      this.airframe.add(mainPivot);

      const doorPivot = new THREE.Group();
      doorPivot.position.set(side * 1.24, -0.42, 0.25);
      const door = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.03, 0.42, 0.58)), bodyMat);
      door.position.y = -0.21;
      doorPivot.add(door);
      this.airframe.add(doorPivot);

      this.gearRigs.push({
        pivot: mainPivot,
        doorPivot,
        lightSprite: wingLight,
        beamMat: wingBeam.mat,
        currentDeploy: 0,
        targetDeploy: 0,
        retractAxis: 'z',
        retractAngle: -side * Math.PI * 0.52,
      });
    }
  }

  private buildAviationLights(): { topBeacon: THREE.Sprite; bottomBeacon: THREE.Sprite } {
    const makeLight = (color: string, scale: number, hdr = 2.4): THREE.Sprite => {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSpriteMap,
          color: new THREE.Color(color).multiplyScalar(hdr),
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
      );
      const sp = new THREE.Sprite(mat);
      sp.scale.set(scale, scale, 1);
      return sp;
    };

    // Port Red / Starboard Green Wingtip Navigation Lights (crisp pinpoint aviation LEDs!)
    const leftNav = makeLight('#ef4444', 0.56, 2.0);
    leftNav.position.set(-4.98, 0.28, 0.65);
    const rightNav = makeLight('#22c55e', 0.56, 2.0);
    rightNav.position.set(4.98, 0.28, 0.65);
    this.navLights.push(leftNav, rightNav);
    this.airframe.add(leftNav, rightNav);

    // Double-flash White Wingtip Strobes
    const leftStrobe = makeLight('#ffffff', 0.82, 2.5);
    leftStrobe.position.set(-5.04, 0.34, 0.95);
    const rightStrobe = makeLight('#ffffff', 0.82, 2.5);
    rightStrobe.position.set(5.04, 0.34, 0.95);
    this.wingStrobes.push(leftStrobe, rightStrobe);
    this.airframe.add(leftStrobe, rightStrobe);

    // Top & Bottom Red Anti-Collision Beacons
    const topBeacon = makeLight('#ff3b30', 0.68, 2.2);
    topBeacon.position.set(0, 0.69, -0.55);
    const bottomBeacon = makeLight('#ff3b30', 0.66, 2.1);
    bottomBeacon.position.set(0, -0.62, 0.4);
    this.airframe.add(topBeacon, bottomBeacon);

    return { topBeacon, bottomBeacon };
  }

  /**
   * Loads watertight CAD-grade Sculta B-rep `public/models/airliner-hull.glb` (9 named parts, scale=1.0),
   * mapping riveted PBR materials, Pilot-Blue / Co-Pilot-Amber Sharklets, planar Sky Team TailFin livery,
   * and crisp instanced glowing passenger cabin windows while preserving all live animated rigs!
   */
  private loadCadAirlinerHull(
    cowlingMat: THREE.Material,
    wingMat: THREE.Material,
    tailTex: THREE.CanvasTexture
  ): void {
    const base = import.meta.env.BASE_URL || '/';
    const url = `${base}models/airliner-hull.glb`;
    const loader = new GLTFLoader();

    const cadFuselageMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: this.textures.aircraftSkinMap,
        bumpMap: this.textures.aircraftSkinBump,
        bumpScale: 0.014,
        roughnessMap: this.textures.aircraftSkinRoughness,
        color: '#eef4fa',
        roughness: 0.26,
        metalness: 0.28,
        clearcoat: 0.74,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.55,
      })
    );
    const cadBellyMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: this.textures.aircraftSkinMap,
        bumpMap: this.textures.aircraftSkinBump,
        bumpScale: 0.012,
        roughnessMap: this.textures.aircraftSkinRoughness,
        color: '#9aa8ba',
        roughness: 0.34,
        metalness: 0.44,
        clearcoat: 0.46,
        clearcoatRoughness: 0.2,
        envMapIntensity: 1.35,
      })
    );
    const cadGlassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#061120',
        emissive: '#0e2848',
        emissiveIntensity: 0.42,
        roughness: 0.06,
        metalness: 0.92,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.85,
      })
    );
    const cadWingletMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.24,
        metalness: 0.28,
        clearcoat: 0.82,
        clearcoatRoughness: 0.14,
      })
    );
    const cadTailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tailTex,
        emissiveMap: tailTex,
        emissive: '#e8f4ff',
        emissiveIntensity: 0.82,
        roughness: 0.26,
        metalness: 0.22,
      })
    );

    loader.load(
      url,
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

        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const name = mesh.name || obj.parent?.name || '';
          const oldMat = mesh.material;

          if (name.includes('Fuselage')) {
            mesh.material = cadFuselageMat;
          } else if (name.includes('Windshield')) {
            mesh.material = cadGlassMat;
          } else if (name.includes('Belly')) {
            mesh.material = cadBellyMat;
          } else if (name.includes('Winglet')) {
            // Paint Pilot Cobalt-Blue on port (-X) Sharklet & Co-Pilot Amber on starboard (+X) Sharklet via vertex colors!
            const posAttr = mesh.geometry.attributes.position;
            if (posAttr) {
              const colors = new Float32Array(posAttr.count * 3);
              const cL = new THREE.Color('#0ea5e9');
              const cR = new THREE.Color('#f97316');
              for (let i = 0; i < posAttr.count; i++) {
                const c = posAttr.getX(i) < 0 ? cL : cR;
                colors[i * 3] = c.r;
                colors[i * 3 + 1] = c.g;
                colors[i * 3 + 2] = c.b;
              }
              mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
            }
            mesh.material = cadWingletMat;
          } else if (name.includes('TailFin')) {
            // Project clean planar side UVs directly from CAD TailFin bounds (z in [2.79..5.04], y in [0.33..2.34])!
            const posAttr = mesh.geometry.attributes.position;
            if (posAttr) {
              const uvs = new Float32Array(posAttr.count * 2);
              for (let i = 0; i < posAttr.count; i++) {
                const u = THREE.MathUtils.clamp((posAttr.getZ(i) - 2.79) / 2.25, 0, 1);
                const v = THREE.MathUtils.clamp((posAttr.getY(i) - 0.33) / 2.01, 0, 1);
                uvs[i * 2] = u;
                uvs[i * 2 + 1] = v;
              }
              mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
            }
            mesh.material = cadTailMat;
          } else if (name.includes('Engine')) {
            mesh.material = cowlingMat;
          } else {
            mesh.material = wingMat;
          }

          this.geometries.push(mesh.geometry);
          if (Array.isArray(oldMat)) oldMat.forEach((mm) => mm.dispose());
          else oldMat.dispose();
        });

        this.cadHullGroup.add(gltf.scene);

        // Add crisp physical glowing warm-amber passenger cabin windows & Sky Team cheatline ribbons hugging CAD fuselage!
        const winMat = this.trackMat(
          new THREE.MeshBasicMaterial({ color: '#ffe294', toneMapped: false })
        );
        const winGeo = this.trackGeo(new THREE.BoxGeometry(0.025, 0.088, 0.068));
        const winCountPerSide = 22;
        const winInst = new THREE.InstancedMesh(winGeo, winMat, winCountPerSide * 2);
        const dummy = new THREE.Object3D();
        let wi = 0;
        for (const side of [-1, 1] as const) {
          for (let i = 0; i < winCountPerSide; i++) {
            const z = -2.32 + i * 0.215;
            dummy.position.set(side * 0.616, 0.115, z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            winInst.setMatrixAt(wi++, dummy.matrix);
          }
        }
        winInst.instanceMatrix.needsUpdate = true;
        this.cadHullGroup.add(winInst);

        // Sleek Sky Team Cobalt-Blue & Aviation-Amber fuselage cheatline strips hugging cylindrical CAD flank
        const cobaltMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.28, metalness: 0.25 }));
        const amberMat = this.trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.28, metalness: 0.25 }));
        const stripeGeo = this.trackGeo(new THREE.BoxGeometry(0.018, 0.055, 5.2));
        const amberGeo = this.trackGeo(new THREE.BoxGeometry(0.018, 0.028, 5.1));
        for (const side of [-1, 1] as const) {
          const sBlue = new THREE.Mesh(stripeGeo, cobaltMat);
          sBlue.position.set(side * 0.622, -0.02, -0.02);
          const sAmber = new THREE.Mesh(amberGeo, amberMat);
          sAmber.position.set(side * 0.623, 0.032, -0.02);
          this.cadHullGroup.add(sBlue, sAmber);
        }

        // Align aviation lights, Sharklet condensation ribbons & beacons to exact CAD hull coordinates!
        if (this.navLights.length === 2) {
          this.navLights[0].position.set(-4.92, 0.14, 0.74);
          this.navLights[1].position.set(4.92, 0.14, 0.74);
        }
        if (this.wingStrobes.length === 2) {
          this.wingStrobes[0].position.set(-5.16, 0.84, 1.32);
          this.wingStrobes[1].position.set(5.16, 0.84, 1.32);
        }
        if (this.vaporMeshes.length === 4) {
          this.vaporMeshes[0].position.set(-5.16, 0.84, 3.72);
          this.vaporMeshes[1].position.set(-5.16, 0.84, 3.72);
          this.vaporMeshes[2].position.set(5.16, 0.84, 3.72);
          this.vaporMeshes[3].position.set(5.16, 0.84, 3.72);
        }
        this.topBeacon.position.set(0, 0.66, -0.55);
        this.bottomBeacon.position.set(0, -0.71, 0.4);
        for (const plume of this.exhaustCones) {
          plume.position.z = 0.82;
        }

        // Swap cleanly to CAD hull!
        this.proceduralHull.visible = false;
        for (const p of this.proceduralHullParts) p.visible = false;
        this.cadHullGroup.visible = true;
      },
      undefined,
      () => {
        // Fallback silently keeps procedural hull active
      }
    );
  }

  public syncState(state: ClientGameState | null): void {
    const isLobby = !state || state.phase === 'lobby';
    const nextWon = state?.phase === 'won';
    if (nextWon && !this.isWon) {
      this.touchdownElapsed = 0;
    } else if (!nextWon) {
      this.touchdownElapsed = -1;
    }
    this.isWon = nextWon;
    this.isCrashed = state?.phase === 'lost';
    this.activeFlapCount = state ? state.flaps.filter(Boolean).length : 0;

    // Aircraft roll (-axis around +Z so positive axis right-bank drops right wing!)
    const axis = isLobby ? 0 : state.axis;
    this.targetBankRad = (-axis * 14 * Math.PI) / 180;

    // Gentle aerodynamic pitch (flares up slightly on safe touchdown, dives on crash)
    if (this.isWon) {
      this.targetPitchRad = 0.085;
    } else if (this.isCrashed) {
      this.targetPitchRad = -0.22;
    } else {
      const altNorm = state ? state.altitude / 6000 : 1;
      this.targetPitchRad = THREE.MathUtils.lerp(0.03, -0.02, 1 - altNorm);
    }

    // Engine thrust level driven by placed engine dice or lastSpeed
    const engL = state?.slots.engine_pilot?.value;
    const engR = state?.slots.engine_copilot?.value;
    const speedVal =
      engL !== undefined && engR !== undefined
        ? engL + engR
        : engL !== undefined
          ? engL * 2
          : engR !== undefined
            ? engR * 2
            : state?.lastSpeed ?? 6;
    this.targetEnginePower = Math.max(0.15, Math.min(1.0, (speedVal - 1) / 11));

    // Sync 3 Animated Landing Gear Assemblies (gears[0..2]; in Lobby showcase, show dramatic final approach with gear & landing beams down!)
    for (let i = 0; i < 3; i++) {
      this.gearRigs[i].targetDeploy = isLobby ? 1 : state?.gears[i] ? 1 : 0;
    }

    // Sync 4 Animated Trailing-Edge Wing Flaps (flaps[0..3])
    // Map flap_1/flap_2 -> inboard left/right, flap_3/flap_4 -> outboard left/right
    const flapOrder = [0, 2, 1, 3];
    for (let i = 0; i < 4; i++) {
      const stateIdx = flapOrder[i];
      this.flapRigs[i].targetDeploy = isLobby ? (i < 2 ? 0.55 : 0) : state?.flaps[stateIdx] ? 1 : 0;
    }

    // Sync Upper-Wing Speedbrake Spoilers (deploy progressively as brakes arm / full pop on touchdown!)
    const armedCount = state ? state.brakes.filter(Boolean).length : 0;
    if (this.isWon) {
      this.targetSpoilerDeploy = 1.0;
    } else if (state && state.altitude === 0 && armedCount > 0) {
      this.targetSpoilerDeploy = 0.75;
    } else {
      this.targetSpoilerDeploy = armedCount * 0.22;
    }
  }

  public update(dt: number, elapsed: number): void {
    if (!this.root.visible) return;

    const safeDt = Math.min(dt, 0.05);
    const airDamp = 1 - Math.exp(-safeDt / 0.24);
    const mechDamp = 1 - Math.exp(-safeDt / 0.35);

    // 1. Aerodynamic banking, pitch, natural buoyancy float & damped touchdown suspension compression bounce
    const crashRoll = this.isCrashed ? -0.45 : 0;
    const floatRoll = this.isWon ? 0 : Math.sin(elapsed * 0.9) * 0.018;
    let bounceY = 0;
    if (this.touchdownElapsed >= 0) {
      this.touchdownElapsed += safeDt;
      if (this.touchdownElapsed < 1.6) {
        bounceY = -Math.sin(this.touchdownElapsed * 10.5) * Math.exp(-this.touchdownElapsed * 3.2) * 0.22;
      }
    }
    const floatY = this.isWon ? bounceY : Math.sin(elapsed * 1.4) * 0.085;
    this.currentBankRad = THREE.MathUtils.lerp(this.currentBankRad, this.targetBankRad + crashRoll, airDamp);
    this.currentPitchRad = THREE.MathUtils.lerp(this.currentPitchRad, this.targetPitchRad, airDamp);

    this.airframe.position.y = floatY;
    this.airframe.rotation.z = this.currentBankRad + floatRoll;
    this.airframe.rotation.x = this.currentPitchRad;

    // 1b. Aerodynamic wingtip vapor trails & touchdown main-gear tire smoke puffs
    const vaporOpacity = this.isWon
      ? 0.02
      : (0.06 + this.currentEnginePower * 0.09 + this.activeFlapCount * 0.025) *
        (0.88 + 0.12 * Math.sin(elapsed * 6.5));
    for (const vm of this.vaporMats) {
      vm.opacity = vaporOpacity;
    }

    for (let i = 0; i < this.tireSmokeSprites.length; i++) {
      const puff = this.tireSmokeSprites[i];
      if (this.touchdownElapsed >= 0 && this.touchdownElapsed < 1.8) {
        const t = this.touchdownElapsed / 1.8;
        puff.visible = true;
        const side = i === 0 ? -1 : 1;
        puff.position.set(side * (1.12 + t * 0.45), -1.16 + t * 0.35, 0.48 + t * 2.8);
        const sc = 0.45 + t * 2.4;
        puff.scale.set(sc, sc * 0.65, 1);
        (puff.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * (1 - t) * 0.72;
      } else {
        puff.visible = false;
      }
    }

    // 2. Spinning Turbofan Intakes & Reactive Jet Exhaust Plumes
    this.currentEnginePower = THREE.MathUtils.lerp(this.currentEnginePower, this.targetEnginePower, mechDamp);
    const fanSpin = (8 + this.currentEnginePower * 22) * safeDt;
    for (let i = 0; i < this.fans.length; i++) {
      this.fans[i].rotation.z += fanSpin * (i === 0 ? 1 : -1);
      const shimmer = 0.88 + 0.12 * Math.sin(elapsed * 28 + i * 2);
      const p = this.currentEnginePower;
      this.exhaustMats[i].opacity = (0.05 + p * 0.16) * shimmer;
      this.exhaustCones[i].scale.set(0.75 + p * 0.32, 0.75 + p * 0.32, 0.52 + p * 0.92 * shimmer);
    }

    // 3. Animated 3-Assembly Landing Gear Extension & Doors + Landing Lights
    for (const rig of this.gearRigs) {
      rig.currentDeploy = THREE.MathUtils.lerp(rig.currentDeploy, rig.targetDeploy, mechDamp);
      const angle = THREE.MathUtils.lerp(rig.retractAngle, 0, rig.currentDeploy);
      if (rig.retractAxis === 'x') {
        rig.pivot.rotation.x = angle;
      } else {
        rig.pivot.rotation.z = angle;
      }
      rig.pivot.visible = rig.currentDeploy > 0.04;
      rig.doorPivot.rotation.z = rig.currentDeploy * 1.35;
      if (rig.lightSprite) {
        (rig.lightSprite.material as THREE.SpriteMaterial).opacity = Math.max(0, (rig.currentDeploy - 0.5) * 2);
      }
      if (rig.beamMat) {
        // Volumetric translucent landing-light cones slice dramatically through the midnight rain when gear is down!
        rig.beamMat.opacity = Math.max(0, (rig.currentDeploy - 0.5) / 0.5) * 0.36;
      }
    }

    // 4. Animated 4-Segment Trailing-Edge Wing Flaps
    for (const rig of this.flapRigs) {
      rig.currentDeploy = THREE.MathUtils.lerp(rig.currentDeploy, rig.targetDeploy, mechDamp);
      // Right-hand rule around +X: +X rotation deflects +Z trailing edge DOWNWARD (-Y)!
      rig.pivot.rotation.x = rig.currentDeploy * 0.58;
    }

    // 5. Animated Upper-Wing Speedbrake Spoilers
    this.currentSpoilerDeploy = THREE.MathUtils.lerp(this.currentSpoilerDeploy, this.targetSpoilerDeploy, mechDamp);
    for (const sp of this.spoilerPivots) {
      // Right-hand rule around +X: -X rotation pitches +Z spoiler panel UPWARD (+Y) into airflow!
      sp.rotation.x = -this.currentSpoilerDeploy * 0.76;
    }

    // 6. Authentic Aviation Strobe & Anti-Collision Beacons
    const beaconPulse = Math.pow(0.5 + 0.5 * Math.sin(elapsed * 5.2), 6);
    (this.topBeacon.material as THREE.SpriteMaterial).opacity = 0.15 + beaconPulse * 0.85;
    (this.bottomBeacon.material as THREE.SpriteMaterial).opacity = 0.15 + (1 - beaconPulse) * 0.8;

    // Classic Airbus double-flash white wingtip strobes (every 1.4s)
    const strobeCycle = elapsed % 1.4;
    const flashOn =
      (strobeCycle > 0.0 && strobeCycle < 0.07) || (strobeCycle > 0.14 && strobeCycle < 0.21);
    const strobeOp = flashOn ? 0.98 : 0.06;
    for (const st of this.wingStrobes) {
      (st.material as THREE.SpriteMaterial).opacity = strobeOp;
      const sc = flashOn ? 1.18 : 0.5;
      st.scale.set(sc, sc, 1);
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.ownTextures) t.dispose();
  }
}
