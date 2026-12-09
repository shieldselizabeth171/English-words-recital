import type {
  CompactDictMap,
  CompactDictTuple,
  RankedWord,
  RankingStrategy,
  VocabFilterLevel,
  WordbookData,
} from '../types/vocab';

/**
 * Ultra-basic A1 elementary function words that high school / HKU candidates already know.
 * Demoting them keeps substantive, high-ROI academic & exam vocabulary at the top of daily queues.
 */
const ELEMENTARY_FUNCTION_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'as', 'at', 'by', 'for', 'from', 'in', 'into',
  'of', 'off', 'on', 'onto', 'out', 'over', 'to', 'up', 'with', 'about', 'after', 'before',
  'under', 'again', 'all', 'also', 'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not',
  'only', 'own', 'same', 'so', 'than', 'too', 'very', 'can', 'will', 'just', 'should', 'now',
  'i', 'me', 'my', 'we', 'us', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her', 'it',
  'its', 'they', 'them', 'their', 'this', 'that', 'these', 'those', 'who', 'whom', 'which',
  'what', 'where', 'when', 'why', 'how', 'do', 'does', 'did', 'done', 'have', 'has', 'had',
  'get', 'got', 'go', 'goes', 'went', 'gone', 'come', 'came', 'make', 'made', 'take', 'took',
  'see', 'saw', 'say', 'said', 'know', 'knew', 'give', 'gave', 'use', 'find', 'tell', 'ask',
  'work', 'seem', 'feel', 'try', 'leave', 'call', 'good', 'new', 'first', 'last', 'long',
  'great', 'little', 'big', 'old', 'right', 'high', 'small', 'large', 'next', 'early', 'young',
  'day', 'time', 'year', 'way', 'man', 'woman', 'child', 'world', 'life', 'hand', 'part',
  'place', 'week', 'home', 'water', 'room', 'mother', 'father', 'night', 'one', 'two', 'three',
  'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'yes', 'here', 'there', 'then',
  'well', 'back', 'even', 'still', 'down', 'much', 'many', 'may', 'might', 'must', 'could',
  'would', 'shall', 'because', 'while', 'during', 'between', 'through', 'without', 'within',
]);

export interface VocabFilterLevelMeta {
  id: VocabFilterLevel;
  label: string;
  shortLabel: string;
  badge: string;
  desc: string;
}

export const VOCAB_FILTER_LEVELS: VocabFilterLevelMeta[] = [
  {
    id: 'none',
    label: '全量考纲',
    shortLabel: '全量',
    badge: 'ALL',
    desc: '保留词书内全部实词，仅将极基础虚词沉底',
  },
  {
    id: 'zk-basic',
    label: '初中起步',
    shortLabel: '过中考',
    badge: 'SKIP ZK',
    desc: '自动跳过中考 1,600 核心基础词，避免零基础词霸屏',
  },
  {
    id: 'highschool',
    label: '高中进阶（推荐）',
    shortLabel: '高中进阶',
    badge: 'RECOMMENDED',
    desc: '跳过中考 + 语料前 1,500 最常见基础词，直奔高中与雅思黄金实词',
  },
  {
    id: 'academic',
    label: '高阶冲刺',
    shortLabel: '高阶冲刺',
    badge: 'ADVANCED',
    desc: '跳过中考 + 语料前 2,500 常用词，专注中高阶学术与思辨词汇',
  },
];

export interface PlacementQuizBand {
  band: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  words: string[];
}

export const PLACEMENT_QUIZ_BANDS: PlacementQuizBand[] = [
  {
    band: 1,
    title: '01 · 初中基础词汇',
    subtitle: '中考核心底盘',
    words: ['ability', 'achieve', 'environment', 'suggest'],
  },
  {
    band: 2,
    title: '02 · 高中高频基础',
    subtitle: '常见高一二词汇',
    words: ['acquire', 'capacity', 'debate', 'finance'],
  },
  {
    band: 3,
    title: '03 · 高中进阶与雅思核心',
    subtitle: '学术论述高频实词',
    words: ['advocate', 'dilemma', 'exploit', 'violate'],
  },
  {
    band: 4,
    title: '04 · 高阶学术与外刊思辨',
    subtitle: '深度阅读与精准表达',
    words: ['pragmatic', 'scrutiny', 'ambiguous', 'exacerbate'],
  },
];

export function getBestCorpusRank(tuple: CompactDictTuple | undefined): number {
  if (!tuple) return 0;
  const bnc = tuple[4] || 0;
  const frq = tuple[5] || 0;
  if (bnc > 0 && frq > 0) return Math.min(bnc, frq);
  return bnc > 0 ? bnc : frq;
}

/**
 * Determine whether a headword is filtered out by the user's selected baseline tier.
 */
export function isFilteredBasicWord(
  word: string,
  dictCore: CompactDictMap,
  level: VocabFilterLevel,
  zkSet?: Set<string>
): boolean {
  if (level === 'none') return false;
  const clean = word.trim().toLowerCase();
  if (!clean) return true;
  if (clean.length <= 2 || ELEMENTARY_FUNCTION_WORDS.has(clean)) return true;
  if (zkSet?.has(clean)) return true;
  if (level === 'zk-basic') return false;

  const rank = getBestCorpusRank(dictCore[clean]);
  if (level === 'highschool') {
    return rank > 0 && rank <= 1500;
  }
  // 'academic'
  return rank > 0 && rank <= 2500;
}

export interface RankWordsOptions {
  filterLevel?: VocabFilterLevel;
  strategy?: RankingStrategy;
  zkSet?: Set<string>;
  academicSet?: Set<string>;
}

/**
 * Multi-wordbook intersection priority ranker.
 *
 * When a learner selects multiple wordbooks (e.g. Gaokao 3500 + IELTS Core + TOEFL),
 * words appearing across MORE selected books are strictly prioritized first,
 * then scored by academic ROI (sweet spot rank ~2800 + Collins 2-4 + academic crossover)
 * or challenge-first progression while excluding baseline-filtered basic words.
 */
export function rankWordsAcrossBooks(
  selectedBooks: WordbookData[],
  dictCore: CompactDictMap,
  options?: RankWordsOptions
): RankedWord[] {
  if (selectedBooks.length === 0) return [];

  const filterLevel = options?.filterLevel ?? 'none';
  const strategy = options?.strategy ?? 'academic-roi';
  const zkSet = options?.zkSet;
  const academicSet = options?.academicSet;

  interface Accumulator {
    matchedBookIds: string[];
    matchedBookNames: string[];
    inBookScores: number[];
  }

  const map = new Map<string, Accumulator>();

  for (const book of selectedBooks) {
    const total = Math.max(book.words.length, 1);
    const seenInBook = new Set<string>();
    book.words.forEach((rawWord, idx) => {
      const w = rawWord.trim().toLowerCase();
      if (!w || seenInBook.has(w)) return;
      seenInBook.add(w);

      // Earlier position in ordered exam books gets slightly higher weight (0..180)
      const orderScore = (1 - idx / total) * 180;
      const existing = map.get(w);
      if (existing) {
        existing.matchedBookIds.push(book.id);
        existing.matchedBookNames.push(book.shortName);
        existing.inBookScores.push(orderScore);
      } else {
        map.set(w, {
          matchedBookIds: [book.id],
          matchedBookNames: [book.shortName],
          inBookScores: [orderScore],
        });
      }
    });
  }

  const ranked: RankedWord[] = [];

  for (const [word, acc] of map.entries()) {
    if (isFilteredBasicWord(word, dictCore, filterLevel, zkSet)) {
      continue;
    }

    const overlapCount = acc.matchedBookIds.length;
    const avgBookOrderScore =
      acc.inBookScores.reduce((sum, v) => sum + v, 0) / acc.inBookScores.length;

    const tuple = dictCore[word];
    const rank = getBestCorpusRank(tuple);
    const collins = tuple ? tuple[6] || 0 : 0;

    let frequencyScore = 0;
    if (tuple) {
      if (strategy === 'challenge-first') {
        const r = rank > 0 ? rank : 9500;
        const dist = Math.abs(Math.log2(Math.max(1, r)) - Math.log2(7500));
        const freq = Math.max(0, 125 - dist * 35);
        const collinsBonus = collins === 1 || collins === 2 ? 45 : collins === 3 ? 25 : 0;
        const acadBonus = academicSet?.has(word) ? 55 : 0;
        const basicPenalty = rank > 0 && rank <= 2000 ? -70 : 0;
        frequencyScore = freq + collinsBonus + acadBonus + basicPenalty;
      } else {
        // 'academic-roi' (default): peak around rank 2800 (substantive academic & HKU words)
        const r = rank > 0 ? rank : 7000;
        const dist = Math.abs(Math.log2(Math.max(1, r)) - Math.log2(2800));
        const freq = Math.max(0, 125 - dist * 40);
        const collinsBonus =
          collins === 3 || collins === 4
            ? 45
            : collins === 2
              ? 35
              : collins === 1
                ? 15
                : collins === 5
                  ? 10
                  : 0;
        const acadBonus = academicSet?.has(word) ? 55 : 0;
        const ultraBasicPenalty = rank > 0 && rank <= 1000 ? -60 : 0;
        frequencyScore = freq + collinsBonus + acadBonus + ultraBasicPenalty;
      }
    }

    const isElementaryFunctionWord = word.length <= 2 || ELEMENTARY_FUNCTION_WORDS.has(word);
    // Overlap dominates strictly so multi-syllabus intersection content words always come first
    const score =
      (isElementaryFunctionWord ? -5000 : 0) +
      overlapCount * 1000 +
      avgBookOrderScore +
      frequencyScore;

    ranked.push({
      word,
      score: Math.round(score * 10) / 10,
      matchedBookIds: acc.matchedBookIds,
      matchedBookNames: acc.matchedBookNames,
      overlapCount,
      frequencyScore: Math.round(frequencyScore * 10) / 10,
    });
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.word.localeCompare(b.word);
  });

  return ranked;
}

/**
 * Count how many unique words across selectedBooks are filtered out by the given baseline tier.
 */
export function countFilteredBasicWords(
  selectedBooks: WordbookData[],
  dictCore: CompactDictMap,
  level: VocabFilterLevel,
  zkSet?: Set<string>
): number {
  if (level === 'none' || selectedBooks.length === 0) return 0;
  const unique = new Set<string>();
  for (const book of selectedBooks) {
    for (const raw of book.words) {
      const w = raw.trim().toLowerCase();
      if (w) unique.add(w);
    }
  }
  let count = 0;
  for (const w of unique) {
    if (isFilteredBasicWord(w, dictCore, level, zkSet)) {
      count++;
    }
  }
  return count;
}

/**
 * Recommend an optimal baseline filter tier from the 30-second 16-word placement quiz.
 */
export function recommendFilterLevelFromQuiz(knownWords: Set<string>): {
  level: VocabFilterLevel;
  title: string;
  reason: string;
  bandScores: [number, number, number, number];
} {
  const scores = PLACEMENT_QUIZ_BANDS.map(
    (b) => b.words.filter((w) => knownWords.has(w)).length
  ) as [number, number, number, number];

  const [b1, b2, b3, b4] = scores;

  if (b1 < 3) {
    return {
      level: 'none',
      title: '全量考纲起步',
      reason: `初中基础组识别 ${b1}/4 词，建议保留全部词书词条以稳扎稳打。`,
      bandScores: scores,
    };
  }
  if (b2 < 3) {
    return {
      level: 'zk-basic',
      title: '初中起步（跳过中考词）',
      reason: `你已掌握初中核心词汇（${b1}/4），跳过中考 1,600 词后聚焦高中高频词收益最高。`,
      bandScores: scores,
    };
  }
  if (b3 < 3) {
    return {
      level: 'highschool',
      title: '高中进阶（推荐）',
      reason: `高中基础扎实（${b2}/4），跳过中考与前 1,500 常见基础词，直击考纲与外刊核心实词。`,
      bandScores: scores,
    };
  }
  return {
    level: 'academic',
    title: '高阶冲刺（学术进阶）',
    reason: `雅思与学术核心词掌握出色（进阶 ${b3}/4 · 学术 ${b4}/4），直接过滤前 2,500 常用词提速冲刺。`,
    bandScores: scores,
  };
}

/**
 * Compute intersection summary statistics for visual charts.
 */
export function computeOverlapBreakdown(rankedWords: RankedWord[]): {
  totalUnique: number;
  buckets: { overlap: number; count: number; label: string }[];
} {
  const counts = new Map<number, number>();
  for (const item of rankedWords) {
    counts.set(item.overlapCount, (counts.get(item.overlapCount) || 0) + 1);
  }
  const buckets = Array.from(counts.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([overlap, count]) => ({
      overlap,
      count,
      label: overlap >= 2 ? `同时命中 ${overlap} 本词书` : '单本词书独有',
    }));
  return { totalUnique: rankedWords.length, buckets };
}

/**
 * Parse a user-uploaded custom wordbook from TXT, CSV, or JSON content.
 */
export function parseCustomWordbookFile(
  rawText: string,
  filename: string,
  customName?: string
): WordbookData {
  const trimmed = rawText.trim();
  const baseName =
    (customName || filename.replace(/\.(txt|csv|tsv|json)$/i, '')).trim() || '自定义词书';
  const shortName = baseName.slice(0, 4);
  const words: string[] = [];
  const customEntries: Record<string, { zh?: string; en?: string; phonetic?: string }> = {};
  const seen = new Set<string>();

  const addWord = (rawW: string, zh?: string, en?: string, phonetic?: string) => {
    const w = rawW.trim().toLowerCase().replace(/^["']|["']$/g, '');
    if (!w || !/^[a-z][a-z\-'\s]{0,36}$/.test(w)) return;
    if (!seen.has(w)) {
      seen.add(w);
      words.push(w);
    }
    if (zh || en || phonetic) {
      customEntries[w] = {
        zh: zh?.trim() || customEntries[w]?.zh,
        en: en?.trim() || customEntries[w]?.en,
        phonetic: phonetic?.trim() || customEntries[w]?.phonetic,
      };
    }
  };

  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.words)
          ? parsed.words
          : [];
      for (const item of list) {
        if (typeof item === 'string') {
          addWord(item);
        } else if (item && typeof item === 'object') {
          const w = item.word || item.name || item.headword || '';
          const zh = Array.isArray(item.trans)
            ? item.trans.join('\n')
            : item.zh || item.translation || item.meaning || '';
          const en = item.en || item.definition || '';
          const phonetic = item.phonetic || item.ukphone || item.usphone || '';
          addWord(String(w), zh, en, phonetic);
        }
      }
    } catch {
      // Fallback to line-based parsing below
    }
  }

  if (words.length === 0) {
    const lines = trimmed.split(/\r?\n/);
    for (const line of lines) {
      const clean = line.trim();
      if (!clean || clean.startsWith('#')) continue;
      if (/^(word|headword|单词)\s*[,\t]/i.test(clean)) continue;

      const sep = clean.includes('\t') ? '\t' : clean.includes(',') ? ',' : null;
      if (sep) {
        const parts = clean.split(sep);
        const w = parts[0] || '';
        const zh = parts[1] || '';
        const phonetic = parts[2] || '';
        addWord(w, zh, undefined, phonetic);
      } else {
        const match = clean.match(/^([A-Za-z][A-Za-z\-']*)(?:\s+(.+))?$/);
        if (match) {
          addWord(match[1], match[2]);
        }
      }
    }
  }

  if (words.length === 0) {
    throw new Error('未能从文件中解析出有效英文单词，请检查格式（支持每行一个单词、CSV 或 JSON）。');
  }

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: baseName,
    shortName,
    category: '自定义词书',
    description: `由用户导入（${filename}），共 ${words.length} 词`,
    color: '#6B4C7A',
    wordCount: words.length,
    words,
    customEntries: Object.keys(customEntries).length > 0 ? customEntries : undefined,
    isCustom: true,
  };
}
