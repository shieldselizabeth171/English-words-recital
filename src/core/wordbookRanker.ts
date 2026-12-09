import type { CompactDictMap, RankedWord, WordbookData } from '../types/vocab';

/**
 * Multi-wordbook intersection priority ranker.
 *
 * When a learner selects multiple wordbooks (e.g. Gaokao 3500 + IELTS Core + TOEFL),
 * words appearing across MORE selected books are strictly prioritized first,
 * then ranked by in-book frequency/order + Oxford 3000 / Collins / BNC / FRQ importance.
 */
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

export function rankWordsAcrossBooks(
  selectedBooks: WordbookData[],
  dictCore: CompactDictMap
): RankedWord[] {
  if (selectedBooks.length === 0) return [];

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
    const overlapCount = acc.matchedBookIds.length;
    const avgBookOrderScore =
      acc.inBookScores.reduce((sum, v) => sum + v, 0) / acc.inBookScores.length;

    const tuple = dictCore[word];
    let frequencyScore = 0;
    if (tuple) {
      const bnc = tuple[4] || 0;
      const frq = tuple[5] || 0;
      const collins = tuple[6] || 0;
      const oxford = tuple[7] || 0;

      // Oxford 3000 core bonus
      if (oxford === 1) frequencyScore += 90;
      // Collins star rating (1..5 -> 25..125)
      if (collins > 0) frequencyScore += collins * 25;
      // Corpus rank bonus (higher frequency = lower rank number)
      const bestCorpusRank =
        bnc > 0 && frq > 0 ? Math.min(bnc, frq) : bnc > 0 ? bnc : frq;
      if (bestCorpusRank > 0) {
        frequencyScore += Math.max(0, 140 - Math.log2(bestCorpusRank + 1) * 10);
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
  const baseName = (customName || filename.replace(/\.(txt|csv|tsv|json)$/i, '')).trim() || '自定义词书';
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
      // Skip obvious CSV header
      if (/^(word|headword|单词)\s*[,\t]/i.test(clean)) continue;

      const sep = clean.includes('\t') ? '\t' : clean.includes(',') ? ',' : null;
      if (sep) {
        const parts = clean.split(sep);
        const w = parts[0] || '';
        const zh = parts[1] || '';
        const phonetic = parts[2] || '';
        addWord(w, zh, undefined, phonetic);
      } else {
        // Space-separated: first token is word, rest optional meaning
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
