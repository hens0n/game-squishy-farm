import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { AccessoryId, Account, FarmerStyle, GraphicsQuality, Squishy, WeatherId } from '../data/types';
import { getZoneAt, tickDay } from '../systems/farmLogic';
import { saveAccount } from '../systems/account';
import { setMusicNight, Sfx } from '../systems/sound';
import { applyEnvironment } from './env';
import { Input } from './input';
import { cloneModel, TREAT_MODELS } from './models';
import { Player } from './player';
import { getSharedHeartTexture, getSharedSparkleTexture } from './squishyArt';
import {
  buildSquishyMesh,
  disposeSquishyShared,
  triggerSquishyCall,
  triggerSquishyPet,
  updateSquishyAccessory,
  updateSquishyLabel,
  updateSquishyMesh,
} from './squishyMesh';
import {
  buildWorld,
  collectFluffPuff,
  setWorldQuality,
  setWorldTimeOfDay,
  setWorldWeather,
  syncWorldUpgrades,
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
  | { kind: 'fluff'; id: number; x: number; z: number }
  | { kind: 'ball' }
  | { kind: 'ground'; x: number; z: number }
  | { kind: 'none' };

interface ActiveTreat {
  mesh: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  landed: boolean;
}

interface GroundRipple {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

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
  onFluffCollected?: (x: number, z: number) => void;
  onTreatEaten?: (squishyId: string, x: number, z: number) => void;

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
  private activeTreat: ActiveTreat | null = null;
  private ripples: GroundRipple[] = [];
  private lastBallBounceAt = 0;
  private confettiGeo: THREE.SphereGeometry;
  private confettiMats: THREE.MeshBasicMaterial[];
  private tapCallback: ((result: TapResult) => void) | null = null;

  // Pre-allocated camera scratch vectors (zero per-frame allocations)
  private readonly _camTarget = new THREE.Vector3();
  private readonly _camOffset = new THREE.Vector3();
  private readonly _camDesired = new THREE.Vector3();
  private readonly _groundHit = new THREE.Vector3();
  private readonly _hatPos = new THREE.Vector3();
  private readonly _projVec = new THREE.Vector3();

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
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, this.quality === 'high' ? 2 : 1.25),
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality === 'high';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;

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
    syncWorldUpgrades(this.world, account.farm);
    setWorldWeather(this.world, account.farm.weather ?? 'sunny');
    this.player = new Player(this.scene);
    this.player.applyStyle(account.farmerStyle);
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

  syncUpgrades(): void {
    syncWorldUpgrades(this.world, this.account.farm);
  }

  setWeather(weather: WeatherId): void {
    setWorldWeather(this.world, weather);
  }

  applyFarmerStyle(style?: FarmerStyle): void {
    this.player.applyStyle(style);
  }

  updateSquishyAccessory(id: string, accessory: AccessoryId): void {
    const sq = this.squishyById.get(id);
    if (sq) sq.accessory = accessory;
    const mesh = this.meshById.get(id);
    if (mesh) updateSquishyAccessory(mesh, accessory);
  }

  walkToPoint(x: number, z: number): void {
    this.player.setWalkTarget(x, z);
    this.spawnGroundRipple(x, z, 0xff9ec4);
  }

  whistleSquishies(): number {
    this.player.triggerWave();
    this.spawnGroundRipple(this.player.position.x, this.player.position.z, 0xffe066);
    let count = 0;
    for (const [id, mesh] of this.meshById) {
      if (id === this.account.farm.carriedSquishyId) continue;
      triggerSquishyCall(mesh, this.player.position.x, this.player.position.z);
      count++;
    }
    return count;
  }

  tossTreat(): boolean {
    if (this.activeTreat) {
      this.fxGroup.remove(this.activeTreat.mesh);
      this.activeTreat = null;
    }
    const key = TREAT_MODELS[Math.floor(Math.random() * TREAT_MODELS.length)]!;
    const model = cloneModel(key, true, true);
    let mesh: THREE.Object3D;
    if (model) {
      model.scale.setScalar(0.75);
      mesh = model;
    } else {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xff6b94, roughness: 0.4 }),
      );
    }
    const fwdX = Math.sin(this.player.yaw);
    const fwdZ = Math.cos(this.player.yaw);
    mesh.position.set(
      this.player.position.x + fwdX * 0.65,
      1.35,
      this.player.position.z + fwdZ * 0.65,
    );
    this.fxGroup.add(mesh);
    this.activeTreat = {
      mesh,
      vx: fwdX * 4.4,
      vy: 3.4,
      vz: fwdZ * 4.4,
      life: 16,
      landed: false,
    };
    this.player.triggerPat();
    return true;
  }

  kickBeachBall(fromX: number, fromZ: number, power = 5.2): void {
    const ball = this.world.ball;
    const dx = ball.mesh.position.x - fromX;
    const dz = ball.mesh.position.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    ball.vx = (dx / d) * power;
    ball.vz = (dz / d) * power;
    ball.vy = Math.max(ball.vy, 2.8);
    const now = performance.now();
    if (now - this.lastBallBounceAt > 180) {
      this.lastBallBounceAt = now;
      Sfx.bounce();
    }
  }

  popFluffPuff(id: number): boolean {
    const puff = collectFluffPuff(this.world, id);
    if (!puff) return false;
    this.spawnFluffBurst(puff.x, puff.z);
    this.onFluffCollected?.(puff.x, puff.z);
    return true;
  }

  getSquishyWorldPos(id: string): { x: number; y: number; z: number } | null {
    const mesh = this.meshById.get(id);
    if (!mesh) return null;
    return { x: mesh.position.x, y: mesh.position.y + 1.1, z: mesh.position.z };
  }

  projectToScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    this._projVec.set(x, y, z).project(this.camera);
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    const visible = this._projVec.z >= -1 && this._projVec.z <= 1;
    return {
      x: (this._projVec.x * 0.5 + 0.5) * w,
      y: (-this._projVec.y * 0.5 + 0.5) * h,
      visible,
    };
  }

  capturePostcardDataUrl(farmerName: string, day: number): string {
    if (this.composer && this.quality === 'high') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const src = this.renderer.domElement;
    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(src, 0, 0);

    // Cute pastel postcard frame & stamp
    const pad = Math.round(Math.min(out.width, out.height) * 0.025);
    ctx.strokeStyle = 'rgba(255, 252, 254, 0.92)';
    ctx.lineWidth = pad;
    ctx.strokeRect(pad * 0.5, pad * 0.5, out.width - pad, out.height - pad);

    const fontSize = Math.max(20, Math.round(out.height * 0.036));
    ctx.font = `700 ${fontSize}px Fredoka, Nunito, system-ui, sans-serif`;
    const badge = `🥟 Squishy Farm · ${farmerName} · Day ${day}`;
    const tw = ctx.measureText(badge).width + 36;
    const bh = fontSize + 20;
    const bx = out.width - pad - tw - 14;
    const by = out.height - pad - bh - 14;

    ctx.fillStyle = 'rgba(255, 250, 254, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, bh, bh * 0.5);
    ctx.fill();
    ctx.fillStyle = '#5c2860';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge, bx + 18, by + bh * 0.5 + 1);

    return out.toDataURL('image/png');
  }

  resetMovement(): void {
    this.input.resetMovement();
    this.player.clearWalkTarget();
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

    // 1. Interactive Meadow Fluff Puffs (tap to pop!)
    const fluffHits = this.raycaster.intersectObjects(this.world.fluffGroup.children, true);
    for (const hit of fluffHits) {
      let obj: THREE.Object3D | null = hit.object;
      while (obj) {
        if (typeof obj.userData?.fluffId === 'number') {
          const puff = this.world.fluffPuffs.find((p) => p.id === obj!.userData.fluffId);
          if (puff && puff.active) {
            return { kind: 'fluff', id: puff.id, x: puff.x, z: puff.z };
          }
        }
        obj = obj.parent;
      }
    }

    // 2. Bouncy Beach Ball (tap to kick!)
    const ballHits = this.raycaster.intersectObject(this.world.ball.mesh, false);
    if (ballHits.length > 0) {
      return { kind: 'ball' };
    }

    // 3. Squishies (ignore outline/halo sprites & ground shadow/glow circles)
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

    // 4. World zone pickables (buildings, stalls, signs)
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

    // 5. Flat y=0 ground plane fallback for zone rings OR tap-to-walk!
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this._groundHit)) {
      const zone = getZoneAt(this._groundHit.x, this._groundHit.z);
      if (zone) return { kind: 'zone', action: zone.action };
      const dist = Math.hypot(this._groundHit.x, this._groundHit.z);
      if (dist <= WORLD_RADIUS - 0.8) {
        return { kind: 'ground', x: this._groundHit.x, z: this._groundHit.z };
      }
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
  }

  /** Heart particle burst above a squishy using shared cached texture. */
  spawnPetHearts(squishyId: string): void {
    const child = this.meshById.get(squishyId);
    if (!child) return;
    const heartTex = getSharedHeartTexture();
    const sparkleTex = getSharedSparkleTexture();
    for (let i = 0; i < 4; i++) {
      const isSparkle = i === 3;
      const mat = new THREE.SpriteMaterial({
        map: isSparkle ? sparkleTex : heartTex,
        transparent: true,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      const s = isSparkle ? 0.3 : 0.4;
      sprite.scale.set(s, s, 1);
      sprite.position.set(
        child.position.x + (Math.random() - 0.5) * 0.5,
        1.15 + Math.random() * 0.3,
        child.position.z + (Math.random() - 0.5) * 0.5,
      );
      this.fxGroup.add(sprite);
      const life = 0.8 + Math.random() * 0.35;
      this.particles.push({
        mesh: sprite,
        life,
        maxLife: life,
        vx: (Math.random() - 0.5) * 0.6,
        vy: 1.3 + Math.random() * 0.65,
        vz: (Math.random() - 0.5) * 0.6,
        gravity: 1.1,
      });
    }
  }

  private spawnFluffBurst(x: number, z: number): void {
    const sparkleTex = getSharedSparkleTexture();
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({
        map: sparkleTex,
        color: i % 2 === 0 ? 0xffffff : 0x98ffe0,
        transparent: true,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.setScalar(0.28 + (i % 2) * 0.1);
      sp.position.set(x, 0.45, z);
      this.fxGroup.add(sp);
      const a = (i / 8) * Math.PI * 2;
      const life = 0.7 + Math.random() * 0.25;
      this.particles.push({
        mesh: sp,
        life,
        maxLife: life,
        vx: Math.cos(a) * (1.2 + Math.random() * 0.8),
        vy: 1.8 + Math.random() * 1.1,
        vz: Math.sin(a) * (1.2 + Math.random() * 0.8),
        gravity: 2.8,
      });
    }
  }

  private spawnGroundRipple(x: number, z: number, color: number): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.3, 28),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.06, z);
    this.fxGroup.add(mesh);
    this.ripples.push({ mesh, life: 0.55, maxLife: 0.55 });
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

    // Clear FX particles, ripples & active treat
    for (const p of this.particles) {
      this.fxGroup.remove(p.mesh);
      disposeFxMesh(p.mesh);
    }
    this.particles.length = 0;
    for (const r of this.ripples) {
      this.fxGroup.remove(r.mesh);
      r.mesh.geometry.dispose();
      (r.mesh.material as THREE.Material).dispose();
    }
    this.ripples.length = 0;
    if (this.activeTreat) {
      this.fxGroup.remove(this.activeTreat.mesh);
      this.activeTreat = null;
    }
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
    const carriedId = this.account.farm.carriedSquishyId ?? null;
    for (const [id, child] of this.meshById) {
      if (id === carriedId) continue;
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
    const carriedId = this.account.farm.carriedSquishyId ?? null;
    for (const [id, child] of this.meshById) {
      if (id === carriedId) continue;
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
    setMusicNight(nightFactor > 0.55);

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
    updateWorld(this.world, time, dt, this.camera);

    const playerPos = this.player.position;

    // Auto-collect glowing meadow fluff puffs when farmer walks right through them!
    for (const puff of this.world.fluffPuffs) {
      if (!puff.active) continue;
      if (Math.hypot(puff.x - playerPos.x, puff.z - playerPos.z) < 1.25) {
        this.popFluffPuff(puff.id);
      }
    }

    // Update tossed 3D treat arc & landing
    if (this.activeTreat) {
      const tr = this.activeTreat;
      tr.life -= dt;
      if (!tr.landed) {
        tr.mesh.position.x += tr.vx * dt;
        tr.mesh.position.y += tr.vy * dt;
        tr.mesh.position.z += tr.vz * dt;
        tr.vy -= 11.5 * dt;
        tr.mesh.rotation.y += dt * 4;
        if (tr.mesh.position.y <= 0.18) {
          tr.mesh.position.y = 0.18;
          tr.landed = true;
          this.spawnGroundRipple(tr.mesh.position.x, tr.mesh.position.z, 0xffd278);
        }
      } else {
        tr.mesh.rotation.y += dt * 1.4;
      }
      if (tr.life <= 0) {
        this.fxGroup.remove(tr.mesh);
        this.activeTreat = null;
      }
    }

    // Bouncy Beach Ball physics (nudged by farmer & squishies!)
    const ball = this.world.ball;
    const bdx = ball.mesh.position.x - playerPos.x;
    const bdz = ball.mesh.position.z - playerPos.z;
    const bdist = Math.hypot(bdx, bdz);
    if (bdist < ball.radius + 0.56) {
      this.kickBeachBall(playerPos.x, playerPos.z, 4.6);
    }
    ball.mesh.position.x += ball.vx * dt;
    ball.mesh.position.z += ball.vz * dt;
    ball.mesh.position.y += ball.vy * dt;
    ball.vy -= 12 * dt;
    if (ball.mesh.position.y < ball.radius) {
      ball.mesh.position.y = ball.radius;
      if (Math.abs(ball.vy) > 1.1) {
        ball.vy = -ball.vy * 0.58;
      } else {
        ball.vy = 0;
      }
    }
    const ballDamp = Math.exp(-2.4 * dt);
    ball.vx *= ballDamp;
    ball.vz *= ballDamp;
    ball.mesh.rotation.z -= ball.vx * dt / ball.radius;
    ball.mesh.rotation.x += ball.vz * dt / ball.radius;
    const ballR = Math.hypot(ball.mesh.position.x, ball.mesh.position.z);
    if (ballR > 16.5) {
      ball.mesh.position.x = (ball.mesh.position.x / ballR) * 16.5;
      ball.mesh.position.z = (ball.mesh.position.z / ballR) * 16.5;
      ball.vx *= -0.7;
      ball.vz *= -0.7;
    }

    // Update ground ripples (tap-to-walk / whistle / treat rings)
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i]!;
      r.life -= dt;
      const p = 1 - Math.max(0, r.life / r.maxLife);
      r.mesh.scale.setScalar(1 + p * 3.4);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.78;
      if (r.life <= 0) {
        this.fxGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.ripples.splice(i, 1);
      }
    }

    const carriedId = this.account.farm.carriedSquishyId ?? null;
    if (carriedId && this.meshById.has(carriedId)) {
      this.player.getHatRideWorldPos(this._hatPos);
    }

    const treatPos = this.activeTreat?.landed ? this.activeTreat.mesh.position : null;
    let closestSq: THREE.Group | null = null;
    let closestDist = 5.5;
    for (const [id, mesh] of this.meshById) {
      const sq = this.squishyById.get(id);
      if (!sq) continue;

      const isCarried = id === carriedId;
      // Resolve parent position (if baby) and nearest buddy position for herd life
      let parentPos: THREE.Vector3 | null = null;
      if (!isCarried && sq.parentIds) {
        const pId = sq.parentIds[0] ?? sq.parentIds[1];
        if (pId && pId !== carriedId) {
          parentPos = this.meshById.get(pId)?.position ?? null;
        }
      }
      let neighborPos: THREE.Vector3 | null = null;
      if (!isCarried) {
        let bestN = 2.4;
        for (const [oid, omesh] of this.meshById) {
          if (oid === id || oid === carriedId) continue;
          const nd = Math.hypot(omesh.position.x - mesh.position.x, omesh.position.z - mesh.position.z);
          if (nd < bestN) {
            bestN = nd;
            neighborPos = omesh.position;
          }
        }
      }

      updateSquishyMesh(
        mesh,
        sq,
        dt,
        time,
        playerPos,
        this.camera,
        nightFactor,
        this.world.obstacles,
        {
          treatPos: isCarried ? null : treatPos,
          parentPos,
          neighborPos,
          carriedPos: isCarried ? this._hatPos : null,
          carriedYaw: this.player.yaw,
        },
      );

      if (!isCarried) {
        // Squishy eats tossed treat when it reaches it!
        if (this.activeTreat && this.activeTreat.landed) {
          const td = Math.hypot(
            this.activeTreat.mesh.position.x - mesh.position.x,
            this.activeTreat.mesh.position.z - mesh.position.z,
          );
          if (td < 0.85) {
            const tx = this.activeTreat.mesh.position.x;
            const tz = this.activeTreat.mesh.position.z;
            this.fxGroup.remove(this.activeTreat.mesh);
            this.activeTreat = null;
            triggerSquishyPet(mesh);
            this.spawnFluffBurst(tx, tz);
            this.onTreatEaten?.(id, tx, tz);
          }
        }
        // Squishy gently nudges the beach ball if it hops into it!
        const sbd = Math.hypot(
          ball.mesh.position.x - mesh.position.x,
          ball.mesh.position.z - mesh.position.z,
        );
        if (sbd < ball.radius + 0.55) {
          this.kickBeachBall(mesh.position.x, mesh.position.z, 3.0);
        }

        const d = Math.hypot(mesh.position.x - playerPos.x, mesh.position.z - playerPos.z);
        if (d < closestDist) {
          closestDist = d;
          closestSq = mesh;
        }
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
