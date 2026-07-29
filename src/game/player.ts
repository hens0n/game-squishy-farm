import * as THREE from 'three';
import type { Input } from './input';

const BOUNDS = 30;
const SPEED = 7;
const TURN_SPEED = 10;

export class Player {
  mesh: THREE.Group;
  position = new THREE.Vector3(0, 0, 5);
  yaw = 0;
  private bob = 0;
  private leftLeg!: THREE.Object3D;
  private rightLeg!: THREE.Object3D;
  private leftArm!: THREE.Object3D;
  private rightArm!: THREE.Object3D;
  private moving = false;

  constructor(scene: THREE.Scene) {
    this.mesh = this.buildKidMesh();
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

      this.bob += dt * 14;
    } else {
      this.bob *= 0.9;
    }

    this.position.x = THREE.MathUtils.clamp(this.position.x, -BOUNDS, BOUNDS);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -BOUNDS, BOUNDS);

    // walk cycle
    const swing = this.moving ? Math.sin(this.bob) * 0.55 : 0;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.7;
    this.rightArm.rotation.x = swing * 0.7;

    this.syncMesh();
  }

  private syncMesh(): void {
    this.mesh.position.copy(this.position);
    this.mesh.position.y = Math.abs(Math.sin(this.bob)) * 0.07;
    this.mesh.rotation.y = this.yaw;
  }

  private buildKidMesh(): THREE.Group {
    const g = new THREE.Group();

    // soft ground shadow
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 20),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    g.add(shadow);

    // boots
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x5a3a28, roughness: 0.7 });
    const leftBoot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bootMat);
    const rightBoot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), bootMat);
    leftBoot.scale.set(1, 0.55, 1.2);
    rightBoot.scale.set(1, 0.55, 1.2);
    leftBoot.position.set(-0.15, 0.08, 0.04);
    rightBoot.position.set(0.15, 0.08, 0.04);
    g.add(leftBoot, rightBoot);

    // legs (pivots at hip)
    const legMat = new THREE.MeshStandardMaterial({ color: 0x3d6fb8, roughness: 0.65 });
    this.leftLeg = new THREE.Group();
    this.rightLeg = new THREE.Group();
    this.leftLeg.position.set(-0.15, 0.72, 0);
    this.rightLeg.position.set(0.15, 0.72, 0);
    const leftLegMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.38, 4, 10), legMat);
    const rightLegMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.38, 4, 10), legMat);
    leftLegMesh.position.y = -0.28;
    rightLegMesh.position.y = -0.28;
    this.leftLeg.add(leftLegMesh);
    this.rightLeg.add(rightLegMesh);
    g.add(this.leftLeg, this.rightLeg);

    // overalls body
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.34, 0.42, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0x5cb85a, roughness: 0.6 }),
    );
    body.position.y = 1.05;
    body.castShadow = true;
    g.add(body);

    // overall straps
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x3d8a3a });
    for (const dx of [-0.14, 0.14]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.06), strapMat);
      strap.position.set(dx, 1.35, 0.18);
      g.add(strap);
    }
    // pocket
    const pocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.18, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x4a9e48 }),
    );
    pocket.position.set(0, 0.95, 0.32);
    g.add(pocket);

    // yellow shirt under overalls
    const shirt = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfff0a0, roughness: 0.55 }),
    );
    shirt.position.y = 1.32;
    shirt.scale.set(1, 0.7, 0.9);
    g.add(shirt);

    // head
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 18, 16),
      new THREE.MeshStandardMaterial({ color: 0xffd4b8, roughness: 0.5 }),
    );
    head.position.y = 1.78;
    head.castShadow = true;
    g.add(head);

    // cheeks
    const cheekMat = new THREE.MeshStandardMaterial({
      color: 0xff9aaa,
      transparent: true,
      opacity: 0.55,
      roughness: 0.6,
    });
    const leftCheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), cheekMat);
    const rightCheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), cheekMat);
    leftCheek.position.set(-0.2, 1.72, 0.2);
    rightCheek.position.set(0.2, 1.72, 0.2);
    g.add(leftCheek, rightCheek);

    // eyes
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2a1a30 });
    const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xffffff });
    for (const dx of [-0.1, 0.1]) {
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), eyeWhite);
      white.position.set(dx, 1.82, 0.24);
      white.scale.z = 0.6;
      g.add(white);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), eyeMat);
      pupil.position.set(dx, 1.82, 0.28);
      g.add(pupil);
      const shine = new THREE.Mesh(
        new THREE.SphereGeometry(0.015, 6, 4),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      shine.position.set(dx + 0.015, 1.835, 0.31);
      g.add(shine);
    }

    // smile
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.07, 0.012, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x2a1a30 }),
    );
    smile.position.set(0, 1.68, 0.28);
    smile.rotation.x = Math.PI;
    smile.rotation.z = Math.PI;
    g.add(smile);

    // hair
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.75 });
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), hairMat);
    hair.position.set(0, 1.92, -0.04);
    hair.scale.set(1.05, 0.65, 1.0);
    g.add(hair);
    // bangs
    const bang = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), hairMat);
    bang.position.set(0, 1.98, 0.18);
    bang.scale.set(1.4, 0.5, 0.6);
    g.add(bang);

    // straw hat
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xf0d890, roughness: 0.7 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.05, 20), hatMat);
    brim.position.y = 2.05;
    brim.castShadow = true;
    g.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.28, 14), hatMat);
    crown.position.y = 2.22;
    g.add(crown);
    // hat band
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.27, 0.03, 6, 16),
      new THREE.MeshStandardMaterial({ color: 0xe07070 }),
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = 2.1;
    g.add(band);

    // arms
    const armMat = new THREE.MeshStandardMaterial({ color: 0xffd4b8, roughness: 0.55 });
    this.leftArm = new THREE.Group();
    this.rightArm = new THREE.Group();
    this.leftArm.position.set(-0.42, 1.3, 0);
    this.rightArm.position.set(0.42, 1.3, 0);
    const leftArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.38, 4, 10), armMat);
    const rightArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.38, 4, 10), armMat);
    leftArmMesh.position.y = -0.25;
    rightArmMesh.position.y = -0.25;
    this.leftArm.add(leftArmMesh);
    this.rightArm.add(rightArmMesh);
    // hands
    const handMat = new THREE.MeshStandardMaterial({ color: 0xffd4b8 });
    const lh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), handMat);
    const rh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), handMat);
    lh.position.y = -0.5;
    rh.position.y = -0.5;
    this.leftArm.add(lh);
    this.rightArm.add(rh);
    g.add(this.leftArm, this.rightArm);

    // farm backpack
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.42, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xc87840, roughness: 0.7 }),
    );
    bag.position.set(0, 1.15, -0.38);
    bag.castShadow = true;
    g.add(bag);
    const flap = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.12, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xa06030 }),
    );
    flap.position.set(0, 1.35, -0.38);
    g.add(flap);

    return g;
  }
}
