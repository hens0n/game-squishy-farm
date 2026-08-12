import { collectionKey, SPECIES_LABEL, COLOR_LABEL, PATTERN_LABEL } from '../data/catalog';
import type { Account, SquishyTraits } from '../data/types';
import { SPECIES_LIST, COLOR_LIST } from '../data/catalog';
import { saveAccount } from './account';

export function ensureCollection(account: Account): string[] {
  if (!Array.isArray(account.farm.collection)) {
    account.farm.collection = [];
  }
  return account.farm.collection;
}

/** Record a stamp; returns true if new discovery. */
export function discoverTraits(account: Account, traits: SquishyTraits): boolean {
  const key = collectionKey(traits);
  const col = ensureCollection(account);
  if (col.includes(key)) return false;
  col.push(key);
  saveAccount(account);
  return true;
}

export function syncCollectionFromFarm(account: Account): void {
  const col = ensureCollection(account);
  let changed = false;
  for (const s of account.farm.squishies) {
    const key = collectionKey(s.traits);
    if (!col.includes(key)) {
      col.push(key);
      changed = true;
    }
  }
  if (changed) saveAccount(account);
}

export function collectionStats(account: Account): {
  found: number;
  total: number;
  percent: number;
} {
  const found = ensureCollection(account).length;
  // Practical album goal: species × colors × main patterns
  const practicalTotal = SPECIES_LIST.length * COLOR_LIST.length * 3;
  const total = Math.max(practicalTotal, found);
  return {
    found,
    total,
    percent: Math.min(100, Math.round((found / Math.max(1, total)) * 100)),
  };
}

export function formatStamp(key: string): { species: string; color: string; pattern: string; emoji: string } {
  const [sp, col, pat] = key.split('|');
  const species = (sp ?? 'blob') as keyof typeof SPECIES_LABEL;
  const color = (col ?? 'pink') as keyof typeof COLOR_LABEL;
  const pattern = (pat ?? 'solid') as keyof typeof PATTERN_LABEL;
  return {
    species: SPECIES_LABEL[species] ?? sp ?? '?',
    color: COLOR_LABEL[color] ?? col ?? '?',
    pattern: PATTERN_LABEL[pattern] ?? pat ?? '?',
    emoji: '🥟',
  };
}

export { collectionKey };
