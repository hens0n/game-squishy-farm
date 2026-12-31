import { QUEST_STEPS } from '../data/catalog';
import type {
  Account,
  DailyGoalKind,
  DailyGoalState,
  QuestProgress,
  QuestStepId,
} from '../data/types';
import { saveAccount } from './account';

export function emptyQuests(): QuestProgress {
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

export function ensureQuests(account: Account): QuestProgress {
  if (!account.farm.quests) {
    account.farm.quests = emptyQuests();
  }
  const q = account.farm.quests;
  q.celebrated ??= {};
  return q;
}

export function isQuestComplete(q: QuestProgress): boolean {
  return q.craft && q.pet && q.gather && q.craftAgain && q.breed;
}

export function currentQuestStep(q: QuestProgress): (typeof QUEST_STEPS)[number] | null {
  if (q.dismissed || isQuestComplete(q)) return null;
  for (const step of QUEST_STEPS) {
    if (!q[step.id]) return step;
  }
  return null;
}

export function markQuest(
  account: Account,
  step: QuestStepId,
  skipSave = false,
): {
  newlyCompleted: boolean;
  allDone: boolean;
  rewardCoins: number;
  rewardMaterials: number;
} {
  const q = ensureQuests(account);
  const was = q[step];
  if (was) {
    return {
      newlyCompleted: false,
      allDone: isQuestComplete(q),
      rewardCoins: 0,
      rewardMaterials: 0,
    };
  }
  q[step] = true;
  const def = QUEST_STEPS.find((s) => s.id === step);
  const rewardCoins = def?.rewardCoins ?? 0;
  const rewardMaterials = def?.rewardMaterials ?? 0;
  account.farm.coins += rewardCoins;
  account.farm.materials += rewardMaterials;
  if (!skipSave) saveAccount(account);
  const allDone = isQuestComplete(q);
  return { newlyCompleted: true, allDone, rewardCoins, rewardMaterials };
}

export function onCrafted(
  account: Account,
  skipSave = false,
): {
  newlyCompleted: boolean;
  allDone: boolean;
  rewardCoins: number;
  rewardMaterials: number;
  step: QuestStepId;
} {
  ensureQuests(account);
  if (account.farm.totalCrafted <= 1) {
    const r = markQuest(account, 'craft', skipSave);
    return { ...r, step: 'craft' };
  }
  const r = markQuest(account, 'craftAgain', skipSave);
  return { ...r, step: 'craftAgain' };
}

export function questProgressCount(q: QuestProgress): { done: number; total: number } {
  const total = QUEST_STEPS.length;
  let done = 0;
  for (const s of QUEST_STEPS) if (q[s.id]) done++;
  return { done, total };
}

export function dismissQuests(account: Account): void {
  ensureQuests(account).dismissed = true;
  saveAccount(account);
}

export function restoreQuests(account: Account): void {
  ensureQuests(account).dismissed = false;
  saveAccount(account);
}

export function takeCelebration(
  account: Account,
  key: QuestStepId | 'complete',
): boolean {
  const q = ensureQuests(account);
  q.celebrated ??= {};
  if (q.celebrated[key]) return false;
  q.celebrated[key] = true;
  saveAccount(account);
  return true;
}

// ─── Repeating post-tutorial daily goals ────────────────

interface DailyGoalConfig {
  kind: DailyGoalKind;
  emoji: string;
  label: string;
  target: number;
  rewardCoins: number;
  rewardMaterials: number;
}

const DAILY_GOAL_CONFIG: readonly DailyGoalConfig[] = [
  { kind: 'pet', emoji: '💕', label: 'Pet friends', target: 3, rewardCoins: 12, rewardMaterials: 2 },
  { kind: 'gather', emoji: '🌿', label: 'Gather fluff', target: 2, rewardCoins: 10, rewardMaterials: 3 },
  { kind: 'stamp', emoji: '📖', label: 'New album stamp', target: 1, rewardCoins: 18, rewardMaterials: 3 },
  { kind: 'order', emoji: '🎁', label: 'Fill a gift order', target: 1, rewardCoins: 24, rewardMaterials: 4 },
];

export function ensureDailyGoals(account: Account): DailyGoalState {
  const day = account.farm.day;
  const g = account.farm.dailyGoals;
  if (!g || typeof g !== 'object' || g.day !== day) {
    account.farm.dailyGoals = {
      day,
      pets: 0,
      gathers: 0,
      stamps: 0,
      orders: 0,
      claimed: {},
    };
  }
  account.farm.dailyGoals!.claimed ??= {};
  return account.farm.dailyGoals!;
}

export function recordDailyGoal(
  account: Account,
  kind: DailyGoalKind,
  amount = 1,
  skipSave = false,
): void {
  const g = ensureDailyGoals(account);
  const delta = Math.max(0, Math.floor(amount));
  if (delta === 0) return;
  if (kind === 'pet') g.pets += delta;
  else if (kind === 'gather') g.gathers += delta;
  else if (kind === 'stamp') g.stamps += delta;
  else if (kind === 'order') g.orders += delta;
  if (!skipSave) saveAccount(account);
}

function dailyProgressFor(g: DailyGoalState, kind: DailyGoalKind): number {
  if (kind === 'pet') return g.pets;
  if (kind === 'gather') return g.gathers;
  if (kind === 'stamp') return g.stamps;
  return g.orders;
}

export function getDailyGoalDefs(account: Account): {
  kind: DailyGoalKind;
  emoji: string;
  label: string;
  progress: number;
  target: number;
  rewardCoins: number;
  rewardMaterials: number;
  claimed: boolean;
}[] {
  const g = ensureDailyGoals(account);
  return DAILY_GOAL_CONFIG.map((cfg) => ({
    kind: cfg.kind,
    emoji: cfg.emoji,
    label: cfg.label,
    progress: Math.min(cfg.target, dailyProgressFor(g, cfg.kind)),
    target: cfg.target,
    rewardCoins: cfg.rewardCoins,
    rewardMaterials: cfg.rewardMaterials,
    claimed: Boolean(g.claimed[cfg.kind]),
  }));
}

export function claimDailyGoal(
  account: Account,
  kind: DailyGoalKind,
): { ok: true; coins: number; materials: number } | { ok: false; reason: string } {
  const g = ensureDailyGoals(account);
  const cfg = DAILY_GOAL_CONFIG.find((c) => c.kind === kind);
  if (!cfg) return { ok: false, reason: 'Unknown goal.' };
  if (g.claimed[kind]) return { ok: false, reason: 'Already claimed today!' };
  if (dailyProgressFor(g, kind) < cfg.target) {
    return { ok: false, reason: `Complete ${cfg.label.toLowerCase()} first!` };
  }
  g.claimed[kind] = true;
  account.farm.coins += cfg.rewardCoins;
  account.farm.materials += cfg.rewardMaterials;
  saveAccount(account);
  return { ok: true, coins: cfg.rewardCoins, materials: cfg.rewardMaterials };
}
