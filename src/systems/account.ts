import type { Account, AccountsDb, FarmState, PlayerSettings, QuestProgress } from '../data/types';
import { generateMarketOrder } from './orders';

const DB_KEY = 'squishy-farm-accounts-v1';
const SESSION_KEY = 'squishy-farm-session';

function emptyQuestsLocal(): QuestProgress {
  return {
    craft: false,
    pet: false,
    gather: false,
    craftAgain: false,
    breed: false,
    dismissed: false,
    celebrated: {},
  };
}

export function defaultSettings(): PlayerSettings {
  return {
    soundEnabled: true,
    graphicsQuality: 'high',
  };
}

function emptyFarm(): FarmState {
  return {
    coins: 55,
    materials: 12,
    workshopLevel: 1,
    penLevel: 1,
    pastureLevel: 1,
    maxSquishies: 8,
    squishies: [],
    totalBred: 0,
    totalCrafted: 0,
    totalSold: 0,
    day: 1,
    collection: [],
    quests: emptyQuestsLocal(),
    marketOrder: generateMarketOrder(1),
    timeOfDay: 0.28, // morning
  };
}

function migrateFarm(raw: Partial<FarmState> | undefined): FarmState {
  const base = emptyFarm();
  if (!raw || typeof raw !== 'object') return base;
  const farm: FarmState = {
    ...base,
    ...raw,
    squishies: Array.isArray(raw.squishies)
      ? raw.squishies.map((s) => ({
          ...s,
          favorite: Boolean(s.favorite),
          happiness: typeof s.happiness === 'number' ? s.happiness : 70,
        }))
      : [],
    collection: Array.isArray(raw.collection) ? raw.collection : [],
    quests: raw.quests
      ? {
          craft: Boolean(raw.quests.craft),
          pet: Boolean(raw.quests.pet),
          gather: Boolean(raw.quests.gather),
          craftAgain: Boolean(raw.quests.craftAgain),
          breed: Boolean(raw.quests.breed),
          dismissed: Boolean(raw.quests.dismissed),
          celebrated: raw.quests.celebrated ?? {},
        }
      : emptyQuestsLocal(),
    marketOrder: raw.marketOrder ?? generateMarketOrder(raw.day ?? 1),
    timeOfDay: typeof raw.timeOfDay === 'number' ? raw.timeOfDay : 0.28,
  };
  // Infer early quests for legacy saves
  if (farm.totalCrafted >= 1) farm.quests.craft = true;
  if (farm.totalCrafted >= 2) farm.quests.craftAgain = true;
  if (farm.totalBred >= 1) farm.quests.breed = true;
  return farm;
}

function migrateAccount(raw: Account): Account {
  return {
    username: raw.username,
    passwordHash: raw.passwordHash ?? '',
    displayName: raw.displayName || raw.username,
    createdAt: raw.createdAt ?? Date.now(),
    farm: migrateFarm(raw.farm),
    isGuest: Boolean(raw.isGuest),
    settings: {
      ...defaultSettings(),
      ...(raw.settings ?? {}),
    },
  };
}

function loadDb(): AccountsDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return { version: 1, accounts: {} };
    const parsed = JSON.parse(raw) as AccountsDb;
    if (parsed.version !== 1 || !parsed.accounts) return { version: 1, accounts: {} };
    return parsed;
  } catch {
    return { version: 1, accounts: {} };
  }
}

function saveDb(db: AccountsDb): void {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

/** Tiny non-crypto hash — local kids game only */
export async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}::${password}::squishy`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function listUsernames(): string[] {
  return Object.keys(loadDb().accounts).sort();
}

export function listAccounts(): { username: string; displayName: string; isGuest: boolean }[] {
  const db = loadDb();
  return Object.values(db.accounts)
    .map((a) => ({
      username: a.username,
      displayName: a.displayName || a.username,
      isGuest: Boolean(a.isGuest),
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function registerAccount(
  username: string,
  password: string,
  displayName: string,
): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const name = username.trim().toLowerCase();
  if (name.length < 2 || name.length > 16) {
    return { ok: false, error: 'Username must be 2–16 characters.' };
  }
  if (!/^[a-z0-9_]+$/.test(name)) {
    return { ok: false, error: 'Use letters, numbers, or underscore only.' };
  }
  if (password.length < 3) {
    return { ok: false, error: 'Password must be at least 3 characters.' };
  }
  const db = loadDb();
  if (db.accounts[name]) {
    return { ok: false, error: 'That username is already taken on this computer.' };
  }
  const passwordHash = await hashPassword(password, name);
  const account: Account = {
    username: name,
    passwordHash,
    displayName: displayName.trim() || name,
    createdAt: Date.now(),
    farm: emptyFarm(),
    isGuest: false,
    settings: defaultSettings(),
  };
  db.accounts[name] = account;
  saveDb(db);
  setSession(name);
  return { ok: true, account };
}

/** One-tap kid profile — no password. */
export function createGuestProfile(
  displayName: string,
): { ok: true; account: Account } | { ok: false; error: string } {
  const label = displayName.trim().slice(0, 20) || 'Farmer';
  const slug =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 10) || 'kid';
  const db = loadDb();
  let name = `guest_${slug}`;
  let n = 1;
  while (db.accounts[name]) {
    n += 1;
    name = `guest_${slug}${n}`;
    if (n > 50) return { ok: false, error: 'Too many profiles — try a new name.' };
  }
  const account: Account = {
    username: name,
    passwordHash: '',
    displayName: label,
    createdAt: Date.now(),
    farm: emptyFarm(),
    isGuest: true,
    settings: defaultSettings(),
  };
  db.accounts[name] = account;
  saveDb(db);
  setSession(name);
  return { ok: true, account };
}

export function openProfile(username: string): { ok: true; account: Account } | { ok: false; error: string } {
  const account = getAccount(username);
  if (!account) return { ok: false, error: 'Profile not found.' };
  // Guests always open; password accounts need login
  if (!account.isGuest && account.passwordHash) {
    return { ok: false, error: 'password_required' };
  }
  setSession(account.username);
  return { ok: true, account };
}

export async function loginAccount(
  username: string,
  password: string,
): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const name = username.trim().toLowerCase();
  const db = loadDb();
  const raw = db.accounts[name];
  if (!raw) return { ok: false, error: 'No account with that name.' };
  const account = migrateAccount(raw);
  if (account.isGuest || !account.passwordHash) {
    setSession(name);
    db.accounts[name] = account;
    saveDb(db);
    return { ok: true, account };
  }
  const passwordHash = await hashPassword(password, name);
  if (passwordHash !== account.passwordHash) {
    return { ok: false, error: 'Wrong password.' };
  }
  setSession(name);
  db.accounts[name] = account;
  saveDb(db);
  return { ok: true, account };
}

export function setSession(username: string | null): void {
  if (username) localStorage.setItem(SESSION_KEY, username);
  else localStorage.removeItem(SESSION_KEY);
}

export function getSessionUsername(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

export function getAccount(username: string): Account | null {
  const raw = loadDb().accounts[username.trim().toLowerCase()];
  if (!raw) return null;
  return migrateAccount(raw);
}

export function saveAccount(account: Account): void {
  const db = loadDb();
  db.accounts[account.username] = account;
  saveDb(db);
}

export function logout(): void {
  setSession(null);
}

export function deleteAccount(username: string): void {
  const db = loadDb();
  delete db.accounts[username.trim().toLowerCase()];
  saveDb(db);
  if (getSessionUsername() === username.trim().toLowerCase()) setSession(null);
}

export function updateSettings(account: Account, patch: Partial<PlayerSettings>): void {
  account.settings = { ...defaultSettings(), ...account.settings, ...patch };
  saveAccount(account);
}
