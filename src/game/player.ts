import * as THREE from 'three';
import type { Input } from './input';

const BOUNDS = 30;
const SPEED = 7;
const TURN_SPEED = 10;

/**
 * Chibi girl farmer with a proper skeletal hierarchy:
 * hips → legs → boots (boots move with the walk), torso → arms/head/hair.
 */
export class Player {
  mesh: THREE.Group;
  position = new THREE.Vector3(0, 0, 5);
  yaw = 0;
  private bob = 0;
  private leftLeg!: THREE.Object3D;
  private rightLeg!: THREE.Object3D;
  private leftArm!: THREE.Object3D;
  private rightArm!: THREE.Object3D;
  private torso!: THREE.Object3D;
  private hips!: THREE.Object3D;
  private leftBraid!: THREE.Object3D;
  private rightBraid!: THREE.Object3D;
  private skirt!: THREE.Object3D;
  private moving = false;

  constructor(scene: THREE.Scene) {
    this.mesh = this.buildGirlFarmerMesh();
    scene.add(this.mesh);
    this.syncMesh();
  }

  update(dt: number, input: Input, cameraYaw: number): void {
    const move = input.moveVector();
    this.moving = move.x !== 0 || move.z !== 0;

    if (this.moving) {
      const sin = Math.sin(cameraYaw);
      const cos = Math.cos(cameraYaw);
      const wx = move.x * cos + move.z * sin;
      const wz = -move.x * sin + move.z * cos;

      this.position.x += wx * SPEED * dt;
      this.position.z += wz * SPEED * dt;

      const targetYaw = Math.atan2(wx, wz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, TURN_SPEED * dt);

      this.bob += dt * 13;
    } else {
      this.bob *= 0.88;
    }

    this.position.x = THREE.MathUtils.clamp(this.position.x, -BOUNDS, BOUNDS);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -BOUNDS, BOUNDS);

    // Walk cycle — legs swing, boots ride along as children
    const swing = this.moving ? Math.sin(this.bob) * 0.7 : 0;
    const side = this.moving ? Math.sin(this.bob) * 0.06 : 0;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftLeg.rotation.z = 0.04;
    this.rightLeg.rotation.z = -0.04;

    this.leftArm.rotation.x = -swing * 0.85;
    this.rightArm.rotation.x = swing * 0.85;
    this.leftArm.rotation.z = 0.22;
    this.rightArm.rotation.z = -0.22;

    // Hip bounce + slight sway
    const hop = this.moving ? Math.abs(Math.sin(this.bob)) * 0.05 : 0;
    this.hips.position.y = hop;
    this.hips.rotation.y = side;
    this.hips.rotation.z = side * 0.4;

    this.torso.rotation.x = this.moving ? 0.08 : 0;
    this.torso.rotation.z = -side * 0.5;
    this.torso.position.y = hop * 0.4;

    // Skirt sways opposite step
    if (this.skirt) {
      this.skirt.rotation.z = -side * 1.2;
      this.skirt.rotation.x = this.moving ? Math.abs(Math.sin(this.bob)) * 0.04 : 0;
    }

    // Braids sway
    const sway = this.moving ? Math.sin(this.bob) * 0.28 : Math.sin(this.bob * 0.25) * 0.06;
    this.leftBraid.rotation.z = 0.4 + sway * 0.55;
    this.rightBraid.rotation.z = -0.4 - sway * 0.55;
    this.leftBraid.rotation.x = sway * 0.35;
    this.rightBraid.rotation.x = -sway * 0.35;

    this.syncMesh();
  }

  private syncMesh(): void {
    this.mesh.position.copy(this.position);
    this.mesh.position.y = this.moving ? Math.abs(Math.sin(this.bob)) * 0.06 : 0;
    this.mesh.rotation.y = this.yaw;
  }

  private buildGirlFarmerMesh(): THREE.Group {
    const g = new THREE.Group();

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.48, 28),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.scale.set(1.15, 1, 0.85);
    g.add(shadow);

    const skin = new THREE.MeshStandardMaterial({
      color: 0xffd8c4,
      roughness: 0.45,
      metalness: 0.02,
    });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x8b4a6a, roughness: 0.55 });
    const overallMat = new THREE.MeshStandardMaterial({ color: 0x5cb86a, roughness: 0.5 });
    const overallDark = new THREE.MeshStandardMaterial({ color: 0x3f9a50, roughness: 0.5 });
    const blouseMat = new THREE.MeshStandardMaterial({ color: 0xffb6d0, roughness: 0.45 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xf0d890, roughness: 0.65 });
    const bowMat = new THREE.MeshStandardMaterial({ color: 0xff6eb4, roughness: 0.42 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0xc4783a, roughness: 0.62 });
    const sockMat = new THREE.MeshStandardMaterial({ color: 0xfff0f6, roughness: 0.65 });

    // Hips root — everything that walks bounces from here
    this.hips = new THREE.Group();
    g.add(this.hips);

    // ── Legs (hip pivot) — boots parented here so they move ──
    this.leftLeg = new THREE.Group();
    this.rightLeg = new THREE.Group();
    this.leftLeg.position.set(-0.15, 0.72, 0);
    this.rightLeg.position.set(0.15, 0.72, 0);

    for (const leg of [this.leftLeg, this.rightLeg]) {
      // thigh / pant
      const pant = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.26, 6, 14), overallMat);
      pant.position.y = -0.2;
      pant.castShadow = true;
      leg.add(pant);

      // sock cuff
      const sock = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), sockMat);
      sock.scale.set(1.05, 0.55, 1.05);
      sock.position.y = -0.42;
      leg.add(sock);

      // boot body
      const boot = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), bootMat);
      boot.scale.set(1.05, 0.58, 1.35);
      boot.position.set(0, -0.55, 0.06);
      boot.castShadow = true;
      leg.add(boot);

      // boot toe
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), bootMat);
      toe.scale.set(0.95, 0.55, 1.1);
      toe.position.set(0, -0.56, 0.16);
      leg.add(toe);
    }
    this.hips.add(this.leftLeg, this.rightLeg);

    // ── Torso (child of hips so it rides hop) ───────────
    this.torso = new THREE.Group();
    this.hips.add(this.torso);

    // Soft flared skirt — sphere-ish silhouette, less cylindrical “block”
    this.skirt = new THREE.Group();
    this.skirt.position.y = 0.78;
    const skirtMain = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), overallMat);
    skirtMain.scale.set(1.15, 0.55, 1.1);
    skirtMain.position.y = 0.02;
    skirtMain.castShadow = true;
    this.skirt.add(skirtMain);
    // hem ruffle as soft torus
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 24), overallDark);
    hem.rotation.x = Math.PI / 2;
    hem.position.y = -0.12;
    this.skirt.add(hem);
    // soft layers for volume
    const skirtFlare = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), overallMat);
    skirtFlare.scale.set(1.25, 0.35, 1.2);
    skirtFlare.position.y = -0.08;
    this.skirt.add(skirtFlare);
    this.torso.add(this.skirt);

    // Bodice — rounded capsule
    const bodice = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.26, 8, 16), overallMat);
    bodice.position.y = 1.12;
    bodice.castShadow = true;
    this.torso.add(bodice);

    // Bib (rounded box via scaled sphere)
    const bib = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), overallMat);
    bib.scale.set(1.15, 0.95, 0.35);
    bib.position.set(0, 1.28, 0.26);
    this.torso.add(bib);

    // Heart pocket
    const pocket = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), overallDark);
    pocket.scale.set(1.15, 1.0, 0.4);
    pocket.position.set(0, 1.18, 0.32);
    this.torso.add(pocket);
    const flower = new THREE.Mesh(
      new THREE.SphereGeometry(0.048, 10, 8),
      new THREE.MeshStandardMaterial({
        color: 0xff8ec8,
        roughness: 0.45,
        emissive: 0xff8ec8,
        emissiveIntensity: 0.12,
      }),
    );
    flower.position.set(0, 1.26, 0.36);
    this.torso.add(flower);
    const center = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffe066 }),
    );
    center.position.set(0, 1.26, 0.4);
    this.torso.add(center);

    // Straps
    for (const dx of [-0.12, 0.12]) {
      const strap = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.28, 4, 8), overallDark);
      strap.position.set(dx, 1.4, 0.18);
      this.torso.add(strap);
      const btn = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xff6eb4, metalness: 0.2, roughness: 0.4 }),
      );
      btn.position.set(dx, 1.48, 0.24);
      this.torso.add(btn);
    }

    // Blouse + puffy sleeves
    const blouse = new THREE.Mesh(new THREE.SphereGeometry(0.28, 18, 14), blouseMat);
    blouse.position.y = 1.38;
    blouse.scale.set(1.08, 0.58, 0.95);
    blouse.castShadow = true;
    this.torso.add(blouse);
    for (const dx of [-0.32, 0.32]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), blouseMat);
      puff.position.set(dx, 1.36, 0);
      puff.scale.set(1.15, 0.9, 1.05);
      this.torso.add(puff);
    }

    // ── Head ────────────────────────────────────────────
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 24, 20), skin);
    head.position.y = 1.8;
    head.castShadow = true;
    this.torso.add(head);

    const cheekMat = new THREE.MeshStandardMaterial({
      color: 0xff8aaa,
      transparent: true,
      opacity: 0.68,
      roughness: 0.5,
    });
    for (const dx of [-0.21, 0.21]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), cheekMat);
      cheek.position.set(dx, 1.73, 0.22);
      this.torso.add(cheek);
    }

    const freckleMat = new THREE.MeshStandardMaterial({ color: 0xe8a080, roughness: 0.7 });
    for (const [fx, fy] of [
      [-0.08, 1.72],
      [-0.12, 1.7],
      [0.09, 1.72],
      [0.13, 1.7],
      [0, 1.69],
    ] as const) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), freckleMat);
      f.position.set(fx, fy, 0.32);
      this.torso.add(f);
    }

    for (const dx of [-0.105, 0.105]) {
      const white = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 14, 12),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }),
      );
      white.position.set(dx, 1.85, 0.27);
      white.scale.set(1, 1.05, 0.55);
      this.torso.add(white);
      const iris = new THREE.Mesh(
        new THREE.SphereGeometry(0.052, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0x5a8fd4, roughness: 0.28 }),
      );
      iris.position.set(dx, 1.85, 0.32);
      this.torso.add(iris);
      const pupil = new THREE.Mesh(
        new THREE.SphereGeometry(0.03, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x1a1220, roughness: 0.2 }),
      );
      pupil.position.set(dx, 1.85, 0.35);
      this.torso.add(pupil);
      const shine = new THREE.Mesh(
        new THREE.SphereGeometry(0.016, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      shine.position.set(dx + 0.014, 1.865, 0.37);
      this.torso.add(shine);
      const lashMat = new THREE.MeshStandardMaterial({ color: 0x2a1a30 });
      for (let i = 0; i < 3; i++) {
        const lash = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.035, 2, 4), lashMat);
        const a = -0.4 + i * 0.4;
        lash.position.set(dx + Math.sin(a) * 0.035, 1.92 + Math.cos(a) * 0.01, 0.3);
        lash.rotation.z = a * 0.55;
        this.torso.add(lash);
      }
    }

    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf0b0a0, roughness: 0.48 }),
    );
    nose.position.set(0, 1.76, 0.33);
    this.torso.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.065, 0.011, 6, 16, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0xd06080 }),
    );
    smile.position.set(0, 1.67, 0.31);
    smile.rotation.x = Math.PI;
    smile.rotation.z = Math.PI;
    this.torso.add(smile);

    // Hair volume
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 16), hairMat);
    hairTop.position.set(0, 1.96, -0.02);
    hairTop.scale.set(1.1, 0.72, 1.08);
    hairTop.castShadow = true;
    this.torso.add(hairTop);

    for (const dx of [-0.27, 0.27]) {
      const side = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), hairMat);
      side.position.set(dx, 1.8, 0.04);
      side.scale.set(0.72, 1.2, 0.9);
      this.torso.add(side);
    }

    for (const dx of [-0.12, 0, 0.12]) {
      const bang = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), hairMat);
      bang.position.set(dx, 1.96, 0.2);
      bang.scale.set(1.1, 0.55, 0.7);
      this.torso.add(bang);
    }

    // Braids
    this.leftBraid = new THREE.Group();
    this.rightBraid = new THREE.Group();
    this.leftBraid.position.set(-0.3, 1.82, -0.04);
    this.rightBraid.position.set(0.3, 1.82, -0.04);
    for (const [braid, side] of [
      [this.leftBraid, -1],
      [this.rightBraid, 1],
    ] as const) {
      for (let i = 0; i < 5; i++) {
        const bead = new THREE.Mesh(
          new THREE.SphereGeometry(0.085 - i * 0.007, 12, 10),
          hairMat,
        );
        bead.position.set(side * 0.015 * i, -0.1 - i * 0.13, -0.03 * i);
        bead.castShadow = true;
        braid.add(bead);
      }
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), bowMat);
      tip.position.set(side * 0.05, -0.78, -0.12);
      tip.scale.set(1.35, 0.7, 0.6);
      braid.add(tip);
    }
    this.leftBraid.rotation.z = 0.4;
    this.rightBraid.rotation.z = -0.4;
    this.torso.add(this.leftBraid, this.rightBraid);

    // Hat
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 2.08, 0);
    hatGroup.rotation.z = -0.06;
    this.torso.add(hatGroup);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.04, 28), hatMat);
    brim.castShadow = true;
    hatGroup.add(brim);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), hatMat);
    crown.scale.set(1.15, 0.75, 1.15);
    crown.position.y = 0.14;
    crown.castShadow = true;
    hatGroup.add(crown);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 6, 24), bowMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.04;
    hatGroup.add(band);
    const bowL = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), bowMat);
    bowL.position.set(0.2, 0.05, 0.12);
    bowL.scale.set(1.25, 0.7, 0.5);
    hatGroup.add(bowL);
    const bowR = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), bowMat);
    bowR.position.set(0.32, 0.05, 0.1);
    bowR.scale.set(1.25, 0.7, 0.5);
    hatGroup.add(bowR);
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), bowMat);
    bowKnot.position.set(0.26, 0.05, 0.14);
    hatGroup.add(bowKnot);

    // Arms
    this.leftArm = new THREE.Group();
    this.rightArm = new THREE.Group();
    this.leftArm.position.set(-0.42, 1.34, 0);
    this.rightArm.position.set(0.42, 1.34, 0);
    for (const arm of [this.leftArm, this.rightArm]) {
      const sleeve = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), blouseMat);
      sleeve.position.y = -0.02;
      sleeve.scale.set(1.2, 0.95, 1.15);
      arm.add(sleeve);
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.18, 5, 12), skin);
      forearm.position.y = -0.28;
      arm.add(forearm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skin);
      hand.position.y = -0.46;
      hand.castShadow = true;
      arm.add(hand);
    }
    this.torso.add(this.leftArm, this.rightArm);

    return g;
  }
}
