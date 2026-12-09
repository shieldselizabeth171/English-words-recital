import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import type {
  CheckinRecord,
  DailyPlan,
  RankedWord,
  ReviewGrade,
  UserSettings,
  WordProgress,
} from '../types/vocab';

const scheduler = fsrs(
  generatorParameters({
    request_retention: 0.9,
    maximum_interval: 365,
    enable_fuzz: true,
    enable_short_term: true,
  })
);

export function getTodayDateStr(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function gradeToFsrsRating(grade: ReviewGrade): Grade {
  switch (grade) {
    case 'again':
      return Rating.Again;
    case 'hard':
      return Rating.Hard;
    case 'good':
      return Rating.Good;
    case 'easy':
      return Rating.Easy;
  }
}

/**
 * Hydrate a serialized Card (whose Date fields became ISO strings in JSON/IndexedDB).
 */
export function hydrateCard(card: Card | null | undefined): Card {
  if (!card) return createEmptyCard(new Date());
  return {
    ...card,
    due: card.due instanceof Date ? card.due : new Date(card.due),
    last_review: card.last_review
      ? card.last_review instanceof Date
        ? card.last_review
        : new Date(card.last_review)
      : undefined,
  };
}

/**
 * Preview next review interval labels for Again / Hard / Good / Easy buttons.
 */
export function previewReviewIntervals(
  card: Card | null | undefined,
  now: Date = new Date()
): Record<ReviewGrade, string> {
  const hydrated = hydrateCard(card);
  const outcomes = scheduler.repeat(hydrated, now);

  const fmt = (due: Date) => {
    const diffMs = Math.max(0, due.getTime() - now.getTime());
    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < 60) return `${Math.max(1, diffMin)} 分钟`;
    const diffHours = Math.round(diffMin / 60);
    if (diffHours < 24) return `${diffHours} 小时`;
    const diffDays = Math.round(diffHours / 24);
    if (diffDays < 30) return `${diffDays} 天`;
    const diffMonths = Math.round(diffDays / 30);
    return `${diffMonths} 个月`;
  };

  return {
    again: fmt(outcomes[Rating.Again].card.due),
    hard: fmt(outcomes[Rating.Hard].card.due),
    good: fmt(outcomes[Rating.Good].card.due),
    easy: fmt(outcomes[Rating.Easy].card.due),
  };
}

/**
 * Apply a user review rating to a word and return its updated WordProgress.
 */
export function applyWordReview(
  word: string,
  existing: WordProgress | undefined,
  grade: ReviewGrade,
  now: Date = new Date()
): { updated: WordProgress; isNewWord: boolean } {
  const isNewWord = !existing?.card || existing.reviewCount === 0;
  const currentCard = hydrateCard(existing?.card);
  const result = scheduler.next(currentCard, now, gradeToFsrsRating(grade));

  const nextCard = result.card;
  const isMastered =
    existing?.mastered ||
    (grade === 'easy' && nextCard.scheduled_days >= 21) ||
    (nextCard.state === State.Review && nextCard.scheduled_days >= 30);

  const updated: WordProgress = {
    word,
    card: nextCard,
    starred: existing?.starred ?? false,
    inExtraQueue: false, // once reviewed, remove from pending extra queue
    mastered: isMastered,
    note: existing?.note ?? '',
    contextSentence: existing?.contextSentence ?? '',
    contextPassageId: existing?.contextPassageId,
    reviewCount: (existing?.reviewCount ?? 0) + 1,
    lastReviewedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  return { updated, isNewWord };
}

/**
 * Estimate current memory retrievability (0..1) using FSRS forgetting curve formula.
 */
export function getWordRetrievability(
  card: Card | null | undefined,
  now: Date = new Date()
): number {
  if (!card) return 0;
  const hydrated = hydrateCard(card);
  if (hydrated.state === State.New) return 0;
  const r = scheduler.get_retrievability(hydrated, now, false);
  return typeof r === 'number' && !Number.isNaN(r) ? r : 0.5;
}

/**
 * Build today's scientific study plan combining:
 * 1. FSRS due reviews (capped by user's editable review limit or smart default)
 * 2. User's paragraph-collected extra queue words ("待背词列表")
 * 3. Highest-priority unseen words from multi-wordbook intersection ranking
 */
export function buildDailyPlan(
  settings: UserSettings,
  progressMap: Record<string, WordProgress>,
  rankedWords: RankedWord[],
  todayCheckin?: CheckinRecord,
  now: Date = new Date()
): DailyPlan {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const dueEntries: { word: string; retrievability: number; dueMs: number }[] = [];
  const extraQueueWords: string[] = [];

  for (const prog of Object.values(progressMap)) {
    if (prog.mastered) continue;
    if (prog.inExtraQueue && (!prog.card || prog.reviewCount === 0)) {
      extraQueueWords.push(prog.word);
    }
    if (prog.card && prog.reviewCount > 0) {
      const card = hydrateCard(prog.card);
      const lastReviewMs = prog.lastReviewedAt ? new Date(prog.lastReviewedAt).getTime() : 0;
      const reviewedEarlierDay = lastReviewMs < startOfToday.getTime();
      // Cards from previous days due anytime today are ready immediately;
      // Cards just reviewed today only re-enter the queue once their short-term step actually becomes due (<= now).
      const isDueNow = reviewedEarlierDay
        ? card.due.getTime() <= endOfToday.getTime()
        : card.due.getTime() <= now.getTime();
      if (isDueNow) {
        dueEntries.push({
          word: prog.word,
          retrievability: getWordRetrievability(card, now),
          dueMs: card.due.getTime(),
        });
      }
    }
  }

  // Most urgent (lowest retrievability / earliest due) reviews come first
  dueEntries.sort((a, b) => {
    if (a.retrievability !== b.retrievability) return a.retrievability - b.retrievability;
    return a.dueMs - b.dueMs;
  });

  const dueReviewWords = dueEntries.map((d) => d.word);
  const completedReviewToday = todayCheckin?.reviewWordsCount ?? 0;
  const completedNewToday = todayCheckin?.newWordsCount ?? 0;

  // Scientific suggested review cap: up to 3x daily new words (min 30) to keep workload healthy
  const suggestedReviewLimit = Math.max(
    Math.min(dueReviewWords.length + completedReviewToday, Math.max(30, settings.dailyNewLimit * 3)),
    dueReviewWords.length > 0 ? Math.min(dueReviewWords.length + completedReviewToday, 20) : 0
  );

  const effectiveReviewLimit =
    settings.dailyReviewLimitOverride !== null
      ? Math.max(0, settings.dailyReviewLimitOverride)
      : suggestedReviewLimit;

  const remainingReviewSlots = Math.max(0, effectiveReviewLimit - completedReviewToday);
  const cappedReviewWords = dueReviewWords.slice(0, remainingReviewSlots);

  // New words quota: extra queue first, then multi-wordbook ranked words
  const remainingNewSlots = Math.max(0, settings.dailyNewLimit - completedNewToday);
  const newWords: string[] = [];
  const pickedSet = new Set<string>(cappedReviewWords);

  for (const w of extraQueueWords) {
    if (newWords.length >= remainingNewSlots) break;
    if (!pickedSet.has(w)) {
      pickedSet.add(w);
      newWords.push(w);
    }
  }

  for (const rw of rankedWords) {
    if (newWords.length >= remainingNewSlots) break;
    const prog = progressMap[rw.word];
    if (prog && (prog.mastered || prog.reviewCount > 0)) continue;
    if (!pickedSet.has(rw.word)) {
      pickedSet.add(rw.word);
      newWords.push(rw.word);
    }
  }

  const todayAllTargets = [...cappedReviewWords, ...newWords];

  return {
    dueReviewWords,
    cappedReviewWords,
    totalDueCount: dueReviewWords.length,
    suggestedReviewLimit,
    effectiveReviewLimit,
    newWords,
    extraQueueWords,
    todayAllTargets,
    completedNewToday,
    completedReviewToday,
  };
}

/**
 * Build a dedicated drill queue for the user's Starred Words ("重点单词本专练").
 */
export function buildStarredDrillQueue(
  progressMap: Record<string, WordProgress>,
  now: Date = new Date()
): string[] {
  return Object.values(progressMap)
    .filter((p) => p.starred)
    .sort((a, b) => {
      // Weakest memory first so hardest starred words get drilled immediately
      const ra = a.card ? getWordRetrievability(a.card, now) : -1;
      const rb = b.card ? getWordRetrievability(b.card, now) : -1;
      if (ra !== rb) return ra - rb;
      return b.updatedAt.localeCompare(a.updatedAt);
    })
    .map((p) => p.word);
}

/**
 * Compute continuous streak days and 7-day projected retention curve points for SVG charts.
 */
export function computeStreak(
  checkins: Record<string, CheckinRecord>,
  now: Date = new Date()
): number {
  let streak = 0;
  const cursor = new Date(now);
  const todayStr = getTodayDateStr(cursor);
  // If today isn't checked in yet, allow counting streak up to yesterday
  const todayRec = checkins[todayStr];
  if (!todayRec || (todayRec.newWordsCount === 0 && todayRec.reviewWordsCount === 0 && todayRec.passagesRead === 0)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (true) {
    const key = getTodayDateStr(cursor);
    const rec = checkins[key];
    if (rec && (rec.newWordsCount > 0 || rec.reviewWordsCount > 0 || rec.passagesRead > 0)) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

/**
 * Evaluate whether today's daily study goal (all pending new words + capped due reviews)
 * has been fully completed without false positives when review targets still remain.
 */
export function evaluateDailyGoalCompleted(params: {
  prevGoalCompleted: boolean;
  dailyNewLimit: number;
  effectiveReviewLimit: number;
  prevPendingNewCount: number;
  prevPendingReviewCount: number;
  deltaNewWords: number;
  deltaReviewWords: number;
  nextNewWordsCount: number;
  nextReviewWordsCount: number;
}): boolean {
  if (params.prevGoalCompleted) return true;
  const hadTargets = params.prevPendingNewCount + params.prevPendingReviewCount > 0;
  const doneToday = params.nextNewWordsCount + params.nextReviewWordsCount;
  if (!hadTargets || doneToday <= 0) return false;
  const remainingNewByQuota = Math.max(0, params.dailyNewLimit - params.nextNewWordsCount);
  const remainingReviewByQuota = Math.max(0, params.effectiveReviewLimit - params.nextReviewWordsCount);
  const remainingNewActual = Math.min(
    remainingNewByQuota,
    Math.max(0, params.prevPendingNewCount - params.deltaNewWords)
  );
  const remainingReviewActual = Math.min(
    remainingReviewByQuota,
    Math.max(0, params.prevPendingReviewCount - params.deltaReviewWords)
  );
  return remainingNewActual === 0 && remainingReviewActual === 0;
}

/**
 * Compute aggregate Ebbinghaus / FSRS forgetting curve points over next 14 days
 * comparing "With Scientific Review" vs "Without Review".
 */
export function computeForgettingCurveSeries(
  progressMap: Record<string, WordProgress>,
  now: Date = new Date()
): { day: number; label: string; withReview: number; withoutReview: number }[] {
  const learnedCards = Object.values(progressMap)
    .filter((p) => p.card && p.reviewCount > 0)
    .map((p) => hydrateCard(p.card));

  // Average stability of learned words (default 3.2 days for new learners)
  const avgStability =
    learnedCards.length > 0
      ? learnedCards.reduce((sum, c) => sum + Math.max(0.5, c.stability || 1), 0) / learnedCards.length
      : 3.2;

  const days = [0, 1, 2, 4, 7, 10, 14];
  return days.map((day) => {
    // Classic Ebbinghaus unreviewed decay
    const withoutReview = Math.round(100 * Math.pow(1 + day / 1.8, -0.65));
    // FSRS stabilized retention with timely reviews
    const futureDate = new Date(now.getTime() + day * 86400000);
    let withReview: number;
    if (learnedCards.length >= 3) {
      const avgR =
        learnedCards.reduce((sum, c) => {
          const r = scheduler.get_retrievability(c, futureDate, false);
          return sum + (typeof r === 'number' && !Number.isNaN(r) ? r : 0.85);
        }, 0) / learnedCards.length;
      // Factor in scheduled review resets keeping retention near 85-93%
      withReview = Math.round(Math.max(82, Math.min(97, avgR * 100 + (day > 0 ? 12 : 0))));
    } else {
      const f = Math.pow(1 + day / (9 * Math.max(2, avgStability)), -1);
      withReview = Math.round(Math.max(84, Math.min(96, 84 + f * 12)));
    }
    return {
      day,
      label: day === 0 ? '今天' : `+${day}天`,
      withReview,
      withoutReview,
    };
  });
}
