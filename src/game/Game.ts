import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Account, GraphicsQuality, Squishy } from '../data/types';
import { getZoneAt, tickDay } from '../systems/farmLogic';
import { saveAccount } from '../systems/account';
import { applyEnvironment } from './env';
import { Input } from './input';
import { Player } from './player';
import { getSharedHeartTexture, getSharedSparkleTexture } from './squishyArt';
import {
  buildSquishyMesh,
  disposeSquishyShared,
  triggerSquishyPet,
  updateSquishyLabel,
  updateSquishyMesh,
} from './squishyMesh';
import {
  buildWorld,
  setWorldQuality,
  setWorldTimeOfDay,
  updateWorld,
  WORLD_RADIUS,
  type WorldHandles,
} from './world';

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

type FxParticle = {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
};

const CONFETTI_COLORS = [0xff8ec8, 0xffe866, 0x7ef0c8, 0x6eb0ff, 0xc8a0ff, 0xff9a4a];

function computeNightFactor(timeOfDay: number): number {
  const t = ((timeOfDay % 1) + 1) % 1;
  if (t >= 0.22 && t <= 0.72) return 0;
  if (t > 0.72 && t < 0.88) return (t - 0.72) / 0.16;
  if (t > 0.08 && t < 0.22) return 1 - (t - 0.08) / 0.14;
  return 1;
}

export class Game {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  input: Input;
  player: Player;
  account: Account;
  lookEnabled = true;
  onDayWrapped?: () => void;

  private squishyGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private squishyById = new Map<string, Squishy>();
  private meshById = new Map<string, THREE.Group>();
  private world!: WorldHandles;
  private clock = new THREE.Clock();
  private running = false;
  private cameraYaw = 0;
  private cameraPitch = 0.42;
  private cameraDistance = 9.2;
  private readonly lookSensitivity = 0.003;
  private animId = 0;
  private onPrompt: (info: PromptInfo) => void;
  private onFrameHud: () => void;
  private lastPromptKey = '';
  private composer: EffectComposer | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private quality: GraphicsQuality = 'high';
  private autosaveTimer = 0;
  private particles: FxParticle[] = [];
  private confettiGeo: THREE.SphereGeometry;
  private confettiMats: THREE.MeshBasicMaterial[];
  private tapCallback: ((result: TapResult) => void) | null = null;

  // Pre-allocated camera scratch vectors (zero per-frame allocations)
  private readonly _camTarget = new THREE.Vector3();
  private readonly _camOffset = new THREE.Vector3();
  private readonly _camDesired = new THREE.Vector3();
  private readonly _groundHit = new THREE.Vector3();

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
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      48,
      Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight),
      0.1,
      160,
    );

    this.input = new Input(canvas);
    applyEnvironment(this.scene, this.renderer);
    this.world = buildWorld(this.scene);
    setWorldQuality(this.world, this.quality);
    this.player = new Player(this.scene);
    this.scene.add(this.squishyGroup);
    this.scene.add(this.fxGroup);

    this.confettiGeo = new THREE.SphereGeometry(0.08, 6, 6);
    this.confettiMats = CONFETTI_COLORS.map(
      (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }),
    );

    this.rebuildSquishies();
    this.setupComposer();

    // Place camera immediately at opening view facing north toward cottage/workshop/pen/pond
    this.snapCamera();

    this.input.setTapHandler((x, y) => this.handleCanvasTap(x, y));

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  private setupComposer(): void {
    this.disposeComposer();
    if (this.quality !== 'high') return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const isWebGL2 = Boolean(this.renderer.capabilities.isWebGL2);
    const target = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: isWebGL2 ? 4 : 0,
    });
    this.composerTarget = target;
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
      0.18,
      0.45,
      0.9,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.composer.setSize(w, h);
  }

  private disposeComposer(): void {
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.composerTarget) {
      this.composerTarget.dispose();
      this.composerTarget = null;
    }
  }

  setTapCallback(fn: ((result: TapResult) => void) | null): void {
    this.tapCallback = fn;
  }

  setQuality(q: GraphicsQuality): void {
    this.quality = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === 'high' ? 2 : 1.25));
    this.renderer.shadowMap.enabled = q === 'high';
    setWorldQuality(this.world, q);
    if (q === 'high') {
      if (!this.composer) this.setupComposer();
    } else {
      this.disposeComposer();
    }
  }

  getCameraYaw(): number {
    return this.cameraYaw;
  }

  rotateCamera(deltaYaw: number): void {
    this.cameraYaw += deltaYaw;
  }

  zoomCamera(delta: number): void {
    this.cameraDistance = THREE.MathUtils.clamp(this.cameraDistance + delta, 5, 16);
  }

  setTimeOfDay(tod: number): void {
    const normalized = ((tod % 1) + 1) % 1;
    this.account.farm.timeOfDay = normalized;
    setWorldTimeOfDay(this.world, normalized, this.scene, this.renderer);
  }

  resetMovement(): void {
    this.input.resetMovement();
  }

  private handleCanvasTap(x: number, y: number): void {
    if (!this.lookEnabled) return;
    const result = this.pickAt(x, y);
    this.tapCallback?.(result);
  }

  pickAt(clientX: number, clientY: number): TapResult {
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    if (w <= 0 || h <= 0) return { kind: 'none' };

    this.pointer.x = (clientX / w) * 2 - 1;
    this.pointer.y = -(clientY / h) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 1. Squishies (ignore outline/halo sprites & ground shadow/glow circles)
    const sqHits = this.raycaster.intersectObjects(this.squishyGroup.children, true);
    for (const hit of sqHits) {
      const name = hit.object.name;
      if (name === 'outline' || name === 'shadow' || name === 'glow') continue;
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (obj.userData?.squishyId) {
          return { kind: 'squishy', id: obj.userData.squishyId as string };
        }
        obj = obj.parent;
      }
    }

    // 2. World zone pickables (buildings, stalls, signs)
    if (this.world.zonePickables && this.world.zonePickables.length > 0) {
      const zoneHits = this.raycaster.intersectObjects(this.world.zonePickables, true);
      for (const hit of zoneHits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (obj.userData?.zoneAction) {
            return { kind: 'zone', action: obj.userData.zoneAction as string };
          }
          obj = obj.parent;
        }
      }
    }

    // 3. Flat y=0 ground plane fallback for zone rings
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this._groundHit)) {
      const zone = getZoneAt(this._groundHit.x, this._groundHit.z);
      if (zone) return { kind: 'zone', action: zone.action };
    }

    return { kind: 'none' };
  }

  private refreshSquishyMap(): void {
    this.squishyById.clear();
    for (const s of this.account.farm.squishies) {
      this.squishyById.set(s.id, s);
    }
  }

  setAccount(account: Account, force = false): void {
    // Always save live positions from current scene first
    this.syncSquishyPositions();
    this.account = account;
    this.refreshSquishyMap();

    if (!force && this.meshById.size === account.farm.squishies.length) {
      let allMatch = true;
      for (const s of account.farm.squishies) {
        if (!this.meshById.has(s.id)) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        for (const s of account.farm.squishies) {
          const mesh = this.meshById.get(s.id);
          if (mesh) updateSquishyLabel(mesh, s.name);
        }
        return;
      }
    }
    this.rebuildSquishies();
  }

  rebuildSquishies(): void {
    this.refreshSquishyMap();
    while (this.squishyGroup.children.length) {
      const child = this.squishyGroup.children[0]!;
      this.squishyGroup.remove(child);
      disposeObject(child);
    }
    this.meshById.clear();
    for (const s of this.account.farm.squishies) {
      const mesh = buildSquishyMesh(s);
      this.squishyGroup.add(mesh);
      this.meshById.set(s.id, mesh);
    }
  }

  addSquishy(squishy: Squishy): void {
    this.squishyById.set(squishy.id, squishy);
    if (this.meshById.has(squishy.id)) return;
    const mesh = buildSquishyMesh(squishy);
    this.squishyGroup.add(mesh);
    this.meshById.set(squishy.id, mesh);
  }

  removeSquishy(id: string): void {
    this.squishyById.delete(id);
    const mesh = this.meshById.get(id);
    if (!mesh) return;
    this.squishyGroup.remove(mesh);
    disposeObject(mesh);
    this.meshById.delete(id);
  }

  updateSquishyName(id: string, name: string): void {
    const sq = this.squishyById.get(id);
    if (sq) sq.name = name;
    const mesh = this.meshById.get(id);
    if (mesh) updateSquishyLabel(mesh, name);
  }

  petSquishyVisual(id: string): void {
    const mesh = this.meshById.get(id);
    if (mesh) {
      triggerSquishyPet(mesh);
    }
    this.player.triggerPat();
    this.spawnPetHearts(id);
  }

  /** Heart particle burst above a squishy using shared cached texture. */
  spawnPetHearts(squishyId: string): void {
    const child = this.meshById.get(squishyId);
    if (!child) return;
    const heartTex = getSharedHeartTexture();
    const sparkleTex = getSharedSparkleTexture();
    for (let i = 0; i < 6; i++) {
      const isSparkle = i % 3 === 2;
      const mat = new THREE.SpriteMaterial({
        map: isSparkle ? sparkleTex : heartTex,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const s = isSparkle ? 0.3 : 0.42;
      sprite.scale.set(s, s, 1);
      sprite.position.set(
        child.position.x + (Math.random() - 0.5) * 0.55,
        1.15 + Math.random() * 0.35,
        child.position.z + (Math.random() - 0.5) * 0.55,
      );
      this.fxGroup.add(sprite);
      const life = 0.85 + Math.random() * 0.4;
      this.particles.push({
        mesh: sprite,
        life,
        maxLife: life,
        vx: (Math.random() - 0.5) * 0.65,
        vy: 1.3 + Math.random() * 0.75,
        vz: (Math.random() - 0.5) * 0.65,
        gravity: 1.1,
      });
    }
  }

  /** Confetti-ish burst at player for celebrations using shared geometry. */
  spawnCelebrate(): void {
    for (let i = 0; i < 18; i++) {
      const mat = this.confettiMats[i % this.confettiMats.length]!.clone();
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.position.set(this.player.position.x, 1.5, this.player.position.z);
      this.fxGroup.add(mesh);
      const life = 1.2 + Math.random() * 0.5;
      this.particles.push({
        mesh,
        life,
        maxLife: life,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 2.2 + Math.random() * 2.0,
        vz: (Math.random() - 0.5) * 3.2,
        gravity: 3.4,
      });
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
    this.syncSquishyPositions();
    this.input.dispose();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);

    // Clear FX particles
    for (const p of this.particles) {
      this.fxGroup.remove(p.mesh);
      disposeFxMesh(p.mesh);
    }
    this.particles.length = 0;
    this.scene.remove(this.fxGroup);
    this.confettiGeo.dispose();
    for (const m of this.confettiMats) m.dispose();

    // Clear squishies + shared squishy resources
    for (const child of this.squishyGroup.children) {
      disposeObject(child);
    }
    this.squishyGroup.clear();
    this.meshById.clear();
    this.squishyById.clear();
    this.scene.remove(this.squishyGroup);
    disposeSquishyShared();

    this.player.dispose();
    this.world.dispose();
    this.disposeComposer();
    this.renderer.dispose();
  }

  private onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      this.syncSquishyPositions();
    }
  };

  private onResize = () => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
  };

  getPrompt(): PromptInfo {
    const zone = getZoneAt(this.player.position.x, this.player.position.z);
    let nearId: string | null = null;
    let nearName: string | null = null;
    let best = 2.4;
    for (const [id, child] of this.meshById) {
      const dx = child.position.x - this.player.position.x;
      const dz = child.position.z - this.player.position.z;
      const d = Math.hypot(dx, dz);
      if (d < best) {
        best = d;
        nearId = id;
        nearName = this.squishyById.get(id)?.name ?? null;
      }
    }
    return {
      zoneLabel: zone?.label ?? null,
      zoneAction: zone?.action ?? null,
      nearSquishyId: nearId,
      nearSquishyName: nearName,
    };
  }

  syncSquishyPositions(): void {
    let changed = false;
    for (const [id, child] of this.meshById) {
      const s = this.squishyById.get(id);
      if (s && Number.isFinite(child.position.x) && Number.isFinite(child.position.z)) {
        if (Math.abs(s.x - child.position.x) > 0.001 || Math.abs(s.z - child.position.z) > 0.001) {
          s.x = child.position.x;
          s.z = child.position.z;
          changed = true;
        }
      }
    }
    if (changed) saveAccount(this.account);
  }

  /** Alias kept for compatibility with existing callers. */
  syncSquishyPositionsToAccount(): void {
    this.syncSquishyPositions();
  }

  private loop = () => {
    if (!this.running) return;
    this.animId = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.elapsedTime;

    // Real-time day cycle (~8 min full day)
    const prevTod = this.account.farm.timeOfDay ?? 0.28;
    const rawNext = prevTod + dt / 480;
    if (rawNext >= 1) {
      this.account.farm.timeOfDay = rawNext % 1;
      if (tickDay(this.account)) {
        this.onDayWrapped?.();
      }
    } else {
      this.account.farm.timeOfDay = rawNext;
    }
    setWorldTimeOfDay(this.world, this.account.farm.timeOfDay, this.scene, this.renderer);
    const nightFactor = computeNightFactor(this.account.farm.timeOfDay);

    // Autosave every 15s
    this.autosaveTimer += dt;
    if (this.autosaveTimer >= 15) {
      this.autosaveTimer = 0;
      this.syncSquishyPositions();
    }

    if (this.lookEnabled) {
      if (this.input.isDown('KeyQ')) this.cameraYaw += 1.4 * dt;
      if (this.input.isDown('KeyE')) this.cameraYaw -= 1.4 * dt;
      const look = this.input.consumeLook();
      if (look.x !== 0 || look.y !== 0) {
        this.cameraYaw -= look.x * this.lookSensitivity;
        this.cameraPitch += look.y * this.lookSensitivity;
        this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch, 0.14, 1.15);
      }
    } else {
      this.input.consumeLook();
    }

    this.player.update(dt, this.input, this.cameraYaw, this.world.obstacles, WORLD_RADIUS);
    updateWorld(this.world, time, dt);

    const playerPos = this.player.position;
    let closestSq: THREE.Group | null = null;
    let closestDist = 5.5;
    for (const [id, mesh] of this.meshById) {
      const sq = this.squishyById.get(id);
      if (!sq) continue;
      updateSquishyMesh(
        mesh,
        sq,
        dt,
        time,
        playerPos,
        this.camera,
        nightFactor,
        this.world.obstacles,
      );
      const d = Math.hypot(mesh.position.x - playerPos.x, mesh.position.z - playerPos.z);
      if (d < closestDist) {
        closestDist = d;
        closestSq = mesh;
      }
    }
    this.player.setLookTarget(
      closestSq ? closestSq.position.x : null,
      closestSq ? closestSq.position.z : null,
    );

    // FX particles update
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      const m = p.mesh;
      m.position.x += p.vx * dt;
      m.position.y += p.vy * dt;
      m.position.z += p.vz * dt;
      p.vy -= p.gravity * dt;
      // Keep particles above grass surface
      if (m.position.y < 0.08) {
        m.position.y = 0.08;
        p.vy = Math.abs(p.vy) * 0.25;
      }
      const alpha = Math.max(0, p.life / p.maxLife);
      if (m instanceof THREE.Sprite) {
        m.material.opacity = alpha;
      } else if (m instanceof THREE.Mesh) {
        (m.material as THREE.MeshBasicMaterial).opacity = alpha;
      }
      if (p.life <= 0) {
        this.fxGroup.remove(m);
        disposeFxMesh(m);
        this.particles.splice(i, 1);
      }
    }

    this.updateCamera(dt);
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

  private computeDesiredCamera(): void {
    this._camTarget.set(this.player.position.x, this.player.position.y + 1.45, this.player.position.z);
    const cosPitch = Math.cos(this.cameraPitch);
    this._camOffset.set(
      Math.sin(this.cameraYaw) * cosPitch * this.cameraDistance,
      Math.sin(this.cameraPitch) * this.cameraDistance + 1.6,
      Math.cos(this.cameraYaw) * cosPitch * this.cameraDistance,
    );
    this._camDesired.copy(this._camTarget).add(this._camOffset);

    // Keep camera smoothly inside world edge & above ground
    this._camDesired.y = Math.max(1.2, this._camDesired.y);
    const maxCamR = WORLD_RADIUS + 4;
    const rSq = this._camDesired.x * this._camDesired.x + this._camDesired.z * this._camDesired.z;
    if (rSq > maxCamR * maxCamR) {
      const r = Math.sqrt(rSq);
      this._camDesired.x = (this._camDesired.x / r) * maxCamR;
      this._camDesired.z = (this._camDesired.z / r) * maxCamR;
    }
  }

  private snapCamera(): void {
    this.computeDesiredCamera();
    this.camera.position.copy(this._camDesired);
    this.camera.lookAt(this._camTarget);
  }

  private updateCamera(dt: number): void {
    this.computeDesiredCamera();
    const alpha = 1 - Math.exp(-8 * dt);
    this.camera.position.lerp(this._camDesired, alpha);
    this.camera.lookAt(this._camTarget);
  }
}

function disposeFxMesh(obj: THREE.Object3D): void {
  if (obj instanceof THREE.Sprite) {
    // Textures on FX sprites are shared — only dispose per-sprite SpriteMaterial
    obj.material.dispose();
  } else if (obj instanceof THREE.Mesh) {
    // Confetti geometry is shared — only dispose cloned material
    const mat = obj.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat.dispose();
  }
}

function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (!child.geometry.userData?.shared) {
        child.geometry.dispose();
      }
      const mat = child.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          if (!m.userData?.shared) m.dispose();
        });
      } else if (mat && !mat.userData?.shared) {
        mat.dispose();
      }
    } else if (child instanceof THREE.Sprite) {
      const map = child.material.map;
      if (map && !map.userData?.shared && map instanceof THREE.CanvasTexture) {
        map.dispose();
      }
      if (!child.material.userData?.shared) {
        child.material.dispose();
      }
    }
  });
}
