import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { stopSpeaking } from '../core/dictionaryService';
import {
  applyWordReview,
  buildDailyPlan,
  buildStarredDrillQueue,
  computeStreak,
  evaluateDailyGoalCompleted,
  getTodayDateStr,
} from '../core/srsScheduler';
import { countFilteredBasicWords, rankWordsAcrossBooks } from '../core/wordbookRanker';
import {
  bulkSaveCheckins,
  bulkSaveProgress,
  clearCustomDict,
  deleteCustomBook,
  deleteCustomPassage,
  getDefaultSettings,
  loadAllCheckins,
  loadAllProgress,
  loadCustomBooks,
  loadCustomPassages,
  loadSettings,
  replaceCustomDictEntries,
  saveCheckin,
  saveCustomBook,
  saveCustomPassage,
  saveSettings,
  saveWordProgress,
} from '../storage/db';
import {
  mergeSyncPayloads,
  stripLocalOnlySettings,
  syncWithGitHubGist,
} from '../storage/gistSync';
import type {
  BasicLevelsData,
  CheckinCelebrationData,
  CheckinRecord,
  CompactDictMap,
  CustomDictEntry,
  DailyNewsSnapshot,
  DailyPlan,
  LemmaMap,
  PassageItem,
  RankedWord,
  ReviewGrade,
  SyncPayload,
  ToastAction,
  UserSettings,
  WordProgress,
  WordbookData,
  WordbookMeta,
} from '../types/vocab';

interface VocabContextValue {
  ready: boolean;
  loadError: string | null;
  dictCore: CompactDictMap;
  lemmaMap: LemmaMap;
  zkSet: Set<string>;
  builtInBookMetas: WordbookMeta[];
  allBooks: WordbookData[];
  selectedBooks: WordbookData[];
  customBooks: WordbookData[];
  curatedPassages: PassageItem[];
  customPassages: PassageItem[];
  allPassages: PassageItem[];
  staticDailyNews: DailyNewsSnapshot | null;
  settings: UserSettings;
  progressMap: Record<string, WordProgress>;
  checkins: Record<string, CheckinRecord>;
  rankedWords: RankedWord[];
  rankedWordMap: Map<string, RankedWord>;
  activeBookWordSet: Set<string>;
  filteredBasicCount: number;
  dailyPlan: DailyPlan;
  starredQueue: string[];
  streakDays: number;
  syncStatus: 'idle' | 'syncing' | 'ok' | 'error';
  syncMessage: string;
  toastMessage: string | null;
  toastAction: ToastAction | null;
  showToast: (msg: string, action?: ToastAction) => void;
  clearToast: () => void;
  checkinCelebration: CheckinCelebrationData | null;
  dismissCheckinCelebration: () => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  reviewWord: (word: string, grade: ReviewGrade, contextSentence?: string) => Promise<void>;
  batchReviewWords: (
    entries: Array<{ word: string; grade: ReviewGrade; contextSentence?: string }>,
    passageId?: string,
    readingMinutes?: number
  ) => Promise<void>;
  toggleStarWord: (word: string, contextSentence?: string, passageId?: string) => Promise<void>;
  toggleExtraQueueWord: (word: string, contextSentence?: string) => Promise<void>;
  updateWordNote: (word: string, note: string) => Promise<void>;
  markWordMastered: (word: string, mastered: boolean) => Promise<void>;
  batchMarkWordsMastered: (words: string[], mastered: boolean) => Promise<void>;
  recordPassageCompleted: (passageId: string, minutes?: number) => Promise<void>;
  addCustomWordbook: (book: WordbookData) => Promise<void>;
  removeCustomWordbook: (id: string) => Promise<void>;
  addCustomPassage: (passage: PassageItem, silent?: boolean) => Promise<void>;
  removeCustomPassage: (id: string) => Promise<void>;
  installCustomDictionary: (
    sourceName: string,
    entries: CustomDictEntry[],
    onProgress?: (saved: number, total: number) => void
  ) => Promise<void>;
  removeCustomDictionary: () => Promise<void>;
  syncNow: (silent?: boolean) => Promise<void>;
  exportBackupJson: () => string;
  importBackupJson: (jsonText: string) => Promise<void>;
}

const VocabContext = createContext<VocabContextValue | null>(null);

const BASE_URL = import.meta.env.BASE_URL || '/';

async function fetchJson<T>(relativePath: string): Promise<T> {
  const cleanRel = relativePath.replace(/^\/+/, '');
  const res = await fetch(`${BASE_URL}${cleanRel}`);
  if (!res.ok) throw new Error(`加载资源失败: ${relativePath} (HTTP ${res.status})`);
  return (await res.json()) as T;
}

export const VocabProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dictCore, setDictCore] = useState<CompactDictMap>({});
  const [lemmaMap, setLemmaMap] = useState<LemmaMap>({});
  const [zkSet, setZkSet] = useState<Set<string>>(() => new Set());
  const [academicSet, setAcademicSet] = useState<Set<string>>(() => new Set());
  const [builtInBookMetas, setBuiltInBookMetas] = useState<WordbookMeta[]>([]);
  const [loadedBuiltInBooks, setLoadedBuiltInBooks] = useState<Record<string, WordbookData>>({});
  const [customBooks, setCustomBooks] = useState<WordbookData[]>([]);
  const [curatedPassages, setCuratedPassages] = useState<PassageItem[]>([]);
  const [customPassages, setCustomPassages] = useState<PassageItem[]>([]);
  const [staticDailyNews, setStaticDailyNews] = useState<DailyNewsSnapshot | null>(null);

  const [settings, setSettings] = useState<UserSettings>(getDefaultSettings);
  const [progressMap, setProgressMap] = useState<Record<string, WordProgress>>({});
  const [checkins, setCheckins] = useState<Record<string, CheckinRecord>>({});

  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  const [syncMessage, setSyncMessage] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastAction, setToastAction] = useState<ToastAction | null>(null);
  const [checkinCelebration, setCheckinCelebration] = useState<CheckinCelebrationData | null>(null);

  const showToast = useCallback((msg: string, action?: ToastAction) => {
    setToastMessage(msg);
    setToastAction(action || null);
  }, []);

  const clearToast = useCallback(() => {
    setToastMessage(null);
    setToastAction(null);
  }, []);

  const dismissCheckinCelebration = useCallback(() => {
    setCheckinCelebration(null);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const delay = toastAction ? 4200 : 2800;
    const t = setTimeout(() => {
      setToastMessage(null);
      setToastAction(null);
    }, delay);
    return () => clearTimeout(t);
  }, [toastMessage, toastAction]);

  // Apply light/dark editorial theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Initial bootstrap: load IndexedDB + static dictionary & built-in wordbook index
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [
          savedSettings,
          savedProgress,
          savedCheckins,
          savedCustomBooks,
          savedCustomPassages,
          dictData,
          lemmaData,
          basicLevelsData,
          booksIndex,
          hkuPassagesRaw,
          dailyNewsRaw,
        ] = await Promise.all([
          loadSettings(),
          loadAllProgress(),
          loadAllCheckins(),
          loadCustomBooks(),
          loadCustomPassages(),
          fetchJson<CompactDictMap>('data/dict-core.json'),
          fetchJson<LemmaMap>('data/lemma-map.json'),
          fetchJson<BasicLevelsData>('data/basic-levels.json').catch(() => ({
            zk: [],
            academic: [],
          })),
          fetchJson<WordbookMeta[]>('data/wordbooks/index.json'),
          fetchJson<Omit<PassageItem, 'source'>[]>('data/passages/hku-curated.json'),
          fetchJson<DailyNewsSnapshot>('data/daily-news.json').catch(() => null),
        ]);

        // Load all built-in wordbook lists in parallel
        const bookPayloads = await Promise.all(
          booksIndex.map((meta) => fetchJson<WordbookData>(`data/wordbooks/${meta.id}.json`))
        );
        const builtInMap: Record<string, WordbookData> = {};
        for (const bp of bookPayloads) {
          builtInMap[bp.id] = bp;
        }

        if (cancelled) return;

        setSettings(savedSettings);
        setProgressMap(savedProgress);
        setCheckins(savedCheckins);
        setCustomBooks(savedCustomBooks);
        setCustomPassages(savedCustomPassages);
        setDictCore(dictData);
        setLemmaMap(lemmaData);
        setZkSet(new Set(basicLevelsData.zk || []));
        setAcademicSet(new Set(basicLevelsData.academic || []));
        setBuiltInBookMetas(booksIndex);
        setLoadedBuiltInBooks(builtInMap);
        setCuratedPassages(
          hkuPassagesRaw.map((p) => ({
            ...p,
            source: 'curated' as const,
          }))
        );
        setStaticDailyNews(dailyNewsRaw);
        setReady(true);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : '初始化数据失败');
        }
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const allBooks = useMemo<WordbookData[]>(() => {
    const builtIns = builtInBookMetas
      .map((m) => loadedBuiltInBooks[m.id])
      .filter((b): b is WordbookData => Boolean(b));
    return [...builtIns, ...customBooks];
  }, [builtInBookMetas, loadedBuiltInBooks, customBooks]);

  const selectedBooks = useMemo<WordbookData[]>(() => {
    const idSet = new Set(settings.selectedBookIds);
    return allBooks.filter((b) => idSet.has(b.id));
  }, [allBooks, settings.selectedBookIds]);

  const rankedWords = useMemo<RankedWord[]>(
    () =>
      rankWordsAcrossBooks(selectedBooks, dictCore, {
        filterLevel: settings.vocabFilterLevel,
        strategy: settings.rankingStrategy,
        zkSet,
        academicSet,
      }),
    [selectedBooks, dictCore, settings.vocabFilterLevel, settings.rankingStrategy, zkSet, academicSet]
  );

  const filteredBasicCount = useMemo(
    () => countFilteredBasicWords(selectedBooks, dictCore, settings.vocabFilterLevel, zkSet),
    [selectedBooks, dictCore, settings.vocabFilterLevel, zkSet]
  );

  const rankedWordMap = useMemo(() => {
    const m = new Map<string, RankedWord>();
    for (const rw of rankedWords) m.set(rw.word, rw);
    return m;
  }, [rankedWords]);

  const activeBookWordSet = useMemo(() => {
    const s = new Set<string>();
    for (const rw of rankedWords) {
      if (!progressMap[rw.word]?.mastered) {
        s.add(rw.word);
      }
    }
    return s;
  }, [rankedWords, progressMap]);

  const todayKey = getTodayDateStr();
  const todayCheckin = checkins[todayKey];

  const dailyPlan = useMemo<DailyPlan>(
    () => buildDailyPlan(settings, progressMap, rankedWords, todayCheckin),
    [settings, progressMap, rankedWords, todayCheckin]
  );

  const starredQueue = useMemo(() => buildStarredDrillQueue(progressMap), [progressMap]);
  const streakDays = useMemo(() => computeStreak(checkins), [checkins]);

  const allPassages = useMemo(
    () => [...customPassages, ...curatedPassages],
    [customPassages, curatedPassages]
  );

  const buildCurrentSyncPayload = useCallback(
    (
      overrideSettings?: UserSettings,
      overrideProgress?: Record<string, WordProgress>,
      overrideCheckins?: Record<string, CheckinRecord>,
      overrideCustomBooks?: WordbookData[],
      overrideCustomPassages?: PassageItem[]
    ): SyncPayload => {
      const passagesToSync = (overrideCustomPassages || customPassages)
        .filter((p) => p.source !== 'news')
        .slice(0, 30);
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: stripLocalOnlySettings(overrideSettings || settings),
        progress: overrideProgress || progressMap,
        checkins: overrideCheckins || checkins,
        customBooks: overrideCustomBooks || customBooks,
        customPassages: passagesToSync,
      };
    },
    [settings, progressMap, checkins, customBooks, customPassages]
  );

  const applyMergedPayload = useCallback(
    async (merged: SyncPayload, extraSettingsPatch?: Partial<UserSettings>) => {
      const nextSettings: UserSettings = {
        ...settings,
        ...merged.settings,
        ...(extraSettingsPatch || {}),
      };
      await saveSettings(nextSettings);
      await bulkSaveProgress(Object.values(merged.progress));
      await bulkSaveCheckins(Object.values(merged.checkins));
      for (const b of merged.customBooks) {
        await saveCustomBook(b);
      }
      for (const p of merged.customPassages) {
        await saveCustomPassage(p);
      }
      setSettings(nextSettings);
      setProgressMap(merged.progress);
      setCheckins(merged.checkins);
      setCustomBooks(merged.customBooks);
      setCustomPassages(merged.customPassages);
    },
    [settings]
  );

  const syncNow = useCallback(
    async (silent = false) => {
      if (!settings.gistToken.trim()) {
        if (!silent) {
          setSyncStatus('error');
          setSyncMessage('请先在设置中配置 GitHub Token（gist 权限）');
        }
        return;
      }
      setSyncStatus('syncing');
      setSyncMessage('正在与 GitHub 私有 Gist 双向同步…');
      try {
        const localPayload = buildCurrentSyncPayload();
        const { gistId, merged, syncedAt } = await syncWithGitHubGist(
          settings.gistToken,
          settings.gistId,
          localPayload
        );
        await applyMergedPayload(merged, { gistId, lastSyncedAt: syncedAt });
        setSyncStatus('ok');
        setSyncMessage(`已同步 · ${new Date(syncedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`);
        if (!silent) showToast('已与 GitHub Gist 完成跨端同步');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '同步失败';
        setSyncStatus('error');
        setSyncMessage(msg);
        if (!silent) showToast(`同步失败：${msg}`);
      }
    },
    [settings.gistToken, settings.gistId, buildCurrentSyncPayload, applyMergedPayload, showToast]
  );

  // Auto-pull from Gist once on app launch if user enabled autoSync
  useEffect(() => {
    if (ready && settings.autoSync && settings.gistToken.trim()) {
      void syncNow(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const next: UserSettings = {
        ...settings,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setSettings(next);
      await saveSettings(next);
    },
    [settings]
  );

  const computeNextTodayCheckin = useCallback(
    (delta: { newWords?: number; reviewWords?: number; passages?: number; minutes?: number }): CheckinRecord => {
      const date = getTodayDateStr();
      const prev = checkins[date] || {
        date,
        newWordsCount: 0,
        reviewWordsCount: 0,
        passagesRead: 0,
        minutesSpent: 0,
        goalCompleted: false,
        updatedAt: new Date().toISOString(),
      };
      const deltaNewWords = delta.newWords || 0;
      const deltaReviewWords = delta.reviewWords || 0;
      const newWordsCount = prev.newWordsCount + deltaNewWords;
      const reviewWordsCount = prev.reviewWordsCount + deltaReviewWords;
      const passagesRead = prev.passagesRead + (delta.passages || 0);
      const minutesSpent = prev.minutesSpent + (delta.minutes || 0);

      const goalCompleted = evaluateDailyGoalCompleted({
        prevGoalCompleted: prev.goalCompleted,
        dailyNewLimit: settings.dailyNewLimit,
        effectiveReviewLimit: dailyPlan.effectiveReviewLimit,
        prevPendingNewCount: dailyPlan.newWords.length,
        prevPendingReviewCount: dailyPlan.cappedReviewWords.length,
        deltaNewWords,
        deltaReviewWords,
        nextNewWordsCount: newWordsCount,
        nextReviewWordsCount: reviewWordsCount,
      });

      return {
        date,
        newWordsCount,
        reviewWordsCount,
        passagesRead,
        minutesSpent,
        goalCompleted,
        updatedAt: new Date().toISOString(),
      };
    },
    [
      checkins,
      settings.dailyNewLimit,
      dailyPlan.effectiveReviewLimit,
      dailyPlan.newWords.length,
      dailyPlan.cappedReviewWords.length,
    ]
  );

  const maybeTriggerCheckinCelebration = useCallback(
    (prevGoalCompleted: boolean, nextCheckin: CheckinRecord) => {
      if (!prevGoalCompleted && nextCheckin.goalCompleted) {
        stopSpeaking();
        const updatedStreak = computeStreak({
          ...checkins,
          [nextCheckin.date]: nextCheckin,
        });
        setCheckinCelebration({
          date: nextCheckin.date,
          newWordsCount: nextCheckin.newWordsCount,
          reviewWordsCount: nextCheckin.reviewWordsCount,
          passagesRead: nextCheckin.passagesRead,
          streakDays: updatedStreak,
        });
      }
    },
    [checkins]
  );

  const bumpTodayCheckin = useCallback(
    async (delta: { newWords?: number; reviewWords?: number; passages?: number; minutes?: number }) => {
      const nextRec = computeNextTodayCheckin(delta);
      setCheckins((curr) => ({ ...curr, [nextRec.date]: nextRec }));
      await saveCheckin(nextRec);
      return nextRec;
    },
    [computeNextTodayCheckin]
  );

  const reviewWord = useCallback(
    async (word: string, grade: ReviewGrade, contextSentence?: string) => {
      const key = word.trim().toLowerCase();
      if (!key) return;
      const existing = progressMap[key];
      const { updated, isNewWord } = applyWordReview(key, existing, grade);
      if (contextSentence && !updated.contextSentence) {
        updated.contextSentence = contextSentence;
      }

      const prevGoalCompleted = Boolean(checkins[getTodayDateStr()]?.goalCompleted);
      const nextCheckin = computeNextTodayCheckin({
        newWords: isNewWord ? 1 : 0,
        reviewWords: isNewWord ? 0 : 1,
      });

      setProgressMap((curr) => ({ ...curr, [key]: updated }));
      setCheckins((curr) => ({ ...curr, [nextCheckin.date]: nextCheckin }));
      await Promise.all([saveWordProgress(updated), saveCheckin(nextCheckin)]);
      maybeTriggerCheckinCelebration(prevGoalCompleted, nextCheckin);
    },
    [progressMap, checkins, computeNextTodayCheckin, maybeTriggerCheckinCelebration]
  );

  const batchReviewWords = useCallback(
    async (
      entries: Array<{ word: string; grade: ReviewGrade; contextSentence?: string }>,
      passageId?: string,
      readingMinutes?: number
    ) => {
      const updatesByWord: Record<string, WordProgress> = {};
      let newWordsCount = 0;
      let reviewWordsCount = 0;

      for (const entry of entries) {
        const key = entry.word.trim().toLowerCase();
        if (!key) continue;
        const current = updatesByWord[key] || progressMap[key];
        const { updated, isNewWord } = applyWordReview(key, current, entry.grade);
        if (entry.contextSentence && !updated.contextSentence) {
          updated.contextSentence = entry.contextSentence;
        }
        if (passageId && !updated.contextPassageId) {
          updated.contextPassageId = passageId;
        }
        updatesByWord[key] = updated;
        if (isNewWord) newWordsCount++;
        else reviewWordsCount++;
      }

      const changedList = Object.values(updatesByWord);
      const prevGoalCompleted = Boolean(checkins[getTodayDateStr()]?.goalCompleted);
      const nextCheckin = computeNextTodayCheckin({
        newWords: newWordsCount,
        reviewWords: reviewWordsCount,
        passages: passageId ? 1 : 0,
        minutes: readingMinutes ?? (passageId ? 3 : 0),
      });

      if (changedList.length > 0) {
        setProgressMap((curr) => ({ ...curr, ...updatesByWord }));
      }
      setCheckins((curr) => ({ ...curr, [nextCheckin.date]: nextCheckin }));

      await Promise.all([
        changedList.length > 0 ? bulkSaveProgress(changedList) : Promise.resolve(),
        saveCheckin(nextCheckin),
      ]);

      showToast(
        changedList.length > 0
          ? `已完成本篇 ${changedList.length} 个词的 FSRS 评分并记入今日打卡！`
          : '本篇精读已记入今日打卡！'
      );
      maybeTriggerCheckinCelebration(prevGoalCompleted, nextCheckin);
    },
    [progressMap, checkins, computeNextTodayCheckin, maybeTriggerCheckinCelebration, showToast]
  );

  const toggleStarWord = useCallback(
    async (word: string, contextSentence?: string, passageId?: string) => {
      const key = word.trim().toLowerCase();
      if (!key) return;
      const existing = progressMap[key];
      const nextStarred = !(existing?.starred ?? false);
      const next: WordProgress = {
        word: key,
        card: existing?.card ?? null,
        starred: nextStarred,
        inExtraQueue: existing?.inExtraQueue ?? false,
        mastered: existing?.mastered ?? false,
        note: existing?.note ?? '',
        contextSentence: contextSentence || existing?.contextSentence || '',
        contextPassageId: passageId || existing?.contextPassageId,
        reviewCount: existing?.reviewCount ?? 0,
        lastReviewedAt: existing?.lastReviewedAt,
        updatedAt: new Date().toISOString(),
      };
      setProgressMap((curr) => ({ ...curr, [key]: next }));
      await saveWordProgress(next);
      showToast(nextStarred ? `已加入重点单词本：${key}` : `已移出重点单词本：${key}`);
    },
    [progressMap, showToast]
  );

  const toggleExtraQueueWord = useCallback(
    async (word: string, contextSentence?: string) => {
      const key = word.trim().toLowerCase();
      if (!key) return;
      const existing = progressMap[key];
      const nextQueued = !(existing?.inExtraQueue ?? false);
      const next: WordProgress = {
        word: key,
        card: existing?.card ?? null,
        starred: existing?.starred ?? false,
        inExtraQueue: nextQueued,
        mastered: nextQueued ? false : existing?.mastered ?? false,
        note: existing?.note ?? '',
        contextSentence: contextSentence || existing?.contextSentence || '',
        contextPassageId: existing?.contextPassageId,
        reviewCount: existing?.reviewCount ?? 0,
        lastReviewedAt: existing?.lastReviewedAt,
        updatedAt: new Date().toISOString(),
      };
      setProgressMap((curr) => ({ ...curr, [key]: next }));
      await saveWordProgress(next);
      showToast(nextQueued ? `已加入待背词列表：${key}` : `已移出待背词列表：${key}`);
    },
    [progressMap, showToast]
  );

  const updateWordNote = useCallback(
    async (word: string, note: string) => {
      const key = word.trim().toLowerCase();
      const existing = progressMap[key];
      const next: WordProgress = {
        word: key,
        card: existing?.card ?? null,
        starred: existing?.starred ?? false,
        inExtraQueue: existing?.inExtraQueue ?? false,
        mastered: existing?.mastered ?? false,
        note,
        contextSentence: existing?.contextSentence ?? '',
        contextPassageId: existing?.contextPassageId,
        reviewCount: existing?.reviewCount ?? 0,
        lastReviewedAt: existing?.lastReviewedAt,
        updatedAt: new Date().toISOString(),
      };
      setProgressMap((curr) => ({ ...curr, [key]: next }));
      await saveWordProgress(next);
    },
    [progressMap]
  );

  const restoreProgressSnapshot = useCallback(
    async (snapshot: WordProgress | undefined, wordKey: string) => {
      const reverted: WordProgress = snapshot
        ? snapshot
        : {
            word: wordKey,
            card: null,
            starred: false,
            inExtraQueue: false,
            mastered: false,
            note: '',
            contextSentence: '',
            reviewCount: 0,
            updatedAt: new Date().toISOString(),
          };
      setProgressMap((curr) => ({ ...curr, [wordKey]: reverted }));
      await saveWordProgress(reverted);
      showToast(`已撤销：${wordKey} 已恢复待学`);
    },
    [showToast]
  );

  const markWordMastered = useCallback(
    async (word: string, mastered: boolean) => {
      const key = word.trim().toLowerCase();
      if (!key) return;
      const existing = progressMap[key];
      const next: WordProgress = {
        word: key,
        card: existing?.card ?? null,
        starred: mastered ? false : existing?.starred ?? false,
        inExtraQueue: mastered ? false : existing?.inExtraQueue ?? false,
        mastered,
        note: existing?.note ?? '',
        contextSentence: existing?.contextSentence ?? '',
        contextPassageId: existing?.contextPassageId,
        reviewCount: existing?.reviewCount ?? 0,
        lastReviewedAt: existing?.lastReviewedAt,
        updatedAt: new Date().toISOString(),
      };
      setProgressMap((curr) => ({ ...curr, [key]: next }));
      await saveWordProgress(next);
      if (mastered) {
        const prevSnapshot = existing ? { ...existing } : undefined;
        showToast(`已斩熟词：${key}（不占今日名额）`, {
          label: '撤销',
          onClick: () => void restoreProgressSnapshot(prevSnapshot, key),
        });
      } else {
        showToast(`已移回待背列表：${key}`);
      }
    },
    [progressMap, showToast, restoreProgressSnapshot]
  );

  const batchMarkWordsMastered = useCallback(
    async (words: string[], mastered: boolean) => {
      const unique = Array.from(
        new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean))
      );
      if (unique.length === 0) return;

      const nowIso = new Date().toISOString();
      const snapshots = new Map<string, WordProgress | undefined>();
      const updates: WordProgress[] = [];

      for (const key of unique) {
        const existing = progressMap[key];
        snapshots.set(key, existing ? { ...existing } : undefined);
        updates.push({
          word: key,
          card: existing?.card ?? null,
          starred: mastered ? false : existing?.starred ?? false,
          inExtraQueue: mastered ? false : existing?.inExtraQueue ?? false,
          mastered,
          note: existing?.note ?? '',
          contextSentence: existing?.contextSentence ?? '',
          contextPassageId: existing?.contextPassageId,
          reviewCount: existing?.reviewCount ?? 0,
          lastReviewedAt: existing?.lastReviewedAt,
          updatedAt: nowIso,
        });
      }

      setProgressMap((curr) => {
        const nextMap = { ...curr };
        for (const u of updates) nextMap[u.word] = u;
        return nextMap;
      });
      await bulkSaveProgress(updates);

      if (mastered) {
        showToast(`已批量斩掉 ${unique.length} 个熟词（不占今日名额）`, {
          label: '撤销',
          onClick: () => {
            void (async () => {
              const revertTime = new Date().toISOString();
              const revertItems: WordProgress[] = unique.map((key) => {
                const snap = snapshots.get(key);
                return (
                  snap || {
                    word: key,
                    card: null,
                    starred: false,
                    inExtraQueue: false,
                    mastered: false,
                    note: '',
                    contextSentence: '',
                    reviewCount: 0,
                    updatedAt: revertTime,
                  }
                );
              });
              setProgressMap((curr) => {
                const nextMap = { ...curr };
                for (const r of revertItems) nextMap[r.word] = r;
                return nextMap;
              });
              await bulkSaveProgress(revertItems);
              showToast(`已撤销批量斩词（${unique.length} 词已恢复）`);
            })();
          },
        });
      } else {
        showToast(`已将 ${unique.length} 词移回待学队列`);
      }
    },
    [progressMap, showToast]
  );

  const recordPassageCompleted = useCallback(
    async (_passageId: string, minutes = 3) => {
      await bumpTodayCheckin({ passages: 1, minutes });
      showToast('本篇段落精读已计入今日打卡！');
    },
    [bumpTodayCheckin, showToast]
  );

  const addCustomWordbook = useCallback(
    async (book: WordbookData) => {
      await saveCustomBook(book);
      setCustomBooks((prev) => [...prev, book]);
      const nextSelected = Array.from(new Set([...settings.selectedBookIds, book.id]));
      await updateSettings({ selectedBookIds: nextSelected });
      showToast(`已添加并启用词书「${book.name}」（${book.wordCount} 词）`);
    },
    [settings.selectedBookIds, updateSettings, showToast]
  );

  const removeCustomWordbook = useCallback(
    async (id: string) => {
      await deleteCustomBook(id);
      setCustomBooks((prev) => prev.filter((b) => b.id !== id));
      if (settings.selectedBookIds.includes(id)) {
        await updateSettings({
          selectedBookIds: settings.selectedBookIds.filter((bid) => bid !== id),
        });
      }
      showToast('已删除自定义词书');
    },
    [settings.selectedBookIds, updateSettings, showToast]
  );

  const addCustomPassage = useCallback(
    async (passage: PassageItem, silent = false) => {
      await saveCustomPassage(passage);
      setCustomPassages((prev) => [passage, ...prev.filter((p) => p.id !== passage.id)]);
      if (!silent) {
        showToast(`已保存短文「${passage.title}」`);
      }
    },
    [showToast]
  );

  const removeCustomPassage = useCallback(
    async (id: string) => {
      await deleteCustomPassage(id);
      setCustomPassages((prev) => prev.filter((p) => p.id !== id));
      showToast('已删除自定义短文');
    },
    [showToast]
  );

  const installCustomDictionary = useCallback(
    async (
      sourceName: string,
      entries: CustomDictEntry[],
      onProgress?: (saved: number, total: number) => void
    ) => {
      await replaceCustomDictEntries(entries, onProgress);
      await updateSettings({
        customDictName: sourceName,
        customDictCount: entries.length,
        preferCustomDict: true,
      });
      showToast(`已成功导入本地词典「${sourceName}」（${entries.length.toLocaleString()} 条）`);
    },
    [updateSettings, showToast]
  );

  const removeCustomDictionary = useCallback(async () => {
    await clearCustomDict();
    await updateSettings({
      customDictName: '',
      customDictCount: 0,
    });
    showToast('已清除本地导入的自定义词典');
  }, [updateSettings, showToast]);

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(buildCurrentSyncPayload(), null, 2);
  }, [buildCurrentSyncPayload]);

  const importBackupJson = useCallback(
    async (jsonText: string) => {
      const parsed = JSON.parse(jsonText) as SyncPayload;
      if (!parsed || typeof parsed !== 'object' || !parsed.progress) {
        throw new Error('备份文件格式无效');
      }
      const merged = mergeSyncPayloads(buildCurrentSyncPayload(), parsed);
      await applyMergedPayload(merged);
      showToast('已成功恢复并合并备份数据');
    },
    [buildCurrentSyncPayload, applyMergedPayload, showToast]
  );

  return (
    <VocabContext.Provider
      value={{
        ready,
        loadError,
        dictCore,
        lemmaMap,
        zkSet,
        builtInBookMetas,
        allBooks,
        selectedBooks,
        customBooks,
        curatedPassages,
        customPassages,
        allPassages,
        staticDailyNews,
        settings,
        progressMap,
        checkins,
        rankedWords,
        rankedWordMap,
        activeBookWordSet,
        filteredBasicCount,
        dailyPlan,
        starredQueue,
        streakDays,
        syncStatus,
        syncMessage,
        toastMessage,
        toastAction,
        showToast,
        clearToast,
        checkinCelebration,
        dismissCheckinCelebration,
        updateSettings,
        reviewWord,
        batchReviewWords,
        toggleStarWord,
        toggleExtraQueueWord,
        updateWordNote,
        markWordMastered,
        batchMarkWordsMastered,
        recordPassageCompleted,
        addCustomWordbook,
        removeCustomWordbook,
        addCustomPassage,
        removeCustomPassage,
        installCustomDictionary,
        removeCustomDictionary,
        syncNow,
        exportBackupJson,
        importBackupJson,
      }}
    >
      {children}
    </VocabContext.Provider>
  );
};

export function useVocab(): VocabContextValue {
  const ctx = useContext(VocabContext);
  if (!ctx) throw new Error('useVocab must be used within VocabProvider');
  return ctx;
}
