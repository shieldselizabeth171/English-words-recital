import { describe, expect, it } from 'vitest';
import { getDefaultSettings } from '../../storage/db';
import { mergeSyncPayloads, stripLocalOnlySettings } from '../../storage/gistSync';
import type { CompactDictMap, SyncPayload, WordbookData, WordProgress } from '../../types/vocab';
import {
  applyWordReview,
  buildDailyPlan,
  buildStarredDrillQueue,
  computeStreak,
} from '../srsScheduler';
import { resolveLemma, tokenizePassage } from '../textTokenizer';
import {
  isFilteredBasicWord,
  parseCustomWordbookFile,
  PLACEMENT_QUIZ_BANDS,
  rankWordsAcrossBooks,
  recommendFilterLevelFromQuiz,
} from '../wordbookRanker';

const mockDict: CompactDictMap = {
  perceive: ['pəˈsiːv', 'pərˈsiːv', 'v. 察觉，理解', 'to notice or realize', 1200, 1100, 4, 1, 'd:perceived/p:perceived/i:perceiving'],
  resilient: ['rɪˈzɪliənt', 'rɪˈzɪliənt', 'adj. 有韧性的', 'able to recover quickly', 4200, 3900, 3, 0, ''],
  ephemeral: ['ɪˈfemərəl', 'ɪˈfemərəl', 'adj. 短暂的', 'lasting for a very short time', 14000, 13000, 1, 0, ''],
  abandon: ['əˈbændən', 'əˈbændən', 'v. 放弃', 'to leave completely', 1500, 1400, 4, 1, ''],
  able: ['ˈeɪbl', 'ˈeɪbl', 'adj. 能够的', 'having power or skill', 280, 290, 5, 1, ''],
  capacity: ['kəˈpæsəti', 'kəˈpæsəti', 'n. 容量，能力', 'the ability to hold or produce', 1700, 1800, 4, 1, ''],
  advocate: ['ˈædvəkeɪt', 'ˈædvəkeɪt', 'v. 提倡，拥护', 'to publicly support', 2700, 2600, 3, 1, ''],
  scrutiny: ['ˈskruːtəni', 'ˈskruːtəni', 'n. 仔细审查', 'critical observation', 6800, 6900, 2, 0, ''],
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
    // Single-book high-ROI word comes before single-book ultra-rare word
    const abandonIdx = ranked.findIndex((r) => r.word === 'abandon');
    const ephemeralIdx = ranked.findIndex((r) => r.word === 'ephemeral');
    expect(abandonIdx).toBeLessThan(ephemeralIdx);
  });

  it('filters elementary/zk/high-frequency words according to VocabFilterLevel', () => {
    const zkSet = new Set(['able', 'abandon']);
    expect(isFilteredBasicWord('able', mockDict, 'none', zkSet)).toBe(false);
    expect(isFilteredBasicWord('able', mockDict, 'zk-basic', zkSet)).toBe(true);
    expect(isFilteredBasicWord('perceive', mockDict, 'zk-basic', zkSet)).toBe(false);
    // perceive has rank 1100 <= 1500 -> skipped in highschool & academic tiers
    expect(isFilteredBasicWord('perceive', mockDict, 'highschool', zkSet)).toBe(true);
    // capacity has rank 1700 (between 1501 and 2500) -> kept in highschool, skipped in academic
    expect(isFilteredBasicWord('capacity', mockDict, 'highschool', zkSet)).toBe(false);
    expect(isFilteredBasicWord('capacity', mockDict, 'academic', zkSet)).toBe(true);
    // advocate (2600) and scrutiny (6800) remain across all tiers
    expect(isFilteredBasicWord('advocate', mockDict, 'academic', zkSet)).toBe(false);

    const book: WordbookData = {
      id: 'test',
      name: 'Test',
      shortName: 'T',
      category: 'Test',
      description: '',
      color: '#000',
      wordCount: 5,
      words: ['and', 'able', 'perceive', 'capacity', 'advocate'],
    };

    const hsRanked = rankWordsAcrossBooks([book], mockDict, {
      filterLevel: 'highschool',
      strategy: 'academic-roi',
      zkSet,
    }).map((r) => r.word);
    expect(hsRanked).not.toContain('and');
    expect(hsRanked).not.toContain('able');
    expect(hsRanked).not.toContain('perceive');
    expect(hsRanked).toContain('capacity');
    expect(hsRanked).toContain('advocate');

    const acadRanked = rankWordsAcrossBooks([book], mockDict, {
      filterLevel: 'academic',
      strategy: 'academic-roi',
      zkSet,
    }).map((r) => r.word);
    expect(acadRanked).toEqual(['advocate']);
  });

  it('switches ordering between academic-roi and challenge-first strategies', () => {
    const book: WordbookData = {
      id: 'test',
      name: 'Test',
      shortName: 'T',
      category: 'Test',
      description: '',
      color: '#000',
      wordCount: 8,
      words: ['z1', 'z2', 'z3', 'advocate', 'scrutiny', 'z6', 'z7', 'z8'],
    };

    const roiRanked = rankWordsAcrossBooks([book], mockDict, {
      filterLevel: 'highschool',
      strategy: 'academic-roi',
    }).map((r) => r.word);
    expect(roiRanked.indexOf('advocate')).toBeLessThan(roiRanked.indexOf('scrutiny'));

    const challengeRanked = rankWordsAcrossBooks([book], mockDict, {
      filterLevel: 'highschool',
      strategy: 'challenge-first',
    }).map((r) => r.word);
    expect(challengeRanked.indexOf('scrutiny')).toBeLessThan(challengeRanked.indexOf('advocate'));
  });

  it('recommends appropriate filter levels across all 4 placement quiz tiers', () => {
    const b1 = PLACEMENT_QUIZ_BANDS[0].words;
    const b2 = PLACEMENT_QUIZ_BANDS[1].words;
    const b3 = PLACEMENT_QUIZ_BANDS[2].words;
    const b4 = PLACEMENT_QUIZ_BANDS[3].words;

    expect(recommendFilterLevelFromQuiz(new Set(b1.slice(0, 2))).level).toBe('none');
    expect(recommendFilterLevelFromQuiz(new Set([...b1, ...b2.slice(0, 2)])).level).toBe('zk-basic');
    expect(recommendFilterLevelFromQuiz(new Set([...b1, ...b2, ...b3.slice(0, 2)])).level).toBe('highschool');
    expect(recommendFilterLevelFromQuiz(new Set([...b1, ...b2, ...b3, ...b4])).level).toBe('academic');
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

  it('excludes slashed (mastered) words from dailyPlan and backfills up to dailyNewLimit', () => {
    const now = new Date('2026-12-09T10:00:00Z');
    const ranked = [
      { word: 'capacity', score: 2000, matchedBookIds: ['gk'], matchedBookNames: ['高考'], overlapCount: 1, frequencyScore: 100 },
      { word: 'advocate', score: 1990, matchedBookIds: ['gk'], matchedBookNames: ['高考'], overlapCount: 1, frequencyScore: 95 },
      { word: 'scrutiny', score: 1980, matchedBookIds: ['gk'], matchedBookNames: ['高考'], overlapCount: 1, frequencyScore: 90 },
    ];
    const progressMap: Record<string, WordProgress> = {
      capacity: {
        word: 'capacity',
        card: null,
        starred: false,
        inExtraQueue: false,
        mastered: true,
        note: '',
        contextSentence: '',
        reviewCount: 0,
        updatedAt: now.toISOString(),
      },
    };
    const settings = {
      ...getDefaultSettings(),
      dailyNewLimit: 2,
    };

    const plan = buildDailyPlan(settings, progressMap, ranked, undefined, now);
    expect(plan.newWords).toEqual(['advocate', 'scrutiny']);
    expect(plan.newWords).not.toContain('capacity');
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
    expect(res.matchedStarredWords).toEqual([]);

    // Plural in dictCore should still match singular headword in active bookWordSet
    const pluralDict: CompactDictMap = {
      ...mockDict,
      credential: ['krəˈdenʃl', 'krəˈdenʃl', 'n. 证书，资质', 'a qualification', 7100, 7200, 2, 0, ''],
      credentials: ['', '', 'n. 证书', 'qualifications', 9700, 0, 1, 0, ''],
    };
    expect(resolveLemma('credentials', {}, pluralDict, new Set(['credential']))).toBe('credential');
  });
});

describe('GitHub Gist cross-device merge', () => {
  it('merges concurrent iPhone and iPad study records without losing check-in counts or notes', () => {
    const syncable = stripLocalOnlySettings({
      ...getDefaultSettings(),
      vocabFilterLevel: 'academic',
      rankingStrategy: 'challenge-first',
      llmApiKey: 'secret-should-not-sync',
    });
    expect(syncable.vocabFilterLevel).toBe('academic');
    expect(syncable.rankingStrategy).toBe('challenge-first');
    expect(syncable.llmApiKey).toBeUndefined();

    const local: SyncPayload = {
      version: 1,
      exportedAt: '2026-12-09T09:00:00Z',
      settings: { dailyNewLimit: 20, vocabFilterLevel: 'zk-basic', updatedAt: '2026-12-09T09:00:00Z' },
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
      settings: {
        dailyNewLimit: 25,
        vocabFilterLevel: 'academic',
        rankingStrategy: 'challenge-first',
        updatedAt: '2026-12-09T10:00:00Z',
      },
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
    expect(merged.settings.vocabFilterLevel).toBe('academic');
    expect(merged.settings.rankingStrategy).toBe('challenge-first');
    expect(merged.progress.perceive.reviewCount).toBe(3);
    expect(merged.progress.perceive.note).toBe('iPhone note');
    expect(merged.progress.perceive.contextSentence).toBe('We perceive reality.');
    expect(merged.checkins['2026-12-09'].newWordsCount).toBe(12);
    expect(merged.checkins['2026-12-09'].reviewWordsCount).toBe(14);
    expect(merged.checkins['2026-12-09'].goalCompleted).toBe(true);
  });
});

import {
  buildClozeSegments,
  buildDailyReadingParts,
  verifyPassageWordCoverage,
} from '../dailyReadingEngine';
import { rankNewsForUser } from '../newsFeedService';

describe('Daily dynamic reading engine & personalized news ranker', () => {
  it('splits daily targets into balanced 8-10 word parts without tiny trailing chunks', () => {
    expect(buildDailyReadingParts('2026-12-09', [])).toEqual([]);

    const parts5 = buildDailyReadingParts('2026-12-09', ['a', 'b', 'c', 'd', 'e']);
    expect(parts5).toHaveLength(1);
    expect(parts5[0].words).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(parts5[0].signature).toBe('2026-12-09::a,b,c,d,e');

    const words12 = Array.from({ length: 12 }, (_, i) => `word${i + 1}`);
    const parts12 = buildDailyReadingParts('2026-12-09', words12);
    expect(parts12.map((p) => p.words.length)).toEqual([6, 6]);

    const words20 = Array.from({ length: 20 }, (_, i) => `word${i + 1}`);
    const parts20 = buildDailyReadingParts('2026-12-09', words20);
    expect(parts20.map((p) => p.words.length)).toEqual([10, 10]);

    const words30 = Array.from({ length: 30 }, (_, i) => `word${i + 1}`);
    const parts30 = buildDailyReadingParts('2026-12-09', words30);
    expect(parts30.map((p) => p.words.length)).toEqual([10, 10, 10]);
  });

  it('verifies target word coverage including inflected forms and detects missing words', () => {
    const cov = verifyPassageWordCoverage(
      'Educators perceived resilient civic scrutiny, though advocates debated costs.',
      ['perceive', 'resilient', 'advocate', 'scrutiny', 'ephemeral'],
      { perceived: 'perceive' },
      mockDict,
      new Set(['perceive', 'resilient', 'advocate', 'scrutiny'])
    );
    expect(cov.coveredWords).toEqual(['perceive', 'resilient', 'advocate', 'scrutiny']);
    expect(cov.missingWords).toEqual(['ephemeral']);
    expect(cov.coverageRate).toBeCloseTo(0.8);
  });

  it('builds zero-AI interactive Cloze blanks for the first occurrence of each target word', () => {
    const tok = tokenizePassage(
      'Students perceived resilient ideas; resilient citizens matter.',
      {
        lemmaMap: { perceived: 'perceive' },
        dictCore: mockDict,
        todayTargetSet: new Set(['perceive', 'resilient']),
        bookWordSet: new Set(['perceive', 'resilient']),
        progressMap: {},
        highlightMode: 'all-books',
      }
    );
    const cloze = buildClozeSegments(
      tok.paragraphs,
      new Set(['perceive', 'resilient']),
      mockDict
    );
    expect(cloze.blanks.map((b) => b.lemma)).toEqual(['perceive', 'resilient']);
    expect(cloze.blanks[0].expectedRaw).toBe('perceived');
    expect(cloze.blanks[0].zhHint).toContain('察觉');
    expect(cloze.wordBank).toHaveLength(2);
  });

  it('ranks real news articles differently for different users according to personal daily targets', () => {
    const articles = [
      {
        id: 'n1',
        title: 'Tech Scrutiny',
        sourceName: 'BBC News',
        category: 'Technology',
        url: 'https://bbc.co.uk/1',
        publishedAt: '2026-12-09T10:00:00Z',
        summary: 'Summary 1',
        content: 'Analysts advocate deep scrutiny over ephemeral software trends.',
        wordCount: 8,
        readingMinutes: 1,
      },
      {
        id: 'n2',
        title: 'Resilient Grids',
        sourceName: 'The Guardian',
        category: 'Science',
        url: 'https://theguardian.com/2',
        publishedAt: '2026-12-09T11:00:00Z',
        summary: 'Summary 2',
        content: 'Planners perceive higher grid capacity and resilient storage.',
        wordCount: 8,
        readingMinutes: 1,
      },
    ];

    const userA = rankNewsForUser(articles, {
      todayTargetSet: new Set(['advocate', 'scrutiny', 'ephemeral']),
      starredSet: new Set(),
      activeBookWordSet: new Set(['advocate', 'scrutiny']),
      lemmaMap: {},
      dictCore: mockDict,
    });
    expect(userA[0].id).toBe('n1');
    expect(userA[0].matchedTodayWords).toEqual(['advocate', 'scrutiny', 'ephemeral']);

    const userB = rankNewsForUser(articles, {
      todayTargetSet: new Set(['perceive', 'capacity', 'resilient']),
      starredSet: new Set(),
      activeBookWordSet: new Set(['perceive', 'capacity', 'resilient']),
      lemmaMap: {},
      dictCore: mockDict,
    });
    expect(userB[0].id).toBe('n2');
    expect(userB[0].matchedTodayWords).toEqual(['perceive', 'capacity', 'resilient']);
  });
});

import { splitTextIntoSpeechChunks } from '../dictionaryService';
import { evaluateDailyGoalCompleted } from '../srsScheduler';

describe('Full-passage speech chunking, today-only highlight, and check-in goal detection', () => {
  it('splits multi-paragraph and long sentences into clean <=140-char speech chunks without dropping words', () => {
    const passage =
      'Modern universities advocate rigorous academic scrutiny across disciplines.\n\n' +
      'However, because rapid technological shifts continually reshape global labor markets, ' +
      'educators and policymakers must cultivate resilient learning strategies, flexible curricula, ' +
      'and equitable access to lifelong intellectual growth.';

    const chunks = splitTextIntoSpeechChunks(passage, 140);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(140);
    }
    const rejoined = chunks.join(' ').replace(/\s+/g, ' ').trim();
    expect(rejoined).toContain('Modern universities advocate');
    expect(rejoined).toContain('intellectual growth.');
  });

  it('highlights ONLY todayTargetSet words (including inflections) when highlightMode is "today"', () => {
    const inflectDict: CompactDictMap = {
      ...mockDict,
      absorb: ['əbˈzɔːb', 'əbˈzɔːrb', 'v. 吸收', 'to take in', 1800, 1700, 4, 1, ''],
      absorbing: ['', '', 'adj. 引人入胜的', '', 9000, 0, 1, 0, ''],
      allocate: ['ˈæləkeɪt', 'ˈæləkeɪt', 'v. 分配', 'to distribute', 2200, 2100, 3, 1, ''],
    };

    const progressMap: Record<string, WordProgress> = {
      scrutiny: {
        word: 'scrutiny',
        card: null,
        starred: true,
        inExtraQueue: false,
        mastered: false,
        note: '',
        contextSentence: '',
        reviewCount: 0,
        updatedAt: '2026-12-09T10:00:00Z',
      },
      advocate: {
        word: 'advocate',
        card: null,
        starred: false,
        inExtraQueue: true,
        mastered: false,
        note: '',
        contextSentence: '',
        reviewCount: 0,
        updatedAt: '2026-12-09T10:00:00Z',
      },
    };

    const res = tokenizePassage(
      'Absorbing ideas allocated resources while advocates faced scrutiny and resilient debate.',
      {
        lemmaMap: {},
        dictCore: inflectDict,
        todayTargetSet: new Set(['absorb', 'allocate']),
        // Even if 'absorbing' is in bookWordSet, todayTargetSet 'absorb' must win!
        bookWordSet: new Set(['absorb', 'absorbing', 'allocate', 'advocate', 'scrutiny', 'resilient']),
        progressMap,
        highlightMode: 'today',
      }
    );

    const words = res.paragraphs[0].filter((t) => t.isWord);
    const byRaw = new Map(words.map((t) => [t.raw.toLowerCase(), t]));

    expect(byRaw.get('absorbing')?.lemma).toBe('absorb');
    expect(byRaw.get('absorbing')?.highlight).toBe('today-target');
    expect(byRaw.get('allocated')?.lemma).toBe('allocate');
    expect(byRaw.get('allocated')?.highlight).toBe('today-target');

    // Starred, extra-queue, and general book words must stay normal in 'today' mode
    expect(byRaw.get('advocates')?.highlight).toBe('normal');
    expect(byRaw.get('scrutiny')?.highlight).toBe('normal');
    expect(byRaw.get('resilient')?.highlight).toBe('normal');
    expect(res.matchedTodayWords.sort()).toEqual(['absorb', 'allocate']);
  });

  it('detects daily goal completion accurately only when both pending new and review targets reach zero', () => {
    // Still has due review words remaining -> not completed even if all new words finished
    expect(
      evaluateDailyGoalCompleted({
        prevGoalCompleted: false,
        dailyNewLimit: 10,
        effectiveReviewLimit: 30,
        prevPendingNewCount: 1,
        prevPendingReviewCount: 3,
        deltaNewWords: 1,
        deltaReviewWords: 0,
        nextNewWordsCount: 10,
        nextReviewWordsCount: 0,
      })
    ).toBe(false);

    // Finishes remaining 1 new word and 2 due review words (fewer due reviews than effectiveReviewLimit) -> completed!
    expect(
      evaluateDailyGoalCompleted({
        prevGoalCompleted: false,
        dailyNewLimit: 10,
        effectiveReviewLimit: 30,
        prevPendingNewCount: 1,
        prevPendingReviewCount: 2,
        deltaNewWords: 1,
        deltaReviewWords: 2,
        nextNewWordsCount: 10,
        nextReviewWordsCount: 2,
      })
    ).toBe(true);

    // Already completed earlier -> stays true
    expect(
      evaluateDailyGoalCompleted({
        prevGoalCompleted: true,
        dailyNewLimit: 10,
        effectiveReviewLimit: 30,
        prevPendingNewCount: 0,
        prevPendingReviewCount: 0,
        deltaNewWords: 0,
        deltaReviewWords: 0,
        nextNewWordsCount: 10,
        nextReviewWordsCount: 2,
      })
    ).toBe(true);
  });
});
