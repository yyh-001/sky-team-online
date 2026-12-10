import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ClientGameState, Role, SlotId } from '../../../shared/types';
import type { CockpitMesh } from './cockpitMesh';
import type { DiceManager } from './dice3d';

type HandPose =
  | 'rest'
  | 'hover_die'
  | 'pinch_die'
  | 'grip_throttle'
  | 'flip_switch'
  | 'press_button'
  | 'hold_mug'
  | 'sidestick';

type ActionKind = 'seat_only' | 'throttle' | 'switch' | 'coffee' | 'reroll';

interface FingerRig {
  proximal: THREE.Group;
  distal: THREE.Group;
}

interface HandRig {
  root: THREE.Group;
  wristMesh: THREE.Group;
  thumb: FingerRig;
  fingers: FingerRig[]; // index, middle, ring, pinky
  curPoseCurl: number[]; // [thumb, index, middle, ring, pinky]
  curThumbAbduct: number;
}

interface ArmRig {
  upperArm: THREE.Group;
  forearm: THREE.Group;
  hand: HandRig;
  upperLen: number;
  forearmLen: number;
  poleHint: THREE.Vector3;
  handSide: -1 | 1; // -1 = left hand, +1 = right hand
}

interface ActiveAction {
  kind: ActionKind;
  slotId: SlotId | null;
  elapsed: number;
  seatEnd: number;
  operateEnd: number;
  totalDuration: number;
  startPos: THREE.Vector3;
  seatPos: THREE.Vector3;
  operatePos: THREE.Vector3;
}

interface CrewMemberRig {
  role: Role;
  sign: -1 | 1; // -1 = Pilot (left), +1 = Co-Pilot (right)
  bodyRoot: THREE.Group; // Seat + Torso + Head (hidden for local POV player in flight)
  seatGroup: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  sidestickShoulderAnchor: THREE.Object3D;
  actionShoulderAnchor: THREE.Object3D;
  sidestickArm: ArmRig;
  actionArm: ArmRig;
  povSidestickArm: ArmRig;
  povActionArm: ArmRig;
  // Smooth state
  restHandPos: THREE.Vector3;
  povRestHandPos: THREE.Vector3;
  povShoulderBase: THREE.Vector3;
  curHandPos: THREE.Vector3;
  targetHandPos: THREE.Vector3;
  curShoulderPos: THREE.Vector3;
  curHeadYaw: number;
  curHeadPitch: number;
  curTorsoLean: number;
  activeAction: ActiveAction | null;
}

// Pre-allocated scratch math objects (ZERO per-frame GC allocations!)
const SCRATCH_SHOULDER = new THREE.Vector3();
const SCRATCH_TARGET = new THREE.Vector3();
const SCRATCH_DIFF = new THREE.Vector3();
const SCRATCH_DIR = new THREE.Vector3();
const SCRATCH_BEND = new THREE.Vector3();
const SCRATCH_ELBOW = new THREE.Vector3();
const SCRATCH_WRIST = new THREE.Vector3();
const SCRATCH_AXIS_X = new THREE.Vector3();
const SCRATCH_AXIS_Y = new THREE.Vector3();
const SCRATCH_AXIS_Z = new THREE.Vector3();
const SCRATCH_MAT4 = new THREE.Matrix4();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_STICK_POS = new THREE.Vector3();
const SCRATCH_DIE_POS = new THREE.Vector3();
const SCRATCH_OP_POS = new THREE.Vector3();
const SCRATCH_LOOK_DIR = new THREE.Vector3();
const SCRATCH_HAND_FWD = new THREE.Vector3();
const SCRATCH_HAND_UP = new THREE.Vector3();
const SCRATCH_HAND_RIGHT = new THREE.Vector3();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const FALLBACK_BEND = new THREE.Vector3(0, -1, 0);

// Target finger curls [thumb, index, middle, ring, pinky] + thumb abduction angle per tactile hand pose
const POSE_TABLE: Record<HandPose, { curls: [number, number, number, number, number]; abduct: number }> = {
  rest: { curls: [0.22, 0.34, 0.42, 0.48, 0.54], abduct: 0.25 },
  hover_die: { curls: [0.32, 0.42, 0.58, 0.68, 0.75], abduct: 0.48 },
  pinch_die: { curls: [0.58, 0.68, 0.72, 0.85, 0.92], abduct: 0.62 },
  grip_throttle: { curls: [0.78, 1.05, 1.12, 1.14, 1.12], abduct: 0.35 },
  flip_switch: { curls: [0.64, 0.74, 0.88, 1.02, 1.08], abduct: 0.52 },
  press_button: { curls: [0.55, 0.14, 1.05, 1.12, 1.16], abduct: 0.32 },
  hold_mug: { curls: [0.72, 0.88, 0.95, 0.98, 0.96], abduct: 0.56 },
  sidestick: { curls: [0.85, 1.12, 1.18, 1.2, 1.18], abduct: 0.42 },
};

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function classifySlotAction(slotId: SlotId): ActionKind {
  if (slotId === 'engine_pilot' || slotId === 'engine_copilot') return 'throttle';
  if (
    slotId === 'gear_1' ||
    slotId === 'gear_2' ||
    slotId === 'gear_3' ||
    slotId === 'brake_1' ||
    slotId === 'brake_2' ||
    slotId === 'brake_3' ||
    slotId === 'flap_1' ||
    slotId === 'flap_2' ||
    slotId === 'flap_3' ||
    slotId === 'flap_4'
  ) {
    return 'switch';
  }
  if (slotId === 'coffee_1' || slotId === 'coffee_2' || slotId === 'coffee_3') return 'coffee';
  return 'seat_only';
}

export class CrewManager {
  public readonly root = new THREE.Group();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly members: Record<Role, CrewMemberRig>;
  private readonly prevSlotSignatures = new Map<SlotId, string>();
  private hasSyncedInitialSlots = false;

  private isLobby = true;
  private yourRole: Role = 'pilot';
  private selectedDieId: string | null = null;
  private suppressSelfArms = false;
  private currentAxis = 0;

  // Shared materials
  private readonly skinMat: THREE.MeshStandardMaterial;
  private readonly skinMatPartner: THREE.MeshStandardMaterial;
  private readonly shirtMat: THREE.MeshStandardMaterial;
  private readonly jacketMat: THREE.MeshStandardMaterial;
  private readonly tieMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly steelMat: THREE.MeshStandardMaterial;
  private readonly headsetMat: THREE.MeshStandardMaterial;
  private readonly cushionMat: THREE.MeshStandardMaterial;
  private readonly seatLeatherMat: THREE.MeshStandardMaterial;

  constructor(
    private readonly cockpit: CockpitMesh,
    private readonly dice: DiceManager
  ) {
    this.skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#d9a482',
        roughness: 0.68,
        metalness: 0.02,
      })
    );
    this.skinMatPartner = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#cfa07e',
        roughness: 0.7,
        metalness: 0.02,
      })
    );
    this.shirtMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e8eef5',
        roughness: 0.76,
        metalness: 0.03,
      })
    );
    this.jacketMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1b2638',
        roughness: 0.82,
        metalness: 0.08,
      })
    );
    this.tieMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        roughness: 0.52,
        metalness: 0.14,
      })
    );
    this.goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e5b94c',
        roughness: 0.28,
        metalness: 0.86,
      })
    );
    this.steelMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        roughness: 0.22,
        metalness: 0.9,
      })
    );
    this.headsetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#181e28',
        roughness: 0.42,
        metalness: 0.32,
      })
    );
    this.cushionMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#252d3a',
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    this.seatLeatherMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#222833',
        roughness: 0.86,
        metalness: 0.06,
      })
    );

    this.members = {
      pilot: this.buildCrewMember('pilot'),
      copilot: this.buildCrewMember('copilot'),
    };
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildCrewMember(role: Role): CrewMemberRig {
    const sign: -1 | 1 = role === 'pilot' ? -1 : 1;
    const isCaptain = role === 'pilot';
    const skin = isCaptain ? this.skinMat : this.skinMatPartner;

    // Seated neatly outside Tier C wing consoles (|x| = 1.88 -> inner shoulder at 1.60, >= 0.28 clear of all slots & MIP!)
    const bodyRoot = new THREE.Group();
    bodyRoot.position.set(sign * 1.88, 0.04, 0.56);
    bodyRoot.rotation.y = -sign * 0.22; // turned subtly inward toward center pedestal & partner
    this.root.add(bodyRoot);

    // 1. Sculpted Airliner Flight Deck Seat Backrest & Sheepskin Headrest
    const seatGroup = new THREE.Group();
    bodyRoot.add(seatGroup);

    const backrest = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.62, 0.72, 0.14, 2, 0.035)),
      this.seatLeatherMat
    );
    backrest.position.set(0, 0.36, 0.24);
    backrest.rotation.x = -0.09;
    seatGroup.add(backrest);

    // Side bolsters hugging the crew's back
    for (const bx of [-0.28, 0.28]) {
      const bolster = new THREE.Mesh(
        this.trackGeo(new RoundedBoxGeometry(0.11, 0.62, 0.18, 2, 0.03)),
        this.cushionMat
      );
      bolster.position.set(bx, 0.34, 0.19);
      bolster.rotation.y = bx < 0 ? 0.25 : -0.25;
      seatGroup.add(bolster);
    }

    // Dual chrome headrest stanchions + contoured headrest cushion
    for (const hx of [-0.085, 0.085]) {
      const post = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8)),
        this.steelMat
      );
      post.position.set(hx, 0.76, 0.24);
      seatGroup.add(post);
    }
    const headrest = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.32, 0.22, 0.11, 2, 0.035)),
      this.seatLeatherMat
    );
    headrest.position.set(0, 0.91, 0.23);
    headrest.rotation.x = 0.08;
    seatGroup.add(headrest);

    // 2. Sculpted Aviation Uniform Upper Torso (pivots forward slightly when reaching for far controls!)
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.12, 0.04);
    bodyRoot.add(torsoPivot);

    // Tailored dark navy flight vest / blazer torso frame
    const chest = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.48, 0.5, 0.24, 3, 0.055)),
      this.shirtMat
    );
    chest.position.set(0, 0.31, 0);
    torsoPivot.add(chest);

    // Dark navy uniform vest side panels leaving crisp white pilot shirt V-front & tie clearly visible!
    for (const vx of [-0.17, 0.17]) {
      const lapel = new THREE.Mesh(
        this.trackGeo(new RoundedBoxGeometry(0.17, 0.46, 0.252, 2, 0.025)),
        this.jacketMat
      );
      lapel.position.set(vx, 0.3, 0.004);
      torsoPivot.add(lapel);
    }

    // Crisp white upper chest yoke & folded shirt collar
    const collarGeo = this.trackGeo(new THREE.CylinderGeometry(0.095, 0.11, 0.072, 16));
    const collar = new THREE.Mesh(collarGeo, this.shirtMat);
    collar.position.set(0, 0.565, 0.015);
    torsoPivot.add(collar);

    // Dark aviation tie + knot + brushed silver tie clip
    const tieKnot = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.046, 0.044, 0.032)),
      this.tieMat
    );
    tieKnot.position.set(0, 0.535, -0.118);
    const tieBlade = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.052, 0.32, 0.016)),
      this.tieMat
    );
    tieBlade.position.set(0, 0.365, -0.122);
    const tieClip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.056, 0.011, 0.02)),
      this.steelMat
    );
    tieClip.position.set(0, 0.405, -0.128);
    torsoPivot.add(tieKnot, tieBlade, tieClip);

    // Metallic pilot wings insignia pin on left breast
    const wingsPin = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.078, 0.018, 0.012)),
      this.goldMat
    );
    wingsPin.position.set(-0.12, 0.44, -0.128);
    torsoPivot.add(wingsPin);

    // Shoulder caps + Gold-striped Epaulettes (4 stripes Captain, 3 stripes First Officer!)
    const stripeCount = isCaptain ? 4 : 3;
    const epBoardGeo = this.trackGeo(new THREE.BoxGeometry(0.135, 0.018, 0.068));
    const epStripeGeo = this.trackGeo(new THREE.BoxGeometry(0.011, 0.022, 0.07));
    const shoulderCapGeo = this.trackGeo(new THREE.SphereGeometry(0.105, 14, 12));

    for (const sx of [-1, 1] as const) {
      const cap = new THREE.Mesh(shoulderCapGeo, this.jacketMat);
      cap.scale.set(1.05, 0.92, 0.96);
      cap.position.set(sx * 0.255, 0.48, 0);
      torsoPivot.add(cap);

      const board = new THREE.Mesh(epBoardGeo, this.tieMat);
      board.position.set(sx * 0.205, 0.562, 0.004);
      board.rotation.z = -sx * 0.15;
      torsoPivot.add(board);

      for (let s = 0; s < stripeCount; s++) {
        const stripe = new THREE.Mesh(epStripeGeo, this.goldMat);
        const offset = (s - (stripeCount - 1) / 2) * 0.022;
        stripe.position.set(offset, 0.002, 0);
        board.add(stripe);
      }
    }

    // Shoulder world-anchor transforms for 2-bone IK (outer = sidestick arm, inner = action arm!)
    const sidestickShoulderAnchor = new THREE.Object3D();
    sidestickShoulderAnchor.position.set(sign * 0.275, 0.465, -0.01);
    torsoPivot.add(sidestickShoulderAnchor);

    const actionShoulderAnchor = new THREE.Object3D();
    actionShoulderAnchor.position.set(-sign * 0.275, 0.465, -0.01);
    torsoPivot.add(actionShoulderAnchor);

    // 3. Sculpted Head, Hair & Pro Noise-Canceling Aviation Headset + Boom Mic
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.59, 0.01);
    torsoPivot.add(headPivot);

    const neck = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.064, 0.074, 0.11, 14)),
      skin
    );
    neck.position.set(0, 0.04, 0);
    headPivot.add(neck);

    const cranium = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.138, 20, 16)), skin);
    cranium.scale.set(0.92, 1.1, 0.98);
    cranium.position.set(0, 0.205, -0.005);
    headPivot.add(cranium);

    // Subtle sculpted jaw/chin & nose bridge
    const jaw = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.165, 0.11, 0.16, 2, 0.04)),
      skin
    );
    jaw.position.set(0, 0.125, -0.025);
    headPivot.add(jaw);

    const nose = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.022, 0.056, 8)), skin);
    nose.rotation.x = -Math.PI * 0.42;
    nose.position.set(0, 0.19, -0.142);
    headPivot.add(nose);

    // Subtle dark eyebrows & aviation-style matte sunglasses/eyes (refined flight-sim facial read)
    const hairMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: isCaptain ? '#232833' : '#2e221b',
        roughness: 0.82,
        metalness: 0.06,
      })
    );
    for (const ex of [-0.044, 0.044]) {
      const brow = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.009, 0.012)), hairMat);
      brow.position.set(ex, 0.23, -0.128);
      const eye = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.012, 8, 8)),
        this.headsetMat
      );
      eye.position.set(ex, 0.206, -0.126);
      headPivot.add(brow, eye);
    }

    // Sculpted neat airline pilot hair cap
    const hairCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.144, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      hairMat
    );
    hairCap.scale.set(0.94, 1.08, 1.02);
    hairCap.position.set(0, 0.215, 0.008);
    hairCap.rotation.x = 0.18;
    headPivot.add(hairCap);

    // Aviation Noise-Canceling Headset (headband arch, dual earcups, silver trim rings, boom mic)
    const headband = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.145, 0.012, 8, 22, Math.PI)),
      this.headsetMat
    );
    headband.position.set(0, 0.225, -0.005);
    headPivot.add(headband);

    const topPad = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.11, 0.022, 0.036, 2, 0.008)),
      this.cushionMat
    );
    topPad.position.set(0, 0.37, -0.005);
    headPivot.add(topPad);

    const earCupGeo = this.trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.046, 16));
    earCupGeo.rotateZ(Math.PI / 2);
    const earRingGeo = this.trackGeo(new THREE.TorusGeometry(0.046, 0.006, 8, 18));
    earRingGeo.rotateY(Math.PI / 2);

    for (const ex of [-1, 1] as const) {
      const cup = new THREE.Mesh(earCupGeo, this.headsetMat);
      cup.position.set(ex * 0.142, 0.205, -0.005);
      const ring = new THREE.Mesh(earRingGeo, this.steelMat);
      ring.position.set(ex * 0.166, 0.205, -0.005);
      headPivot.add(cup, ring);
    }

    // Flexible boom microphone sweeping from the inner earcup toward the mouth + foam tip
    const micSide = -sign; // inner side facing center console & camera
    const boomPivot = new THREE.Group();
    boomPivot.position.set(micSide * 0.145, 0.18, -0.02);
    const boomStalk = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 8)),
      this.headsetMat
    );
    boomStalk.rotation.x = Math.PI * 0.44;
    boomStalk.rotation.z = micSide * 0.46;
    boomStalk.position.set(-micSide * 0.042, -0.026, -0.074);
    const micFoam = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.017, 10, 8)),
      this.cushionMat
    );
    micFoam.scale.set(1.2, 0.85, 0.85);
    micFoam.position.set(-micSide * 0.095, -0.052, -0.146);
    boomPivot.add(boomStalk, micFoam);
    headPivot.add(boomPivot);

    // 4. Articulated 2-Bone IK Arms:
    //    - Seated arms (`sidestickArm`, `actionArm`) attach to visible Partner/Lobby shoulders with exact human proportions.
    //    - First-person POV arms (`povSidestickArm`, `povActionArm`) root strictly off-screen (z >= 1.62, y <= 0.14)
    //      with longer reach so proximal ends NEVER enter the viewport even during max reaches!
    const stickSide: -1 | 1 = role === 'pilot' ? -1 : 1;
    const actionSide: -1 | 1 = role === 'pilot' ? 1 : -1;

    const sidestickArm = this.buildArmRig(
      stickSide,
      0.56,
      0.52,
      new THREE.Vector3(sign * 0.72, -0.62, 0.34).normalize(),
      skin,
      false,
      stripeCount
    );

    const actionArm = this.buildArmRig(
      actionSide,
      0.8,
      0.78,
      new THREE.Vector3(sign * 0.56, -0.68, 0.48).normalize(),
      skin,
      true,
      stripeCount
    );

    const povSidestickArm = this.buildArmRig(
      stickSide,
      0.92,
      0.86,
      new THREE.Vector3(sign * 0.72, -0.68, 0.14).normalize(),
      skin,
      false,
      stripeCount
    );

    const povActionArm = this.buildArmRig(
      actionSide,
      1.48,
      1.32,
      new THREE.Vector3(sign * 0.62, -0.78, 0.12).normalize(),
      skin,
      true,
      stripeCount
    );

    // Natural poised idle rest targets (completely clear of all 8 dice, AUTOBRAKES, and bottom HUD!)
    const restHandPos = new THREE.Vector3(sign * 1.2, 0.02, 0.44);
    const povRestHandPos = new THREE.Vector3(sign * 1.18, -0.1, 0.68);
    // Firmly below & behind bottom camera frustum edge (y_bottom >= 0.55 at z=1.60 -> 0.49 units below viewport!)
    const povShoulderBase = new THREE.Vector3(sign * 1.42, 0.06, 1.88);

    return {
      role,
      sign,
      bodyRoot,
      seatGroup,
      torsoPivot,
      headPivot,
      sidestickShoulderAnchor,
      actionShoulderAnchor,
      sidestickArm,
      actionArm,
      povSidestickArm,
      povActionArm,
      restHandPos,
      povRestHandPos,
      povShoulderBase,
      curHandPos: restHandPos.clone(),
      targetHandPos: restHandPos.clone(),
      curShoulderPos: povShoulderBase.clone(),
      curHeadYaw: 0,
      curHeadPitch: -0.06,
      curTorsoLean: 0,
      activeAction: null,
    };
  }

  private buildArmRig(
    handSide: -1 | 1,
    upperLen: number,
    forearmLen: number,
    poleHint: THREE.Vector3,
    skinMat: THREE.Material,
    withWatch: boolean,
    cuffStripes: number
  ): ArmRig {
    // Upper arm bone oriented along local +Y from 0..upperLen (tailored dark navy blazer sleeve + closed shoulder/elbow caps!)
    const upperArm = new THREE.Group();
    const proximalCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.074, 12, 10)),
      this.jacketMat
    );
    upperArm.add(proximalCap);

    const upperMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.064, 0.074, upperLen, 14)),
      this.jacketMat
    );
    upperMesh.position.y = upperLen * 0.5;
    upperArm.add(upperMesh);

    const elbowCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.064, 12, 10)),
      this.jacketMat
    );
    elbowCap.position.y = upperLen;
    upperArm.add(elbowCap);
    this.root.add(upperArm);

    // Forearm bone oriented along local +Y from 0..forearmLen:
    // Navy pilot blazer sleeve + metallic gold rank cuff braid -> crisp white shirt cuff -> steel aviator watch -> skin wrist!
    const forearm = new THREE.Group();
    const shirtCuffLen = 0.078;
    const bareWristLen = 0.095;
    const jacketSleeveLen = Math.max(0.18, forearmLen - shirtCuffLen - bareWristLen);

    const jacketMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.053, 0.064, jacketSleeveLen, 14)),
      this.jacketMat
    );
    jacketMesh.position.y = jacketSleeveLen * 0.5;
    forearm.add(jacketMesh);

    // Subtle gold pilot cuff rank braid near navy jacket sleeve hem
    const braidGeo = this.trackGeo(new THREE.CylinderGeometry(0.0545, 0.055, 0.008, 14));
    for (let b = 0; b < Math.min(2, cuffStripes); b++) {
      const braid = new THREE.Mesh(braidGeo, this.goldMat);
      braid.position.y = jacketSleeveLen - 0.025 - b * 0.018;
      forearm.add(braid);
    }

    // Crisp white tailored pilot dress-shirt cuff emerging cleanly from the navy blazer cuff
    const cuff = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.047, 0.05, shirtCuffLen, 14)),
      this.shirtMat
    );
    cuff.position.y = jacketSleeveLen + shirtCuffLen * 0.5 - 0.01;
    forearm.add(cuff);

    // Exposed bare wrist transitioning seamlessly into hand
    const bareWrist = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.038, 0.043, bareWristLen + 0.02, 12)),
      skinMat
    );
    bareWrist.position.y = jacketSleeveLen + shirtCuffLen + bareWristLen * 0.5 - 0.015;
    forearm.add(bareWrist);

    if (withWatch) {
      // Brushed stainless steel aviator chronograph wristwatch right past the crisp white cuff!
      const watchY = jacketSleeveLen + shirtCuffLen + 0.022;
      const strap = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.043, 0.0085, 8, 18)),
        this.steelMat
      );
      strap.rotation.x = Math.PI / 2;
      strap.position.y = watchY;
      forearm.add(strap);

      const watchCase = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 14)),
        this.steelMat
      );
      watchCase.position.set(0, watchY, 0.041);
      watchCase.rotation.x = Math.PI / 2;
      forearm.add(watchCase);

      const watchDial = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 14)),
        this.headsetMat
      );
      watchDial.position.set(0, watchY, 0.042);
      watchDial.rotation.x = Math.PI / 2;
      forearm.add(watchDial);
    }

    this.root.add(forearm);

    // Sculpted Articulated Hand (local +Z = fingers forward, +Y = dorsal back-of-hand, -Y = palm facing console!)
    const hand = this.buildHandRig(handSide, skinMat);
    this.root.add(hand.root);

    return {
      upperArm,
      forearm,
      hand,
      upperLen,
      forearmLen,
      poleHint,
      handSide,
    };
  }

  private buildHandRig(handSide: -1 | 1, skinMat: THREE.Material): HandRig {
    const root = new THREE.Group();
    const wristMesh = new THREE.Group();
    root.add(wristMesh);

    // Tapered sculpted palm
    const palm = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.094, 0.032, 0.102, 2, 0.012)),
      skinMat
    );
    palm.position.set(0, 0, 0.052);
    wristMesh.add(palm);

    // In right-handed basis (+Z forward, +Y dorsal up, +X = Y × Z = left):
    // Right hand (+1) thumb is on LEFT (+X_local); Left hand (-1) thumb is on RIGHT (-X_local)!
    const thumbXSign = handSide;
    const thumbProx = new THREE.Group();
    thumbProx.position.set(thumbXSign * 0.046, -0.005, 0.034);
    const thumbSeg1 = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.013, 0.03, 5, 8)),
      skinMat
    );
    thumbSeg1.rotation.x = Math.PI / 2;
    thumbSeg1.position.set(thumbXSign * 0.008, 0, 0.024);
    thumbProx.add(thumbSeg1);

    const thumbDist = new THREE.Group();
    thumbDist.position.set(thumbXSign * 0.012, 0, 0.046);
    const thumbSeg2 = new THREE.Mesh(
      this.trackGeo(new THREE.CapsuleGeometry(0.0115, 0.024, 5, 8)),
      skinMat
    );
    thumbSeg2.rotation.x = Math.PI / 2;
    thumbSeg2.position.set(0, 0, 0.018);
    thumbDist.add(thumbSeg2);
    thumbProx.add(thumbDist);
    wristMesh.add(thumbProx);

    // 4 Articulated Fingers (index -> middle -> ring -> pinky ordered from thumb side outward!)
    const fingerSpecs = [
      { offset: 0.032, len1: 0.044, len2: 0.034, rad: 0.0115 }, // index
      { offset: 0.01, len1: 0.049, len2: 0.038, rad: 0.0118 }, // middle
      { offset: -0.012, len1: 0.045, len2: 0.034, rad: 0.0112 }, // ring
      { offset: -0.033, len1: 0.036, len2: 0.028, rad: 0.01 }, // pinky
    ];

    const fingers: FingerRig[] = [];
    for (const spec of fingerSpecs) {
      const proximal = new THREE.Group();
      proximal.position.set(thumbXSign * spec.offset, 0.002, 0.098);

      const seg1 = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(spec.rad, spec.len1 * 0.55, 5, 8)),
        skinMat
      );
      seg1.rotation.x = Math.PI / 2;
      seg1.position.z = spec.len1 * 0.5;
      proximal.add(seg1);

      const distal = new THREE.Group();
      distal.position.set(0, 0, spec.len1);
      const seg2 = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(spec.rad * 0.88, spec.len2 * 0.55, 5, 8)),
        skinMat
      );
      seg2.rotation.x = Math.PI / 2;
      seg2.position.z = spec.len2 * 0.5;
      distal.add(seg2);
      proximal.add(distal);

      wristMesh.add(proximal);
      fingers.push({ proximal, distal });
    }

    return {
      root,
      wristMesh,
      thumb: { proximal: thumbProx, distal: thumbDist },
      fingers,
      curPoseCurl: [0.22, 0.34, 0.42, 0.48, 0.54],
      curThumbAbduct: 0.25,
    };
  }

  /**
   * Analytic 2-bone IK solver with twist-free right-handed orthonormal bone bases (zero heap allocations!).
   */
  private solveArmIK(
    arm: ArmRig,
    shoulderWorld: THREE.Vector3,
    targetWorld: THREE.Vector3,
    handForwardHint: THREE.Vector3,
    handUpHint: THREE.Vector3
  ): void {
    SCRATCH_DIFF.subVectors(targetWorld, shoulderWorld);
    const rawDist = SCRATCH_DIFF.length();
    const minD = Math.abs(arm.upperLen - arm.forearmLen) + 0.06;
    const maxD = arm.upperLen + arm.forearmLen - 0.018;
    const d = Math.max(minD, Math.min(maxD, rawDist));

    if (rawDist > 1e-5) {
      SCRATCH_DIR.copy(SCRATCH_DIFF).divideScalar(rawDist);
    } else {
      SCRATCH_DIR.set(0, -1, 0);
    }

    // Law of cosines for elbow position
    const a = (arm.upperLen * arm.upperLen - arm.forearmLen * arm.forearmLen + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, arm.upperLen * arm.upperLen - a * a));

    // Orthogonalize elbow pole hint against shoulder->wrist direction
    const dot = arm.poleHint.dot(SCRATCH_DIR);
    SCRATCH_BEND.copy(arm.poleHint).addScaledVector(SCRATCH_DIR, -dot);
    if (SCRATCH_BEND.lengthSq() < 1e-5) {
      SCRATCH_BEND.copy(FALLBACK_BEND).addScaledVector(SCRATCH_DIR, -FALLBACK_BEND.dot(SCRATCH_DIR));
    }
    SCRATCH_BEND.normalize();

    SCRATCH_ELBOW.copy(shoulderWorld)
      .addScaledVector(SCRATCH_DIR, a)
      .addScaledVector(SCRATCH_BEND, h);
    SCRATCH_WRIST.copy(shoulderWorld).addScaledVector(SCRATCH_DIR, d);

    // Orient upper arm (+Y from shoulder -> elbow)
    this.orientBoneY(arm.upperArm, shoulderWorld, SCRATCH_ELBOW, SCRATCH_BEND);

    // Orient forearm (+Y from elbow -> wrist)
    this.orientBoneY(arm.forearm, SCRATCH_ELBOW, SCRATCH_WRIST, SCRATCH_BEND);

    // Orient sculpted hand at wrist (+Z forward along handForwardHint, +Y back-of-hand along handUpHint)
    arm.hand.root.position.copy(SCRATCH_WRIST);
    SCRATCH_HAND_FWD.copy(handForwardHint);
    if (SCRATCH_HAND_FWD.lengthSq() < 1e-5) SCRATCH_HAND_FWD.set(0, 0, -1);
    SCRATCH_HAND_FWD.normalize();

    SCRATCH_HAND_RIGHT.crossVectors(handUpHint, SCRATCH_HAND_FWD);
    if (SCRATCH_HAND_RIGHT.lengthSq() < 1e-5) {
      SCRATCH_HAND_RIGHT.set(1, 0, 0);
    } else {
      SCRATCH_HAND_RIGHT.normalize();
    }
    SCRATCH_HAND_UP.crossVectors(SCRATCH_HAND_FWD, SCRATCH_HAND_RIGHT).normalize();

    SCRATCH_MAT4.makeBasis(SCRATCH_HAND_RIGHT, SCRATCH_HAND_UP, SCRATCH_HAND_FWD);
    SCRATCH_QUAT.setFromRotationMatrix(SCRATCH_MAT4);
    arm.hand.root.quaternion.copy(SCRATCH_QUAT);
  }

  private orientBoneY(
    bone: THREE.Group,
    start: THREE.Vector3,
    end: THREE.Vector3,
    refHint: THREE.Vector3
  ): void {
    bone.position.copy(start);
    SCRATCH_AXIS_Y.subVectors(end, start);
    if (SCRATCH_AXIS_Y.lengthSq() < 1e-6) {
      SCRATCH_AXIS_Y.set(0, -1, 0);
    } else {
      SCRATCH_AXIS_Y.normalize();
    }

    SCRATCH_AXIS_X.crossVectors(SCRATCH_AXIS_Y, refHint);
    if (SCRATCH_AXIS_X.lengthSq() < 1e-5) {
      SCRATCH_AXIS_X.crossVectors(SCRATCH_AXIS_Y, WORLD_UP);
      if (SCRATCH_AXIS_X.lengthSq() < 1e-5) SCRATCH_AXIS_X.set(1, 0, 0);
    }
    SCRATCH_AXIS_X.normalize();
    SCRATCH_AXIS_Z.crossVectors(SCRATCH_AXIS_X, SCRATCH_AXIS_Y).normalize();

    // Right-handed basis (X × Y = Z -> det = +1)
    SCRATCH_MAT4.makeBasis(SCRATCH_AXIS_X, SCRATCH_AXIS_Y, SCRATCH_AXIS_Z);
    bone.quaternion.setFromRotationMatrix(SCRATCH_MAT4);
  }

  private updateHandPose(hand: HandRig, handSide: -1 | 1, pose: HandPose, damp: number): void {
    const spec = POSE_TABLE[pose];
    const thumbXSign = handSide;

    for (let i = 0; i < 5; i++) {
      hand.curPoseCurl[i] = THREE.MathUtils.lerp(hand.curPoseCurl[i], spec.curls[i], damp);
    }
    hand.curThumbAbduct = THREE.MathUtils.lerp(hand.curThumbAbduct, spec.abduct, damp);

    // Apply thumb curl & opposition toward palm (-Y) and inward toward index finger
    hand.thumb.proximal.rotation.set(
      hand.curPoseCurl[0] * 0.55,
      thumbXSign * (0.48 - hand.curThumbAbduct * 0.65),
      -thumbXSign * hand.curPoseCurl[0] * 0.32
    );
    hand.thumb.distal.rotation.set(hand.curPoseCurl[0] * 0.65, 0, 0);

    // Apply 4 fingers proximal + distal curl downward (+X rotates +Z fingers toward -Y palm!)
    for (let f = 0; f < 4; f++) {
      const c = hand.curPoseCurl[f + 1];
      hand.fingers[f].proximal.rotation.x = c * 0.62;
      hand.fingers[f].distal.rotation.x = c * 0.85;
    }
  }

  public setSuppressSelfArms(suppress: boolean): void {
    this.suppressSelfArms = suppress;
  }

  /** Programmatically trigger a control-operating reach animation for a crew member. */
  public triggerControlAction(role: Role, slotId: SlotId): void {
    const member = this.members[role];
    const kind = classifySlotAction(slotId);

    const seatPos = new THREE.Vector3();
    const dummyQ = new THREE.Quaternion();
    if (!this.cockpit.getSlotWorldTransform(slotId, seatPos, dummyQ)) return;
    // Offset wrist cleanly back/up from the die so fingertips meet the exact die/slot center!
    seatPos.y += 0.075;
    seatPos.z += 0.085;

    const operatePos = new THREE.Vector3();
    if (this.cockpit.getControlOperateWorldPos(slotId, operatePos)) {
      operatePos.y += kind === 'throttle' ? 0.05 : 0.065;
      operatePos.z += kind === 'throttle' ? 0.095 : 0.085;
    } else {
      operatePos.copy(seatPos);
    }

    const isTwoStage = kind === 'throttle' || kind === 'switch' || kind === 'coffee';
    member.activeAction = {
      kind,
      slotId,
      elapsed: 0,
      seatEnd: 0.27,
      operateEnd: isTwoStage ? 0.72 : 0.62,
      totalDuration: isTwoStage ? 1.04 : 0.94,
      startPos: member.curHandPos.clone(),
      seatPos,
      operatePos,
    };
  }

  /** Trigger action hand pressing the amber physical REROLL pushbutton. */
  public triggerRerollAction(role?: Role): void {
    const targetRole = role ?? this.yourRole;
    const member = this.members[targetRole];
    const btnPos = new THREE.Vector3();
    if (!this.cockpit.getRerollWorldPos(btnPos)) return;
    btnPos.y += 0.065;
    btnPos.z += 0.095;

    member.activeAction = {
      kind: 'reroll',
      slotId: null,
      elapsed: 0,
      seatEnd: 0.25,
      operateEnd: 0.56,
      totalDuration: 0.88,
      startPos: member.curHandPos.clone(),
      seatPos: btnPos.clone(),
      operatePos: btnPos,
    };
  }

  public syncState(state: ClientGameState | null, selectedDieId: string | null): void {
    this.isLobby = !state || state.phase === 'lobby';
    this.yourRole = state?.yourRole ?? 'pilot';
    this.selectedDieId = selectedDieId;
    this.currentAxis = state && !this.isLobby ? state.axis : 0;

    if (!state || this.isLobby) {
      this.prevSlotSignatures.clear();
      this.hasSyncedInitialSlots = false;
      this.members.pilot.activeAction = null;
      this.members.copilot.activeAction = null;
      return;
    }

    // Detect newly placed dice on ANY slot (both local player AND Partner/AI/P2P!)
    const nextSignatures = new Map<SlotId, string>();
    const newlyPlaced: Array<{ slotId: SlotId; role: Role }> = [];

    for (const [slotKey, placed] of Object.entries(state.slots)) {
      if (!placed) continue;
      const slotId = slotKey as SlotId;
      const sig = `${state.round}:${placed.role}:${placed.value}:${placed.originalValue}:${placed.coffeeUsed}`;
      nextSignatures.set(slotId, sig);
      if (this.hasSyncedInitialSlots && this.prevSlotSignatures.get(slotId) !== sig) {
        newlyPlaced.push({ slotId, role: placed.role });
      }
    }

    this.prevSlotSignatures.clear();
    for (const [k, v] of nextSignatures) {
      this.prevSlotSignatures.set(k, v);
    }
    this.hasSyncedInitialSlots = true;

    for (const item of newlyPlaced) {
      this.triggerControlAction(item.role, item.slotId);
    }
  }

  public update(dt: number, elapsed: number): void {
    if (!this.root.visible) return;

    const safeDt = Math.min(dt, 0.05);
    const armDamp = 1 - Math.exp(-safeDt / 0.085);
    const poseDamp = 1 - Math.exp(-safeDt / 0.09);
    const headDamp = 1 - Math.exp(-safeDt / 0.16);
    const leanDamp = 1 - Math.exp(-safeDt / 0.14);

    // Ensure cockpit matrices are fresh before sampling live sidesticks/throttles/switches
    this.cockpit.root.updateWorldMatrix(true, false);

    for (const role of ['pilot', 'copilot'] as const) {
      const m = this.members[role];
      const isLocalPov = !this.isLobby && role === this.yourRole;

      // 1. Zero-Clipping POV Visibility:
      //    - Lobby: BOTH full seated Captain & First Officer visible!
      //    - In-Flight: Partner shows FULL seated body + seated arms; Local player hides own body & uses off-screen POV arms!
      m.bodyRoot.visible = !isLocalPov;

      const showSeatedArms = !isLocalPov;
      const showPovArms = isLocalPov && !this.suppressSelfArms;

      const setArmVisible = (arm: ArmRig, vis: boolean) => {
        arm.upperArm.visible = vis;
        arm.forearm.visible = vis;
        arm.hand.root.visible = vis;
      };
      setArmVisible(m.sidestickArm, showSeatedArms);
      setArmVisible(m.actionArm, showSeatedArms);
      setArmVisible(m.povSidestickArm, showPovArms);
      setArmVisible(m.povActionArm, showPovArms);

      if (!showSeatedArms && !showPovArms) continue;

      // 2. Subtle natural breathing & torso ergonomic forward lean during reaches
      const breath = Math.sin(elapsed * 1.45 + (role === 'pilot' ? 0 : 1.7));
      let desiredLean = 0;
      let desiredHeadYaw = m.sign * 0.12 + Math.sin(elapsed * 0.35 + (role === 'pilot' ? 0 : 2.1)) * 0.08;
      let desiredHeadPitch = -0.05 + breath * 0.015;
      let desiredActionPose: HandPose = 'rest';

      // 3. Evaluate Action Hand Target Position & Pose
      const act = m.activeAction;
      if (act) {
        act.elapsed += safeDt;

        // Refresh live moving mechanical control position (throttle lever / switch / flap lever!)
        if (act.slotId && act.kind !== 'seat_only' && act.kind !== 'reroll') {
          if (this.cockpit.getControlOperateWorldPos(act.slotId, SCRATCH_OP_POS)) {
            act.operatePos.set(
              SCRATCH_OP_POS.x,
              SCRATCH_OP_POS.y + (act.kind === 'throttle' ? 0.05 : 0.065),
              SCRATCH_OP_POS.z + (act.kind === 'throttle' ? 0.095 : 0.085)
            );
          }
        }

        if (act.elapsed < act.seatEnd) {
          // Phase 1: Reach along natural elevated arc to seat the die!
          const u = smoothstep01(act.elapsed / act.seatEnd);
          m.targetHandPos.lerpVectors(act.startPos, act.seatPos, u);
          m.targetHandPos.y += Math.sin(u * Math.PI) * 0.16;
          desiredActionPose = act.kind === 'reroll' ? 'press_button' : 'pinch_die';
          desiredLean = u * 0.24;
        } else if (act.elapsed < act.operateEnd) {
          // Phase 2: Operate the control (push throttle / flip switch / tap coffee mug / press reroll)!
          const u = smoothstep01((act.elapsed - act.seatEnd) / Math.max(0.01, act.operateEnd - act.seatEnd));
          if (act.kind === 'throttle') {
            const shiftU = smoothstep01(Math.min(1, u * 2.2));
            m.targetHandPos.lerpVectors(act.seatPos, act.operatePos, shiftU);
            m.targetHandPos.y += Math.sin(shiftU * Math.PI) * 0.05;
            desiredActionPose = 'grip_throttle';
          } else if (act.kind === 'switch') {
            const shiftU = smoothstep01(Math.min(1, u * 2.4));
            m.targetHandPos.lerpVectors(act.seatPos, act.operatePos, shiftU);
            m.targetHandPos.y += Math.sin(shiftU * Math.PI) * 0.045;
            // Subtle tactile flip flick impulse midway through Operate!
            if (u > 0.45 && u < 0.85) {
              m.targetHandPos.z -= Math.sin(((u - 0.45) / 0.4) * Math.PI) * 0.032;
            }
            desiredActionPose = 'flip_switch';
          } else if (act.kind === 'coffee') {
            const shiftU = smoothstep01(Math.min(1, u * 2.0));
            m.targetHandPos.lerpVectors(act.seatPos, act.operatePos, shiftU);
            m.targetHandPos.y += Math.sin(shiftU * Math.PI) * 0.06;
            desiredActionPose = 'hold_mug';
          } else if (act.kind === 'reroll') {
            m.targetHandPos.copy(act.operatePos);
            m.targetHandPos.y -= Math.sin(u * Math.PI) * 0.028;
            desiredActionPose = 'press_button';
          } else {
            // Axis / Radio decisive seat & tap
            m.targetHandPos.copy(act.seatPos);
            m.targetHandPos.y -= Math.sin(u * Math.PI) * 0.022;
            desiredActionPose = u > 0.45 ? 'press_button' : 'pinch_die';
          }
          desiredLean = 0.24;
        } else if (act.elapsed < act.totalDuration) {
          // Phase 3: Smooth retract arc back to resting poise
          const u = smoothstep01((act.elapsed - act.operateEnd) / Math.max(0.01, act.totalDuration - act.operateEnd));
          const restTarget = isLocalPov ? m.povRestHandPos : m.restHandPos;
          m.targetHandPos.lerpVectors(act.operatePos, restTarget, u);
          m.targetHandPos.y += Math.sin(u * Math.PI) * 0.11;
          desiredActionPose = 'rest';
          desiredLean = (1 - u) * 0.24;
        } else {
          m.activeAction = null;
        }

        // Turn Partner's head smoothly toward the exact control they're operating!
        if (!isLocalPov && m.activeAction) {
          SCRATCH_LOOK_DIR.copy(m.targetHandPos).sub(m.bodyRoot.position);
          const dx = SCRATCH_LOOK_DIR.x;
          const dz = Math.min(-0.35, SCRATCH_LOOK_DIR.z);
          desiredHeadYaw = THREE.MathUtils.clamp(Math.atan2(-dx, -dz) + m.sign * 0.22, -0.68, 0.68);
          desiredHeadPitch = -0.34;
        }
      } else if (
        isLocalPov &&
        this.selectedDieId &&
        this.dice.getDieWorldPos(this.selectedDieId, SCRATCH_DIE_POS)
      ) {
        // Local player selected a die -> smoothly hover/poise hand right beside the lifted 3D die!
        m.targetHandPos.set(
          SCRATCH_DIE_POS.x + m.sign * 0.055,
          SCRATCH_DIE_POS.y + 0.105 + Math.sin(elapsed * 3.8) * 0.008,
          SCRATCH_DIE_POS.z + 0.115
        );
        desiredActionPose = 'hover_die';
        desiredLean = 0.08;
      } else {
        // Natural resting poise completely clear of console & dice tray
        const restTarget = isLocalPov ? m.povRestHandPos : m.restHandPos;
        m.targetHandPos.set(
          restTarget.x,
          restTarget.y + breath * 0.007,
          restTarget.z
        );
        desiredActionPose = 'rest';
      }

      // Smoothly damp hand position, torso lean & head glance
      m.curHandPos.lerp(m.targetHandPos, armDamp);
      m.curTorsoLean = THREE.MathUtils.lerp(m.curTorsoLean, desiredLean, leanDamp);
      m.curHeadYaw = THREE.MathUtils.lerp(m.curHeadYaw, desiredHeadYaw, headDamp);
      m.curHeadPitch = THREE.MathUtils.lerp(m.curHeadPitch, desiredHeadPitch, headDamp);

      m.torsoPivot.rotation.x = -m.curTorsoLean; // negative X tilts torso forward (-Z)!
      m.torsoPivot.position.y = 0.12 + breath * 0.006;
      m.headPivot.rotation.y = m.curHeadYaw;
      m.headPivot.rotation.x = m.curHeadPitch;
      // Subtle horizon-stabilizing head counter-tilt as aircraft banks!
      m.headPivot.rotation.z = THREE.MathUtils.lerp(
        m.headPivot.rotation.z,
        -this.currentAxis * 0.032,
        headDamp
      );

      // Refresh torso matrices so shoulder world anchors track breathing & forward lean accurately
      m.bodyRoot.updateWorldMatrix(true, true);

      // 4. Solve Outer Sidestick Arm 2-Bone IK (locked to live animated Airbus sidestick!)
      const activeStickArm = isLocalPov ? m.povSidestickArm : m.sidestickArm;
      if (this.cockpit.getSidestickGripWorldPos(role, SCRATCH_STICK_POS)) {
        if (isLocalPov) {
          // Firmly off-screen below/outside side frustum margin so proximal end is never visible
          SCRATCH_SHOULDER.set(m.sign * 2.42, 0.08, 1.48);
        } else {
          m.sidestickShoulderAnchor.getWorldPosition(SCRATCH_SHOULDER);
        }
        // Hand wraps around vertical sidestick handle (palm facing inward toward stick)
        SCRATCH_HAND_FWD.set(-m.sign * 0.18, 0.12, -0.97);
        SCRATCH_HAND_UP.set(m.sign * 0.75, 0.66, 0);
        this.solveArmIK(
          activeStickArm,
          SCRATCH_SHOULDER,
          SCRATCH_STICK_POS,
          SCRATCH_HAND_FWD,
          SCRATCH_HAND_UP
        );
        this.updateHandPose(activeStickArm.hand, activeStickArm.handSide, 'sidestick', poseDamp);
      }

      // 5. Solve Inner Action Arm 2-Bone IK
      const activeActionArm = isLocalPov ? m.povActionArm : m.actionArm;
      if (isLocalPov) {
        // Off-screen first-person shoulder strictly clamped z >= 1.62 & y <= 0.14 so proximal shoulder end NEVER enters viewport!
        const reachBiasX = (m.curHandPos.x - m.povRestHandPos.x) * 0.12;
        const reachBiasZ = Math.min(0, m.curHandPos.z - m.povRestHandPos.z) * 0.16;
        const targetX = m.povShoulderBase.x + reachBiasX;
        const clampedX = m.sign < 0 ? Math.min(-1.24, targetX) : Math.max(1.24, targetX);
        const clampedY = Math.min(0.14, m.povShoulderBase.y + (m.activeAction ? 0.06 : 0));
        const clampedZ = Math.max(1.62, m.povShoulderBase.z + reachBiasZ);

        SCRATCH_TARGET.set(clampedX, clampedY, clampedZ);
        m.curShoulderPos.lerp(SCRATCH_TARGET, leanDamp);
        m.curShoulderPos.z = Math.max(1.62, m.curShoulderPos.z);
        m.curShoulderPos.y = Math.min(0.14, m.curShoulderPos.y);
        SCRATCH_SHOULDER.copy(m.curShoulderPos);
      } else {
        m.actionShoulderAnchor.getWorldPosition(SCRATCH_SHOULDER);
        // Ergonomic shoulder protraction when partner reaches across to center pedestal or far slots
        if (m.activeAction) {
          SCRATCH_SHOULDER.x += (m.curHandPos.x - SCRATCH_SHOULDER.x) * 0.28;
          SCRATCH_SHOULDER.z += Math.min(0, m.curHandPos.z - SCRATCH_SHOULDER.z) * 0.3;
        }
      }

      // Orient hand naturally pointing from wrist toward console/target with back-of-hand facing up (+Y)
      SCRATCH_HAND_FWD.subVectors(m.curHandPos, SCRATCH_SHOULDER);
      SCRATCH_HAND_FWD.y = Math.max(-0.55, Math.min(-0.18, SCRATCH_HAND_FWD.y * 0.5 - 0.25));
      SCRATCH_HAND_FWD.z = Math.min(-0.42, SCRATCH_HAND_FWD.z);
      SCRATCH_HAND_UP.set(-m.sign * 0.15, 0.98, 0.12).normalize();

      this.solveArmIK(activeActionArm, SCRATCH_SHOULDER, m.curHandPos, SCRATCH_HAND_FWD, SCRATCH_HAND_UP);
      this.updateHandPose(activeActionArm.hand, activeActionArm.handSide, desiredActionPose, poseDamp);
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
