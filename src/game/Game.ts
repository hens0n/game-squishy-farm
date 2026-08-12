import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Account, GraphicsQuality } from '../data/types';
import { getZoneAt } from '../systems/farmLogic';
import { saveAccount } from '../systems/account';
import { applyEnvironment } from './env';
import { Input } from './input';
import { Player } from './player';
import { createSquishyMesh, updateSquishyMesh } from './squishyMesh';
import { buildWorld, updateWorld, setWorldTimeOfDay, type WorldHandles } from './world';

export type PromptInfo = {
  zoneLabel: string | null;
  zoneAction: string | null;
  nearSquishyId: string | null;
  nearSquishyName: string | null;
};

export type TapResult =
  | { kind: 'zone'; action: string }
  | { kind: 'squishy'; id: string }
  | { kind: 'none' };

export class Game {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: Input;
  player: Player;
  account: Account;

  private squishyGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private world!: WorldHandles;
  private clock = new THREE.Clock();
  private running = false;
  private cameraYaw = 0;
  private cameraPitch = 0.42;
  private cameraDistance = 9;
  private readonly lookSensitivity = 0.0022;
  lookEnabled = true;
  private animId = 0;
  private onPrompt: (info: PromptInfo) => void;
  private onFrameHud: () => void;
  private lastPromptKey = '';
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private quality: GraphicsQuality = 'high';
  private autosaveTimer = 0;
  private heartBursts: { mesh: THREE.Object3D; life: number }[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    account: Account,
    onPrompt: (info: PromptInfo) => void,
    onFrameHud: () => void,
  ) {
    this.account = account;
    this.onPrompt = onPrompt;
    this.onFrameHud = onFrameHud;
    this.quality = account.settings?.graphicsQuality ?? 'high';

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality === 'high',
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, this.quality === 'high' ? 2 : 1.25),
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality === 'high';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 160);

    this.input = new Input(canvas);
    applyEnvironment(this.scene, this.renderer);
    this.world = buildWorld(this.scene);
    this.player = new Player(this.scene);
    this.scene.add(this.squishyGroup);
    this.scene.add(this.fxGroup);
    this.rebuildSquishies();

    if (this.quality === 'high') {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.22,
        0.55,
        0.88,
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    }

    this.input.setTapHandler((x, y) => this.handleCanvasTap(x, y));

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  private tapCallback: ((result: TapResult) => void) | null = null;

  setTapCallback(fn: ((result: TapResult) => void) | null): void {
    this.tapCallback = fn;
  }

  setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === 'high' ? 2 : 1.25));
    this.renderer.shadowMap.enabled = q === 'high';
    if (q === 'high' && !this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.22,
        0.55,
        0.88,
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.composer.setSize(window.innerWidth, window.innerHeight);
    }
  }

  private handleCanvasTap(x: number, y: number): void {
    if (!this.lookEnabled) return;
    const result = this.pickAt(x, y);
    this.tapCallback?.(result);
  }

  pickAt(clientX: number, clientY: number): TapResult {
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    this.pointer.x = (clientX / w) * 2 - 1;
    this.pointer.y = -(clientY / h) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Squishies first
    const sqHits = this.raycaster.intersectObjects(this.squishyGroup.children, true);
    for (const hit of sqHits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (obj.userData.squishyId) {
          return { kind: 'squishy', id: obj.userData.squishyId as string };
        }
        obj = obj.parent;
      }
    }

    // Ground plane pick for zones
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const target = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(groundPlane, target)) {
      const zone = getZoneAt(target.x, target.z);
      if (zone) return { kind: 'zone', action: zone.action };
    }
    return { kind: 'none' };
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

  /** Heart particle burst above a squishy */
  spawnPetHearts(squishyId: string): void {
    const child = this.squishyGroup.children.find((c) => c.userData.squishyId === squishyId);
    if (!child) return;
    for (let i = 0; i < 6; i++) {
      const sprite = makeHeartSprite();
      sprite.position.copy(child.position);
      sprite.position.y = 1.2 + Math.random() * 0.3;
      sprite.position.x += (Math.random() - 0.5) * 0.5;
      sprite.position.z += (Math.random() - 0.5) * 0.5;
      sprite.userData.vy = 1.2 + Math.random() * 0.8;
      sprite.userData.vx = (Math.random() - 0.5) * 0.6;
      sprite.userData.vz = (Math.random() - 0.5) * 0.6;
      this.fxGroup.add(sprite);
      this.heartBursts.push({ mesh: sprite, life: 0.9 + Math.random() * 0.4 });
    }
  }

  /** Confetti-ish burst at player for celebrations */
  spawnCelebrate(): void {
    const colors = [0xff8ec8, 0xffe866, 0x7ef0c8, 0x6eb0ff, 0xc8a0ff, 0xff9a4a];
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), mat);
      mesh.position.copy(this.player.position);
      mesh.position.y = 1.5;
      mesh.userData.vy = 2 + Math.random() * 2;
      mesh.userData.vx = (Math.random() - 0.5) * 3;
      mesh.userData.vz = (Math.random() - 0.5) * 3;
      this.fxGroup.add(mesh);
      this.heartBursts.push({ mesh, life: 1.2 + Math.random() * 0.5 });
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
    this.syncSquishyPositionsToAccount();
    this.input.dispose();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.composer?.dispose();
    this.renderer.dispose();
  }

  private onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      this.syncSquishyPositionsToAccount();
    }
  };

  private onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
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

    // Real-time day cycle (~8 min full day)
    const tod = this.account.farm.timeOfDay ?? 0.3;
    this.account.farm.timeOfDay = (tod + dt / 480) % 1;
    setWorldTimeOfDay(this.world, this.account.farm.timeOfDay, this.scene, this.renderer);

    // Autosave every 15s
    this.autosaveTimer += dt;
    if (this.autosaveTimer >= 15) {
      this.autosaveTimer = 0;
      this.syncSquishyPositionsToAccount();
    }

    if (this.input.isDown('KeyQ')) this.cameraYaw += 1.4 * dt;
    if (this.input.isDown('KeyE')) this.cameraYaw -= 1.4 * dt;

    if (this.lookEnabled) {
      const look = this.input.consumeLook();
      if (look.x !== 0 || look.y !== 0) {
        this.cameraYaw -= look.x * this.lookSensitivity;
        this.cameraPitch += look.y * this.lookSensitivity;
        this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch, 0.12, 1.15);
      }
    } else {
      this.input.consumeLook();
    }

    this.player.update(dt, this.input, this.cameraYaw);
    updateWorld(this.world.animatables, time);

    const playerPos = this.player.position;
    for (const child of this.squishyGroup.children) {
      const id = child.userData.squishyId as string;
      const sq = this.account.farm.squishies.find((s) => s.id === id);
      updateSquishyMesh(child as THREE.Group, dt, time, this.camera, {
        playerX: playerPos.x,
        playerZ: playerPos.z,
        happiness: sq?.happiness ?? 70,
      });
    }

    // FX update
    for (let i = this.heartBursts.length - 1; i >= 0; i--) {
      const b = this.heartBursts[i]!;
      b.life -= dt;
      const m = b.mesh;
      m.position.x += (m.userData.vx as number) * dt;
      m.position.y += (m.userData.vy as number) * dt;
      m.position.z += (m.userData.vz as number) * dt;
      m.userData.vy = (m.userData.vy as number) - 1.5 * dt;
      if (m instanceof THREE.Sprite) {
        m.material.opacity = Math.max(0, b.life);
      } else if (m instanceof THREE.Mesh) {
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, b.life);
      }
      if (b.life <= 0) {
        this.fxGroup.remove(m);
        disposeObject(m);
        this.heartBursts.splice(i, 1);
      }
    }

    this.updateCamera();
    if (this.composer && this.quality === 'high') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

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

function makeHeartSprite(): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 64);
  ctx.font = '48px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('💕', 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(0.45, 0.45, 1);
  return s;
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
      const map = child.material.map;
      if (map && map.userData?.shared !== true && map instanceof THREE.CanvasTexture) {
        map.dispose();
      }
      child.material.dispose();
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  mat.dispose();
}
