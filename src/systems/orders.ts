import {
  COLOR_LABEL,
  COLOR_LIST,
  PATTERN_LABEL,
  PATTERN_LIST,
  rarityScore,
  SPECIES_LABEL,
  SPECIES_LIST,
} from '../data/catalog';
import type { Account, MarketOrder, Squishy } from '../data/types';
import { saveAccount } from './account';
import { recordDailyGoal } from './quests';

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function uid(): string {
  return `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const COMMON_SPECIES = SPECIES_LIST.filter((s) => s !== 'star');
const COMMON_COLORS = COLOR_LIST.filter((c) => c !== 'rainbow');
const COMMON_PATTERNS = PATTERN_LIST.filter((p) => p !== 'sparkle');
const SIMPLE_PATTERNS = PATTERN_LIST.filter((p) => p === 'solid' || p === 'spots' || p === 'stripes');

/** Pure — safe to call from account factory (no saveAccount). */
export function generateMarketOrder(day: number, totalCrafted = 4): MarketOrder {
  const earlyGame = totalCrafted < 4;
  const roll = Math.random();
  let species: MarketOrder['species'];
  let color: MarketOrder['color'];
  let pattern: MarketOrder['pattern'];
  let rewardCoins = 18;
  let rewardMaterials = 1;

  if (earlyGame) {
    // Friendly 1-trait orders excluding star & rare multi-trait combos
    if (roll < 0.5) {
      species = pick(COMMON_SPECIES);
      rewardCoins = 18 + Math.floor(Math.random() * 9);
    } else {
      color = pick(COMMON_COLORS);
      rewardCoins = 20 + Math.floor(Math.random() * 10);
    }
  } else if (roll < 0.34) {
    // 1-trait species
    species = pick(COMMON_SPECIES);
    rewardCoins = 20 + Math.floor(Math.random() * 10);
  } else if (roll < 0.64) {
    // 1-trait color
    color = pick(COMMON_COLORS);
    rewardCoins = 22 + Math.floor(Math.random() * 10);
  } else if (roll < 0.87) {
    // 2-trait combo (higher payout)
    species = pick(SPECIES_LIST);
    color = pick(COMMON_COLORS);
    rewardCoins = 38 + Math.floor(Math.random() * 16);
    rewardMaterials = 2;
  } else {
    // 3-trait combo (big payout!)
    species = pick(SPECIES_LIST);
    color = pick(COMMON_COLORS);
    pattern = pick(Math.random() < 0.7 ? SIMPLE_PATTERNS : COMMON_PATTERNS);
    rewardCoins = 58 + Math.floor(Math.random() * 24);
    rewardMaterials = 3;
  }

  // Scale rewards up cleanly for rarer requested traits
  if (species === 'star') rewardCoins += 16;
  if (pattern === 'hearts' || pattern === 'swirls') rewardCoins += 12;

  const bits: string[] = [];
  if (color) bits.push(COLOR_LABEL[color]);
  if (pattern) bits.push(PATTERN_LABEL[pattern]);
  if (species) bits.push(SPECIES_LABEL[species]);
  const label = bits.length ? bits.join(' ') : 'Any cute bun';

  return {
    id: uid(),
    species,
    color,
    pattern,
    rewardCoins,
    rewardMaterials,
    dayCreated: day,
    label,
  };
}

export function ensureMarketOrder(account: Account): MarketOrder {
  if (!account.farm.marketOrder) {
    account.farm.marketOrder = generateMarketOrder(account.farm.day, account.farm.totalCrafted);
    saveAccount(account);
  }
  return account.farm.marketOrder;
}

export function refreshOrderIfStale(account: Account, skipSave = false): void {
  const o = account.farm.marketOrder;
  if (!o || account.farm.day - o.dayCreated >= 2) {
    account.farm.marketOrder = generateMarketOrder(account.farm.day, account.farm.totalCrafted);
    if (!skipSave) saveAccount(account);
  }
}

export function skipMarketOrder(
  account: Account,
): { ok: true; order: MarketOrder } | { ok: false; reason: string } {
  if (account.farm.lastOrderSkipDay === account.farm.day) {
    return { ok: false, reason: 'Free skip already used today — sleep to refresh!' };
  }
  const prevLabel = account.farm.marketOrder?.label;
  let next = generateMarketOrder(account.farm.day, account.farm.totalCrafted);
  for (let i = 0; i < 4 && next.label === prevLabel; i++) {
    next = generateMarketOrder(account.farm.day, account.farm.totalCrafted);
  }
  account.farm.lastOrderSkipDay = account.farm.day;
  account.farm.marketOrder = next;
  saveAccount(account);
  return { ok: true, order: next };
}

export function orderMatches(order: MarketOrder, squishy: Squishy): boolean {
  if (order.species && squishy.traits.species !== order.species) return false;
  if (order.color && squishy.traits.color !== order.color) return false;
  if (order.pattern && squishy.traits.pattern !== order.pattern) return false;
  return true;
}

export function fulfillOrder(
  account: Account,
  squishyId: string,
): { ok: true; coins: number; materials: number } | { ok: false; reason: string } {
  const order = ensureMarketOrder(account);
  const idx = account.farm.squishies.findIndex((s) => s.id === squishyId);
  if (idx < 0) return { ok: false, reason: 'Friend not found.' };
  const s = account.farm.squishies[idx]!;
  if (s.favorite) return { ok: false, reason: 'That friend is a favorite — unlock them first.' };
  if (account.farm.squishies.length <= 1) {
    return { ok: false, reason: 'Keep at least one friend on the farm!' };
  }
  if (!orderMatches(order, s)) {
    return { ok: false, reason: `This order wants a ${order.label}.` };
  }
  const bonusCoins = rarityScore(s.traits) * 5 + Math.min(Math.max(0, s.generation - 1), 5) * 4;
  const totalCoins = order.rewardCoins + bonusCoins;
  account.farm.squishies.splice(idx, 1);
  account.farm.coins += totalCoins;
  account.farm.materials += order.rewardMaterials;
  account.farm.totalSold += 1;
  recordDailyGoal(account, 'order', 1, true);
  account.farm.marketOrder = generateMarketOrder(account.farm.day, account.farm.totalCrafted);
  saveAccount(account);
  return { ok: true, coins: totalCoins, materials: order.rewardMaterials };
}
