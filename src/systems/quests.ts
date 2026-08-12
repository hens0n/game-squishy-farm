import { QUEST_STEPS } from '../data/catalog';
import type { Account, QuestProgress, QuestStepId } from '../data/types';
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
): { newlyCompleted: boolean; allDone: boolean } {
  const q = ensureQuests(account);
  const was = q[step];
  q[step] = true;
  saveAccount(account);
  const allDone = isQuestComplete(q);
  return { newlyCompleted: !was, allDone };
}

export function onCrafted(account: Account): { newlyCompleted: boolean; allDone: boolean; step?: QuestStepId } {
  ensureQuests(account);
  if (account.farm.totalCrafted <= 1) {
    const r = markQuest(account, 'craft');
    return { ...r, step: 'craft' };
  }
  const r = markQuest(account, 'craftAgain');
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
