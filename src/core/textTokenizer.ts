import type { CompactDictMap, LemmaMap, WordProgress } from '../types/vocab';

export type TokenHighlightKind =
  | 'today-target'
  | 'starred'
  | 'in-books'
  | 'mastered'
  | 'normal';

export interface ParagraphToken {
  raw: string;
  isWord: boolean;
  /** Canonical dictionary headword (e.g. "perceived" -> "perceive") */
  lemma: string;
  highlight: TokenHighlightKind;
  sentenceIndex: number;
}

function buildInflectionCandidates(lower: string): string[] {
  const candidates: string[] = [];
  if (lower.endsWith('ies') && lower.length > 4) {
    candidates.push(lower.slice(0, -3) + 'y');
  }
  if (lower.endsWith('es') && lower.length > 3) {
    candidates.push(lower.slice(0, -2), lower.slice(0, -1));
  }
  if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 3) {
    candidates.push(lower.slice(0, -1));
  }
  if (lower.endsWith('ied') && lower.length > 4) {
    candidates.push(lower.slice(0, -3) + 'y');
  }
  if (lower.endsWith('ed') && lower.length > 4) {
    const stem = lower.slice(0, -2);
    candidates.push(stem, stem + 'e');
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      candidates.push(stem.slice(0, -1));
    }
  }
  if (lower.endsWith('ing') && lower.length > 5) {
    const stem = lower.slice(0, -3);
    candidates.push(stem, stem + 'e');
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      candidates.push(stem.slice(0, -1));
    }
  }
  if (lower.endsWith('ily') && lower.length > 5) {
    candidates.push(lower.slice(0, -3) + 'y');
  }
  if (lower.endsWith('ly') && lower.length > 4) {
    const stem = lower.slice(0, -2);
    candidates.push(stem, stem + 'e');
  }
  if (lower.endsWith('ier') && lower.length > 4) {
    candidates.push(lower.slice(0, -3) + 'y');
  }
  if (lower.endsWith('er') && lower.length > 4) {
    const stem = lower.slice(0, -2);
    candidates.push(stem, stem + 'e');
  }
  if (lower.endsWith('iest') && lower.length > 5) {
    candidates.push(lower.slice(0, -4) + 'y');
  }
  if (lower.endsWith('est') && lower.length > 5) {
    const stem = lower.slice(0, -3);
    candidates.push(stem, stem + 'e');
  }
  return candidates;
}

function matchWordInTargetSet(
  rawWord: string,
  resolvedLemma: string,
  lemmaMap: LemmaMap,
  targetSet: Set<string>
): string | null {
  if (targetSet.size === 0) return null;
  const lower = rawWord.toLowerCase().replace(/^'+|'+$/g, '');
  if (!lower) return null;

  if (targetSet.has(lower)) return lower;

  const mapped = lemmaMap[lower];
  if (mapped && targetSet.has(mapped)) return mapped;

  if (resolvedLemma && targetSet.has(resolvedLemma)) return resolvedLemma;

  for (const c of buildInflectionCandidates(lower)) {
    if (targetSet.has(c)) return c;
  }

  return null;
}

/**
 * Resolve any inflected English word token to its dictionary lemma using
 * the ECDICT exchange map + lightweight rule-based fallback.
 */
export function resolveLemma(
  rawWord: string,
  lemmaMap: LemmaMap,
  dictCore: CompactDictMap,
  bookWordSet?: Set<string>
): string {
  const lower = rawWord.toLowerCase().replace(/^'+|'+$/g, '');
  if (!lower) return '';

  // 1. Direct hit in active wordbooks
  if (bookWordSet?.has(lower)) return lower;

  // 2. Direct hit in ECDICT inflection -> lemma table
  const mapped = lemmaMap[lower];
  if (mapped) return mapped;

  const candidates = buildInflectionCandidates(lower);

  // 3. If the word is inflected (e.g. "credentials") and its canonical base ("credential")
  // is in the user's active wordbooks, resolve to that base even if the plural also exists in dictCore.
  if (bookWordSet) {
    for (const c of candidates) {
      if (bookWordSet.has(c)) return c;
    }
  }

  // 4. Direct hit in dictionary
  if (dictCore[lower]) return lower;

  // 5. Fallback to dictionary matches for regular suffixes
  for (const c of candidates) {
    if (dictCore[c]) return c;
  }

  return lower;
}

/**
 * Split passage text into paragraphs and interactive tokens with highlight classification.
 */
export function tokenizePassage(
  content: string,
  options: {
    lemmaMap: LemmaMap;
    dictCore: CompactDictMap;
    todayTargetSet: Set<string>;
    bookWordSet: Set<string>;
    progressMap: Record<string, WordProgress>;
    highlightMode: 'today' | 'all-books' | 'clean';
  }
): {
  paragraphs: ParagraphToken[][];
  sentences: string[];
  matchedTodayWords: string[];
  matchedStarredWords: string[];
  matchedBookWords: string[];
} {
  const { lemmaMap, dictCore, todayTargetSet, bookWordSet, progressMap, highlightMode } = options;

  // Build sentence index map for saving context sentences when starring a word
  const sentences: string[] = [];
  const rawParagraphs = content.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const paragraphs: ParagraphToken[][] = [];

  const matchedTodaySet = new Set<string>();
  const matchedStarredSet = new Set<string>();
  const matchedBookSet = new Set<string>();

  for (const para of rawParagraphs) {
    const tokens: ParagraphToken[] = [];
    // Split paragraph into sentences while preserving exact substrings
    const sentenceChunks = para.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) || [para];

    for (const chunk of sentenceChunks) {
      const sentenceIndex = sentences.length;
      sentences.push(chunk.trim());

      // Match English words (including internal apostrophes/hyphens) vs everything else
      const parts = chunk.match(/[A-Za-z]+(?:[-'][A-Za-z]+)*|[^A-Za-z]+/g) || [];
      for (const part of parts) {
        const isWord = /^[A-Za-z]/.test(part);
        if (!isWord) {
          tokens.push({
            raw: part,
            isWord: false,
            lemma: '',
            highlight: 'normal',
            sentenceIndex,
          });
          continue;
        }

        const baseLemma = resolveLemma(part, lemmaMap, dictCore, bookWordSet);
        const matchedTodayLemma = matchWordInTargetSet(part, baseLemma, lemmaMap, todayTargetSet);
        const lemma = matchedTodayLemma || baseLemma;
        const prog = progressMap[lemma];
        const isTodayTarget = Boolean(matchedTodayLemma);

        if (prog?.starred) matchedStarredSet.add(lemma);
        if (isTodayTarget) matchedTodaySet.add(lemma);
        if (bookWordSet.has(lemma)) matchedBookSet.add(lemma);

        let highlight: TokenHighlightKind = 'normal';
        if (highlightMode === 'today') {
          if (isTodayTarget) {
            highlight = 'today-target';
          }
        } else if (highlightMode === 'all-books') {
          if (prog?.starred) {
            highlight = 'starred';
          } else if (isTodayTarget) {
            highlight = 'today-target';
          } else if (prog?.mastered) {
            highlight = 'mastered';
          } else if (bookWordSet.has(lemma)) {
            highlight = 'in-books';
          }
        }

        tokens.push({
          raw: part,
          isWord: true,
          lemma,
          highlight,
          sentenceIndex,
        });
      }
    }

    paragraphs.push(tokens);
  }

  return {
    paragraphs,
    sentences,
    matchedTodayWords: Array.from(matchedTodaySet),
    matchedStarredWords: Array.from(matchedStarredSet),
    matchedBookWords: Array.from(matchedBookSet),
  };
}
