import {
  ALBUM_MILESTONES,
  COLOR_LABEL,
  COLOR_LIST,
  PATTERN_LABEL,
  PATTERN_LIST,
  QUEST_STEPS,
  SPECIES_EMOJI,
  SPECIES_LABEL,
  SPECIES_LIST,
  breedCost,
  craftCost,
  rarityLabel,
  rarityStars,
  sellValue,
} from '../data/catalog';
import type {
  Account,
  DailyGoalKind,
  Species,
  Squishy,
  TouchControlsMode,
} from '../data/types';
import { getColoredSquishyDataUrl } from '../game/squishyArt';
import { Game, type PromptInfo } from '../game/Game';
import {
  createGuestProfile,
  getAccount,
  getSessionUsername,
  listAccounts,
  loginAccount,
  logout,
  openProfile,
  registerAccount,
  updateSettings,
} from '../systems/account';
import {
  collectionStats,
  ensureCollection,
  syncCollectionFromFarm,
} from '../systems/collection';
import {
  breedSquishies,
  canBreed,
  canCraft,
  craftSquishy,
  gatherMaterials,
  petSquishy,
  renameSquishy,
  sellSquishy,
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
  setSoundEnabled,
  setSoundVolume,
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
  | 'rename'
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
                            .map(
                              (p) =>
                                `<button type="button" class="chip profile-chip" data-profile="${escapeHtml(p.username)}">${escapeHtml(p.displayName)}${p.isGuest ? '' : ' 🔒'}</button>`,
                            )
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
    const vol = this.account.settings?.soundVolume ?? 0.85;
    setSoundVolume(vol);
    setSoundEnabled(soundOn);

    const touchMode: TouchControlsMode = this.account.settings?.showTouchControls ?? 'auto';
    this.lastCoins = this.account.farm.coins;
    this.lastMaterials = this.account.farm.materials;
    this.lastQuestKey = '';

    this.root.innerHTML = `
      <div class="game-shell" data-touch-mode="${escapeHtml(touchMode)}">
        <canvas id="game-canvas"></canvas>
        <div id="hud" class="hud-overlay"></div>
        <div class="hud-tips hide-on-touch">
          <kbd>WASD</kbd> move · right-drag look<br/>
          Tap buildings · <kbd>F</kbd> interact · <kbd>P</kbd> pet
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
      this.updateHudValues();
      this.renderQuestCard();
      this.toast(`☀️ Day ${this.account?.farm.day ?? 1}! Fresh pasture fluff awaits!`);
    };
    this.game.setQuality(this.account.settings?.graphicsQuality ?? 'high');
    this.game.setTapCallback((result) => {
      if (!this.account || this.panel) return;
      if (result.kind === 'zone') {
        Sfx.ui();
        this.openZone(result.action);
      } else if (result.kind === 'squishy') {
        this.doPet(result.id);
      }
    });
    this.game.start();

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
      if (this.panel) {
        this.closePanel();
      } else if (document.pointerLockElement) {
        document.exitPointerLock();
      }
      return;
    }

    if (this.panel) return;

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
    Sfx.sleep();
    this.toast(`☀️ Day ${this.account.farm.day} begins! Fresh fluff from the pasture!`);
    this.updateHudValues();
    this.renderQuestCard();
  }

  private doPet(id: string): void {
    if (!this.account || !this.game) return;
    const res = petSquishy(this.account, id);
    if (res.ok) {
      const s = this.account.farm.squishies.find((x) => x.id === id);
      const name = s?.name ?? 'Your friend';
      Sfx.pet();
      this.game.spawnPetHearts(id);
      this.game.petSquishyVisual(id);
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

    hud.innerHTML = `
      <div class="hud-top">
        <div class="hud-resources">
          <div class="stat-pill coins" id="pill-coins" title="Coins">🪙 <strong id="val-coins">${f.coins}</strong></div>
          <div class="stat-pill mats" id="pill-mats" title="Fluff materials">🧵 <strong id="val-mats">${f.materials}</strong></div>
          <div class="stat-pill" title="Squishy friends">🥟 <strong id="val-count">${f.squishies.length}</strong>/${f.maxSquishies}</div>
        </div>
        <div class="hud-right">
          <div class="stat-pill day" id="val-day" title="Farm day">☀️ Day ${f.day}</div>
          <div class="stat-pill farmer">👩‍🌾 ${escapeHtml(this.account.displayName)}</div>
        </div>
      </div>
      <div class="hud-mid">
        <div class="hud-compass" aria-label="Farm directions">
          ${COMPASS_ZONES.map(
            (z) =>
              `<div class="compass-row"><span class="compass-arrow" id="compass-${z.id}" aria-hidden="true">➤</span><span>${z.emoji} ${z.label}</span></div>`,
          ).join('')}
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
          <button type="button" class="btn ghost dock-btn" data-open="settings" aria-label="Settings">⚙️</button>
          <button type="button" class="btn ghost dock-btn" data-open="help" aria-label="How to play">❓</button>
          <button type="button" class="btn ghost dock-btn" id="btn-sleep" title="Sleep until morning">😴 Sleep</button>
          <button type="button" class="btn ghost danger dock-btn" id="btn-logout" title="Leave the farm">Exit</button>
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
    const skyEmoji = tod < 0.2 || tod > 0.85 ? '🌙' : tod > 0.7 ? '🌅' : '☀️';
    refs.day.textContent = `${skyEmoji} Day ${f.day}`;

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
    else if (this.panel === 'rename') root.innerHTML = this.htmlRename();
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

    // Workshop craft
    root.querySelector('#craft-btn')?.addEventListener('click', () => {
      if (!this.account) return;
      const result = craftSquishy(this.account);
      if (!result.ok) {
        Sfx.error();
        this.toast(result.reason);
        return;
      }
      Sfx.craft();
      if (result.newStamp) Sfx.stamp();
      this.game?.addSquishy(result.squishy);
      this.game?.spawnCelebrate();
      const rarity = rarityLabel(result.squishy.traits);
      if (rarity === 'Legendary' || rarity === 'Rare') {
        Sfx.celebrate();
      }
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
      this.panel = 'reveal';
      this.updateHudValues();
      this.renderQuestCard();
      this.renderPanel();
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
      Sfx.breed();
      if (result.newStamp) Sfx.stamp();
      this.game?.addSquishy(result.baby);
      this.game?.spawnCelebrate();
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
      this.panel = 'reveal';
      this.updateHudValues();
      this.renderQuestCard();
      this.renderPanel();
    });

    // Reveal modal actions
    root.querySelector('#reveal-pet')?.addEventListener('click', () => {
      if (!this.revealData) return;
      this.doPet(this.revealData.squishy.id);
      this.renderPanel(true);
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
        this.game?.spawnCelebrate();
        this.toast('Upgrade complete! ✨');
        this.updateHudValues();
        this.renderPanel();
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
    const check = freeFirst ? ({ ok: true } as const) : canCraft(f);
    return `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="workshop-title">
          <header>
            <h2 id="workshop-title">🛠️ Workshop <span class="badge">Lv ${f.workshopLevel}</span></h2>
            <button type="button" class="icon-btn" data-close aria-label="Close">×</button>
          </header>
          <p class="modal-lead">Mix soft stuffing and magical fluff to craft a brand-new squishy friend!</p>
          <div class="cost-row">
            <span>${freeFirst ? '🎁 First squishy is FREE!' : `Cost: 🪙 ${cost.coins} · 🧵 ${cost.materials}`}</span>
            <span>You have: 🪙 ${f.coins} · 🧵 ${f.materials}</span>
          </div>
          <div class="feature-box">
            <p>Higher workshop level = better chance of <strong>rainbow</strong>, <strong>sparkle</strong>, <strong>hearts</strong>, and <strong>ultra-soft</strong> squishies!</p>
          </div>
          ${!check.ok ? `<p class="inline-reason">⚠️ ${escapeHtml(check.reason)}</p>` : ''}
          <div class="modal-actions">
            <button type="button" class="btn primary big" id="craft-btn" ${check.ok ? '' : 'disabled'}>
              ${freeFirst ? 'Craft my first friend!' : check.ok ? 'Craft squishy!' : escapeHtml(check.reason)}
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
                    .map((s) =>
                      this.cardHtml(s, {
                        actions: `
                          <button type="button" class="btn tiny" data-pet="${escapeHtml(s.id)}">💕 Pet</button>
                          <button type="button" class="btn tiny" data-rename="${escapeHtml(s.id)}">✏️ Name</button>
                          <button type="button" class="btn tiny" data-fav="${escapeHtml(s.id)}" aria-pressed="${Boolean(s.favorite)}">${s.favorite ? '⭐ Saved' : '☆ Save'}</button>
                        `,
                      }),
                    )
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
            <img class="reveal-portrait" src="${getColoredSquishyDataUrl(t.species, t.color, t.pattern)}" alt="${escapeHtml(s.name)}" />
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

        return `
          <div class="album-section">
            <div class="album-section-head">
              <span>${SPECIES_EMOJI[sp]} ${escapeHtml(SPECIES_LABEL[sp])}</span>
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
                <strong>🔊 Sound</strong>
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
            <li><strong>Touch:</strong> left stick to walk · ⟲ ⟳ turn camera · ✨ interact · 💕 pet · 🎒 bag</li>
            <li><strong>Tap</strong> glowing rings or buildings to open them</li>
            <li><kbd>W A S D</kbd> walk · right-drag look · scroll zoom</li>
            <li><kbd>F</kbd> interact · <kbd>P</kbd> pet · <kbd>I</kbd> / <kbd>B</kbd> bag</li>
            <li><kbd>C</kbd> album · <kbd>U</kbd> upgrades · <kbd>N</kbd> sleep · <kbd>H</kbd> help</li>
            <li>⭐ Favorite friends in your Bag so they stay safe on the farm</li>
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
    const portrait = getColoredSquishyDataUrl(t.species, t.color, t.pattern);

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
