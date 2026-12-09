import { describe, expect, it } from 'vitest';
import { getDefaultSettings } from '../../storage/db';
import { mergeSyncPayloads } from '../../storage/gistSync';
import type { CompactDictMap, SyncPayload, WordbookData, WordProgress } from '../../types/vocab';
import {
  applyWordReview,
  buildDailyPlan,
  buildStarredDrillQueue,
  computeStreak,
} from '../srsScheduler';
import { resolveLemma, tokenizePassage } from '../textTokenizer';
import { parseCustomWordbookFile, rankWordsAcrossBooks } from '../wordbookRanker';

const mockDict: CompactDictMap = {
  perceive: ['pəˈsiːv', 'pərˈsiːv', 'v. 察觉，理解', 'to notice or realize', 1200, 1100, 4, 1, 'd:perceived/p:perceived/i:perceiving'],
  resilient: ['rɪˈzɪliənt', 'rɪˈzɪliənt', 'adj. 有韧性的', 'able to recover quickly', 4200, 3900, 3, 0, ''],
  ephemeral: ['ɪˈfemərəl', 'ɪˈfemərəl', 'adj. 短暂的', 'lasting for a very short time', 14000, 13000, 1, 0, ''],
  abandon: ['əˈbændən', 'əˈbændən', 'v. 放弃', 'to leave completely', 1500, 1400, 4, 1, ''],
};

describe('Multi-wordbook intersection priority ranker', () => {
  it('strictly prioritizes words appearing across multiple selected wordbooks', () => {
    const gaokao: WordbookData = {
      id: 'gaokao',
      name: '高考 3500',
      shortName: '高考',
      category: '高中',
      description: '',
      color: '#111',
      wordCount: 3,
      words: ['and', 'abandon', 'perceive'],
    };
    const ielts: WordbookData = {
      id: 'ielts',
      name: '雅思核心',
      shortName: '雅思',
      category: '留学',
      description: '',
      color: '#222',
      wordCount: 4,
      words: ['and', 'ephemeral', 'resilient', 'perceive'],
    };

    const ranked = rankWordsAcrossBooks([gaokao, ielts], mockDict);
    expect(ranked[0].word).toBe('perceive');
    expect(ranked[0].overlapCount).toBe(2);
    expect(ranked[0].matchedBookNames).toEqual(['高考', '雅思']);
    // Elementary function word 'and' must be demoted below substantive words
    expect(ranked[ranked.length - 1].word).toBe('and');
    // Single-book high-freq word comes before single-book rare word
    const abandonIdx = ranked.findIndex((r) => r.word === 'abandon');
    const ephemeralIdx = ranked.findIndex((r) => r.word === 'ephemeral');
    expect(abandonIdx).toBeLessThan(ephemeralIdx);
  });

  it('parses custom CSV and TXT wordbooks cleanly', () => {
    const book = parseCustomWordbookFile('word,meaning\nresilient,有韧性的\npragmatic,务实的\n', 'hku.csv', '港大高频');
    expect(book.name).toBe('港大高频');
    expect(book.words).toEqual(['resilient', 'pragmatic']);
    expect(book.customEntries?.resilient?.zh).toBe('有韧性的');
  });
});

describe('FSRS scheduler & flexible daily review limit', () => {
  it('respects user override on daily review limit and prioritizes extraQueue new words', () => {
    const now = new Date('2026-12-09T10:00:00Z');
    const yesterday = new Date('2026-12-08T10:00:00Z');

    const { updated: due1 } = applyWordReview('perceive', undefined, 'again', yesterday);
    const { updated: due2 } = applyWordReview('abandon', undefined, 'again', yesterday);
    const { updated: due3 } = applyWordReview('resilient', undefined, 'again', yesterday);

    const extraQueued: WordProgress = {
      word: 'ephemeral',
      card: null,
      starred: true,
      inExtraQueue: true,
      mastered: false,
      note: '',
      contextSentence: 'Trends are ephemeral.',
      reviewCount: 0,
      updatedAt: now.toISOString(),
    };

    const progressMap: Record<string, WordProgress> = {
      perceive: due1,
      abandon: due2,
      resilient: due3,
      ephemeral: extraQueued,
    };

    const settings = {
      ...getDefaultSettings(),
      dailyNewLimit: 2,
      dailyReviewLimitOverride: 1, // User lowers daily review cap to 1 on busy school day
    };

    const plan = buildDailyPlan(settings, progressMap, [], undefined, now);
    expect(plan.totalDueCount).toBe(3);
    expect(plan.effectiveReviewLimit).toBe(1);
    expect(plan.cappedReviewWords).toHaveLength(1);
    expect(plan.newWords).toEqual(['ephemeral']);

    const starredDrill = buildStarredDrillQueue(progressMap, now);
    expect(starredDrill).toEqual(['ephemeral']);
  });

  it('computes continuous streak accurately', () => {
    const now = new Date('2026-12-09T12:00:00');
    const streak = computeStreak(
      {
        '2026-12-09': { date: '2026-12-09', newWordsCount: 5, reviewWordsCount: 0, passagesRead: 0, minutesSpent: 5, goalCompleted: false, updatedAt: '' },
        '2026-12-08': { date: '2026-12-08', newWordsCount: 10, reviewWordsCount: 5, passagesRead: 1, minutesSpent: 12, goalCompleted: true, updatedAt: '' },
        '2026-12-06': { date: '2026-12-06', newWordsCount: 10, reviewWordsCount: 0, passagesRead: 0, minutesSpent: 8, goalCompleted: true, updatedAt: '' },
      },
      now
    );
    expect(streak).toBe(2);
  });
});

describe('Paragraph tokenizer & lemmatization', () => {
  it('resolves inflected forms to canonical lemmas and highlights targets', () => {
    const lemmaMap = { perceived: 'perceive', perceiving: 'perceive' };
    expect(resolveLemma('Perceived', lemmaMap, mockDict)).toBe('perceive');

    const res = tokenizePassage('Students perceived resilient ideas clearly.', {
      lemmaMap,
      dictCore: mockDict,
      todayTargetSet: new Set(['perceive']),
      bookWordSet: new Set(['perceive', 'resilient']),
      progressMap: {},
      highlightMode: 'all-books',
    });

    const wordTokens = res.paragraphs[0].filter((t) => t.isWord);
    const perceivedTok = wordTokens.find((t) => t.raw === 'perceived');
    const resilientTok = wordTokens.find((t) => t.raw === 'resilient');
    expect(perceivedTok?.lemma).toBe('perceive');
    expect(perceivedTok?.highlight).toBe('today-target');
    expect(resilientTok?.highlight).toBe('in-books');
    expect(res.matchedTodayWords).toEqual(['perceive']);
  });
});

describe('GitHub Gist cross-device merge', () => {
  it('merges concurrent iPhone and iPad study records without losing check-in counts or notes', () => {
    const local: SyncPayload = {
      version: 1,
      exportedAt: '2026-12-09T09:00:00Z',
      settings: { dailyNewLimit: 20, updatedAt: '2026-12-09T09:00:00Z' },
      progress: {
        perceive: {
          word: 'perceive',
          card: null,
          starred: true,
          inExtraQueue: false,
          mastered: false,
          note: 'iPhone note',
          contextSentence: '',
          reviewCount: 2,
          updatedAt: '2026-12-09T08:00:00Z',
        },
      },
      checkins: {
        '2026-12-09': {
          date: '2026-12-09',
          newWordsCount: 12,
          reviewWordsCount: 5,
          passagesRead: 1,
          minutesSpent: 10,
          goalCompleted: false,
          updatedAt: '2026-12-09T08:00:00Z',
        },
      },
      customBooks: [],
      customPassages: [],
    };

    const remote: SyncPayload = {
      version: 1,
      exportedAt: '2026-12-09T10:00:00Z',
      settings: { dailyNewLimit: 25, updatedAt: '2026-12-09T10:00:00Z' },
      progress: {
        perceive: {
          word: 'perceive',
          card: null,
          starred: true,
          inExtraQueue: false,
          mastered: false,
          note: '',
          contextSentence: 'We perceive reality.',
          reviewCount: 3,
          updatedAt: '2026-12-09T10:00:00Z',
        },
      },
      checkins: {
        '2026-12-09': {
          date: '2026-12-09',
          newWordsCount: 8,
          reviewWordsCount: 14,
          passagesRead: 2,
          minutesSpent: 15,
          goalCompleted: true,
          updatedAt: '2026-12-09T10:00:00Z',
        },
      },
      customBooks: [],
      customPassages: [],
    };

    const merged = mergeSyncPayloads(local, remote);
    expect(merged.settings.dailyNewLimit).toBe(25);
    expect(merged.progress.perceive.reviewCount).toBe(3);
    expect(merged.progress.perceive.note).toBe('iPhone note');
    expect(merged.progress.perceive.contextSentence).toBe('We perceive reality.');
    expect(merged.checkins['2026-12-09'].newWordsCount).toBe(12);
    expect(merged.checkins['2026-12-09'].reviewWordsCount).toBe(14);
    expect(merged.checkins['2026-12-09'].goalCompleted).toBe(true);
  });
});
