import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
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

interface FingerBones {
  joints: THREE.Bone[];
  restQuats: THREE.Quaternion[];
}

interface SkinnedArmChain {
  shoulder: THREE.Bone;
  upper: THREE.Bone;
  forearm: THREE.Bone;
  hand: THREE.Bone;
  shoulderRestQ: THREE.Quaternion;
  upperRestQ: THREE.Quaternion;
  forearmRestQ: THREE.Quaternion;
  handRestQ: THREE.Quaternion;
  upperLen: number;
  forearmLen: number;
  poleHint: THREE.Vector3;
  handSide: -1 | 1; // -1 = Left, +1 = Right
  thumb: FingerBones;
  fingers: FingerBones[]; // Index, Middle, Ring, Pinky
  curCurls: [number, number, number, number, number];
}

interface CrewCharacterRig {
  role: Role;
  sign: -1 | 1; // -1 = Pilot (left), +1 = Co-Pilot (right)
  seatRoot: THREE.Group;
  seatMeshGroup: THREE.Group;
  modelPivot: THREE.Group;
  modelRoot: THREE.Object3D | null;
  headMeshes: THREE.Object3D[];
  headAttachments: THREE.Object3D | null;
  // Skeleton bones
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  spine1: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  hipsRestPos: THREE.Vector3;
  spineRestQ: THREE.Quaternion;
  spine1RestQ: THREE.Quaternion;
  spine2RestQ: THREE.Quaternion;
  neckRestQ: THREE.Quaternion;
  headRestQ: THREE.Quaternion;
  sidestickArm: SkinnedArmChain | null;
  actionArm: SkinnedArmChain | null;
  // Smooth animation state
  baseSeatPos: THREE.Vector3;
  povSeatPos: THREE.Vector3;
  restHandPos: THREE.Vector3;
  povRestHandPos: THREE.Vector3;
  curHandPos: THREE.Vector3;
  targetHandPos: THREE.Vector3;
  curLean: number;
  curTwist: number;
  curScoot: number;
  curHeadYaw: number;
  curHeadPitch: number;
  povReveal: number;
  activeAction: ActiveAction | null;
}

// Pre-allocated scratch math objects (ZERO per-frame heap allocations!)
const SCRATCH_S = new THREE.Vector3();
const SCRATCH_E = new THREE.Vector3();
const SCRATCH_W = new THREE.Vector3();
const SCRATCH_DIFF = new THREE.Vector3();
const SCRATCH_DIR = new THREE.Vector3();
const SCRATCH_BEND = new THREE.Vector3();
const SCRATCH_CUR_DIR = new THREE.Vector3();
const SCRATCH_DES_DIR = new THREE.Vector3();
const SCRATCH_CHILD_POS = new THREE.Vector3();
const SCRATCH_PARENT_Q = new THREE.Quaternion();
const SCRATCH_PARENT_INV = new THREE.Quaternion();
const SCRATCH_DELTA_Q = new THREE.Quaternion();
const SCRATCH_LOCAL_DELTA = new THREE.Quaternion();
const SCRATCH_EULER = new THREE.Euler();
const SCRATCH_TMP_Q = new THREE.Quaternion();
const SCRATCH_STICK_POS = new THREE.Vector3();
const SCRATCH_DIE_POS = new THREE.Vector3();
const SCRATCH_OP_POS = new THREE.Vector3();
const SCRATCH_LOOK_DIR = new THREE.Vector3();
const SCRATCH_PALM_CUR = new THREE.Vector3();
const SCRATCH_PALM_DES = new THREE.Vector3();
const SCRATCH_PROJ_A = new THREE.Vector3();
const SCRATCH_PROJ_B = new THREE.Vector3();
const SCRATCH_CROSS = new THREE.Vector3();
const FALLBACK_BEND = new THREE.Vector3(0, -1, 0);
const WORLD_DOWN = new THREE.Vector3(0, -1, 0);

// Target finger curl values [thumb, index, middle, ring, pinky] in radians per phalanx
const POSE_CURLS: Record<HandPose, [number, number, number, number, number]> = {
  rest: [0.18, 0.28, 0.34, 0.4, 0.46],
  hover_die: [0.28, 0.32, 0.48, 0.58, 0.65],
  pinch_die: [0.55, 0.58, 0.64, 0.78, 0.85],
  grip_throttle: [0.68, 0.92, 0.98, 1.0, 0.98],
  flip_switch: [0.58, 0.64, 0.82, 0.94, 0.98],
  press_button: [0.46, 0.08, 0.94, 1.0, 1.04],
  hold_mug: [0.64, 0.78, 0.86, 0.9, 0.88],
  sidestick: [0.74, 0.96, 1.02, 1.05, 1.02],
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
  private readonly clonedMaterials: THREE.Material[] = [];

  private readonly members: Record<Role, CrewCharacterRig>;
  private readonly prevSlotSignatures = new Map<SlotId, string>();
  private hasSyncedInitialSlots = false;

  private isLobby = true;
  private yourRole: Role = 'pilot';
  private selectedDieId: string | null = null;
  private suppressSelfArms = false;
  private currentAxis = 0;
  private disposed = false;

  // Shared seat & pilot accessory PBR materials
  private readonly seatSheepskinMat: THREE.MeshStandardMaterial;
  private readonly seatBolsterMat: THREE.MeshStandardMaterial;
  private readonly steelMat: THREE.MeshStandardMaterial;
  private readonly headsetMat: THREE.MeshStandardMaterial;
  private readonly cushionMat: THREE.MeshStandardMaterial;
  private readonly epBoardMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;

  constructor(
    private readonly cockpit: CockpitMesh,
    private readonly dice: DiceManager
  ) {
    this.seatSheepskinMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2c333f',
        roughness: 0.92,
        metalness: 0.04,
      })
    );
    this.seatBolsterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#1b2029',
        roughness: 0.84,
        metalness: 0.08,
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
        color: '#161b24',
        roughness: 0.38,
        metalness: 0.35,
      })
    );
    this.cushionMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#252d3a',
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    this.epBoardMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0f172a',
        roughness: 0.55,
        metalness: 0.14,
      })
    );
    this.goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#e5b94c',
        roughness: 0.26,
        metalness: 0.88,
      })
    );

    this.members = {
      pilot: this.createCrewStation('pilot'),
      copilot: this.createCrewStation('copilot'),
    };

    // Load real skeletally-rigged ReadyPlayerMe humanoid GLB asynchronously (single fetch, cloned for both seats!)
    this.loadSkeletalCrewGLB();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private createCrewStation(role: Role): CrewCharacterRig {
    const sign: -1 | 1 = role === 'pilot' ? -1 : 1;

    // Seated strictly OUTSIDE & BEHIND coplanar wing consoles (|x| <= 2.01, z <= +0.04) and dice tray (z <= +0.50)!
    // At x = ±1.94, z = +0.76 (with tighter 48-deg cockpit cam): +0.29 clear of FLAP 5-6 / GEAR 1-2 & handsomely framed in 1080p!
    const baseSeatPos = new THREE.Vector3(sign * 1.94, 0, 0.76);
    // Local POV seated anchor sits cleanly outside left/right edge so torso never clips camera while real skinned arm reaches in!
    const povSeatPos = new THREE.Vector3(sign * 1.92, -0.18, 0.92);

    const seatRoot = new THREE.Group();
    seatRoot.position.copy(baseSeatPos);
    seatRoot.rotation.y = -sign * 0.18;
    this.root.add(seatRoot);

    // 1. AAA Sculpted Airbus Ribbed Sheepskin Flight Deck Seat
    const seatMeshGroup = this.buildRibbedPilotSeat();
    seatRoot.add(seatMeshGroup);

    // 2. Model Pivot where the cloned 67-bone humanoid GLB sits cleanly on the seat cushion
    const modelPivot = new THREE.Group();
    seatRoot.add(modelPivot);

    // Partner idle hand rests naturally beside own seat/lap (z = +0.68 -> strictly behind console & dice tray!)
    const restHandPos = new THREE.Vector3(sign * 1.82, -0.02, 0.66);
    const povRestHandPos = new THREE.Vector3(sign * 1.56, -0.42, 0.94);

    return {
      role,
      sign,
      seatRoot,
      seatMeshGroup,
      modelPivot,
      modelRoot: null,
      headMeshes: [],
      headAttachments: null,
      hips: null,
      spine: null,
      spine1: null,
      spine2: null,
      neck: null,
      head: null,
      hipsRestPos: new THREE.Vector3(),
      spineRestQ: new THREE.Quaternion(),
      spine1RestQ: new THREE.Quaternion(),
      spine2RestQ: new THREE.Quaternion(),
      neckRestQ: new THREE.Quaternion(),
      headRestQ: new THREE.Quaternion(),
      sidestickArm: null,
      actionArm: null,
      baseSeatPos,
      povSeatPos,
      restHandPos,
      povRestHandPos,
      curHandPos: restHandPos.clone(),
      targetHandPos: restHandPos.clone(),
      curLean: 0,
      curTwist: 0,
      curScoot: 0,
      curHeadYaw: 0,
      curHeadPitch: -0.05,
      povReveal: 0,
      activeAction: null,
    };
  }

  private buildRibbedPilotSeat(): THREE.Group {
    const group = new THREE.Group();

    // Seat pan cushion under the pilot's thighs
    const cushion = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.62, 0.14, 0.56, 2, 0.04)),
      this.seatSheepskinMat
    );
    cushion.position.set(0, -0.26, 0.02);
    group.add(cushion);

    // Tall contoured dark leather outer shell backrest
    const backShell = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.6, 0.84, 0.13, 3, 0.038)),
      this.seatBolsterMat
    );
    backShell.position.set(0, 0.28, 0.27);
    backShell.rotation.x = -0.1;
    group.add(backShell);

    // Authentic Airbus horizontally-ribbed sheepskin center back cushions (5 stitched ribs!)
    const ribGeo = this.trackGeo(new RoundedBoxGeometry(0.38, 0.115, 0.055, 2, 0.022));
    for (let i = 0; i < 5; i++) {
      const rib = new THREE.Mesh(ribGeo, this.seatSheepskinMat);
      rib.position.set(0, -0.02 + i * 0.138, 0.22 - i * 0.013);
      rib.rotation.x = -0.1;
      group.add(rib);
    }

    // Side lumbar bolsters hugging the backrest cleanly
    const bolsterGeo = this.trackGeo(new RoundedBoxGeometry(0.11, 0.68, 0.15, 2, 0.032));
    for (const bx of [-0.26, 0.26]) {
      const bolster = new THREE.Mesh(bolsterGeo, this.seatBolsterMat);
      bolster.position.set(bx, 0.26, 0.22);
      bolster.rotation.y = bx < 0 ? 0.24 : -0.24;
      bolster.rotation.x = -0.1;
      group.add(bolster);
    }

    // Dual brushed-steel headrest stanchions + sculpted sheepskin headrest
    const postGeo = this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.2, 8));
    for (const hx of [-0.088, 0.088]) {
      const post = new THREE.Mesh(postGeo, this.steelMat);
      post.position.set(hx, 0.74, 0.28);
      group.add(post);
    }
    const headrest = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.32, 0.23, 0.11, 2, 0.036)),
      this.seatSheepskinMat
    );
    headrest.position.set(0, 0.91, 0.27);
    headrest.rotation.x = 0.06;
    group.add(headrest);

    return group;
  }

  private loadSkeletalCrewGLB(): void {
    const loader = new GLTFLoader();
    const baseUrl = import.meta.env.BASE_URL || '/';
    loader.load(
      `${baseUrl}models/crew.glb`,
      (gltf) => {
        if (this.disposed) return;
        const template = gltf.scene;
        this.attachSkeletonToStation(this.members.pilot, SkeletonUtils.clone(template));
        this.attachSkeletonToStation(this.members.copilot, SkeletonUtils.clone(template));
      },
      undefined,
      () => {
        // Non-fatal graceful fallback if GLB fails to fetch
      }
    );
  }

  private attachSkeletonToStation(m: CrewCharacterRig, clonedScene: THREE.Object3D): void {
    const isCaptain = m.role === 'pilot';

    // Scale realistic 1.87m humanoid to match cockpit proportions (1.58x -> shoulders y≈0.58, head y≈0.98, eyes y≈1.06!)
    const scale = 1.58;
    clonedScene.scale.setScalar(scale);
    // crew.glb faces +Z in bind pose -> rotate PI to face -Z forward out the windshield!
    clonedScene.rotation.y = Math.PI;
    // Hips bind height is 1.019m -> place hips cleanly on seat cushion (y ≈ -0.16)
    clonedScene.position.set(0, -1.76, 0.04);

    m.modelPivot.add(clonedScene);
    m.modelRoot = clonedScene;

    // Style realistic ReadyPlayerMe clothed materials into crisp commercial airline Pilot & First Officer uniforms!
    const boneMap = new Map<string, THREE.Bone>();
    clonedScene.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        boneMap.set(obj.name, obj as THREE.Bone);
      }

      if (obj.name === 'Wolf3D_Headwear') {
        // Hide cowboy hat — we attach neat sculpted airline hair + Bose A30 aviation headset onto Head bone!
        obj.visible = false;
        return;
      }
      if (obj.name === 'Wolf3D_Beard') {
        // Captain sports neat trimmed beard; First Officer is clean-shaven for distinct visual identity!
        obj.visible = isCaptain;
      }

      if (
        obj.name === 'Wolf3D_Head' ||
        obj.name === 'EyeLeft' ||
        obj.name === 'EyeRight' ||
        obj.name === 'Wolf3D_Teeth' ||
        obj.name === 'Wolf3D_Beard'
      ) {
        m.headMeshes.push(obj);
      }

      if ((obj as THREE.SkinnedMesh).isSkinnedMesh || (obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false; // prevent false frustum culling when bones lean/reach
        mesh.castShadow = false;
        mesh.receiveShadow = true;

        const origMat = mesh.material;
        if (origMat && !Array.isArray(origMat)) {
          const mat = origMat.clone() as THREE.MeshStandardMaterial;
          this.clonedMaterials.push(mat);

          if (obj.name === 'Wolf3D_Outfit_Top') {
            // Deep airline navy-slate tailored uniform jacket (keeps real PBR normal map, folds & shirt collar!)
            mat.color.set(isCaptain ? '#1f324d' : '#253957');
            mat.roughness = 0.78;
            mat.metalness = 0.06;
          } else if (obj.name === 'Wolf3D_Outfit_Bottom' || obj.name === 'Wolf3D_Outfit_Footwear') {
            mat.color.set('#162030');
            mat.roughness = 0.85;
          } else if (obj.name === 'Wolf3D_Body') {
            // Sleek matte charcoal aviator flight gloves & dark inner collar look (preserves real sculpted finger normal map!)
            mat.color.set('#273140');
            mat.roughness = 0.64;
            mat.metalness = 0.1;
          } else if (obj.name === 'Wolf3D_Head') {
            mat.roughness = 0.72;
            mat.metalness = 0.02;
          }
          mesh.material = mat;
        }
      }
    });

    // Capture torso, neck & head bones + rest transforms
    m.hips = boneMap.get('Hips') ?? null;
    m.spine = boneMap.get('Spine') ?? null;
    m.spine1 = boneMap.get('Spine1') ?? null;
    m.spine2 = boneMap.get('Spine2') ?? null;
    m.neck = boneMap.get('Neck') ?? null;
    m.head = boneMap.get('Head') ?? null;

    if (m.hips) m.hipsRestPos.copy(m.hips.position);
    if (m.spine) m.spineRestQ.copy(m.spine.quaternion);
    if (m.spine1) m.spine1RestQ.copy(m.spine1.quaternion);
    if (m.spine2) m.spine2RestQ.copy(m.spine2.quaternion);
    if (m.neck) m.neckRestQ.copy(m.neck.quaternion);
    if (m.head) m.headRestQ.copy(m.head.quaternion);

    // Ensure world matrices are fresh before measuring scaled bone lengths & applying seated leg pose
    m.seatRoot.updateWorldMatrix(true, true);

    // 1. Pose Real Legs Cleanly Seated on the Cushion (thighs forward under console, calves down toward rudder pedals!)
    this.poseSeatedLegs(boneMap, m.seatRoot);

    // 2. Attach Sculpted Pilot Hair Cap + Pro Aviation Noise-Canceling Headset & Boom Mic directly to Head bone!
    if (m.head) {
      m.headAttachments = this.buildHeadsetAndHair(isCaptain, -m.sign);
      m.head.add(m.headAttachments);
    }

    // 3. Attach Authentic Gold-Striped Pilot Epaulettes (4 Captain / 3 First Officer) directly onto Shoulder bones!
    const stripeCount = isCaptain ? 4 : 3;
    const leftSh = boneMap.get('LeftShoulder');
    const rightSh = boneMap.get('RightShoulder');
    if (leftSh) leftSh.add(this.buildEpaulette(stripeCount, 1));
    if (rightSh) rightSh.add(this.buildEpaulette(stripeCount, -1));

    // 4. Build Exact Bone-Rotation-Only Skinned IK Arm Chains:
    //    - Captain (left seat): LeftArm = sidestick arm, RightArm = action arm!
    //    - First Officer (right seat): RightArm = sidestick arm, LeftArm = action arm!
    const stickPrefix = isCaptain ? 'Left' : 'Right';
    const actionPrefix = isCaptain ? 'Right' : 'Left';

    m.sidestickArm = this.buildSkinnedArmChain(
      boneMap,
      stickPrefix,
      isCaptain ? -1 : 1,
      new THREE.Vector3(m.sign * 0.78, -0.58, 0.24).normalize()
    );
    m.actionArm = this.buildSkinnedArmChain(
      boneMap,
      actionPrefix,
      isCaptain ? 1 : -1,
      new THREE.Vector3(m.sign * 0.62, -0.7, 0.34).normalize()
    );
  }

  private poseSeatedLegs(boneMap: Map<string, THREE.Bone>, seatRoot: THREE.Group): void {
    seatRoot.updateWorldMatrix(true, true);
    // Compute seat forward (-Z in seat local) in world space
    const fwdWorld = new THREE.Vector3(0, 0, -1).applyQuaternion(seatRoot.getWorldQuaternion(new THREE.Quaternion()));
    const rightWorld = new THREE.Vector3(1, 0, 0).applyQuaternion(seatRoot.getWorldQuaternion(new THREE.Quaternion()));

    for (const side of ['Left', 'Right'] as const) {
      const upLeg = boneMap.get(`${side}UpLeg`);
      const leg = boneMap.get(`${side}Leg`);
      const foot = boneMap.get(`${side}Foot`);
      if (!upLeg || !leg || !foot) continue;

      const s = side === 'Left' ? -1 : 1;
      // Thigh points forward & subtly outward resting comfortably on seat cushion
      const thighDir = fwdWorld.clone().addScaledVector(rightWorld, s * 0.1).addScaledVector(WORLD_DOWN, -0.06).normalize();
      this.aimBoneAtWorldDir(upLeg, upLeg.quaternion.clone(), leg, thighDir);

      // Calf bends cleanly 88 deg downward toward cockpit rudder pedals!
      const calfDir = WORLD_DOWN.clone().addScaledVector(fwdWorld, 0.16).normalize();
      this.aimBoneAtWorldDir(leg, leg.quaternion.clone(), foot, calfDir);
    }
  }

  private buildHeadsetAndHair(isCaptain: boolean, micSide: number): THREE.Group {
    // Coordinates in Head bone local meters (Head faces +Z in bind pose; crown at y≈0.19, ears at x=±0.088, y≈0.065)
    const group = new THREE.Group();

    const hairMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: isCaptain ? '#222833' : '#2f2219',
        roughness: 0.84,
        metalness: 0.05,
      })
    );

    // Clean short airline pilot hairstyle covering the crown smoothly where Wolf3D_Headwear cowboy hat sat
    const hairCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.106, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      hairMat
    );
    hairCap.scale.set(0.95, 1.05, 1.04);
    hairCap.position.set(0, 0.095, -0.008);
    hairCap.rotation.x = -0.2;
    group.add(hairCap);

    // Pro Noise-Canceling Aviation Headset (Bose A30 style) mounted directly on Head bone
    const headband = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.112, 0.009, 8, 22, Math.PI)),
      this.headsetMat
    );
    headband.position.set(0, 0.09, -0.002);
    group.add(headband);

    const topPad = new THREE.Mesh(
      this.trackGeo(new RoundedBoxGeometry(0.085, 0.018, 0.028, 2, 0.006)),
      this.cushionMat
    );
    topPad.position.set(0, 0.202, -0.002);
    group.add(topPad);

    const cupGeo = this.trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 0.036, 16));
    cupGeo.rotateZ(Math.PI / 2);
    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.036, 0.0048, 8, 18));
    ringGeo.rotateY(Math.PI / 2);

    for (const ex of [-1, 1] as const) {
      const cup = new THREE.Mesh(cupGeo, this.headsetMat);
      cup.position.set(ex * 0.104, 0.072, -0.004);
      const ring = new THREE.Mesh(ringGeo, this.steelMat);
      ring.position.set(ex * 0.123, 0.072, -0.004);
      group.add(cup, ring);
    }

    // Flexible boom microphone sweeping cleanly from inner earcup forward (+Z = face front!) to mouth
    const localMicSide = -micSide; // modelRoot rotated PI around Y flips X!
    const boomStalk = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.125, 8)),
      this.headsetMat
    );
    boomStalk.position.set(localMicSide * 0.072, 0.035, 0.055);
    boomStalk.rotation.x = Math.PI * 0.44;
    boomStalk.rotation.z = localMicSide * 0.52;
    const micFoam = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.013, 10, 8)),
      this.cushionMat
    );
    micFoam.scale.set(1.2, 0.85, 0.85);
    micFoam.position.set(localMicSide * 0.034, 0.018, 0.115);
    group.add(boomStalk, micFoam);

    return group;
  }

  private buildEpaulette(stripeCount: number, sideDir: -1 | 1): THREE.Group {
    // Mounted directly on LeftShoulder / RightShoulder bone (in local bone meters)
    const group = new THREE.Group();
    const board = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.056, 0.095, 0.014)),
      this.epBoardMat
    );
    board.position.set(0, 0.075, sideDir * 0.038);
    board.rotation.x = sideDir * 0.18;
    group.add(board);

    const stripeGeo = this.trackGeo(new THREE.BoxGeometry(0.058, 0.009, 0.016));
    for (let s = 0; s < stripeCount; s++) {
      const stripe = new THREE.Mesh(stripeGeo, this.goldMat);
      const off = (s - (stripeCount - 1) / 2) * 0.018;
      stripe.position.set(0, off, 0);
      board.add(stripe);
    }
    return group;
  }

  private buildSkinnedArmChain(
    boneMap: Map<string, THREE.Bone>,
    prefix: 'Left' | 'Right',
    handSide: -1 | 1,
    poleHint: THREE.Vector3
  ): SkinnedArmChain | null {
    const shoulder = boneMap.get(`${prefix}Shoulder`);
    const upper = boneMap.get(`${prefix}Arm`);
    const forearm = boneMap.get(`${prefix}ForeArm`);
    const hand = boneMap.get(`${prefix}Hand`);
    if (!shoulder || !upper || !forearm || !hand) return null;

    upper.updateWorldMatrix(true, true);
    const pU = upper.getWorldPosition(new THREE.Vector3());
    const pF = forearm.getWorldPosition(new THREE.Vector3());
    const pH = hand.getWorldPosition(new THREE.Vector3());

    const collectFinger = (name: string): FingerBones => {
      const joints: THREE.Bone[] = [];
      const restQuats: THREE.Quaternion[] = [];
      for (let i = 1; i <= 3; i++) {
        const b = boneMap.get(`${prefix}Hand${name}${i}`);
        if (b) {
          joints.push(b);
          restQuats.push(b.quaternion.clone());
        }
      }
      return { joints, restQuats };
    };

    return {
      shoulder,
      upper,
      forearm,
      hand,
      shoulderRestQ: shoulder.quaternion.clone(),
      upperRestQ: upper.quaternion.clone(),
      forearmRestQ: forearm.quaternion.clone(),
      handRestQ: hand.quaternion.clone(),
      upperLen: pU.distanceTo(pF),
      forearmLen: pF.distanceTo(pH),
      poleHint,
      handSide,
      thumb: collectFinger('Thumb'),
      fingers: [
        collectFinger('Index'),
        collectFinger('Middle'),
        collectFinger('Ring'),
        collectFinger('Pinky'),
      ],
      curCurls: [0.18, 0.28, 0.34, 0.4, 0.46],
    };
  }

  /**
   * Pure quaternion shortest-arc bone aimer: rotates `bone` ONLY (never translates!), preserving
   * authored rest twist so child `childBone` aligns along `desiredWorldDir` with 0 heap allocations!
   */
  private aimBoneAtWorldDir(
    bone: THREE.Bone,
    restQuat: THREE.Quaternion,
    childBone: THREE.Bone,
    desiredWorldDir: THREE.Vector3
  ): void {
    bone.quaternion.copy(restQuat);
    bone.updateWorldMatrix(true, true);

    bone.getWorldPosition(SCRATCH_S);
    childBone.getWorldPosition(SCRATCH_CHILD_POS);
    SCRATCH_CUR_DIR.subVectors(SCRATCH_CHILD_POS, SCRATCH_S);
    if (SCRATCH_CUR_DIR.lengthSq() < 1e-8) return;
    SCRATCH_CUR_DIR.normalize();

    SCRATCH_DES_DIR.copy(desiredWorldDir).normalize();
    SCRATCH_DELTA_Q.setFromUnitVectors(SCRATCH_CUR_DIR, SCRATCH_DES_DIR);

    if (bone.parent) {
      bone.parent.getWorldQuaternion(SCRATCH_PARENT_Q);
      SCRATCH_PARENT_INV.copy(SCRATCH_PARENT_Q).invert();
      SCRATCH_LOCAL_DELTA.copy(SCRATCH_PARENT_INV)
        .multiply(SCRATCH_DELTA_Q)
        .multiply(SCRATCH_PARENT_Q);
      bone.quaternion.copy(SCRATCH_LOCAL_DELTA).multiply(restQuat);
    } else {
      bone.quaternion.copy(SCRATCH_DELTA_Q).multiply(restQuat);
    }
    bone.updateWorldMatrix(true, true);
  }

  /**
   * 100% Continuous Bone-Rotation-Only 2-Bone IK on real ReadyPlayerMe `SkinnedMesh` Arm -> ForeArm -> Hand!
   * NEVER modifies bone `.position` -> mathematically impossible for arms to ever detach from shoulders!
   */
  private solveSkinnedArmIK(
    chain: SkinnedArmChain,
    targetWristWorld: THREE.Vector3,
    palmDownBlend: number
  ): void {
    // 1. Read exact live world position of upper arm joint (anchored firmly to Shoulder bone!)
    chain.upper.updateWorldMatrix(true, false);
    chain.upper.getWorldPosition(SCRATCH_S);

    SCRATCH_DIFF.subVectors(targetWristWorld, SCRATCH_S);
    const rawDist = SCRATCH_DIFF.length();
    const L1 = chain.upperLen;
    const L2 = chain.forearmLen;
    const minD = Math.abs(L1 - L2) + 0.05;
    const maxD = L1 + L2 - 0.015;
    const d = Math.max(minD, Math.min(maxD, rawDist));

    if (rawDist > 1e-5) {
      SCRATCH_DIR.copy(SCRATCH_DIFF).divideScalar(rawDist);
    } else {
      SCRATCH_DIR.set(0, -1, 0);
    }

    // 2. Analytic Law of Cosines for natural elbow bend position E
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));

    const dot = chain.poleHint.dot(SCRATCH_DIR);
    SCRATCH_BEND.copy(chain.poleHint).addScaledVector(SCRATCH_DIR, -dot);
    if (SCRATCH_BEND.lengthSq() < 1e-5) {
      SCRATCH_BEND.copy(FALLBACK_BEND).addScaledVector(SCRATCH_DIR, -FALLBACK_BEND.dot(SCRATCH_DIR));
    }
    SCRATCH_BEND.normalize();

    SCRATCH_E.copy(SCRATCH_S).addScaledVector(SCRATCH_DIR, a).addScaledVector(SCRATCH_BEND, h);
    SCRATCH_W.copy(SCRATCH_S).addScaledVector(SCRATCH_DIR, d);

    // 3. Aim Upper Arm bone (Arm -> ForeArm) strictly via quaternion rotation!
    SCRATCH_DES_DIR.subVectors(SCRATCH_E, SCRATCH_S);
    this.aimBoneAtWorldDir(chain.upper, chain.upperRestQ, chain.forearm, SCRATCH_DES_DIR);

    // 4. Aim ForeArm bone (ForeArm -> Hand) strictly via quaternion rotation!
    chain.forearm.getWorldPosition(SCRATCH_E);
    SCRATCH_DES_DIR.subVectors(SCRATCH_W, SCRATCH_E);
    this.aimBoneAtWorldDir(chain.forearm, chain.forearmRestQ, chain.hand, SCRATCH_DES_DIR);

    // 5. Natural forearm pronation & wrist orientation so palm faces cleanly down toward console controls!
    chain.hand.quaternion.copy(chain.handRestQ);
    if (palmDownBlend > 0.01) {
      chain.hand.updateWorldMatrix(true, false);
      // In RPM hand local space, +Z faces the palm (inner side); align palm smoothly toward WORLD_DOWN
      chain.hand.getWorldQuaternion(SCRATCH_PARENT_Q);
      SCRATCH_PALM_CUR.set(0, 0, 1).applyQuaternion(SCRATCH_PARENT_Q);
      // Project both current palm normal & WORLD_DOWN perpendicular to forearm axis (SCRATCH_DES_DIR)
      SCRATCH_DES_DIR.normalize();
      SCRATCH_PROJ_A.copy(SCRATCH_PALM_CUR).addScaledVector(
        SCRATCH_DES_DIR,
        -SCRATCH_PALM_CUR.dot(SCRATCH_DES_DIR)
      );
      SCRATCH_PALM_DES.copy(WORLD_DOWN);
      SCRATCH_PROJ_B.copy(SCRATCH_PALM_DES).addScaledVector(
        SCRATCH_DES_DIR,
        -SCRATCH_PALM_DES.dot(SCRATCH_DES_DIR)
      );
      if (SCRATCH_PROJ_A.lengthSq() > 1e-4 && SCRATCH_PROJ_B.lengthSq() > 1e-4) {
        SCRATCH_PROJ_A.normalize();
        SCRATCH_PROJ_B.normalize();
        const cosA = THREE.MathUtils.clamp(SCRATCH_PROJ_A.dot(SCRATCH_PROJ_B), -1, 1);
        SCRATCH_CROSS.crossVectors(SCRATCH_PROJ_A, SCRATCH_PROJ_B);
        const signA = SCRATCH_CROSS.dot(SCRATCH_DES_DIR) >= 0 ? 1 : -1;
        const twistAngle = Math.acos(cosA) * signA * palmDownBlend;
        // Apply smooth pronation twist around local forearm/hand +Y axis (clamped within ergonomic pronation limits!)
        const clampedTwist = THREE.MathUtils.clamp(twistAngle, -1.65, 1.65);
        SCRATCH_EULER.set(0.12 * palmDownBlend, clampedTwist, 0);
        SCRATCH_TMP_Q.setFromEuler(SCRATCH_EULER);
        chain.hand.quaternion.multiply(SCRATCH_TMP_Q);
      }
    }
    chain.hand.updateWorldMatrix(true, false);
  }

  private updateSkinnedFingers(chain: SkinnedArmChain, pose: HandPose, damp: number): void {
    const targets = POSE_CURLS[pose];
    for (let i = 0; i < 5; i++) {
      chain.curCurls[i] = THREE.MathUtils.lerp(chain.curCurls[i], targets[i], damp);
    }

    // Thumb curl (inward across palm)
    const thumbCurl = chain.curCurls[0];
    for (let j = 0; j < chain.thumb.joints.length; j++) {
      const b = chain.thumb.joints[j];
      SCRATCH_EULER.set(thumbCurl * 0.45, 0, -chain.handSide * thumbCurl * (j === 0 ? 0.42 : 0.55));
      SCRATCH_TMP_Q.setFromEuler(SCRATCH_EULER);
      b.quaternion.copy(chain.thumb.restQuats[j]).multiply(SCRATCH_TMP_Q);
    }

    // 4 Fingers (Index, Middle, Ring, Pinky): positive local X curls cleanly into palm (+Z)!
    for (let f = 0; f < chain.fingers.length; f++) {
      const curl = chain.curCurls[f + 1];
      const finger = chain.fingers[f];
      for (let j = 0; j < finger.joints.length; j++) {
        const b = finger.joints[j];
        const mul = j === 0 ? 0.72 : j === 1 ? 0.95 : 0.75;
        SCRATCH_EULER.set(curl * mul, 0, 0);
        SCRATCH_TMP_Q.setFromEuler(SCRATCH_EULER);
        b.quaternion.copy(finger.restQuats[j]).multiply(SCRATCH_TMP_Q);
      }
    }
  }

  public setSuppressSelfArms(suppress: boolean): void {
    this.suppressSelfArms = suppress;
  }

  public triggerControlAction(role: Role, slotId: SlotId): void {
    const member = this.members[role];
    const kind = classifySlotAction(slotId);

    const seatPos = new THREE.Vector3();
    const dummyQ = new THREE.Quaternion();
    if (!this.cockpit.getSlotWorldTransform(slotId, seatPos, dummyQ)) return;
    // Wrist sits cleanly back/up from slot so fingertips land directly on the die/switch!
    seatPos.y += 0.085;
    seatPos.z += 0.14;

    const operatePos = new THREE.Vector3();
    if (this.cockpit.getControlOperateWorldPos(slotId, operatePos)) {
      operatePos.y += kind === 'throttle' ? 0.065 : 0.08;
      operatePos.z += kind === 'throttle' ? 0.145 : 0.135;
    } else {
      operatePos.copy(seatPos);
    }

    const isTwoStage = kind === 'throttle' || kind === 'switch' || kind === 'coffee';
    member.activeAction = {
      kind,
      slotId,
      elapsed: 0,
      seatEnd: 0.28,
      operateEnd: isTwoStage ? 0.74 : 0.64,
      totalDuration: isTwoStage ? 1.06 : 0.96,
      startPos: member.curHandPos.clone(),
      seatPos,
      operatePos,
    };
  }

  public triggerRerollAction(role?: Role): void {
    const targetRole = role ?? this.yourRole;
    const member = this.members[targetRole];
    const btnPos = new THREE.Vector3();
    if (!this.cockpit.getRerollWorldPos(btnPos)) return;
    btnPos.y += 0.085;
    btnPos.z += 0.145;

    member.activeAction = {
      kind: 'reroll',
      slotId: null,
      elapsed: 0,
      seatEnd: 0.25,
      operateEnd: 0.58,
      totalDuration: 0.9,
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
    const leanDamp = 1 - Math.exp(-safeDt / 0.13);

    this.cockpit.root.updateWorldMatrix(true, false);

    for (const role of ['pilot', 'copilot'] as const) {
      const m = this.members[role];
      const isLocalPov = !this.isLobby && role === this.yourRole;

      // 1. Visibility & Zero Self-Camera Clipping:
      //    - Lobby: BOTH full seated Captain & First Officer visible in sculpted ribbed seats!
      //    - In-Flight Partner: FULL seated character + ribbed seat + headset + gold epaulettes visible!
      //    - In-Flight Local Player: Hide seat & head permanently (zero camera clip!); show continuous skinned
      //      arm smoothly ONLY during die selection / switch operation so idle view stays 100% clean!
      m.seatMeshGroup.visible = !isLocalPov;
      for (const hm of m.headMeshes) {
        hm.visible = !isLocalPov && !(hm.name === 'Wolf3D_Beard' && role === 'copilot');
      }
      if (m.headAttachments) m.headAttachments.visible = !isLocalPov;

      const hasPovEngagement =
        isLocalPov &&
        !this.suppressSelfArms &&
        Boolean(m.activeAction || (this.selectedDieId && this.dice.getDieWorldPos(this.selectedDieId, SCRATCH_DIE_POS)));
      m.povReveal = THREE.MathUtils.lerp(
        m.povReveal,
        hasPovEngagement ? 1 : 0,
        1 - Math.exp(-safeDt / (hasPovEngagement ? 0.075 : 0.14))
      );

      if (m.modelRoot) {
        m.modelRoot.visible = !isLocalPov || (!this.suppressSelfArms && m.povReveal > 0.05);
      }

      if (!m.modelRoot || !m.modelRoot.visible) {
        if (isLocalPov) {
          m.curHandPos.copy(m.povRestHandPos);
          m.seatRoot.position.copy(m.povSeatPos);
        }
        continue;
      }

      // Position station cleanly (Partner stays in real seat; Local POV leans subtly from side edge when reaching!)
      const breath = Math.sin(elapsed * 1.4 + (role === 'pilot' ? 0 : 1.7));
      let desiredLean = 0;
      let desiredTwist = 0;
      let desiredScoot = 0;
      let desiredHeadYaw = m.sign * 0.1 + Math.sin(elapsed * 0.32 + (role === 'pilot' ? 0 : 2.1)) * 0.07;
      let desiredHeadPitch = -0.04 + breath * 0.015;
      let desiredActionPose: HandPose = 'rest';

      // 2. Evaluate Action Hand Choreography (Reach -> Operate -> Retract)
      const act = m.activeAction;
      if (act) {
        act.elapsed += safeDt;

        if (act.slotId && act.kind !== 'seat_only' && act.kind !== 'reroll') {
          if (this.cockpit.getControlOperateWorldPos(act.slotId, SCRATCH_OP_POS)) {
            act.operatePos.set(
              SCRATCH_OP_POS.x,
              SCRATCH_OP_POS.y + (act.kind === 'throttle' ? 0.065 : 0.08),
              SCRATCH_OP_POS.z + (act.kind === 'throttle' ? 0.145 : 0.135)
            );
          }
        }

        if (act.elapsed < act.seatEnd) {
          const u = smoothstep01(act.elapsed / act.seatEnd);
          m.targetHandPos.lerpVectors(act.startPos, act.seatPos, u);
          m.targetHandPos.y += Math.sin(u * Math.PI) * 0.15;
          desiredActionPose = act.kind === 'reroll' ? 'press_button' : 'pinch_die';
          desiredLean = u * 0.42;
          desiredTwist = -u * m.sign * 0.2;
          desiredScoot = u;
        } else if (act.elapsed < act.operateEnd) {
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
            m.targetHandPos.y -= Math.sin(u * Math.PI) * 0.026;
            desiredActionPose = 'press_button';
          } else {
            m.targetHandPos.copy(act.seatPos);
            m.targetHandPos.y -= Math.sin(u * Math.PI) * 0.022;
            desiredActionPose = u > 0.45 ? 'press_button' : 'pinch_die';
          }
          desiredLean = 0.42;
          desiredTwist = -m.sign * 0.2;
          desiredScoot = 1.0;
        } else if (act.elapsed < act.totalDuration) {
          const u = smoothstep01((act.elapsed - act.operateEnd) / Math.max(0.01, act.totalDuration - act.operateEnd));
          const restTarget = isLocalPov ? m.povRestHandPos : m.restHandPos;
          m.targetHandPos.lerpVectors(act.operatePos, restTarget, u);
          m.targetHandPos.y += Math.sin(u * Math.PI) * 0.1;
          desiredActionPose = 'rest';
          desiredLean = (1 - u) * 0.42;
          desiredTwist = -(1 - u) * m.sign * 0.2;
          desiredScoot = 1 - u;
        } else {
          m.activeAction = null;
        }

        // Smooth natural head glance down toward the exact switch/slot Partner is operating!
        if (!isLocalPov && m.activeAction) {
          SCRATCH_LOOK_DIR.copy(m.targetHandPos).sub(m.seatRoot.position);
          const dx = SCRATCH_LOOK_DIR.x;
          const dz = Math.min(-0.35, SCRATCH_LOOK_DIR.z);
          desiredHeadYaw = THREE.MathUtils.clamp(Math.atan2(-dx, -dz) + m.sign * 0.18, -0.62, 0.62);
          desiredHeadPitch = -0.32;
        }
      } else if (
        isLocalPov &&
        this.selectedDieId &&
        this.dice.getDieWorldPos(this.selectedDieId, SCRATCH_DIE_POS)
      ) {
        m.targetHandPos.set(
          SCRATCH_DIE_POS.x + m.sign * 0.06,
          SCRATCH_DIE_POS.y + 0.11 + Math.sin(elapsed * 3.8) * 0.008,
          SCRATCH_DIE_POS.z + 0.15
        );
        desiredActionPose = 'hover_die';
        desiredLean = 0.22;
        desiredScoot = 0.55;
      } else {
        const restTarget = isLocalPov ? m.povRestHandPos : m.restHandPos;
        m.targetHandPos.set(restTarget.x, restTarget.y + breath * 0.006, restTarget.z);
        desiredActionPose = 'rest';
      }

      // 3. Smoothly Damp Skeletal Spine Lean, Twist, Head Glance & Whole-Body Ergonomic Forward Lean
      m.curHandPos.lerp(m.targetHandPos, armDamp);
      m.curLean = THREE.MathUtils.lerp(m.curLean, desiredLean, leanDamp);
      m.curTwist = THREE.MathUtils.lerp(m.curTwist, desiredTwist, leanDamp);
      m.curScoot = THREE.MathUtils.lerp(m.curScoot, desiredScoot, leanDamp);
      m.curHeadYaw = THREE.MathUtils.lerp(m.curHeadYaw, desiredHeadYaw, headDamp);
      m.curHeadPitch = THREE.MathUtils.lerp(m.curHeadPitch, desiredHeadPitch, headDamp);

      if (isLocalPov) {
        // Local POV torso stays hidden outside side-bottom margin while real continuous skinned arm reaches effortlessly!
        const reachForward = Math.min(0, m.curHandPos.z - 0.1) * 0.45;
        const reachInward = (m.curHandPos.x - m.povRestHandPos.x) * 0.26;
        m.seatRoot.position.set(
          m.sign < 0
            ? Math.min(-1.55, m.povSeatPos.x + reachInward)
            : Math.max(1.55, m.povSeatPos.x + reachInward),
          m.povSeatPos.y - 0.08 * (1 - m.povReveal),
          THREE.MathUtils.clamp(m.povSeatPos.z + reachForward, 0.52, 1.05)
        );
      } else {
        // Partner stays firmly seated in real cockpit seat; subtle whole-body forward lean ONLY during deep reaches!
        m.seatRoot.position.copy(m.baseSeatPos);
        if (m.hips) {
          // modelRoot is rotated PI -> local +Z on Hips moves forward (-Z world)!
          m.hips.position.set(
            m.hipsRestPos.x + m.sign * m.curScoot * 0.07,
            m.hipsRestPos.y + breath * 0.004 - m.curScoot * 0.02,
            m.hipsRestPos.z + m.curScoot * 0.14
          );
        }
      }

      // Distribute forward ergonomic spine lean & inward twist smoothly across Spine -> Spine1 -> Spine2
      // Note: modelRoot is rotated PI around Y, so +X on Spine bends forward toward -Z world!
      const applySpineBone = (
        bone: THREE.Bone | null,
        restQ: THREE.Quaternion,
        leanShare: number,
        twistShare: number
      ) => {
        if (!bone) return;
        SCRATCH_EULER.set(m.curLean * leanShare + breath * 0.008, m.curTwist * twistShare, 0);
        SCRATCH_TMP_Q.setFromEuler(SCRATCH_EULER);
        bone.quaternion.copy(restQ).multiply(SCRATCH_TMP_Q);
      };
      applySpineBone(m.spine, m.spineRestQ, 0.35, 0.35);
      applySpineBone(m.spine1, m.spine1RestQ, 0.35, 0.35);
      applySpineBone(m.spine2, m.spine2RestQ, 0.3, 0.3);

      // Apply natural Neck & Head glance + horizon-stabilizing bank counter-tilt (scale Neck to 0 in local POV!)
      if (m.neck) {
        m.neck.scale.setScalar(isLocalPov ? 0.0001 : 1.0);
        SCRATCH_EULER.set(-m.curHeadPitch * 0.45, m.curHeadYaw * 0.45, this.currentAxis * 0.015);
        SCRATCH_TMP_Q.setFromEuler(SCRATCH_EULER);
        m.neck.quaternion.copy(m.neckRestQ).multiply(SCRATCH_TMP_Q);
      }
      if (m.head) {
        SCRATCH_EULER.set(-m.curHeadPitch * 0.55, m.curHeadYaw * 0.55, this.currentAxis * 0.02);
        SCRATCH_TMP_Q.setFromEuler(SCRATCH_EULER);
        m.head.quaternion.copy(m.headRestQ).multiply(SCRATCH_TMP_Q);
      }

      m.seatRoot.updateWorldMatrix(true, true);

      // 4. Solve Outer Sidestick Arm via 100% Continuous Bone-Rotation IK (Partner & Lobby crew!)
      if (m.sidestickArm && this.cockpit.getSidestickGripWorldPos(role, SCRATCH_STICK_POS)) {
        if (isLocalPov) {
          // Rest local sidestick arm cleanly down by side so no clipped hand intrudes on far margin
          SCRATCH_STICK_POS.set(m.sign * 2.32, -0.32, 0.92);
        }
        this.solveSkinnedArmIK(m.sidestickArm, SCRATCH_STICK_POS, 0.25);
        this.updateSkinnedFingers(m.sidestickArm, 'sidestick', poseDamp);
      }

      // 5. Solve Inner Action Arm via 100% Continuous Bone-Rotation IK (ZERO detached shoulders ever!)
      if (m.actionArm) {
        // Subtle natural clavicle shoulder protraction on Shoulder bone during reaches
        SCRATCH_EULER.set(0, -m.actionArm.handSide * m.curScoot * 0.16, 0);
        SCRATCH_TMP_Q.setFromEuler(SCRATCH_EULER);
        m.actionArm.shoulder.quaternion.copy(m.actionArm.shoulderRestQ).multiply(SCRATCH_TMP_Q);
        m.actionArm.shoulder.updateWorldMatrix(true, true);

        const palmBlend = desiredActionPose === 'rest' ? 0.45 : 0.9;
        this.solveSkinnedArmIK(m.actionArm, m.curHandPos, palmBlend);
        this.updateSkinnedFingers(m.actionArm, desiredActionPose, poseDamp);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const m of this.clonedMaterials) m.dispose();
    for (const role of ['pilot', 'copilot'] as const) {
      this.members[role].modelRoot?.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          (obj as THREE.Mesh).geometry?.dispose();
        }
      });
    }
  }
}
