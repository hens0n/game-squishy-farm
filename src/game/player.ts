import * as THREE from 'three';
import { DEFAULT_FARMER_STYLE } from '../data/catalog';
import type { FarmerStyle, WorldObstacle } from '../data/types';
import { Sfx } from '../systems/sound';
import type { Input } from './input';

const DEFAULT_WORLD_RADIUS = 29;
const PLAYER_RADIUS = 0.48;
const SPEED = 7;
const TURN_SPEED = 10;

function resolveObstacles(pos: THREE.Vector3, obstacles: WorldObstacle[], radius: number): void {
  for (let pass = 0; pass < 2; pass++) {
    for (const obs of obstacles) {
      if (obs.kind === 'circle') {
        const dx = pos.x - obs.x;
        const dz = pos.z - obs.z;
        const minDist = obs.r + radius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = minDist - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            pos.z += minDist;
          }
        }
      } else {
        const closestX = THREE.MathUtils.clamp(pos.x, obs.x - obs.hw, obs.x + obs.hw);
        const closestZ = THREE.MathUtils.clamp(pos.z, obs.z - obs.hd, obs.z + obs.hd);
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius) {
          if (distSq > 0.00001) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            // Inside box — push out nearest face
            const left = Math.abs(pos.x - (obs.x - obs.hw));
            const right = Math.abs(obs.x + obs.hw - pos.x);
            const top = Math.abs(pos.z - (obs.z - obs.hd));
            const bottom = Math.abs(obs.z + obs.hd - pos.z);
            const min = Math.min(left, right, top, bottom);
            if (min === left) pos.x = obs.x - obs.hw - radius;
            else if (min === right) pos.x = obs.x + obs.hw + radius;
            else if (min === top) pos.z = obs.z - obs.hd - radius;
            else pos.z = obs.z + obs.hd + radius;
          }
        }
      }
    }
  }
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Chibi girl farmer with skeletal hierarchy:
 * hips → legs → boots, torso → arms / headPivot / hair.
 */
export class Player {
  mesh: THREE.Group;
  position = new THREE.Vector3(0, 0, 5.8);
  yaw = Math.PI;

  private scene: THREE.Scene;
  private bob = 0;
  private lastStepSign = 1;
  private walkBlend = 0;
  private idleTime = 0;
  private patTimer = 0;
  private waveTimer = 0;
  private lookTarget: THREE.Vector3 | null = null;
  private walkTarget: THREE.Vector3 | null = null;
  private headYaw = 0;

  private leftLeg!: THREE.Object3D;
  private rightLeg!: THREE.Object3D;
  private leftArm!: THREE.Object3D;
  private rightArm!: THREE.Object3D;
  private torso!: THREE.Object3D;
  private hips!: THREE.Object3D;
  private headPivot!: THREE.Group;
  private hatAnchor!: THREE.Object3D;
  private leftBraid!: THREE.Object3D;
  private rightBraid!: THREE.Object3D;
  private skirt!: THREE.Object3D;
  private overallMat!: THREE.MeshStandardMaterial;
  private overallDarkMat!: THREE.MeshStandardMaterial;
  private blouseMat!: THREE.MeshStandardMaterial;
  private hatMat!: THREE.MeshStandardMaterial;
  private bowMat!: THREE.MeshStandardMaterial;
  private hairMat!: THREE.MeshStandardMaterial;
  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.mesh = this.buildGirlFarmerMesh();
    scene.add(this.mesh);
    this.syncMesh();
  }

  /** Optional world point for the farmer's head to gently turn toward. */
  setLookTarget(x: number | null, z: number | null): void {
    if (x === null || z === null) {
      this.lookTarget = null;
      return;
    }
    if (!this.lookTarget) this.lookTarget = new THREE.Vector3();
    this.lookTarget.set(x, 0, z);
  }

  /** Cute leaning forward patting wave when petting a squishy. */
  triggerPat(): void {
    this.patTimer = 0.55;
  }

  /** Cheerful farm wave when whistling to call squishies! */
  triggerWave(): void {
    this.waveTimer = 0.9;
  }

  /** Set a tap-to-walk destination on the meadow. */
  setWalkTarget(x: number, z: number): void {
    if (!this.walkTarget) this.walkTarget = new THREE.Vector3();
    this.walkTarget.set(x, 0, z);
  }

  clearWalkTarget(): void {
    this.walkTarget = null;
  }

  /** Live wardrobe recolor! */
  applyStyle(style?: FarmerStyle): void {
    const s = style ?? DEFAULT_FARMER_STYLE;
    this.hairMat.color.set(s.hairColor);
    this.overallMat.color.set(s.overallColor);
    this.overallDarkMat.color.set(s.overallColor).multiplyScalar(0.76);
    this.blouseMat.color.set(s.blouseColor);
    this.hatMat.color.set(s.hatColor);
    this.bowMat.color.set(s.bowColor);
  }

  /** World position right atop the farmer's straw hat for carried squishies. */
  getHatRideWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.mesh.updateMatrixWorld(true);
    return this.hatAnchor.getWorldPosition(out);
  }

  update(
    dt: number,
    input: Input,
    cameraYaw: number,
    obstacles?: WorldObstacle[],
    worldRadius = DEFAULT_WORLD_RADIUS,
  ): void {
    this.idleTime += dt;
    const move = input.moveVector();
    const manualMoving = move.x !== 0 || move.z !== 0;
    let moving = manualMoving;
    let wx = 0;
    let wz = 0;

    if (manualMoving) {
      this.walkTarget = null;
      const sin = Math.sin(cameraYaw);
      const cos = Math.cos(cameraYaw);
      wx = move.x * cos + move.z * sin;
      wz = -move.x * sin + move.z * cos;
    } else if (this.walkTarget) {
      const dx = this.walkTarget.x - this.position.x;
      const dz = this.walkTarget.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.45) {
        this.walkTarget = null;
      } else {
        moving = true;
        const slow = Math.min(1, dist / 1.4);
        wx = (dx / dist) * slow;
        wz = (dz / dist) * slow;
      }
    }

    if (moving) {
      this.position.x += wx * SPEED * dt;
      this.position.z += wz * SPEED * dt;

      const targetYaw = Math.atan2(wx, wz);
      const diff = wrapAngle(targetYaw - this.yaw);
      this.yaw += diff * Math.min(1, TURN_SPEED * dt);
    }

    // Slide smoothly around world obstacles
    if (obstacles && obstacles.length > 0) {
      resolveObstacles(this.position, obstacles, PLAYER_RADIUS);
    }

    // Clamp inside circular pasture fence
    const maxR = Math.max(4, worldRadius - PLAYER_RADIUS - 0.1);
    const rSq = this.position.x * this.position.x + this.position.z * this.position.z;
    if (rSq > maxR * maxR) {
      const r = Math.sqrt(rSq);
      this.position.x = (this.position.x / r) * maxR;
      this.position.z = (this.position.z / r) * maxR;
    }

    // Smooth walk amplitude blend (never unwinds phase angle backwards!)
    const targetBlend = moving ? 1 : 0;
    this.walkBlend += (targetBlend - this.walkBlend) * (1 - Math.exp(-dt * 12));
    if (this.walkBlend < 0.005) this.walkBlend = 0;

    if (this.walkBlend > 0) {
      this.bob += dt * (11.5 + this.walkBlend * 1.5);
      // Soft footstep tap on each zero-crossing of stride
      const s = Math.sin(this.bob) >= 0 ? 1 : -1;
      if (s !== this.lastStepSign && this.walkBlend > 0.35) {
        this.lastStepSign = s;
        Sfx.footstep();
      }
    }

    // Patting & wave animation timers
    let patPhase = 0;
    let patBlend = 0;
    if (this.patTimer > 0) {
      this.patTimer = Math.max(0, this.patTimer - dt);
      const progress = 1 - this.patTimer / 0.55;
      patBlend = Math.sin(progress * Math.PI);
      patPhase = progress * Math.PI * 3;
    }
    let waveBlend = 0;
    let wavePhase = 0;
    if (this.waveTimer > 0) {
      this.waveTimer = Math.max(0, this.waveTimer - dt);
      const p = 1 - this.waveTimer / 0.9;
      waveBlend = Math.sin(p * Math.PI);
      wavePhase = p * Math.PI * 5;
    }

    const breath = Math.sin(this.idleTime * 2.1);

    // Walk cycle — legs swing, boots ride along as children
    const swing = Math.sin(this.bob) * 0.68 * this.walkBlend;
    const side = Math.sin(this.bob) * 0.06 * this.walkBlend;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftLeg.rotation.z = 0.04;
    this.rightLeg.rotation.z = -0.04;

    this.leftArm.rotation.x = THREE.MathUtils.lerp(-swing * 0.85, -2.55, waveBlend);
    this.leftArm.rotation.z = THREE.MathUtils.lerp(
      0.22 + breath * 0.02,
      0.55 + Math.sin(wavePhase) * 0.35,
      waveBlend,
    );

    // Right arm waves forward smoothly during patting or overhead when calling squishies
    const walkArmX = swing * 0.85;
    const patArmX = -1.15 + Math.sin(patPhase) * 0.35;
    const armAfterPatX = THREE.MathUtils.lerp(walkArmX, patArmX, patBlend);
    this.rightArm.rotation.x = THREE.MathUtils.lerp(armAfterPatX, -2.55, waveBlend);
    const armAfterPatZ = THREE.MathUtils.lerp(-0.22 - breath * 0.02, -0.35, patBlend);
    this.rightArm.rotation.z = THREE.MathUtils.lerp(
      armAfterPatZ,
      -0.55 - Math.sin(wavePhase) * 0.35,
      waveBlend,
    );

    // Hip bounce (ONLY hips bounce — ground shadow stays firmly at y = 0.02!)
    const hop = Math.abs(Math.sin(this.bob)) * 0.08 * this.walkBlend;
    this.hips.position.y = hop + breath * 0.012 * (1 - this.walkBlend);
    this.hips.rotation.y = side;
    this.hips.rotation.z = side * 0.35;

    this.torso.rotation.x = 0.07 * this.walkBlend + 0.16 * patBlend;
    this.torso.rotation.z = -side * 0.45;
    this.torso.position.y = breath * 0.008;

    // Subtle head turn toward lookTarget (nearest squishy) when close/idle
    let desiredHeadYaw = 0;
    if (this.lookTarget) {
      const dx = this.lookTarget.x - this.position.x;
      const dz = this.lookTarget.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.15 && dist < 5.5) {
        const targetWorldYaw = Math.atan2(dx, dz);
        desiredHeadYaw = THREE.MathUtils.clamp(wrapAngle(targetWorldYaw - this.yaw), -0.55, 0.55);
      }
    }
    this.headYaw += (desiredHeadYaw - this.headYaw) * (1 - Math.exp(-dt * 6));
    this.headPivot.rotation.y = this.headYaw;
    this.headPivot.rotation.x = 0.04 * breath * (1 - this.walkBlend) + 0.12 * patBlend;

    // Skirt sways opposite step
    this.skirt.rotation.z = -side * 1.1;
    this.skirt.rotation.x = Math.abs(Math.sin(this.bob)) * 0.04 * this.walkBlend;

    // Braids sway smoothly
    const sway = Math.sin(this.bob) * 0.28 * this.walkBlend + Math.sin(this.idleTime * 1.8) * 0.05;
    this.leftBraid.rotation.z = 0.4 + sway * 0.52;
    this.rightBraid.rotation.z = -0.4 - sway * 0.52;
    this.leftBraid.rotation.x = sway * 0.32;
    this.rightBraid.rotation.x = -sway * 0.32;

    this.syncMesh();
  }

  private syncMesh(): void {
    this.mesh.position.set(this.position.x, 0, this.position.z);
    this.mesh.rotation.y = this.yaw;
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries = [];
    this.materials = [];
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildGirlFarmerMesh(): THREE.Group {
    const g = new THREE.Group();

    const shadow = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(0.48, 28)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x000000,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        }),
      ),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.scale.set(1.15, 1, 0.85);
    g.add(shadow);

    // Deduplicated shared materials
    const skin = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffd8c4, roughness: 0.45, metalness: 0.02 }));
    const bootMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x8b4a6a, roughness: 0.55 }));
    const overallMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5cb86a, roughness: 0.5 }));
    const overallDark = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x3f9a50, roughness: 0.5 }));
    const blouseMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffb6d0, roughness: 0.45 }));
    const hatMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf0d890, roughness: 0.65 }));
    const bowMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xff6eb4, roughness: 0.42 }));
    const hairMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xc4783a, roughness: 0.62 }));
    this.overallMat = overallMat;
    this.overallDarkMat = overallDark;
    this.blouseMat = blouseMat;
    this.hatMat = hatMat;
    this.bowMat = bowMat;
    this.hairMat = hairMat;
    const sockMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xfff0f6, roughness: 0.65 }));
    const flowerMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xff8ec8, roughness: 0.45, emissive: 0xff8ec8, emissiveIntensity: 0.12 }),
    );
    const centerMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffe066, roughness: 0.5 }));
    const buttonMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xff6eb4, metalness: 0.2, roughness: 0.4 }));
    const cheekMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xff8aaa, transparent: true, opacity: 0.68, roughness: 0.5 }),
    );
    const freckleMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xe8a080, roughness: 0.7 }));
    const eyeWhiteMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
    const irisMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x5a8fd4, roughness: 0.28 }));
    const pupilMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1220, roughness: 0.2 }));
    const shineMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const lashMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x2a1a30, roughness: 0.5 }));
    const noseMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xf0b0a0, roughness: 0.48 }));
    const smileMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0xd06080, roughness: 0.45 }));

    // Hips root — everything that walks bounces from here
    this.hips = new THREE.Group();
    g.add(this.hips);

    // Shared leg geometries
    const pantGeo = this.trackGeo(new THREE.CapsuleGeometry(0.105, 0.26, 6, 14));
    const sockGeo = this.trackGeo(new THREE.SphereGeometry(0.1, 12, 10));
    const bootGeo = this.trackGeo(new THREE.SphereGeometry(0.125, 14, 12));
    const toeGeo = this.trackGeo(new THREE.SphereGeometry(0.08, 10, 8));

    this.leftLeg = new THREE.Group();
    this.rightLeg = new THREE.Group();
    this.leftLeg.position.set(-0.15, 0.72, 0);
    this.rightLeg.position.set(0.15, 0.72, 0);

    for (const leg of [this.leftLeg, this.rightLeg]) {
      const pant = new THREE.Mesh(pantGeo, overallMat);
      pant.position.y = -0.2;
      pant.castShadow = true;
      leg.add(pant);

      const sock = new THREE.Mesh(sockGeo, sockMat);
      sock.scale.set(1.05, 0.55, 1.05);
      sock.position.y = -0.42;
      leg.add(sock);

      const boot = new THREE.Mesh(bootGeo, bootMat);
      boot.scale.set(1.05, 0.58, 1.35);
      boot.position.set(0, -0.55, 0.06);
      boot.castShadow = true;
      leg.add(boot);

      const toe = new THREE.Mesh(toeGeo, bootMat);
      toe.scale.set(0.95, 0.55, 1.1);
      toe.position.set(0, -0.56, 0.16);
      leg.add(toe);
    }
    this.hips.add(this.leftLeg, this.rightLeg);

    // Torso
    this.torso = new THREE.Group();
    this.hips.add(this.torso);

    this.skirt = new THREE.Group();
    this.skirt.position.y = 0.78;
    const skirtMain = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.42, 20, 16)), overallMat);
    skirtMain.scale.set(1.15, 0.55, 1.1);
    skirtMain.position.y = 0.02;
    skirtMain.castShadow = true;
    this.skirt.add(skirtMain);
    const hem = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.4, 0.05, 8, 24)), overallDark);
    hem.rotation.x = Math.PI / 2;
    hem.position.y = -0.12;
    this.skirt.add(hem);
    const skirtFlare = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.38, 16, 12)), overallMat);
    skirtFlare.scale.set(1.25, 0.35, 1.2);
    skirtFlare.position.y = -0.08;
    this.skirt.add(skirtFlare);
    this.torso.add(this.skirt);

    const bodice = new THREE.Mesh(this.trackGeo(new THREE.CapsuleGeometry(0.3, 0.26, 8, 16)), overallMat);
    bodice.position.y = 1.12;
    bodice.castShadow = true;
    this.torso.add(bodice);

    const bib = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.16, 14, 12)), overallMat);
    bib.scale.set(1.15, 0.95, 0.35);
    bib.position.set(0, 1.28, 0.26);
    this.torso.add(bib);

    const pocket = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.09, 12, 10)), overallDark);
    pocket.scale.set(1.15, 1.0, 0.4);
    pocket.position.set(0, 1.18, 0.32);
    this.torso.add(pocket);
    const flower = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.048, 10, 8)), flowerMat);
    flower.position.set(0, 1.26, 0.36);
    this.torso.add(flower);
    const center = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.022, 8, 6)), centerMat);
    center.position.set(0, 1.26, 0.4);
    this.torso.add(center);

    const strapGeo = this.trackGeo(new THREE.CapsuleGeometry(0.035, 0.28, 4, 8));
    const btnGeo = this.trackGeo(new THREE.SphereGeometry(0.032, 10, 8));
    for (const dx of [-0.12, 0.12]) {
      const strap = new THREE.Mesh(strapGeo, overallDark);
      strap.position.set(dx, 1.4, 0.18);
      this.torso.add(strap);
      const btn = new THREE.Mesh(btnGeo, buttonMat);
      btn.position.set(dx, 1.48, 0.24);
      this.torso.add(btn);
    }

    const blouse = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.28, 18, 14)), blouseMat);
    blouse.position.y = 1.38;
    blouse.scale.set(1.08, 0.58, 0.95);
    blouse.castShadow = true;
    this.torso.add(blouse);
    const puffGeo = this.trackGeo(new THREE.SphereGeometry(0.12, 14, 12));
    for (const dx of [-0.32, 0.32]) {
      const puff = new THREE.Mesh(puffGeo, blouseMat);
      puff.position.set(dx, 1.36, 0);
      puff.scale.set(1.15, 0.9, 1.05);
      this.torso.add(puff);
    }

    // Head pivot at neck so head turns gently toward squishies
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 1.54, 0);
    this.torso.add(this.headPivot);

    const head = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.33, 24, 20)), skin);
    head.position.y = 0.26;
    head.castShadow = true;
    this.headPivot.add(head);

    const cheekGeo = this.trackGeo(new THREE.SphereGeometry(0.07, 12, 10));
    for (const dx of [-0.21, 0.21]) {
      const cheek = new THREE.Mesh(cheekGeo, cheekMat);
      cheek.position.set(dx, 0.19, 0.22);
      this.headPivot.add(cheek);
    }

    const freckleGeo = this.trackGeo(new THREE.SphereGeometry(0.011, 6, 5));
    for (const [fx, fy] of [
      [-0.08, 0.18],
      [-0.12, 0.16],
      [0.09, 0.18],
      [0.13, 0.16],
      [0, 0.15],
    ] as const) {
      const f = new THREE.Mesh(freckleGeo, freckleMat);
      f.position.set(fx, fy, 0.32);
      this.headPivot.add(f);
    }

    const eyeWhiteGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 14, 12));
    const irisGeo = this.trackGeo(new THREE.SphereGeometry(0.052, 12, 10));
    const pupilGeo = this.trackGeo(new THREE.SphereGeometry(0.03, 10, 8));
    const shineGeo = this.trackGeo(new THREE.SphereGeometry(0.016, 8, 6));
    const lashGeo = this.trackGeo(new THREE.CapsuleGeometry(0.007, 0.035, 2, 4));
    for (const dx of [-0.105, 0.105]) {
      const white = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
      white.position.set(dx, 0.31, 0.27);
      white.scale.set(1, 1.05, 0.55);
      this.headPivot.add(white);
      const iris = new THREE.Mesh(irisGeo, irisMat);
      iris.position.set(dx, 0.31, 0.32);
      this.headPivot.add(iris);
      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(dx, 0.31, 0.35);
      this.headPivot.add(pupil);
      const shine = new THREE.Mesh(shineGeo, shineMat);
      shine.position.set(dx + 0.014, 0.325, 0.37);
      this.headPivot.add(shine);
      for (let i = 0; i < 3; i++) {
        const lash = new THREE.Mesh(lashGeo, lashMat);
        const a = -0.4 + i * 0.4;
        lash.position.set(dx + Math.sin(a) * 0.035, 0.38 + Math.cos(a) * 0.01, 0.3);
        lash.rotation.z = a * 0.55;
        this.headPivot.add(lash);
      }
    }

    const nose = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.032, 10, 8)), noseMat);
    nose.position.set(0, 0.22, 0.33);
    this.headPivot.add(nose);

    const smile = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.065, 0.011, 6, 16, Math.PI)), smileMat);
    smile.position.set(0, 0.13, 0.31);
    smile.rotation.x = Math.PI;
    smile.rotation.z = Math.PI;
    this.headPivot.add(smile);

    const hairTop = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.36, 20, 16)), hairMat);
    hairTop.position.set(0, 0.42, -0.02);
    hairTop.scale.set(1.1, 0.72, 1.08);
    hairTop.castShadow = true;
    this.headPivot.add(hairTop);

    const sideHairGeo = this.trackGeo(new THREE.SphereGeometry(0.13, 14, 12));
    for (const dx of [-0.27, 0.27]) {
      const side = new THREE.Mesh(sideHairGeo, hairMat);
      side.position.set(dx, 0.26, 0.04);
      side.scale.set(0.72, 1.2, 0.9);
      this.headPivot.add(side);
    }

    const bangGeo = this.trackGeo(new THREE.SphereGeometry(0.115, 12, 10));
    for (const dx of [-0.12, 0, 0.12]) {
      const bang = new THREE.Mesh(bangGeo, hairMat);
      bang.position.set(dx, 0.42, 0.2);
      bang.scale.set(1.1, 0.55, 0.7);
      this.headPivot.add(bang);
    }

    // Braids ride with headPivot
    this.leftBraid = new THREE.Group();
    this.rightBraid = new THREE.Group();
    this.leftBraid.position.set(-0.3, 0.28, -0.04);
    this.rightBraid.position.set(0.3, 0.28, -0.04);
    const tipGeo = this.trackGeo(new THREE.SphereGeometry(0.05, 10, 8));
    for (const [braid, side] of [
      [this.leftBraid, -1],
      [this.rightBraid, 1],
    ] as const) {
      for (let i = 0; i < 5; i++) {
        const bead = new THREE.Mesh(
          this.trackGeo(new THREE.SphereGeometry(0.085 - i * 0.007, 12, 10)),
          hairMat,
        );
        bead.position.set(side * 0.015 * i, -0.1 - i * 0.13, -0.03 * i);
        bead.castShadow = true;
        braid.add(bead);
      }
      const tip = new THREE.Mesh(tipGeo, bowMat);
      tip.position.set(side * 0.05, -0.78, -0.12);
      tip.scale.set(1.35, 0.7, 0.6);
      braid.add(tip);
    }
    this.leftBraid.rotation.z = 0.4;
    this.rightBraid.rotation.z = -0.4;
    this.headPivot.add(this.leftBraid, this.rightBraid);

    // Hat
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 0.54, 0);
    hatGroup.rotation.z = -0.06;
    this.headPivot.add(hatGroup);
    const brim = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.48, 0.52, 0.04, 28)), hatMat);
    brim.castShadow = true;
    hatGroup.add(brim);
    const crown = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.22, 16, 12)), hatMat);
    crown.scale.set(1.15, 0.75, 1.15);
    crown.position.y = 0.14;
    crown.castShadow = true;
    hatGroup.add(crown);
    const band = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.25, 0.03, 6, 24)), bowMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.04;
    hatGroup.add(band);
    const bowSideGeo = this.trackGeo(new THREE.SphereGeometry(0.075, 12, 10));
    const bowL = new THREE.Mesh(bowSideGeo, bowMat);
    bowL.position.set(0.2, 0.05, 0.12);
    bowL.scale.set(1.25, 0.7, 0.5);
    hatGroup.add(bowL);
    const bowR = new THREE.Mesh(bowSideGeo, bowMat);
    bowR.position.set(0.32, 0.05, 0.1);
    bowR.scale.set(1.25, 0.7, 0.5);
    hatGroup.add(bowR);
    const bowKnot = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.038, 10, 8)), bowMat);
    bowKnot.position.set(0.26, 0.05, 0.14);
    hatGroup.add(bowKnot);

    this.hatAnchor = new THREE.Object3D();
    this.hatAnchor.position.set(0, 0.28, 0);
    hatGroup.add(this.hatAnchor);

    // Arms
    this.leftArm = new THREE.Group();
    this.rightArm = new THREE.Group();
    this.leftArm.position.set(-0.42, 1.34, 0);
    this.rightArm.position.set(0.42, 1.34, 0);
    const sleeveGeo = this.trackGeo(new THREE.SphereGeometry(0.105, 14, 12));
    const forearmGeo = this.trackGeo(new THREE.CapsuleGeometry(0.07, 0.18, 5, 12));
    const handGeo = this.trackGeo(new THREE.SphereGeometry(0.085, 12, 10));
    for (const arm of [this.leftArm, this.rightArm]) {
      const sleeve = new THREE.Mesh(sleeveGeo, blouseMat);
      sleeve.position.y = -0.02;
      sleeve.scale.set(1.2, 0.95, 1.15);
      arm.add(sleeve);
      const forearm = new THREE.Mesh(forearmGeo, skin);
      forearm.position.y = -0.28;
      arm.add(forearm);
      const hand = new THREE.Mesh(handGeo, skin);
      hand.position.y = -0.46;
      hand.castShadow = true;
      arm.add(hand);
    }
    this.torso.add(this.leftArm, this.rightArm);

    return g;
  }
}
