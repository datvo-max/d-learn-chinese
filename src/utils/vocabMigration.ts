import type { AIExampleResult, CardProgress, VocabFeedbackItem } from '../types/vocab';
import type { PersistedState } from './storage';
import { pickBetterCard } from './cloudSync';

export type IdMigrationMap = Record<string, number>;

/**
 * Migrates user learning progress, AI cache, and feedback history when duplicate
 * vocabulary entries are consolidated to a canonical ID, preserving the best SM-2 state.
 */
export function migratePersistedState(
  state: PersistedState,
  idMap: IdMigrationMap
): { state: PersistedState; changed: boolean } {
  if (!idMap || Object.keys(idMap).length === 0) {
    return { state, changed: false };
  }

  let changed = false;
  const nextProgress: Record<number, CardProgress> = {};

  for (const [rawId, card] of Object.entries(state.progress || {})) {
    const mappedId = idMap[rawId];
    const targetId = mappedId ?? Number(rawId);
    if (mappedId !== undefined && mappedId !== Number(rawId)) {
      changed = true;
    }
    const normalizedCard: CardProgress =
      card.id === targetId ? card : { ...card, id: targetId };
    const chosen = pickBetterCard(nextProgress[targetId], normalizedCard);
    if (chosen) {
      nextProgress[targetId] = chosen;
    }
  }

  const nextAiCache: Record<number, AIExampleResult> = {};
  for (const [rawId, entry] of Object.entries(state.aiCache || {})) {
    const mappedId = idMap[rawId];
    const targetId = mappedId ?? Number(rawId);
    if (mappedId !== undefined && mappedId !== Number(rawId)) {
      changed = true;
    }
    if (!nextAiCache[targetId]) {
      nextAiCache[targetId] = entry;
    }
  }

  let nextFeedbackLog: VocabFeedbackItem[] = state.feedbackLog || [];
  if (nextFeedbackLog.some((fb) => idMap[String(fb.wordId)] !== undefined)) {
    changed = true;
    nextFeedbackLog = nextFeedbackLog.map((fb) => {
      const mapped = idMap[String(fb.wordId)];
      return mapped !== undefined ? { ...fb, wordId: mapped } : fb;
    });
  }

  if (!changed) {
    return { state, changed: false };
  }

  return {
    changed: true,
    state: {
      ...state,
      progress: nextProgress,
      aiCache: nextAiCache,
      feedbackLog: nextFeedbackLog,
      updatedAt: Math.max(state.updatedAt || 0, Date.now()),
    },
  };
}
