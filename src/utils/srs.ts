import type { CardProgress, DailyStat, Rating } from '../types/vocab';

/**
 * Returns YYYY-MM-DD in the user's local timezone (avoids UTC midnight shift).
 */
export function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return getLocalDateStr(dt);
}

export function createInitialCard(id: number, today: string = getLocalDateStr()): CardProgress {
  return {
    id,
    repetitions: 0,
    interval: 0,
    easeFactor: 2.5,
    dueDate: today,
    lapses: 0,
    state: 'new',
  };
}

/**
 * Standard SM-2 Spaced Repetition calculation adapted for 4-button mobile study.
 */
export function computeNextSM2(
  prev: CardProgress | undefined,
  id: number,
  rating: Rating,
  today: string = getLocalDateStr()
): { next: CardProgress; reQueueInSession: boolean } {
  const card = prev ? { ...prev } : createInitialCard(id, today);
  let { repetitions, interval, easeFactor, lapses } = card;
  let reQueueInSession = false;

  if (rating === 1) {
    // Quên (Again): reset repetitions, re-queue within current session
    repetitions = 0;
    interval = 0;
    lapses += 1;
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    reQueueInSession = true;
  } else if (rating === 3) {
    // Khó (Hard)
    if (repetitions === 0) {
      repetitions = 1;
      interval = 1;
    } else if (repetitions === 1) {
      repetitions = 2;
      interval = 3;
    } else {
      repetitions += 1;
      interval = Math.max(interval + 1, Math.round(interval * 1.2));
    }
    easeFactor = Math.max(1.3, easeFactor - 0.14);
  } else if (rating === 4) {
    // Tốt (Good)
    if (repetitions === 0) {
      repetitions = 1;
      interval = 1;
    } else if (repetitions === 1) {
      repetitions = 2;
      interval = 6;
    } else {
      repetitions += 1;
      interval = Math.round(interval * easeFactor);
    }
  } else {
    // Dễ (Easy)
    if (repetitions === 0) {
      repetitions = 1;
      interval = 4;
    } else if (repetitions === 1) {
      repetitions = 2;
      interval = 8;
    } else {
      repetitions += 1;
      interval = Math.round(interval * easeFactor * 1.3);
    }
    easeFactor = Math.min(3.0, easeFactor + 0.15);
  }

  const dueDate = interval === 0 ? today : addDays(today, interval);

  let state: CardProgress['state'] = 'learning';
  if (interval >= 21 && repetitions >= 3) {
    state = 'mastered';
  } else if (repetitions >= 2) {
    state = 'review';
  }

  return {
    next: {
      id,
      repetitions,
      interval,
      easeFactor: Number(easeFactor.toFixed(2)),
      dueDate,
      lastReviewed: today,
      lapses,
      state,
    },
    reQueueInSession,
  };
}

export function formatIntervalLabel(days: number, rating: Rating): string {
  if (rating === 1 || days === 0) return 'Học lại ngay';
  if (days === 1) return '1 ngày';
  if (days < 30) return `${days} ngày`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} tháng`;
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `${years} năm`;
}

export function previewIntervals(
  prev: CardProgress | undefined,
  id: number,
  today: string = getLocalDateStr()
): Record<Rating, string> {
  const ratings: Rating[] = [1, 3, 4, 5];
  const out = {} as Record<Rating, string>;
  for (const r of ratings) {
    const { next } = computeNextSM2(prev, id, r, today);
    out[r] = formatIntervalLabel(next.interval, r);
  }
  return out;
}

export function calculateStreak(dailyStats: Record<string, DailyStat>, today: string = getLocalDateStr()): {
  current: number;
  best: number;
} {
  const activeDates = Object.values(dailyStats)
    .filter((d) => d.newLearned + d.reviewed > 0)
    .map((d) => d.date)
    .sort();

  if (activeDates.length === 0) return { current: 0, best: 0 };

  const activeSet = new Set(activeDates);

  // Best streak across all history
  let best = 0;
  let run = 0;
  let prevDate = '';
  for (const dt of activeDates) {
    if (!prevDate || addDays(prevDate, 1) === dt) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevDate = dt;
  }

  // Current streak ending today or yesterday
  let current = 0;
  let cursor = activeSet.has(today) ? today : addDays(today, -1);
  while (activeSet.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  return { current, best };
}
