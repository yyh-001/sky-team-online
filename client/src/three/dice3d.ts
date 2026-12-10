import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ClientGameState, Die, PlacedDie, Role, SlotId } from '../../../shared/types';
import type { CockpitMesh } from './cockpitMesh';
import { getEulerForTopValue, type CockpitTextureBank } from './textures';

interface TrayDieRig {
  role: Role;
  index: number;
  dieId: string;
  mesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  hitboxMesh: THREE.Mesh;
  visible: boolean;
  isHidden: boolean;
  targetValue: number;
  isSelected: boolean;
  isRecommended: boolean;
  isHovered: boolean;
  hasCoffeeMod: boolean;
  // Smooth transforms
  basePos: THREE.Vector3;
  baseQuat: THREE.Quaternion;
  currentPos: THREE.Vector3;
  currentQuat: THREE.Quaternion;
  // Tumble roll animation state
  rollTimer: number;
  rollDuration: number;
  rollSpinAxis: THREE.Vector3;
  rollSpins: number;
  rollPeakHeight: number;
}

interface PlacedDieRig {
  slotId: SlotId;
  role: Role;
  value: number;
  coffeeUsed: number;
  mesh: THREE.Mesh;
  coffeeCollar: THREE.Mesh;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  endQuat: THREE.Quaternion;
  animTime: number;
  animDuration: number;
}

const TEMP_POS = new THREE.Vector3();
const TEMP_QUAT = new THREE.Quaternion();
const TEMP_EULER = new THREE.Euler();
const TEMP_LOCAL_QUAT = new THREE.Quaternion();
const TEMP_EXTRA_QUAT = new THREE.Quaternion();
const TEMP_UP = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0);
const ARC_SPIN_AXIS = new THREE.Vector3(0.4, 1, 0.3).normalize();
const GUIDE_GOLD_COLOR = new THREE.Color('#fde047');

export class DiceManager {
  public readonly root = new THREE.Group();
  public readonly interactiveMeshes: THREE.Object3D[] = [];

  private readonly dieGeometry: THREE.BufferGeometry;
  private readonly ringGeometry: THREE.BufferGeometry;
  private readonly hitboxGeometry: THREE.BufferGeometry;

  private readonly pilotMaterials: THREE.MeshPhysicalMaterial[];
  private readonly copilotMaterials: THREE.MeshPhysicalMaterial[];
  private readonly hiddenMaterials: THREE.MeshPhysicalMaterial[];
  private readonly coffeeCollarMat: THREE.MeshStandardMaterial;

  // Single pooled tutorial spotlight halo + floating chevron pointer for recommended die
  private readonly guideGroup = new THREE.Group();
  private readonly guideOuterRing: THREE.Mesh;
  private readonly guideOuterRingGeo: THREE.BufferGeometry;
  private readonly guideOuterRingMat: THREE.MeshStandardMaterial;
  private readonly guideChevron: THREE.Mesh;
  private readonly guideChevronGeo: THREE.BufferGeometry;
  private readonly guideChevronMat: THREE.MeshStandardMaterial;

  private readonly trayDice: Record<Role, TrayDieRig[]> = {
    pilot: [],
    copilot: [],
  };
  private readonly placedDice = new Map<SlotId, PlacedDieRig>();
  private readonly extraMaterials: THREE.Material[] = [];

  private hoveredDieId: string | null = null;
  private lastRoundSeen = -1;
  private lastPhaseSeen = '';
  private lastTrayPositionsByRole: Record<Role, THREE.Vector3[]> = {
    pilot: [],
    copilot: [],
  };

  constructor(
    textures: CockpitTextureBank,
    private readonly cockpit: CockpitMesh
  ) {
    this.dieGeometry = new RoundedBoxGeometry(0.152, 0.152, 0.152, 4, 0.024);
    this.ringGeometry = new THREE.TorusGeometry(0.1, 0.011, 10, 28);
    this.hitboxGeometry = new THREE.BoxGeometry(0.19, 0.22, 0.19);

    this.pilotMaterials = textures.createDiceMaterials('pilot');
    this.copilotMaterials = textures.createDiceMaterials('copilot');
    this.hiddenMaterials = textures.createDiceMaterials('hidden');

    this.coffeeCollarMat = new THREE.MeshStandardMaterial({
      color: '#c084fc',
      emissive: '#a855f7',
      emissiveIntensity: 1.25,
      roughness: 0.25,
    });

    // Pooled tutorial spotlight halo + floating emerald-gold downward pointer chevron
    this.guideOuterRingGeo = new THREE.TorusGeometry(0.118, 0.011, 10, 32);
    this.guideOuterRingMat = new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#10b981',
      emissiveIntensity: 2.6,
      transparent: true,
      opacity: 0.92,
      roughness: 0.2,
    });
    this.guideOuterRing = new THREE.Mesh(this.guideOuterRingGeo, this.guideOuterRingMat);
    this.guideOuterRing.rotation.x = Math.PI / 2;

    this.guideChevronGeo = new THREE.ConeGeometry(0.036, 0.068, 4);
    this.guideChevronMat = new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#34d399',
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    this.guideChevron = new THREE.Mesh(this.guideChevronGeo, this.guideChevronMat);
    this.guideChevron.rotation.x = Math.PI; // point downward at the recommended die!
    this.guideChevron.position.y = 0.23;

    this.guideGroup.add(this.guideOuterRing, this.guideChevron);
    this.guideGroup.visible = false;
    this.root.add(this.guideGroup);

    // Build 4 Pilot tray dice + 4 Co-Pilot tray dice
    (['pilot', 'copilot'] as const).forEach((role) => {
      for (let i = 0; i < 4; i++) {
        const basePos = new THREE.Vector3();
        const baseQuat = new THREE.Quaternion();
        cockpit.getTrayAnchorWorldTransform(role, i, basePos, baseQuat);
        this.lastTrayPositionsByRole[role].push(basePos.clone());

        const mats = role === 'pilot' ? this.pilotMaterials : this.copilotMaterials;
        const mesh = new THREE.Mesh(this.dieGeometry, mats);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.position.copy(basePos);
        mesh.quaternion.copy(baseQuat);
        this.root.add(mesh);

        const ringMat = new THREE.MeshStandardMaterial({
          color: role === 'pilot' ? '#38bdf8' : '#fb923c',
          emissive: role === 'pilot' ? '#0ea5e9' : '#f97316',
          emissiveIntensity: 0.0,
          transparent: true,
          opacity: 0.0,
          roughness: 0.2,
        });
        this.extraMaterials.push(ringMat);

        const ringMesh = new THREE.Mesh(this.ringGeometry, ringMat);
        ringMesh.rotation.x = Math.PI / 2;
        ringMesh.position.copy(basePos);
        this.root.add(ringMesh);

        // Generous raycast hitbox following the die
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        this.extraMaterials.push(hitMat);
        const hitboxMesh = new THREE.Mesh(this.hitboxGeometry, hitMat);
        hitboxMesh.position.copy(basePos);
        hitboxMesh.userData = { kind: 'die', dieId: `${role}_preview_${i}`, role, selectable: false };
        this.root.add(hitboxMesh);
        this.interactiveMeshes.push(hitboxMesh);

        this.trayDice[role].push({
          role,
          index: i,
          dieId: `${role}_preview_${i}`,
          mesh,
          ringMesh,
          ringMat,
          hitboxMesh,
          visible: true,
          isHidden: false,
          targetValue: ((i + (role === 'pilot' ? 1 : 2)) % 6) + 1,
          isSelected: false,
          isRecommended: false,
          isHovered: false,
          hasCoffeeMod: false,
          basePos,
          baseQuat,
          currentPos: basePos.clone(),
          currentQuat: baseQuat.clone(),
          rollTimer: 0,
          rollDuration: 0.8,
          rollSpinAxis: new THREE.Vector3(1, 0.5, 0.3).normalize(),
          rollSpins: 3,
          rollPeakHeight: 0.4,
        });
      }
    });
  }

  public setHoveredDie(dieId: string | null): void {
    this.hoveredDieId = dieId;
  }

  /** Returns live world position of a visible unplaced tray die (for 3D crew IK hover/pinch). */
  public getDieWorldPos(dieId: string, outPos: THREE.Vector3): boolean {
    for (const role of ['pilot', 'copilot'] as const) {
      for (const rig of this.trayDice[role]) {
        if (rig.visible && rig.dieId === dieId) {
          outPos.copy(rig.currentPos);
          return true;
        }
      }
    }
    return false;
  }

  public triggerRollAnimation(): void {
    (['pilot', 'copilot'] as const).forEach((role) => {
      this.trayDice[role].forEach((rig, idx) => {
        if (!rig.visible) return;
        rig.rollDuration = 0.68 + idx * 0.085 + Math.random() * 0.1;
        rig.rollTimer = rig.rollDuration;
        rig.rollPeakHeight = 0.34 + Math.random() * 0.18;
        rig.rollSpins = 2.5 + Math.random() * 2.0;
        rig.rollSpinAxis
          .set(
            (Math.random() - 0.5) * 2,
            0.6 + Math.random(),
            (Math.random() - 0.5) * 2
          )
          .normalize();
      });
    });
  }

  public syncState(
    state: ClientGameState | null,
    selectedDieId: string | null,
    coffeeDelta: number,
    recommendedDieId: string | null = null
  ): void {
    // Refresh tray anchor world transforms cleanly
    (['pilot', 'copilot'] as const).forEach((role) => {
      for (let i = 0; i < 4; i++) {
        const rig = this.trayDice[role][i];
        this.cockpit.getTrayAnchorWorldTransform(role, i, rig.basePos, rig.baseQuat);
        this.lastTrayPositionsByRole[role][i].copy(rig.basePos);
      }
    });

    const isLobby = !state || state.phase === 'lobby';
    const yourRole: Role = state?.yourRole ?? 'pilot';
    const isPlacement = state?.phase === 'placement';
    const isMyTurn = Boolean(isPlacement && state && state.currentTurn === yourRole);

    // Detect transition into placement / new round to trigger dice roll tumble automatically
    if (
      state &&
      state.phase === 'placement' &&
      (this.lastPhaseSeen === 'strategy' ||
        this.lastPhaseSeen === 'rerolling' ||
        (this.lastRoundSeen !== -1 && this.lastRoundSeen !== state.round))
    ) {
      this.triggerRollAnimation();
    }
    this.lastRoundSeen = state?.round ?? -1;
    this.lastPhaseSeen = state?.phase ?? 'lobby';

    // 1. Sync Tray Dice
    (['pilot', 'copilot'] as const).forEach((role) => {
      const roleDice: Die[] = state?.dice[role] ?? [];
      const isMine = role === yourRole;

      for (let i = 0; i < 4; i++) {
        const rig = this.trayDice[role][i];
        if (isLobby) {
          // Showcase decorative glossy dice in Lobby 3D cockpit
          rig.visible = true;
          rig.isHidden = false;
          rig.dieId = `${role}_preview_${i}`;
          rig.targetValue = role === 'pilot' ? [2, 4, 5, 6][i] : [1, 3, 4, 6][i];
          rig.isSelected = false;
          rig.isRecommended = false;
          rig.hasCoffeeMod = false;
          rig.mesh.material = role === 'pilot' ? this.pilotMaterials : this.copilotMaterials;
          rig.hitboxMesh.userData = { kind: 'die', dieId: rig.dieId, role, selectable: false };
          rig.mesh.visible = true;
          rig.ringMesh.visible = false;
          rig.hitboxMesh.visible = false;
          continue;
        }

        const die = roleDice[i];
        if (!die || die.used || state?.phase === 'strategy') {
          rig.visible = false;
          rig.isSelected = false;
          rig.isRecommended = false;
          rig.mesh.visible = false;
          rig.ringMesh.visible = false;
          rig.hitboxMesh.userData = { kind: 'die', dieId: die?.id ?? '', role, selectable: false };
          continue;
        }

        rig.visible = true;
        rig.mesh.visible = true;
        rig.ringMesh.visible = true;
        rig.dieId = die.id;

        const masked = !isMine && die.value === 0;
        rig.isHidden = masked;
        rig.mesh.material = masked
          ? this.hiddenMaterials
          : role === 'pilot'
            ? this.pilotMaterials
            : this.copilotMaterials;

        const selected = isMine && selectedDieId === die.id;
        rig.isSelected = selected;
        rig.isRecommended = Boolean(
          isMine && isMyTurn && !die.used && recommendedDieId === die.id && !selected
        );
        rig.hasCoffeeMod = selected && coffeeDelta !== 0;

        // If selected and coffeeDelta is active, smoothly show adjusted face value!
        const displayVal = masked
          ? 1
          : selected
            ? Math.max(1, Math.min(6, die.value + coffeeDelta))
            : die.value;
        rig.targetValue = displayVal;

        rig.hitboxMesh.userData = {
          kind: 'die',
          dieId: die.id,
          role,
          selectable: isMine && isMyTurn && !die.used,
        };
      }
    });

    // 2. Sync Placed Dice sitting inside the 20 3D Console Sockets
    const activeSlots = state && !isLobby ? state.slots : {};
    const presentSlotIds = new Set<SlotId>();

    (Object.entries(activeSlots) as Array<[SlotId, PlacedDie | undefined]>).forEach(
      ([slotId, placed]) => {
        if (!placed) return;
        presentSlotIds.add(slotId);

        const existing = this.placedDice.get(slotId);
        if (
          existing &&
          existing.role === placed.role &&
          existing.value === placed.value &&
          existing.coffeeUsed === placed.coffeeUsed
        ) {
          return;
        }

        // Remove outdated die mesh if replaced
        if (existing) {
          this.root.remove(existing.mesh, existing.coffeeCollar);
          this.placedDice.delete(slotId);
        }

        const endPos = new THREE.Vector3();
        const endQuat = new THREE.Quaternion();
        if (!this.cockpit.getSlotWorldTransform(slotId, endPos, endQuat)) return;

        // Compute orientation so placed.value points straight up along socket normal (+Y)
        const [rx, ry, rz] = getEulerForTopValue(placed.value);
        TEMP_EULER.set(rx, ry, rz);
        TEMP_LOCAL_QUAT.setFromEuler(TEMP_EULER);
        endQuat.multiply(TEMP_LOCAL_QUAT);

        // Start arc from role's tray area
        const trayFallback = this.lastTrayPositionsByRole[placed.role][1] ?? new THREE.Vector3(0, 0, 0.2);
        const startPos = trayFallback.clone();
        startPos.y += 0.08;

        const mats = placed.role === 'pilot' ? this.pilotMaterials : this.copilotMaterials;
        const mesh = new THREE.Mesh(this.dieGeometry, mats);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.scale.setScalar(0.95);
        mesh.position.copy(startPos);
        mesh.quaternion.copy(endQuat);
        this.root.add(mesh);

        const coffeeCollar = new THREE.Mesh(this.ringGeometry, this.coffeeCollarMat);
        // Align collar flat with socket plane
        this.cockpit.getSlotWorldTransform(slotId, TEMP_POS, TEMP_QUAT);
        coffeeCollar.position.copy(TEMP_POS);
        TEMP_UP.set(0, 1, 0).applyQuaternion(TEMP_QUAT);
        coffeeCollar.position.addScaledVector(TEMP_UP, -0.068);
        coffeeCollar.quaternion.copy(TEMP_QUAT);
        coffeeCollar.rotateX(Math.PI / 2);
        coffeeCollar.visible = placed.coffeeUsed > 0;
        this.root.add(coffeeCollar);

        this.placedDice.set(slotId, {
          slotId,
          role: placed.role,
          value: placed.value,
          coffeeUsed: placed.coffeeUsed,
          mesh,
          coffeeCollar,
          startPos,
          endPos,
          endQuat,
          animTime: 0,
          animDuration: 0.42,
        });
      }
    );

    // Clear placed dice that are no longer on the board (e.g., new round started!)
    for (const [slotId, rig] of this.placedDice) {
      if (!presentSlotIds.has(slotId)) {
        this.root.remove(rig.mesh, rig.coffeeCollar);
        this.placedDice.delete(slotId);
      }
    }
  }

  public update(dt: number, elapsed: number): boolean {
    const safeDt = Math.min(dt, 0.05);
    const smooth = 1 - Math.exp(-safeDt / 0.085);
    let anyMoving = false;

    let recommendedAnchorRig: TrayDieRig | null = null;

    // 1. Update Tray Dice (tumble roll, selection hover lift, tutorial spotlight, coffee aura, face rotation)
    (['pilot', 'copilot'] as const).forEach((role) => {
      for (const rig of this.trayDice[role]) {
        if (!rig.visible) continue;
        if (rig.isRecommended) {
          recommendedAnchorRig = rig;
        }

        rig.isHovered = Boolean(
          rig.hitboxMesh.userData.selectable && this.hoveredDieId === rig.dieId
        );

        // Compute target face orientation in world space
        const [rx, ry, rz] = getEulerForTopValue(rig.targetValue);
        TEMP_EULER.set(rx, ry, rz);
        TEMP_LOCAL_QUAT.setFromEuler(TEMP_EULER);

        TEMP_QUAT.copy(rig.baseQuat);
        if (rig.isSelected) {
          // Gently tilt selected die slightly toward viewer so pips look ultra crisp
          TEMP_EXTRA_QUAT.setFromAxisAngle(X_AXIS, 0.22);
          TEMP_QUAT.multiply(TEMP_EXTRA_QUAT);
        }
        TEMP_QUAT.multiply(TEMP_LOCAL_QUAT);

        // Target resting position
        TEMP_POS.copy(rig.basePos);
        if (rig.isSelected) {
          TEMP_POS.y += 0.115 + Math.sin(elapsed * 4.5) * 0.014;
          TEMP_POS.z -= 0.02;
        } else if (rig.isRecommended) {
          // Gentle inviting bob so the newcomer immediately spots the recommended 3D die
          TEMP_POS.y += 0.036 + Math.sin(elapsed * 4.8) * 0.015;
        } else if (rig.isHovered) {
          TEMP_POS.y += 0.042;
        }

        // Apply tumbling roll bounce if active
        if (rig.rollTimer > 0) {
          anyMoving = true;
          rig.rollTimer = Math.max(0, rig.rollTimer - safeDt);
          const progress = 1 - rig.rollTimer / rig.rollDuration; // 0..1

          // Two realistic damped bounces!
          let bounceY = 0;
          if (progress < 0.62) {
            const p = progress / 0.62;
            bounceY = Math.sin(p * Math.PI) * rig.rollPeakHeight;
          } else if (progress < 0.86) {
            const p = (progress - 0.62) / 0.24;
            bounceY = Math.sin(p * Math.PI) * rig.rollPeakHeight * 0.28;
          } else {
            const p = (progress - 0.86) / 0.14;
            bounceY = Math.sin(p * Math.PI) * rig.rollPeakHeight * 0.09;
          }

          rig.currentPos.copy(TEMP_POS);
          rig.currentPos.y += bounceY;
          rig.currentPos.z -= (1 - progress) * 0.12;

          // Smooth decaying 3D tumble settling onto exact target face!
          const remSpin = Math.pow(1 - progress, 1.85) * rig.rollSpins * Math.PI * 2;
          TEMP_EXTRA_QUAT.setFromAxisAngle(rig.rollSpinAxis, remSpin);
          rig.currentQuat.copy(TEMP_QUAT).multiply(TEMP_EXTRA_QUAT);
        } else {
          if (rig.currentPos.distanceToSquared(TEMP_POS) > 0.00001) {
            anyMoving = true;
          }
          rig.currentPos.lerp(TEMP_POS, smooth);
          rig.currentQuat.slerp(TEMP_QUAT, smooth);
        }

        rig.mesh.position.copy(rig.currentPos);
        rig.mesh.quaternion.copy(rig.currentQuat);
        rig.hitboxMesh.position.copy(rig.currentPos);

        // Selection & Coffee Aura Ring below die
        rig.ringMesh.position.set(rig.basePos.x, rig.basePos.y - 0.068, rig.basePos.z);
        if (rig.isSelected) {
          const pulse = 0.72 + 0.28 * Math.sin(elapsed * 6.5);
          if (rig.hasCoffeeMod) {
            rig.ringMat.color.set('#e879f9');
            rig.ringMat.emissive.set('#c084fc');
            rig.ringMat.emissiveIntensity = 3.0 * pulse;
          } else {
            rig.ringMat.color.set(role === 'pilot' ? '#7dd3fc' : '#fdba74');
            rig.ringMat.emissive.set(role === 'pilot' ? '#38bdf8' : '#f97316');
            rig.ringMat.emissiveIntensity = 2.6 * pulse;
          }
          rig.ringMat.opacity = 0.94;
          rig.ringMesh.scale.setScalar(1.08 + pulse * 0.08);
          rig.ringMesh.rotation.z = elapsed * 1.4;
        } else if (rig.isRecommended) {
          // Pulsing emerald-gold guidance ring under the recommended unplaced 3D die
          const pulse = 0.65 + 0.35 * Math.sin(elapsed * 5.8);
          rig.ringMat.color.set('#34d399').lerp(GUIDE_GOLD_COLOR, pulse * 0.35);
          rig.ringMat.emissive.set('#10b981');
          rig.ringMat.emissiveIntensity = 2.4 + pulse * 1.1;
          rig.ringMat.opacity = 0.94;
          rig.ringMesh.scale.setScalar(1.06 + pulse * 0.1);
          rig.ringMesh.rotation.z = -elapsed * 1.6;
        } else if (rig.isHovered) {
          rig.ringMat.color.set('#ffffff');
          rig.ringMat.emissive.set(role === 'pilot' ? '#38bdf8' : '#fb923c');
          rig.ringMat.emissiveIntensity = 1.85;
          rig.ringMat.opacity = 0.84;
          rig.ringMesh.scale.setScalar(1.03);
        } else if (rig.hitboxMesh.userData.selectable) {
          // Gentle subtle ready ring so player knows their dice are clickable!
          const gentle = 0.55 + 0.35 * Math.sin(elapsed * 2.8 + rig.index);
          rig.ringMat.color.set(role === 'pilot' ? '#38bdf8' : '#fb923c');
          rig.ringMat.emissive.set(role === 'pilot' ? '#0ea5e9' : '#f97316');
          rig.ringMat.emissiveIntensity = 0.85 * gentle;
          rig.ringMat.opacity = 0.45 * gentle;
          rig.ringMesh.scale.setScalar(0.95);
        } else {
          rig.ringMat.opacity = 0;
          rig.ringMat.emissiveIntensity = 0;
        }
      }
    });

    // Pooled emerald-gold spotlight halo + floating chevron pointer over the recommended unplaced die
    if (recommendedAnchorRig) {
      const r: TrayDieRig = recommendedAnchorRig;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.6);
      this.guideGroup.visible = true;
      this.guideGroup.position.set(r.basePos.x, r.basePos.y - 0.062, r.basePos.z);
      this.guideOuterRing.scale.setScalar(1.12 + pulse * 0.14);
      this.guideOuterRingMat.opacity = 0.45 + pulse * 0.45;
      this.guideOuterRingMat.emissiveIntensity = 2.0 + pulse * 1.4;
      this.guideChevron.position.y = 0.25 + Math.sin(elapsed * 5.6) * 0.026;
      this.guideChevron.rotation.y = elapsed * 2.2;
      this.guideChevronMat.emissiveIntensity = 1.9 + pulse * 1.2;
    } else {
      this.guideGroup.visible = false;
    }

    // 2. Update Placed Dice flying smoothly along parabolic arcs into console sockets
    for (const rig of this.placedDice.values()) {
      if (rig.animTime < rig.animDuration) {
        anyMoving = true;
        rig.animTime = Math.min(rig.animDuration, rig.animTime + safeDt);
        const t = rig.animTime / rig.animDuration;
        // Ease-out cubic for crisp magnetic snap into socket
        const ease = 1 - Math.pow(1 - t, 3);
        const arcHeight = Math.sin(t * Math.PI) * 0.32;

        rig.mesh.position.lerpVectors(rig.startPos, rig.endPos, ease);
        rig.mesh.position.y += arcHeight;

        const spinLeft = (1 - ease) * Math.PI * 1.5;
        TEMP_EXTRA_QUAT.setFromAxisAngle(ARC_SPIN_AXIS, spinLeft);
        rig.mesh.quaternion.copy(rig.endQuat).multiply(TEMP_EXTRA_QUAT);
      } else {
        rig.mesh.position.copy(rig.endPos);
        rig.mesh.quaternion.copy(rig.endQuat);
      }
    }
    return anyMoving;
  }

  public dispose(): void {
    this.dieGeometry.dispose();
    this.ringGeometry.dispose();
    this.hitboxGeometry.dispose();
    this.guideOuterRingGeo.dispose();
    this.guideOuterRingMat.dispose();
    this.guideChevronGeo.dispose();
    this.guideChevronMat.dispose();
    for (const m of this.pilotMaterials) m.dispose();
    for (const m of this.copilotMaterials) m.dispose();
    for (const m of this.hiddenMaterials) m.dispose();
    this.coffeeCollarMat.dispose();
    for (const m of this.extraMaterials) m.dispose();
  }
}
