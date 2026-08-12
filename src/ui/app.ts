import {
  SPECIES_EMOJI,
  SPECIES_LABEL,
  craftCost,
  breedCost,
  sellValue,
  rarityLabel,
  COLOR_CSS,
  COLOR_LABEL,
  PATTERN_LABEL,
  QUEST_STEPS,
} from '../data/catalog';
import type { Account, Species, Squishy } from '../data/types';
import { getSpeciesArtDataUrl } from '../game/squishyArt';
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
  breedSquishies,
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
  collectionStats,
  ensureCollection,
  formatStamp,
  syncCollectionFromFarm,
} from '../systems/collection';
import {
  currentQuestStep,
  dismissQuests,
  ensureQuests,
  isQuestComplete,
  questProgressCount,
  takeCelebration,
} from '../systems/quests';
import { ensureMarketOrder, fulfillOrder, orderMatches } from '../systems/orders';
import { Sfx, setSoundEnabled } from '../systems/sound';
import { Game, type PromptInfo } from '../game/Game';
import { TouchControls } from './touchControls';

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
  | 'rename';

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
  private gatherCooldown = 0;
  private breedSelect: [string | null, string | null] = [null, null];
  private marketSelect: string | null = null;
  private marketMode: 'gift' | 'order' = 'gift';
  private hudTick = 0;
  private renameTarget: string | null = null;
  private celebrateTimer = 0;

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
    this.renderAuth();
  }

  // ─── Auth ─────────────────────────────────────────────

  private renderAuth(mode: 'play' | 'login' | 'register' = 'play', error = ''): void {
    const profiles = listAccounts();
    this.root.innerHTML = `
      <div class="auth-screen">
        <div class="auth-card">
          <div class="auth-logo">
            <div class="auth-mascot-row">
              <img class="auth-mascot side" src="${getSpeciesArtDataUrl('bunny')}" alt="" width="72" height="72" />
              <img class="auth-mascot" src="${getSpeciesArtDataUrl('blob')}" alt="Pink dumpling mascot" width="128" height="128" />
              <img class="auth-mascot side" src="${getSpeciesArtDataUrl('cat')}" alt="" width="72" height="72" />
            </div>
            <h1>Squishy Farm</h1>
            <p class="tagline">Craft · Breed · Squish dumpling friends</p>
            <p class="hint" style="margin-top:10px">A cozy 3D farm — fully local on your computer</p>
          </div>
          <div class="tabs">
            <button class="tab ${mode === 'play' ? 'active' : ''}" data-mode="play">Play</button>
            <button class="tab ${mode === 'login' ? 'active' : ''}" data-mode="login">Password</button>
            <button class="tab ${mode === 'register' ? 'active' : ''}" data-mode="register">New lock</button>
          </div>
          ${error ? `<div class="error-banner">${escapeHtml(error)}</div>` : ''}
          ${
            mode === 'play'
              ? `
            <form id="guest-form" class="auth-form">
              <label>
                <span>Your name</span>
                <input name="displayName" maxlength="20" required placeholder="Farmer Sam" autocomplete="nickname" />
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
                <input name="username" autocomplete="username" maxlength="16" required placeholder="yourname" />
              </label>
              ${
                mode === 'register'
                  ? `<label>
                <span>Display name</span>
                <input name="displayName" maxlength="20" placeholder="Farmer Sam" />
              </label>`
                  : ''
              }
              <label>
                <span>Password</span>
                <input name="password" type="password" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required placeholder="••••" />
              </label>
              <button type="submit" class="btn primary big">
                ${mode === 'login' ? 'Enter the farm' : 'Create locked account'}
              </button>
            </form>
          `
          }
          <p class="local-note">🔒 Fully local — no internet account needed</p>
        </div>
      </div>
    `;

    this.root.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = (btn as HTMLElement).dataset.mode as 'play' | 'login' | 'register';
        this.renderAuth(m);
      });
    });

    this.root.querySelectorAll('[data-profile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const username = (btn as HTMLElement).dataset.profile!;
        const result = openProfile(username);
        if (!result.ok) {
          if (result.error === 'password_required') {
            this.renderAuth('login', 'This profile needs a password — use the Password tab.');
          } else {
            this.renderAuth('play', result.error);
          }
          return;
        }
        this.account = result.account;
        this.enterGame();
      });
    });

    const guestForm = this.root.querySelector('#guest-form') as HTMLFormElement | null;
    guestForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(guestForm);
      const displayName = String(fd.get('displayName') ?? '');
      const result = createGuestProfile(displayName);
      if (!result.ok) {
        this.renderAuth('play', result.error);
        return;
      }
      Sfx.celebrate();
      this.account = result.account;
      this.enterGame();
    });

    const form = this.root.querySelector('#auth-form') as HTMLFormElement | null;
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const username = String(fd.get('username') ?? '');
      const password = String(fd.get('password') ?? '');
      const displayName = String(fd.get('displayName') ?? '');
      const result =
        mode === 'login'
          ? await loginAccount(username, password)
          : await registerAccount(username, password, displayName);
      if (!result.ok) {
        this.renderAuth(mode === 'play' ? 'login' : mode, result.error);
        return;
      }
      this.account = result.account;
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
    setSoundEnabled(this.account.settings?.soundEnabled !== false);

    this.root.innerHTML = `
      <div class="game-shell">
        <canvas id="game-canvas"></canvas>
        <div id="hud" class="hud"></div>
        <div id="quest-card" class="quest-card hidden"></div>
        <div id="prompt" class="prompt hidden"></div>
        <div id="toast" class="toast hidden"></div>
        <div id="celebrate" class="celebrate hidden"></div>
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
      () => this.maybeRefreshHud(),
    );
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
    this.touch = new TouchControls(shell, this.game.input, (action) => {
      if (action === 'interact') this.handleInteract();
      else if (action === 'pet' && this.prompt.nearSquishyId) this.doPet(this.prompt.nearSquishyId);
      else if (action === 'bag') this.openPanel('inventory');
    });

    this.renderHud();
    this.renderPrompt();
    this.renderQuestCard();
    this.bindGameKeys();

    if (this.account.farm.squishies.length === 0) {
      this.toast('Welcome! Go to the Workshop (left) — craft your first dumpling!');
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
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Escape') {
      if (this.panel) {
        this.closePanel();
      } else if (document.pointerLockElement) {
        document.exitPointerLock();
      }
      return;
    }

    if (this.panel) return;

    if (e.code === 'KeyI' || e.code === 'Tab') {
      e.preventDefault();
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
      this.doNextDay();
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
    this.game.setAccount(this.account);
    Sfx.day();
    this.toast(`Day ${this.account.farm.day} begins! +materials from pasture`);
    this.renderHud();
  }

  private doPet(id: string): void {
    if (!this.account || !this.game) return;
    if (petSquishy(this.account, id)) {
      const s = this.account.farm.squishies.find((x) => x.id === id);
      Sfx.pet();
      this.game.spawnPetHearts(id);
      this.toast(`You pet ${s?.name ?? 'a squishy'}! 💕`);
      this.maybeQuestCelebrate('pet');
      this.renderHud();
      this.renderQuestCard();
    }
  }

  private doGather(): void {
    if (!this.account) return;
    if (this.gatherCooldown > Date.now()) {
      this.toast('Gathering… wait a moment');
      return;
    }
    const n = gatherMaterials(this.account);
    this.gatherCooldown = Date.now() + 4000;
    Sfx.gather();
    this.toast(`Gathered ${n} materials from the pasture!`);
    this.maybeQuestCelebrate('gather');
    this.renderHud();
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

  private maybeQuestCelebrate(step: 'craft' | 'pet' | 'gather' | 'craftAgain' | 'breed'): void {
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
      this.showCelebrate('Tutorial complete! 🌟');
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

  private maybeRefreshHud(): void {
    this.hudTick++;
    if (this.hudTick % 45 === 0) {
      this.renderHud();
      this.renderQuestCard();
    }
  }

  private renderHud(): void {
    if (!this.account) return;
    const hud = this.root.querySelector('#hud');
    if (!hud) return;
    const f = this.account.farm;
    const tod = f.timeOfDay ?? 0.3;
    const skyEmoji = tod < 0.2 || tod > 0.85 ? '🌙' : tod > 0.7 ? '🌅' : '☀️';
    hud.innerHTML = `
      <div class="hud-top">
        <div class="hud-resources">
          <div class="stat-pill coins" title="Coins">🪙 <strong>${f.coins}</strong></div>
          <div class="stat-pill mats" title="Materials">🧵 <strong>${f.materials}</strong></div>
          <div class="stat-pill" title="Dumplings">🥟 <strong>${f.squishies.length}</strong>/${f.maxSquishies}</div>
        </div>
        <div class="hud-right">
          <div class="stat-pill day" title="Farm day">${skyEmoji} Day ${f.day}</div>
          <div class="stat-pill farmer">👩‍🌾 ${escapeHtml(this.account.displayName)}</div>
        </div>
      </div>
      <div class="hud-compass">
        <span>🛠️ ← Workshop</span>
        <span>🌿 ↑ Pasture</span>
        <span>💕 → Breeding</span>
        <span>🎁 ↓ Gift Stall</span>
      </div>
      <div class="hud-tips hide-on-touch">
        <kbd>WASD</kbd> move · drag right-mouse look<br/>
        Tap buildings · <kbd>F</kbd> interact · <kbd>P</kbd> pet
      </div>
      <div class="hud-bottom">
        <div class="hud-dock">
          <button class="btn ghost" data-open="inventory">🎒 Bag</button>
          <button class="btn ghost" data-open="collection">📖 Album</button>
          <button class="btn ghost" data-open="upgrades">⭐ Upgrades</button>
          <button class="btn ghost" data-open="settings">⚙️</button>
          <button class="btn ghost" data-open="help">❓</button>
          <button class="btn ghost" id="btn-sleep">😴 Sleep</button>
          <button class="btn ghost danger" id="btn-logout">Exit</button>
        </div>
      </div>
    `;
    hud.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        Sfx.click();
        this.openPanel((btn as HTMLElement).dataset.open as Panel);
      });
    });
    hud.querySelector('#btn-sleep')?.addEventListener('click', () => this.doNextDay());
    hud.querySelector('#btn-logout')?.addEventListener('click', () => {
      this.game?.syncSquishyPositionsToAccount();
      this.touch?.dispose();
      this.touch = null;
      this.game?.dispose();
      this.game = null;
      this.unbindGameKeys();
      logout();
      this.account = null;
      this.renderAuth();
    });
  }

  private renderQuestCard(): void {
    const el = this.root.querySelector('#quest-card');
    if (!el || !this.account) return;
    const q = ensureQuests(this.account);
    const step = currentQuestStep(q);
    if (!step) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    const { done, total } = questProgressCount(q);
    el.classList.remove('hidden');
    el.innerHTML = `
      <div class="quest-inner">
        <div class="quest-title">${step.emoji} Next: ${escapeHtml(step.title)}</div>
        <div class="quest-hint">${escapeHtml(step.hint)}</div>
        <div class="quest-bar"><div class="quest-fill" style="width:${(done / total) * 100}%"></div></div>
        <div class="quest-meta">${done}/${total}
          <button type="button" class="quest-skip" id="quest-dismiss">Hide</button>
        </div>
      </div>
    `;
    el.querySelector('#quest-dismiss')?.addEventListener('click', () => {
      dismissQuests(this.account!);
      this.renderQuestCard();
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
        collect: 'Gather materials',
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

  // ─── Panels ───────────────────────────────────────────

  private openPanel(panel: Panel): void {
    if (!panel) return;
    this.panel = panel;
    this.breedSelect = [null, null];
    this.marketSelect = null;
    if (panel === 'market') {
      ensureMarketOrder(this.account!);
      this.marketMode = 'gift';
    }
    if (this.game) this.game.lookEnabled = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.renderPanel();
    this.renderPrompt();
  }

  private closePanel(): void {
    this.panel = null;
    this.renameTarget = null;
    const root = this.root.querySelector('#panel-root');
    if (root) root.innerHTML = '';
    if (this.game) this.game.lookEnabled = true;
    this.renderPrompt();
    this.renderHud();
    this.renderQuestCard();
    if (this.game && this.account) {
      this.game.setAccount(this.account);
    }
  }

  private renderPanel(): void {
    const root = this.root.querySelector('#panel-root');
    if (!root || !this.account || !this.panel) return;

    if (this.panel === 'workshop') root.innerHTML = this.htmlWorkshop();
    else if (this.panel === 'breeding') root.innerHTML = this.htmlBreeding();
    else if (this.panel === 'market') root.innerHTML = this.htmlMarket();
    else if (this.panel === 'inventory') root.innerHTML = this.htmlInventory();
    else if (this.panel === 'help') root.innerHTML = this.htmlHelp();
    else if (this.panel === 'upgrades') root.innerHTML = this.htmlUpgrades();
    else if (this.panel === 'collection') root.innerHTML = this.htmlCollection();
    else if (this.panel === 'settings') root.innerHTML = this.htmlSettings();
    else if (this.panel === 'rename') root.innerHTML = this.htmlRename();

    this.bindPanelEvents(root);
  }

  private bindPanelEvents(root: Element): void {
    root.querySelector('.modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closePanel();
    });
    root.querySelectorAll('[data-close]').forEach((b) =>
      b.addEventListener('click', () => this.closePanel()),
    );

    root.querySelector('#craft-btn')?.addEventListener('click', () => {
      if (!this.account) return;
      const result = craftSquishy(this.account);
      if (!result.ok) {
        Sfx.error();
        this.toast(result.reason);
        return;
      }
      Sfx.craft();
      this.game?.spawnCelebrate();
      let msg = `Crafted ${result.squishy.name}! ${SPECIES_EMOJI[result.squishy.traits.species]}`;
      if (result.newStamp) msg += ' · New album stamp!';
      this.toast(msg);
      if (rarityLabel(result.squishy.traits) === 'Legendary' || rarityLabel(result.squishy.traits) === 'Rare') {
        this.showCelebrate(`${rarityLabel(result.squishy.traits)} friend!`);
        Sfx.celebrate();
      }
      if (result.questStep === 'craft' || result.questStep === 'craftAgain') {
        this.maybeQuestCelebrate(result.questStep);
      }
      this.renderPanel();
      this.renderHud();
      this.renderQuestCard();
      this.game?.setAccount(this.account);
    });

    root.querySelectorAll('[data-breed-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.breedPick!;
        if (this.breedSelect[0] === id) this.breedSelect[0] = null;
        else if (this.breedSelect[1] === id) this.breedSelect[1] = null;
        else if (!this.breedSelect[0]) this.breedSelect[0] = id;
        else if (!this.breedSelect[1]) this.breedSelect[1] = id;
        else this.breedSelect = [id, null];
        this.renderPanel();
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
      this.game?.spawnCelebrate();
      let msg = `A new baby! Meet ${result.baby.name}! 🎉`;
      if (result.newStamp) msg += ' · New stamp!';
      this.toast(msg);
      this.showCelebrate(`Hello ${result.baby.name}!`);
      this.maybeQuestCelebrate('breed');
      this.breedSelect = [null, null];
      this.renderPanel();
      this.renderHud();
      this.renderQuestCard();
      this.game?.setAccount(this.account);
    });

    root.querySelectorAll('[data-market-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.marketMode = (btn as HTMLElement).dataset.marketMode as 'gift' | 'order';
        this.marketSelect = null;
        this.renderPanel();
      });
    });

    root.querySelectorAll('[data-market-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.marketSelect = (btn as HTMLElement).dataset.marketPick!;
        this.renderPanel();
      });
    });

    root.querySelector('#sell-btn')?.addEventListener('click', () => {
      if (!this.account || !this.marketSelect) return;
      if (this.marketMode === 'order') {
        const result = fulfillOrder(this.account, this.marketSelect);
        if (!result.ok) {
          Sfx.error();
          this.toast(result.reason);
          return;
        }
        Sfx.sell();
        this.toast(`Order done! +${result.coins} coins · +${result.materials} fluff`);
        this.marketSelect = null;
      } else {
        const result = sellSquishy(this.account, this.marketSelect);
        if (!result.ok) {
          Sfx.error();
          this.toast(result.reason);
          return;
        }
        Sfx.sell();
        this.toast(`Sent to a happy new home! +${result.earned} coins`);
        this.marketSelect = null;
      }
      this.renderPanel();
      this.renderHud();
      this.game?.setAccount(this.account);
    });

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
        this.toast('Upgrade complete! ✨');
        this.renderPanel();
        this.renderHud();
      });
    });

    root.querySelectorAll('[data-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.renameTarget = (btn as HTMLElement).dataset.rename!;
        this.panel = 'rename';
        this.renderPanel();
      });
    });

    root.querySelector('#rename-save')?.addEventListener('click', () => {
      if (!this.account || !this.renameTarget) return;
      const input = root.querySelector('#rename-input') as HTMLInputElement;
      if (renameSquishy(this.account, this.renameTarget, input.value)) {
        Sfx.click();
        this.toast('Renamed!');
        this.panel = 'inventory';
        this.renameTarget = null;
        this.renderPanel();
        this.game?.setAccount(this.account);
      } else {
        Sfx.error();
        this.toast('Pick a name (1–16 letters)');
      }
    });

    root.querySelectorAll('[data-pet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const id = (btn as HTMLElement).dataset.pet!;
        this.doPet(id);
        this.renderPanel();
      });
    });

    root.querySelectorAll('[data-fav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const id = (btn as HTMLElement).dataset.fav!;
        toggleFavorite(this.account, id);
        Sfx.click();
        this.renderPanel();
      });
    });

    root.querySelector('#toggle-sound')?.addEventListener('click', () => {
      if (!this.account) return;
      const on = !(this.account.settings?.soundEnabled !== false);
      updateSettings(this.account, { soundEnabled: on });
      setSoundEnabled(on);
      Sfx.click();
      this.renderPanel();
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
  }

  // ─── Panel HTML ───────────────────────────────────────

  private htmlWorkshop(): string {
    const f = this.account!.farm;
    const cost = craftCost(f.workshopLevel);
    const freeFirst = f.totalCrafted === 0 && f.squishies.length === 0;
    return `
      <div class="modal-backdrop">
        <div class="modal">
          <header>
            <h2>🛠️ Workshop <span class="badge">Lv ${f.workshopLevel}</span></h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Mix soft stuffing and magical fluff to craft a brand-new squishy friend!</p>
          <div class="cost-row">
            <span>${freeFirst ? '🎁 First squishy is FREE!' : `Cost: 🪙 ${cost.coins} · 🧵 ${cost.materials}`}</span>
            <span>You have: 🪙 ${f.coins} · 🧵 ${f.materials}</span>
          </div>
          <div class="feature-box">
            <p>Higher workshop level = better chance of <strong>rainbow</strong>, <strong>sparkle</strong>, <strong>hearts</strong>, and <strong>ultra-soft</strong> squishies!</p>
          </div>
          <div class="modal-actions">
            <button class="btn primary big" id="craft-btn">${freeFirst ? 'Craft my first friend!' : 'Craft squishy!'}</button>
            <button class="btn" data-close>Close</button>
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
      preview = `<div class="feature-box"><p>✨ Baby might be: <strong>${maybeColor}</strong> · <strong>${maybeSpecies}</strong> (plus surprises!)</p></div>`;
    }
    return `
      <div class="modal-backdrop">
        <div class="modal wide">
          <header>
            <h2>💕 Breeding Pen <span class="badge">Lv ${f.penLevel}</span></h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Pick two happy parents. Babies mix traits — with surprises!</p>
          <div class="cost-row">
            <span>Breed cost: 🪙 ${cost}</span>
            <span>Selected: ${a && b ? '2/2 ready' : a || b ? '1/2' : '0/2'}</span>
          </div>
          ${preview}
          <div class="squish-grid">
            ${f.squishies.map((s) => this.cardHtml(s, {
              selected: s.id === a || s.id === b,
              pickAttr: 'data-breed-pick',
            })).join('') || emptyFarmMsg()}
          </div>
          <div class="modal-actions">
            <button class="btn primary big" id="breed-btn" ${a && b ? '' : 'disabled'}>Breed baby!</button>
            <button class="btn" data-close>Close</button>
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
    return `
      <div class="modal-backdrop">
        <div class="modal wide">
          <header>
            <h2>🎁 Gift Stall</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Send extras to a happy new home for coins. Favorites ⭐ stay safe!</p>
          <div class="tabs market-tabs">
            <button type="button" class="tab ${this.marketMode === 'gift' ? 'active' : ''}" data-market-mode="gift">New home</button>
            <button type="button" class="tab ${this.marketMode === 'order' ? 'active' : ''}" data-market-mode="order">Today's order</button>
          </div>
          ${
            this.marketMode === 'order'
              ? `<div class="feature-box order-box">
                  <p><strong>Looking for:</strong> ${escapeHtml(order.label)}</p>
                  <p>Reward: 🪙 ${order.rewardCoins} · 🧵 ${order.rewardMaterials}</p>
                </div>`
              : ''
          }
          <div class="squish-grid">
            ${f.squishies
              .map((s) => {
                const locked = Boolean(s.favorite);
                const match = this.marketMode === 'order' ? orderMatches(order, s) : true;
                return this.cardHtml(s, {
                  selected: s.id === this.marketSelect,
                  pickAttr: locked ? undefined : 'data-market-pick',
                  extra: `<div class="price">${locked ? '⭐ Favorite' : this.marketMode === 'order' ? (match ? '✅ Matches!' : '—') : `🪙 ${sellValue(s.traits, s.generation)}`}</div>`,
                });
              })
              .join('') || emptyFarmMsg()}
          </div>
          <div class="modal-actions">
            <button class="btn primary big" id="sell-btn" ${selected && !selected.favorite && (this.marketMode === 'gift' || orderOk) ? '' : 'disabled'}>
              ${
                this.marketMode === 'order'
                  ? selected
                    ? `Fill order (+${order.rewardCoins}🪙)`
                    : 'Pick a matching friend'
                  : selected
                    ? `Send home for ${value} coins`
                    : 'Pick a friend'
              }
            </button>
            <button class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlInventory(): string {
    const f = this.account!.farm;
    return `
      <div class="modal-backdrop">
        <div class="modal wide">
          <header>
            <h2>🫧 Your Squishies</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">
            Crafted ${f.totalCrafted} · Bred ${f.totalBred} · Gifted ${f.totalSold}
          </p>
          <div class="squish-grid">
            ${f.squishies
              .map((s) =>
                this.cardHtml(s, {
                  actions: `
                <button class="btn tiny" data-pet="${s.id}">Pet</button>
                <button class="btn tiny" data-rename="${s.id}">Rename</button>
                <button class="btn tiny" data-fav="${s.id}">${s.favorite ? '⭐ Favorited' : '☆ Favorite'}</button>
              `,
                }),
              )
              .join('') || emptyFarmMsg()}
          </div>
          <div class="modal-actions">
            <button class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlRename(): string {
    const s = this.account!.farm.squishies.find((x) => x.id === this.renameTarget);
    return `
      <div class="modal-backdrop">
        <div class="modal">
          <header>
            <h2>✏️ Rename friend</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Give ${escapeHtml(s?.name ?? 'them')} a new name!</p>
          <label class="rename-label">
            <span>Name</span>
            <input id="rename-input" maxlength="16" value="${escapeHtml(s?.name ?? '')}" autofocus />
          </label>
          <div class="modal-actions">
            <button class="btn primary big" id="rename-save">Save name</button>
            <button class="btn" data-close>Cancel</button>
          </div>
        </div>
      </div>`;
  }

  private htmlCollection(): string {
    const stats = collectionStats(this.account!);
    const stamps = ensureCollection(this.account!);
    const recent = [...stamps].reverse().slice(0, 48);
    return `
      <div class="modal-backdrop">
        <div class="modal wide">
          <header>
            <h2>📖 Squishy Album</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Stamps collected: <strong>${stats.found}</strong> · Keep crafting & breeding to fill the book!</p>
          <div class="quest-bar album-bar"><div class="quest-fill" style="width:${Math.min(100, stats.percent)}%"></div></div>
          <div class="stamp-grid">
            ${
              recent.length
                ? recent
                    .map((key) => {
                      const st = formatStamp(key);
                      const [sp] = key.split('|');
                      const art = getSpeciesArtDataUrl((sp as Species) || 'blob');
                      return `<div class="stamp-card">
                        <img src="${art}" alt="" />
                        <div class="stamp-meta">${escapeHtml(st.color)} ${escapeHtml(st.species)}</div>
                        <div class="stamp-pat">${escapeHtml(st.pattern)}</div>
                      </div>`;
                    })
                    .join('')
                : `<p class="empty">No stamps yet — craft your first friend!</p>`
            }
          </div>
          <div class="modal-actions">
            <button class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlSettings(): string {
    const s = this.account!.settings;
    const soundOn = s?.soundEnabled !== false;
    const gfx = s?.graphicsQuality ?? 'high';
    return `
      <div class="modal-backdrop">
        <div class="modal">
          <header>
            <h2>⚙️ Settings</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <div class="upgrade-list">
            <div class="upgrade-row">
              <div>
                <strong>🔊 Sound</strong>
                <div class="muted">${soundOn ? 'On' : 'Off'}</div>
              </div>
              <button class="btn primary" id="toggle-sound">${soundOn ? 'Turn off' : 'Turn on'}</button>
            </div>
            <div class="upgrade-row">
              <div>
                <strong>🎨 Graphics</strong>
                <div class="muted">${gfx === 'high' ? 'Pretty (bloom + shadows)' : 'Simple (faster)'}</div>
              </div>
              <button class="btn primary" id="toggle-gfx">Use ${gfx === 'high' ? 'simple' : 'pretty'}</button>
            </div>
          </div>
          <div class="feature-box">
            <p>Progress autosaves on this computer every few seconds.</p>
            <p>Profile: <strong>${escapeHtml(this.account!.displayName)}</strong>${this.account!.isGuest ? ' (quick play)' : ''}</p>
          </div>
          <div class="modal-actions">
            <button class="btn" data-close>Close</button>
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
        <div class="modal">
          <header>
            <h2>⬆️ Farm Upgrades</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Spend coins to grow your farm. Balance: 🪙 ${f.coins}</p>
          <div class="upgrade-list">
            ${rows
              .map((r) => {
                const cost = upgradeCost(f, r.kind);
                return `
                <div class="upgrade-row">
                  <div>
                    <strong>${r.label}</strong>
                    <div class="muted">${r.level}</div>
                  </div>
                  ${
                    cost === null
                      ? `<span class="badge">MAX</span>`
                      : `<button class="btn primary" data-upgrade="${r.kind}">Upgrade 🪙 ${cost}</button>`
                  }
                </div>`;
              })
              .join('')}
          </div>
          <div class="modal-actions">
            <button class="btn" data-close>Close</button>
          </div>
        </div>
      </div>`;
  }

  private htmlHelp(): string {
    return `
      <div class="modal-backdrop">
        <div class="modal">
          <header>
            <h2>❓ How to play</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <ul class="help-list">
            <li><strong>Touch:</strong> left stick to walk · ✨ interact · 💕 pet · 🎒 bag</li>
            <li><strong>Tap</strong> glowing rings or buildings to open them</li>
            <li><kbd>W A S D</kbd> walk · right-drag look · double-click free look</li>
            <li><kbd>F</kbd> interact · <kbd>P</kbd> pet · scroll zoom</li>
            <li><kbd>I</kbd> bag · <kbd>C</kbd> album · <kbd>U</kbd> upgrades · <kbd>H</kbd> help</li>
            <li><strong>Sleep</strong> button or <kbd>N</kbd> — next day (free materials)</li>
            <li>⭐ Favorite friends so they stay on the farm</li>
          </ul>
          <div class="feature-box">
            <p><strong>Goal:</strong> Craft and breed the rarest, softest squishies. Rainbow + sparkle + ultra = legendary!</p>
            <p>Fill your album, complete gift-stall orders, and keep everyone happy with pets.</p>
          </div>
          <div class="modal-actions">
            <button class="btn primary" data-close>Got it!</button>
          </div>
        </div>
      </div>`;
  }

  private cardHtml(
    s: Squishy,
    opts: {
      selected?: boolean;
      pickAttr?: string;
      extra?: string;
      actions?: string;
    } = {},
  ): string {
    const t = s.traits;
    const colorStyle =
      t.color === 'rainbow'
        ? `background: ${COLOR_CSS.rainbow}`
        : `background: ${COLOR_CSS[t.color]}`;
    const pick = opts.pickAttr ? `${opts.pickAttr}="${s.id}"` : '';
    const tag = opts.actions ? 'div' : 'button';
    const typeAttr = opts.actions ? '' : 'type="button"';
    const happyFace = s.happiness >= 80 ? '🥰' : s.happiness >= 45 ? '😊' : '🥺';
    return `
      <${tag} ${typeAttr} class="squish-card ${opts.selected ? 'selected' : ''} ${s.favorite ? 'favorited' : ''}" ${pick}>
        <div class="squish-avatar" style="${colorStyle}">
          <img src="${getSpeciesArtDataUrl(t.species)}" alt="${SPECIES_LABEL[t.species]}" />
          ${s.favorite ? '<span class="fav-badge">⭐</span>' : ''}
        </div>
        <div class="squish-info">
          <div class="name">${escapeHtml(s.name)}</div>
          <div class="meta">${SPECIES_LABEL[t.species]} · ${COLOR_LABEL[t.color]} · Gen ${s.generation}</div>
          <div class="traits">${escapeHtml(t.size)} · ${PATTERN_LABEL[t.pattern] ?? t.pattern} · ${escapeHtml(t.softness)}</div>
          <div class="rarity rarity-${rarityLabel(t).toLowerCase()}">${rarityLabel(t)}</div>
          <div class="happy">${happyFace} ${s.happiness}%</div>
          ${opts.extra ?? ''}
          ${opts.actions ? `<div class="card-actions">${opts.actions}</div>` : ''}
        </div>
      </${tag}>`;
  }
}

function emptyFarmMsg(): string {
  return `<p class="empty">No squishies yet — visit the Workshop!</p>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
