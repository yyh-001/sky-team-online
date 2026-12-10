import * as THREE from 'three';
import type { AirportScenario, ClientGameState } from '../../../shared/types';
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
  terrainColor: THREE.Color;
  peakColor: THREE.Color;
  waterMode: boolean;
  aurora: boolean;
  snowIntensity: number;
  fuji: boolean;
  valleyRidges: boolean;
  cityGlow: boolean;
}

const ATMOSPHERES: Record<string, AirportAtmosphere> = {
  yul: {
    // Crisp desaturated winter twilight (Rayleigh steel-indigo zenith -> slate mid -> muted rose-amber horizon)
    topColor: new THREE.Color('#0a1526'),
    midColor: new THREE.Color('#1d3550'),
    horizonColor: new THREE.Color('#b68167'),
    groundColor: new THREE.Color('#1a2636'),
    sunColor: new THREE.Color('#e8c39b'),
    sunDirection: new THREE.Vector3(-0.35, 0.14, -0.92).normalize(),
    cloudTint: new THREE.Color('#d9c2b2'),
    fogColor: new THREE.Color('#4a4a58'),
    terrainColor: new THREE.Color('#28384a'),
    peakColor: new THREE.Color('#cbd8e6'),
    waterMode: false,
    aurora: false,
    snowIntensity: 0.35,
    fuji: false,
    valleyRidges: false,
    cityGlow: true,
  },
  lhr: {
    topColor: new THREE.Color('#0f1324'),
    midColor: new THREE.Color('#2a2940'),
    horizonColor: new THREE.Color('#a4735e'),
    groundColor: new THREE.Color('#151822'),
    sunColor: new THREE.Color('#dfb28b'),
    sunDirection: new THREE.Vector3(0.28, 0.11, -0.95).normalize(),
    cloudTint: new THREE.Color('#c8b0a4'),
    fogColor: new THREE.Color('#3b3746'),
    terrainColor: new THREE.Color('#1e2430'),
    peakColor: new THREE.Color('#3a4254'),
    waterMode: false,
    aurora: false,
    snowIntensity: 0.0,
    fuji: false,
    valleyRidges: false,
    cityGlow: true,
  },
  hnd: {
    topColor: new THREE.Color('#071022'),
    midColor: new THREE.Color('#142a4d'),
    horizonColor: new THREE.Color('#b46b67'),
    groundColor: new THREE.Color('#0b1628'),
    sunColor: new THREE.Color('#e3a28d'),
    sunDirection: new THREE.Vector3(-0.22, 0.1, -0.97).normalize(),
    cloudTint: new THREE.Color('#d2b0aa'),
    fogColor: new THREE.Color('#2d3145'),
    terrainColor: new THREE.Color('#11243f'),
    peakColor: new THREE.Color('#dce8f7'),
    waterMode: true,
    aurora: false,
    snowIntensity: 0.0,
    fuji: true,
    valleyRidges: false,
    cityGlow: true,
  },
  osl: {
    topColor: new THREE.Color('#091524'),
    midColor: new THREE.Color('#1a3952'),
    horizonColor: new THREE.Color('#7ca3b0'),
    groundColor: new THREE.Color('#11202e'),
    sunColor: new THREE.Color('#b8dae6'),
    sunDirection: new THREE.Vector3(0.42, 0.13, -0.89).normalize(),
    cloudTint: new THREE.Color('#b6cedc'),
    fogColor: new THREE.Color('#2b4252'),
    terrainColor: new THREE.Color('#1a2c3d'),
    peakColor: new THREE.Color('#d2e0ed'),
    waterMode: true,
    aurora: false,
    snowIntensity: 0.2,
    fuji: false,
    valleyRidges: true,
    cityGlow: false,
  },
  kef: {
    topColor: new THREE.Color('#040a16'),
    midColor: new THREE.Color('#0d2236'),
    horizonColor: new THREE.Color('#2a6c6d'),
    groundColor: new THREE.Color('#0b1724'),
    sunColor: new THREE.Color('#6ee7b7'),
    sunDirection: new THREE.Vector3(-0.15, 0.24, -0.95).normalize(),
    cloudTint: new THREE.Color('#7ba8be'),
    fogColor: new THREE.Color('#16333d'),
    terrainColor: new THREE.Color('#1a3040'),
    peakColor: new THREE.Color('#d0e4f2'),
    waterMode: true,
    aurora: true,
    snowIntensity: 0.9,
    fuji: false,
    valleyRidges: false,
    cityGlow: false,
  },
  pbh: {
    topColor: new THREE.Color('#0c1c3a'),
    midColor: new THREE.Color('#224773'),
    horizonColor: new THREE.Color('#c29467'),
    groundColor: new THREE.Color('#20222a'),
    sunColor: new THREE.Color('#e8caa0'),
    sunDirection: new THREE.Vector3(0.2, 0.2, -0.95).normalize(),
    cloudTint: new THREE.Color('#d9ccb8'),
    fogColor: new THREE.Color('#4a5464'),
    terrainColor: new THREE.Color('#2d3747'),
    peakColor: new THREE.Color('#e2e8f0'),
    waterMode: false,
    aurora: false,
    snowIntensity: 0.25,
    fuji: false,
    valleyRidges: true,
    cityGlow: false,
  },
};

interface TrafficPlaneInstance {
  group: THREE.Group;
  strobeSprite: THREE.Sprite;
  active: boolean;
  clearing: boolean;
  clearElapsed: number;
  clearDir: number; // -1 left, +1 right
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

export class WorldEnvironment {
  public readonly root = new THREE.Group();
  private readonly bankGroup = new THREE.Group();

  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly skyUniforms: {
    uSkyMap: { value: THREE.Texture };
    uSkyPhotoMix: { value: number };
    uSkyTint: { value: THREE.Color };
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uEmergencyTint: { value: number };
    uTime: { value: number };
    uSunDiskAmp: { value: number };
    uFastMode: { value: number };
  };
  private readonly skyCaptureScene: THREE.Scene;
  private readonly skyCaptureMesh: THREE.Mesh;

  private readonly groundMat: THREE.ShaderMaterial;
  private readonly groundUniforms: {
    uTerrainMap: { value: THREE.Texture };
    uFogColor: { value: THREE.Color };
    uTintColor: { value: THREE.Color };
    uUvScroll: { value: number };
  };
  private currentTerrainScenarioId = '';
  private useAuroraSky = false;
  private readonly targetSkyTint = new THREE.Color('#ffffff');
  private readonly ridgeGroup = new THREE.Group();
  private readonly ridgeMaterials: THREE.ShaderMaterial[] = [];
  private readonly fujiGroup = new THREE.Group();
  private readonly auroraGroup = new THREE.Group();
  private readonly auroraMaterials: THREE.ShaderMaterial[] = [];
  private readonly cityLightsGroup = new THREE.Group();
  private readonly skylineMat: THREE.MeshStandardMaterial;

  private readonly runwayGroup = new THREE.Group();
  private readonly rabbitSprites: THREE.Sprite[] = [];
  private readonly papiSprites: THREE.Sprite[] = [];
  private atcBeaconSprite: THREE.Sprite | null = null;
  private atcRadarPivot: THREE.Group | null = null;
  private readonly atcRedBeacons: THREE.Sprite[] = [];

  private readonly clouds: CloudInstance[] = [];
  private readonly cloudMaterials: THREE.SpriteMaterial[] = [];

  private readonly trafficPool: TrafficPlaneInstance[] = [];
  private lastTrafficKey = '';

  // Weather / wind / snow particles
  private readonly weatherPoints: THREE.Points;
  private readonly weatherGeo: THREE.BufferGeometry;
  private readonly weatherMat: THREE.PointsMaterial;
  private readonly weatherPositions: Float32Array;
  private readonly weatherCount = 180;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Target animated values
  private targetAtmosphere: AirportAtmosphere = ATMOSPHERES.yul;
  private targetAxis = 0;
  private currentBankRad = 0;
  private targetRunwayZ = -56;
  private targetRunwayY = -6.8;
  private currentRunwayZ = -56;
  private currentRunwayY = -6.8;
  private targetPitchRad = 0.015;
  private currentPitchRad = 0.015;
  private flightSpeed = 1.0;
  private currentWind = 0;
  private isIceMode = false;
  private isCrashed = false;
  private isWon = false;
  private externalView = false;
  private emergencyTint = 0;

  constructor(private readonly textures: CockpitTextureBank) {
    this.root.add(this.bankGroup);

    // 1. Photographic 360-Degree Panoramic Sky Dome (blends real backlit dusk/aurora sky photo + subtle airport mood grade & horizon haze!)
    const initialAtmo = ATMOSPHERES.yul;
    this.skyUniforms = {
      uSkyMap: { value: this.textures.skyDuskPanoramaMap },
      uSkyPhotoMix: { value: this.textures.skyDuskLoaded ? 1.0 : 0.0 },
      uSkyTint: { value: new THREE.Color('#fff5ea') },
      uTopColor: { value: initialAtmo.topColor.clone() },
      uMidColor: { value: initialAtmo.midColor.clone() },
      uHorizonColor: { value: initialAtmo.horizonColor.clone() },
      uFogColor: { value: initialAtmo.fogColor.clone() },
      uGroundColor: { value: initialAtmo.groundColor.clone() },
      uSunColor: { value: initialAtmo.sunColor.clone() },
      uSunDir: { value: initialAtmo.sunDirection.clone() },
      uEmergencyTint: { value: 0 },
      uTime: { value: 0 },
      uSunDiskAmp: { value: 1.0 },
      uFastMode: { value: 0.0 },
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
          uniform sampler2D uSkyMap;
          uniform float uSkyPhotoMix;
          uniform vec3 uSkyTint;
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uFogColor;
          uniform vec3 uGroundColor;
          uniform vec3 uSunColor;
          uniform vec3 uSunDir;
          uniform float uEmergencyTint;
          uniform float uTime;
          uniform float uSunDiskAmp;
          uniform float uFastMode;
          varying vec3 vWorldDir;

          void main() {
            vec3 dir = normalize(vWorldDir);
            vec3 sunDir = normalize(uSunDir);
            float h = dir.y;
            float sunDot = max(dot(dir, sunDir), 0.0);

            // Smooth procedural fallback sky gradient (used only for ~100ms before JPEG panorama decodes)
            vec3 procCol;
            if (h >= 0.0) {
              float t1 = smoothstep(0.0, 0.22, h);
              float t2 = smoothstep(0.16, 0.72, h);
              procCol = mix(uHorizonColor, uMidColor, t1);
              procCol = mix(procCol, uTopColor, t2);
            } else {
              float tg = smoothstep(0.0, -0.24, h);
              procCol = mix(uFogColor, uGroundColor, tg);
            }

            // Photographic 360-degree panoramic twilight / arctic aurora sky mapping
            // Center hero sunlit horizon (u≈0.42) & hero aurora (u≈0.38) dead-ahead out the windshield (-Z), wrap seam behind (+Z)!
            float az = atan(dir.x, -dir.z) / 6.28318530718 + 0.42;
            float panoU = fract(az + uTime * 0.00055);
            // Map upper hemisphere smoothly [0..0.78] -> [0.03..0.98] so glowing horizon sits flush at h=0!
            float panoV = clamp(pow(max(h, 0.0), 0.72) * 0.94 + 0.03, 0.02, 0.98);
            vec3 photoSample = texture2D(uSkyMap, vec2(panoU, panoV)).rgb * uSkyTint;

            // Blend lower hemisphere seamlessly below horizon into aerial fog & ground tone (ZERO hard equator seam!)
            vec3 horizonEdge = texture2D(uSkyMap, vec2(panoU, 0.04)).rgb * uSkyTint;
            vec3 lowerPhoto = mix(mix(horizonEdge, uFogColor, 0.55), uGroundColor, smoothstep(0.0, -0.22, h));
            vec3 photoCol = mix(lowerPhoto, photoSample, smoothstep(-0.04, 0.06, h));

            vec3 col = mix(procCol, photoCol, clamp(uSkyPhotoMix, 0.0, 1.0));

            // Restrained realistic atmospheric Mie solar scatter (NO giant cartoon yellow sun ball!)
            float s2 = sunDot * sunDot;
            float s4 = s2 * s2;
            float s16 = s4 * s4 * s4 * s4;
            float s64 = s16 * s16 * s16 * s16;
            float horizonBand = exp(-abs(h) * 12.0);
            col += uSunColor * horizonBand * (0.06 + 0.14 * s4) * uSunDiskAmp;
            col += uSunColor * (s16 * 0.11 + s64 * 0.24) * smoothstep(-0.02, 0.08, h) * uSunDiskAmp;

            // Soft exponential horizon mist seamlessly unifying sky dome, skyline & satellite ground
            float mistBand = exp(-abs(h) * 16.0);
            col = mix(col, uFogColor, mistBand * 0.36);

            // Subtle emergency crimson atmospheric wash on crash
            col = mix(col, vec3(0.42, 0.04, 0.03), clamp(uEmergencyTint, 0.0, 0.6));

            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );

    const skyGeo = this.trackGeo(new THREE.SphereGeometry(300, 32, 24));
    const skyMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    // Render AFTER opaque cockpit meshes (renderOrder 0) so GPU Early-Z rejects ~70% of hidden sky pixels!
    skyMesh.renderOrder = 2;
    this.bankGroup.add(skyMesh);

    // Lightweight offscreen sky-only scene for real photographic PMREM IBL reflections!
    this.skyCaptureScene = new THREE.Scene();
    this.skyCaptureMesh = new THREE.Mesh(skyGeo, this.skyMaterial);
    this.skyCaptureScene.add(this.skyCaptureMesh);

    // 2. Photorealistic Top-Down Aerial Satellite Ground Plane (aerial-city-dusk.jpg / aerial-alpine-dusk.jpg + smooth radial mist!)
    this.currentTerrainScenarioId = 'yul';
    this.groundUniforms = {
      uTerrainMap: { value: this.textures.getAerialTerrainTexture('yul') },
      uFogColor: { value: initialAtmo.fogColor.clone() },
      uTintColor: { value: new THREE.Color('#c8d0dc') },
      uUvScroll: { value: 0 },
    };
    this.groundMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: this.groundUniforms,
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uTerrainMap;
          uniform vec3 uFogColor;
          uniform vec3 uTintColor;
          uniform float uUvScroll;
          varying vec2 vUv;
          varying vec3 vWorldPos;
          void main() {
            // World-scale low-repeat aerial photography (~192 world units per tile -> ZERO tiny checkerboard!)
            // +uUvScroll on (-vWorldPos.z): as uUvScroll increases, ground rushes FROM ahead (-Z) TO behind (+Z) = FORWARD FLIGHT!
            vec2 groundUv = vec2(vWorldPos.x * 0.0052 + 0.5, (-vWorldPos.z) * 0.0052 + uUvScroll);
            vec3 tex = texture2D(uTerrainMap, groundUv).rgb * uTintColor;

            // Smooth radial aerial perspective dissolving seamlessly into sky horizon fog (ZERO hard horizon edge!)
            float dist = length(vWorldPos.xz);
            float fogT = smoothstep(32.0, 152.0, dist);
            vec3 col = mix(tex, uFogColor, fogT);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      })
    );
    const groundGeo = this.trackGeo(new THREE.PlaneGeometry(460, 460));
    const groundMesh = new THREE.Mesh(groundGeo, this.groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.set(0, -14.5, -105);
    this.bankGroup.add(groundMesh);

    this.skylineMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b8c4d4',
        map: this.textures.skylineFacadeMap,
        emissive: '#ffd89a',
        emissiveMap: this.textures.skylineFacadeMap,
        emissiveIntensity: 0.42,
        roughness: 0.44,
        metalness: 0.48,
      })
    );

    // 3. Organic Multi-Layer Mountain Silhouette Ridges (visible ONLY on OSL / PBH)
    this.buildRidges(initialAtmo);
    this.ridgeGroup.visible = initialAtmo.valleyRidges;
    this.bankGroup.add(this.ridgeGroup);

    // 4. Distant Mt. Fuji Silhouette (for Tokyo Haneda HND)
    this.buildFuji();
    this.bankGroup.add(this.fujiGroup);

    // 5. Animated Aurora Borealis Curtains (for Reykjavik KEF)
    this.buildAurora();
    this.bankGroup.add(this.auroraGroup);

    // 6. Distant City Lights Clusters (YUL, LHR, HND)
    this.buildCityLights();
    this.bankGroup.add(this.cityLightsGroup);

    // 7. 3D Illuminated Runway & Approach Lights
    this.buildRunway();
    this.bankGroup.add(this.runwayGroup);

    // 8. Multi-layer Streaming Clouds
    this.buildClouds();

    // 9. Pooled 3D Traffic Aircraft Models
    this.buildTrafficPool();

    // 10. Weather / Wind / Snow Particle Streaks
    this.weatherPositions = new Float32Array(this.weatherCount * 3);
    for (let i = 0; i < this.weatherCount; i++) {
      this.weatherPositions[i * 3] = (Math.random() - 0.5) * 32;
      this.weatherPositions[i * 3 + 1] = -2 + Math.random() * 14;
      this.weatherPositions[i * 3 + 2] = -4 - Math.random() * 65;
    }
    this.weatherGeo = this.trackGeo(new THREE.BufferGeometry());
    this.weatherGeo.setAttribute('position', new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherMat = this.trackMat(
      new THREE.PointsMaterial({
        color: '#e0f2fe',
        size: 0.16,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.weatherPoints = new THREE.Points(this.weatherGeo, this.weatherMat);
    this.bankGroup.add(this.weatherPoints);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildRidges(initialAtmo: AirportAtmosphere): void {
    // 3 staggered depth layers of sculpted organic mountain range silhouettes flanking the approach valley
    const layers = [
      { z: -96, width: 220, maxH: 23, valleyHalfW: 26, seed: 1.1, haze: 0.22 },
      { z: -134, width: 280, maxH: 31, valleyHalfW: 20, seed: 2.7, haze: 0.44 },
      { z: -172, width: 340, maxH: 38, valleyHalfW: 11, seed: 4.3, haze: 0.66 },
    ];

    const fbm1d = (x: number, seed: number): number => {
      let sum = 0;
      let amp = 0.52;
      let freq = 0.022;
      for (let o = 0; o < 5; o++) {
        const wave = Math.sin(x * freq + seed * (o + 1) * 1.93) * 0.6 + Math.cos(x * freq * 1.63 - seed * 0.7) * 0.4;
        // Ridged multifractal peak shaping for authentic alpine crags
        const ridge = 1.0 - Math.abs(wave);
        sum += ridge * ridge * amp;
        freq *= 2.08;
        amp *= 0.48;
      }
      return sum;
    };

    for (const layer of layers) {
      const segX = 140;
      const segY = 10;
      const geo = this.trackGeo(new THREE.PlaneGeometry(layer.width, layer.maxH, segX, segY));
      const pos = geo.attributes.position as THREE.BufferAttribute;

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        // Normalize vertical coordinate: 0 at bottom base, 1 at top ridge crest
        const yNorm = (vy + layer.maxH * 0.5) / layer.maxH;

        // Carve an open central valley glide-slope corridor for the runway approach
        const distCenter = Math.abs(vx);
        const valleyMask = THREE.MathUtils.smoothstep(distCenter, layer.valleyHalfW * 0.45, layer.valleyHalfW * 1.9);
        const edgeFade = 1.0 - THREE.MathUtils.smoothstep(distCenter, layer.width * 0.36, layer.width * 0.5);
        const ridgeProfile = (0.28 + fbm1d(vx, layer.seed) * 0.88) * (0.14 + 0.86 * valleyMask) * edgeFade;

        const targetY = -14.8 + yNorm * ridgeProfile * layer.maxH;
        // Subtle 3D depth undulation so ridges feel sculptural, never flat cardboard
        const targetZ = Math.sin(vx * 0.035 + layer.seed) * 6.5 * yNorm;
        pos.setXYZ(i, vx, targetY, targetZ);
      }
      geo.computeVertexNormals();

      const mat = this.trackMat(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: true,
          uniforms: {
            uBaseColor: { value: initialAtmo.terrainColor.clone() },
            uPeakColor: { value: initialAtmo.peakColor.clone() },
            uHazeColor: { value: initialAtmo.horizonColor.clone() },
            uSunColor: { value: initialAtmo.sunColor.clone() },
            uSunDir: { value: initialAtmo.sunDirection.clone() },
            uHazeAmt: { value: layer.haze },
          },
          vertexShader: `
            varying vec3 vNormalW;
            varying vec2 vUv;
            varying float vWorldY;
            void main() {
              vUv = uv;
              vec4 worldPos = modelMatrix * vec4(position, 1.0);
              vWorldY = worldPos.y;
              vNormalW = normalize(mat3(modelMatrix) * normal);
              gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
          `,
          fragmentShader: `
            uniform vec3 uBaseColor;
            uniform vec3 uPeakColor;
            uniform vec3 uHazeColor;
            uniform vec3 uSunColor;
            uniform vec3 uSunDir;
            uniform float uHazeAmt;
            varying vec3 vNormalW;
            varying vec2 vUv;
            varying float vWorldY;

            void main() {
              float elev = clamp((vWorldY + 14.5) / 28.0, 0.0, 1.0);
              float sunLit = clamp(dot(normalize(vNormalW), normalize(uSunDir)) * 0.65 + 0.45, 0.22, 1.0);

              // Organic alpine snowline transitioning smoothly near upper ridge crests
              float snowLine = smoothstep(0.54, 0.84, elev + (vUv.y - 0.5) * 0.25);
              vec3 rockCol = uBaseColor * (0.65 + 0.55 * sunLit);
              vec3 snowCol = mix(uPeakColor, uSunColor, 0.24) * (0.78 + 0.32 * sunLit);
              vec3 col = mix(rockCol, snowCol, snowLine);

              // Mist/valley haze blending smoothly toward horizon
              float valleyFog = smoothstep(0.38, 0.0, vUv.y) * 0.45;
              col = mix(col, uHazeColor, clamp(uHazeAmt + valleyFog, 0.0, 0.86));

              // Soft alpha feather at lateral ends so ranges vanish cleanly into horizon
              float sideAlpha = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
              gl_FragColor = vec4(col, sideAlpha);
            }
          `,
        })
      );

      this.ridgeMaterials.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, 0, layer.z);
      this.ridgeGroup.add(mesh);
    }
  }

  private buildFuji(): void {
    // Authentic graceful concave volcanic slope silhouette of Mt. Fuji using smooth LatheGeometry
    const points: THREE.Vector2[] = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = base, 1 = summit caldera
      const radius = 5.6 + Math.pow(1 - t, 1.65) * 44.0;
      const y = t * 23.5;
      points.push(new THREE.Vector2(radius, y));
    }
    const fujiGeo = this.trackGeo(new THREE.LatheGeometry(points, 48));
    const fujiMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uBaseColor: { value: new THREE.Color('#132342') },
          uSnowColor: { value: new THREE.Color('#f1f5f9') },
          uHazeColor: { value: new THREE.Color('#e07c74') },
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
          uniform vec3 uBaseColor;
          uniform vec3 uSnowColor;
          uniform vec3 uHazeColor;
          varying float vY;
          varying vec3 vPos;
          void main() {
            float angle = atan(vPos.z, vPos.x);
            float snowEdge = 15.6 + sin(angle * 7.0) * 1.15 + cos(angle * 13.0) * 0.55;
            float snow = smoothstep(snowEdge - 1.2, snowEdge + 1.4, vY);
            vec3 col = mix(uBaseColor, uSnowColor * vec3(1.0, 0.94, 0.92), snow);
            float baseHaze = smoothstep(9.0, 0.0, vY) * 0.55;
            col = mix(col, uHazeColor, 0.26 + baseHaze);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );

    const fujiMesh = new THREE.Mesh(fujiGeo, fujiMat);
    this.fujiGroup.add(fujiMesh);
    this.fujiGroup.position.set(-48, -14.2, -162);
    this.fujiGroup.visible = false;
  }

  private buildAurora(): void {
    const ribbonGeo = this.trackGeo(new THREE.PlaneGeometry(140, 26, 48, 8));
    for (let i = 0; i < 2; i++) {
      const mat = this.trackMat(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: { value: 0 },
            uOffset: { value: i * 2.4 },
            uColorA: { value: new THREE.Color(i === 0 ? '#10b981' : '#06b6d4') },
            uColorB: { value: new THREE.Color(i === 0 ? '#38bdf8' : '#a855f7') },
          },
          vertexShader: `
            uniform float uTime;
            uniform float uOffset;
            varying vec2 vUv;
            void main() {
              vUv = uv;
              vec3 pos = position;
              pos.z += sin(pos.x * 0.06 + uTime * 0.6 + uOffset) * 7.0;
              pos.y += cos(pos.x * 0.04 - uTime * 0.45 + uOffset) * 2.6;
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
              float horizFade = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
              float streaks = 0.55 + 0.45 * sin(vUv.x * 38.0 + uTime * 0.8 + uOffset);
              float alpha = vertFade * vertFade * horizFade * streaks * 0.42;
              vec3 col = mix(uColorA, uColorB, vUv.y);
              gl_FragColor = vec4(col, alpha);
            }
          `,
        })
      );
      this.auroraMaterials.push(mat);
      const mesh = new THREE.Mesh(ribbonGeo, mat);
      mesh.position.set(i === 0 ? -12 : 16, 22 + i * 7, -118 - i * 16);
      mesh.rotation.y = i === 0 ? 0.12 : -0.14;
      this.auroraGroup.add(mesh);
    }
    this.auroraGroup.visible = false;
  }

  private buildCityLights(): void {
    // 1. Distant Realistic Metropolitan Skyline (FAR back toward horizon z = -152..-240, slender proportions,
    //    AND dedicated dark matte concrete roof material so ZERO office windows EVER appear on flat building roofs!)
    const towerCount = 84;
    const towerGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const darkRoofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#141922',
        roughness: 0.92,
        metalness: 0.12,
      })
    );
    const towerMaterials = [
      this.skylineMat, // +X
      this.skylineMat, // -X
      darkRoofMat, // +Y (roof — NO windows!)
      darkRoofMat, // -Y
      this.skylineMat, // +Z
      this.skylineMat, // -Z
    ];
    const skylineInst = new THREE.InstancedMesh(towerGeo, towerMaterials, towerCount);

    let seed = 9001;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const dummy = new THREE.Object3D();
    for (let i = 0; i < towerCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      // Push downtown skyline FAR onto distant left/right flanks — NEVER blocking the runway centerline, well inside r=300 sky dome!
      const clusterX = side * (46 + rand() * 82);
      const clusterZ = -138 - rand() * 64;
      // Slender realistic skyscraper footprints (no giant Godzilla cubes!)
      const w = 1.6 + rand() * 2.6;
      const d = 1.6 + rand() * 2.6;
      const h = 4.2 + Math.pow(rand(), 1.6) * 16.0;
      dummy.position.set(clusterX, -14.5 + h * 0.5, clusterZ);
      dummy.scale.set(w, h, d);
      dummy.rotation.y = (rand() - 0.5) * 0.3;
      dummy.updateMatrix();
      skylineInst.setMatrixAt(i, dummy.matrix);
    }
    skylineInst.instanceMatrix.needsUpdate = true;
    this.cityLightsGroup.add(skylineInst);

    // 2. Distant Warm Horizon City Glow Clusters (far back matching distant skyline)
    const count = 140;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const warmA = new THREE.Color('#fde68a');
    const warmB = new THREE.Color('#fb923c');
    const cool = new THREE.Color('#bae6fd');

    for (let i = 0; i < count; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const cluster = Math.floor(rand() * 5);
      const baseX = side * (42 + cluster * 18);
      const baseZ = -135 - (cluster % 3) * 32;
      positions[i * 3] = baseX + (rand() - 0.5) * 26;
      positions[i * 3 + 1] = -13.6 + rand() * 3.2;
      positions[i * 3 + 2] = baseZ + (rand() - 0.5) * 28;

      const c = rand() > 0.78 ? cool : rand() > 0.4 ? warmA : warmB;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = this.trackMat(
      new THREE.PointsMaterial({
        size: 0.95,
        vertexColors: true,
        map: this.textures.glowSpriteMap,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.cityLightsGroup.add(new THREE.Points(geo, mat));
  }

  private buildRunway(): void {
    // Coherent True-Scale Airport Airfield Perimeter Footprint (66 wide x 178 long, covering z = +57..-121!)
    // Completely encloses runway, taxiway, terminal ramp, hangars AND approach light corridor so NO city river/road cuts underneath!
    const fieldGeo = this.trackGeo(new THREE.PlaneGeometry(66, 178));
    const fieldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#171f27',
        map: this.textures.airportConcreteMap,
        alphaMap: this.textures.apronAlphaMap,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        roughness: 0.86,
        metalness: 0.06,
      })
    );
    const fieldPad = new THREE.Mesh(fieldGeo, fieldMat);
    fieldPad.rotation.x = -Math.PI / 2;
    fieldPad.position.set(3.0, -0.08, -32);
    this.runwayGroup.add(fieldPad);

    // Inner Paved Airport Concrete Apron & Ramp surrounding Runway & Terminal
    const apronGeo = this.trackGeo(new THREE.PlaneGeometry(34, 126));
    const apronMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#242c38',
        map: this.textures.airportConcreteMap,
        bumpMap: this.textures.runwayBump,
        bumpScale: 0.025,
        alphaMap: this.textures.apronAlphaMap,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        roughness: 0.68,
        metalness: 0.14,
      })
    );
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(4.0, -0.05, -42);
    this.runwayGroup.add(apron);

    // Authentic Long Airliner International Runway (6.8 wide x 106 long = 15.6:1 true proportion!)
    const rwyGeo = this.trackGeo(new THREE.PlaneGeometry(6.8, 106));
    const rwyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.runwayMap,
        bumpMap: this.textures.runwayBump,
        bumpScale: 0.055,
        roughness: 0.78,
        metalness: 0.08,
      })
    );
    const rwy = new THREE.Mesh(rwyGeo, rwyMat);
    rwy.rotation.x = -Math.PI / 2;
    rwy.position.set(0, 0, -44);
    this.runwayGroup.add(rwy);

    const makeLightSprite = (color: string, scale: number, hdrBoost = 2.1): THREE.Sprite => {
      const c = new THREE.Color(color).multiplyScalar(hdrBoost);
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSpriteMap,
          color: c,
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

    // Runway Edge Lights (20 pairs spanning the full 106-unit long runway!)
    for (let i = 0; i < 20; i++) {
      const z = 8 - i * 5.4;
      const color = i >= 16 ? '#fbbf24' : '#fff7ed';
      const left = makeLightSprite(color, 0.88);
      left.position.set(-3.6, 0.22, z);
      const right = makeLightSprite(color, 0.88);
      right.position.set(3.6, 0.22, z);
      this.runwayGroup.add(left, right);
    }

    // Green Threshold Lights across near edge (z = +9.0)
    for (let i = -3; i <= 3; i++) {
      const sp = makeLightSprite('#22c55e', 0.98);
      sp.position.set(i * 1.0, 0.24, 9.0);
      this.runwayGroup.add(sp);
    }

    // Centerline lights along full 106-unit length
    for (let i = 0; i < 16; i++) {
      const sp = makeLightSprite('#e0f2fe', 0.62);
      sp.position.set(0, 0.16, 6 - i * 6.4);
      this.runwayGroup.add(sp);
    }

    // Approach Lead-in Rabbit Strobes ahead of threshold (i=0 at z=+33 -> i=5 at z=+13 -> chases INTO threshold -Z!)
    for (let i = 0; i < 6; i++) {
      const z = 33 - i * 4.0;
      const strobe = makeLightSprite('#ffffff', 1.25);
      strobe.position.set(0, 0.3, z);
      this.rabbitSprites.push(strobe);
      this.runwayGroup.add(strobe);

      if (i === 4 || i === 5) {
        const lBar = makeLightSprite('#ef4444', 0.95);
        lBar.position.set(-2.3, 0.3, z);
        const rBar = makeLightSprite('#ef4444', 0.95);
        rBar.position.set(2.3, 0.3, z);
        this.runwayGroup.add(lBar, rBar);
      }
    }

    // 4-Bulb PAPI Glide Slope Lights on left side of touchdown zone
    for (let i = 0; i < 4; i++) {
      const papi = makeLightSprite(i < 2 ? '#ffffff' : '#ef4444', 1.15);
      papi.position.set(-5.2 - i * 0.85, 0.4, 1.5);
      this.papiSprites.push(papi);
      this.runwayGroup.add(papi);
    }

    // 3D True-Scale Airport Complex (Slender ATC Tower, Low-Profile Terminal + Jetbridges, True-Scale Hangars & Taxiways)
    this.buildAirportComplex(makeLightSprite);

    this.runwayGroup.position.set(0, this.currentRunwayY, this.currentRunwayZ);
  }

  private buildAirportComplex(
    makeLightSprite: (color: string, scale: number, hdrBoost?: number) => THREE.Sprite
  ): void {
    const concreteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#6b7788',
        map: this.textures.airportConcreteMap,
        roughness: 0.76,
        metalness: 0.16,
      })
    );
    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#252f3d',
        roughness: 0.62,
        metalness: 0.36,
      })
    );
    const warmWindowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#253042',
        map: this.textures.skylineFacadeMap,
        emissive: '#fbbf24',
        emissiveMap: this.textures.skylineFacadeMap,
        emissiveIntensity: 0.56,
        roughness: 0.18,
        metalness: 0.72,
      })
    );
    const cabGlassMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#0a1929',
        emissive: '#1e3a5f',
        emissiveIntensity: 0.22,
        roughness: 0.08,
        metalness: 0.88,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.62,
      })
    );
    const cabInteriorGlowMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#fbbf24' }));
    const hangarInteriorMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#f59e0b' }));
    const floodPoolMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.glowSpriteMap,
        color: '#fcd34d',
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const taxiwayMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1d2532',
        map: this.textures.airportConcreteMap,
        alphaMap: this.textures.apronAlphaMap,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        roughness: 0.58,
        metalness: 0.16,
      })
    );

    // 1. Parallel Taxiway & 4 High-Speed Angled Turnoff Fillets linking Runway cleanly to Terminal Apron
    const taxiStrip = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(3.4, 102)), taxiwayMat);
    taxiStrip.rotation.x = -Math.PI / 2;
    taxiStrip.position.set(8.2, -0.02, -43);
    this.runwayGroup.add(taxiStrip);

    const turnoffGeo = this.trackGeo(new THREE.PlaneGeometry(2.2, 8.2));
    for (const tz of [-6, -32, -58, -84]) {
      const turnoff = new THREE.Mesh(turnoffGeo, taxiwayMat);
      turnoff.rotation.x = -Math.PI / 2;
      turnoff.rotation.z = -0.62;
      turnoff.position.set(4.3, -0.015, tz);
      this.runwayGroup.add(turnoff);
    }

    // Instanced Blue Taxiway Edge Lights
    const taxiLightGeo = this.trackGeo(new THREE.SphereGeometry(0.12, 6, 6));
    const taxiLightMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
    const taxiLights = new THREE.InstancedMesh(taxiLightGeo, taxiLightMat, 28);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 14; i++) {
      const tz = 4 - i * 7.2;
      dummy.position.set(6.55, 0.12, tz);
      dummy.updateMatrix();
      taxiLights.setMatrixAt(i * 2, dummy.matrix);
      dummy.position.set(9.85, 0.12, tz);
      dummy.updateMatrix();
      taxiLights.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    taxiLights.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(taxiLights);

    // 2. Slender True-Scale Multi-Tier ATC Tower (height ~7.6, clean proportions against 6.8-wide runway!)
    const tower = new THREE.Group();
    tower.position.set(13.2, 0, -24);
    const plinth = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.1, 1.32, 0.9, 8)), concreteMat);
    plinth.position.y = 0.45;
    const shaft = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.62, 0.96, 4.6, 8)), concreteMat);
    shaft.position.y = 3.1;
    const collar = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.38, 0.78, 0.55, 8)), roofMat);
    collar.position.y = 5.45;
    const catwalk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.62, 1.58, 0.1, 8)), roofMat);
    catwalk.position.y = 5.75;

    const innerConsoleCore = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.86, 0.96, 0.56, 8)),
      cabInteriorGlowMat
    );
    innerConsoleCore.position.y = 6.08;
    const cab = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.52, 1.24, 0.96, 8)), cabGlassMat);
    cab.position.y = 6.26;

    const mullionGeo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.98, 0.06));
    for (let m = 0; m < 8; m++) {
      const ang = (m / 8) * Math.PI * 2;
      const mul = new THREE.Mesh(mullionGeo, roofMat);
      mul.position.set(Math.cos(ang) * 1.36, 6.26, Math.sin(ang) * 1.36);
      mul.rotation.y = -ang;
      mul.rotation.z = -0.26;
      tower.add(mul);
    }

    const capRoof = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(1.74, 1.56, 0.24, 8)), roofMat);
    capRoof.position.y = 6.84;
    const equipmentPenthouse = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.75, 0.82, 0.36, 8)),
      concreteMat
    );
    equipmentPenthouse.position.y = 7.12;

    const radarPivot = new THREE.Group();
    radarPivot.position.set(0, 7.52, 0);
    const radarPedestal = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.11, 0.15, 0.36, 8)),
      roofMat
    );
    radarPedestal.position.y = -0.1;
    const radarDish = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.48, 0.28, 0.1)), concreteMat);
    radarDish.position.set(0, 0.1, 0);
    const radarBar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.58, 0.06, 0.16)), roofMat);
    radarBar.position.set(0, 0.26, 0);
    radarPivot.add(radarPedestal, radarDish, radarBar);
    this.atcRadarPivot = radarPivot;

    const beacon = makeLightSprite('#4ade80', 1.25, 2.2);
    beacon.position.y = 8.15;
    this.atcBeaconSprite = beacon;

    for (const rx of [-1.35, 1.35]) {
      const redOb = makeLightSprite('#ef4444', 0.68, 2.0);
      redOb.position.set(rx, 7.15, 0);
      this.atcRedBeacons.push(redOb);
      tower.add(redOb);
    }

    tower.add(plinth, shaft, collar, catwalk, innerConsoleCore, cab, capRoof, equipmentPenthouse, radarPivot, beacon);
    this.runwayGroup.add(tower);

    // 3. Sleek Low-Profile Glass-and-Steel International Terminal + 4 Jetbridge Piers (right ramp)
    const termBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.8, 2.2, 34)), concreteMat);
    termBody.position.set(18.6, 1.1, -46);
    const termRoof = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.8, 0.32, 35.2)), roofMat);
    termRoof.position.set(18.6, 2.34, -46);
    const termGlass = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.95, 0.85, 32.4)), warmWindowMat);
    termGlass.position.set(18.6, 1.32, -46);
    const termPool = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(11, 34)), floodPoolMat);
    termPool.rotation.x = -Math.PI / 2;
    termPool.position.set(13.2, 0.02, -46);
    this.runwayGroup.add(termBody, termRoof, termGlass, termPool);

    const bridgeGeo = this.trackGeo(new THREE.BoxGeometry(3.4, 0.45, 0.65));
    for (const bz of [-34, -42, -50, -58]) {
      const bridge = new THREE.Mesh(bridgeGeo, concreteMat);
      bridge.position.set(13.8, 1.15, bz);
      this.runwayGroup.add(bridge);
    }

    // 4. True-Scale Low-Profile Twin Maintenance Hangars (height ~2.95, clean aluminum cladding — NO dark monoliths!)
    const hangarBodyGeo = this.trackGeo(new THREE.BoxGeometry(5.2, 1.65, 7.2));
    const hangarRoofGeo = this.trackGeo(new THREE.CylinderGeometry(2.6, 2.6, 7.2, 14, 1, false, 0, Math.PI));
    const hangarFrameGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 1.35, 5.2));
    const hangarBayGlowGeo = this.trackGeo(new THREE.PlaneGeometry(4.6, 1.12));
    const hangarLouverGeo = this.trackGeo(new THREE.BoxGeometry(0.15, 0.38, 4.9));
    const hangarPoolGeo = this.trackGeo(new THREE.PlaneGeometry(7.6, 6.8));
    for (const hz of [-22, -36]) {
      const hBody = new THREE.Mesh(hangarBodyGeo, concreteMat);
      hBody.position.set(-12.6, 0.825, hz);
      const hRoof = new THREE.Mesh(hangarRoofGeo, roofMat);
      hRoof.rotation.x = Math.PI / 2;
      hRoof.rotation.z = Math.PI / 2;
      hRoof.scale.set(0.55, 1, 1);
      hRoof.position.set(-12.6, 1.65, hz);
      const hFrame = new THREE.Mesh(hangarFrameGeo, roofMat);
      hFrame.position.set(-9.98, 0.72, hz);
      const hDoor = new THREE.Mesh(hangarBayGlowGeo, hangarInteriorMat);
      hDoor.rotation.y = Math.PI / 2;
      hDoor.position.set(-9.86, 0.6, hz);
      const hLouver = new THREE.Mesh(hangarLouverGeo, roofMat);
      hLouver.position.set(-9.82, 1.24, hz);
      const hPool = new THREE.Mesh(hangarPoolGeo, floodPoolMat);
      hPool.rotation.x = -Math.PI / 2;
      hPool.position.set(-8.0, 0.02, hz);
      const hObst = makeLightSprite('#ef4444', 0.62, 1.9);
      hObst.position.set(-12.6, 3.18, hz);
      this.atcRedBeacons.push(hObst);
      this.runwayGroup.add(hBody, hRoof, hFrame, hDoor, hLouver, hPool, hObst);
    }

    // 5. ALSF-2 Approach Light Gantries (Instanced steel T-bars over the clean airfield approach pad)
    const gantryGeo = this.trackGeo(new THREE.BoxGeometry(3.4, 0.14, 0.14));
    const gantryInst = new THREE.InstancedMesh(gantryGeo, roofMat, 6);
    for (let i = 0; i < 6; i++) {
      const gz = 33 - i * 4.0;
      dummy.position.set(0, 0.1, gz);
      dummy.scale.set(i >= 4 ? 1.45 : 0.72, 1, 1);
      dummy.updateMatrix();
      gantryInst.setMatrixAt(i, dummy.matrix);
    }
    gantryInst.instanceMatrix.needsUpdate = true;
    this.runwayGroup.add(gantryInst);
  }

  private buildClouds(): void {
    let seed = 2026;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 22; i++) {
      const isWingWisp = i >= 16;
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.cloudSpriteMap,
          color: '#ffe5d4',
          transparent: true,
          opacity: isWingWisp ? 0.18 + rand() * 0.16 : 0.24 + rand() * 0.28,
          depthWrite: false,
        })
      );
      this.cloudMaterials.push(mat);

      const sprite = new THREE.Sprite(mat);
      const isSide = isWingWisp || rand() > 0.28;
      const sideSign = i % 2 === 0 ? -1 : 1;
      const baseX = isWingWisp
        ? sideSign * (7.5 + rand() * 14)
        : isSide
          ? sideSign * (12 + rand() * 48)
          : (rand() - 0.5) * 38;
      const baseY = isWingWisp ? 0.5 + rand() * 7.5 : -2 + rand() * 24;
      const z = -12 - rand() * 135;
      const scaleW = isWingWisp ? 12 + rand() * 14 : 16 + rand() * 24;
      const scaleH = scaleW * (0.38 + rand() * 0.2);

      sprite.position.set(baseX, baseY, z);
      sprite.scale.set(scaleW, scaleH, 1);
      this.bankGroup.add(sprite);

      this.clouds.push({
        sprite,
        speedMul: isWingWisp ? 1.15 + rand() * 0.5 : 0.65 + rand() * 0.75,
        baseX,
        baseY,
        z,
      });
    }
  }

  private buildTrafficPool(): void {
    const fuseGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 1.75, 10));
    const noseGeo = this.trackGeo(new THREE.ConeGeometry(0.11, 0.42, 10));
    const wingGeo = this.trackGeo(new THREE.BoxGeometry(2.15, 0.04, 0.34));
    const tailHGeo = this.trackGeo(new THREE.BoxGeometry(0.75, 0.035, 0.22));
    const tailVGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.42, 0.34));

    const bodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.35,
        metalness: 0.45,
        emissive: '#334155',
        emissiveIntensity: 0.25,
      })
    );
    const tailAccentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        roughness: 0.4,
        emissive: '#991b1b',
        emissiveIntensity: 0.35,
      })
    );

    const makeNavSprite = (color: string, scale: number) => {
      const c = new THREE.Color(color).multiplyScalar(2.1);
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          map: this.textures.glowSpriteMap,
          color: c,
          transparent: true,
          opacity: 0.96,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
      );
      const sp = new THREE.Sprite(mat);
      sp.scale.set(scale, scale, 1);
      return sp;
    };

    for (let i = 0; i < 10; i++) {
      const group = new THREE.Group();

      const fuselage = new THREE.Mesh(fuseGeo, bodyMat);
      fuselage.rotation.x = Math.PI / 2;
      group.add(fuselage);

      const nose = new THREE.Mesh(noseGeo, bodyMat);
      nose.rotation.x = -Math.PI / 2;
      nose.position.z = -1.08;
      group.add(nose);

      const wings = new THREE.Mesh(wingGeo, bodyMat);
      wings.position.set(0, -0.02, -0.05);
      group.add(wings);

      const tailH = new THREE.Mesh(tailHGeo, bodyMat);
      tailH.position.set(0, 0.04, 0.78);
      group.add(tailH);

      const tailV = new THREE.Mesh(tailVGeo, tailAccentMat);
      tailV.position.set(0, 0.24, 0.74);
      group.add(tailV);

      // Port red / starboard green pinpoint nav lights & crisp anti-collision strobe
      const redNav = makeNavSprite('#ef4444', 0.38);
      redNav.position.set(-1.12, 0, -0.05);
      const greenNav = makeNavSprite('#22c55e', 0.38);
      greenNav.position.set(1.12, 0, -0.05);
      const tailBeacon = makeNavSprite('#ff3b30', 0.52);
      tailBeacon.position.set(0, 0.46, 0.75);
      const landingGlow = makeNavSprite('#fff7ed', 0.36);
      landingGlow.position.set(0, -0.1, 0.92);

      group.add(redNav, greenNav, tailBeacon, landingGlow);
      group.visible = false;
      this.bankGroup.add(group);

      this.trafficPool.push({
        group,
        strobeSprite: tailBeacon,
        active: false,
        clearing: false,
        clearElapsed: 0,
        clearDir: i % 2 === 0 ? -1 : 1,
        targetPos: new THREE.Vector3(0, 2, -25),
        basePhase: i * 1.37,
      });
    }
  }

  public syncState(state: ClientGameState | null, scenario: AirportScenario): void {
    this.targetAtmosphere = ATMOSPHERES[scenario.id] ?? ATMOSPHERES.yul;

    const isLobby = !state || state.phase === 'lobby';
    this.isWon = state?.phase === 'won';
    this.isCrashed = state?.phase === 'lost';
    this.isIceMode = Boolean(scenario.modules.iceBrakes);
    this.currentWind = state?.currentWind ?? (scenario.modules.wind?.[1] ?? 0);

    // Axis tilt target
    this.targetAxis = isLobby ? 0 : state.axis;

    // Swap photographic aerial satellite terrain & panoramic sky map cleanly when airport changes
    if (this.currentTerrainScenarioId !== scenario.id) {
      this.currentTerrainScenarioId = scenario.id;
      this.groundUniforms.uTerrainMap.value = this.textures.getAerialTerrainTexture(scenario.id);
      this.useAuroraSky = scenario.id === 'kef' || scenario.id === 'osl';
      this.skyUniforms.uSkyMap.value = this.useAuroraSky
        ? this.textures.skyAuroraPanoramaMap
        : this.textures.skyDuskPanoramaMap;

      // Subtle per-airport photographic mood grading tint
      const tints: Record<string, string> = {
        yul: '#fff4e8',
        lhr: '#d2dfee',
        hnd: '#c4d8f5',
        osl: '#cde4f5',
        kef: '#e4fff6',
        pbh: '#ffe9d2',
      };
      this.targetSkyTint.set(tints[scenario.id] ?? '#ffffff');
    }

    // Scenic elements toggle per airport (ridges ONLY on mountain/fjord airports OSL & PBH)
    this.fujiGroup.visible = this.targetAtmosphere.fuji;
    this.auroraGroup.visible = this.targetAtmosphere.aurora;
    this.cityLightsGroup.visible = this.targetAtmosphere.cityGlow;
    this.ridgeGroup.visible = this.targetAtmosphere.valleyRidges;
    this.ridgeGroup.scale.y = scenario.id === 'pbh' ? 1.18 : 0.86;

    // Runway proximity & altitude descent mapping
    if (isLobby) {
      this.targetRunwayZ = -58;
      this.targetRunwayY = -6.2;
      this.targetPitchRad = 0.01;
      this.flightSpeed = 0.85;
      this.setPapiMode('ideal');
    } else if (this.isWon) {
      // Smooth flared touchdown right onto glowing runway!
      this.targetRunwayZ = -18;
      this.targetRunwayY = -0.95;
      this.targetPitchRad = 0.04;
      this.flightSpeed = 0.35;
      this.setPapiMode('ideal');
    } else if (this.isCrashed) {
      this.targetRunwayZ = -26;
      this.targetRunwayY = -2.2;
      this.targetPitchRad = -0.14;
      this.flightSpeed = 1.8;
      this.setPapiMode('low');
    } else {
      const totalSteps = Math.max(1, state.approachTraffic.length - 1);
      const approachNorm = Math.min(1, Math.max(0, state.approachPos / totalSteps));
      const altNorm = Math.min(1, Math.max(0, state.altitude / 6000));

      // As plane advances along approach & descends 6000 -> 0ft, runway draws closer and rises
      this.targetRunwayZ = THREE.MathUtils.lerp(-84, -22, approachNorm * 0.72 + (1 - altNorm) * 0.28);
      this.targetRunwayY = THREE.MathUtils.lerp(-11.5, -1.8, (1 - altNorm) * 0.65 + approachNorm * 0.35);
      this.targetPitchRad = THREE.MathUtils.lerp(0.01, -0.025, 1 - altNorm);

      const spd = state.lastSpeed ?? 6;
      this.flightSpeed = 0.7 + (spd / 12) * 1.1;

      if (altNorm > approachNorm + 0.35) {
        this.setPapiMode('high');
      } else if (approachNorm > altNorm + 0.35) {
        this.setPapiMode('low');
      } else {
        this.setPapiMode('ideal');
      }
    }

    // Sync Traffic Aircraft in approach corridor
    const trafficArr = state ? state.approachTraffic : scenario.approachTraffic;
    const pos = state && !isLobby ? state.approachPos : 0;
    this.syncTrafficPlanes(trafficArr, pos, isLobby);
  }

  private setPapiMode(mode: 'ideal' | 'high' | 'low'): void {
    this.papiSprites.forEach((sp, i) => {
      const mat = sp.material as THREE.SpriteMaterial;
      if (mode === 'high') {
        mat.color.set(i < 3 ? '#ffffff' : '#ef4444').multiplyScalar(2.4);
      } else if (mode === 'low') {
        mat.color.set('#ef4444').multiplyScalar(2.6);
      } else {
        mat.color.set(i < 2 ? '#ffffff' : '#ef4444').multiplyScalar(2.4);
      }
    });
  }

  /**
   * Captures a firefly-free PMREM IBL environment map directly from the procedural sky dome
   * for the current airport scenario, immediately snapping uniforms to target mood for capture.
   */
  public captureSkyPMREM(
    pmremGenerator: THREE.PMREMGenerator,
    scenarioId: string
  ): THREE.WebGLRenderTarget {
    const atmo = ATMOSPHERES[scenarioId] ?? ATMOSPHERES.yul;
    const isAurora = scenarioId === 'kef' || scenarioId === 'osl';
    const prevSkyMap = this.skyUniforms.uSkyMap.value;
    const prevPhotoMix = this.skyUniforms.uSkyPhotoMix.value;
    const prevTop = this.skyUniforms.uTopColor.value.clone();
    const prevMid = this.skyUniforms.uMidColor.value.clone();
    const prevHor = this.skyUniforms.uHorizonColor.value.clone();
    const prevFog = this.skyUniforms.uFogColor.value.clone();
    const prevGnd = this.skyUniforms.uGroundColor.value.clone();
    const prevSun = this.skyUniforms.uSunColor.value.clone();
    const prevDir = this.skyUniforms.uSunDir.value.clone();
    const prevAmp = this.skyUniforms.uSunDiskAmp.value;

    this.skyUniforms.uSkyMap.value = isAurora
      ? this.textures.skyAuroraPanoramaMap
      : this.textures.skyDuskPanoramaMap;
    this.skyUniforms.uSkyPhotoMix.value = (
      isAurora ? this.textures.skyAuroraLoaded : this.textures.skyDuskLoaded
    )
      ? 1.0
      : 0.0;
    this.skyUniforms.uTopColor.value.copy(atmo.topColor);
    this.skyUniforms.uMidColor.value.copy(atmo.midColor);
    this.skyUniforms.uHorizonColor.value.copy(atmo.horizonColor);
    this.skyUniforms.uFogColor.value.copy(atmo.fogColor);
    this.skyUniforms.uGroundColor.value.copy(atmo.groundColor);
    this.skyUniforms.uSunColor.value.copy(atmo.sunColor);
    this.skyUniforms.uSunDir.value.copy(atmo.sunDirection);
    this.skyUniforms.uSunDiskAmp.value = 0.2;

    const rt = pmremGenerator.fromScene(this.skyCaptureScene, 0.04);

    // Restore live animated sky uniforms
    this.skyUniforms.uSkyMap.value = prevSkyMap;
    this.skyUniforms.uSkyPhotoMix.value = prevPhotoMix;
    this.skyUniforms.uTopColor.value.copy(prevTop);
    this.skyUniforms.uMidColor.value.copy(prevMid);
    this.skyUniforms.uHorizonColor.value.copy(prevHor);
    this.skyUniforms.uFogColor.value.copy(prevFog);
    this.skyUniforms.uGroundColor.value.copy(prevGnd);
    this.skyUniforms.uSunColor.value.copy(prevSun);
    this.skyUniforms.uSunDir.value.copy(prevDir);
    this.skyUniforms.uSunDiskAmp.value = prevAmp;
    return rt;
  }

  public getSunColor(): THREE.Color {
    return this.targetAtmosphere.sunColor;
  }

  public getHorizonColor(): THREE.Color {
    return this.targetAtmosphere.horizonColor;
  }

  private syncTrafficPlanes(approachTraffic: number[], approachPos: number, isLobby: boolean): void {
    const key = `${isLobby ? 'L' : 'G'}:${approachPos}:${approachTraffic.join(',')}`;
    if (key === this.lastTrafficKey) return;
    this.lastTrafficKey = key;

    // Spread traffic aircraft cleanly across Left & Right windshield panes (NEVER hiding behind center mullion!)
    const desiredPositions: THREE.Vector3[] = [];
    let planeOrder = 0;
    for (let tileIdx = approachPos; tileIdx < approachTraffic.length; tileIdx++) {
      const count = approachTraffic[tileIdx] ?? 0;
      const relTile = tileIdx - approachPos;
      for (let k = 0; k < count; k++) {
        if (desiredPositions.length >= this.trafficPool.length) break;
        const side = planeOrder % 2 === 0 ? -1 : 1;
        const lane = Math.floor(planeOrder / 2) % 3;
        const z = -18 - relTile * 10.5 - k * 3.8;
        const x = side * (2.8 + lane * 2.35 + (relTile % 2) * 0.75);
        const y = 0.65 + relTile * 0.42 + (k % 2) * 0.85;
        desiredPositions.push(new THREE.Vector3(x, y, z));
        planeOrder += 1;
      }
    }

    // Assign active planes; if count dropped, trigger smooth bank-away clearing animation!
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

  public getFogColor(): THREE.Color {
    return this.targetAtmosphere.fogColor;
  }

  public setExternalView(external: boolean): void {
    this.externalView = external;
  }

  public setFastMode(fast: boolean): void {
    this.skyUniforms.uFastMode.value = fast ? 1.0 : 0.0;
    // Keep 12 lush clouds even in fast mode so sky always feels full and atmospheric
    for (let i = 0; i < this.clouds.length; i++) {
      this.clouds[i].sprite.visible = !fast || i < 12;
    }
  }

  public triggerRadioClearEffect(): void {
    // Extra visual confirmation: any clearing aircraft gets a crisp climb boost
    for (const plane of this.trafficPool) {
      if (plane.clearing && plane.clearElapsed < 0.25) {
        plane.clearElapsed = 0.05;
      }
    }
  }

  public update(dt: number, elapsed: number): void {
    const safeDt = Math.min(dt, 0.05);
    const colorLerp = 1 - Math.exp(-safeDt / 0.42);
    this.skyUniforms.uTime.value = elapsed;

    // 1. Smoothly blend sky & terrain palette toward selected airport + crossfade into real photographic panorama once decoded!
    const photoReady = this.useAuroraSky ? this.textures.skyAuroraLoaded : this.textures.skyDuskLoaded;
    this.skyUniforms.uSkyPhotoMix.value = THREE.MathUtils.lerp(
      this.skyUniforms.uSkyPhotoMix.value,
      photoReady ? 1.0 : 0.0,
      1 - Math.exp(-safeDt / 0.25)
    );
    this.skyUniforms.uSkyTint.value.lerp(this.targetSkyTint, colorLerp);
    this.skyUniforms.uTopColor.value.lerp(this.targetAtmosphere.topColor, colorLerp);
    this.skyUniforms.uMidColor.value.lerp(this.targetAtmosphere.midColor, colorLerp);
    this.skyUniforms.uHorizonColor.value.lerp(this.targetAtmosphere.horizonColor, colorLerp);
    this.skyUniforms.uFogColor.value.lerp(this.targetAtmosphere.fogColor, colorLerp);
    this.skyUniforms.uGroundColor.value.lerp(this.targetAtmosphere.groundColor, colorLerp);
    this.skyUniforms.uSunColor.value.lerp(this.targetAtmosphere.sunColor, colorLerp);
    this.skyUniforms.uSunDir.value.lerp(this.targetAtmosphere.sunDirection, colorLerp).normalize();

    const targetEmergency = this.isCrashed ? 0.52 + 0.14 * Math.sin(elapsed * 7) : 0;
    this.emergencyTint = THREE.MathUtils.lerp(
      this.emergencyTint,
      targetEmergency,
      1 - Math.exp(-safeDt / 0.25)
    );
    this.skyUniforms.uEmergencyTint.value = this.emergencyTint;

    this.groundUniforms.uFogColor.value.lerp(this.targetAtmosphere.fogColor, colorLerp);
    // +uUvScroll advances at ~6.54 * flightSpeed world units/sec toward +Z (matching cloudSpeed 6.4 -> crisp forward airliner motion!)
    this.groundUniforms.uUvScroll.value = (this.groundUniforms.uUvScroll.value + safeDt * 0.034 * this.flightSpeed) % 1.0;

    if (this.atcBeaconSprite) {
      const flash = 0.4 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 3.2), 3);
      (this.atcBeaconSprite.material as THREE.SpriteMaterial).opacity = flash;
      const bs = 1.2 + flash * 0.85;
      this.atcBeaconSprite.scale.set(bs, bs, 1);
    }
    if (this.atcRadarPivot) {
      this.atcRadarPivot.rotation.y = elapsed * 1.15;
    }
    if (this.atcRedBeacons.length > 0) {
      const redPulse = 0.22 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 2.4), 4);
      for (const rb of this.atcRedBeacons) {
        (rb.material as THREE.SpriteMaterial).opacity = redPulse;
      }
    }

    for (const rMat of this.ridgeMaterials) {
      rMat.uniforms.uBaseColor.value.lerp(this.targetAtmosphere.terrainColor, colorLerp);
      rMat.uniforms.uPeakColor.value.lerp(this.targetAtmosphere.peakColor, colorLerp);
      rMat.uniforms.uHazeColor.value.lerp(this.targetAtmosphere.horizonColor, colorLerp);
      rMat.uniforms.uSunColor.value.lerp(this.targetAtmosphere.sunColor, colorLerp);
      rMat.uniforms.uSunDir.value.lerp(this.targetAtmosphere.sunDirection, colorLerp).normalize();
    }

    // 2. Smooth Aircraft Bank (interior cockpit rolls outside world; external 3rd-person view keeps horizon upright!)
    const gentleSway = this.isWon || this.externalView ? 0 : Math.sin(elapsed * 0.7) * 0.0065;
    const crashRoll = this.isCrashed && !this.externalView ? Math.sign(this.targetAxis || 1) * 0.42 : 0;
    const desiredBank = this.externalView
      ? 0
      : (this.targetAxis * 12 * Math.PI) / 180 + gentleSway + crashRoll;
    const desiredPitch = this.externalView ? 0 : this.targetPitchRad;
    const bankDamp = 1 - Math.exp(-safeDt / 0.26);
    const pitchDamp = 1 - Math.exp(-safeDt / 0.36);
    this.currentBankRad = THREE.MathUtils.lerp(this.currentBankRad, desiredBank, bankDamp);
    this.currentPitchRad = THREE.MathUtils.lerp(this.currentPitchRad, desiredPitch, pitchDamp);

    this.bankGroup.rotation.z = this.currentBankRad;
    this.bankGroup.rotation.x = this.currentPitchRad;

    // 3. Runway smooth approach descent
    const rwyDamp = 1 - Math.exp(-safeDt / 0.42);
    this.currentRunwayZ = THREE.MathUtils.lerp(this.currentRunwayZ, this.targetRunwayZ, rwyDamp);
    this.currentRunwayY = THREE.MathUtils.lerp(this.currentRunwayY, this.targetRunwayY, rwyDamp);
    this.runwayGroup.position.set(0, this.currentRunwayY, this.currentRunwayZ);

    // Animate rabbit approach strobes sweeping sequentially toward runway threshold
    const rabbitPhase = (elapsed * 4.2) % this.rabbitSprites.length;
    for (let i = 0; i < this.rabbitSprites.length; i++) {
      const dist = Math.abs(i - rabbitPhase);
      const pulse = Math.max(0.28, 1.0 - dist * 0.65);
      const sp = this.rabbitSprites[i];
      (sp.material as THREE.SpriteMaterial).opacity = pulse;
      const sc = 1.15 + pulse * 0.85;
      sp.scale.set(sc, sc, 1);
    }

    // 4. Animate Aurora curtains if visible
    if (this.auroraGroup.visible) {
      for (const mat of this.auroraMaterials) {
        mat.uniforms.uTime.value = elapsed;
      }
    }

    // 5. Stream Clouds past aircraft from ahead (-Z) to behind (+Z) = unmistakably FORWARD FLIGHT!
    const cloudSpeed = 6.4 * this.flightSpeed;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      if (!c.sprite.visible) continue;
      c.z += cloudSpeed * c.speedMul * safeDt;
      if (c.z > 18) {
        c.z = -152;
      }
      c.sprite.position.set(c.baseX + this.currentWind * 0.4, c.baseY, c.z);
      this.cloudMaterials[i].color.lerp(this.targetAtmosphere.cloudTint, colorLerp);
    }

    // 6. Animate Traffic Aircraft (bobbing in corridor or banking cleanly away!)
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

        // Flashing aviation strobe
        const flash = Math.sin(elapsed * 8.5 + plane.basePhase) > 0.72 ? 1.0 : 0.25;
        (plane.strobeSprite.material as THREE.SpriteMaterial).opacity = flash;
        const s = 0.85 + flash * 0.85;
        plane.strobeSprite.scale.set(s, s, 1);
      } else if (plane.clearing) {
        plane.clearElapsed += safeDt;
        const t = plane.clearElapsed;
        plane.group.position.x += plane.clearDir * 14.5 * safeDt;
        plane.group.position.y += 5.2 * safeDt;
        plane.group.position.z -= 6.0 * safeDt;
        plane.group.rotation.z = THREE.MathUtils.lerp(plane.group.rotation.z, -plane.clearDir * 0.65, Math.min(1, safeDt * 6));
        plane.group.rotation.y = THREE.MathUtils.lerp(plane.group.rotation.y, -plane.clearDir * 0.55, Math.min(1, safeDt * 5));
        plane.group.rotation.x = THREE.MathUtils.lerp(plane.group.rotation.x, 0.25, Math.min(1, safeDt * 5));
        if (t > 1.7) {
          plane.clearing = false;
          plane.group.visible = false;
        }
      }
    }

    // 7. Weather / Wind / Snow streaks
    const windStrength = Math.abs(this.currentWind);
    const targetWeatherOpacity = Math.min(
      0.85,
      this.targetAtmosphere.snowIntensity * 0.75 + (this.isIceMode ? 0.35 : 0) + windStrength * 0.35
    );
    this.weatherMat.opacity = THREE.MathUtils.lerp(this.weatherMat.opacity, targetWeatherOpacity, safeDt * 3);

    const showWeather = this.weatherMat.opacity > 0.025;
    this.weatherPoints.visible = showWeather;

    if (showWeather) {
      const vx = this.currentWind * 9.5;
      const vy = -1.6 - (this.isIceMode ? 1.0 : 0);
      const vz = 16 * this.flightSpeed;
      for (let i = 0; i < this.weatherCount; i++) {
        const idx = i * 3;
        this.weatherPositions[idx] += vx * safeDt;
        this.weatherPositions[idx + 1] += vy * safeDt;
        this.weatherPositions[idx + 2] += vz * safeDt;

        if (this.weatherPositions[idx + 2] > -3) {
          this.weatherPositions[idx + 2] = -68;
          this.weatherPositions[idx] = (Math.random() - 0.5) * 34;
          this.weatherPositions[idx + 1] = -1 + Math.random() * 14;
        }
        if (this.weatherPositions[idx] > 18) this.weatherPositions[idx] = -18;
        if (this.weatherPositions[idx] < -18) this.weatherPositions[idx] = 18;
        if (this.weatherPositions[idx + 1] < -4) this.weatherPositions[idx + 1] = 13;
      }
      this.weatherGeo.attributes.position.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
