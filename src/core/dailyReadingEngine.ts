import type {
  CompactDictMap,
  DailyReadingPart,
  LemmaMap,
} from '../types/vocab';
import { type ParagraphToken, tokenizePassage } from './textTokenizer';

export interface PassageCoverageReport {
  coveredWords: string[];
  missingWords: string[];
  coverageRate: number;
  wordCount: number;
  targetDensity: number;
}

export interface ClozeBlankItem {
  blankId: number;
  lemma: string;
  expectedRaw: string;
  hintFirstLetter: string;
  zhHint: string;
  sentenceIndex: number;
}

export type ClozeSegment =
  | { type: 'text'; raw: string }
  | { type: 'blank'; blank: ClozeBlankItem };

export interface ClozeBuildResult {
  paragraphsWithBlanks: ClozeSegment[][];
  blanks: ClozeBlankItem[];
  wordBank: { lemma: string; word: string }[];
}

/**
 * Split today's target words into balanced reading parts of 8–10 words each
 * so every generated passage reads naturally without tiny trailing fragments.
 */
export function buildDailyReadingParts(
  dateStr: string,
  targetWords: string[],
  idealChunkSize = 9
): DailyReadingPart[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of targetWords) {
    const w = raw.trim().toLowerCase();
    if (!w || seen.has(w)) continue;
    seen.add(w);
    unique.push(w);
  }

  const len = unique.length;
  if (len === 0) return [];

  let partCount = len <= 10 ? 1 : Math.max(2, Math.round(len / idealChunkSize));
  if (Math.ceil(len / partCount) > 10) {
    partCount = Math.ceil(len / 10);
  }

  const baseSize = Math.floor(len / partCount);
  const remainder = len % partCount;
  const parts: DailyReadingPart[] = [];

  let offset = 0;
  for (let i = 0; i < partCount; i++) {
    const size = baseSize + (i < remainder ? 1 : 0);
    const words = unique.slice(offset, offset + size);
    offset += size;
    parts.push({
      date: dateStr,
      partIndex: i,
      totalParts: partCount,
      words,
      signature: `${dateStr}::${words.join(',')}`,
    });
  }

  return parts;
}

/**
 * Check how many target words (canonical or inflected forms) actually appear in the passage.
 */
export function verifyPassageWordCoverage(
  content: string,
  targetWords: string[],
  lemmaMap: LemmaMap,
  dictCore: CompactDictMap,
  bookWordSet: Set<string> = new Set()
): PassageCoverageReport {
  const cleanTargets: string[] = [];
  const seen = new Set<string>();
  for (const raw of targetWords) {
    const w = raw.trim().toLowerCase();
    if (!w || seen.has(w)) continue;
    seen.add(w);
    cleanTargets.push(w);
  }

  if (cleanTargets.length === 0) {
    return {
      coveredWords: [],
      missingWords: [],
      coverageRate: 1,
      wordCount: content.trim() ? content.trim().split(/\s+/).length : 0,
      targetDensity: 0,
    };
  }

  const targetSet = new Set(cleanTargets);
  const mergedBookSet = new Set(bookWordSet);
  for (const w of cleanTargets) mergedBookSet.add(w);

  const tokenized = tokenizePassage(content, {
    lemmaMap,
    dictCore,
    todayTargetSet: targetSet,
    bookWordSet: mergedBookSet,
    progressMap: {},
    highlightMode: 'today',
  });

  const coveredSet = new Set<string>();
  let wordCount = 0;
  let targetOccurrences = 0;

  for (const para of tokenized.paragraphs) {
    for (const tok of para) {
      if (!tok.isWord) continue;
      wordCount++;
      const lowerRaw = tok.raw.toLowerCase();
      if (targetSet.has(tok.lemma)) {
        coveredSet.add(tok.lemma);
        targetOccurrences++;
      } else if (targetSet.has(lowerRaw)) {
        coveredSet.add(lowerRaw);
        targetOccurrences++;
      }
    }
  }

  const coveredWords = cleanTargets.filter((w) => coveredSet.has(w));
  const missingWords = cleanTargets.filter((w) => !coveredSet.has(w));

  return {
    coveredWords,
    missingWords,
    coverageRate: coveredWords.length / cleanTargets.length,
    wordCount,
    targetDensity: wordCount > 0 ? targetOccurrences / wordCount : 0,
  };
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function conciseZhHint(rawZh: string | undefined): string {
  if (!rawZh) return '';
  const firstLine = rawZh
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find(Boolean);
  if (!firstLine) return '';
  return firstLine.length > 36 ? `${firstLine.slice(0, 35)}…` : firstLine;
}

/**
 * Pure client-side zero-AI Cloze builder: turns the first occurrence of each
 * target word in the tokenized paragraphs into an interactive blank.
 */
export function buildClozeSegments(
  paragraphs: ParagraphToken[][],
  targetWordSet: Set<string>,
  dictCore: CompactDictMap
): ClozeBuildResult {
  const seenLemmas = new Set<string>();
  const blanks: ClozeBlankItem[] = [];
  const paragraphsWithBlanks: ClozeSegment[][] = [];

  for (const tokens of paragraphs) {
    const segs: ClozeSegment[] = [];
    for (const tok of tokens) {
      if (!tok.isWord) {
        segs.push({ type: 'text', raw: tok.raw });
        continue;
      }

      const lowerRaw = tok.raw.toLowerCase();
      const matchedTarget = targetWordSet.has(tok.lemma)
        ? tok.lemma
        : targetWordSet.has(lowerRaw)
          ? lowerRaw
          : '';

      if (matchedTarget && !seenLemmas.has(matchedTarget)) {
        seenLemmas.add(matchedTarget);
        const blankId = blanks.length + 1;
        const first = tok.raw[0] || '';
        const hintFirstLetter = `${first}${'_'.repeat(Math.max(1, Math.min(tok.raw.length - 1, 6)))} (${tok.raw.length})`;
        const blank: ClozeBlankItem = {
          blankId,
          lemma: matchedTarget,
          expectedRaw: tok.raw,
          hintFirstLetter,
          zhHint: conciseZhHint(dictCore[matchedTarget]?.[2]),
          sentenceIndex: tok.sentenceIndex,
        };
        blanks.push(blank);
        segs.push({ type: 'blank', blank });
      } else {
        segs.push({ type: 'text', raw: tok.raw });
      }
    }
    paragraphsWithBlanks.push(segs);
  }

  const wordBank = blanks
    .map((b) => ({ lemma: b.lemma, word: b.expectedRaw.toLowerCase() }))
    .sort((a, b) => stableHash(a.word) - stableHash(b.word));

  return {
    paragraphsWithBlanks,
    blanks,
    wordBank,
  };
}
