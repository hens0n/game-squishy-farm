import {
  COLOR_LABEL,
  COLOR_LIST,
  PATTERN_LABEL,
  PATTERN_LIST,
  SPECIES_LABEL,
  SPECIES_LIST,
} from '../data/catalog';
import type { Account, MarketOrder, Squishy } from '../data/types';
import { saveAccount } from './account';

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function uid(): string {
  return `ord_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/** Pure — safe to call from account factory (no saveAccount). */
export function generateMarketOrder(day: number): MarketOrder {
  const roll = Math.random();
  let species: MarketOrder['species'];
  let color: MarketOrder['color'];
  let pattern: MarketOrder['pattern'];
  let rewardCoins = 18;
  let rewardMaterials = 1;

  if (roll < 0.4) {
    species = pick(SPECIES_LIST.filter((s) => s !== 'star'));
    rewardCoins = 16 + Math.floor(Math.random() * 10);
  } else if (roll < 0.75) {
    color = pick(COLOR_LIST.filter((c) => c !== 'rainbow'));
    rewardCoins = 20 + Math.floor(Math.random() * 12);
  } else {
    species = pick(SPECIES_LIST);
    color = pick(COLOR_LIST.filter((c) => c !== 'rainbow'));
    if (Math.random() < 0.35) pattern = pick(PATTERN_LIST.filter((p) => p !== 'sparkle'));
    rewardCoins = 28 + Math.floor(Math.random() * 18);
    rewardMaterials = 2;
  }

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
    account.farm.marketOrder = generateMarketOrder(account.farm.day);
    saveAccount(account);
  }
  return account.farm.marketOrder;
}

export function refreshOrderIfStale(account: Account): void {
  const o = account.farm.marketOrder;
  if (!o || account.farm.day - o.dayCreated >= 2) {
    account.farm.marketOrder = generateMarketOrder(account.farm.day);
    saveAccount(account);
  }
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
  account.farm.squishies.splice(idx, 1);
  account.farm.coins += order.rewardCoins;
  account.farm.materials += order.rewardMaterials;
  account.farm.totalSold += 1;
  account.farm.marketOrder = generateMarketOrder(account.farm.day);
  saveAccount(account);
  return { ok: true, coins: order.rewardCoins, materials: order.rewardMaterials };
}
