import {
  SPECIES_ART,
  SPECIES_EMOJI,
  SPECIES_LABEL,
  craftCost,
  breedCost,
  sellValue,
  rarityLabel,
  COLOR_CSS,
} from '../data/catalog';
import type { Account, Squishy } from '../data/types';
import {
  getAccount,
  getSessionUsername,
  listUsernames,
  loginAccount,
  logout,
  registerAccount,
} from '../systems/account';
import {
  breedSquishies,
  craftSquishy,
  gatherMaterials,
  petSquishy,
  renameSquishy,
  sellSquishy,
  tickDay,
  upgradeCost,
  upgradeFarm,
} from '../systems/farmLogic';
import { Game, type PromptInfo } from '../game/Game';

type Panel =
  | null
  | 'workshop'
  | 'breeding'
  | 'market'
  | 'inventory'
  | 'help'
  | 'upgrades';

export class App {
  private root: HTMLElement;
  private account: Account | null = null;
  private game: Game | null = null;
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
  private hudTick = 0;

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

  private renderAuth(mode: 'login' | 'register' = 'login', error = ''): void {
    const users = listUsernames();
    this.root.innerHTML = `
      <div class="auth-screen">
        <div class="auth-card">
          <div class="auth-logo">
            <img class="auth-mascot" src="/assets/squishy-blob.png" alt="Pink squishy mascot" width="120" height="120" />
            <h1>Squishy Farm</h1>
            <p class="tagline">Make · Breed · Cuddle soft friends</p>
          </div>
          <div class="tabs">
            <button class="tab ${mode === 'login' ? 'active' : ''}" data-mode="login">Log in</button>
            <button class="tab ${mode === 'register' ? 'active' : ''}" data-mode="register">New account</button>
          </div>
          ${error ? `<div class="error-banner">${escapeHtml(error)}</div>` : ''}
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
              ${mode === 'login' ? 'Enter the farm' : 'Create account'}
            </button>
          </form>
          ${
            users.length
              ? `<div class="existing">
            <p>Accounts on this computer:</p>
            <div class="chip-row">${users.map((u) => `<span class="chip">${escapeHtml(u)}</span>`).join('')}</div>
          </div>`
              : `<p class="hint">First time? Tap <strong>New account</strong> — everything stays on your computer.</p>`
          }
          <p class="local-note">🔒 Fully local — no internet account needed</p>
        </div>
      </div>
    `;

    this.root.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = (btn as HTMLElement).dataset.mode as 'login' | 'register';
        this.renderAuth(m);
      });
    });

    const form = this.root.querySelector('#auth-form') as HTMLFormElement;
    form.addEventListener('submit', async (e) => {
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
        this.renderAuth(mode, result.error);
        return;
      }
      this.account = result.account;
      this.enterGame();
    });
  }

  // ─── Game shell ───────────────────────────────────────

  private enterGame(): void {
    if (!this.account) return;
    this.root.innerHTML = `
      <div class="game-shell">
        <canvas id="game-canvas"></canvas>
        <div id="hud" class="hud"></div>
        <div id="prompt" class="prompt hidden"></div>
        <div id="toast" class="toast hidden"></div>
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
    this.game.start();
    this.renderHud();
    this.renderPrompt();
    this.bindGameKeys();

    // welcome toast for empty farm
    if (this.account.farm.squishies.length === 0) {
      this.toast('Welcome! Walk to the Workshop (left) and press F to craft your first squishy!');
    }
  }

  private bindGameKeys(): void {
    window.addEventListener('keydown', this.onGameKey);
    window.addEventListener('wheel', this.onWheel, { passive: true });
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
    if (e.code === 'KeyN') {
      tickDay(this.account);
      this.game.setAccount(this.account);
      this.toast(`Day ${this.account.farm.day} begins! +materials from pasture`);
      this.renderHud();
      return;
    }

    if (e.code === 'KeyF') {
      this.handleInteract();
      return;
    }

    // Pet nearby squishy with P
    if (e.code === 'KeyP' && this.prompt.nearSquishyId) {
      if (petSquishy(this.account, this.prompt.nearSquishyId)) {
        const s = this.account.farm.squishies.find((x) => x.id === this.prompt.nearSquishyId);
        this.toast(`You pet ${s?.name ?? 'a squishy'}! 💕`);
        this.renderHud();
      }
    }
  };

  private handleInteract(): void {
    if (!this.account || !this.game) return;
    const action = this.prompt.zoneAction;
    if (action === 'workshop') {
      this.openPanel('workshop');
      return;
    }
    if (action === 'breeding') {
      this.openPanel('breeding');
      return;
    }
    if (action === 'market') {
      this.openPanel('market');
      return;
    }
    if (action === 'collect') {
      if (this.gatherCooldown > Date.now()) {
        this.toast('Gathering… wait a moment');
        return;
      }
      const n = gatherMaterials(this.account);
      this.gatherCooldown = Date.now() + 4000;
      this.toast(`Gathered ${n} materials from the pasture!`);
      this.renderHud();
      return;
    }
    if (this.prompt.nearSquishyId) {
      if (petSquishy(this.account, this.prompt.nearSquishyId)) {
        const s = this.account.farm.squishies.find((x) => x.id === this.prompt.nearSquishyId);
        this.toast(`You pet ${s?.name ?? 'a squishy'}! 💕`);
        this.renderHud();
      }
    }
  }

  private maybeRefreshHud(): void {
    this.hudTick++;
    if (this.hudTick % 30 === 0) this.renderHud();
  }

  private renderHud(): void {
    if (!this.account) return;
    const hud = this.root.querySelector('#hud');
    if (!hud) return;
    const f = this.account.farm;
    hud.innerHTML = `
      <div class="hud-top">
        <div class="stat-pill coins">🪙 <strong>${f.coins}</strong></div>
        <div class="stat-pill mats">🧵 <strong>${f.materials}</strong></div>
        <div class="stat-pill">🫧 <strong>${f.squishies.length}</strong>/${f.maxSquishies}</div>
        <div class="stat-pill">☀️ Day ${f.day}</div>
        <div class="stat-pill farmer">👨‍🌾 ${escapeHtml(this.account.displayName)}</div>
      </div>
      <div class="hud-compass">
        <span>🛠️ Workshop ←</span>
        <span>↑ Pasture 🌿</span>
        <span>→ Breeding 💕</span>
        <span>↓ Market 🏪</span>
      </div>
      <div class="hud-bottom">
        <button class="btn ghost" data-open="inventory">Bag (I)</button>
        <button class="btn ghost" data-open="upgrades">Upgrades (U)</button>
        <button class="btn ghost" data-open="help">Help (H)</button>
        <button class="btn ghost danger" id="btn-logout">Log out</button>
      </div>
    `;
    hud.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openPanel((btn as HTMLElement).dataset.open as Panel);
      });
    });
    hud.querySelector('#btn-logout')?.addEventListener('click', () => {
      this.game?.syncSquishyPositionsToAccount();
      this.game?.dispose();
      this.game = null;
      window.removeEventListener('keydown', this.onGameKey);
      window.removeEventListener('wheel', this.onWheel);
      logout();
      this.account = null;
      this.renderAuth();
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
        workshop: 'Craft a new squishy',
        breeding: 'Breed two squishies',
        market: 'Sell squishies for coins',
        collect: 'Gather materials',
      };
      parts.push(
        `<strong>${escapeHtml(this.prompt.zoneLabel)}</strong> — ${hints[this.prompt.zoneAction] ?? 'Interact'} <kbd>F</kbd>`,
      );
    }
    if (this.prompt.nearSquishyName) {
      parts.push(`Pet <strong>${escapeHtml(this.prompt.nearSquishyName)}</strong> <kbd>P</kbd>`);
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
    this.renderPanel();
    this.renderPrompt();
  }

  private closePanel(): void {
    this.panel = null;
    const root = this.root.querySelector('#panel-root');
    if (root) root.innerHTML = '';
    this.renderPrompt();
    this.renderHud();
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
        this.toast(result.reason);
        return;
      }
      this.toast(`Crafted ${result.squishy.name}! ${SPECIES_EMOJI[result.squishy.traits.species]}`);
      this.renderPanel();
      this.renderHud();
      this.game?.setAccount(this.account);
    });

    root.querySelectorAll('[data-breed-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.breedPick!;
        if (this.breedSelect[0] === id) {
          this.breedSelect[0] = null;
        } else if (this.breedSelect[1] === id) {
          this.breedSelect[1] = null;
        } else if (!this.breedSelect[0]) {
          this.breedSelect[0] = id;
        } else if (!this.breedSelect[1]) {
          this.breedSelect[1] = id;
        } else {
          this.breedSelect = [id, null];
        }
        this.renderPanel();
      });
    });

    root.querySelector('#breed-btn')?.addEventListener('click', () => {
      if (!this.account || !this.breedSelect[0] || !this.breedSelect[1]) return;
      const result = breedSquishies(this.account, this.breedSelect[0], this.breedSelect[1]);
      if (!result.ok) {
        this.toast(result.reason);
        return;
      }
      this.toast(`A new baby! Meet ${result.baby.name}! 🎉`);
      this.breedSelect = [null, null];
      this.renderPanel();
      this.renderHud();
      this.game?.setAccount(this.account);
    });

    root.querySelectorAll('[data-market-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.marketSelect = (btn as HTMLElement).dataset.marketPick!;
        this.renderPanel();
      });
    });

    root.querySelector('#sell-btn')?.addEventListener('click', () => {
      if (!this.account || !this.marketSelect) return;
      const result = sellSquishy(this.account, this.marketSelect);
      if (!result.ok) {
        this.toast(result.reason);
        return;
      }
      this.toast(`Sold for ${result.earned} coins! +1 material`);
      this.marketSelect = null;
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
          this.toast(result.reason);
          return;
        }
        this.toast('Upgrade complete! ✨');
        this.renderPanel();
        this.renderHud();
      });
    });

    root.querySelectorAll('[data-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const id = (btn as HTMLElement).dataset.rename!;
        const s = this.account.farm.squishies.find((x) => x.id === id);
        const name = prompt('New name:', s?.name ?? '');
        if (name && renameSquishy(this.account, id, name)) {
          this.renderPanel();
          this.game?.setAccount(this.account);
        }
      });
    });

    root.querySelectorAll('[data-pet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.account) return;
        const id = (btn as HTMLElement).dataset.pet!;
        petSquishy(this.account, id);
        this.toast('So soft! 💕');
        this.renderPanel();
        this.renderHud();
      });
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
            <p>Higher workshop level = better chance of <strong>rainbow</strong>, <strong>sparkle</strong>, and <strong>ultra-soft</strong> squishies!</p>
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
    return `
      <div class="modal-backdrop">
        <div class="modal wide">
          <header>
            <h2>💕 Breeding Pen <span class="badge">Lv ${f.penLevel}</span></h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Pick two parents. Babies inherit a mix of traits — with surprises!</p>
          <div class="cost-row">
            <span>Breed cost: 🪙 ${cost}</span>
            <span>Selected: ${a && b ? '2/2 ready' : a || b ? '1/2' : '0/2'}</span>
          </div>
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
    const selected = f.squishies.find((s) => s.id === this.marketSelect);
    const value = selected ? sellValue(selected.traits, selected.generation) : 0;
    return `
      <div class="modal-backdrop">
        <div class="modal wide">
          <header>
            <h2>🏪 Market Stall</h2>
            <button class="icon-btn" data-close>×</button>
          </header>
          <p class="modal-lead">Sell extras for coins. Keep at least one squishy!</p>
          <div class="squish-grid">
            ${f.squishies.map((s) => this.cardHtml(s, {
              selected: s.id === this.marketSelect,
              pickAttr: 'data-market-pick',
              extra: `<div class="price">🪙 ${sellValue(s.traits, s.generation)}</div>`,
            })).join('') || emptyFarmMsg()}
          </div>
          <div class="modal-actions">
            <button class="btn primary big" id="sell-btn" ${selected ? '' : 'disabled'}>
              Sell${selected ? ` for ${value} coins` : ''}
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
            Crafted ${f.totalCrafted} · Bred ${f.totalBred} · Sold ${f.totalSold}
          </p>
          <div class="squish-grid">
            ${f.squishies.map((s) => this.cardHtml(s, {
              actions: `
                <button class="btn tiny" data-pet="${s.id}">Pet</button>
                <button class="btn tiny" data-rename="${s.id}">Rename</button>
              `,
            })).join('') || emptyFarmMsg()}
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
            <li><kbd>W A S D</kbd> or arrows — walk around the farm</li>
            <li><kbd>Q</kbd> / <kbd>E</kbd> — rotate camera · scroll to zoom</li>
            <li><kbd>F</kbd> — interact with Workshop, Pen, Market, Pasture</li>
            <li><kbd>P</kbd> — pet a nearby squishy (makes them happy!)</li>
            <li><kbd>I</kbd> — inventory · <kbd>U</kbd> upgrades · <kbd>H</kbd> help</li>
            <li><kbd>N</kbd> — next day (squishies age, free materials)</li>
            <li><kbd>Esc</kbd> — close menus</li>
          </ul>
          <div class="feature-box">
            <p><strong>Goal:</strong> Craft and breed the rarest, softest squishies. Rainbow + sparkle + ultra = legendary!</p>
            <p>Walk into glowing rings on the ground to use buildings.</p>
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
    return `
      <${tag} ${typeAttr} class="squish-card ${opts.selected ? 'selected' : ''}" ${pick}>
        <div class="squish-avatar" style="${colorStyle}">
          <img src="${SPECIES_ART[t.species]}" alt="${SPECIES_LABEL[t.species]}" />
        </div>
        <div class="squish-info">
          <div class="name">${escapeHtml(s.name)}</div>
          <div class="meta">${SPECIES_LABEL[t.species]} · Gen ${s.generation}</div>
          <div class="traits">${escapeHtml(t.size)} · ${escapeHtml(t.pattern)} · ${escapeHtml(t.softness)}</div>
          <div class="rarity rarity-${rarityLabel(t).toLowerCase()}">${rarityLabel(t)}</div>
          <div class="happy">😊 ${s.happiness}%</div>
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
