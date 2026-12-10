import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AirportScenario, ClientGameState, Role, SlotId } from '../../../shared/types';
import type { CockpitTextureBank } from './textures';

export type TutorialHighlightArea =
  | 'flight_strip'
  | 'axis'
  | 'engines'
  | 'radio'
  | 'gear_flaps_brakes'
  | 'coffee_reroll';

export interface SlotVisual {
  slotId: SlotId;
  accentColor: THREE.Color;
  socketGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  hitboxMesh: THREE.Mesh;
  dieAnchor: THREE.Object3D;
  isLegal: boolean;
  isOccupied: boolean;
  isMandatoryEmpty: boolean;
}

interface SwitchRig {
  pivot: THREE.Object3D;
  ledMat: THREE.MeshStandardMaterial;
  currentAngle: number;
  targetAngle: number;
}

interface BrakeRig {
  coverPivot: THREE.Object3D;
  togglePivot: THREE.Object3D;
  ledMat: THREE.MeshStandardMaterial;
  currentCover: number;
  targetCover: number;
  currentToggle: number;
  targetToggle: number;
}

interface FlapRig {
  lever: THREE.Object3D;
  ledMat: THREE.MeshStandardMaterial;
  baseZ: number;
  currentOffset: number;
  targetOffset: number;
}

interface CoffeeMugRig {
  group: THREE.Group;
  steamSprites: THREE.Sprite[];
  currentScale: number;
  targetScale: number;
}

const CORNER_SIGNS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

export class CockpitMesh {
  public readonly root = new THREE.Group();
  public readonly consoleDeck = new THREE.Group();
  public readonly diceTrayGroup = new THREE.Group();

  public readonly slotVisuals = new Map<SlotId, SlotVisual>();
  public readonly interactiveMeshes: THREE.Object3D[] = [];

  // Dice tray anchors (4 pilot slots on left, 4 copilot slots on right)
  public readonly trayAnchors: Record<Role, THREE.Object3D[]> = {
    pilot: [],
    copilot: [],
  };

  // Animated cockpit instruments
  private readonly attitudeSphere: THREE.Mesh;
  private readonly attitudeBezelMat: THREE.MeshStandardMaterial;
  private readonly bankTickMats: THREE.MeshStandardMaterial[] = [];
  private currentAttitudeRoll = 0;
  private targetAttitudeRoll = 0;

  private readonly throttleLeft: THREE.Group;
  private readonly throttleRight: THREE.Group;
  private currentThrottleL = 0.35;
  private targetThrottleL = 0.35;
  private currentThrottleR = 0.35;
  private targetThrottleR = 0.35;

  private readonly blueAeroMarker: THREE.Mesh;
  private readonly orangeAeroMarker: THREE.Mesh;
  private readonly brakeMarker: THREE.Mesh;
  private readonly brakeMarkerMat: THREE.MeshStandardMaterial;
  private readonly speedPip: THREE.Mesh;
  private currentBlueAeroX = 0;
  private targetBlueAeroX = 0;
  private currentOrangeAeroX = 0;
  private targetOrangeAeroX = 0;
  private currentBrakeX = 0;
  private targetBrakeX = 0;

  private readonly gearRigs: SwitchRig[] = [];
  private readonly brakeRigs: BrakeRig[] = [];
  private readonly flapRigs: FlapRig[] = [];
  private readonly coffeeMugs: CoffeeMugRig[] = [];

  // Reroll physical pushbutton
  private readonly rerollCap: THREE.Mesh;
  private readonly rerollCapMat: THREE.MeshStandardMaterial;
  private rerollTokens = 0;
  private rerollPressAnim = 0;
  private rerollHovered = false;

  // Overhead Master Warning, Caution, Privacy Divider & Dual Sidesticks
  private readonly warningLedMat: THREE.MeshStandardMaterial;
  private readonly cautionLedMat: THREE.MeshStandardMaterial;
  private readonly privacyStripMat: THREE.MeshStandardMaterial;
  private readonly leftSidestick = new THREE.Group();
  private readonly rightSidestick = new THREE.Group();
  private warningActive = false;
  private hoveredSlotId: SlotId | null = null;
  private recommendedSlotId: SlotId | null = null;
  private tutorialHighlightArea: TutorialHighlightArea | null = null;

  // Single pooled 3D tutorial spotlight beacon (outer emerald frame + 4 corner chevrons + hovering pointer)
  private readonly tutorialBeaconGroup = new THREE.Group();
  private readonly tutorialFrameMesh: THREE.Mesh;
  private readonly tutorialFrameMat: THREE.MeshStandardMaterial;
  private readonly tutorialCornerChevrons: THREE.Group[] = [];
  private readonly tutorialPointerMesh: THREE.Mesh;
  private readonly tutorialPointerMat: THREE.MeshStandardMaterial;

  // 2 pooled lightweight 3D area spotlight frames for 6-station Cockpit Instrument Tour
  private readonly areaHighlightMat: THREE.MeshStandardMaterial;
  private readonly areaFrames: THREE.Group[] = [];

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(private readonly textures: CockpitTextureBank) {
    // Shared multi-map PBR cockpit materials (Nano Banana 3 albedo + derived bump & roughness)
    // Authentic Airbus blue-grey / aerospace charcoal multi-map PBR materials (ZERO self-emissive so real shadows pop!)
    const brushedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#8899ad',
        map: textures.brushedMetalMap,
        bumpMap: textures.brushedMetalBump,
        bumpScale: 0.022,
        roughnessMap: textures.brushedMetalRoughness,
        roughness: 0.72,
        metalness: 0.56,
        envMapIntensity: 1.0,
      })
    );

    const darkFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#7a8a9c',
        map: textures.bulkheadMap,
        bumpMap: textures.bulkheadBump,
        bumpScale: 0.024,
        roughnessMap: textures.bulkheadRoughness,
        roughness: 0.74,
        metalness: 0.54,
        envMapIntensity: 0.95,
      })
    );

    const trimAlloyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#7c8da3',
        roughness: 0.28,
        metalness: 0.84,
        envMapIntensity: 1.15,
      })
    );

    const leatherMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#6b7582',
        map: textures.glareshieldLeatherMap,
        bumpMap: textures.glareshieldLeatherBump,
        bumpScale: 0.018,
        roughnessMap: textures.glareshieldLeatherRoughness,
        roughness: 0.92,
        metalness: 0.05,
        envMapIntensity: 0.6,
      })
    );

    // 1. Structural Panoramic Flight Deck Shell, Side Windows, MCP Glareshield & Sidesticks
    this.warningLedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#7f1d1d',
        emissive: '#ef4444',
        emissiveIntensity: 0.45,
        roughness: 0.25,
      })
    );
    this.cautionLedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#78350f',
        emissive: '#f59e0b',
        emissiveIntensity: 0.42,
        roughness: 0.25,
      })
    );
    this.buildCockpitShell(darkFrameMat, brushedMat, trimAlloyMat, leatherMat);

    // 2. Upper Vertical Avionics Panel (PFD / ND Radar / ECAM Glass Displays)
    this.buildAvionicsDisplays(darkFrameMat, trimAlloyMat);

    // 3. Tier C — Unified Strictly Coplanar 3-Panel Airliner Console (rotation.y = 0 -> ZERO inter-panel clipping!)
    // Max top-rear Y <= 0.37, minZ >= -1.32 -> huge clearance from MIP (y >= 0.70, z = -1.70); frontZ <= +0.04 -> clear of Dice Tray!
    this.consoleDeck.position.set(0, 0.16, -0.65);
    this.consoleDeck.rotation.x = 0.3; // ~17.2 deg ergonomic airliner pedestal slope
    this.consoleDeck.scale.set(0.94, 0.94, 0.84);
    this.root.add(this.consoleDeck);

    // Continuous recessed dark under-chassis spanning beneath all 3 coplanar panels (prevents any floating void in seam gaps)
    const underChassis = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(4.24, 0.08, 1.62)),
      darkFrameMat
    );
    underChassis.position.set(0, -0.095, 0.02);
    this.consoleDeck.add(underChassis);

    // Center Pedestal Plate: x ∈ [-0.92, +0.92], z ∈ [-0.82, +0.86], top face y = 0
    const centerBaseGeo = this.trackGeo(new RoundedBoxGeometry(1.84, 0.12, 1.68, 2, 0.018));
    const centerBase = new THREE.Mesh(centerBaseGeo, brushedMat);
    centerBase.position.set(0, -0.06, 0.02);
    this.consoleDeck.add(centerBase);

    // Crisp recessed parallel seam channels (x = ±0.95, gap = 0.06 between center ±0.92 and coplanar wings ±0.98..±2.14)
    // Strictly recessed BELOW top face (y = -0.024) and ending BEFORE front lip (z <= 0.82) -> NEVER slices panels or dice!
    const seamMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#111722',
        roughness: 0.55,
        metalness: 0.65,
      })
    );
    const channelGeo = this.trackGeo(new THREE.BoxGeometry(0.056, 0.02, 1.62));
    const screwGeo = this.trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 8));
    for (const side of [-1, 1] as const) {
      const channel = new THREE.Mesh(channelGeo, seamMat);
      channel.position.set(side * 0.95, -0.024, 0.02);
      this.consoleDeck.add(channel);

      // Machined hex fastener screws lining the outer edge of the center plate
      for (const sz of [-0.72, -0.24, 0.24, 0.72]) {
        const screw = new THREE.Mesh(screwGeo, trimAlloyMat);
        screw.position.set(side * 0.895, 0.002, sz);
        this.consoleDeck.add(screw);
      }
    }

    // Baked Crevice Contact AO decals grounding Attitude Sphere, Throttle Quadrant, and Coffee Station
    const aoMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.creviceAoMap,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    const addAoPatch = (x: number, z: number, w: number, d: number) => {
      const patch = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(w, d)), aoMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(x, 0.004, z);
      this.consoleDeck.add(patch);
    };
    addAoPatch(0, -0.42, 0.62, 0.62); // Attitude sphere contact shadow
    addAoPatch(0, 0.11, 0.64, 0.48); // Dual thrust lever quadrant contact shadow
    addAoPatch(0.11, 0.36, 0.44, 0.22); // Coffee cupholders contact shadow

    // Center: Attitude Indicator Sphere + Axis Sockets
    const att = this.buildAttitudeInstrument(trimAlloyMat, darkFrameMat);
    this.attitudeSphere = att.sphere;
    this.attitudeBezelMat = att.bezelMat;

    // Center: Speed/Aero/Brake Bar + Dual Throttle Quadrant + Engine Sockets
    const eng = this.buildEngineQuadrant(trimAlloyMat, darkFrameMat);
    this.throttleLeft = eng.throttleL;
    this.throttleRight = eng.throttleR;
    this.blueAeroMarker = eng.blueAero;
    this.orangeAeroMarker = eng.orangeAero;
    this.brakeMarker = eng.brakeMarker;
    this.brakeMarkerMat = eng.brakeMarkerMat;
    this.speedPip = eng.speedPip;

    // Center Rear: Coffee Sockets + 3D Travel Mugs + Physical Reroll Pushbutton
    const reroll = this.buildCoffeeAndReroll(trimAlloyMat, darkFrameMat);
    this.rerollCap = reroll.cap;
    this.rerollCapMat = reroll.capMat;

    // Left Wing Console (Pilot: Radio, Gears, Brakes)
    this.buildPilotWing(brushedMat, trimAlloyMat, darkFrameMat);

    // Right Wing Console (Co-Pilot: Dual Radios, 4 Flaps)
    this.buildCopilotWing(brushedMat, trimAlloyMat, darkFrameMat);

    // 4. Foreground Recessed 3D Dice Trays + Smoked Privacy Shield
    this.privacyStripMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#334155',
        emissive: '#f59e0b',
        emissiveIntensity: 0.15,
        roughness: 0.3,
      })
    );
    this.buildDiceTrays(darkFrameMat, trimAlloyMat, leatherMat);

    // Pooled 3D Tutorial Target Beacon (added AFTER enableShadowGroup so it casts 0 shadows!)
    this.tutorialFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#34d399',
        emissive: '#10b981',
        emissiveIntensity: 2.8,
        roughness: 0.2,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      })
    );
    const outerShape = new THREE.Shape();
    const bo = 0.168;
    const bi = 0.146;
    outerShape.moveTo(-bo, -bo);
    outerShape.lineTo(bo, -bo);
    outerShape.lineTo(bo, bo);
    outerShape.lineTo(-bo, bo);
    outerShape.closePath();
    const outerHole = new THREE.Path();
    outerHole.moveTo(-bi, -bi);
    outerHole.lineTo(bi, -bi);
    outerHole.lineTo(bi, bi);
    outerHole.lineTo(-bi, bi);
    outerHole.closePath();
    outerShape.holes.push(outerHole);

    this.tutorialFrameMesh = new THREE.Mesh(
      this.trackGeo(new THREE.ShapeGeometry(outerShape)),
      this.tutorialFrameMat
    );
    this.tutorialFrameMesh.rotation.x = -Math.PI / 2;
    this.tutorialFrameMesh.position.y = 0.028;
    this.tutorialBeaconGroup.add(this.tutorialFrameMesh);

    // 4 sculpted glowing emerald corner L-chevrons breathing gently around the target socket
    const armHGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.012, 0.014));
    const armVGeo = this.trackGeo(new THREE.BoxGeometry(0.014, 0.012, 0.055));
    const cornerSigns: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [sx, sz] of cornerSigns) {
      const corner = new THREE.Group();
      const hArm = new THREE.Mesh(armHGeo, this.tutorialFrameMat);
      hArm.position.set(-sx * 0.021, 0, 0);
      const vArm = new THREE.Mesh(armVGeo, this.tutorialFrameMat);
      vArm.position.set(0, 0, -sz * 0.021);
      corner.add(hArm, vArm);
      corner.position.set(sx * 0.175, 0.036, sz * 0.175);
      this.tutorialCornerChevrons.push(corner);
      this.tutorialBeaconGroup.add(corner);
    }

    // Hovering emerald-gold beacon chevron floating cleanly above the target socket
    this.tutorialPointerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#6ee7b7',
        emissive: '#34d399',
        emissiveIntensity: 2.5,
        roughness: 0.2,
      })
    );
    this.tutorialPointerMesh = new THREE.Mesh(
      this.trackGeo(new THREE.ConeGeometry(0.042, 0.078, 4)),
      this.tutorialPointerMat
    );
    this.tutorialPointerMesh.rotation.x = Math.PI;
    this.tutorialPointerMesh.position.set(0, 0.22, 0);
    this.tutorialBeaconGroup.add(this.tutorialPointerMesh);
    this.tutorialBeaconGroup.visible = false;

    // Pooled emerald area highlight frames (unit 1x1 perimeter frames scaled cleanly per instrument zone!)
    this.areaHighlightMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#34d399',
        emissive: '#10b981',
        emissiveIntensity: 2.6,
        roughness: 0.2,
        transparent: true,
        opacity: 0.9,
      })
    );
    const edgeBarH = this.trackGeo(new THREE.BoxGeometry(1, 0.022, 0.032));
    const edgeBarV = this.trackGeo(new THREE.BoxGeometry(0.032, 0.022, 1));
    for (let f = 0; f < 2; f++) {
      const frame = new THREE.Group();
      const topBar = new THREE.Mesh(edgeBarH, this.areaHighlightMat);
      topBar.position.z = -0.5;
      const botBar = new THREE.Mesh(edgeBarH, this.areaHighlightMat);
      botBar.position.z = 0.5;
      const leftBar = new THREE.Mesh(edgeBarV, this.areaHighlightMat);
      leftBar.position.x = -0.5;
      const rightBar = new THREE.Mesh(edgeBarV, this.areaHighlightMat);
      rightBar.position.x = 0.5;
      frame.add(topBar, botBar, leftBar, rightBar);
      frame.visible = false;
      this.consoleDeck.add(frame);
      this.areaFrames.push(frame);
    }

    // Enable grounded contact shadows on console deck, controls, levers, mugs, and dice trays
    const enableShadowGroup = (group: THREE.Object3D) => {
      group.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mat = obj.material;
        if (mat instanceof THREE.MeshBasicMaterial && !mat.visible) return;
        const isFlatPlane = obj.geometry instanceof THREE.PlaneGeometry || obj.geometry instanceof THREE.ShapeGeometry;
        obj.receiveShadow = true;
        obj.castShadow = !isFlatPlane;
      });
    };
    enableShadowGroup(this.consoleDeck);
    enableShadowGroup(this.diceTrayGroup);

    // Force initial world matrices so anchors are valid immediately
    this.root.updateMatrixWorld(true);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildCockpitShell(
    frameMat: THREE.Material,
    brushedMat: THREE.Material,
    alloyMat: THREE.Material,
    leatherMat: THREE.Material
  ): void {
    // === TIER A: Glareshield Coaming & Flush Integrated FCU / MCP (strictly y >= 1.135, ZERO overlap with MIP!) ===
    const glareTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.0, 0.11, 0.72)), leatherMat);
    glareTop.position.set(0, 1.29, -1.94);
    glareTop.rotation.x = 0.05;
    this.root.add(glareTop);

    // Flush Integrated MCP Autopilot Front Bezel recessed cleanly inside the glareshield brow (y: 1.14..1.30)
    const mcpBacking = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.08, 0.165, 0.08)), frameMat);
    mcpBacking.position.set(0, 1.22, -1.58);
    mcpBacking.rotation.x = -0.06;
    this.root.add(mcpBacking);

    const mcpTex = this.textures.createMcpPanelTexture();
    // Exact 2.96 x 0.15 (19.73:1) matching 2210x112 logical MCP canvas -> ZERO vertical font squash!
    const mcpFace = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(2.96, 0.15)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: mcpTex, color: '#e6eef8' }))
    );
    mcpFace.position.set(0, 1.22, -1.536);
    mcpFace.rotation.x = -0.06;
    this.root.add(mcpFace);

    // 4 Sculpted 3D Machined Aluminum MCP Rotary Knobs (SPD, HDG, ALT, V/S) recessed strictly inside MCP lower bezel
    const knobGeo = this.trackGeo(new THREE.CylinderGeometry(0.02, 0.022, 0.036, 16));
    for (const kx of [-1.22, -0.68, 0.68, 1.22]) {
      const knob = new THREE.Mesh(knobGeo, alloyMat);
      knob.rotation.x = Math.PI / 2 - 0.06;
      knob.position.set(kx, 1.168, -1.522);
      this.root.add(knob);
    }

    // Master Warning (Red) & Master Caution (Amber) Annunciators recessed flush into left/right glareshield wings (y = 1.21!)
    const wingGlareL = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.45, 0.13, 0.08)), frameMat);
    wingGlareL.position.set(-2.34, 1.21, -1.56);
    wingGlareL.rotation.y = 0.14;
    const wingGlareR = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.45, 0.13, 0.08)), frameMat);
    wingGlareR.position.set(2.34, 1.21, -1.56);
    wingGlareR.rotation.y = -0.14;
    this.root.add(wingGlareL, wingGlareR);

    const annGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 0.052, 0.03));
    const warnL = new THREE.Mesh(annGeo, this.warningLedMat);
    warnL.position.set(-1.78, 1.21, -1.56);
    const cautL = new THREE.Mesh(annGeo, this.cautionLedMat);
    cautL.position.set(-1.93, 1.21, -1.54);
    const warnR = new THREE.Mesh(annGeo, this.warningLedMat);
    warnR.position.set(1.78, 1.21, -1.56);
    const cautR = new THREE.Mesh(annGeo, this.cautionLedMat);
    cautR.position.set(1.93, 1.21, -1.54);
    this.root.add(warnL, cautL, warnR, cautR);

    // Subtle indirect Pilot cyan / Co-Pilot amber cove strips tucked cleanly under glareshield lip (y = 1.135 > MIP top 1.08!)
    const leftTube = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.3, 0.01, 0.014)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8' }))
    );
    leftTube.position.set(-1.42, 1.135, -1.66);
    const rightTube = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.3, 0.01, 0.014)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: '#fb923c' }))
    );
    rightTube.position.set(1.42, 1.135, -1.66);
    this.root.add(leftTube, rightTube);

    // === PANORAMIC 3-PANE WINDSHIELD & OPEN SIDE WINDOWS (all pillars start strictly ABOVE glareshield y >= 1.32!) ===
    const centerPillar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.105, 2.04, 0.14)),
      frameMat
    );
    centerPillar.position.set(0, 2.34, -2.26);
    centerPillar.rotation.x = -0.1;
    this.root.add(centerPillar);

    const compBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.13, 0.16)), frameMat);
    compBox.position.set(0, 2.74, -2.18);
    this.root.add(compBox);
    const compFace = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.16, 0.07)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#0c1f33',
          emissive: '#38bdf8',
          emissiveIntensity: 0.55,
          roughness: 0.15,
        })
      )
    );
    compFace.position.set(0, 2.74, -2.098);
    this.root.add(compFace);

    // Angled Front-Side A-Pillars framing panoramic front panes + open side cockpit windows
    const aPillarGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 2.12, 0.18));
    const leftAPillar = new THREE.Mesh(aPillarGeo, frameMat);
    leftAPillar.position.set(-2.62, 2.34, -2.1);
    leftAPillar.rotation.z = -0.17;
    leftAPillar.rotation.y = 0.35;
    const rightAPillar = new THREE.Mesh(aPillarGeo, frameMat);
    rightAPillar.position.set(2.62, 2.34, -2.1);
    rightAPillar.rotation.z = 0.17;
    rightAPillar.rotation.y = -0.35;
    this.root.add(leftAPillar, rightAPillar);

    const trimGeo = this.trackGeo(new THREE.BoxGeometry(0.024, 2.0, 0.028));
    const leftATrim = new THREE.Mesh(trimGeo, alloyMat);
    leftATrim.position.set(-2.53, 2.34, -2.02);
    leftATrim.rotation.z = -0.17;
    const rightATrim = new THREE.Mesh(trimGeo, alloyMat);
    rightATrim.position.set(2.53, 2.34, -2.02);
    rightATrim.rotation.z = 0.17;
    this.root.add(leftATrim, rightATrim);

    // Angled Side Window Sills aligned cleanly with glareshield height (y = 1.22 -> sky open above!)
    const sillGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 0.12, 3.2));
    const leftSill = new THREE.Mesh(sillGeo, leatherMat);
    leftSill.position.set(-3.46, 1.18, -0.78);
    leftSill.rotation.y = -0.42;
    const rightSill = new THREE.Mesh(sillGeo, leatherMat);
    rightSill.position.set(3.46, 1.18, -0.78);
    rightSill.rotation.y = 0.42;
    this.root.add(leftSill, rightSill);

    // Distant Side Window B-Pillars & Overhead Roof Brow
    const bPillarGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 2.3, 0.28));
    const leftBPillar = new THREE.Mesh(bPillarGeo, frameMat);
    leftBPillar.position.set(-4.35, 2.25, 0.55);
    const rightBPillar = new THREE.Mesh(bPillarGeo, frameMat);
    rightBPillar.position.set(4.35, 2.25, 0.55);
    this.root.add(leftBPillar, rightBPillar);

    const overhead = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.4, 0.55, 2.9)), frameMat);
    overhead.position.set(0, 3.42, -1.15);
    overhead.rotation.x = 0.1;
    this.root.add(overhead);

    // === STEP-DOWN HORIZONTAL INSTRUMENT SILL LEDGE (strictly below MIP y=0.70, cleanly above Tier C y<=0.44!) ===
    const stepLedge = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(6.8, 0.08, 0.56)),
      frameMat
    );
    stepLedge.position.set(0, 0.61, -1.52);
    this.root.add(stepLedge);

    const stepLip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(6.6, 0.022, 0.035)),
      alloyMat
    );
    stepLip.position.set(0, 0.642, -1.25);
    this.root.add(stepLip);

    // Vertical riser wall bridging step ledge cleanly down behind the sloped consoles
    const riserWall = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(6.8, 0.45, 0.1)),
      frameMat
    );
    riserWall.position.set(0, 0.38, -1.32);
    this.root.add(riserWall);

    // === ENCLOSED LOWER COCKPIT DECK, PEDESTAL SKIRT & DUAL AIRBUS SIDESTICKS ===
    const unifiedSkirt = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.5, 0.46, 2.15)),
      brushedMat
    );
    unifiedSkirt.position.set(0, -0.22, -0.52);
    unifiedSkirt.rotation.x = 0.28;
    this.root.add(unifiedSkirt);

    const floorApron = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(8.8, 0.34, 3.3)),
      frameMat
    );
    floorApron.position.set(0, -0.44, 0.48);
    this.root.add(floorApron);

    // Angled Left & Right Lower Cockpit Sidewalls (strictly below side window sills y <= 1.15)
    const lowerWallGeo = this.trackGeo(new THREE.BoxGeometry(0.26, 1.75, 3.5));
    const leftLowerWall = new THREE.Mesh(lowerWallGeo, frameMat);
    leftLowerWall.position.set(-3.52, 0.28, -0.58);
    leftLowerWall.rotation.y = -0.36;
    const rightLowerWall = new THREE.Mesh(lowerWallGeo, frameMat);
    rightLowerWall.position.set(3.52, 0.28, -0.58);
    rightLowerWall.rotation.y = 0.36;
    this.root.add(leftLowerWall, rightLowerWall);

    // Sculpted Outer Captain & F/O Side Consoles + Backlit Avionics Panels + Animated 3D Airbus Sidesticks
    const buildSideStation = (side: 'pilot' | 'copilot', stickPivot: THREE.Group) => {
      const sign = side === 'pilot' ? -1 : 1;
      const station = new THREE.Group();
      // Positioned strictly outside coplanar Tier C outer wing edge (|x| = 2.01) with >= 0.16 clean gap!
      station.position.set(sign * 2.74, 0.04, -0.22);
      station.rotation.y = -sign * 0.14;
      station.rotation.z = -sign * 0.1;
      this.root.add(station);

      const deck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.86, 0.24, 1.84)), brushedMat);
      deck.position.set(0, -0.11, 0);
      station.add(deck);

      const sideTex = this.textures.createSideConsoleTexture(side);
      const panelFace = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(0.52, 1.0)),
        this.trackMat(new THREE.MeshBasicMaterial({ map: sideTex, color: '#dce6f2' }))
      );
      panelFace.rotation.x = -Math.PI / 2;
      panelFace.position.set(sign * 0.05, 0.015, -0.32);
      station.add(panelFace);

      // Subtle dark machined bumper rail (zero glowing toy neon bars at viewport margins!)
      const rail = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.024, 0.016, 1.72)),
        frameMat
      );
      rail.position.set(-sign * 0.41, 0.016, 0);
      station.add(rail);

      // Sculpted 3D Airbus Sidestick Controller (tilts smoothly with aircraft axis!)
      const stickBase = new THREE.Group();
      stickBase.position.set(-sign * 0.14, 0.02, 0.44);
      station.add(stickBase);

      const collar = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.105, 0.125, 0.04, 16)),
        alloyMat
      );
      collar.position.y = 0.02;
      stickBase.add(collar);

      const bootMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#1e2633',
          roughness: 0.78,
          metalness: 0.15,
          emissive: '#0c121c',
          emissiveIntensity: 0.4,
        })
      );
      const boot = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.052, 0.09, 0.11, 14)),
        bootMat
      );
      boot.position.y = 0.085;
      stickBase.add(boot);

      stickPivot.position.set(0, 0.12, 0);
      stickBase.add(stickPivot);

      const grip = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.036, 0.044, 0.25, 14)),
        bootMat
      );
      grip.position.y = 0.125;
      grip.rotation.x = 0.14;
      stickPivot.add(grip);

      const gripHead = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.072, 0.064, 0.09)),
        bootMat
      );
      gripHead.position.set(0, 0.25, 0.02);
      stickPivot.add(gripHead);

      const apDisc = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 12)),
        this.trackMat(
          new THREE.MeshStandardMaterial({
            color: '#ef4444',
            emissive: '#dc2626',
            emissiveIntensity: 0.85,
            roughness: 0.25,
          })
        )
      );
      apDisc.rotation.z = Math.PI / 2;
      apDisc.position.set(-sign * 0.038, 0.255, 0.02);
      stickPivot.add(apDisc);
    };

    buildSideStation('pilot', this.leftSidestick);
    buildSideStation('copilot', this.rightSidestick);
  }

  private buildAvionicsDisplays(frameMat: THREE.Material, alloyMat: THREE.Material): void {
    // === TIER B: Recessed Main Instrument Panel / MIP (strictly y: 0.70..1.08, ZERO overlap with Tier A or Tier C!) ===
    const back = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.6, 0.56, 0.16)), frameMat);
    back.position.set(0, 0.89, -1.82);
    back.rotation.x = -0.08;
    this.root.add(back);

    const makeScreen = (
      tex: THREE.Texture,
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      rotY: number
    ) => {
      const group = new THREE.Group();
      const bezel = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(width + 0.05, height + 0.05, 0.045)),
        alloyMat
      );
      group.add(bezel);

      const screenMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          map: tex,
          color: '#e6eef8',
        })
      );
      const screen = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(width, height)), screenMat);
      screen.position.z = 0.025;
      group.add(screen);

      // Subtle anti-reflective specular avionics glass overlay catching sky IBL sheen (zero transmission double-render!)
      const glassOverlay = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(width, height)),
        this.trackMat(
          new THREE.MeshPhysicalMaterial({
            color: '#0b192c',
            transparent: true,
            opacity: 0.13,
            roughness: 0.06,
            metalness: 0.28,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.45,
            depthWrite: false,
          })
        )
      );
      glassOverlay.position.z = 0.0285;
      group.add(glassOverlay);

      group.position.set(x, y, z);
      group.rotation.x = -0.08;
      group.rotation.y = rotY;
      this.root.add(group);
    };

    // All 5 Recessed MIP Displays strictly within y ∈ [0.675, 1.105] with 1:1 square texels (ZERO oval clock or squashed fonts!)
    makeScreen(this.textures.pfdTexture, -1.21, 0.89, -1.7, 1.0, 0.38, 0.04);
    makeScreen(this.textures.radarTexture, 0, 0.89, -1.72, 1.06, 0.38, 0);
    makeScreen(this.textures.ecamTexture, 1.21, 0.89, -1.7, 1.0, 0.38, -0.04);

    // Outer Flanking Standby Instruments cleanly beveled inside the MIP bay (0.54 x 0.38 = exact 1.421:1!)
    makeScreen(this.textures.createSideInstrumentTexture('pilot'), -2.09, 0.89, -1.61, 0.54, 0.38, 0.15);
    makeScreen(this.textures.createSideInstrumentTexture('copilot'), 2.09, 0.89, -1.61, 0.54, 0.38, -0.15);
  }

  private buildAttitudeInstrument(
    alloyMat: THREE.Material,
    darkFrameMat: THREE.Material
  ): { sphere: THREE.Mesh; bezelMat: THREE.MeshStandardMaterial } {
    // Center Header Label (generous clearance above Attitude Sphere bezel & ticks)
    this.addLabelPlate(this.consoleDeck, 'AXIS · 姿态轴线', '±3 STALL', '#38bdf8', 0, -0.74, 0.92, 0.1);

    const attGroup = new THREE.Group();
    attGroup.position.set(0, 0.01, -0.42);
    this.consoleDeck.add(attGroup);

    // Recessed housing well
    const wellGeo = this.trackGeo(new THREE.CylinderGeometry(0.212, 0.222, 0.06, 36));
    const well = new THREE.Mesh(wellGeo, darkFrameMat);
    well.position.y = -0.015;
    attGroup.add(well);

    // Outer metallic bezel ring (glows green when level, pulses red on danger)
    const bezelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#64748b',
        emissive: '#22c55e',
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.75,
      })
    );
    const bezel = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.206, 0.016, 14, 42)), bezelMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.y = 0.022;
    attGroup.add(bezel);

    // 3D Artificial Horizon Sphere
    // Rotate sphere so u=0.25 (pitch ladder) faces UP (+Y in local console space, facing camera!)
    const spherePivot = new THREE.Group();
    spherePivot.position.y = -0.048;
    attGroup.add(spherePivot);

    const sphereGeo = this.trackGeo(new THREE.SphereGeometry(0.188, 36, 24));
    const sphereMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        map: this.textures.attitudeSphereMap,
        roughness: 0.26,
        metalness: 0.05,
        clearcoat: 0.65,
        clearcoatRoughness: 0.16,
        emissive: '#1e3a5f',
        emissiveIntensity: 0.28,
      })
    );
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    // Orient sphere so equator runs left-right along X, sky is toward -Z (forward/top of console), earth toward +Z (bottom), front pitch ladder pointing +Y!
    sphere.rotation.x = -Math.PI / 2;
    const sphereRollHolder = new THREE.Group();
    sphereRollHolder.add(sphere);
    spherePivot.add(sphereRollHolder);

    // Curved clearcoat aviation instrument glass cover catching subtle sky IBL specular
    const glassDome = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.198, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.48)),
      this.trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#e0f2fe',
          roughness: 0.08,
          metalness: 0.04,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
        })
      )
    );
    glassDome.position.y = -0.02;
    attGroup.add(glassDome);

    // Fixed Golden Aircraft Wings Reticle floating cleanly over the Attitude Sphere
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fbbf24',
        emissive: '#f59e0b',
        emissiveIntensity: 0.78,
        roughness: 0.25,
        metalness: 0.65,
      })
    );
    const wingBarGeo = this.trackGeo(new THREE.BoxGeometry(0.095, 0.013, 0.016));
    const leftWing = new THREE.Mesh(wingBarGeo, goldMat);
    leftWing.position.set(-0.075, 0.15, 0);
    const rightWing = new THREE.Mesh(wingBarGeo, goldMat);
    rightWing.position.set(0.075, 0.15, 0);
    const centerDot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.015, 12, 12)), goldMat);
    centerDot.position.set(0, 0.15, 0);
    attGroup.add(leftWing, rightWing, centerDot);

    // 7 Illuminated Bank Angle Tick Indicators (-3 .. +3) around the upper arc
    const tickGeo = this.trackGeo(new THREE.BoxGeometry(0.013, 0.015, 0.036));
    for (let m = -3; m <= 3; m++) {
      const ang = (m * 20 * Math.PI) / 180;
      const isDanger = Math.abs(m) === 3;
      const isCenter = m === 0;
      const tickMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: isDanger ? '#ef4444' : isCenter ? '#22c55e' : '#94a3b8',
          emissive: isDanger ? '#ef4444' : isCenter ? '#22c55e' : '#38bdf8',
          emissiveIntensity: isCenter ? 0.9 : 0.25,
          roughness: 0.3,
        })
      );
      this.bankTickMats.push(tickMat);
      const tick = new THREE.Mesh(tickGeo, tickMat);
      const r = 0.232;
      tick.position.set(Math.sin(ang) * r, 0.022, -Math.cos(ang) * r);
      tick.rotation.y = -ang;
      attGroup.add(tick);
    }

    // Flank with Axis Pilot (left) and Axis Co-Pilot (right) mandatory sockets
    this.createDiceSlot(this.consoleDeck, 'axis_pilot', -0.57, -0.42, 'AXIS L', '← 1-6', '#0ea5e9', true);
    this.createDiceSlot(this.consoleDeck, 'axis_copilot', 0.57, -0.42, 'AXIS R', '1-6 →', '#f97316', true);

    // Small machined bracket plates linking sockets to sphere
    const linkGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.012, 0.03));
    const linkL = new THREE.Mesh(linkGeo, alloyMat);
    linkL.position.set(-0.34, 0.006, -0.42);
    const linkR = new THREE.Mesh(linkGeo, alloyMat);
    linkR.position.set(0.34, 0.006, -0.42);
    this.consoleDeck.add(linkL, linkR);

    // Return the roll holder as the mesh we rotate around Y (which is axis perpendicular to console!)
    return { sphere: sphereRollHolder as unknown as THREE.Mesh, bezelMat };
  }

  private buildEngineQuadrant(
    alloyMat: THREE.Material,
    darkFrameMat: THREE.Material
  ): {
    throttleL: THREE.Group;
    throttleR: THREE.Group;
    blueAero: THREE.Mesh;
    orangeAero: THREE.Mesh;
    brakeMarker: THREE.Mesh;
    brakeMarkerMat: THREE.MeshStandardMaterial;
    speedPip: THREE.Mesh;
  } {
    // Glowing Speed / Aero / Brake Light Bar (2..12) spanning center console
    const barW = 0.88;
    const barH = 0.13;
    const barZ = -0.1;
    const scaleTex = this.textures.createSpeedScaleTexture();
    const scaleMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: scaleTex,
        color: '#dde6f0',
      })
    );
    const scaleMesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(barW, barH)), scaleMat);
    scaleMesh.rotation.x = -Math.PI / 2;
    scaleMesh.position.set(0, 0.014, barZ);
    this.consoleDeck.add(scaleMesh);

    const scaleFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(barW + 0.04, 0.018, barH + 0.03)),
      darkFrameMat
    );
    scaleFrame.position.set(0, 0.004, barZ);
    this.consoleDeck.add(scaleFrame);

    // Sliding 3D Pointer Markers along the Speed Bar (2..12)
    const pointerGeo = this.trackGeo(new THREE.ConeGeometry(0.022, 0.052, 4));
    const blueAero = new THREE.Mesh(
      pointerGeo,
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0ea5e9',
          emissiveIntensity: 1.15,
          roughness: 0.2,
        })
      )
    );
    blueAero.rotation.x = Math.PI / 2;
    blueAero.position.set(this.speedToBarX(4), 0.036, barZ - 0.05);
    this.consoleDeck.add(blueAero);

    const orangeAero = new THREE.Mesh(
      pointerGeo,
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#fb923c',
          emissive: '#f97316',
          emissiveIntensity: 1.15,
          roughness: 0.2,
        })
      )
    );
    orangeAero.rotation.x = Math.PI / 2;
    orangeAero.position.set(this.speedToBarX(8), 0.036, barZ - 0.05);
    this.consoleDeck.add(orangeAero);

    const brakeMarkerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#ef4444',
        emissiveIntensity: 1.0,
        roughness: 0.2,
      })
    );
    const brakeMarker = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.024, 0.032, 0.06)),
      brakeMarkerMat
    );
    brakeMarker.position.set(this.speedToBarX(2), 0.028, barZ + 0.045);
    this.consoleDeck.add(brakeMarker);

    const speedPip = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.024, 14, 14)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#fef08a',
          emissive: '#facc15',
          emissiveIntensity: 1.4,
        })
      )
    );
    speedPip.position.set(this.speedToBarX(6), 0.034, barZ);
    speedPip.visible = false;
    this.consoleDeck.add(speedPip);

    // Dual Engine Thrust Lever Quadrant Box
    const quadBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.46, 0.045, 0.34)),
      darkFrameMat
    );
    quadBase.position.set(0, 0.022, 0.11);
    this.consoleDeck.add(quadBase);

    // Recessed twin guide slots
    const slotGeo = this.trackGeo(new THREE.BoxGeometry(0.032, 0.012, 0.26));
    const slotMat = this.trackMat(new THREE.MeshBasicMaterial({ color: '#03060c' }));
    const slotL = new THREE.Mesh(slotGeo, slotMat);
    slotL.position.set(-0.09, 0.046, 0.11);
    const slotR = new THREE.Mesh(slotGeo, slotMat);
    slotR.position.set(0.09, 0.046, 0.11);
    this.consoleDeck.add(slotL, slotR);

    const buildThrustLever = (x: number, accentHex: string): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.03, 0.11);

      const stalk = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.014, 0.017, 0.22, 12)),
        alloyMat
      );
      stalk.position.y = 0.11;
      pivot.add(stalk);

      // Boeing-style horizontal cylindrical thrust grip
      const gripMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#1e293b',
          roughness: 0.35,
          metalness: 0.5,
        })
      );
      const grip = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.13, 14)),
        gripMat
      );
      grip.rotation.z = Math.PI / 2;
      grip.position.y = 0.215;
      pivot.add(grip);

      // Glowing collar ring on thrust handle
      const ring = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.03, 0.006, 8, 18)),
        this.trackMat(
          new THREE.MeshStandardMaterial({
            color: accentHex,
            emissive: accentHex,
            emissiveIntensity: 0.9,
          })
        )
      );
      ring.rotation.y = Math.PI / 2;
      ring.position.y = 0.215;
      pivot.add(ring);

      this.consoleDeck.add(pivot);
      return pivot;
    };

    const throttleL = buildThrustLever(-0.09, '#0ea5e9');
    const throttleR = buildThrustLever(0.09, '#f97316');

    // Engine mandatory dice sockets flanking the throttle quadrant
    this.createDiceSlot(this.consoleDeck, 'engine_pilot', -0.57, 0.12, 'ENG L', '1-6', '#0ea5e9', true);
    this.createDiceSlot(this.consoleDeck, 'engine_copilot', 0.57, 0.12, 'ENG R', '1-6', '#f97316', true);

    return {
      throttleL,
      throttleR,
      blueAero,
      orangeAero,
      brakeMarker,
      brakeMarkerMat,
      speedPip,
    };
  }

  private speedToBarX(val: number): number {
    const clamped = Math.max(2, Math.min(12, val));
    const norm = (clamped - 2) / 10;
    return -0.39 + norm * 0.78;
  }

  private buildCoffeeAndReroll(
    alloyMat: THREE.Material,
    darkFrameMat: THREE.Material
  ): { cap: THREE.Mesh; capMat: THREE.MeshStandardMaterial } {
    // Label cleanly on the left; 3 cupholders sit side-by-side to the right of the label (zero overlap!)
    this.addLabelPlate(this.consoleDeck, 'COFFEE · 咖啡 (±1)', 'ANY DIE', '#a855f7', -0.41, 0.36, 0.58, 0.088);

    const coffeeXs = [-0.57, -0.21, 0.15];
    const cupholderXs = [-0.01, 0.11, 0.23];
    const coffeeSlots: SlotId[] = ['coffee_1', 'coffee_2', 'coffee_3'];

    const mugBodyGeo = this.trackGeo(new THREE.CylinderGeometry(0.039, 0.032, 0.085, 18));
    const mugTopGeo = this.trackGeo(new THREE.CircleGeometry(0.035, 16));
    const handleGeo = this.trackGeo(new THREE.TorusGeometry(0.019, 0.0055, 8, 16, Math.PI));
    const holderGeo = this.trackGeo(new THREE.TorusGeometry(0.044, 0.007, 8, 22));

    const porcelainMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.24,
        metalness: 0.08,
      })
    );
    const espressoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3b1d0a',
        roughness: 0.28,
        emissive: '#451a03',
        emissiveIntensity: 0.22,
      })
    );

    coffeeSlots.forEach((slotId, idx) => {
      const cx = coffeeXs[idx];
      this.createDiceSlot(this.consoleDeck, slotId, cx, 0.61, `COF ${idx + 1}`, '☕', '#c084fc', false);

      // Recessed cupholder well cleanly beside the Coffee header plate
      const hx = cupholderXs[idx];
      const holder = new THREE.Mesh(holderGeo, alloyMat);
      holder.rotation.x = Math.PI / 2;
      holder.position.set(hx, 0.012, 0.36);
      this.consoleDeck.add(holder);

      const mugGroup = new THREE.Group();
      mugGroup.position.set(hx, 0.012, 0.36);

      const mugBody = new THREE.Mesh(mugBodyGeo, porcelainMat);
      mugBody.position.y = 0.043;
      mugGroup.add(mugBody);

      const espresso = new THREE.Mesh(mugTopGeo, espressoMat);
      espresso.rotation.x = -Math.PI / 2;
      espresso.position.y = 0.082;
      mugGroup.add(espresso);

      const handle = new THREE.Mesh(handleGeo, porcelainMat);
      handle.position.set(0.038, 0.044, 0);
      handle.rotation.z = -Math.PI / 2;
      mugGroup.add(handle);

      // Gentle rising steam sprites above the mug
      const steamSprites: THREE.Sprite[] = [];
      for (let s = 0; s < 2; s++) {
        const sMat = this.trackMat(
          new THREE.SpriteMaterial({
            map: this.textures.steamSpriteMap,
            transparent: true,
            opacity: 0.45,
            depthWrite: false,
          })
        );
        const sp = new THREE.Sprite(sMat);
        sp.scale.set(0.075, 0.075, 1);
        sp.position.set(0, 0.11 + s * 0.055, 0);
        mugGroup.add(sp);
        steamSprites.push(sp);
      }

      mugGroup.scale.setScalar(0.001);
      mugGroup.visible = false;
      this.consoleDeck.add(mugGroup);

      this.coffeeMugs.push({
        group: mugGroup,
        steamSprites,
        currentScale: 0,
        targetScale: 0,
      });
    });

    // Physical Glowing Amber REROLL Pushbutton (right side of rear pedestal)
    const rerollGroup = new THREE.Group();
    rerollGroup.position.set(0.57, 0.01, 0.61);
    this.consoleDeck.add(rerollGroup);

    this.addLabelPlate(this.consoleDeck, 'REROLL', '重掷骰子', '#facc15', 0.57, 0.36, 0.4, 0.088);

    const guardCollar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.28, 0.036, 0.28)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          map: this.textures.hazardStripeMap,
          roughness: 0.45,
          metalness: 0.2,
        })
      )
    );
    guardCollar.position.y = 0.018;
    rerollGroup.add(guardCollar);

    const innerWell = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.22, 0.042, 0.22)),
      darkFrameMat
    );
    innerWell.position.y = 0.022;
    rerollGroup.add(innerWell);

    const capMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#facc15',
        emissiveIntensity: 0.35,
        roughness: 0.22,
        metalness: 0.18,
      })
    );
    const cap = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.185, 0.055, 0.185)), capMat);
    cap.position.y = 0.055;
    rerollGroup.add(cap);

    // Crisp "↻" cap top plate
    const rerollIconTex = this.textures.createSocketFloorTexture('REROLL', '↻', '#fde047', false);
    const capTop = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.165, 0.165)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: rerollIconTex }))
    );
    capTop.rotation.x = -Math.PI / 2;
    capTop.position.y = 0.0285;
    cap.add(capTop);

    // Raycast hitbox for Reroll button
    const rerollHitbox = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.32)),
      this.trackMat(new THREE.MeshBasicMaterial({ visible: false }))
    );
    rerollHitbox.position.y = 0.06;
    rerollHitbox.userData = { kind: 'reroll' };
    rerollGroup.add(rerollHitbox);
    this.interactiveMeshes.push(rerollHitbox);

    return { cap, capMat };
  }

  private buildPilotWing(
    brushedMat: THREE.Material,
    alloyMat: THREE.Material,
    darkFrameMat: THREE.Material
  ): void {
    // Strictly COPLANAR with center pedestal (y = 0, rotation.y = 0): x ∈ [-2.14, -0.98], 0.06 seam gap to center (-0.92)!
    const wing = new THREE.Group();
    wing.position.set(-1.56, 0.0, 0.02);
    wing.rotation.y = 0;
    this.consoleDeck.add(wing);

    const panel = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(1.16, 0.12, 1.68, 2, 0.018)),
      brushedMat
    );
    panel.position.set(0, -0.06, 0);
    wing.add(panel);

    // Restrained Pilot header stencil
    this.addLabelPlate(wing, 'PILOT · 机长', 'RADIO / GEAR / BRAKE', '#0ea5e9', 0, -0.74, 1.08, 0.11);

    // VHF Radio Display + Socket (worldAspect accounts for consoleDeck scale 0.94 / 0.84 -> 1:1 square texels!)
    const vhfTex = this.textures.createRadioDisplayTexture(
      '118.75',
      'VHF 1 · PILOT',
      '#38bdf8',
      (0.62 * 0.94) / (0.15 * 0.84)
    );
    const vhfScreen = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.62, 0.15)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: vhfTex, color: '#dce6f2' }))
    );
    vhfScreen.rotation.x = -Math.PI / 2;
    vhfScreen.position.set(-0.22, 0.012, -0.51);
    wing.add(vhfScreen);

    this.createDiceSlot(wing, 'radio_pilot', 0.31, -0.51, 'RADIO', '1-6', '#38bdf8', false);

    // Landing Gear Bank (gear_1, gear_2, gear_3) — wide vertical clearance between header, compact toggles & sockets
    this.addLabelPlate(wing, 'LANDING GEAR · 起落架', 'DEPLOY ALL 3', '#22c55e', 0, -0.29, 1.06, 0.085);
    const gearSpecs: Array<{ id: SlotId; x: number; req: string }> = [
      { id: 'gear_1', x: -0.35, req: '1-2' },
      { id: 'gear_2', x: 0.0, req: '3-4' },
      { id: 'gear_3', x: 0.35, req: '5-6' },
    ];

    const toggleBaseGeo = this.trackGeo(new THREE.BoxGeometry(0.075, 0.02, 0.075));
    const stalkGeo = this.trackGeo(new THREE.CylinderGeometry(0.01, 0.013, 0.072, 10));
    const wheelKnobGeo = this.trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 14));
    const ledGeo = this.trackGeo(new THREE.SphereGeometry(0.016, 12, 12));

    for (const spec of gearSpecs) {
      this.createDiceSlot(wing, spec.id, spec.x, 0.07, 'GEAR', spec.req, '#0ea5e9', false);

      // Compact physical toggle switch cleanly separated below header plate
      const swGroup = new THREE.Group();
      swGroup.position.set(spec.x, 0.01, -0.12);
      wing.add(swGroup);

      const base = new THREE.Mesh(toggleBaseGeo, darkFrameMat);
      swGroup.add(base);

      const pivot = new THREE.Group();
      pivot.position.y = 0.01;
      const stalk = new THREE.Mesh(stalkGeo, alloyMat);
      stalk.position.y = 0.036;
      const wheelKnob = new THREE.Mesh(wheelKnobGeo, alloyMat);
      wheelKnob.rotation.z = Math.PI / 2;
      wheelKnob.position.y = 0.074;
      pivot.add(stalk, wheelKnob);
      pivot.rotation.x = 0.48; // retracted (angled down/back)
      swGroup.add(pivot);

      const ledMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#1e293b',
          emissive: '#22c55e',
          emissiveIntensity: 0.08,
          roughness: 0.25,
        })
      );
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(0.062, 0.014, 0);
      swGroup.add(led);

      this.gearRigs.push({
        pivot,
        ledMat,
        currentAngle: 0.48,
        targetAngle: 0.48,
      });
    }

    // Autobrake Guarded Switch Bank (brake_1, brake_2, brake_3)
    this.addLabelPlate(wing, 'AUTOBRAKES · 刹车系统', 'ORDER: 2 → 4 → 6', '#ef4444', 0, 0.27, 1.06, 0.085);
    const brakeSpecs: Array<{ id: SlotId; x: number; req: string }> = [
      { id: 'brake_1', x: -0.35, req: '2' },
      { id: 'brake_2', x: 0.0, req: '4' },
      { id: 'brake_3', x: 0.35, req: '6' },
    ];

    const coverGeo = this.trackGeo(new THREE.BoxGeometry(0.072, 0.036, 0.078));
    const redGuardMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#7f1d1d',
        roughness: 0.18,
        metalness: 0.12,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 0.68,
      })
    );

    for (const spec of brakeSpecs) {
      this.createDiceSlot(wing, spec.id, spec.x, 0.63, 'BRAKE', spec.req, '#ef4444', false);

      const brkGroup = new THREE.Group();
      brkGroup.position.set(spec.x, 0.01, 0.44);
      wing.add(brkGroup);

      const base = new THREE.Mesh(toggleBaseGeo, darkFrameMat);
      brkGroup.add(base);

      const togglePivot = new THREE.Group();
      togglePivot.position.y = 0.01;
      const stalk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.009, 0.011, 0.062, 10)), alloyMat);
      stalk.position.y = 0.031;
      togglePivot.add(stalk);
      togglePivot.rotation.x = 0.45;
      brkGroup.add(togglePivot);

      // Hinged crimson safety guard cover
      const coverPivot = new THREE.Group();
      coverPivot.position.set(0, 0.014, -0.038);
      const cover = new THREE.Mesh(coverGeo, redGuardMat);
      cover.position.set(0, 0.018, 0.038);
      coverPivot.add(cover);
      brkGroup.add(coverPivot);

      const ledMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#3f1515',
          emissive: '#ef4444',
          emissiveIntensity: 0.12,
          roughness: 0.25,
        })
      );
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(0.064, 0.014, 0);
      brkGroup.add(led);

      this.brakeRigs.push({
        coverPivot,
        togglePivot,
        ledMat,
        currentCover: 0,
        targetCover: 0,
        currentToggle: 0.45,
        targetToggle: 0.45,
      });
    }
  }

  private buildCopilotWing(
    brushedMat: THREE.Material,
    alloyMat: THREE.Material,
    darkFrameMat: THREE.Material
  ): void {
    // Strictly COPLANAR with center pedestal (y = 0, rotation.y = 0): x ∈ [+0.98, +2.14], 0.06 seam gap to center (+0.92)!
    const wing = new THREE.Group();
    wing.position.set(1.56, 0.0, 0.02);
    wing.rotation.y = 0;
    this.consoleDeck.add(wing);

    const panel = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(1.16, 0.12, 1.68, 2, 0.018)),
      brushedMat
    );
    panel.position.set(0, -0.06, 0);
    wing.add(panel);

    this.addLabelPlate(wing, 'CO-PILOT · 副机长', 'DUAL VHF / FLAPS 1-4', '#f97316', 0, -0.74, 1.08, 0.11);

    // Dual VHF Radio Display + 2 Sockets (exact 8.77:1 aspect matches 0.98 x 0.125 on consoleDeck -> ZERO stretch!)
    const vhfTex = this.textures.createRadioDisplayTexture(
      '121.90',
      'VHF 2 · CO-PILOT',
      '#fb923c',
      (0.98 * 0.94) / (0.125 * 0.84)
    );
    const vhfScreen = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.98, 0.125)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: vhfTex, color: '#dce6f2' }))
    );
    vhfScreen.rotation.x = -Math.PI / 2;
    vhfScreen.position.set(0, 0.012, -0.58);
    wing.add(vhfScreen);

    this.createDiceSlot(wing, 'radio_copilot_1', -0.25, -0.36, 'VHF 1', '1-6', '#fb923c', false);
    this.createDiceSlot(wing, 'radio_copilot_2', 0.25, -0.36, 'VHF 2', '1-6', '#fb923c', false);

    // Flaps Lever Bank (flap_1 .. flap_4 in crisp 2x2 grid with mechanical sliders)
    this.addLabelPlate(wing, 'WING FLAPS · 襟翼序列', 'ORDER: 1 → 2 → 3 → 4', '#f97316', 0, -0.13, 1.06, 0.085);

    const flapSpecs: Array<{ id: SlotId; x: number; z: number; req: string; idx: number }> = [
      { id: 'flap_1', x: -0.27, z: 0.14, req: '1-2', idx: 1 },
      { id: 'flap_2', x: 0.27, z: 0.14, req: '2-3', idx: 2 },
      { id: 'flap_3', x: -0.27, z: 0.61, req: '4-5', idx: 3 },
      { id: 'flap_4', x: 0.27, z: 0.61, req: '5-6', idx: 4 },
    ];

    const trackGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.018, 0.22));
    const leverStalkGeo = this.trackGeo(new THREE.BoxGeometry(0.016, 0.072, 0.02));
    const flapHeadGeo = this.trackGeo(new THREE.BoxGeometry(0.068, 0.018, 0.032));
    const ledGeo = this.trackGeo(new THREE.SphereGeometry(0.016, 12, 12));

    for (const spec of flapSpecs) {
      this.createDiceSlot(wing, spec.id, spec.x, spec.z, `FLAP ${spec.idx}`, spec.req, '#f97316', false);

      // Slotted mechanical flap lever right next to socket
      const sideX = spec.x < 0 ? spec.x - 0.19 : spec.x + 0.19;
      const track = new THREE.Mesh(trackGeo, darkFrameMat);
      track.position.set(sideX, 0.009, spec.z);
      wing.add(track);

      const lever = new THREE.Group();
      lever.position.set(sideX, 0.014, spec.z - 0.06);
      const stalk = new THREE.Mesh(leverStalkGeo, alloyMat);
      stalk.position.y = 0.036;
      const head = new THREE.Mesh(flapHeadGeo, alloyMat);
      head.position.y = 0.074;
      lever.add(stalk, head);
      wing.add(lever);

      const ledMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#1e293b',
          emissive: '#22c55e',
          emissiveIntensity: 0.08,
          roughness: 0.25,
        })
      );
      const led = new THREE.Mesh(ledGeo, ledMat);
      led.position.set(sideX, 0.022, spec.z - 0.125);
      wing.add(led);

      this.flapRigs.push({
        lever,
        ledMat,
        baseZ: spec.z - 0.06,
        currentOffset: 0,
        targetOffset: 0,
      });
    }
  }

  private buildDiceTrays(
    darkFrameMat: THREE.Material,
    alloyMat: THREE.Material,
    leatherMat: THREE.Material
  ): void {
    // Positioned cleanly FORWARD of Tier C console front lip (consoleFrontZ <= +0.04; trayBackZ >= +0.145 -> +0.105 clean gap!)
    this.diceTrayGroup.position.set(0, -0.095, 0.325);
    this.diceTrayGroup.rotation.x = 0.15;
    this.root.add(this.diceTrayGroup);

    // Compact unified foreground flight knee-tray housing (beveled molded bezel lip)
    const trayHousing = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(1.9, 0.088, 0.36, 2, 0.014)),
      leatherMat
    );
    trayHousing.position.set(0, -0.044, 0);
    this.diceTrayGroup.add(trayHousing);

    // Left Pilot felt tray well (cobalt tint)
    const pilotWell = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.84, 0.015, 0.28)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#082036',
          roughness: 0.88,
          emissive: '#075985',
          emissiveIntensity: 0.14,
        })
      )
    );
    pilotWell.position.set(-0.46, 0.002, 0);
    this.diceTrayGroup.add(pilotWell);

    // Right Co-Pilot felt tray well (warm amber tint)
    const copilotWell = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.84, 0.015, 0.28)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#2c1408',
          roughness: 0.88,
          emissive: '#9a3412',
          emissiveIntensity: 0.14,
        })
      )
    );
    copilotWell.position.set(0.46, 0.002, 0);
    this.diceTrayGroup.add(copilotWell);

    // Brushed metallic front & back bumper trim lips cleanly framing the knee tray
    const frontLip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.92, 0.032, 0.028)),
      alloyMat
    );
    frontLip.position.set(0, 0.012, 0.172);
    const backLip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.92, 0.024, 0.024)),
      darkFrameMat
    );
    backLip.position.set(0, 0.009, -0.172);
    this.diceTrayGroup.add(frontLip, backLip);

    // Smoked translucent polycarbonate Radio Silence Divider (clearcoat alpha — zero transmission double-render!)
    const dividerGlass = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.024, 0.205, 0.32)),
      this.trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#0f172a',
          roughness: 0.14,
          metalness: 0.12,
          clearcoat: 0.9,
          clearcoatRoughness: 0.08,
          transparent: true,
          opacity: 0.56,
        })
      )
    );
    dividerGlass.position.set(0, 0.102, 0);
    this.diceTrayGroup.add(dividerGlass);

    const dividerBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.052, 0.026, 0.34)),
      darkFrameMat
    );
    dividerBase.position.set(0, 0.013, 0);
    this.diceTrayGroup.add(dividerBase);

    const dividerTopStrip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.03, 0.015, 0.31)),
      this.privacyStripMat
    );
    dividerTopStrip.position.set(0, 0.208, 0);
    this.diceTrayGroup.add(dividerTopStrip);

    // Create 4 dice anchor slots for Pilot (left) and 4 for Co-Pilot (right), centered cleanly inside wells
    const pilotXs = [-0.74, -0.55, -0.36, -0.17];
    const copilotXs = [0.17, 0.36, 0.55, 0.74];

    for (const x of pilotXs) {
      const anchor = new THREE.Object3D();
      anchor.position.set(x, 0.088, 0.0);
      this.diceTrayGroup.add(anchor);
      this.trayAnchors.pilot.push(anchor);
    }

    for (const x of copilotXs) {
      const anchor = new THREE.Object3D();
      anchor.position.set(x, 0.088, 0.0);
      this.diceTrayGroup.add(anchor);
      this.trayAnchors.copilot.push(anchor);
    }
  }

  private addLabelPlate(
    parent: THREE.Object3D,
    title: string,
    subtitle: string,
    accentHex: string,
    x: number,
    z: number,
    width: number,
    height: number
  ): void {
    // Account for consoleDeck non-uniform scale (0.94 X, 0.84 Z) so every label plate has EXACT 1:1 square texels!
    const worldAspect = (width * 0.94) / (height * 0.84);
    const tex = this.textures.createLabelPlateTexture(title, subtitle, accentHex, worldAspect);
    const mat = this.trackMat(new THREE.MeshBasicMaterial({ map: tex, color: '#e6eef8' }));
    const mesh = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(width, height)), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.008, z);
    parent.add(mesh);
  }

  private createDiceSlot(
    parent: THREE.Object3D,
    slotId: SlotId,
    x: number,
    z: number,
    topLabel: string,
    centerHint: string,
    accentHex: string,
    mandatory: boolean
  ): void {
    const socketGroup = new THREE.Group();
    socketGroup.position.set(x, 0.004, z);
    parent.add(socketGroup);

    const accentColor = new THREE.Color(accentHex);

    // Recessed socket outer rim housing
    const outerRim = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.26, 0.022, 0.26)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#1e293b',
          roughness: 0.42,
          metalness: 0.72,
        })
      )
    );
    outerRim.position.y = 0.004;
    socketGroup.add(outerRim);

    // Crisp recessed floor legend (allowed values & role mark)
    const floorTex = this.textures.createSocketFloorTexture(topLabel, centerHint, accentHex, mandatory);
    const floorMesh = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.225, 0.225)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: floorTex }))
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0.017;
    socketGroup.add(floorMesh);

    // Glowing interactive perimeter ring (pulses bright when legal or hovered!)
    const ringShape = new THREE.Shape();
    const o = 0.14;
    const i = 0.118;
    ringShape.moveTo(-o, -o);
    ringShape.lineTo(o, -o);
    ringShape.lineTo(o, o);
    ringShape.lineTo(-o, o);
    ringShape.closePath();

    const hole = new THREE.Path();
    hole.moveTo(-i, -i);
    hole.lineTo(i, -i);
    hole.lineTo(i, i);
    hole.lineTo(-i, i);
    hole.closePath();
    ringShape.holes.push(hole);

    const ringGeo = this.trackGeo(new THREE.ShapeGeometry(ringShape));
    const ringMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: accentColor.clone(),
        emissive: accentColor.clone(),
        emissiveIntensity: 0.18,
        roughness: 0.2,
        metalness: 0.2,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.022;
    socketGroup.add(ringMesh);

    // Exact anchor where a placed 3D die settles cleanly inside the socket
    const dieAnchor = new THREE.Object3D();
    dieAnchor.position.set(0, 0.095, 0);
    socketGroup.add(dieAnchor);

    // Generous raycastable hitbox
    const hitboxMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.31, 0.15, 0.31)),
      this.trackMat(new THREE.MeshBasicMaterial({ visible: false }))
    );
    hitboxMesh.position.y = 0.065;
    hitboxMesh.userData = { kind: 'slot', slotId };
    socketGroup.add(hitboxMesh);
    this.interactiveMeshes.push(hitboxMesh);

    this.slotVisuals.set(slotId, {
      slotId,
      accentColor,
      socketGroup,
      ringMesh,
      ringMat,
      hitboxMesh,
      dieAnchor,
      isLegal: false,
      isOccupied: false,
      isMandatoryEmpty: false,
    });
  }

  public getSlotWorldTransform(slotId: SlotId, outPos: THREE.Vector3, outQuat: THREE.Quaternion): boolean {
    const visual = this.slotVisuals.get(slotId);
    if (!visual) return false;
    visual.dieAnchor.getWorldPosition(outPos);
    visual.dieAnchor.getWorldQuaternion(outQuat);
    return true;
  }

  public getTrayAnchorWorldTransform(
    role: Role,
    index: number,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): boolean {
    const anchor = this.trayAnchors[role][index];
    if (!anchor) return false;
    anchor.getWorldPosition(outPos);
    anchor.getWorldQuaternion(outQuat);
    return true;
  }

  /** Returns live world position of the Airbus sidestick handle grip for 3D crew IK. */
  public getSidestickGripWorldPos(role: Role, outPos: THREE.Vector3): boolean {
    const stick = role === 'pilot' ? this.leftSidestick : this.rightSidestick;
    stick.updateWorldMatrix(true, false);
    outPos.set(0, 0.21, 0.02);
    stick.localToWorld(outPos);
    return true;
  }

  /** Returns live world position of the physical cockpit switch/throttle/lever/mug linked to `slotId`. */
  public getControlOperateWorldPos(slotId: SlotId, outPos: THREE.Vector3): boolean {
    if (slotId === 'engine_pilot') {
      this.throttleLeft.updateWorldMatrix(true, false);
      outPos.set(0, 0.215, 0);
      this.throttleLeft.localToWorld(outPos);
      return true;
    }
    if (slotId === 'engine_copilot') {
      this.throttleRight.updateWorldMatrix(true, false);
      outPos.set(0, 0.215, 0);
      this.throttleRight.localToWorld(outPos);
      return true;
    }
    if (slotId === 'gear_1' || slotId === 'gear_2' || slotId === 'gear_3') {
      const idx = slotId === 'gear_1' ? 0 : slotId === 'gear_2' ? 1 : 2;
      const rig = this.gearRigs[idx];
      if (rig) {
        rig.pivot.updateWorldMatrix(true, false);
        outPos.set(0, 0.075, 0);
        rig.pivot.localToWorld(outPos);
        return true;
      }
    }
    if (slotId === 'brake_1' || slotId === 'brake_2' || slotId === 'brake_3') {
      const idx = slotId === 'brake_1' ? 0 : slotId === 'brake_2' ? 1 : 2;
      const rig = this.brakeRigs[idx];
      if (rig) {
        rig.togglePivot.updateWorldMatrix(true, false);
        outPos.set(0, 0.055, 0);
        rig.togglePivot.localToWorld(outPos);
        return true;
      }
    }
    if (slotId === 'flap_1' || slotId === 'flap_2' || slotId === 'flap_3' || slotId === 'flap_4') {
      const idx =
        slotId === 'flap_1' ? 0 : slotId === 'flap_2' ? 1 : slotId === 'flap_3' ? 2 : 3;
      const rig = this.flapRigs[idx];
      if (rig) {
        rig.lever.updateWorldMatrix(true, false);
        outPos.set(0, 0.075, 0);
        rig.lever.localToWorld(outPos);
        return true;
      }
    }
    if (slotId === 'coffee_1' || slotId === 'coffee_2' || slotId === 'coffee_3') {
      const idx = slotId === 'coffee_1' ? 0 : slotId === 'coffee_2' ? 1 : 2;
      const mug = this.coffeeMugs[idx];
      if (mug) {
        mug.group.updateWorldMatrix(true, false);
        outPos.set(0, 0.085, 0);
        mug.group.localToWorld(outPos);
        return true;
      }
    }
    const visual = this.slotVisuals.get(slotId);
    if (!visual) return false;
    visual.dieAnchor.getWorldPosition(outPos);
    return true;
  }

  /** Returns live world position of the amber Reroll pushbutton cap. */
  public getRerollWorldPos(outPos: THREE.Vector3): boolean {
    this.rerollCap.updateWorldMatrix(true, false);
    outPos.set(0, 0.035, 0);
    this.rerollCap.localToWorld(outPos);
    return true;
  }

  public setHoveredSlot(slotId: SlotId | null): void {
    this.hoveredSlotId = slotId;
  }

  public setRerollHovered(hovered: boolean): void {
    this.rerollHovered = hovered;
  }

  public triggerRerollPress(): void {
    this.rerollPressAnim = 1.0;
  }

  private applyAreaHighlightFrames(area: TutorialHighlightArea | null): void {
    for (const f of this.areaFrames) {
      f.visible = false;
      f.parent?.remove(f);
    }
    if (!area) return;

    const placeOnConsole = (
      idx: number,
      x: number,
      z: number,
      w: number,
      d: number,
      rotY = 0
    ) => {
      const frame = this.areaFrames[idx];
      if (!frame) return;
      this.consoleDeck.add(frame);
      frame.position.set(x, 0.038, z);
      frame.rotation.set(0, rotY, 0);
      frame.scale.set(w, 1, d);
      frame.visible = true;
    };

    switch (area) {
      case 'flight_strip': {
        // Highlight the upper 3 main MIP glass displays (PFD + ND Radar + ECAM)
        const frame = this.areaFrames[0];
        this.root.add(frame);
        frame.position.set(0, 0.89, -1.66);
        frame.rotation.set(Math.PI / 2 - 0.08, 0, 0);
        frame.scale.set(3.56, 1, 0.48);
        frame.visible = true;
        break;
      }
      case 'axis':
        placeOnConsole(0, 0, -0.45, 1.66, 0.56);
        break;
      case 'engines':
        placeOnConsole(0, 0, 0.05, 1.66, 0.54);
        break;
      case 'radio':
        placeOnConsole(0, -1.56, -0.5, 1.08, 0.34, 0);
        placeOnConsole(1, 1.56, -0.46, 1.08, 0.48, 0);
        break;
      case 'gear_flaps_brakes':
        placeOnConsole(0, -1.56, 0.3, 1.12, 1.04, 0);
        placeOnConsole(1, 1.56, 0.36, 1.12, 0.96, 0);
        break;
      case 'coffee_reroll':
        placeOnConsole(0, 0, 0.54, 1.66, 0.48);
        break;
    }
  }

  public syncState(
    state: ClientGameState | null,
    scenario: AirportScenario,
    legalSlots: SlotId[],
    recommendedSlotId: SlotId | null = null,
    tutorialHighlightArea: TutorialHighlightArea | null = null
  ): void {
    const legalSet = new Set<SlotId>(legalSlots);
    const isPlaying = Boolean(state && state.phase !== 'lobby');

    // Update 6-station Cockpit Instrument Tour area highlight frames
    const nextArea = isPlaying ? tutorialHighlightArea : null;
    if (nextArea !== this.tutorialHighlightArea) {
      this.tutorialHighlightArea = nextArea;
      this.applyAreaHighlightFrames(nextArea);
    }

    // Attach pooled emerald tutorial spotlight beacon directly onto the target slot's socketGroup
    const nextRec = isPlaying && recommendedSlotId && this.slotVisuals.has(recommendedSlotId) ? recommendedSlotId : null;
    if (nextRec !== this.recommendedSlotId) {
      this.recommendedSlotId = nextRec;
      if (nextRec) {
        const targetVisual = this.slotVisuals.get(nextRec);
        if (targetVisual) {
          targetVisual.socketGroup.add(this.tutorialBeaconGroup);
          this.tutorialBeaconGroup.position.set(0, 0, 0);
          this.tutorialBeaconGroup.visible = true;
        }
      } else {
        this.tutorialBeaconGroup.visible = false;
        this.tutorialBeaconGroup.parent?.remove(this.tutorialBeaconGroup);
      }
    }

    // 1. Attitude sphere bank target (+axis rolls horizon counter-clockwise around console normal +Y)
    const axis = isPlaying && state ? state.axis : 0;
    this.targetAttitudeRoll = (axis * 18 * Math.PI) / 180;
    this.warningActive = Boolean(isPlaying && state && (Math.abs(state.axis) >= 2 || state.phase === 'lost'));

    // Attitude bezel color
    if (this.warningActive) {
      this.attitudeBezelMat.emissive.set('#ef4444');
    } else if (axis === 0) {
      this.attitudeBezelMat.emissive.set('#22c55e');
    } else {
      this.attitudeBezelMat.emissive.set('#38bdf8');
    }

    // Highlight active bank tick (-3..+3) with HDR glow
    const clampedAxis = Math.max(-3, Math.min(3, Math.round(axis)));
    this.bankTickMats.forEach((mat, idx) => {
      const mark = idx - 3;
      const active = mark === clampedAxis;
      const danger = Math.abs(mark) === 3;
      mat.emissiveIntensity = active ? 3.2 : danger ? 0.9 : 0.22;
      if (active) {
        mat.color.set('#ffffff');
      } else {
        mat.color.set(danger ? '#ef4444' : mark === 0 ? '#22c55e' : '#64748b');
      }
    });

    // 2. Engine Throttles & Speed / Aero / Brake Bar
    const engL = state?.slots.engine_pilot?.value;
    const engR = state?.slots.engine_copilot?.value;
    const fallbackVal = state?.lastSpeed ? state.lastSpeed / 2 : 3;
    this.targetThrottleL = ((engL ?? fallbackVal) - 1) / 5; // 0..1
    this.targetThrottleR = ((engR ?? fallbackVal) - 1) / 5; // 0..1

    const blueAero = state?.blueAero ?? 4;
    const orangeAero = state?.orangeAero ?? 8;
    const rawBrake = state?.brakeThreshold ?? 0;
    const effBrake = scenario.modules.iceBrakes ? Math.max(0, rawBrake - 1) : rawBrake;

    this.targetBlueAeroX = this.speedToBarX(blueAero);
    this.targetOrangeAeroX = this.speedToBarX(orangeAero);
    this.targetBrakeX = this.speedToBarX(Math.max(2, effBrake));
    this.brakeMarker.visible = rawBrake > 0;
    this.brakeMarkerMat.color.set(scenario.modules.iceBrakes ? '#38bdf8' : '#ef4444');
    this.brakeMarkerMat.emissive.set(scenario.modules.iceBrakes ? '#0ea5e9' : '#ef4444');

    const activeSpeed =
      engL !== undefined && engR !== undefined ? engL + engR : state?.lastSpeed ?? null;
    if (activeSpeed !== null) {
      this.speedPip.visible = true;
      this.speedPip.position.x = this.speedToBarX(activeSpeed);
    } else {
      this.speedPip.visible = false;
    }

    // 3. Gears toggle switches (HDR green LEDs)
    for (let i = 0; i < 3; i++) {
      const deployed = Boolean(state?.gears[i]);
      const rig = this.gearRigs[i];
      rig.targetAngle = deployed ? -0.45 : 0.48;
      rig.ledMat.color.set(deployed ? '#4ade80' : '#1e293b');
      rig.ledMat.emissive.set('#22c55e');
      rig.ledMat.emissiveIntensity = deployed ? 3.2 : 0.1;
    }

    // 4. Brakes guarded switches (sequential 1 -> 2 -> 3)
    const nextBrakeIdx = state ? state.brakes.findIndex((b) => !b) : 0;
    for (let i = 0; i < 3; i++) {
      const armed = Boolean(state?.brakes[i]);
      const isNext = i === nextBrakeIdx;
      const rig = this.brakeRigs[i];
      rig.targetCover = armed ? -1.45 : isNext ? -0.35 : 0;
      rig.targetToggle = armed ? -0.42 : 0.45;
      if (armed) {
        rig.ledMat.color.set('#4ade80');
        rig.ledMat.emissive.set('#22c55e');
        rig.ledMat.emissiveIntensity = 3.2;
      } else if (isNext) {
        rig.ledMat.color.set('#f87171');
        rig.ledMat.emissive.set('#ef4444');
        rig.ledMat.emissiveIntensity = 1.45;
      } else {
        rig.ledMat.color.set('#3f1515');
        rig.ledMat.emissive.set('#ef4444');
        rig.ledMat.emissiveIntensity = 0.12;
      }
    }

    // 5. Flaps mechanical levers
    for (let i = 0; i < 4; i++) {
      const deployed = Boolean(state?.flaps[i]);
      const rig = this.flapRigs[i];
      rig.targetOffset = deployed ? 0.12 : 0;
      rig.ledMat.color.set(deployed ? '#4ade80' : '#1e293b');
      rig.ledMat.emissive.set('#22c55e');
      rig.ledMat.emissiveIntensity = deployed ? 3.2 : 0.1;
    }

    // 6. Coffee mugs (0..3)
    const coffeeCount = state?.coffeeTokens ?? 0;
    for (let i = 0; i < 3; i++) {
      this.coffeeMugs[i].targetScale = i < coffeeCount ? 1 : 0;
    }

    // 7. Reroll pushbutton state
    this.rerollTokens = state?.rerollTokens ?? 0;

    // 8. Radio Silence Privacy Divider glow
    const inPlacement = state?.phase === 'placement' || state?.phase === 'rerolling';
    this.privacyStripMat.emissive.set(inPlacement ? '#f59e0b' : '#38bdf8');
    this.privacyStripMat.emissiveIntensity = inPlacement ? 1.25 : 0.25;

    // 9. Update all 20 interactive slots
    const mandatoryIds = new Set<SlotId>(['axis_pilot', 'axis_copilot', 'engine_pilot', 'engine_copilot']);
    for (const [slotId, vis] of this.slotVisuals) {
      vis.isLegal = legalSet.has(slotId);
      vis.isOccupied = Boolean(state?.slots[slotId]);
      vis.isMandatoryEmpty = Boolean(
        isPlaying && state?.phase === 'placement' && mandatoryIds.has(slotId) && !vis.isOccupied
      );
    }
  }

  public update(dt: number, elapsed: number): void {
    const safeDt = Math.min(dt, 0.05);
    const smooth = 1 - Math.exp(-safeDt / 0.11);

    // 1. Attitude sphere roll & synchronized Airbus sidestick roll deflection
    this.currentAttitudeRoll = THREE.MathUtils.lerp(this.currentAttitudeRoll, this.targetAttitudeRoll, smooth);
    this.attitudeSphere.rotation.y = this.currentAttitudeRoll;
    const stickRoll = THREE.MathUtils.clamp(-this.currentAttitudeRoll * 0.42, -0.26, 0.26);
    this.leftSidestick.rotation.z = stickRoll;
    this.rightSidestick.rotation.z = stickRoll;

    // Master Warning & Caution HDR strobes + restrained anodized Attitude bezel (glows ONLY on danger!)
    if (this.warningActive) {
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 9.5);
      this.warningLedMat.emissiveIntensity = 1.2 + pulse * 4.2;
      this.cautionLedMat.emissiveIntensity = 1.0 + (1 - pulse) * 3.0;
      this.attitudeBezelMat.emissiveIntensity = 0.9 + pulse * 2.2;
    } else {
      this.warningLedMat.emissiveIntensity = THREE.MathUtils.lerp(this.warningLedMat.emissiveIntensity, 0.16, smooth);
      this.cautionLedMat.emissiveIntensity = THREE.MathUtils.lerp(this.cautionLedMat.emissiveIntensity, 0.18, smooth);
      this.attitudeBezelMat.emissiveIntensity = THREE.MathUtils.lerp(this.attitudeBezelMat.emissiveIntensity, 0.06, smooth);
    }

    // 2. Dual engine throttle levers
    this.currentThrottleL = THREE.MathUtils.lerp(this.currentThrottleL, this.targetThrottleL, smooth);
    this.currentThrottleR = THREE.MathUtils.lerp(this.currentThrottleR, this.targetThrottleR, smooth);
    this.throttleLeft.rotation.x = THREE.MathUtils.lerp(0.45, -0.45, this.currentThrottleL);
    this.throttleRight.rotation.x = THREE.MathUtils.lerp(0.45, -0.45, this.currentThrottleR);

    // 3. Aero & Brake pointers on speed bar
    this.currentBlueAeroX = THREE.MathUtils.lerp(this.currentBlueAeroX, this.targetBlueAeroX, smooth);
    this.currentOrangeAeroX = THREE.MathUtils.lerp(this.currentOrangeAeroX, this.targetOrangeAeroX, smooth);
    this.currentBrakeX = THREE.MathUtils.lerp(this.currentBrakeX, this.targetBrakeX, smooth);
    this.blueAeroMarker.position.x = this.currentBlueAeroX;
    this.orangeAeroMarker.position.x = this.currentOrangeAeroX;
    this.brakeMarker.position.x = this.currentBrakeX;

    // 4. Mechanical gear switches, guarded brake covers, flap sliders
    for (const rig of this.gearRigs) {
      rig.currentAngle = THREE.MathUtils.lerp(rig.currentAngle, rig.targetAngle, smooth);
      rig.pivot.rotation.x = rig.currentAngle;
    }
    for (const rig of this.brakeRigs) {
      rig.currentCover = THREE.MathUtils.lerp(rig.currentCover, rig.targetCover, smooth);
      rig.currentToggle = THREE.MathUtils.lerp(rig.currentToggle, rig.targetToggle, smooth);
      rig.coverPivot.rotation.x = rig.currentCover;
      rig.togglePivot.rotation.x = rig.currentToggle;
    }
    for (const rig of this.flapRigs) {
      rig.currentOffset = THREE.MathUtils.lerp(rig.currentOffset, rig.targetOffset, smooth);
      rig.lever.position.z = rig.baseZ + rig.currentOffset;
    }

    // 5. Coffee mugs pop-in + rising steam sprites
    for (let i = 0; i < this.coffeeMugs.length; i++) {
      const mug = this.coffeeMugs[i];
      mug.currentScale = THREE.MathUtils.lerp(mug.currentScale, mug.targetScale, smooth);
      mug.group.visible = mug.currentScale > 0.02;
      if (mug.group.visible) {
        mug.group.scale.setScalar(mug.currentScale);
        mug.steamSprites.forEach((sp, sIdx) => {
          const cycle = (elapsed * 0.55 + i * 0.31 + sIdx * 0.5) % 1;
          sp.position.y = 0.11 + cycle * 0.16;
          sp.position.x = Math.sin(elapsed * 2.2 + i + sIdx) * 0.015;
          const fade = Math.sin(cycle * Math.PI);
          (sp.material as THREE.SpriteMaterial).opacity = fade * 0.42;
          const sc = 0.06 + cycle * 0.06;
          sp.scale.set(sc, sc, 1);
        });
      }
    }

    // 6. Reroll Pushbutton pulse & press depression
    if (this.rerollPressAnim > 0) {
      this.rerollPressAnim = Math.max(0, this.rerollPressAnim - safeDt * 4.5);
    }
    const pressOffset = Math.sin(this.rerollPressAnim * Math.PI) * 0.025;
    this.rerollCap.position.y = 0.055 - pressOffset;

    if (this.rerollTokens > 0) {
      const pulse = 0.65 + 0.35 * Math.sin(elapsed * 4.4);
      this.rerollCapMat.emissiveIntensity = (this.rerollHovered ? 3.2 : 1.75) * pulse;
      this.rerollCapMat.color.set('#facc15');
    } else {
      this.rerollCapMat.emissiveIntensity = 0.08;
      this.rerollCapMat.color.set('#57534e');
    }

    // 7. Interactive Slot Highlight Rings (Tutorial area frames + emerald spotlight + HDR legal pulse + hover surge)
    const fastPulse = 0.55 + 0.45 * Math.sin(elapsed * 5.6);
    if (this.tutorialHighlightArea !== null) {
      const aPulse = 0.5 + 0.5 * Math.sin(elapsed * 4.8);
      this.areaHighlightMat.emissiveIntensity = 1.9 + aPulse * 1.6;
      this.areaHighlightMat.opacity = 0.65 + aPulse * 0.32;
    }
    if (this.tutorialBeaconGroup.visible) {
      const bPulse = 0.5 + 0.5 * Math.sin(elapsed * 5.2);
      this.tutorialFrameMat.emissiveIntensity = 2.2 + bPulse * 1.6;
      this.tutorialFrameMat.opacity = 0.65 + bPulse * 0.32;
      this.tutorialFrameMesh.scale.setScalar(1.0 + bPulse * 0.08);
      const offset = 0.168 + bPulse * 0.022;
      for (let i = 0; i < this.tutorialCornerChevrons.length; i++) {
        const [sx, sz] = CORNER_SIGNS[i];
        this.tutorialCornerChevrons[i].position.set(sx * offset, 0.036, sz * offset);
      }
      this.tutorialPointerMesh.position.y = 0.22 + Math.sin(elapsed * 5.2) * 0.028;
      this.tutorialPointerMesh.rotation.y = elapsed * 2.0;
      this.tutorialPointerMat.emissiveIntensity = 2.0 + bPulse * 1.4;
    }

    for (const [slotId, vis] of this.slotVisuals) {
      const isHovered = this.hoveredSlotId === slotId;
      const isRecommended = this.recommendedSlotId === slotId;
      if (isRecommended) {
        const hoverBoost = isHovered ? 1.4 : 0.0;
        vis.ringMat.color.set(isHovered ? '#ecfdf5' : '#34d399');
        vis.ringMat.emissive.set('#10b981');
        vis.ringMat.emissiveIntensity = 2.2 + fastPulse * 1.4 + hoverBoost;
        vis.ringMat.opacity = 0.96;
        const targetSc = isHovered ? 1.15 : 1.05 + fastPulse * 0.07;
        vis.ringMesh.scale.setScalar(THREE.MathUtils.lerp(vis.ringMesh.scale.x, targetSc, smooth));
        vis.ringMesh.position.y = isHovered ? 0.034 : 0.026;
      } else if (vis.isLegal) {
        const hoverBoost = isHovered ? 1.8 : 0.0;
        vis.ringMat.color.set(isHovered ? '#ffffff' : '#4ade80').lerp(vis.accentColor, isHovered ? 0.2 : 0.4);
        vis.ringMat.emissive.set(isHovered ? '#fef08a' : '#22c55e').lerp(vis.accentColor, isHovered ? 0.15 : 0.35);
        vis.ringMat.emissiveIntensity = 1.65 + fastPulse * 1.55 + hoverBoost;
        vis.ringMat.opacity = 0.88 + fastPulse * 0.12;
        const targetSc = isHovered ? 1.13 : 1.02 + fastPulse * 0.05;
        vis.ringMesh.scale.setScalar(THREE.MathUtils.lerp(vis.ringMesh.scale.x, targetSc, smooth));
        vis.ringMesh.position.y = isHovered ? 0.032 : 0.024;
      } else if (vis.isMandatoryEmpty) {
        const warnPulse = 0.5 + 0.5 * Math.sin(elapsed * 2.8);
        vis.ringMat.color.set('#b45309');
        vis.ringMat.emissive.set('#d97706');
        vis.ringMat.emissiveIntensity = 0.18 + warnPulse * 0.38;
        vis.ringMat.opacity = 0.45 + warnPulse * 0.2;
        vis.ringMesh.scale.setScalar(THREE.MathUtils.lerp(vis.ringMesh.scale.x, 1.0, smooth));
        vis.ringMesh.position.y = 0.022;
      } else if (isHovered) {
        vis.ringMat.color.copy(vis.accentColor);
        vis.ringMat.emissive.copy(vis.accentColor);
        vis.ringMat.emissiveIntensity = 1.45;
        vis.ringMat.opacity = 0.85;
        vis.ringMesh.scale.setScalar(THREE.MathUtils.lerp(vis.ringMesh.scale.x, 1.06, smooth));
        vis.ringMesh.position.y = 0.024;
      } else {
        // Restrained dark anodized machined socket chamfer when idle (reserve vivid glow for active/legal/hovered!)
        vis.ringMat.color.set('#2a3545');
        vis.ringMat.emissive.set('#0f1722');
        vis.ringMat.emissiveIntensity = 0.03;
        vis.ringMat.opacity = vis.isOccupied ? 0.55 : 0.35;
        vis.ringMesh.scale.setScalar(THREE.MathUtils.lerp(vis.ringMesh.scale.x, 1.0, smooth));
        vis.ringMesh.position.y = 0.022;
      }
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
