import {
  ACCESSORIES,
  ALBUM_MILESTONES,
  COLOR_LABEL,
  COLOR_LIST,
  CRAFT_MIXINS,
  DEFAULT_FARMER_STYLE,
  FARMER_PALETTES,
  PATTERN_LABEL,
  PATTERN_LIST,
  QUEST_STEPS,
  SPECIES_EMOJI,
  SPECIES_LABEL,
  SPECIES_LIST,
  WEATHER_META,
  breedCost,
  craftCost,
  rarityLabel,
  rarityStars,
  sellValue,
} from '../data/catalog';
import type {
  AccessoryId,
  Account,
  CraftMixinId,
  DailyGoalKind,
  Species,
  Squishy,
  TouchControlsMode,
} from '../data/types';
import { getColoredSquishyDataUrl } from '../game/squishyArt';
import { Game, type PromptInfo } from '../game/Game';
import {
  createGuestProfile,
  exportAccountJson,
  getAccount,
  getSessionUsername,
  importAccountJson,
  listAccounts,
  loginAccount,
  logout,
  openProfile,
  registerAccount,
  updateFarmerStyle,
  updateProfileAvatar,
  updateSettings,
} from '../systems/account';
import {
  collectionStats,
  ensureCollection,
  speciesMastery,
  syncCollectionFromFarm,
} from '../systems/collection';
import {
  breedSquishies,
  canBreed,
  canCraft,
  collectMeadowFluff,
  craftSquishy,
  equipAccessory,
  feedTreatToSquishy,
  gatherMaterials,
  isAccessoryUnlocked,
  mixinExtraMaterials,
  petSquishy,
  renameSquishy,
  sellSquishy,
  setCarriedSquishy,
  tickDay,
  toggleFavorite,
  upgradeCost,
  upgradeFarm,
} from '../systems/farmLogic';
import {
  ensureMarketOrder,
  fulfillOrder,
  orderMatches,
  skipMarketOrder,
} from '../systems/orders';
import {
  claimDailyGoal,
  currentQuestStep,
  dismissQuests,
  ensureQuests,
  getDailyGoalDefs,
  isQuestComplete,
  questProgressCount,
  restoreQuests,
  takeCelebration,
} from '../systems/quests';
import {
  Sfx,
  getSoundVolume,
  setMusicEnabled,
  setSoundEnabled,
  setSoundVolume,
  startAmbientMusic,
  stopAmbientMusic,
} from '../systems/sound';
import { TouchControls } from './touchControls';

type AuthMode = 'play' | 'login' | 'register';

type Panel =
  | null
  | 'workshop'
  | 'breeding'
  | 'market'
  | 'inventory'
  | 'help'
  | 'upgrades'
  | 'collection'
  | 'settings'
  | 'wardrobe'
  | 'dress'
  | 'rename'
  | 'hatch'
  | 'reveal'
  | 'confirm-gift'
  | 'confirm-exit'
  | 'confirm-sleep';

interface MilestoneReward {
  count: number;
  coins: number;
  materials: number;
  label: string;
}

interface RevealData {
  squishy: Squishy;
  kind: 'craft' | 'breed';
  newStamp: boolean;
  questStep?: string;
  questRewards?: { coins: number; materials: number };
  milestones?: MilestoneReward[];
  returnPanel: Panel;
}

interface HudRefs {
  coins: HTMLElement;
  coinsPill: HTMLElement;
  mats: HTMLElement;
  matsPill: HTMLElement;
  count: HTMLElement;
  day: HTMLElement;
  dotWorkshop: HTMLElement;
  dotUpgrades: HTMLElement;
  dotMarket: HTMLElement;
  dotCollection: HTMLElement;
  carryBtn: HTMLElement;
  arrows: Record<'workshop' | 'pasture' | 'breeding' | 'market', HTMLElement>;
}

const COMPASS_ZONES: readonly {
  id: 'workshop' | 'pasture' | 'breeding' | 'market';
  emoji: string;
  label: string;
  x: number;
  z: number;
}[] = [
  { id: 'workshop', emoji: '🛠️', label: 'Workshop', x: -12, z: -8 },
  { id: 'pasture', emoji: '🌿', label: 'Pasture', x: 0, z: -9.2 },
  { id: 'breeding', emoji: '💕', label: 'Breeding', x: 12, z: -8 },
  { id: 'market', emoji: '🎁', label: 'Gift Stall', x: 0, z: 14 },
];

export class App {
  private root: HTMLElement;
  private account: Account | null = null;
  private game: Game | null = null;
  private touch: TouchControls | null = null;
  private panel: Panel = null;
  private prompt: PromptInfo = {
    zoneLabel: null,
    zoneAction: null,
    nearSquishyId: null,
    nearSquishyName: null,
  };

  private toastTimer = 0;
  private celebrateTimer = 0;
  private breedSelect: [string | null, string | null] = [null, null];
  private marketSelect: string | null = null;
  private marketMode: 'gift' | 'order' = 'gift';
  private marketConfirmId: string | null = null;
  private renameTarget: string | null = null;
  private renameReturnPanel: Panel = 'inventory';
  private dressTarget: string | null = null;
  private dressReturnPanel: Panel = 'inventory';
  private selectedMixin: CraftMixinId = 'none';
  private hatchTaps = 0;
  private photoMode = false;
  private revealData: RevealData | null = null;
  private lastFocusBeforePanel: HTMLElement | null = null;

  private albumFilter: 'all' | 'found' = 'all';
  private albumSpecies: Species | 'all' = 'all';

  private authLockOpen = false;
  private authDraft = { displayName: '', username: '', password: '' };

  private hudRefs: HudRefs | null = null;
  private lastCoins: number | null = null;
  private lastMaterials: number | null = null;
  private hudTick = 0;
  private lastQuestKey = '';

  constructor(root: HTMLElement) {
    this.root = root;
  }

  start(): void {
    const session = getSessionUsername();
    if (session) {
      const acc = getAccount(session);
      if (acc) {
        this.account = acc;
        this.enterGame();
        return;
      }
    }
    this.renderAuth('play');
  }

  // ─── Auth ─────────────────────────────────────────────

  private captureAuthDraft(): void {
    const dn = this.root.querySelector('#auth-display-name') as HTMLInputElement | null;
    const un = this.root.querySelector('#auth-username') as HTMLInputElement | null;
    const pw = this.root.querySelector('#auth-password') as HTMLInputElement | null;
    if (dn) this.authDraft.displayName = dn.value;
    if (un) this.authDraft.username = un.value;
    if (pw) this.authDraft.password = pw.value;
  }

  private renderAuth(mode: AuthMode = 'play', error = ''): void {
    const profiles = listAccounts();
    if (mode !== 'play') this.authLockOpen = true;
    const showTabs = this.authLockOpen || mode !== 'play';

    this.root.innerHTML = `
      <div class="auth-screen">
        <div class="auth-card">
          <div class="auth-logo">
            <div class="auth-mascot-row" aria-hidden="true">
              <img class="auth-mascot side" src="${getColoredSquishyDataUrl('bunny', 'sky', 'spots')}" alt="" width="72" height="72" />
              <img class="auth-mascot" src="${getColoredSquishyDataUrl('blob', 'pink', 'hearts')}" alt="" width="118" height="118" />
              <img class="auth-mascot side" src="${getColoredSquishyDataUrl('cat', 'lemon', 'solid')}" alt="" width="72" height="72" />
            </div>
            <h1>Squishy Farm</h1>
            <p class="tagline">Craft · Breed · Squish dumpling friends</p>
            <p class="hint" style="margin-top:6px">A cozy 3D farm saved right on this device</p>
          </div>
          ${
            showTabs
              ? `<div class="tabs three" role="tablist" aria-label="Play options">
                  <button type="button" class="tab ${mode === 'play' ? 'active' : ''}" role="tab" aria-selected="${mode === 'play'}" data-mode="play">Play</button>
                  <button type="button" class="tab ${mode === 'login' ? 'active' : ''}" role="tab" aria-selected="${mode === 'login'}" data-mode="login">Password</button>
                  <button type="button" class="tab ${mode === 'register' ? 'active' : ''}" role="tab" aria-selected="${mode === 'register'}" data-mode="register">New lock</button>
                </div>`
              : ''
          }
          ${error ? `<div class="error-banner" role="alert">${escapeHtml(error)}</div>` : ''}
          ${
            mode === 'play'
              ? `
                <form id="guest-form" class="auth-form">
                  <label>
                    <span>Your name</span>
                    <input id="auth-display-name" name="displayName" maxlength="20" required placeholder="Farmer Sam" autocomplete="nickname" value="${escapeHtml(this.authDraft.displayName)}" />
                  </label>
                  <button type="submit" class="btn primary big">🌱 Start playing!</button>
                </form>
                ${
                  profiles.length
                    ? `<div class="existing">
                        <p>Jump back in:</p>
                        <div class="chip-row profile-row">
                          ${profiles
                            .map((p) => {
                              const av = p.avatarSquishy
                                ? `<img class="profile-avatar" src="${getColoredSquishyDataUrl(p.avatarSquishy.species, p.avatarSquishy.color, p.avatarSquishy.pattern)}" alt="" width="26" height="26" />`
                                : '';
                              return `<button type="button" class="chip profile-chip" data-profile="${escapeHtml(p.username)}">${av}<span>${escapeHtml(p.displayName)}${p.isGuest ? '' : ' 🔒'}</span></button>`;
                            })
                            .join('')}
                        </div>
                      </div>`
                    : `<p class="hint">No password needed — just pick a name and play!</p>`
                }
              `
              : `
                <form id="auth-form" class="auth-form">
                  <label>
                    <span>Username</span>
                    <input id="auth-username" name="username" autocomplete="username" maxlength="16" required placeholder="yourname" value="${escapeHtml(this.authDraft.username)}" />
                  </label>
                  ${
                    mode === 'register'
                      ? `<label>
                          <span>Display name</span>
                          <input id="auth-display-name" name="displayName" maxlength="20" placeholder="Farmer Sam" value="${escapeHtml(this.authDraft.displayName)}" />
                        </label>`
                      : ''
                  }
                  <label>
                    <span>Password</span>
                    <input id="auth-password" name="password" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required placeholder="••••" value="${escapeHtml(this.authDraft.password)}" />
                  </label>
                  <button type="submit" class="btn primary big">
                    ${mode === 'login' ? 'Enter the farm' : 'Create locked account'}
                  </button>
                </form>
              `
          }
          <div class="auth-lock-wrap">
            <button type="button" class="auth-lock-toggle" id="toggle-lock-opts" aria-expanded="${showTabs}">
              ${showTabs ? 'Hide parent / lock options' : 'Parent / lock options 🔒'}
            </button>
          </div>
          <p class="local-note">🔒 Fully local — no internet account needed</p>
        </div>
      </div>
    `;

    this.root.querySelector('#toggle-lock-opts')?.addEventListener('click', () => {
      this.captureAuthDraft();
      this.authLockOpen = !showTabs;
      this.renderAuth(this.authLockOpen ? mode : 'play');
    });

    this.root.querySelectorAll('.tab[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.captureAuthDraft();
        const m = (btn as HTMLElement).dataset.mode as AuthMode;
        this.renderAuth(m);
      });
    });

    this.root.querySelectorAll('[data-profile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const username = (btn as HTMLElement).dataset.profile ?? '';
        const result = openProfile(username);
        if (!result.ok) {
          if (result.error === 'password_required') {
            this.authDraft.username = username;
            this.authLockOpen = true;
            this.renderAuth('login', 'This profile needs a password — enter it below!');
          } else {
            this.renderAuth('play', result.error);
          }
          return;
        }
        this.account = result.account;
        this.authDraft = { displayName: '', username: '', password: '' };
        this.enterGame();
      });
    });

    const guestForm = this.root.querySelector('#guest-form') as HTMLFormElement | null;
    guestForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.captureAuthDraft();
      const result = createGuestProfile(this.authDraft.displayName);
      if (!result.ok) {
        this.renderAuth('play', result.error);
        return;
      }
      Sfx.celebrate();
      this.account = result.account;
      this.authDraft = { displayName: '', username: '', password: '' };
      this.enterGame();
    });

    const form = this.root.querySelector('#auth-form') as HTMLFormElement | null;
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.captureAuthDraft();
      const result =
        mode === 'login'
          ? await loginAccount(this.authDraft.username, this.authDraft.password)
          : await registerAccount(
              this.authDraft.username,
              this.authDraft.password,
              this.authDraft.displayName,
            );
      if (!result.ok) {
        this.renderAuth(mode === 'play' ? 'login' : mode, result.error);
        return;
      }
      this.account = result.account;
      this.authDraft = { displayName: '', username: '', password: '' };
      this.enterGame();
    });
  }

  // ─── Game shell ───────────────────────────────────────

  private enterGame(): void {
    if (!this.account) return;
    ensureQuests(this.account);
    ensureCollection(this.account);
    ensureMarketOrder(this.account);
    syncCollectionFromFarm(this.account);

    const soundOn = this.account.settings?.soundEnabled !== false;
    const musicOn = this.account.settings?.musicEnabled !== false;
    const vol = this.account.settings?.soundVolume ?? 0.85;
    setSoundVolume(vol);
    setSoundEnabled(soundOn);
    setMusicEnabled(musicOn);
    startAmbientMusic();

    const touchMode: TouchControlsMode = this.account.settings?.showTouchControls ?? 'auto';
    this.lastCoins = this.account.farm.coins;
    this.lastMaterials = this.account.farm.materials;
    this.lastQuestKey = '';
    this.photoMode = false;

    this.root.innerHTML = `
      <div class="game-shell" data-touch-mode="${escapeHtml(touchMode)}">
        <canvas id="game-canvas"></canvas>
        <div id="float-popups" class="float-popups" aria-hidden="true"></div>
        <div id="camera-flash" class="camera-flash hidden" aria-hidden="true"></div>
        <div id="hud" class="hud-overlay"></div>
        <div id="photo-bar" class="photo-bar hidden">
          <button type="button" class="btn primary big" id="photo-snap">📸 Snap Postcard</button>
          <button type="button" class="btn ghost" id="photo-zoom-in" aria-label="Zoom in">➕</button>
          <button type="button" class="btn ghost" id="photo-zoom-out" aria-label="Zoom out">➖</button>
          <button type="button" class="btn ghost" id="photo-exit">✕ Done</button>
        </div>
        <div class="hud-tips hide-on-touch">
          <kbd>WASD</kbd> or tap grass to walk · drag to look<br/>
          <kbd>F</kbd> interact · <kbd>P</kbd> pet · <kbd>V</kbd> whistle · <kbd>T</kbd> treat
        </div>
        <div id="toast" class="toast hidden" role="status" aria-live="polite"></div>
        <div id="celebrate" class="celebrate hidden" role="status" aria-live="polite"></div>
        <div id="panel-root"></div>
      </div>
    `;

    const canvas = this.root.querySelector('#game-canvas') as HTMLCanvasElement;
    this.game = new Game(
      canvas,
      this.account,
      (info) => {
        this.prompt = info;
        this.renderPrompt();
      },
      () => this.onFrameHud(),
    );
    this.game.onDayWrapped = () => {
      this.game?.setWeather(this.account?.farm.weather ?? 'sunny');
      this.updateHudValues();
      this.renderQuestCard();
      const wm = WEATHER_META[this.account?.farm.weather ?? 'sunny'];
      this.toast(`${wm.emoji} Day ${this.account?.farm.day ?? 1} — ${wm.label}!`);
    };
    this.game.onFluffCollected = (x, z) => {
      if (!this.account) return;
      const res = collectMeadowFluff(this.account);
      Sfx.fluffPop();
      this.spawnFloatPopup(`+${res.amount} 🧵`, x, 0.9, z, 'fluff');
      this.maybeQuestCelebrate('gather');
      this.updateHudValues();
      this.renderQuestCard();
    };
    this.game.onTreatEaten = (squishyId, x, z) => {
      if (!this.account) return;
      const sq = this.account.farm.squishies.find((s) => s.id === squishyId);
      const res = feedTreatToSquishy(this.account, squishyId);
      if (res.ok) {
        Sfx.treatMunch();
        if (sq) Sfx.speciesVoice(sq.traits.species);
        this.spawnFloatPopup(`🍓 Yum! +${res.bonusCoin}🪙`, x, 1.1, z, 'coin');
        this.toast(`${sq?.name ?? 'Your friend'} munched the treat! +${res.bonusCoin}🪙 💕`);
        this.maybeQuestCelebrate('pet');
        this.updateHudValues();
        this.renderQuestCard();
      }
    };
    this.game.setQuality(this.account.settings?.graphicsQuality ?? 'high');
    this.game.setTapCallback((result) => {
      if (!this.account || this.panel || this.photoMode) return;
      if (result.kind === 'fluff') {
        this.game?.popFluffPuff(result.id);
      } else if (result.kind === 'ball') {
        this.game?.kickBeachBall(this.game.player.position.x, this.game.player.position.z, 5.4);
      } else if (result.kind === 'zone') {
        Sfx.ui();
        this.openZone(result.action);
      } else if (result.kind === 'squishy') {
        this.doPet(result.id);
      } else if (result.kind === 'ground') {
        this.game?.walkToPoint(result.x, result.z);
      }
    });
    this.game.start();

    this.root.querySelector('#photo-snap')?.addEventListener('click', () => this.snapPostcard());
    this.root.querySelector('#photo-zoom-in')?.addEventListener('click', () => this.game?.zoomCamera(-1.4));
    this.root.querySelector('#photo-zoom-out')?.addEventListener('click', () => this.game?.zoomCamera(1.4));
    this.root.querySelector('#photo-exit')?.addEventListener('click', () => this.setPhotoMode(false));

    const shell = this.root.querySelector('.game-shell') as HTMLElement;
    this.touch = new TouchControls(
      shell,
      this.game.input,
      (action) => {
        if (this.panel) return;
        if (action === 'interact') this.handleInteract();
        else if (action === 'pet' && this.prompt.nearSquishyId) {
          this.doPet(this.prompt.nearSquishyId);
        } else if (action === 'bag') this.openPanel('inventory');
      },
      (dir, dt) => {
        if (!this.game || this.panel) return;
        this.game.rotateCamera(dir * dt * 1.65);
      },
    );

    this.renderHud();
    this.renderPrompt();
    this.renderQuestCard();
    this.bindGameKeys();

    if (this.account.farm.squishies.length === 0) {
      this.toast('Welcome! Tap the Workshop (left) to craft your first free dumpling! 🎁');
    }
  }

  private openZone(action: string): void {
    if (action === 'workshop') this.openPanel('workshop');
    else if (action === 'breeding') this.openPanel('breeding');
    else if (action === 'market') this.openPanel('market');
    else if (action === 'collect') this.doGather();
  }

  private bindGameKeys(): void {
    window.addEventListener('keydown', this.onGameKey);
    window.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private unbindGameKeys(): void {
    window.removeEventListener('keydown', this.onGameKey);
    window.removeEventListener('wheel', this.onWheel);
  }

  private onWheel = (e: WheelEvent) => {
    if (this.panel || !this.game) return;
    this.game.zoomCamera(e.deltaY * 0.01);
  };

  private onGameKey = (e: KeyboardEvent) => {
    if (!this.account || !this.game) return;
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Escape') {
      if (this.photoMode) {
        this.setPhotoMode(false);
      } else if (this.panel) {
        this.closePanel();
      } else if (document.pointerLockElement) {
        document.exitPointerLock();
      }
      return;
    }

    if (this.panel || this.photoMode) return;

    if (e.code === 'KeyI' || e.code === 'KeyB') {
      this.openPanel('inventory');
      return;
    }
    if (e.code === 'KeyH' || e.code === 'Slash') {
      this.openPanel('help');
      return;
    }
    if (e.code === 'KeyU') {
      this.openPanel('upgrades');
      return;
    }
    if (e.code === 'KeyC') {
      this.openPanel('collection');
      return;
    }
    if (e.code === 'KeyN') {
      this.openPanel('confirm-sleep');
      return;
    }
    if (e.code === 'KeyV') {
      this.doWhistle();
      return;
    }
    if (e.code === 'KeyT') {
      this.doTossTreat();
      return;
    }
    if (e.code === 'KeyF') {
      this.handleInteract();
      return;
    }
    if (e.code === 'KeyP' && this.prompt.nearSquishyId) {
      this.doPet(this.prompt.nearSquishyId);
    }
  };

  private doNextDay(): void {
    if (!this.account || !this.game) return;
    tickDay(this.account);
    this.game.setTimeOfDay(this.account.farm.timeOfDay);
    this.game.setWeather(this.account.farm.weather ?? 'sunny');
    Sfx.sleep();
    const wm = WEATHER_META[this.account.farm.weather ?? 'sunny'];
    this.toast(`${wm.emoji} Day ${this.account.farm.day} — ${wm.label}! Fresh pasture fluff!`);
    this.updateHudValues();
    this.renderQuestCard();
  }

  private doWhistle(): void {
    if (!this.account || !this.game) return;
    Sfx.whistle();
    const count = this.game.whistleSquishies();
    if (count > 0) {
      this.toast(`🎵 Here they come! ${count} squishy friend${count === 1 ? '' : 's'} bouncing over!`);
    } else {
      this.toast('🎵 Craft a squishy friend first so they can bounce over!');
    }
  }

  private doTossTreat(): void {
    if (!this.account || !this.game) return;
    Sfx.click();
    this.game.tossTreat();
    this.toast('🍓 Tossed a yummy treat! Watch your friends hop over!');
  }

  private doToggleCarry(specificId?: string): void {
    if (!this.account || !this.game) return;
    const current = this.account.farm.carriedSquishyId ?? null;
    if (specificId) {
      if (current === specificId) {
        setCarriedSquishy(this.account, null);
        Sfx.ui();
        this.toast('Gently set your friend back on the grass! 🌿');
      } else {
        setCarriedSquishy(this.account, specificId);
        const sq = this.account.farm.squishies.find((s) => s.id === specificId);
        if (sq) Sfx.speciesVoice(sq.traits.species);
        this.toast(`👒 ${sq?.name ?? 'Your friend'} hopped onto your hat!`);
      }
      this.updateHudValues();
      return;
    }
    if (current) {
      setCarriedSquishy(this.account, null);
      Sfx.ui();
      this.toast('Gently set your friend back on the grass! 🌿');
      this.updateHudValues();
      return;
    }
    const targetId = this.prompt.nearSquishyId ?? this.account.farm.squishies[0]?.id ?? null;
    if (!targetId) {
      this.toast('Craft a squishy friend first to carry them on your hat! 👒');
      return;
    }
    setCarriedSquishy(this.account, targetId);
    const sq = this.account.farm.squishies.find((s) => s.id === targetId);
    if (sq) Sfx.speciesVoice(sq.traits.species);
    this.toast(`👒 ${sq?.name ?? 'Your friend'} hopped onto your hat!`);
    this.updateHudValues();
  }

  private setPhotoMode(on: boolean): void {
    this.photoMode = on;
    const shell = this.root.querySelector('.game-shell');
    const photoBar = this.root.querySelector('#photo-bar');
    shell?.classList.toggle('photo-mode', on);
    photoBar?.classList.toggle('hidden', !on);
    if (on) {
      if (this.panel) this.closePanel();
      Sfx.ui();
      this.toast('📸 Drag to frame your shot, then tap Snap Postcard!');
    }
  }

  private snapPostcard(): void {
    if (!this.game || !this.account) return;
    Sfx.shutter();
    const flash = this.root.querySelector('#camera-flash');
    if (flash) {
      flash.classList.remove('hidden');
      window.setTimeout(() => flash.classList.add('hidden'), 180);
    }
    const url = this.game.capturePostcardDataUrl(this.account.displayName, this.account.farm.day);
    const a = document.createElement('a');
    a.href = url;
    a.download = `squishy-farm-day${this.account.farm.day}.png`;
    a.click();
    this.toast('📸 Saved your Squishy Farm postcard!');
  }

  private spawnFloatPopup(
    text: string,
    wx: number,
    wy: number,
    wz: number,
    kind: 'fluff' | 'coin' | 'heart' = 'heart',
  ): void {
    if (!this.game) return;
    const host = this.root.querySelector('#float-popups');
    if (!host) return;
    const pos = this.game.projectToScreen(wx, wy, wz);
    if (!pos.visible) return;
    const el = document.createElement('div');
    el.className = `float-pop ${kind}`;
    el.textContent = text;
    el.style.left = `${pos.x.toFixed(1)}px`;
    el.style.top = `${pos.y.toFixed(1)}px`;
    host.appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  }

  private doPet(id: string): void {
    if (!this.account || !this.game) return;
    const res = petSquishy(this.account, id);
    if (res.ok) {
      const s = this.account.farm.squishies.find((x) => x.id === id);
      const name = s?.name ?? 'Your friend';
      if (s) Sfx.speciesVoice(s.traits.species);
      else Sfx.pet();
      this.game.petSquishyVisual(id);
      const pos = this.game.getSquishyWorldPos(id);
      if (pos) {
        this.spawnFloatPopup(
          res.bonusMaterial ? '💕 +1 🧵' : '💕',
          pos.x,
          pos.y,
          pos.z,
          res.bonusMaterial ? 'fluff' : 'heart',
        );
      }
      if (res.bonusMaterial) {
        this.toast(`${name} loved that! +1 fluff ✨`);
      } else {
        this.toast(`You pet ${name}! 💕`);
      }
      this.maybeQuestCelebrate('pet');
      this.updateHudValues();
      this.renderQuestCard();
    }
  }

  private doGather(): void {
    if (!this.account) return;
    const res = gatherMaterials(this.account);
    if (!res.ok) {
      Sfx.ui();
      const secs = Math.max(1, Math.ceil(res.waitMs / 1000));
      this.toast(`${res.reason} (${secs}s)`);
      return;
    }
    Sfx.gather();
    this.toast(`Gathered +${res.amount} fluff from the pasture! 🌿`);
    this.maybeQuestCelebrate('gather');
    this.updateHudValues();
    this.renderQuestCard();
  }

  private handleInteract(): void {
    if (!this.account || !this.game) return;
    const action = this.prompt.zoneAction;
    if (action === 'workshop' || action === 'breeding' || action === 'market') {
      this.openZone(action);
      return;
    }
    if (action === 'collect') {
      this.doGather();
      return;
    }
    if (this.prompt.nearSquishyId) {
      this.doPet(this.prompt.nearSquishyId);
    }
  }

  private maybeQuestCelebrate(
    step: 'craft' | 'pet' | 'gather' | 'craftAgain' | 'breed',
  ): void {
    if (!this.account) return;
    const q = ensureQuests(this.account);
    if (!q[step]) return;
    if (takeCelebration(this.account, step)) {
      Sfx.quest();
      this.showCelebrate(QUEST_STEPS.find((s) => s.id === step)?.title ?? 'Nice!');
    }
    if (isQuestComplete(q) && takeCelebration(this.account, 'complete')) {
      Sfx.celebrate();
      this.game?.spawnCelebrate();
      this.showCelebrate('Starter goals complete! 🌟');
    }
  }

  private showCelebrate(msg: string): void {
    const el = this.root.querySelector('#celebrate');
    if (!el) return;
    el.innerHTML = `<div class="celebrate-inner">🎉 ${escapeHtml(msg)}</div>`;
    el.classList.remove('hidden');
    window.clearTimeout(this.celebrateTimer);
    this.celebrateTimer = window.setTimeout(() => el.classList.add('hidden'), 2800);
  }

  private onFrameHud(): void {
    this.hudTick++;
    // Keep compass arrows rotating smoothly every few frames
    if (this.hudTick % 4 === 0) {
      this.updateCompassArrows();
    }
    if (this.hudTick % 45 === 0) {
      this.updateHudValues();
      this.renderQuestCard();
    }
  }

  private renderHud(): void {
    if (!this.account) return;
    const hud = this.root.querySelector('#hud');
    if (!hud) return;
    const f = this.account.farm;

    const weather = WEATHER_META[f.weather ?? 'sunny'];
    hud.innerHTML = `
      <div class="hud-top">
        <div class="hud-resources">
          <div class="stat-pill coins" id="pill-coins" title="Coins">🪙 <strong id="val-coins">${f.coins}</strong></div>
          <div class="stat-pill mats" id="pill-mats" title="Fluff materials">🧵 <strong id="val-mats">${f.materials}</strong></div>
          <div class="stat-pill" title="Squishy friends">🥟 <strong id="val-count">${f.squishies.length}</strong>/${f.maxSquishies}</div>
        </div>
        <div class="hud-right">
          <div class="stat-pill day" id="val-day" title="${escapeHtml(weather.label)}">${weather.emoji} Day ${f.day}</div>
          <button type="button" class="stat-pill farmer pill-btn" data-open="wardrobe" title="Customize your farmer outfit">👩‍🌾 ${escapeHtml(this.account.displayName)}</button>
          <div class="hud-util-group" aria-label="Quick tools">
            <button type="button" class="util-btn" id="btn-photo" title="Photo Mode" aria-label="Photo Mode">📸</button>
            <button type="button" class="util-btn" data-open="settings" title="Settings" aria-label="Settings">⚙️</button>
            <button type="button" class="util-btn" data-open="help" title="How to play" aria-label="How to play">❓</button>
            <button type="button" class="util-btn danger" id="btn-logout" title="Leave the farm" aria-label="Exit">🚪</button>
          </div>
        </div>
      </div>
      <div class="hud-mid">
        <div class="hud-left-col">
          <div class="hud-compass" aria-label="Farm directions — click to walk">
            ${COMPASS_ZONES.map(
              (z) =>
                `<button type="button" class="compass-row compass-btn" data-walk-zone="${z.id}"><span class="compass-arrow" id="compass-${z.id}" aria-hidden="true">➤</span><span>${z.emoji} ${z.label}</span></button>`,
            ).join('')}
          </div>
          <div class="hud-play-bar" aria-label="Play with squishies">
            <button type="button" class="play-pill" id="btn-whistle" title="Call all squishies (V)">🎵 Call</button>
            <button type="button" class="play-pill" id="btn-treat" title="Toss a yummy treat (T)">🍓 Treat</button>
            <button type="button" class="play-pill" id="btn-carry" title="Carry a squishy on your hat">👒 Carry</button>
          </div>
        </div>
        <div id="quest-card" class="quest-card hidden"></div>
      </div>
      <div class="hud-bottom-bar">
        <div id="prompt" class="prompt hidden"></div>
        <div class="hud-dock" role="toolbar" aria-label="Farm menu">
          <button type="button" class="btn ghost dock-btn" data-open="workshop">🛠️ Craft<span class="notif-dot hidden" id="dot-workshop" aria-label="Free first friend ready"></span></button>
          <button type="button" class="btn ghost dock-btn" data-open="inventory">🎒 Bag</button>
          <button type="button" class="btn ghost dock-btn" data-open="collection">📖 Album<span class="notif-dot hidden" id="dot-collection" aria-label="Reward ready"></span></button>
          <button type="button" class="btn ghost dock-btn" data-open="upgrades">⭐ Upgrades<span class="notif-dot hidden" id="dot-upgrades" aria-label="Upgrade available"></span></button>
          <button type="button" class="btn ghost dock-btn" data-open="market">🎁 Stall<span class="notif-dot hidden" id="dot-market" aria-label="Order match ready"></span></button>
          <button type="button" class="btn ghost dock-btn" id="btn-sleep" title="Sleep until morning">😴 Sleep</button>
        </div>
      </div>
    `;

    this.hudRefs = {
      coins: hud.querySelector('#val-coins') as HTMLElement,
      coinsPill: hud.querySelector('#pill-coins') as HTMLElement,
      mats: hud.querySelector('#val-mats') as HTMLElement,
      matsPill: hud.querySelector('#pill-mats') as HTMLElement,
      count: hud.querySelector('#val-count') as HTMLElement,
      day: hud.querySelector('#val-day') as HTMLElement,
      dotWorkshop: hud.querySelector('#dot-workshop') as HTMLElement,
      dotUpgrades: hud.querySelector('#dot-upgrades') as HTMLElement,
      dotMarket: hud.querySelector('#dot-market') as HTMLElement,
      dotCollection: hud.querySelector('#dot-collection') as HTMLElement,
      carryBtn: hud.querySelector('#btn-carry') as HTMLElement,
      arrows: {
        workshop: hud.querySelector('#compass-workshop') as HTMLElement,
        pasture: hud.querySelector('#compass-pasture') as HTMLElement,
        breeding: hud.querySelector('#compass-breeding') as HTMLElement,
        market: hud.querySelector('#compass-market') as HTMLElement,
      },
    };

    hud.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Sfx.click();
        this.openPanel((btn as HTMLElement).dataset.open as Panel);
      });
    });
    hud.querySelectorAll('[data-walk-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.walkZone;
        const z = COMPASS_ZONES.find((c) => c.id === id);
        if (z && this.game) {
          Sfx.ui();
          this.game.walkToPoint(z.x, z.z);
          this.toast(`Walking to ${z.label}…`);
        }
      });
    });
    hud.querySelector('#btn-photo')?.addEventListener('click', () => this.setPhotoMode(true));
    hud.querySelector('#btn-whistle')?.addEventListener('click', () => this.doWhistle());
    hud.querySelector('#btn-treat')?.addEventListener('click', () => this.doTossTreat());
    hud.querySelector('#btn-carry')?.addEventListener('click', () => this.doToggleCarry());
    hud.querySelector('#btn-sleep')?.addEventListener('click', () => {
      Sfx.click();
      this.openPanel('confirm-sleep');
    });
    hud.querySelector('#btn-logout')?.addEventListener('click', () => {
      Sfx.click();
      this.openPanel('confirm-exit');
    });

    this.updateHudValues();
    this.updateCompassArrows();
  }

  private pulsePill(pill: HTMLElement): void {
    pill.classList.remove('pop');
    // Force reflow to restart pop animation cleanly
    void pill.offsetWidth;
    pill.classList.add('pop');
  }

  private updateHudValues(): void {
    if (!this.account || !this.hudRefs) return;
    const f = this.account.farm;
    const refs = this.hudRefs;

    if (this.lastCoins !== null && f.coins !== this.lastCoins) {
      this.pulsePill(refs.coinsPill);
    }
    if (this.lastMaterials !== null && f.materials !== this.lastMaterials) {
      this.pulsePill(refs.matsPill);
    }
    this.lastCoins = f.coins;
    this.lastMaterials = f.materials;

    refs.coins.textContent = String(f.coins);
    refs.mats.textContent = String(f.materials);
    const countParent = refs.count.parentElement;
    if (countParent) {
      refs.count.textContent = String(f.squishies.length);
      // Update max capacity text node safely without rebuilding DOM
      const lastNode = countParent.lastChild;
      if (lastNode && lastNode.nodeType === Node.TEXT_NODE) {
        lastNode.textContent = `/${f.maxSquishies}`;
      }
    }

    const tod = f.timeOfDay ?? 0.3;
    const weather = f.weather ?? 'sunny';
    const skyEmoji =
      tod < 0.2 || tod > 0.85
        ? weather === 'starfall'
          ? '🌠'
          : '🌙'
        : tod > 0.7
          ? '🌅'
          : WEATHER_META[weather].emoji;
    refs.day.textContent = `${skyEmoji} Day ${f.day}`;
    refs.day.title = WEATHER_META[weather].label;

    const carried = f.carriedSquishyId
      ? f.squishies.find((s) => s.id === f.carriedSquishyId)
      : null;
    refs.carryBtn.textContent = carried ? `⬇️ Drop ${carried.name.slice(0, 8)}` : '👒 Carry';
    refs.carryBtn.classList.toggle('active', Boolean(carried));

    // Dock notification dots
    const freeFirst = f.totalCrafted === 0 && f.squishies.length === 0;
    refs.dotWorkshop.classList.toggle('hidden', !freeFirst);

    const upgradeReady = (['workshop', 'pen', 'pasture', 'capacity'] as const).some((k) => {
      const c = upgradeCost(f, k);
      return c !== null && f.coins >= c;
    });
    refs.dotUpgrades.classList.toggle('hidden', !upgradeReady);

    const order = f.marketOrder;
    const orderReady =
      Boolean(order) &&
      f.squishies.length > 1 &&
      f.squishies.some((s) => !s.favorite && orderMatches(order!, s));
    refs.dotMarket.classList.toggle('hidden', !orderReady);

    const goalReady = getDailyGoalDefs(this.account).some(
      (g) => !g.claimed && g.progress >= g.target,
    );
    refs.dotCollection.classList.toggle('hidden', !goalReady);
  }

  private updateCompassArrows(): void {
    if (!this.game || !this.hudRefs) return;
    const yaw = this.game.getCameraYaw();
    const px = this.game.player.position.x;
    const pz = this.game.player.position.z;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    for (const z of COMPASS_ZONES) {
      const arrow = this.hudRefs.arrows[z.id];
      if (!arrow) continue;
      const dx = z.x - px;
      const dz = z.z - pz;
      const forward = -sinY * dx - cosY * dz;
      const right = cosY * dx - sinY * dz;
      const angleDeg = (Math.atan2(-forward, right) * 180) / Math.PI;
      arrow.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
    }
  }

  private renderQuestCard(): void {
    const el = this.root.querySelector('#quest-card');
    if (!el || !this.account) return;
    const q = ensureQuests(this.account);
    const showGuide = this.account.settings?.showGuide !== false;
    const step = currentQuestStep(q);

    // If user hid guide, stay tucked away unless reactivated in Settings
    if (!showGuide || q.dismissed) {
      if (!el.classList.contains('hidden')) {
        el.classList.add('hidden');
        el.innerHTML = '';
        this.lastQuestKey = '';
      }
      return;
    }

    if (step) {
      const { done, total } = questProgressCount(q);
      const key = `quest|${step.id}|${done}|${total}`;
      if (key === this.lastQuestKey) return;
      this.lastQuestKey = key;

      el.classList.remove('hidden');
      el.innerHTML = `
        <div class="quest-inner">
          <div class="quest-head">
            <div class="quest-title">${step.emoji} ${escapeHtml(step.title)}</div>
          </div>
          <div class="quest-hint">${escapeHtml(step.hint)}</div>
          <div class="quest-bar"><div class="quest-fill" style="width:${(done / total) * 100}%"></div></div>
          <div class="quest-meta">
            <span>${done}/${total} · +${step.rewardCoins}🪙</span>
            <button type="button" class="quest-skip" id="quest-dismiss">Hide</button>
          </div>
        </div>
      `;
      el.querySelector('#quest-dismiss')?.addEventListener('click', () => {
        dismissQuests(this.account!);
        updateSettings(this.account!, { showGuide: false });
        this.renderQuestCard();
      });
      return;
    }

    // Post-tutorial repeating Daily Goals
    const goals = getDailyGoalDefs(this.account);
    const key =
      `daily|${this.account.farm.day}|` +
      goals.map((g) => `${g.kind}:${g.progress}:${g.claimed ? 1 : 0}`).join(',');
    if (key === this.lastQuestKey) return;
    this.lastQuestKey = key;

    el.classList.remove('hidden');
    el.innerHTML = `
      <div class="quest-inner">
        <div class="quest-head">
          <div class="quest-title">🌟 Daily Goals</div>
          <button type="button" class="quest-skip" id="quest-dismiss">Hide</button>
        </div>
        <div class="daily-list">
          ${goals
            .map((g) => {
              const pct = Math.min(100, Math.round((g.progress / Math.max(1, g.target)) * 100));
              const ready = !g.claimed && g.progress >= g.target;
              return `
                <div class="daily-row">
                  <div class="daily-row-top">
                    <span>${g.emoji} ${escapeHtml(g.label)}</span>
                    ${
                      g.claimed
                        ? `<span class="muted">✅</span>`
                        : ready
                          ? `<button type="button" class="daily-claim-btn" data-claim-goal="${g.kind}">Claim +${g.rewardCoins}🪙</button>`
                          : `<span>${g.progress}/${g.target}</span>`
                    }
                  </div>
                  <div class="daily-bar"><div class="quest-fill" style="width:${pct}%"></div></div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    el.querySelector('#quest-dismiss')?.addEventListener('click', () => {
      updateSettings(this.account!, { showGuide: false });
      this.renderQuestCard();
    });

    el.querySelectorAll('[data-claim-goal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const kind = (btn as HTMLElement).dataset.claimGoal as DailyGoalKind;
        const res = claimDailyGoal(this.account, kind);
        if (!res.ok) {
          Sfx.error();
          this.toast(res.reason);
          return;
        }
        Sfx.celebrate();
        this.game?.spawnCelebrate();
        this.toast(`Daily goal reward! +${res.coins}🪙 · +${res.materials} fluff ✨`);
        this.updateHudValues();
        this.renderQuestCard();
      });
    });
  }

  private renderPrompt(): void {
    const el = this.root.querySelector('#prompt');
    if (!el) return;
    if (this.panel) {
      el.classList.add('hidden');
      return;
    }
    const parts: string[] = [];
    if (this.prompt.zoneLabel && this.prompt.zoneAction) {
      const hints: Record<string, string> = {
        workshop: 'Craft a dumpling',
        breeding: 'Breed two friends',
        market: 'Gift stall & orders',
        collect: 'Gather fluff',
      };
      parts.push(
        `✨ <strong>${escapeHtml(this.prompt.zoneLabel)}</strong> — ${hints[this.prompt.zoneAction] ?? 'Interact'} <kbd>F</kbd>`,
      );
    }
    if (this.prompt.nearSquishyName) {
      parts.push(`💕 Pet <strong>${escapeHtml(this.prompt.nearSquishyName)}</strong> <kbd>P</kbd>`);
    }
    if (!parts.length) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    el.innerHTML = parts.join('<span class="sep">·</span>');
  }

  private toast(msg: string): void {
    const el = this.root.querySelector('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), 3200);
  }

  private performLogout(): void {
    window.clearTimeout(this.toastTimer);
    window.clearTimeout(this.celebrateTimer);
    this.toastTimer = 0;
    this.celebrateTimer = 0;
    this.panel = null;
    this.renameTarget = null;
    this.breedSelect = [null, null];
    this.marketSelect = null;
    this.marketConfirmId = null;
    this.revealData = null;
    this.lastFocusBeforePanel = null;
    this.hudRefs = null;
    this.lastCoins = null;
    this.lastMaterials = null;
    this.lastQuestKey = '';
    this.albumFilter = 'all';
    this.albumSpecies = 'all';

    this.game?.syncSquishyPositions();
    stopAmbientMusic();
    this.touch?.dispose();
    this.touch = null;
    this.game?.dispose();
    this.game = null;
    this.unbindGameKeys();
    logout();
    this.account = null;
    this.renderAuth('play');
  }

  // ─── Panels ───────────────────────────────────────────

  private openPanel(panel: Panel): void {
    if (!panel) return;
    if (!this.panel && document.activeElement instanceof HTMLElement) {
      this.lastFocusBeforePanel = document.activeElement;
    }
    this.panel = panel;
    if (panel === 'breeding') this.breedSelect = [null, null];
    if (panel === 'market') {
      ensureMarketOrder(this.account!);
      this.marketSelect = null;
      this.marketConfirmId = null;
    }
    if (this.game) {
      this.game.lookEnabled = false;
      this.game.resetMovement();
    }
    this.touch?.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    this.renderPanel();
    this.renderPrompt();
  }

  private closePanel(): void {
    this.panel = null;
    this.renameTarget = null;
    this.marketConfirmId = null;
    this.revealData = null;
    const root = this.root.querySelector('#panel-root');
    if (root) root.innerHTML = '';
    if (this.game) this.game.lookEnabled = true;
    this.renderPrompt();
    this.updateHudValues();
    this.renderQuestCard();
    if (this.lastFocusBeforePanel && document.contains(this.lastFocusBeforePanel)) {
      this.lastFocusBeforePanel.focus();
    }
    this.lastFocusBeforePanel = null;
  }

  private renderPanel(preserveScroll = false): void {
    const root = this.root.querySelector('#panel-root');
    if (!root || !this.account || !this.panel) return;

    const prevGridScroll = preserveScroll
      ? (root.querySelector('.squish-grid')?.scrollTop ?? 0)
      : 0;
    const prevAlbumScroll = preserveScroll
      ? (root.querySelector('.album-scroll')?.scrollTop ?? 0)
      : 0;

    if (this.panel === 'workshop') root.innerHTML = this.htmlWorkshop();
    else if (this.panel === 'breeding') root.innerHTML = this.htmlBreeding();
    else if (this.panel === 'market') root.innerHTML = this.htmlMarket();
    else if (this.panel === 'inventory') root.innerHTML = this.htmlInventory();
    else if (this.panel === 'help') root.innerHTML = this.htmlHelp();
    else if (this.panel === 'upgrades') root.innerHTML = this.htmlUpgrades();
    else if (this.panel === 'collection') root.innerHTML = this.htmlCollection();
    else if (this.panel === 'settings') root.innerHTML = this.htmlSettings();
    else if (this.panel === 'wardrobe') root.innerHTML = this.htmlWardrobe();
    else if (this.panel === 'dress') root.innerHTML = this.htmlDress();
    else if (this.panel === 'rename') root.innerHTML = this.htmlRename();
    else if (this.panel === 'hatch') root.innerHTML = this.htmlHatch();
    else if (this.panel === 'reveal') root.innerHTML = this.htmlReveal();
    else if (this.panel === 'confirm-gift') root.innerHTML = this.htmlConfirmGift();
    else if (this.panel === 'confirm-exit') root.innerHTML = this.htmlConfirmExit();
    else if (this.panel === 'confirm-sleep') root.innerHTML = this.htmlConfirmSleep();

    if (preserveScroll) {
      const grid = root.querySelector('.squish-grid');
      if (grid) grid.scrollTop = prevGridScroll;
      const alb = root.querySelector('.album-scroll');
      if (alb) alb.scrollTop = prevAlbumScroll;
    }

    this.bindPanelEvents(root);

    if (this.panel === 'rename') {
      const input = root.querySelector('#rename-input') as HTMLInputElement | null;
      if (input) {
        input.focus();
        input.select();
      }
    } else if (!preserveScroll) {
      const focusTarget = root.querySelector('.modal [data-autofocus], .modal .btn.primary, .modal .icon-btn') as HTMLElement | null;
      focusTarget?.focus();
    }
  }

  private bindPanelEvents(root: Element): void {
    root.querySelector('.modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closePanel();
    });
    root.querySelectorAll('[data-close]').forEach((b) =>
      b.addEventListener('click', () => {
        Sfx.click();
        this.closePanel();
      }),
    );
    root.querySelectorAll('[data-goto-panel]').forEach((b) =>
      b.addEventListener('click', () => {
        const target = (b as HTMLElement).dataset.gotoPanel as Panel;
        Sfx.click();
        this.panel = target;
        this.renderPanel();
      }),
    );

    // Workshop Magic Mix-In selection
    root.querySelectorAll('[data-mixin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMixin = (btn as HTMLElement).dataset.mixin as CraftMixinId;
        Sfx.click();
        this.renderPanel();
      });
    });

    // Workshop craft -> tactile tap-to-squish stage -> Reveal!
    root.querySelector('#craft-btn')?.addEventListener('click', () => {
      if (!this.account) return;
      const result = craftSquishy(this.account, this.selectedMixin);
      if (!result.ok) {
        Sfx.error();
        this.toast(result.reason);
        return;
      }
      Sfx.eggTap(0);
      this.game?.addSquishy(result.squishy);
      if (result.questStep === 'craft' || result.questStep === 'craftAgain') {
        this.maybeQuestCelebrate(result.questStep);
      }
      this.revealData = {
        squishy: result.squishy,
        kind: 'craft',
        newStamp: result.newStamp,
        questStep: result.questStep,
        questRewards: result.questRewards,
        milestones: result.milestones,
        returnPanel: 'workshop',
      };
      this.hatchTaps = 0;
      this.panel = 'hatch';
      this.updateHudValues();
      this.renderQuestCard();
      this.renderPanel();
    });

    // Breeding inline cheer-up pet button!
    root.querySelectorAll('[data-breed-pet]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = (btn as HTMLElement).dataset.breedPet!;
        this.doPet(id);
        this.renderPanel(true);
      });
    });

    // Breeding picks
    root.querySelectorAll('[data-breed-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.breedPick!;
        if (this.breedSelect[0] === id) this.breedSelect[0] = null;
        else if (this.breedSelect[1] === id) this.breedSelect[1] = null;
        else if (!this.breedSelect[0]) this.breedSelect[0] = id;
        else if (!this.breedSelect[1]) this.breedSelect[1] = id;
        else this.breedSelect = [id, null];
        Sfx.click();
        this.renderPanel(true);
      });
    });

    root.querySelector('#breed-btn')?.addEventListener('click', () => {
      if (!this.account || !this.breedSelect[0] || !this.breedSelect[1]) return;
      const result = breedSquishies(this.account, this.breedSelect[0], this.breedSelect[1]);
      if (!result.ok) {
        Sfx.error();
        this.toast(result.reason);
        return;
      }
      Sfx.eggTap(0);
      this.game?.addSquishy(result.baby);
      this.maybeQuestCelebrate('breed');
      this.breedSelect = [null, null];
      this.revealData = {
        squishy: result.baby,
        kind: 'breed',
        newStamp: result.newStamp,
        questRewards: result.questRewards,
        milestones: result.milestones,
        returnPanel: 'breeding',
      };
      this.hatchTaps = 0;
      this.panel = 'hatch';
      this.updateHudValues();
      this.renderQuestCard();
      this.renderPanel();
    });

    // Interactive Tap-to-Squish / Tap-to-Hatch mini-stage!
    root.querySelector('#hatch-tap-btn')?.addEventListener('click', () => {
      if (!this.revealData) return;
      this.hatchTaps += 1;
      if (this.hatchTaps < 3) {
        Sfx.eggTap(this.hatchTaps);
        this.renderPanel();
      } else {
        const sq = this.revealData.squishy;
        if (this.revealData.kind === 'breed') Sfx.breed();
        else Sfx.craft();
        Sfx.speciesVoice(sq.traits.species);
        if (this.revealData.newStamp) Sfx.stamp();
        const rarity = rarityLabel(sq.traits);
        if (rarity === 'Legendary' || rarity === 'Rare') Sfx.celebrate();
        this.game?.spawnCelebrate();
        this.panel = 'reveal';
        this.renderPanel();
      }
    });

    // Reveal modal actions
    root.querySelector('#reveal-pet')?.addEventListener('click', () => {
      if (!this.revealData) return;
      this.doPet(this.revealData.squishy.id);
      this.renderPanel(true);
    });
    root.querySelector('#reveal-dress')?.addEventListener('click', () => {
      if (!this.revealData) return;
      this.dressTarget = this.revealData.squishy.id;
      this.dressReturnPanel = 'reveal';
      this.panel = 'dress';
      Sfx.click();
      this.renderPanel();
    });
    root.querySelector('#reveal-rename')?.addEventListener('click', () => {
      if (!this.revealData) return;
      this.renameTarget = this.revealData.squishy.id;
      this.renameReturnPanel = 'reveal';
      this.panel = 'rename';
      this.renderPanel();
    });
    root.querySelector('#reveal-fav')?.addEventListener('click', () => {
      if (!this.account || !this.revealData) return;
      toggleFavorite(this.account, this.revealData.squishy.id);
      Sfx.click();
      this.renderPanel(true);
    });

    // Market tabs, skip, pick, gift confirmation
    root.querySelectorAll('[data-market-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.marketMode = (btn as HTMLElement).dataset.marketMode as 'gift' | 'order';
        this.marketSelect = null;
        Sfx.click();
        this.renderPanel();
      });
    });

    root.querySelector('#skip-order-btn')?.addEventListener('click', () => {
      if (!this.account) return;
      const res = skipMarketOrder(this.account);
      if (!res.ok) {
        Sfx.error();
        this.toast(res.reason);
        return;
      }
      Sfx.ui();
      this.marketSelect = null;
      this.toast(`New order: ${res.order.label}!`);
      this.updateHudValues();
      this.renderPanel();
    });

    root.querySelectorAll('[data-market-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.marketSelect = (btn as HTMLElement).dataset.marketPick!;
        Sfx.click();
        this.renderPanel(true);
      });
    });

    root.querySelector('#sell-btn')?.addEventListener('click', () => {
      if (!this.account || !this.marketSelect) return;
      this.marketConfirmId = this.marketSelect;
      this.panel = 'confirm-gift';
      Sfx.click();
      this.renderPanel();
    });

    root.querySelector('#confirm-gift-yes')?.addEventListener('click', () => {
      if (!this.account || !this.marketConfirmId) return;
      const id = this.marketConfirmId;
      if (this.marketMode === 'order') {
        const result = fulfillOrder(this.account, id);
        if (!result.ok) {
          Sfx.error();
          this.toast(result.reason);
          this.panel = 'market';
          this.renderPanel();
          return;
        }
        this.game?.removeSquishy(id);
        this.game?.spawnCelebrate();
        Sfx.order();
        this.toast(`Order complete! +${result.coins}🪙 · +${result.materials} fluff 🎉`);
      } else {
        const result = sellSquishy(this.account, id);
        if (!result.ok) {
          Sfx.error();
          this.toast(result.reason);
          this.panel = 'market';
          this.renderPanel();
          return;
        }
        this.game?.removeSquishy(id);
        Sfx.sell();
        this.toast(`Sent to a happy new home! +${result.earned}🪙 · +1 fluff 💕`);
      }
      this.marketSelect = null;
      this.marketConfirmId = null;
      this.panel = 'market';
      this.updateHudValues();
      this.renderQuestCard();
      this.renderPanel();
    });

    // Upgrades
    root.querySelectorAll('[data-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const kind = (btn as HTMLElement).dataset.upgrade as
          | 'workshop'
          | 'pen'
          | 'pasture'
          | 'capacity';
        const result = upgradeFarm(this.account, kind);
        if (!result.ok) {
          Sfx.error();
          this.toast(result.reason);
          return;
        }
        Sfx.upgrade();
        this.game?.syncUpgrades();
        this.game?.spawnCelebrate();
        this.toast('Upgrade complete! Look around your farm! ✨');
        this.updateHudValues();
        this.renderPanel();
      });
    });

    // Bag Dress-Up, Hat Carry, and Profile Avatar actions
    root.querySelectorAll('[data-dress]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dressTarget = (btn as HTMLElement).dataset.dress!;
        this.dressReturnPanel = 'inventory';
        this.panel = 'dress';
        Sfx.click();
        this.renderPanel();
      });
    });

    root.querySelectorAll('[data-equip-acc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account || !this.dressTarget) return;
        const acc = (btn as HTMLElement).dataset.equipAcc as AccessoryId;
        const res = equipAccessory(this.account, this.dressTarget, acc);
        if (!res.ok) {
          Sfx.error();
          this.toast(res.reason);
          return;
        }
        this.game?.updateSquishyAccessory(this.dressTarget, acc);
        Sfx.stamp();
        this.renderPanel();
      });
    });

    root.querySelectorAll('[data-carry-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.carryId!;
        this.doToggleCarry(id);
        this.renderPanel(true);
      });
    });

    root.querySelectorAll('[data-set-avatar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const id = (btn as HTMLElement).dataset.setAvatar!;
        const sq = this.account.farm.squishies.find((s) => s.id === id);
        if (!sq) return;
        updateProfileAvatar(this.account, {
          species: sq.traits.species,
          color: sq.traits.color,
          pattern: sq.traits.pattern,
        });
        Sfx.stamp();
        this.toast(`🖼️ ${sq.name} is now your profile badge!`);
      });
    });

    // Farmer Wardrobe live recoloring
    root.querySelectorAll('[data-wardrobe-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const el = btn as HTMLElement;
        const key = el.dataset.wardrobeKey as keyof typeof DEFAULT_FARMER_STYLE;
        const val = el.dataset.wardrobeVal!;
        updateFarmerStyle(this.account, { [key]: val });
        this.game?.applyFarmerStyle(this.account.farmerStyle);
        Sfx.click();
        this.renderPanel(true);
      });
    });

    // Rename
    root.querySelectorAll('[data-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.renameTarget = (btn as HTMLElement).dataset.rename!;
        this.renameReturnPanel = 'inventory';
        this.panel = 'rename';
        Sfx.click();
        this.renderPanel();
      });
    });

    root.querySelector('#rename-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.account || !this.renameTarget) return;
      const input = root.querySelector('#rename-input') as HTMLInputElement;
      const clean = input.value.trim().slice(0, 16);
      if (renameSquishy(this.account, this.renameTarget, clean)) {
        this.game?.updateSquishyName(this.renameTarget, clean);
        Sfx.click();
        this.toast(`Renamed to ${clean}!`);
        this.panel = this.renameReturnPanel;
        this.renameTarget = null;
        this.renderPanel(true);
      } else {
        Sfx.error();
        this.toast('Pick a name (1–16 letters)');
        input.focus();
      }
    });

    // Pet & Favorite in Bag
    root.querySelectorAll('[data-pet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const id = (btn as HTMLElement).dataset.pet!;
        this.doPet(id);
        this.renderPanel(true);
      });
    });

    root.querySelectorAll('[data-fav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const id = (btn as HTMLElement).dataset.fav!;
        toggleFavorite(this.account, id);
        Sfx.click();
        this.renderPanel(true);
      });
    });

    // Album filters
    root.querySelectorAll('[data-album-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.albumFilter = (btn as HTMLElement).dataset.albumFilter as 'all' | 'found';
        Sfx.click();
        this.renderPanel();
      });
    });
    root.querySelectorAll('[data-album-species]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.albumSpecies = (btn as HTMLElement).dataset.albumSpecies as Species | 'all';
        Sfx.click();
        this.renderPanel();
      });
    });

    // Settings
    root.querySelector('#toggle-sound')?.addEventListener('click', () => {
      if (!this.account) return;
      const on = !(this.account.settings?.soundEnabled !== false);
      updateSettings(this.account, { soundEnabled: on });
      setSoundEnabled(on);
      if (on) Sfx.click();
      this.renderPanel();
    });

    root.querySelector('#toggle-music')?.addEventListener('click', () => {
      if (!this.account) return;
      const on = !(this.account.settings?.musicEnabled !== false);
      updateSettings(this.account, { musicEnabled: on });
      setMusicEnabled(on);
      if (on) startAmbientMusic();
      Sfx.click();
      this.renderPanel();
    });

    root.querySelector('#btn-export-save')?.addEventListener('click', () => {
      if (!this.account) return;
      this.game?.syncSquishyPositions();
      const json = exportAccountJson(this.account);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `squishy-farm-${this.account.username}.json`;
      a.click();
      URL.revokeObjectURL(url);
      Sfx.stamp();
      this.toast('💾 Save backup downloaded!');
    });

    root.querySelector('#import-save-input')?.addEventListener('change', async (e) => {
      if (!this.account) return;
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const text = await file.text();
      const res = importAccountJson(text, this.account.username);
      if (!res.ok) {
        Sfx.error();
        this.toast(res.error);
        return;
      }
      this.account = res.account;
      this.game?.setAccount(this.account, true);
      this.game?.syncUpgrades();
      this.game?.setWeather(this.account.farm.weather ?? 'sunny');
      this.game?.applyFarmerStyle(this.account.farmerStyle);
      Sfx.celebrate();
      this.toast('📂 Farm save restored!');
      this.updateHudValues();
      this.renderQuestCard();
      this.closePanel();
    });

    root.querySelector('#sound-volume')?.addEventListener('input', (e) => {
      if (!this.account) return;
      const v = Number((e.target as HTMLInputElement).value) / 100;
      setSoundVolume(v);
      updateSettings(this.account, { soundVolume: v });
      const label = root.querySelector('#sound-volume-val');
      if (label) label.textContent = `${Math.round(v * 100)}%`;
    });

    root.querySelector('#toggle-gfx')?.addEventListener('click', () => {
      if (!this.account || !this.game) return;
      const next = this.account.settings?.graphicsQuality === 'low' ? 'high' : 'low';
      updateSettings(this.account, { graphicsQuality: next });
      this.game.setQuality(next);
      Sfx.click();
      this.toast(next === 'low' ? 'Simple graphics on' : 'Pretty graphics on');
      this.renderPanel();
    });

    root.querySelectorAll('[data-touch-mode-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const mode = (btn as HTMLElement).dataset.touchModeBtn as TouchControlsMode;
        updateSettings(this.account, { showTouchControls: mode });
        const shell = this.root.querySelector('.game-shell');
        if (shell) shell.setAttribute('data-touch-mode', mode);
        Sfx.click();
        this.renderPanel();
      });
    });

    root.querySelector('#btn-show-guide')?.addEventListener('click', () => {
      if (!this.account) return;
      restoreQuests(this.account);
      updateSettings(this.account, { showGuide: true });
      this.lastQuestKey = '';
      this.renderQuestCard();
      Sfx.click();
      this.toast('Helper guide is back on! ✨');
    });

    // Safe Exit / Sleep confirmations
    root.querySelector('#confirm-exit-yes')?.addEventListener('click', () => {
      this.performLogout();
    });
    root.querySelector('#confirm-sleep-yes')?.addEventListener('click', () => {
      this.closePanel();
      this.doNextDay();
    });
  }

  // ─── Panel HTML ───────────────────────────────────────

  private htmlWorkshop(): string {
    const f = this.account!.farm;
    const cost = craftCost(f.workshopLevel);
    const freeFirst = f.totalCrafted === 0 && f.squishies.length === 0;
    const mixin = freeFirst ? 'none' : this.selectedMixin;
    const totalMats = cost.materials + mixinExtraMaterials(mixin);
    const check = freeFirst ? ({ ok: true } as const) : canCraft(f, mixin);
    return `
      <div class="modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="workshop-title">
          <header>
            <h2 id="workshop-title">🛠️ Workshop <span class="badge">Lv ${f.workshopLevel}</span></h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">Mix soft stuffing and a magic mix-in to shape a brand-new squishy friend!</p>
          <div class="cost-row">
            <span>${freeFirst ? '🎁 First squishy is FREE!' : `Cost: 🪙 ${cost.coins} · 🧵 ${totalMats}`}</span>
            <span>You have: 🪙 ${f.coins} · 🧵 ${f.materials}</span>
          </div>
          ${
            freeFirst
              ? ''
              : `<div class="mixin-section">
                  <div class="mixin-heading">✨ Pick a Magic Mix-In</div>
                  <div class="mixin-grid" role="group" aria-label="Crafting mix-ins">
                    ${CRAFT_MIXINS.map(
                      (m) => `
                        <button type="button" class="mixin-card ${mixin === m.id ? 'active' : ''}" data-mixin="${m.id}" aria-pressed="${mixin === m.id}">
                          <span class="mixin-emoji">${m.emoji}</span>
                          <strong>${escapeHtml(m.label)}</strong>
                          <span class="mixin-hint">${escapeHtml(m.hint)}</span>
                          <span class="mixin-cost">${m.extraMaterials ? `+${m.extraMaterials} 🧵` : 'Free'}</span>
                        </button>`,
                    ).join('')}
                  </div>
                </div>`
          }
          <div class="feature-box">
            <p>Higher workshop level = better chance of <strong>rainbow</strong>, <strong>sparkle</strong>, <strong>hearts</strong>, and <strong>ultra-soft</strong> squishies!</p>
          </div>
          ${!check.ok ? `<p class="inline-reason">⚠️ ${escapeHtml(check.reason)}</p>` : ''}
          <div class="modal-actions">
            <button type="button" class="btn primary big" id="craft-btn" ${check.ok ? '' : 'disabled'}>
              ${freeFirst ? 'Shape my first friend!' : check.ok ? 'Shape squishy dough! ✨' : escapeHtml(check.reason)}
            </button>
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlBreeding(): string {
    const f = this.account!.farm;
    const cost = breedCost(f.penLevel);
    const [a, b] = this.breedSelect;
    const sa = f.squishies.find((s) => s.id === a);
    const sb = f.squishies.find((s) => s.id === b);
    const needMore = f.squishies.length < 2;
    const check = sa && sb ? canBreed(f, sa.id, sb.id) : null;

    let preview = '';
    if (sa && sb) {
      const maybeColor =
        sa.traits.color === sb.traits.color
          ? COLOR_LABEL[sa.traits.color]
          : `${COLOR_LABEL[sa.traits.color]} or ${COLOR_LABEL[sb.traits.color]}`;
      const maybeSpecies =
        sa.traits.species === sb.traits.species
          ? SPECIES_LABEL[sa.traits.species]
          : `${SPECIES_LABEL[sa.traits.species]} or ${SPECIES_LABEL[sb.traits.species]}`;
      preview = `<div class="feature-box"><p>✨ Baby might be <strong>${escapeHtml(maybeColor)}</strong> · <strong>${escapeHtml(maybeSpecies)}</strong> — plus rare surprises!</p></div>`;
    }

    const slotHtml = (sq: Squishy | undefined, placeholder: string) =>
      sq
        ? `<div class="breed-slot filled">
            <img src="${getColoredSquishyDataUrl(sq.traits.species, sq.traits.color, sq.traits.pattern)}" alt="${escapeHtml(sq.name)}" />
            <span class="breed-slot-label">${escapeHtml(sq.name)}</span>
          </div>`
        : `<div class="breed-slot">
            <span style="font-size:1.3rem;opacity:0.5">＋</span>
            <span class="breed-slot-label">${escapeHtml(placeholder)}</span>
          </div>`;

    return `
      <div class="modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="breeding-title">
          <header>
            <h2 id="breeding-title">💕 Breeding Pen <span class="badge">Lv ${f.penLevel}</span></h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">Pick two happy parents. Pen Lv ${f.penLevel} boosts rare &amp; ultra-soft baby odds!</p>
          <div class="breed-slots" aria-label="Selected parents preview">
            ${slotHtml(sa, 'Parent 1')}
            <span class="breed-op" aria-hidden="true">+</span>
            ${slotHtml(sb, 'Parent 2')}
            <span class="breed-op" aria-hidden="true">=</span>
            <div class="breed-slot mystery">
              <span style="font-size:1.6rem" aria-hidden="true">🥚</span>
              <span class="breed-slot-label">Surprise!</span>
            </div>
          </div>
          <div class="cost-row">
            <span>Breed cost: 🪙 ${cost}</span>
            <span>You have: 🪙 ${f.coins} · ${f.squishies.length}/${f.maxSquishies} friends</span>
          </div>
          ${preview}
          ${
            needMore
              ? `<div class="empty-state">
                  <img src="${getColoredSquishyDataUrl('bunny', 'lavender', 'hearts')}" alt="" />
                  <p>Craft ${f.squishies.length === 0 ? 'two' : '1 more'} friend at the Workshop to hatch babies!</p>
                  <button type="button" class="btn primary" data-goto-panel="workshop">🛠️ Go to Workshop</button>
                </div>`
              : `<div class="squish-grid">
                  ${f.squishies
                    .map((s) =>
                      this.cardHtml(s, {
                        selected: s.id === a || s.id === b,
                        pickAttr: 'data-breed-pick',
                        extra:
                          s.happiness < 35
                            ? `<div class="breed-cheer-wrap"><button type="button" class="btn tiny" data-breed-pet="${escapeHtml(s.id)}">💕 Cheer up!</button></div>`
                            : undefined,
                      }),
                    )
                    .join('')}
                </div>`
          }
          ${check && !check.ok ? `<p class="inline-reason">⚠️ ${escapeHtml(check.reason)}</p>` : ''}
          <div class="modal-actions">
            <button type="button" class="btn primary big" id="breed-btn" ${check?.ok ? '' : 'disabled'}>
              ${!check ? 'Pick 2 friends' : check.ok ? 'Hatch baby!' : escapeHtml(check.reason)}
            </button>
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlMarket(): string {
    const f = this.account!.farm;
    const order = ensureMarketOrder(this.account!);
    const selected = f.squishies.find((s) => s.id === this.marketSelect);
    const value = selected ? sellValue(selected.traits, selected.generation) : 0;
    const orderOk = selected ? orderMatches(order, selected) : false;
    const lastOne = f.squishies.length <= 1;
    const skipUsed = f.lastOrderSkipDay === f.day;

    const canSubmit =
      Boolean(selected) &&
      !selected?.favorite &&
      !lastOne &&
      (this.marketMode === 'gift' || orderOk);

    return `
      <div class="modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="market-title">
          <header>
            <h2 id="market-title">🎁 Gift Stall</h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">Send extras to loving homes for coins &amp; fluff. Rare &amp; higher-gen friends earn extra coins!</p>
          <div class="tabs market-tabs" role="tablist" aria-label="Gift stall modes">
            <button type="button" class="tab ${this.marketMode === 'gift' ? 'active' : ''}" role="tab" aria-selected="${this.marketMode === 'gift'}" data-market-mode="gift">New home</button>
            <button type="button" class="tab ${this.marketMode === 'order' ? 'active' : ''}" role="tab" aria-selected="${this.marketMode === 'order'}" data-market-mode="order">Today's order</button>
          </div>
          ${
            this.marketMode === 'order'
              ? `<div class="feature-box order-box">
                  <div class="order-details">
                    <p><strong>Looking for:</strong> ${escapeHtml(order.label)}</p>
                    <p>Reward: 🪙 ${order.rewardCoins} · 🧵 ${order.rewardMaterials}</p>
                  </div>
                  <button type="button" class="btn tiny" id="skip-order-btn" ${skipUsed ? 'disabled' : ''}>
                    ${skipUsed ? 'Skip used today' : '🔄 Free Skip'}
                  </button>
                </div>`
              : ''
          }
          ${
            f.squishies.length === 0
              ? this.emptyFarmHtml()
              : `<div class="squish-grid">
                  ${f.squishies
                    .map((s) => {
                      const locked = Boolean(s.favorite);
                      const match = this.marketMode === 'order' ? orderMatches(order, s) : true;
                      const cardDisabled = locked || lastOne || (this.marketMode === 'order' && !match);
                      const extra = locked
                        ? `<div class="card-lock-note">⭐ Favorite — unlock in Bag</div>`
                        : lastOne
                          ? `<div class="card-lock-note">Keep 1 friend on the farm!</div>`
                          : this.marketMode === 'order'
                            ? `<div class="price">${match ? `✅ Matches! (+${order.rewardCoins}🪙)` : 'Not a match'}</div>`
                            : `<div class="price">🪙 ${sellValue(s.traits, s.generation)} + 1 fluff</div>`;
                      return this.cardHtml(s, {
                        selected: s.id === this.marketSelect,
                        pickAttr: cardDisabled ? undefined : 'data-market-pick',
                        disabled: cardDisabled,
                        extra,
                      });
                    })
                    .join('')}
                </div>`
          }
          <div class="modal-actions">
            <button type="button" class="btn primary big" id="sell-btn" ${canSubmit ? '' : 'disabled'}>
              ${
                lastOne && f.squishies.length > 0
                  ? 'Keep 1 friend!'
                  : this.marketMode === 'order'
                    ? selected && orderOk
                      ? `Fill order (+${order.rewardCoins}🪙)`
                      : 'Pick a matching friend'
                    : selected && !selected.favorite
                      ? `Send home (+${value}🪙)`
                      : 'Pick a friend'
              }
            </button>
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlConfirmGift(): string {
    const f = this.account!.farm;
    const s = f.squishies.find((x) => x.id === this.marketConfirmId);
    if (!s) return this.htmlMarket();
    const order = ensureMarketOrder(this.account!);
    const rarity = rarityLabel(s.traits);
    const stars = rarityStars(s.traits);
    const isSpecial = rarity === 'Rare' || rarity === 'Legendary';
    const rewardText =
      this.marketMode === 'order'
        ? `🪙 ${order.rewardCoins} coins and 🧵 ${order.rewardMaterials} fluff`
        : `🪙 ${sellValue(s.traits, s.generation)} coins and 🧵 1 fluff`;

    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="gift-confirm-title">
          <header>
            <h2 id="gift-confirm-title">${isSpecial ? '✨ Special friend!' : '🎁 Say goodbye?'}</h2>
            <button type="button" class="icon-btn" data-goto-panel="market" aria-label="Back">×</button>
          </header>
          <div class="confirm-preview">
            <img src="${getColoredSquishyDataUrl(s.traits.species, s.traits.color, s.traits.pattern)}" alt="${escapeHtml(s.name)}" />
            <div>
              <div style="font-family:var(--font-display);font-weight:800;font-size:1.15rem">${escapeHtml(s.name)}</div>
              <div class="muted">${escapeHtml(COLOR_LABEL[s.traits.color])} ${escapeHtml(SPECIES_LABEL[s.traits.species])} · Gen ${s.generation}</div>
              <div class="rarity rarity-${rarity.toLowerCase()}">${escapeHtml(rarity)} ${escapeHtml(stars)}</div>
            </div>
          </div>
          <p class="modal-lead">
            ${isSpecial ? `<strong>${escapeHtml(s.name)}</strong> is <strong>${escapeHtml(rarity)}</strong>! ` : ''}Send ${escapeHtml(s.name)} to a loving new home for <strong>${rewardText}</strong>?
          </p>
          <div class="modal-actions">
            <button type="button" class="btn primary big" id="confirm-gift-yes">Send home 🎁</button>
            <button type="button" class="btn" data-goto-panel="market">Keep friend</button>
          </div>
        </div>
      </div>`;
  }

  private htmlInventory(): string {
    const f = this.account!.farm;
    return `
      <div class="modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="bag-title">
          <header>
            <h2 id="bag-title">🫧 Your Squishies <span class="badge">${f.squishies.length}/${f.maxSquishies}</span></h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">
            Crafted ${f.totalCrafted} · Bred ${f.totalBred} · Gifted ${f.totalSold}
          </p>
          <div class="squish-grid">
            ${
              f.squishies.length
                ? f.squishies
                    .map((s) => {
                      const isCarried = f.carriedSquishyId === s.id;
                      return this.cardHtml(s, {
                        actions: `
                          <button type="button" class="btn tiny" data-pet="${escapeHtml(s.id)}">💕 Pet</button>
                          <button type="button" class="btn tiny" data-dress="${escapeHtml(s.id)}">🎀 Dress</button>
                          <button type="button" class="btn tiny" data-carry-id="${escapeHtml(s.id)}">${isCarried ? '⬇️ Down' : '👒 Ride'}</button>
                          <button type="button" class="btn tiny" data-rename="${escapeHtml(s.id)}">✏️ Name</button>
                          <button type="button" class="btn tiny" data-fav="${escapeHtml(s.id)}" aria-pressed="${Boolean(s.favorite)}">${s.favorite ? '⭐ Saved' : '☆ Save'}</button>
                          <button type="button" class="btn tiny" data-set-avatar="${escapeHtml(s.id)}" title="Use on login screen">🖼️</button>
                        `,
                      });
                    })
                    .join('')
                : this.emptyFarmHtml()
            }
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlRename(): string {
    const s = this.account!.farm.squishies.find((x) => x.id === this.renameTarget);
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="rename-title">
          <header>
            <h2 id="rename-title">✏️ Rename friend</h2>
            <button type="button" class="icon-btn" data-goto-panel="${escapeHtml(this.renameReturnPanel ?? 'inventory')}" aria-label="Cancel">×</button>
          </header>
          <p class="modal-lead">Give ${escapeHtml(s?.name ?? 'your friend')} a fun new name!</p>
          <form id="rename-form">
            <label class="rename-label">
              <span>Name</span>
              <input id="rename-input" data-autofocus maxlength="16" value="${escapeHtml(s?.name ?? '')}" required />
            </label>
            <div class="modal-actions">
              <button type="submit" class="btn primary big">Save name</button>
              <button type="button" class="btn" data-goto-panel="${escapeHtml(this.renameReturnPanel ?? 'inventory')}">Cancel</button>
            </div>
          </form>
        </div>
      </div>`;
  }

  private htmlHatch(): string {
    const data = this.revealData;
    if (!data) return '';
    const isEgg = data.kind === 'breed';
    const remaining = Math.max(1, 3 - this.hatchTaps);
    const icons = isEgg ? ['🥚', '🥚', '🐣'] : ['🥟', '🍡', '✨'];
    const emoji = icons[Math.min(this.hatchTaps, 2)]!;
    const heading = isEgg ? '🥚 A mysterious egg appeared!' : '🥣 Magic dough is rising!';
    const prompt = isEgg
      ? `Tap the egg ${remaining} more time${remaining === 1 ? '' : 's'} to hatch!`
      : `Squish the dough ${remaining} more time${remaining === 1 ? '' : 's'} to shape!`;
    return `
      <div class="modal-backdrop">
        <div class="modal reveal-modal" role="dialog" aria-modal="true" aria-labelledby="hatch-title">
          <header>
            <h2 id="hatch-title">${heading}</h2>
          </header>
          <div class="hatch-stage">
            <button type="button" class="hatch-orb tap-${this.hatchTaps}" id="hatch-tap-btn" data-autofocus aria-label="${escapeHtml(prompt)}">
              <span class="hatch-emoji">${emoji}</span>
              ${this.hatchTaps >= 1 ? '<span class="hatch-crack c1">✨</span>' : ''}
              ${this.hatchTaps >= 2 ? '<span class="hatch-crack c2">🌟</span>' : ''}
            </button>
          </div>
          <p class="modal-lead" style="font-size:1.05rem;font-weight:800">${escapeHtml(prompt)}</p>
          <div class="hatch-dots" aria-hidden="true">
            ${[0, 1, 2].map((i) => `<span class="hatch-dot ${i < this.hatchTaps ? 'filled' : ''}"></span>`).join('')}
          </div>
        </div>
      </div>`;
  }

  private htmlDress(): string {
    if (!this.account || !this.dressTarget) return '';
    const s = this.account.farm.squishies.find((x) => x.id === this.dressTarget);
    if (!s) return '';
    const cur: AccessoryId = s.accessory ?? 'none';
    const foundStamps = ensureCollection(this.account).length;
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="dress-title">
          <header>
            <h2 id="dress-title">🎀 Dress Up ${escapeHtml(s.name)}</h2>
            <button type="button" class="icon-btn" data-goto-panel="${escapeHtml(this.dressReturnPanel ?? 'inventory')}" aria-label="Back">×</button>
          </header>
          <div class="dress-preview">
            <img src="${getColoredSquishyDataUrl(s.traits.species, s.traits.color, s.traits.pattern, cur)}" alt="${escapeHtml(s.name)}" />
            <div>
              <div style="font-family:var(--font-display);font-weight:800;font-size:1.1rem">${escapeHtml(s.name)}</div>
              <div class="muted">Unlock more accessories by filling your Album (${foundStamps} stamps)!</div>
            </div>
          </div>
          <div class="acc-grid">
            ${ACCESSORIES.map((acc) => {
              const unlocked = isAccessoryUnlocked(this.account!, acc.id);
              const active = cur === acc.id;
              return `
                <button type="button" class="acc-card ${active ? 'active' : ''} ${unlocked ? '' : 'locked'}" data-equip-acc="${acc.id}" ${unlocked ? '' : 'disabled'}>
                  <span class="acc-emoji">${acc.emoji}</span>
                  <strong>${escapeHtml(acc.label)}</strong>
                  <span class="muted">${unlocked ? (active ? 'Wearing ✓' : 'Wear') : `🔒 ${acc.unlockStamps} stamps`}</span>
                </button>`;
            }).join('')}
          </div>
          <div class="modal-actions">
            <button type="button" class="btn primary" data-goto-panel="${escapeHtml(this.dressReturnPanel ?? 'inventory')}">Done! ✨</button>
          </div>
        </div>
      </div>`;
  }

  private htmlWardrobe(): string {
    if (!this.account) return '';
    const style = this.account.farmerStyle ?? DEFAULT_FARMER_STYLE;
    const rows: {
      key: keyof typeof DEFAULT_FARMER_STYLE;
      label: string;
      palette: readonly { label: string; hex: string }[];
    }[] = [
      { key: 'hairColor', label: '💇 Hair color', palette: FARMER_PALETTES.hair },
      { key: 'overallColor', label: '👗 Overalls', palette: FARMER_PALETTES.overall },
      { key: 'blouseColor', label: '👚 Shirt', palette: FARMER_PALETTES.blouse },
      { key: 'hatColor', label: '👒 Straw hat', palette: FARMER_PALETTES.hat },
      { key: 'bowColor', label: '🎀 Hat ribbon', palette: FARMER_PALETTES.bow },
    ];
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="wardrobe-title">
          <header>
            <h2 id="wardrobe-title">👩‍🌾 Farmer Wardrobe</h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">Pick your favorite outfit colors — your farmer updates live on the farm!</p>
          <div class="upgrade-list">
            ${rows
              .map(
                (r) => `
                  <div class="wardrobe-row">
                    <strong>${r.label}</strong>
                    <div class="swatch-row">
                      ${r.palette
                        .map(
                          (sw) => `
                            <button
                              type="button"
                              class="swatch-btn ${style[r.key].toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}"
                              style="background:${sw.hex}"
                              title="${escapeHtml(sw.label)}"
                              aria-label="${escapeHtml(r.label)}: ${escapeHtml(sw.label)}"
                              data-wardrobe-key="${r.key}"
                              data-wardrobe-val="${sw.hex}"
                            ></button>`,
                        )
                        .join('')}
                    </div>
                  </div>`,
              )
              .join('')}
          </div>
          <div class="modal-actions">
            <button type="button" class="btn primary big" data-close>Looks great! ✨</button>
          </div>
        </div>
      </div>`;
  }

  private htmlReveal(): string {
    const data = this.revealData;
    if (!data || !this.account) return '';
    const s =
      this.account.farm.squishies.find((x) => x.id === data.squishy.id) ?? data.squishy;
    const t = s.traits;
    const rarity = rarityLabel(t);
    const stars = rarityStars(t);
    const title = data.kind === 'breed' ? '🐣 A baby hatched!' : '✨ Brand new friend!';

    return `
      <div class="modal-backdrop">
        <div class="modal reveal-modal" role="dialog" aria-modal="true" aria-labelledby="reveal-title">
          <header>
            <h2 id="reveal-title">${title}</h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <div class="reveal-stage">
            <span class="reveal-sparkle s1" aria-hidden="true">✨</span>
            <span class="reveal-sparkle s2" aria-hidden="true">🌟</span>
            <span class="reveal-sparkle s3" aria-hidden="true">💖</span>
            <span class="reveal-sparkle s4" aria-hidden="true">✨</span>
            <img class="reveal-portrait" src="${getColoredSquishyDataUrl(t.species, t.color, t.pattern, s.accessory ?? 'none')}" alt="${escapeHtml(s.name)}" />
          </div>
          <h3 class="reveal-name">${escapeHtml(s.name)}</h3>
          <div class="reveal-traits">
            ${escapeHtml(COLOR_LABEL[t.color])} ${escapeHtml(SPECIES_LABEL[t.species])} · ${escapeHtml(PATTERN_LABEL[t.pattern])} · ${escapeHtml(t.size)} · ${escapeHtml(t.softness)}
          </div>
          <div class="reveal-badges">
            <span class="rarity rarity-${rarity.toLowerCase()}">${escapeHtml(rarity)} ${escapeHtml(stars)}</span>
            <span class="badge">Gen ${s.generation}</span>
            ${data.newStamp ? `<span class="badge new-stamp">📖 NEW STAMP!</span>` : ''}
            ${
              data.questRewards
                ? `<span class="reward-pill">🎯 Goal bonus: +${data.questRewards.coins}🪙 +${data.questRewards.materials} fluff</span>`
                : ''
            }
            ${
              data.milestones
                ? data.milestones
                    .map(
                      (m) =>
                        `<span class="reward-pill">🏆 ${escapeHtml(m.label)}: +${m.coins}🪙 +${m.materials} fluff</span>`,
                    )
                    .join('')
                : ''
            }
          </div>
          <div class="modal-actions reveal-actions">
            <button type="button" class="btn tiny" id="reveal-pet">💕 Pet</button>
            <button type="button" class="btn tiny" id="reveal-dress">🎀 Dress</button>
            <button type="button" class="btn tiny" id="reveal-rename">✏️ Rename</button>
            <button type="button" class="btn tiny" id="reveal-fav" aria-pressed="${Boolean(s.favorite)}">${s.favorite ? '⭐ Saved' : '☆ Favorite'}</button>
            <button type="button" class="btn primary big" data-close>Yay! 🎉</button>
          </div>
        </div>
      </div>`;
  }

  private htmlCollection(): string {
    const stats = collectionStats(this.account!);
    const stampSet = new Set(ensureCollection(this.account!));
    const nextMilestone = ALBUM_MILESTONES.find((m) => stats.found < m.count);

    const visibleSpecies =
      this.albumSpecies === 'all' ? SPECIES_LIST : [this.albumSpecies];

    const sectionsHtml = visibleSpecies
      .map((sp) => {
        const cards: string[] = [];
        let foundInSpecies = 0;
        const totalInSpecies = COLOR_LIST.length * PATTERN_LIST.length;

        for (const col of COLOR_LIST) {
          for (const pat of PATTERN_LIST) {
            const key = `${sp}|${col}|${pat}`;
            const unlocked = stampSet.has(key);
            if (unlocked) foundInSpecies++;
            if (this.albumFilter === 'found' && !unlocked) continue;

            if (unlocked) {
              cards.push(`
                <div class="stamp-card">
                  <img src="${getColoredSquishyDataUrl(sp, col, pat)}" alt="${escapeHtml(COLOR_LABEL[col])} ${escapeHtml(PATTERN_LABEL[pat])} ${escapeHtml(SPECIES_LABEL[sp])}" loading="lazy" />
                  <div class="stamp-meta">${escapeHtml(COLOR_LABEL[col])}</div>
                  <div class="stamp-pat">${escapeHtml(PATTERN_LABEL[pat])}</div>
                </div>
              `);
            } else {
              cards.push(`
                <div class="stamp-card locked" aria-label="Undiscovered ${escapeHtml(COLOR_LABEL[col])} ${escapeHtml(PATTERN_LABEL[pat])} ${escapeHtml(SPECIES_LABEL[sp])}">
                  <div class="stamp-locked-icon" aria-hidden="true">?</div>
                  <div class="stamp-meta">${escapeHtml(COLOR_LABEL[col])}</div>
                  <div class="stamp-pat">${escapeHtml(PATTERN_LABEL[pat])}</div>
                </div>
              `);
            }
          }
        }

        if (this.albumFilter === 'found' && foundInSpecies === 0) return '';

        const mastery = speciesMastery(this.account!, sp);
        const medalBadge = mastery.medalEmoji
          ? `<span class="badge">${mastery.medalEmoji} ${mastery.medalLabel}</span>`
          : `<span class="muted" style="font-size:0.75rem">Next medal: ${mastery.nextTarget}</span>`;

        return `
          <div class="album-section">
            <div class="album-section-head">
              <span>${SPECIES_EMOJI[sp]} ${escapeHtml(SPECIES_LABEL[sp])} ${medalBadge}</span>
              <span class="muted">${foundInSpecies}/${totalInSpecies}</span>
            </div>
            <div class="stamp-grid">${cards.join('')}</div>
          </div>
        `;
      })
      .filter(Boolean)
      .join('');

    return `
      <div class="modal-backdrop">
        <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="album-title">
          <header>
            <h2 id="album-title">📖 Squishy Album <span class="badge">${stats.percent}%</span></h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">
            Stamps collected: <strong>${stats.found} / ${stats.total}</strong> (${stats.percent}%)
          </p>
          <div class="quest-bar album-bar"><div class="quest-fill" style="width:${Math.min(100, stats.percent)}%"></div></div>
          ${
            nextMilestone
              ? `<div class="milestone-pill">🏆 Next reward at ${nextMilestone.count} stamps: <strong>${escapeHtml(nextMilestone.label)}</strong> (+${nextMilestone.coins}🪙 · +${nextMilestone.materials} fluff)</div>`
              : `<div class="milestone-pill">🏆 All album milestones unlocked!</div>`
          }
          <div class="album-filter-row" role="group" aria-label="Filter stamps">
            <button type="button" class="filter-chip ${this.albumFilter === 'all' ? 'active' : ''}" aria-pressed="${this.albumFilter === 'all'}" data-album-filter="all">All</button>
            <button type="button" class="filter-chip ${this.albumFilter === 'found' ? 'active' : ''}" aria-pressed="${this.albumFilter === 'found'}" data-album-filter="found">Found (${stats.found})</button>
            <button type="button" class="filter-chip ${this.albumSpecies === 'all' ? 'active' : ''}" aria-pressed="${this.albumSpecies === 'all'}" data-album-species="all">All species</button>
            ${SPECIES_LIST.map(
              (sp) =>
                `<button type="button" class="filter-chip ${this.albumSpecies === sp ? 'active' : ''}" aria-pressed="${this.albumSpecies === sp}" data-album-species="${sp}">${SPECIES_EMOJI[sp]} ${escapeHtml(SPECIES_LABEL[sp])}</button>`,
            ).join('')}
          </div>
          <div class="album-scroll">
            ${
              sectionsHtml ||
              `<div class="empty-state">
                <img src="${getColoredSquishyDataUrl('star', 'lemon', 'sparkle')}" alt="" />
                <p>No stamps found in this filter yet — craft or hatch a friend!</p>
                <button type="button" class="btn primary" data-goto-panel="workshop">🛠️ Go to Workshop</button>
              </div>`
            }
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlSettings(): string {
    const s = this.account!.settings;
    const soundOn = s?.soundEnabled !== false;
    const musicOn = s?.musicEnabled !== false;
    const volPct = Math.round((s?.soundVolume ?? getSoundVolume()) * 100);
    const gfx = s?.graphicsQuality ?? 'high';
    const touchMode: TouchControlsMode = s?.showTouchControls ?? 'auto';
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <header>
            <h2 id="settings-title">⚙️ Settings</h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <div class="upgrade-list">
            <div class="upgrade-row">
              <div>
                <strong>🔊 Sound Effects</strong>
                <div class="muted">${soundOn ? 'On' : 'Muted'}</div>
              </div>
              <button type="button" class="btn primary" id="toggle-sound" aria-pressed="${soundOn}">${soundOn ? 'Turn off' : 'Turn on'}</button>
              <div class="volume-row">
                <span class="muted">Volume</span>
                <input id="sound-volume" class="volume-slider" type="range" min="0" max="100" value="${volPct}" aria-label="Sound volume" />
                <strong id="sound-volume-val" style="min-width:40px;text-align:right">${volPct}%</strong>
              </div>
            </div>
            <div class="upgrade-row">
              <div>
                <strong>🎵 Cozy Music &amp; Nature</strong>
                <div class="muted">${musicOn ? 'Gentle kalimba + birds' : 'Off'}</div>
              </div>
              <button type="button" class="btn primary" id="toggle-music" aria-pressed="${musicOn}">${musicOn ? 'Turn off' : 'Turn on'}</button>
            </div>
            <div class="upgrade-row">
              <div>
                <strong>🎨 Graphics</strong>
                <div class="muted">${gfx === 'high' ? 'Pretty (bloom + shadows)' : 'Simple (faster)'}</div>
              </div>
              <button type="button" class="btn primary" id="toggle-gfx">Use ${gfx === 'high' ? 'simple' : 'pretty'}</button>
            </div>
            <div class="upgrade-row">
              <div>
                <strong>🕹️ Touch controls</strong>
                <div class="muted">Auto hides on mouse desktops</div>
              </div>
              <div class="seg-row" role="group" aria-label="Touch controls visibility">
                ${(['auto', 'on', 'off'] as const)
                  .map(
                    (m) =>
                      `<button type="button" class="seg-btn ${touchMode === m ? 'active' : ''}" aria-pressed="${touchMode === m}" data-touch-mode-btn="${m}">${m === 'auto' ? 'Auto' : m === 'on' ? 'On' : 'Off'}</button>`,
                  )
                  .join('')}
              </div>
            </div>
            <div class="upgrade-row">
              <div>
                <strong>🎯 Helper guide</strong>
                <div class="muted">Bring back starter steps &amp; daily goals</div>
              </div>
              <button type="button" class="btn" id="btn-show-guide">Show guide</button>
            </div>
            <div class="upgrade-row">
              <div>
                <strong>💾 Family Save Backup</strong>
                <div class="muted">Keep a backup file safe on this computer</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="btn tiny" id="btn-export-save">⬇️ Backup</button>
                <label class="btn tiny" style="cursor:pointer">
                  ⬆️ Restore
                  <input id="import-save-input" type="file" accept="application/json,.json" hidden />
                </label>
              </div>
            </div>
          </div>
          <div class="feature-box">
            <p>Progress autosaves on this device every few seconds.</p>
            <p>Profile: <strong>${escapeHtml(this.account!.displayName)}</strong>${this.account!.isGuest ? ' (quick play)' : ''}</p>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlUpgrades(): string {
    const f = this.account!.farm;
    const rows: { kind: 'workshop' | 'pen' | 'pasture' | 'capacity'; label: string; level: string }[] = [
      { kind: 'workshop', label: '🛠️ Workshop', level: `Lv ${f.workshopLevel}` },
      { kind: 'pen', label: '💕 Breeding Pen', level: `Lv ${f.penLevel}` },
      { kind: 'pasture', label: '🌿 Pasture', level: `Lv ${f.pastureLevel}` },
      { kind: 'capacity', label: '🏠 Farm capacity', level: `${f.maxSquishies} max` },
    ];
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="upgrades-title">
          <header>
            <h2 id="upgrades-title">⭐ Farm Upgrades</h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">Spend coins to grow your farm. Balance: 🪙 <strong>${f.coins}</strong></p>
          <div class="upgrade-list">
            ${rows
              .map((r) => {
                const cost = upgradeCost(f, r.kind);
                const canAfford = cost !== null && f.coins >= cost;
                return `
                  <div class="upgrade-row">
                    <div>
                      <strong>${r.label}</strong>
                      <div class="muted">${r.level}</div>
                    </div>
                    ${
                      cost === null
                        ? `<span class="badge">MAX</span>`
                        : `<button type="button" class="btn primary" data-upgrade="${r.kind}" ${canAfford ? '' : 'disabled'}>
                            ${canAfford ? `Upgrade 🪙 ${cost}` : `Need ${cost} 🪙`}
                          </button>`
                    }
                  </div>`;
              })
              .join('')}
          </div>
          <div class="modal-actions">
            <button type="button" class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlConfirmExit(): string {
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="exit-title">
          <header>
            <h2 id="exit-title">👋 Leave the farm?</h2>
            <button type="button" class="icon-btn" data-close aria-label="Stay">×</button>
          </header>
          <p class="modal-lead">Your squishy friends are automatically saved! Come back anytime.</p>
          <div class="modal-actions">
            <button type="button" class="btn primary big" data-close>Stay &amp; play</button>
            <button type="button" class="btn danger-solid" id="confirm-exit-yes">Exit</button>
          </div>
        </div>
      </div>`;
  }

  private htmlConfirmSleep(): string {
    const f = this.account!.farm;
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="sleep-title">
          <header>
            <h2 id="sleep-title">😴 Sleep until morning?</h2>
            <button type="button" class="icon-btn" data-close aria-label="Stay awake">×</button>
          </header>
          <p class="modal-lead">
            Start <strong>Day ${f.day + 1}</strong> with fresh pasture fluff (+${f.pastureLevel} or more!) and brand-new Daily Goals.
          </p>
          <div class="modal-actions">
            <button type="button" class="btn primary big" id="confirm-sleep-yes">Goodnight! 🌙</button>
            <button type="button" class="btn" data-close>Stay awake</button>
          </div>
        </div>
      </div>`;
  }

  private htmlHelp(): string {
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
          <header>
            <h2 id="help-title">❓ How to play</h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <ul class="help-list">
            <li><strong>Walk:</strong> <kbd>W A S D</kbd>, touch stick, tap the grass, or click a compass direction!</li>
            <li><strong>Pop fluff puffs:</strong> walk through or tap glowing cotton puffs in the meadow for free fluff!</li>
            <li><strong>Play:</strong> <kbd>V</kbd> whistle to call squishies · <kbd>T</kbd> toss treats · kick the beach ball!</li>
            <li><strong>Dress up:</strong> tap your farmer name to change outfits, or Dress Up &amp; Hat-Ride friends in your Bag!</li>
            <li><strong>Photo Mode 📸:</strong> hide menus and save a Squishy Farm postcard!</li>
            <li><kbd>F</kbd> interact · <kbd>P</kbd> pet · <kbd>I</kbd> bag · <kbd>C</kbd> album · <kbd>U</kbd> upgrades · <kbd>N</kbd> sleep</li>
          </ul>
          <div class="feature-box">
            <p><strong>Goal:</strong> Craft and hatch rare rainbow, sparkle, and ultra-soft friends to fill your sticker album!</p>
            <p>Complete Gift Stall orders &amp; Daily Goals for extra coins and fluff.</p>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn primary" data-close>Got it!</button>
          </div>
        </div>
      </div>`;
  }

  private emptyFarmHtml(): string {
    return `
      <div class="empty-state">
        <img src="${getColoredSquishyDataUrl('blob', 'pink', 'hearts')}" alt="" />
        <p>No squishies yet — your first friend is FREE at the Workshop!</p>
        <button type="button" class="btn primary" data-goto-panel="workshop">🛠️ Go to Workshop</button>
      </div>
    `;
  }

  private cardHtml(
    s: Squishy,
    opts: {
      selected?: boolean;
      pickAttr?: string;
      disabled?: boolean;
      extra?: string;
      actions?: string;
    } = {},
  ): string {
    const t = s.traits;
    const rarity = rarityLabel(t);
    const stars = rarityStars(t);
    const pick = opts.pickAttr && !opts.disabled ? `${opts.pickAttr}="${escapeHtml(s.id)}"` : '';
    const tag = opts.actions ? 'div' : 'button';
    const typeAttr = opts.actions ? '' : 'type="button"';
    const disabledAttr = !opts.actions && opts.disabled ? 'disabled' : '';
    const happyFace = s.happiness >= 80 ? '🥰' : s.happiness >= 45 ? '😊' : '🥺';
    const portrait = getColoredSquishyDataUrl(t.species, t.color, t.pattern, s.accessory ?? 'none');

    return `
      <${tag} ${typeAttr} ${disabledAttr} class="squish-card ${opts.selected ? 'selected' : ''} ${s.favorite ? 'favorited' : ''}" ${pick}>
        <div class="squish-avatar">
          <img src="${portrait}" alt="${escapeHtml(SPECIES_LABEL[t.species])}" />
          ${opts.selected ? '<span class="selected-badge">✓ Picked</span>' : ''}
          ${s.favorite ? '<span class="fav-badge" aria-label="Favorite">⭐</span>' : ''}
        </div>
        <div class="squish-info">
          <div class="name">${escapeHtml(s.name)}</div>
          <div class="meta">${escapeHtml(SPECIES_LABEL[t.species])} · ${escapeHtml(COLOR_LABEL[t.color])} · Gen ${s.generation}</div>
          <div class="traits">${escapeHtml(t.size)} · ${escapeHtml(PATTERN_LABEL[t.pattern] ?? t.pattern)} · ${escapeHtml(t.softness)}</div>
          <div class="rarity rarity-${rarity.toLowerCase()}">${escapeHtml(rarity)} ${escapeHtml(stars)}</div>
          <div class="happy">${happyFace} ${s.happiness}%</div>
          ${opts.extra ?? ''}
          ${opts.actions ? `<div class="card-actions">${opts.actions}</div>` : ''}
        </div>
      </${tag}>`;
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
