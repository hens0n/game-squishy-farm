import { BASE_SQUISHY_CAPACITY, DEFAULT_FARMER_STYLE, WEATHER_LIST } from '../data/catalog';
import type {
  AccessoryId,
  Account,
  AccountsDb,
  ColorId,
  DailyGoalState,
  FarmerStyle,
  FarmState,
  PatternId,
  PlayerSettings,
  QuestProgress,
  Species,
  TouchControlsMode,
  WeatherId,
} from '../data/types';
import { generateMarketOrder } from './orders';

const DB_KEY = 'squishy-farm-accounts-v1';
const DB_CORRUPT_BACKUP_KEY = 'squishy-farm-accounts-v1-corrupt-backup';
const SESSION_KEY = 'squishy-farm-session';

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function storageRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors (private browsing / quota)
  }
}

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

function emptyDailyGoals(day: number): DailyGoalState {
  return {
    day,
    pets: 0,
    gathers: 0,
    stamps: 0,
    orders: 0,
    claimed: {},
  };
}

function safeMeadowCoords(): { x: number; z: number } {
  for (let i = 0; i < 12; i++) {
    const x = (Math.random() - 0.5) * 16;
    const z = -5 + Math.random() * 11;
    // Keep clear of center cottage/porch footprint
    if (Math.hypot(x, z - 2) > 3.6) return { x, z };
  }
  return { x: -5.5, z: 2.5 };
}

export function defaultSettings(): PlayerSettings {
  return {
    soundEnabled: true,
    musicEnabled: true,
    soundVolume: 0.85,
    graphicsQuality: 'high',
    showTouchControls: 'auto',
    showGuide: true,
  };
}

export function defaultFarmerStyle(): FarmerStyle {
  return { ...DEFAULT_FARMER_STYLE };
}

function emptyFarm(): FarmState {
  return {
    coins: 55,
    materials: 12,
    workshopLevel: 1,
    penLevel: 1,
    pastureLevel: 1,
    maxSquishies: BASE_SQUISHY_CAPACITY,
    squishies: [],
    totalBred: 0,
    totalCrafted: 0,
    totalSold: 0,
    day: 1,
    collection: [],
    quests: emptyQuestsLocal(),
    marketOrder: generateMarketOrder(1, 0),
    timeOfDay: 0.28, // morning
    lastGatherAt: 0,
    lastOrderSkipDay: 0,
    dailyGoals: emptyDailyGoals(1),
    albumMilestones: [],
    weather: 'sunny',
    carriedSquishyId: null,
  };
}

function numOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function migrateFarm(raw: Partial<FarmState> | undefined): FarmState {
  const base = emptyFarm();
  if (!raw || typeof raw !== 'object') return base;
  const day = Math.max(1, Math.floor(numOr(raw.day, base.day)));
  const totalCrafted = Math.max(0, Math.floor(numOr(raw.totalCrafted, 0)));
  const totalBred = Math.max(0, Math.floor(numOr(raw.totalBred, 0)));
  const totalSold = Math.max(0, Math.floor(numOr(raw.totalSold, 0)));
  const rawDaily = raw.dailyGoals;
  const dailyGoals: DailyGoalState =
    rawDaily && typeof rawDaily === 'object' && numOr(rawDaily.day, -1) === day
      ? {
          day,
          pets: Math.max(0, Math.floor(numOr(rawDaily.pets, 0))),
          gathers: Math.max(0, Math.floor(numOr(rawDaily.gathers, 0))),
          stamps: Math.max(0, Math.floor(numOr(rawDaily.stamps, 0))),
          orders: Math.max(0, Math.floor(numOr(rawDaily.orders, 0))),
          claimed:
            rawDaily.claimed && typeof rawDaily.claimed === 'object' ? { ...rawDaily.claimed } : {},
        }
      : emptyDailyGoals(day);

  const lastGatherAt = Math.max(0, numOr(raw.lastGatherAt, 0));
  const lastOrderSkipDay = Math.max(0, Math.floor(numOr(raw.lastOrderSkipDay, 0)));
  const maxSquishies = Math.max(BASE_SQUISHY_CAPACITY, Math.floor(numOr(raw.maxSquishies, BASE_SQUISHY_CAPACITY)));

  const farm: FarmState = {
    ...base,
    ...raw,
    coins: Math.max(0, Math.floor(numOr(raw.coins, base.coins))),
    materials: Math.max(0, Math.floor(numOr(raw.materials, base.materials))),
    workshopLevel: Math.min(3, Math.max(1, Math.floor(numOr(raw.workshopLevel, 1)))),
    penLevel: Math.min(3, Math.max(1, Math.floor(numOr(raw.penLevel, 1)))),
    pastureLevel: Math.min(3, Math.max(1, Math.floor(numOr(raw.pastureLevel, 1)))),
    maxSquishies,
    totalBred,
    totalCrafted,
    totalSold,
    day,
    squishies: Array.isArray(raw.squishies)
      ? raw.squishies
          .filter((s) => s && typeof s === 'object' && typeof s.id === 'string')
          .map((s) => {
            const safe = safeMeadowCoords();
            const x = Number.isFinite(s.x) ? s.x : safe.x;
            const z = Number.isFinite(s.z) ? s.z : safe.z;
            return {
              ...s,
              x,
              z,
              age: Math.max(0, Math.floor(numOr(s.age, 0))),
              generation: Math.max(1, Math.floor(numOr(s.generation, 1))),
              favorite: Boolean(s.favorite),
              happiness: Math.min(100, Math.max(0, numOr(s.happiness, 70))),
              accessory: (s.accessory ?? 'none') as AccessoryId,
            };
          })
      : [],
    collection: Array.isArray(raw.collection)
      ? raw.collection.filter((k): k is string => typeof k === 'string')
      : [],
    quests: raw.quests
      ? {
          craft: Boolean(raw.quests.craft),
          pet: Boolean(raw.quests.pet),
          gather: Boolean(raw.quests.gather),
          craftAgain: Boolean(raw.quests.craftAgain),
          breed: Boolean(raw.quests.breed),
          dismissed: Boolean(raw.quests.dismissed),
          celebrated:
            raw.quests.celebrated && typeof raw.quests.celebrated === 'object'
              ? { ...raw.quests.celebrated }
              : {},
        }
      : emptyQuestsLocal(),
    marketOrder:
      raw.marketOrder && typeof raw.marketOrder === 'object'
        ? raw.marketOrder
        : generateMarketOrder(day, totalCrafted),
    timeOfDay: ((numOr(raw.timeOfDay, 0.28) % 1) + 1) % 1,
    lastGatherAt,
    lastOrderSkipDay,
    dailyGoals,
    albumMilestones: Array.isArray(raw.albumMilestones)
      ? raw.albumMilestones.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      : [],
    weather: WEATHER_LIST.includes(raw.weather as WeatherId) ? (raw.weather as WeatherId) : 'sunny',
    carriedSquishyId: typeof raw.carriedSquishyId === 'string' ? raw.carriedSquishyId : null,
  };

  // Infer early quests for legacy saves
  if (farm.totalCrafted >= 1) farm.quests.craft = true;
  if (farm.totalCrafted >= 2) farm.quests.craftAgain = true;
  if (farm.totalBred >= 1) farm.quests.breed = true;
  if (farm.totalCrafted >= 2 || farm.totalBred >= 1 || farm.totalSold >= 1) {
    farm.quests.pet = true;
  }
  if (farm.lastGatherAt && farm.lastGatherAt > 0) {
    farm.quests.gather = true;
  } else if (farm.pastureLevel > 1 || farm.totalCrafted >= 2 || farm.totalBred >= 1) {
    farm.quests.gather = true;
  }
  return farm;
}

function normalizeSettings(raw: Partial<PlayerSettings> | undefined): PlayerSettings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const vol = numOr(raw.soundVolume, base.soundVolume ?? 0.85);
  const touch: TouchControlsMode =
    raw.showTouchControls === 'on' || raw.showTouchControls === 'off' || raw.showTouchControls === 'auto'
      ? raw.showTouchControls
      : 'auto';
  return {
    soundEnabled: raw.soundEnabled !== false,
    musicEnabled: raw.musicEnabled !== false,
    soundVolume: Math.min(1, Math.max(0, vol)),
    graphicsQuality: raw.graphicsQuality === 'low' ? 'low' : 'high',
    showTouchControls: touch,
    showGuide: raw.showGuide !== false,
  };
}

function normalizeFarmerStyle(raw: Partial<FarmerStyle> | undefined): FarmerStyle {
  const base = defaultFarmerStyle();
  if (!raw || typeof raw !== 'object') return base;
  return {
    hairColor: typeof raw.hairColor === 'string' ? raw.hairColor : base.hairColor,
    overallColor: typeof raw.overallColor === 'string' ? raw.overallColor : base.overallColor,
    blouseColor: typeof raw.blouseColor === 'string' ? raw.blouseColor : base.blouseColor,
    hatColor: typeof raw.hatColor === 'string' ? raw.hatColor : base.hatColor,
    bowColor: typeof raw.bowColor === 'string' ? raw.bowColor : base.bowColor,
  };
}

function migrateAccount(raw: Account): Account {
  return {
    username: raw.username,
    passwordHash: raw.passwordHash ?? '',
    displayName: raw.displayName || raw.username,
    createdAt: numOr(raw.createdAt, Date.now()),
    farm: migrateFarm(raw.farm),
    isGuest: Boolean(raw.isGuest),
    settings: normalizeSettings(raw.settings),
    farmerStyle: normalizeFarmerStyle(raw.farmerStyle),
    avatarSquishy: raw.avatarSquishy,
  };
}

function loadDb(): AccountsDb {
  const raw = storageGet(DB_KEY);
  if (!raw) return { version: 1, accounts: {} };
  try {
    const parsed = JSON.parse(raw) as AccountsDb;
    if (!parsed || parsed.version !== 1 || !parsed.accounts || typeof parsed.accounts !== 'object') {
      storageSet(DB_CORRUPT_BACKUP_KEY, raw);
      return { version: 1, accounts: {} };
    }
    return parsed;
  } catch {
    storageSet(DB_CORRUPT_BACKUP_KEY, raw);
    return { version: 1, accounts: {} };
  }
}

function saveDb(db: AccountsDb): void {
  storageSet(DB_KEY, JSON.stringify(db));
}

function fallbackHashPassword(password: string, salt: string): string {
  const input = `${salt}::${password}::squishy`;
  let h1 = 0x811c9dc5 >>> 0; // FNV-1a
  let h2 = 5381 >>> 0; // DJB2
  for (let round = 0; round < 64; round++) {
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 = (Math.imul(h2, 33) ^ ch) >>> 0;
    }
    h1 ^= round;
    h2 = Math.imul(h2 ^ h1, 0x85ebca6b) >>> 0;
  }
  return `fb:${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** Tiny local hash — SHA-256 when WebCrypto is available, deterministic fallback on LAN HTTP. */
export async function hashPassword(password: string, salt: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const data = new TextEncoder().encode(`${salt}::${password}::squishy`);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return fallbackHashPassword(password, salt);
    }
  }
  return fallbackHashPassword(password, salt);
}

export function listUsernames(): string[] {
  return Object.keys(loadDb().accounts).sort();
}

export function listAccounts(): {
  username: string;
  displayName: string;
  isGuest: boolean;
  avatarSquishy?: { species: Species; color: ColorId; pattern: PatternId };
}[] {
  const db = loadDb();
  return Object.values(db.accounts)
    .map((a) => ({
      username: a.username,
      displayName: a.displayName || a.username,
      isGuest: Boolean(a.isGuest),
      avatarSquishy: a.avatarSquishy ?? (a.farm?.squishies?.[0]?.traits
        ? {
            species: a.farm.squishies[0].traits.species,
            color: a.farm.squishies[0].traits.color,
            pattern: a.farm.squishies[0].traits.pattern,
          }
        : undefined),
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

export function openProfile(
  username: string,
): { ok: true; account: Account } | { ok: false; error: string } {
  const key = username.trim().toLowerCase();
  const db = loadDb();
  const raw = db.accounts[key];
  if (!raw) return { ok: false, error: 'Profile not found.' };
  const account = migrateAccount(raw);
  // Guests always open; password accounts need login
  if (!account.isGuest && account.passwordHash) {
    return { ok: false, error: 'password_required' };
  }
  db.accounts[account.username] = account;
  saveDb(db);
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
  const expected = account.passwordHash.startsWith('fb:')
    ? fallbackHashPassword(password, name)
    : await hashPassword(password, name);
  if (expected !== account.passwordHash) {
    return { ok: false, error: 'Wrong password.' };
  }
  setSession(name);
  db.accounts[name] = account;
  saveDb(db);
  return { ok: true, account };
}

export function setSession(username: string | null): void {
  if (username) storageSet(SESSION_KEY, username);
  else storageRemove(SESSION_KEY);
}

export function getSessionUsername(): string | null {
  return storageGet(SESSION_KEY);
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
  const key = username.trim().toLowerCase();
  const db = loadDb();
  delete db.accounts[key];
  saveDb(db);
  if (getSessionUsername() === key) setSession(null);
}

export function updateSettings(account: Account, patch: Partial<PlayerSettings>): void {
  account.settings = normalizeSettings({ ...defaultSettings(), ...account.settings, ...patch });
  saveAccount(account);
}

export function updateFarmerStyle(account: Account, patch: Partial<FarmerStyle>): void {
  account.farmerStyle = normalizeFarmerStyle({
    ...defaultFarmerStyle(),
    ...account.farmerStyle,
    ...patch,
  });
  saveAccount(account);
}

export function updateProfileAvatar(
  account: Account,
  avatar: { species: Species; color: ColorId; pattern: PatternId },
): void {
  account.avatarSquishy = { ...avatar };
  saveAccount(account);
}

export function exportAccountJson(account: Account): string {
  return JSON.stringify(
    {
      app: 'squishy-farm',
      version: 1,
      exportedAt: Date.now(),
      account,
    },
    null,
    2,
  );
}

export function importAccountJson(
  rawText: string,
  targetUsername?: string,
): { ok: true; account: Account } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as { app?: string; account?: Account } | Account;
    const rawAcc =
      parsed && typeof parsed === 'object' && 'account' in parsed && parsed.account
        ? parsed.account
        : (parsed as Account);
    if (!rawAcc || typeof rawAcc !== 'object' || !rawAcc.farm || typeof rawAcc.farm !== 'object') {
      return { ok: false, error: 'That file does not look like a Squishy Farm save.' };
    }
    const migrated = migrateAccount({
      ...rawAcc,
      username: targetUsername || rawAcc.username || 'restored_farm',
    });
    const db = loadDb();
    db.accounts[migrated.username] = migrated;
    saveDb(db);
    return { ok: true, account: migrated };
  } catch {
    return { ok: false, error: 'Could not read that save file.' };
  }
}
