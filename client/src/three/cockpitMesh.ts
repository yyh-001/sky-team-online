import * as THREE from 'three';
import type { AirportScenario, ClientGameState, Role, SlotId } from '../../../shared/types';
import type { CockpitTextureBank } from './textures';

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

  // Single pooled 3D tutorial spotlight beacon (outer emerald frame + 4 corner chevrons + hovering pointer)
  private readonly tutorialBeaconGroup = new THREE.Group();
  private readonly tutorialFrameMesh: THREE.Mesh;
  private readonly tutorialFrameMat: THREE.MeshStandardMaterial;
  private readonly tutorialCornerChevrons: THREE.Group[] = [];
  private readonly tutorialPointerMesh: THREE.Mesh;
  private readonly tutorialPointerMat: THREE.MeshStandardMaterial;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(private readonly textures: CockpitTextureBank) {
    // Shared multi-map PBR cockpit materials (Nano Banana 3 albedo + derived bump & roughness)
    // Satin aerospace finish with subtle cabin bounce lift so panels read rich gunmetal (never #000000)
    const brushedMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c4d0e0',
        map: textures.brushedMetalMap,
        bumpMap: textures.brushedMetalBump,
        bumpScale: 0.016,
        roughnessMap: textures.brushedMetalRoughness,
        roughness: 0.8,
        metalness: 0.44,
        emissive: '#0c131d',
        emissiveIntensity: 0.45,
        envMapIntensity: 0.85,
      })
    );

    const darkFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c0ccdc',
        map: textures.bulkheadMap,
        bumpMap: textures.bulkheadBump,
        bumpScale: 0.02,
        roughnessMap: textures.bulkheadRoughness,
        roughness: 0.78,
        metalness: 0.44,
        emissive: '#101824',
        emissiveIntensity: 0.58,
        envMapIntensity: 0.85,
      })
    );

    const trimAlloyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#7c8da3',
        roughness: 0.34,
        metalness: 0.74,
        emissive: '#0f1722',
        emissiveIntensity: 0.3,
        envMapIntensity: 1.0,
      })
    );

    const leatherMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c2ccd8',
        map: textures.glareshieldLeatherMap,
        bumpMap: textures.glareshieldLeatherBump,
        bumpScale: 0.014,
        roughnessMap: textures.glareshieldLeatherRoughness,
        roughness: 0.92,
        metalness: 0.06,
        emissive: '#0d141e',
        emissiveIntensity: 0.52,
        envMapIntensity: 0.65,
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

    // 3. Main Sloped Console Deck
    this.consoleDeck.position.set(0, 0.22, -0.84);
    this.consoleDeck.rotation.x = 0.39; // ~22.3 deg ergonomic tilt toward pilots
    this.root.add(this.consoleDeck);

    // Center Pedestal Plate
    const centerBaseGeo = this.trackGeo(new THREE.BoxGeometry(1.86, 0.12, 1.68));
    const centerBase = new THREE.Mesh(centerBaseGeo, brushedMat);
    centerBase.position.set(0, -0.06, 0.02);
    this.consoleDeck.add(centerBase);

    // Subtle glowing pilot/copilot divider rails on center pedestal
    const cyanRailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0ea5e9',
        emissive: '#0ea5e9',
        emissiveIntensity: 0.75,
        roughness: 0.35,
      })
    );
    const amberRailMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f97316',
        emissive: '#f97316',
        emissiveIntensity: 0.75,
        roughness: 0.35,
      })
    );
    const railGeo = this.trackGeo(new THREE.BoxGeometry(0.022, 0.014, 1.6));
    const leftRail = new THREE.Mesh(railGeo, cyanRailMat);
    leftRail.position.set(-0.92, 0.004, 0.02);
    const rightRail = new THREE.Mesh(railGeo, amberRailMat);
    rightRail.position.set(0.92, 0.004, 0.02);
    this.consoleDeck.add(leftRail, rightRail);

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
    // 1. Contoured Anti-Glare Glareshield Hood (lifted cleanly above upper glass displays)
    const glareTop = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.8, 0.12, 0.72)), leatherMat);
    glareTop.position.set(0, 1.02, -1.96);
    glareTop.rotation.x = 0.06;
    this.root.add(glareTop);

    // Front MCP Autopilot Glareshield Panel Face (backlit digital SPD/HDG/ALT/VS readouts)
    const mcpBacking = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.26, 0.16, 0.08)), frameMat);
    mcpBacking.position.set(0, 0.95, -1.62);
    mcpBacking.rotation.x = -0.1;
    this.root.add(mcpBacking);

    const mcpTex = this.textures.createMcpPanelTexture();
    const mcpFace = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(3.16, 0.145)),
      this.trackMat(new THREE.MeshBasicMaterial({ map: mcpTex, color: '#dce6f2' }))
    );
    mcpFace.position.set(0, 0.95, -1.576);
    mcpFace.rotation.x = -0.1;
    this.root.add(mcpFace);

    // 4 Sculpted 3D Machined Aluminum MCP Autopilot Rotary Knobs (SPD, HDG, ALT, V/S)
    const knobGeo = this.trackGeo(new THREE.CylinderGeometry(0.026, 0.028, 0.045, 16));
    for (const kx of [-1.14, -0.5, 0.5, 1.14]) {
      const knob = new THREE.Mesh(knobGeo, alloyMat);
      knob.rotation.x = Math.PI / 2 - 0.1;
      knob.position.set(kx, 0.905, -1.56);
      this.root.add(knob);
    }

    // Master Warning (Red) & Master Caution (Amber) Annunciators flanking the MCP panel
    const annGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 0.055, 0.036));
    const warnL = new THREE.Mesh(annGeo, this.warningLedMat);
    warnL.position.set(-1.76, 0.95, -1.59);
    const cautL = new THREE.Mesh(annGeo, this.cautionLedMat);
    cautL.position.set(-1.9, 0.95, -1.59);
    const warnR = new THREE.Mesh(annGeo, this.warningLedMat);
    warnR.position.set(1.76, 0.95, -1.59);
    const cautR = new THREE.Mesh(annGeo, this.cautionLedMat);
    cautR.position.set(1.9, 0.95, -1.59);
    this.root.add(warnL, cautL, warnR, cautR);

    // Subtle glowing Pilot cyan / Co-Pilot amber cove strips beneath glareshield lip
    const leftTube = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.5, 0.012, 0.015)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: '#38bdf8' }))
    );
    leftTube.position.set(-1.45, 0.87, -1.62);
    const rightTube = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.5, 0.012, 0.015)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: '#fb923c' }))
    );
    rightTube.position.set(1.45, 0.87, -1.62);
    this.root.add(leftTube, rightTube);

    // 2. Panoramic 3-Pane Airliner Windshield + Wrap-Around Side Windows (ZERO solid black sidebars!)
    // Slim Center Windshield Mullion Pillar + Standby Compass
    const centerPillar = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.105, 2.28, 0.14)),
      frameMat
    );
    centerPillar.position.set(0, 2.08, -2.26);
    centerPillar.rotation.x = -0.12;
    this.root.add(centerPillar);

    const compBox = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.14, 0.18)), frameMat);
    compBox.position.set(0, 2.52, -2.18);
    this.root.add(compBox);
    const compFace = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(0.16, 0.075)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#0c1f33',
          emissive: '#38bdf8',
          emissiveIntensity: 0.55,
          roughness: 0.15,
        })
      )
    );
    compFace.position.set(0, 2.52, -2.088);
    this.root.add(compFace);

    // Angled Front-Side A-Pillars framing panoramic front panes + open side cockpit windows!
    const aPillarGeo = this.trackGeo(new THREE.BoxGeometry(0.16, 2.38, 0.18));
    const leftAPillar = new THREE.Mesh(aPillarGeo, frameMat);
    leftAPillar.position.set(-2.55, 2.08, -2.1);
    leftAPillar.rotation.z = -0.18;
    leftAPillar.rotation.y = 0.35;
    const rightAPillar = new THREE.Mesh(aPillarGeo, frameMat);
    rightAPillar.position.set(2.55, 2.08, -2.1);
    rightAPillar.rotation.z = 0.18;
    rightAPillar.rotation.y = -0.35;
    this.root.add(leftAPillar, rightAPillar);

    // Machined metallic trim strips catching warm highlights on A-pillars
    const trimGeo = this.trackGeo(new THREE.BoxGeometry(0.025, 2.24, 0.03));
    const leftATrim = new THREE.Mesh(trimGeo, alloyMat);
    leftATrim.position.set(-2.46, 2.08, -2.02);
    leftATrim.rotation.z = -0.18;
    const rightATrim = new THREE.Mesh(trimGeo, alloyMat);
    rightATrim.position.set(2.46, 2.08, -2.02);
    rightATrim.rotation.z = 0.18;
    this.root.add(leftATrim, rightATrim);

    // Angled Side Window Sills extending outward along 16:9 side windows (sky visible above!)
    const sillGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 0.12, 3.2));
    const leftSill = new THREE.Mesh(sillGeo, leatherMat);
    leftSill.position.set(-3.38, 0.89, -0.78);
    leftSill.rotation.y = -0.42;
    const rightSill = new THREE.Mesh(sillGeo, leatherMat);
    rightSill.position.set(3.38, 0.89, -0.78);
    rightSill.rotation.y = 0.42;
    this.root.add(leftSill, rightSill);

    // Distant Side Window B-Pillars & Overhead Roof Arch
    const bPillarGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 2.5, 0.28));
    const leftBPillar = new THREE.Mesh(bPillarGeo, frameMat);
    leftBPillar.position.set(-4.25, 2.05, 0.55);
    const rightBPillar = new THREE.Mesh(bPillarGeo, frameMat);
    rightBPillar.position.set(4.25, 2.05, 0.55);
    this.root.add(leftBPillar, rightBPillar);

    const overhead = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(9.2, 0.55, 2.9)), frameMat);
    overhead.position.set(0, 3.26, -1.15);
    overhead.rotation.x = 0.1;
    this.root.add(overhead);

    // 3. Enclosed Lower Cockpit Interior Deck, Unified Pedestal Skirt & Dual Side Consoles
    // Continuous contoured lower deck & pedestal floor directly under the 3 interactive consoles (eliminates floating void!)
    const unifiedSkirt = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.6, 0.55, 2.45)),
      brushedMat
    );
    unifiedSkirt.position.set(0, -0.25, -0.72);
    unifiedSkirt.rotation.x = 0.34;
    this.root.add(unifiedSkirt);

    // Foreground lower cabin knee-deck & floor apron framing the dice tray cleanly across 16:9 bottom edges
    const floorApron = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(8.6, 0.32, 3.2)),
      frameMat
    );
    floorApron.position.set(0, -0.44, 0.42);
    this.root.add(floorApron);

    // Angled Left & Right Lower Cockpit Sidewalls (strictly BELOW the side windows y <= 0.86!)
    const lowerWallGeo = this.trackGeo(new THREE.BoxGeometry(0.26, 1.48, 3.5));
    const leftLowerWall = new THREE.Mesh(lowerWallGeo, frameMat);
    leftLowerWall.position.set(-3.45, 0.14, -0.58);
    leftLowerWall.rotation.y = -0.36;
    const rightLowerWall = new THREE.Mesh(lowerWallGeo, frameMat);
    rightLowerWall.position.set(3.45, 0.14, -0.58);
    rightLowerWall.rotation.y = 0.36;
    this.root.add(leftLowerWall, rightLowerWall);

    // Sculpted Outer Pilot & Co-Pilot Side Consoles + Backlit Avionics Panels + 3D Airbus Sidesticks
    const buildSideStation = (side: 'pilot' | 'copilot', stickPivot: THREE.Group) => {
      const sign = side === 'pilot' ? -1 : 1;
      const accentHex = side === 'pilot' ? '#38bdf8' : '#fb923c';
      const station = new THREE.Group();
      station.position.set(sign * 2.66, 0.08, -0.26);
      station.rotation.y = -sign * 0.24;
      station.rotation.z = -sign * 0.14;
      this.root.add(station);

      // Side console sloped deck
      const deck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.95, 0.22, 1.92)), brushedMat);
      deck.position.set(0, -0.1, 0);
      station.add(deck);

      // Backlit side avionics / circuit-breaker panel
      const sideTex = this.textures.createSideConsoleTexture(side);
      const panelFace = new THREE.Mesh(
        this.trackGeo(new THREE.PlaneGeometry(0.56, 1.05)),
        this.trackMat(new THREE.MeshBasicMaterial({ map: sideTex, color: '#dce6f2' }))
      );
      panelFace.rotation.x = -Math.PI / 2;
      panelFace.position.set(sign * 0.06, 0.015, -0.32);
      station.add(panelFace);

      // Glowing cove accent edge along inner side console rail
      const rail = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.025, 0.018, 1.78)),
        this.trackMat(new THREE.MeshBasicMaterial({ color: accentHex }))
      );
      rail.position.set(-sign * 0.44, 0.018, 0);
      station.add(rail);

      // Sculpted 3D Airbus Sidestick Controller (tilts dynamically with aircraft axis!)
      const stickBase = new THREE.Group();
      stickBase.position.set(-sign * 0.08, 0.02, 0.44);
      station.add(stickBase);

      const collar = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 16)),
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
        this.trackGeo(new THREE.CylinderGeometry(0.055, 0.095, 0.11, 14)),
        bootMat
      );
      boot.position.y = 0.085;
      stickBase.add(boot);

      stickPivot.position.set(0, 0.12, 0);
      stickBase.add(stickPivot);

      const grip = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.036, 0.044, 0.24, 14)),
        bootMat
      );
      grip.position.y = 0.12;
      grip.rotation.x = 0.14;
      stickPivot.add(grip);

      const gripHead = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.072, 0.065, 0.092)),
        bootMat
      );
      gripHead.position.set(0, 0.24, 0.02);
      stickPivot.add(gripHead);

      // Iconic red Autopilot Disconnect thumb button on sidestick head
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
      apDisc.position.set(-sign * 0.038, 0.245, 0.02);
      stickPivot.add(apDisc);
    };

    buildSideStation('pilot', this.leftSidestick);
    buildSideStation('copilot', this.rightSidestick);
  }

  private buildAvionicsDisplays(frameMat: THREE.Material, alloyMat: THREE.Material): void {
    // Full-width riveted aerospace upper instrument fascia (zero black gaps on left/right!)
    const back = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(7.2, 0.82, 0.16)), frameMat);
    back.position.set(0, 0.62, -1.9);
    back.rotation.x = -0.1;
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
        this.trackGeo(new THREE.BoxGeometry(width + 0.06, height + 0.06, 0.045)),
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

      group.position.set(x, y, z);
      group.rotation.x = -0.12;
      group.rotation.y = rotY;
      this.root.add(group);
    };

    // Main 3 Glass Avionics Displays lifted cleanly above console lip (100% unobstructed!)
    makeScreen(this.textures.pfdTexture, -1.36, 0.69, -1.78, 1.06, 0.4, 0.08);
    makeScreen(this.textures.radarTexture, 0, 0.69, -1.78, 1.12, 0.4, 0);
    makeScreen(this.textures.ecamTexture, 1.36, 0.69, -1.78, 1.06, 0.4, -0.08);

    // Outer Flanking Standby Instruments filling left & right upper fascia cleanly on 16:9!
    makeScreen(this.textures.createSideInstrumentTexture('pilot'), -2.32, 0.69, -1.68, 0.56, 0.4, 0.26);
    makeScreen(this.textures.createSideInstrumentTexture('copilot'), 2.32, 0.69, -1.68, 0.56, 0.4, -0.26);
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
    const wing = new THREE.Group();
    wing.position.set(-1.54, 0.02, 0.02);
    wing.rotation.y = 0.12; // subtle ergonomic wrap-around angle!
    this.consoleDeck.add(wing);

    const panel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.16, 0.12, 1.68)), brushedMat);
    panel.position.set(0, -0.06, 0);
    wing.add(panel);

    // Glowing cyan Pilot header strip
    this.addLabelPlate(wing, 'PILOT · 机长', 'RADIO / GEAR / BRAKE', '#0ea5e9', 0, -0.74, 1.08, 0.11);

    // VHF Radio Display + Socket
    const vhfTex = this.textures.createRadioDisplayTexture('118.75', 'VHF 1 · PILOT', '#38bdf8');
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
        color: '#dc2626',
        emissive: '#7f1d1d',
        emissiveIntensity: 0.25,
        roughness: 0.16,
        metalness: 0.08,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
        transparent: true,
        opacity: 0.62,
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
    const wing = new THREE.Group();
    wing.position.set(1.54, 0.02, 0.02);
    wing.rotation.y = -0.12;
    this.consoleDeck.add(wing);

    const panel = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.16, 0.12, 1.68)), brushedMat);
    panel.position.set(0, -0.06, 0);
    wing.add(panel);

    this.addLabelPlate(wing, 'CO-PILOT · 副机长', 'DUAL VHF / FLAPS 1-4', '#f97316', 0, -0.74, 1.08, 0.11);

    // Dual VHF Radio Display + 2 Sockets (subtle matte color attenuation prevents bloom washout)
    const vhfTex = this.textures.createRadioDisplayTexture('121.90', 'VHF 2 · CO-PILOT', '#fb923c');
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
    // Centered & tucked slightly inward so Pilot die #1 stays 100% clear of the bottom-left HUD dock
    this.diceTrayGroup.position.set(0, -0.07, 0.08);
    this.diceTrayGroup.rotation.x = 0.18;
    this.root.add(this.diceTrayGroup);

    // Compact unified foreground flight knee-tray housing
    const trayHousing = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.94, 0.09, 0.4)),
      leatherMat
    );
    trayHousing.position.set(0, -0.045, 0);
    this.diceTrayGroup.add(trayHousing);

    // Left Pilot felt tray well (cobalt tint)
    const pilotWell = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.86, 0.015, 0.31)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#082036',
          roughness: 0.88,
          emissive: '#075985',
          emissiveIntensity: 0.16,
        })
      )
    );
    pilotWell.position.set(-0.47, 0.002, 0);
    this.diceTrayGroup.add(pilotWell);

    // Right Co-Pilot felt tray well (warm amber tint)
    const copilotWell = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.86, 0.015, 0.31)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: '#2c1408',
          roughness: 0.88,
          emissive: '#9a3412',
          emissiveIntensity: 0.16,
        })
      )
    );
    copilotWell.position.set(0.47, 0.002, 0);
    this.diceTrayGroup.add(copilotWell);

    // Brushed metallic front bumper trim
    const frontLip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.96, 0.034, 0.032)),
      alloyMat
    );
    frontLip.position.set(0, 0.012, 0.19);
    this.diceTrayGroup.add(frontLip);

    // Smoked translucent polycarbonate Radio Silence Divider (clearcoat alpha — zero transmission double-render!)
    const dividerGlass = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.024, 0.21, 0.35)),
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
    dividerGlass.position.set(0, 0.105, 0);
    this.diceTrayGroup.add(dividerGlass);

    const dividerBase = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.052, 0.026, 0.37)),
      darkFrameMat
    );
    dividerBase.position.set(0, 0.013, 0);
    this.diceTrayGroup.add(dividerBase);

    const dividerTopStrip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.03, 0.015, 0.34)),
      this.privacyStripMat
    );
    dividerTopStrip.position.set(0, 0.214, 0);
    this.diceTrayGroup.add(dividerTopStrip);

    // Create 4 dice anchor slots for Pilot (left) and 4 for Co-Pilot (right), centered cleanly clear of corner HUDs
    const pilotXs = [-0.76, -0.56, -0.36, -0.16];
    const copilotXs = [0.16, 0.36, 0.56, 0.76];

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
    const tex = this.textures.createLabelPlateTexture(title, subtitle, accentHex);
    const mat = this.trackMat(new THREE.MeshBasicMaterial({ map: tex, color: '#dce6f2' }));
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

  public setHoveredSlot(slotId: SlotId | null): void {
    this.hoveredSlotId = slotId;
  }

  public setRerollHovered(hovered: boolean): void {
    this.rerollHovered = hovered;
  }

  public triggerRerollPress(): void {
    this.rerollPressAnim = 1.0;
  }

  public syncState(
    state: ClientGameState | null,
    scenario: AirportScenario,
    legalSlots: SlotId[],
    recommendedSlotId: SlotId | null = null
  ): void {
    const legalSet = new Set<SlotId>(legalSlots);
    const isPlaying = Boolean(state && state.phase !== 'lobby');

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

    // Master Warning & Caution HDR strobes + bezel pulse
    if (this.warningActive) {
      const pulse = 0.55 + 0.45 * Math.sin(elapsed * 9.5);
      this.warningLedMat.emissiveIntensity = 1.2 + pulse * 4.2;
      this.cautionLedMat.emissiveIntensity = 1.0 + (1 - pulse) * 3.0;
      this.attitudeBezelMat.emissiveIntensity = 1.0 + pulse * 2.4;
    } else {
      this.warningLedMat.emissiveIntensity = THREE.MathUtils.lerp(this.warningLedMat.emissiveIntensity, 0.32, smooth);
      this.cautionLedMat.emissiveIntensity = THREE.MathUtils.lerp(this.cautionLedMat.emissiveIntensity, 0.35, smooth);
      this.attitudeBezelMat.emissiveIntensity = THREE.MathUtils.lerp(this.attitudeBezelMat.emissiveIntensity, 0.72, smooth);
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

    // 7. Interactive Slot Highlight Rings (Tutorial emerald spotlight + HDR legal pulse + hover surge)
    const fastPulse = 0.55 + 0.45 * Math.sin(elapsed * 5.6);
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
        const warnPulse = 0.5 + 0.5 * Math.sin(elapsed * 3.2);
        vis.ringMat.color.set('#fbbf24');
        vis.ringMat.emissive.set('#f59e0b');
        vis.ringMat.emissiveIntensity = 0.55 + warnPulse * 0.85;
        vis.ringMat.opacity = 0.55 + warnPulse * 0.25;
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
        vis.ringMat.color.copy(vis.accentColor);
        vis.ringMat.emissive.copy(vis.accentColor);
        vis.ringMat.emissiveIntensity = vis.isOccupied ? 0.45 : 0.24;
        vis.ringMat.opacity = vis.isOccupied ? 0.6 : 0.42;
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
