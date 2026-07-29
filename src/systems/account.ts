import type { Account, AccountsDb, FarmState } from '../data/types';

const DB_KEY = 'squishy-farm-accounts-v1';
const SESSION_KEY = 'squishy-farm-session';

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
  };
  db.accounts[name] = account;
  saveDb(db);
  setSession(name);
  return { ok: true, account };
}

export async function loginAccount(
  username: string,
  password: string,
): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const name = username.trim().toLowerCase();
  const db = loadDb();
  const account = db.accounts[name];
  if (!account) return { ok: false, error: 'No account with that name.' };
  const passwordHash = await hashPassword(password, name);
  if (passwordHash !== account.passwordHash) {
    return { ok: false, error: 'Wrong password.' };
  }
  setSession(name);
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
  return loadDb().accounts[username.trim().toLowerCase()] ?? null;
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
