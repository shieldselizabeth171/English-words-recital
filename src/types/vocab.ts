import type { Card } from 'ts-fsrs';

/** Compact tuple stored in public/data/dict-core.json */
export type CompactDictTuple = [
  ukPhone: string,
  usPhone: string,
  zh: string,
  en: string,
  bnc: number,
  frq: number,
  collins: number,
  oxford: number,
  exchange: string
];

export type CompactDictMap = Record<string, CompactDictTuple>;
export type LemmaMap = Record<string, string>;

export interface DictEntry {
  word: string;
  ukPhone: string;
  usPhone: string;
  zh: string;
  en: string;
  bnc: number;
  frq: number;
  collins: number;
  oxford: number;
  exchange: string;
}

export interface CustomDictEntry {
  word: string;
  sourceName: string;
  html?: string;
  text?: string;
  phonetic?: string;
}

export interface WordbookMeta {
  id: string;
  name: string;
  shortName: string;
  category: string;
  description: string;
  color: string;
  wordCount: number;
  isCustom?: boolean;
}

export interface WordbookData extends WordbookMeta {
  words: string[];
  /** Optional custom definitions supplied when user imports custom CSV/JSON wordbook */
  customEntries?: Record<string, { zh?: string; en?: string; phonetic?: string }>;
}

export interface RankedWord {
  word: string;
  score: number;
  matchedBookIds: string[];
  matchedBookNames: string[];
  overlapCount: number;
  frequencyScore: number;
}

export interface WordProgress {
  word: string;
  /** FSRS card state; null if only starred/queued without first review yet */
  card: Card | null;
  starred: boolean;
  /** User explicitly added to "待背词列表" from paragraph reading */
  inExtraQueue: boolean;
  mastered: boolean;
  note: string;
  contextSentence: string;
  contextPassageId?: string;
  reviewCount: number;
  lastReviewedAt?: string;
  updatedAt: string;
}

export type PassageSourceKind = 'curated' | 'pasted' | 'ai' | 'news' | 'url';
export type PassageStyleKind = 'editorial' | 'story' | 'science' | 'news-adapt';

export interface PassageItem {
  id: string;
  title: string;
  topic: string;
  difficulty: string;
  readingMinutes: number;
  prompt?: string;
  content: string;
  source: PassageSourceKind;
  targetWords?: string[];
  createdAt?: string;
  /** Daily chunk metadata (YYYY-MM-DD, 0-based part index, signature of target words) */
  dailyDate?: string;
  partIndex?: number;
  chunkSignature?: string;
  style?: PassageStyleKind;
  /** Word-coverage verification results against targetWords */
  coveredWords?: string[];
  missingWords?: string[];
  /** Real news / web article source attribution */
  sourceName?: string;
  sourceUrl?: string;
  publishedAt?: string;
  summary?: string;
}

export interface DailyReadingPart {
  date: string;
  partIndex: number;
  totalParts: number;
  words: string[];
  signature: string;
}

export interface NewsArticleItem {
  id: string;
  title: string;
  sourceName: string;
  category: string;
  url: string;
  publishedAt: string;
  summary: string;
  content: string;
  wordCount: number;
  readingMinutes: number;
}

export interface DailyNewsSnapshot {
  generatedAt: string;
  date: string;
  isSeedFallback?: boolean;
  articles: NewsArticleItem[];
}

export interface RankedNewsArticle extends NewsArticleItem {
  score: number;
  matchedTodayWords: string[];
  matchedStarredWords: string[];
  matchedBookWords: string[];
}

export interface PublicQuotaInfo {
  used: number;
  limit: number;
  remaining: number;
  resetDate: string;
}

export interface CheckinRecord {
  date: string; // YYYY-MM-DD
  newWordsCount: number;
  reviewWordsCount: number;
  passagesRead: number;
  minutesSpent: number;
  goalCompleted: boolean;
  updatedAt: string;
}

export interface CheckinCelebrationData {
  date: string;
  newWordsCount: number;
  reviewWordsCount: number;
  passagesRead: number;
  streakDays: number;
}

export type VocabFilterLevel = 'none' | 'zk-basic' | 'highschool' | 'academic';
export type RankingStrategy = 'academic-roi' | 'challenge-first';

export interface BasicLevelsData {
  zk: string[];
  academic: string[];
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface UserSettings {
  selectedBookIds: string[];
  dailyNewLimit: number;
  /** null means auto-calculated by SRS; number means user manually overrode daily review cap */
  dailyReviewLimitOverride: number | null;
  /** Baseline auto-filter tier to skip already-known elementary words */
  vocabFilterLevel: VocabFilterLevel;
  /** Ordering strategy for remaining words within each book overlap tier */
  rankingStrategy: RankingStrategy;
  preferredAccent: 'uk' | 'us';
  theme: 'light' | 'dark';
  highlightMode: 'today' | 'all-books' | 'clean';
  hkuTargetDate: string; // YYYY-MM-DD
  hkuGoalTitle: string;
  /** GitHub Private Gist Sync */
  gistToken: string;
  gistId: string;
  autoSync: boolean;
  lastSyncedAt?: string;
  /** Optional BYOK LLM for generating passages */
  llmBaseUrl: string;
  llmApiKey: string;
  llmModel: string;
  /** Optional Serverless Cloud API base URL (Vercel / Cloudflare Workers); empty uses same-origin when hosted there */
  cloudApiBaseUrl: string;
  /** Preferred prose style for daily personalized AI passages */
  preferredPassageStyle: PassageStyleKind;
  /** Optional Google Translate custom proxy/endpoint; empty uses built-in quick mode */
  translateEndpoint: string;
  /** Imported local dictionary display metadata */
  customDictName: string;
  customDictCount: number;
  preferCustomDict: boolean;
  updatedAt: string;
}

export type AppTab = 'dashboard' | 'paragraph' | 'flashcard' | 'starred' | 'wordbooks' | 'settings';

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy';

export interface DailyPlan {
  dueReviewWords: string[];
  cappedReviewWords: string[];
  totalDueCount: number;
  suggestedReviewLimit: number;
  effectiveReviewLimit: number;
  newWords: string[];
  extraQueueWords: string[];
  todayAllTargets: string[];
  completedNewToday: number;
  completedReviewToday: number;
}

export interface SyncPayload {
  version: 1;
  exportedAt: string;
  settings: Partial<UserSettings>;
  progress: Record<string, WordProgress>;
  checkins: Record<string, CheckinRecord>;
  customBooks: WordbookData[];
  customPassages: PassageItem[];
}
