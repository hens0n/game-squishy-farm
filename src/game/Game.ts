import * as THREE from 'three';
import type { Account } from '../data/types';
import { getZoneAt } from '../systems/farmLogic';
import { saveAccount } from '../systems/account';
import { Input } from './input';
import { Player } from './player';
import { createSquishyMesh, updateSquishyMesh } from './squishyMesh';
import { buildWorld, updateWorld, type WorldHandles } from './world';

export type PromptInfo = {
  zoneLabel: string | null;
  zoneAction: string | null;
  nearSquishyId: string | null;
  nearSquishyName: string | null;
};

export class Game {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: Input;
  player: Player;
  account: Account;

  private squishyGroup = new THREE.Group();
  private world!: WorldHandles;
  private clock = new THREE.Clock();
  private running = false;
  private cameraYaw = 0;
  private cameraPitch = 0.42;
  private cameraDistance = 9;
  private animId = 0;
  private onPrompt: (info: PromptInfo) => void;
  private onFrameHud: () => void;
  private lastPromptKey = '';

  constructor(
    canvas: HTMLCanvasElement,
    account: Account,
    onPrompt: (info: PromptInfo) => void,
    onFrameHud: () => void,
  ) {
    this.account = account;
    this.onPrompt = onPrompt;
    this.onFrameHud = onFrameHud;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 140);

    this.input = new Input(canvas);
    this.world = buildWorld(this.scene);
    this.player = new Player(this.scene);
    this.scene.add(this.squishyGroup);
    this.rebuildSquishies();

    window.addEventListener('resize', this.onResize);
  }

  setAccount(account: Account): void {
    this.account = account;
    this.rebuildSquishies();
  }

  rebuildSquishies(): void {
    while (this.squishyGroup.children.length) {
      const child = this.squishyGroup.children[0]!;
      this.squishyGroup.remove(child);
      disposeObject(child);
    }
    for (const s of this.account.farm.squishies) {
      this.squishyGroup.add(createSquishyMesh(s));
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    this.loop();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.animId);
  }

  dispose(): void {
    this.stop();
    this.input.dispose();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }

  private onResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  rotateCamera(dir: number): void {
    this.cameraYaw += dir * 0.08;
  }

  zoomCamera(delta: number): void {
    this.cameraDistance = THREE.MathUtils.clamp(this.cameraDistance + delta, 5, 16);
  }

  getPrompt(): PromptInfo {
    const zone = getZoneAt(this.player.position.x, this.player.position.z);
    let nearId: string | null = null;
    let nearName: string | null = null;
    let best = 2.2;
    for (const child of this.squishyGroup.children) {
      const id = child.userData.squishyId as string;
      const dx = child.position.x - this.player.position.x;
      const dz = child.position.z - this.player.position.z;
      const d = Math.hypot(dx, dz);
      if (d < best) {
        best = d;
        nearId = id;
        const sq = this.account.farm.squishies.find((s) => s.id === id);
        nearName = sq?.name ?? null;
      }
    }
    return {
      zoneLabel: zone?.label ?? null,
      zoneAction: zone?.action ?? null,
      nearSquishyId: nearId,
      nearSquishyName: nearName,
    };
  }

  syncSquishyPositionsToAccount(): void {
    for (const child of this.squishyGroup.children) {
      const id = child.userData.squishyId as string;
      const s = this.account.farm.squishies.find((sq) => sq.id === id);
      if (s) {
        s.x = child.position.x;
        s.z = child.position.z;
      }
    }
    saveAccount(this.account);
  }

  private loop = () => {
    if (!this.running) return;
    this.animId = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.elapsedTime;

    if (this.input.isDown('KeyQ')) this.cameraYaw += 1.4 * dt;
    if (this.input.isDown('KeyE')) this.cameraYaw -= 1.4 * dt;

    this.player.update(dt, this.input, this.cameraYaw);
    updateWorld(this.world.animatables, time);

    for (const child of this.squishyGroup.children) {
      updateSquishyMesh(child as THREE.Group, dt, time);
    }

    this.updateCamera();
    this.renderer.render(this.scene, this.camera);

    const prompt = this.getPrompt();
    const key = `${prompt.zoneAction}|${prompt.nearSquishyId}`;
    if (key !== this.lastPromptKey) {
      this.lastPromptKey = key;
      this.onPrompt(prompt);
    }
    this.onFrameHud();
  };

  private updateCamera(): void {
    const target = this.player.position.clone();
    target.y += 1.45;

    const offset = new THREE.Vector3(
      Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * this.cameraDistance,
      Math.sin(this.cameraPitch) * this.cameraDistance + 1.6,
      Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * this.cameraDistance,
    );

    const desired = target.clone().add(offset);
    this.camera.position.lerp(desired, 0.12);
    this.camera.lookAt(target);
  }
}

function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => disposeMaterial(m));
      } else if (mat) {
        disposeMaterial(mat);
      }
    }
    if (child instanceof THREE.Sprite) {
      // Name labels use unique canvas textures; species art is shared — only dispose unique maps
      const map = child.material.map;
      if (map && map.userData?.shared !== true && map instanceof THREE.CanvasTexture) {
        map.dispose();
      }
      child.material.dispose();
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  const m = mat as THREE.MeshStandardMaterial;
  // Don't dispose shared procedural maps repeatedly in a tight rebuild loop if recreated;
  // still dispose canvas maps owned by this mesh.
  if (m.map && m.map.userData?.shared !== true) {
    // skip shared
  }
  mat.dispose();
}
