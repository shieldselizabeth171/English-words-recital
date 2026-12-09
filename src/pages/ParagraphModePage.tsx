import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Eye,
  ExternalLink,
  Globe,
  MessageSquareQuote,
  Newspaper,
  PanelRightClose,
  Puzzle,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ClozePracticeView } from '../components/ClozePracticeView';
import { DailyNewsRail } from '../components/DailyNewsRail';
import { PassageReviewPanel } from '../components/PassageReviewPanel';
import { WordInspector } from '../components/WordInspector';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EditorialRule,
  SegmentedTabs,
} from '../components/ui';
import { useVocab } from '../context/VocabContext';
import {
  type CloudHealthResult,
  generateContextPassage,
  hasCloudEndpointConfigured,
  PASSAGE_STYLES,
  probeCloudApiHealth,
  resolveCloudApiBase,
} from '../core/aiPassageGenerator';
import {
  buildClozeSegments,
  buildDailyReadingParts,
} from '../core/dailyReadingEngine';
import {
  setSpeakingRate,
  speakText,
  speakWord,
  stopSpeaking,
  translateWithGoogle,
} from '../core/dictionaryService';
import {
  fetchWebArticleByUrl,
  loadDailyNews,
  newsArticleToPassage,
  rankNewsForUser,
} from '../core/newsFeedService';
import { getTodayDateStr } from '../core/srsScheduler';
import { tokenizePassage } from '../core/textTokenizer';
import type {
  DailyNewsSnapshot,
  PassageItem,
  PassageStyleKind,
  PublicQuotaInfo,
  RankedNewsArticle,
  ReviewGrade,
} from '../types/vocab';

type StudioTab = 'daily' | 'news' | 'archive';

const AI_TOPICS = [
  '当代科技与社会思辨',
  '城市规划与可持续发展',
  '教育公平与认知心理',
  '生物科技与公共伦理',
  '全球气候与经济转型',
];

export const ParagraphModePage: React.FC = () => {
  const {
    allPassages,
    curatedPassages,
    customPassages,
    staticDailyNews,
    dictCore,
    lemmaMap,
    activeBookWordSet,
    dailyPlan,
    progressMap,
    settings,
    updateSettings,
    toggleStarWord,
    batchReviewWords,
    addCustomPassage,
    removeCustomPassage,
    showToast,
  } = useVocab();

  const todayDateStr = getTodayDateStr();

  const [studioTab, setStudioTab] = useState<StudioTab>('daily');
  const [selectedPassageId, setSelectedPassageId] = useState<string>('');
  const [ephemeralPassage, setEphemeralPassage] = useState<PassageItem | null>(null);
  const [selectedWordInfo, setSelectedWordInfo] = useState<{
    lemma: string;
    raw: string;
    sentence: string;
  } | null>(null);

  // Reading helpers & interactive Cloze
  const [isReadingAloud, setIsReadingAloud] = useState(false);
  const [readSpeed, setReadSpeed] = useState<number>(0.95);
  const [fullTranslation, setFullTranslation] = useState<string | null>(null);
  const [translatingFull, setTranslatingFull] = useState(false);
  const [isClozeMode, setIsClozeMode] = useState(false);
  const [clozeOverrides, setClozeOverrides] = useState<Record<string, ReviewGrade> | null>(null);

  // Cloud health & quota state
  const [cloudHealth, setCloudHealth] = useState<CloudHealthResult | null>(null);
  const [cloudProbeDone, setCloudProbeDone] = useState(false);
  const [quotaInfo, setQuotaInfo] = useState<PublicQuotaInfo | null>(null);

  // Daily personalized generation state
  const [dailyTopicIdx, setDailyTopicIdx] = useState(0);
  const [generatingSignature, setGeneratingSignature] = useState<string | null>(null);
  const [dailyGenError, setDailyGenError] = useState<string | null>(null);
  const autoTriedSignaturesRef = useRef<Set<string>>(new Set());

  // Daily news feed state
  const [newsSnapshot, setNewsSnapshot] = useState<DailyNewsSnapshot | null>(staticDailyNews);
  const [newsSourceMode, setNewsSourceMode] = useState<'live-api' | 'static-snapshot' | 'none'>(
    staticDailyNews ? 'static-snapshot' : 'none'
  );
  const [loadingNews, setLoadingNews] = useState(false);

  const readerCardRef = useRef<HTMLDivElement | null>(null);

  const apiBase = useMemo(() => resolveCloudApiBase(settings), [settings]);
  const hasByokKey = Boolean(settings.llmApiKey.trim());
  const canUseAi = hasByokKey || Boolean(cloudHealth?.aiConfigured);
  const canFetchUrl = hasCloudEndpointConfigured(settings) && Boolean(cloudHealth?.ok);

  // Probe cloud health once on mount / whenever cloudApiBaseUrl changes
  useEffect(() => {
    let active = true;
    setCloudProbeDone(false);
    probeCloudApiHealth(settings).then((res) => {
      if (!active) return;
      setCloudHealth(res);
      if (res?.quota) setQuotaInfo(res.quota);
      setCloudProbeDone(true);
    });
    return () => {
      active = false;
    };
  }, [settings.cloudApiBaseUrl]);

  // Load daily news (cached live API -> static snapshot fallback)
  const refreshNews = useCallback(
    async (forceRefresh = false) => {
      setLoadingNews(true);
      try {
        const res = await loadDailyNews(apiBase, staticDailyNews, forceRefresh);
        if (res.snapshot) {
          setNewsSnapshot(res.snapshot);
          setNewsSourceMode(res.sourceMode);
        }
      } finally {
        setLoadingNews(false);
      }
    },
    [apiBase, staticDailyNews]
  );

  useEffect(() => {
    void refreshNews(false);
  }, [refreshNews]);

  useEffect(() => () => stopSpeaking(), []);

  // Today's previously generated daily passages stored in IndexedDB
  const todaySavedDailyPassages = useMemo(() => {
    return customPassages
      .filter((p) => p.source === 'ai' && p.dailyDate === todayDateStr)
      .sort((a, b) => (a.partIndex ?? 0) - (b.partIndex ?? 0) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [customPassages, todayDateStr]);

  // Words already studied/reviewed today remain part of today's study words for paragraph highlighting
  const todayReviewedWords = useMemo(() => {
    const words: string[] = [];
    for (const p of Object.values(progressMap)) {
      if (p.reviewCount > 0 && p.lastReviewedAt) {
        const reviewedDate = getTodayDateStr(new Date(p.lastReviewedAt));
        if (reviewedDate === todayDateStr) {
          words.push(p.word);
        }
      }
    }
    return words;
  }, [progressMap, todayDateStr]);

  const todayTargetSet = useMemo(() => {
    const set = new Set<string>(dailyPlan.todayAllTargets);
    for (const w of todayReviewedWords) {
      set.add(w);
    }
    for (const p of todaySavedDailyPassages) {
      for (const w of p.targetWords || []) {
        set.add(w);
      }
    }
    return set;
  }, [dailyPlan.todayAllTargets, todayReviewedWords, todaySavedDailyPassages]);

  const starredSet = useMemo(() => {
    const s = new Set<string>();
    for (const p of Object.values(progressMap)) {
      if (p.starred && !p.mastered) s.add(p.word);
    }
    return s;
  }, [progressMap]);

  const rankedNewsArticles = useMemo(() => {
    const rawArticles = newsSnapshot?.articles || staticDailyNews?.articles || [];
    if (rawArticles.length === 0) return [];
    return rankNewsForUser(rawArticles, {
      todayTargetSet,
      starredSet,
      activeBookWordSet,
      lemmaMap,
      dictCore,
    });
  }, [newsSnapshot, staticDailyNews, todayTargetSet, starredSet, activeBookWordSet, lemmaMap, dictCore]);

  // Split remaining unreviewed today targets into balanced 8-10 word Parts
  const pendingDailyParts = useMemo(
    () => buildDailyReadingParts(todayDateStr, dailyPlan.todayAllTargets, 9),
    [todayDateStr, dailyPlan.todayAllTargets]
  );

  // Unified Daily Part list: completed saved parts (whose words are no longer in pending queue) + pending parts
  const dailyPartsList = useMemo(() => {
    const pendingBySig = new Map(pendingDailyParts.map((p) => [p.signature, p]));
    const completedSaved = todaySavedDailyPassages.filter(
      (p) => !p.chunkSignature || !pendingBySig.has(p.chunkSignature)
    );

    const items: Array<{
      key: string;
      displayIndex: number;
      words: string[];
      signature: string;
      cachedPassage: PassageItem | null;
      isDone: boolean;
    }> = [];

    for (const p of completedSaved) {
      items.push({
        key: p.id,
        displayIndex: items.length + 1,
        words: p.targetWords || [],
        signature: p.chunkSignature || p.id,
        cachedPassage: p,
        isDone: true,
      });
    }

    for (let i = 0; i < pendingDailyParts.length; i++) {
      const part = pendingDailyParts[i];
      const cached =
        todaySavedDailyPassages.find((p) => p.chunkSignature === part.signature) || null;
      items.push({
        key: part.signature,
        displayIndex: items.length + 1,
        words: part.words,
        signature: part.signature,
        cachedPassage: cached,
        isDone: false,
      });
    }

    return items;
  }, [todaySavedDailyPassages, pendingDailyParts]);

  // Determine the active passage shown in the reading spread
  const activePassage: PassageItem | undefined = useMemo(() => {
    if (ephemeralPassage && ephemeralPassage.id === selectedPassageId) {
      return ephemeralPassage;
    }
    if (selectedPassageId) {
      const found = allPassages.find((p) => p.id === selectedPassageId);
      if (found) return found;
    }
    if (studioTab === 'daily') {
      return dailyPartsList[0]?.cachedPassage || todaySavedDailyPassages[0] || undefined;
    }
    return allPassages[0];
  }, [
    ephemeralPassage,
    selectedPassageId,
    allPassages,
    studioTab,
    dailyPartsList,
    todaySavedDailyPassages,
  ]);

  const generateForDailyPart = useCallback(
    async (
      part: { displayIndex: number; words: string[]; signature: string },
      options: {
        style?: PassageStyleKind;
        newsArticle?: RankedNewsArticle;
        forceNewTopic?: boolean;
        silentToast?: boolean;
        reuseId?: string;
      } = {}
    ) => {
      setDailyGenError(null);
      setGeneratingSignature(part.signature);
      const nextTopicIdx = options.forceNewTopic
        ? (dailyTopicIdx + 1) % AI_TOPICS.length
        : dailyTopicIdx;
      if (options.forceNewTopic) setDailyTopicIdx(nextTopicIdx);

      const style = options.newsArticle
        ? 'news-adapt'
        : options.style || settings.preferredPassageStyle || 'editorial';

      try {
        const result = await generateContextPassage({
          targetWords: part.words,
          topic: options.newsArticle
            ? options.newsArticle.title
            : AI_TOPICS[nextTopicIdx],
          settings,
          style,
          newsContext: options.newsArticle
            ? {
                title: options.newsArticle.title,
                sourceName: options.newsArticle.sourceName,
                summary: options.newsArticle.summary,
                url: options.newsArticle.url,
              }
            : undefined,
          dailyDate: todayDateStr,
          partIndex: part.displayIndex - 1,
          chunkSignature: part.signature,
          reuseId: options.reuseId,
          lemmaMap,
          dictCore,
          bookWordSet: activeBookWordSet,
        });

        if (result.quota) setQuotaInfo(result.quota);
        await addCustomPassage(result.passage, Boolean(options.silentToast));
        setEphemeralPassage(null);
        setSelectedPassageId(result.passage.id);
        setSelectedWordInfo(null);
        setFullTranslation(null);
        setIsClozeMode(false);
        setClozeOverrides(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '生成今日短文失败';
        setDailyGenError(msg);
        if (!options.silentToast) showToast(msg);
      } finally {
        setGeneratingSignature(null);
      }
    },
    [
      dailyTopicIdx,
      settings,
      todayDateStr,
      lemmaMap,
      dictCore,
      activeBookWordSet,
      addCustomPassage,
      showToast,
    ]
  );

  // Auto-generate Part 1 once on first daily visit ONLY when no daily passage has been created today yet;
  // Part 2 / Part 3 are strictly triggered on demand by the user to save quota and keep focus.
  useEffect(() => {
    if (studioTab !== 'daily') return;
    if (!cloudProbeDone && !hasByokKey) return;
    if (!canUseAi) return;
    if (generatingSignature || dailyGenError) return;

    const firstPending = dailyPartsList.find((p) => !p.isDone);
    if (!firstPending) return;

    if (firstPending.cachedPassage) {
      if (!selectedPassageId) {
        setSelectedPassageId(firstPending.cachedPassage.id);
      }
      return;
    }

    // Never auto-generate Part 2+ after user finishes Part 1 or already generated today
    if (todaySavedDailyPassages.length > 0) return;

    if (autoTriedSignaturesRef.current.has(firstPending.signature)) return;
    autoTriedSignaturesRef.current.add(firstPending.signature);

    void generateForDailyPart(firstPending, { silentToast: true });
  }, [
    studioTab,
    cloudProbeDone,
    hasByokKey,
    canUseAi,
    dailyPartsList,
    todaySavedDailyPassages.length,
    selectedPassageId,
    generatingSignature,
    dailyGenError,
    generateForDailyPart,
  ]);

  const tokenized = useMemo(() => {
    if (!activePassage) {
      return {
        paragraphs: [],
        sentences: [],
        matchedTodayWords: [],
        matchedStarredWords: [],
        matchedBookWords: [],
      };
    }
    const targetPool =
      activePassage.targetWords &&
      activePassage.targetWords.length > 0 &&
      (!activePassage.dailyDate || activePassage.dailyDate === todayDateStr)
        ? new Set([...todayTargetSet, ...activePassage.targetWords])
        : todayTargetSet;

    return tokenizePassage(activePassage.content, {
      lemmaMap,
      dictCore,
      todayTargetSet: targetPool,
      bookWordSet: activeBookWordSet,
      progressMap,
      highlightMode: settings.highlightMode,
    });
  }, [
    activePassage,
    todayDateStr,
    todayTargetSet,
    lemmaMap,
    dictCore,
    activeBookWordSet,
    progressMap,
    settings.highlightMode,
  ]);

  const reviewTargetWords = useMemo(() => {
    if (!activePassage) return [];
    if (activePassage.targetWords && activePassage.targetWords.length > 0) {
      return activePassage.targetWords;
    }
    if (tokenized.matchedTodayWords.length > 0) {
      return tokenized.matchedTodayWords.slice(0, 12);
    }
    return tokenized.matchedBookWords.slice(0, 10);
  }, [activePassage, tokenized.matchedTodayWords, tokenized.matchedBookWords]);

  const clozeData = useMemo(() => {
    if (!activePassage || reviewTargetWords.length < 2) return null;
    return buildClozeSegments(
      tokenized.paragraphs,
      new Set(reviewTargetWords),
      dictCore
    );
  }, [activePassage, tokenized.paragraphs, reviewTargetWords, dictCore]);

  const handleCloseInspector = useCallback(() => {
    setSelectedWordInfo(null);
  }, []);

  useEffect(() => {
    if (!selectedWordInfo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedWordInfo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedWordInfo]);

  const selectPassageForReading = useCallback((passage: PassageItem, isEphemeral = false) => {
    stopSpeaking();
    setIsReadingAloud(false);
    setFullTranslation(null);
    setSelectedWordInfo(null);
    setIsClozeMode(false);
    setClozeOverrides(null);
    if (isEphemeral) {
      setEphemeralPassage(passage);
    } else {
      setEphemeralPassage(null);
    }
    setSelectedPassageId(passage.id);
    setTimeout(() => {
      readerCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, []);

  const handleToggleReadAloud = () => {
    if (!activePassage) return;
    if (isReadingAloud) {
      stopSpeaking();
      setIsReadingAloud(false);
    } else {
      setIsReadingAloud(true);
      speakText(activePassage.content, settings.preferredAccent, readSpeed, () => {
        setIsReadingAloud(false);
      });
    }
  };

  const handleTranslatePassage = async () => {
    if (!activePassage) return;
    if (fullTranslation) {
      setFullTranslation(null);
      return;
    }
    setTranslatingFull(true);
    const res = await translateWithGoogle(activePassage.content, settings.translateEndpoint);
    setTranslatingFull(false);
    if (res.translatedText) {
      setFullTranslation(res.translatedText);
    } else {
      window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSavePasted = async (title: string, content: string) => {
    const clean = content.trim();
    if (clean.length < 20) {
      throw new Error('请粘贴至少一句完整英文段落');
    }
    const newPassage: PassageItem = {
      id: `pasted-${Date.now()}`,
      title: title.trim() || `自选外刊精读 · ${new Date().toLocaleDateString('zh-CN')}`,
      topic: '自选文本',
      difficulty: '自定义语境',
      readingMinutes: Math.max(1, Math.round(clean.split(/\s+/).length / 130)),
      content: clean,
      source: 'pasted',
      createdAt: new Date().toISOString(),
    };
    await addCustomPassage(newPassage);
    selectPassageForReading(newPassage);
  };

  const handleImportUrl = async (url: string) => {
    const extracted = await fetchWebArticleByUrl(url, apiBase);
    await addCustomPassage(extracted);
    selectPassageForReading(extracted);
  };

  const handleAdaptNewsArticle = async (article: RankedNewsArticle) => {
    const firstPending = dailyPartsList.find((p) => !p.isDone) || dailyPartsList[0];
    const targetPart = firstPending || {
      displayIndex: 1,
      words: activeBookWordSet.size > 0 ? Array.from(activeBookWordSet).slice(0, 9) : [],
      signature: `${todayDateStr}::news-${article.id}`,
      cachedPassage: null,
    };
    if (targetPart.words.length === 0) {
      showToast('当前没有可用于植入的待背词，请先在词书中心选择词书。');
      return;
    }
    setStudioTab('daily');
    await generateForDailyPart(
      {
        displayIndex: targetPart.displayIndex,
        words: targetPart.words,
        signature: targetPart.signature,
      },
      {
        newsArticle: article,
        reuseId: firstPending?.cachedPassage?.id,
      }
    );
  };

  const currentDailyPartIdx = useMemo(() => {
    if (!activePassage) return -1;
    return dailyPartsList.findIndex(
      (p) => p.cachedPassage?.id === activePassage.id || p.signature === activePassage.chunkSignature
    );
  }, [dailyPartsList, activePassage]);

  const nextDailyPart =
    currentDailyPartIdx >= 0 && currentDailyPartIdx + 1 < dailyPartsList.length
      ? dailyPartsList[currentDailyPartIdx + 1]
      : null;

  const historyPassages = useMemo(
    () => customPassages.filter((p) => !(p.source === 'ai' && p.dailyDate === todayDateStr)),
    [customPassages, todayDateStr]
  );

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Studio Track Navigation & Header */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="font-mono-label text-[10.5px] text-[var(--accent-forest)]">
              CONTEXT READING STUDIO
            </span>
            <SegmentedTabs
              variant="forest"
              value={studioTab}
              onChange={(tab) => setStudioTab(tab)}
              items={[
                {
                  id: 'daily',
                  label: `今日专属精读 (${dailyPartsList.length || 0})`,
                },
                {
                  id: 'news',
                  label: `每日真实外刊 (${rankedNewsArticles.length})`,
                },
                {
                  id: 'archive',
                  label: `离线经典 & 历史 (${curatedPassages.length + historyPassages.length})`,
                },
              ]}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {hasByokKey ? (
              <Badge variant="forest" mono>
                个人 API 无限制
              </Badge>
            ) : cloudHealth?.aiConfigured ? (
              <Badge variant={quotaInfo && quotaInfo.remaining === 0 ? 'rose' : 'amber'} mono>
                今日公共 AI 额度 {quotaInfo ? `${quotaInfo.remaining}/${quotaInfo.limit}` : `${cloudHealth.dailyLimit}/${cloudHealth.dailyLimit}`}
              </Badge>
            ) : (
              <Badge variant="neutral" mono>
                纯静态模式 · 真实外刊可用
              </Badge>
            )}
          </div>
        </div>

        {/* TRACK 1: Daily Personalized Chunked Passages */}
        {studioTab === 'daily' && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-[var(--ink-secondary)]">
                  已为你将今日{' '}
                  <strong className="font-mono text-[var(--accent-forest)] tabular-nums">
                    {dailyPlan.todayAllTargets.length}
                  </strong>{' '}
                  个待背词拆为{' '}
                  <strong className="font-mono text-[var(--ink-primary)] tabular-nums">
                    {dailyPartsList.length}
                  </strong>{' '}
                  篇专属短文（8–10 词/篇）
                </span>
              </div>

              {/* Prose Style Selector */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-[var(--ink-muted)]">体裁：</span>
                {(['editorial', 'story', 'science'] as const).map((st) => {
                  const active = settings.preferredPassageStyle === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void updateSettings({ preferredPassageStyle: st })}
                      className={`btn-tactile px-2 py-1 rounded-[5px] border text-[11px] cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)] text-[var(--accent-forest)] font-medium'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {PASSAGE_STYLES[st].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {dailyPartsList.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {dailyPartsList.map((part) => {
                  const isActive =
                    Boolean(part.cachedPassage && activePassage?.id === part.cachedPassage.id) ||
                    (activePassage?.chunkSignature === part.signature && Boolean(part.signature));
                  const isGeneratingThis = generatingSignature === part.signature;
                  const coveredCount = part.cachedPassage?.coveredWords?.length ?? part.words.length;

                  return (
                    <div
                      key={part.key}
                      className={`rounded-[6px] border p-3 flex flex-col justify-between gap-2.5 transition-colors ${
                        isActive
                          ? 'bg-[var(--accent-forest-soft)]/55 border-[var(--accent-forest)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-[var(--accent-forest)]">
                            PART {String(part.displayIndex).padStart(2, '0')} · {part.words.length} 词
                          </span>
                          {part.isDone ? (
                            <Badge variant="forest" mono>
                              已打卡
                            </Badge>
                          ) : part.cachedPassage ? (
                            <Badge variant="neutral" mono>
                              已生成 {coveredCount}/{part.words.length}
                            </Badge>
                          ) : (
                            <Badge variant="amber" mono>
                              {isGeneratingThis ? '生成中…' : '待生成'}
                            </Badge>
                          )}
                        </div>

                        {part.cachedPassage && (
                          <div className="font-editorial text-[13.5px] font-medium text-[var(--ink-primary)] line-clamp-1">
                            {part.cachedPassage.title}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1">
                          {part.words.map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() =>
                                setSelectedWordInfo({ lemma: w, raw: w, sentence: '' })
                              }
                              className="text-[11px] px-1.5 py-0.5 rounded-[4px] bg-[var(--bg-paper)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--accent-forest)] hover:text-[var(--accent-forest)] cursor-pointer"
                            >
                              {w}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pt-1">
                        {part.cachedPassage ? (
                          <>
                            <Button
                              variant={isActive ? 'primary' : 'secondary'}
                              size="xs"
                              className="flex-1"
                              onClick={() => selectPassageForReading(part.cachedPassage!)}
                            >
                              {isActive ? '正在阅读' : '打开阅读'}
                            </Button>
                            <Button
                              variant="subtle"
                              size="xs"
                              disabled={Boolean(generatingSignature) || !canUseAi}
                              title="换一个话题或当前体裁重新生成此篇"
                              onClick={() =>
                                void generateForDailyPart(part, {
                                  forceNewTopic: true,
                                  reuseId: part.cachedPassage?.id,
                                })
                              }
                            >
                              <RefreshCw className={`w-3 h-3 ${isGeneratingThis ? 'animate-spin' : ''}`} />
                              换一篇
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="primary"
                            size="xs"
                            className="w-full"
                            disabled={Boolean(generatingSignature) || !canUseAi}
                            onClick={() => void generateForDailyPart(part)}
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[var(--band-accent)]" />
                            {isGeneratingThis
                              ? 'AI 正在编织本篇…'
                              : canUseAi
                                ? `生成 Part ${part.displayIndex} 专属短文`
                                : '需连接云端 AI 或个人 Key'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-[6px] bg-[var(--accent-forest-soft)]/50 border border-[var(--accent-forest)]/25 p-4 text-xs text-[var(--accent-forest)] flex items-center justify-between gap-3 flex-wrap">
                <span>
                  太棒了！今日待背队列已全部完成 🎉 你可以前往「每日真实外刊」泛读新鲜外刊，或在「词书中心」调整每日词量。
                </span>
                <Button variant="primary" size="xs" onClick={() => setStudioTab('news')}>
                  <Newspaper className="w-3.5 h-3.5" />
                  逛逛今日外刊
                </Button>
              </div>
            )}

            {/* Onboarding / Error Hint when AI is unavailable or fails */}
            {!canUseAi && cloudProbeDone && (
              <div className="rounded-[6px] bg-[var(--bg-paper)] border border-[var(--accent-amber-border)] p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
                <div className="space-y-0.5 text-[var(--ink-secondary)]">
                  <div className="font-semibold text-[var(--ink-primary)]">
                    提示：当前页面尚未连接公共 AI 后端，也未配置个人 API Key
                  </div>
                  <div>
                    你现在就可以直接点击上方单词标签查词，或切换到「每日真实外刊」按你的词表推荐精读真外刊；若要开启每日 AI 专属填词短文，可在「设置同步」填入免费 Gemini Key 或连接 Vercel/Worker 服务地址。
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => setStudioTab('news')}
                  className="shrink-0"
                >
                  <Newspaper className="w-3.5 h-3.5" />
                  前往每日真实外刊
                </Button>
              </div>
            )}

            {dailyGenError && (
              <div className="rounded-[6px] bg-[var(--accent-rose-bg)]/55 border border-[var(--accent-rose)] px-3.5 py-2.5 text-xs text-[var(--accent-rose-ink)] flex items-center justify-between gap-2 flex-wrap">
                <span>{dailyGenError}</span>
                <Button
                  variant="subtle"
                  size="xs"
                  onClick={() => {
                    const target = dailyPartsList[0];
                    if (target) void generateForDailyPart(target);
                  }}
                >
                  重试
                </Button>
              </div>
            )}
          </div>
        )}

        {/* TRACK 2: Daily Real English News Rail */}
        {studioTab === 'news' && (
          <DailyNewsRail
            snapshot={newsSnapshot}
            rankedArticles={rankedNewsArticles}
            loading={loadingNews}
            sourceMode={newsSourceMode}
            hasDailyTargets={dailyPlan.todayAllTargets.length > 0 || activeBookWordSet.size > 0}
            canUseAi={canUseAi}
            canFetchUrl={canFetchUrl}
            onRefreshNews={() => void refreshNews(true)}
            onReadArticle={(article) => {
              const p = newsArticleToPassage(article);
              selectPassageForReading(p, true);
            }}
            onAdaptArticleWithTodayWords={(article) => void handleAdaptNewsArticle(article)}
            onImportUrl={handleImportUrl}
            onSavePasted={handleSavePasted}
          />
        )}

        {/* TRACK 3: Offline Classic 12 + Saved History */}
        {studioTab === 'archive' && (
          <div className="space-y-3 pt-1">
            {historyPassages.length > 0 && (
              <div className="space-y-2">
                <div className="font-mono-label text-[10px] text-[var(--accent-forest)]">
                  SAVED & CUSTOM PASSAGES · {historyPassages.length} 篇
                </div>
                <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
                  {historyPassages.map((p) => {
                    const active = activePassage?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectPassageForReading(p)}
                        className={`btn-tactile shrink-0 text-left px-3 py-2 rounded-[6px] border text-xs cursor-pointer max-w-[240px] ${
                          active
                            ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)] text-[var(--ink-primary)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-[10px] text-[var(--ink-muted)]">
                          <span>
                            {p.source === 'url'
                              ? '网页抓取'
                              : p.source === 'pasted'
                                ? '自选粘贴'
                                : 'AI 往期'}
                          </span>
                          {p.dailyDate && <span>· {p.dailyDate}</span>}
                        </div>
                        <div className="font-editorial font-medium text-[13px] truncate mt-0.5 text-[var(--ink-primary)]">
                          {p.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="font-mono-label text-[10px] text-[var(--ink-muted)] flex items-center gap-1.5">
                <Archive className="w-3.5 h-3.5" />
                OFFLINE CLASSICS · 原置离线精选 ({curatedPassages.length} 篇离线可用)
              </div>
              <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
                {curatedPassages.map((p, idx) => {
                  const active = activePassage?.id === p.id;
                  const num = String(idx + 1).padStart(2, '0');
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectPassageForReading(p)}
                      className={`btn-tactile shrink-0 text-left px-3 py-2 rounded-[6px] border text-xs cursor-pointer max-w-[235px] ${
                        active
                          ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)] text-[var(--ink-primary)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[10px] text-[var(--ink-muted)]">
                        <span className="font-mono font-semibold text-[var(--accent-forest)]">{num}</span>
                        <span>·</span>
                        <span className="truncate">{p.topic}</span>
                      </div>
                      <div className="font-editorial font-medium text-[13px] truncate mt-0.5 text-[var(--ink-primary)]">
                        {p.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Main Workspace: Full-width Focused Reading, or Split with Dismissible Dictionary Panel */}
      {activePassage ? (
        <div
          ref={readerCardRef}
          className={
            selectedWordInfo
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
              : 'max-w-4xl mx-auto w-full'
          }
        >
          {/* Article Column */}
          <Card
            variant="topped"
            className={`${selectedWordInfo ? 'lg:col-span-7 xl:col-span-8' : 'w-full'} p-5 sm:p-8 space-y-5`}
          >
            {/* Article Masthead */}
            <header className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="forest" mono>
                    {activePassage.source === 'ai'
                      ? activePassage.partIndex !== undefined
                        ? `DAILY PART ${String(activePassage.partIndex + 1).padStart(2, '0')}`
                        : 'AI CONTEXT'
                      : activePassage.source === 'news'
                        ? activePassage.sourceName || 'REAL NEWS'
                        : activePassage.source === 'url'
                          ? 'WEB ARTICLE'
                          : 'CLASSIC ISSUE'}
                  </Badge>
                  <Badge variant="neutral">{activePassage.topic}</Badge>
                  {activePassage.coveredWords && activePassage.targetWords && (
                    <Badge
                      variant={
                        activePassage.coveredWords.length === activePassage.targetWords.length
                          ? 'forest'
                          : 'amber'
                      }
                      mono
                    >
                      覆盖 {activePassage.coveredWords.length}/{activePassage.targetWords.length} 目标词
                    </Badge>
                  )}
                  <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                    {tokenized.matchedBookWords.length} SYLLABUS · {tokenized.matchedTodayWords.length} TARGETS
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="font-mono-label text-[10px] text-[var(--ink-muted)] hidden sm:inline">
                    {activePassage.readingMinutes || 2} MIN
                  </span>
                  {activePassage.sourceUrl && (
                    <a
                      href={activePassage.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-forest)]"
                    >
                      原文出处 <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {activePassage.source !== 'curated' && activePassage.source !== 'news' && (
                    <button
                      type="button"
                      onClick={() => void removeCustomPassage(activePassage.id)}
                      className="btn-tactile inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-rose-ink)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> 删除
                    </button>
                  )}
                </div>
              </div>

              <h1 className="font-editorial text-2xl sm:text-[34px] font-medium text-[var(--ink-primary)] leading-[1.2] tracking-tight">
                {activePassage.title}
              </h1>

              {/* Target Words Quick Check Strip for AI Daily Passages */}
              {activePassage.targetWords && activePassage.targetWords.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap rounded-[6px] bg-[var(--bg-paper)]/75 border border-[var(--border-hairline)] px-3 py-2">
                  <span className="text-[11px] text-[var(--ink-muted)] mr-1">本篇编织目标词：</span>
                  {activePassage.targetWords.map((w) => {
                    const isCovered = !activePassage.missingWords?.includes(w);
                    const isReviewed = (progressMap[w]?.reviewCount ?? 0) > 0;
                    return (
                      <button
                        key={w}
                        type="button"
                        onClick={() =>
                          setSelectedWordInfo({ lemma: w, raw: w, sentence: '' })
                        }
                        className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-[4px] border cursor-pointer ${
                          isReviewed
                            ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)]/40 text-[var(--accent-forest)]'
                            : isCovered
                              ? 'bg-[var(--accent-amber-bg)]/65 border-[var(--accent-amber-border)] text-[var(--ink-primary)]'
                              : 'bg-[var(--accent-rose-bg)] border-[var(--accent-rose)] text-[var(--accent-rose-ink)]'
                        }`}
                      >
                        {isReviewed && <CheckCircle2 className="w-3 h-3" />}
                        <span>{w}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Reading Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <SegmentedTabs
                  variant="forest"
                  value={settings.highlightMode}
                  onChange={(mode) => updateSettings({ highlightMode: mode })}
                  items={[
                    { id: 'all-books', label: '全部考纲词' },
                    { id: 'today', label: '仅今日所背词' },
                    { id: 'clean', label: '纯净阅读' },
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant={isReadingAloud ? 'primary' : 'subtle'}
                    size="xs"
                    onClick={handleToggleReadAloud}
                  >
                    {isReadingAloud ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                    )}
                    {isReadingAloud ? '停止朗读' : '朗读全段'}
                  </Button>

                  <select
                    aria-label="朗读语速"
                    value={readSpeed}
                    onChange={(e) => {
                      const nextSpeed = Number(e.target.value);
                      setReadSpeed(nextSpeed);
                      setSpeakingRate(nextSpeed);
                    }}
                    className="text-xs px-2.5 py-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] shrink-0 cursor-pointer focus:outline-none focus:border-[var(--accent-forest)]"
                  >
                    <option value={0.8}>0.8x 慢速</option>
                    <option value={0.95}>1.0x 标准</option>
                    <option value={1.15}>1.15x 快速</option>
                  </select>

                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={handleTranslatePassage}
                    disabled={translatingFull}
                  >
                    <Globe className="w-3.5 h-3.5 text-[var(--accent-slate)]" />
                    {translatingFull ? '翻译中…' : fullTranslation ? '隐藏译文' : '全段翻译'}
                  </Button>

                  {clozeData && clozeData.blanks.length >= 2 && (
                    <Button
                      variant={isClozeMode ? 'primary' : 'secondary'}
                      size="xs"
                      onClick={() => setIsClozeMode((v) => !v)}
                    >
                      <Puzzle className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
                      {isClozeMode ? '退出挖空自测' : '原段挖空自测'}
                    </Button>
                  )}

                  {selectedWordInfo && (
                    <Button
                      variant="subtle"
                      size="xs"
                      onClick={handleCloseInspector}
                      className="hidden lg:inline-flex"
                    >
                      <PanelRightClose className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                      隐藏解析
                    </Button>
                  )}
                </div>
              </div>
            </header>

            <EditorialRule />

            {/* Color Legend + Helpful Guidance when today-only mode has 0 hits */}
            {!isClozeMode && settings.highlightMode !== 'clean' && (
              <div className="space-y-2">
                <div className="flex items-center gap-4 flex-wrap text-[11px] text-[var(--ink-muted)]">
                  {settings.highlightMode === 'all-books' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] bg-[var(--accent-forest)]/12 border-b-[1.5px] border-[var(--accent-forest)]/55" />
                      已选词书考纲词 ({tokenized.matchedBookWords.length})
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-[2px] bg-[#FBE0A8] dark:bg-[rgba(229,161,83,0.28)] border-b-2 border-[var(--accent-amber)]" />
                    当日所背词 ({tokenized.matchedTodayWords.length})
                  </span>
                  {settings.highlightMode === 'all-books' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] bg-[var(--accent-rose-bg)] border-b-2 border-[var(--accent-rose)]" />
                      重点单词本 ({tokenized.matchedStarredWords.length})
                    </span>
                  )}
                </div>

                {settings.highlightMode === 'today' &&
                  tokenized.matchedTodayWords.length === 0 &&
                  tokenized.matchedBookWords.length > 0 && (
                    <div className="flex items-center justify-between gap-2 flex-wrap rounded-[6px] bg-[var(--bg-subtle)]/65 border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                      <span>
                        本篇未命中当日所背词，但包含{' '}
                        <strong className="font-mono text-[var(--accent-forest)] tabular-nums">
                          {tokenized.matchedBookWords.length}
                        </strong>{' '}
                        个已选词书核心考纲词
                      </span>
                      <Button
                        variant="subtle"
                        size="xs"
                        onClick={() => updateSettings({ highlightMode: 'all-books' })}
                      >
                        切换为全部考纲词
                      </Button>
                    </div>
                  )}
              </div>
            )}

            {/* Editorial Prose OR Interactive Cloze Practice */}
            {isClozeMode && clozeData ? (
              <ClozePracticeView
                cloze={clozeData}
                onFinishCloze={(resultGrades) => {
                  setClozeOverrides(resultGrades);
                }}
                onExitCloze={() => setIsClozeMode(false)}
              />
            ) : (
              <div className="font-editorial text-[18.5px] sm:text-[19.5px] leading-[1.9] text-[var(--ink-primary)] space-y-5 max-w-[68ch]">
                {tokenized.paragraphs.map((tokens, pIdx) => (
                  <p key={pIdx} className="m-0">
                    {tokens.map((tok, tIdx) => {
                      if (!tok.isWord) return <React.Fragment key={tIdx}>{tok.raw}</React.Fragment>;
                      const isSelected = selectedWordInfo?.lemma === tok.lemma;
                      const highlightCls =
                        tok.highlight === 'today-target'
                          ? 'vocab-token-today'
                          : tok.highlight === 'starred'
                            ? 'vocab-token-starred'
                            : tok.highlight === 'in-books'
                              ? 'vocab-token-inbooks'
                              : '';

                      const handleActivateWord = () => {
                        if (
                          selectedWordInfo?.lemma === tok.lemma &&
                          selectedWordInfo?.raw === tok.raw
                        ) {
                          setSelectedWordInfo(null);
                          return;
                        }
                        const sentence = tokenized.sentences[tok.sentenceIndex] || '';
                        setSelectedWordInfo({ lemma: tok.lemma, raw: tok.raw, sentence });
                        speakWord(tok.lemma, settings.preferredAccent);
                      };

                      return (
                        <span
                          key={tIdx}
                          role="button"
                          tabIndex={0}
                          onClick={handleActivateWord}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleActivateWord();
                            }
                          }}
                          className={`vocab-token ${highlightCls} ${isSelected ? 'vocab-token-selected' : ''}`}
                        >
                          {tok.raw}
                        </span>
                      );
                    })}
                  </p>
                ))}
              </div>
            )}

            {/* Optional Full Google Translation */}
            {fullTranslation && (
              <div className="rounded-[6px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] p-4 space-y-1.5 animate-fade-in">
                <div className="font-mono-label text-[10px] text-[var(--accent-slate)] flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" /> GOOGLE TRANSLATE REFERENCE
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--ink-secondary)]">
                  {fullTranslation}
                </p>
              </div>
            )}

            {/* Discussion Prompt */}
            {activePassage.prompt && (
              <div className="rounded-r-[6px] bg-[var(--accent-forest-soft)]/50 border-l-2 border-[var(--accent-forest)] px-4 py-3.5 space-y-1.5">
                <div className="text-xs font-semibold text-[var(--accent-forest)] flex items-center gap-1.5">
                  <MessageSquareQuote className="w-4 h-4" />
                  延展思辨思考（试着用本段 2–3 个新词口头或书面作答）
                </div>
                <p className="font-editorial text-[15px] text-[var(--ink-primary)] leading-relaxed">
                  {activePassage.prompt}
                </p>
              </div>
            )}

            <EditorialRule />

            {/* Dual-mode Post-reading Closure: Per-word Quick Grade Bar + Optional Cloze */}
            <PassageReviewPanel
              passageId={activePassage.id}
              words={reviewTargetWords}
              isNewsPassage={activePassage.source === 'news' || activePassage.source === 'url'}
              clozeOverrides={clozeOverrides}
              progressMap={progressMap}
              dictCore={dictCore}
              readingMinutes={activePassage.readingMinutes || 2}
              hasNextPart={Boolean(nextDailyPart)}
              nextPartLabel={
                nextDailyPart ? `Part ${nextDailyPart.displayIndex}` : undefined
              }
              onInspectWord={(w) => setSelectedWordInfo({ lemma: w, raw: w, sentence: '' })}
              onToggleStar={(w) => void toggleStarWord(w, '', activePassage.id)}
              onOpenCloze={
                clozeData && clozeData.blanks.length >= 2
                  ? () => setIsClozeMode(true)
                  : undefined
              }
              onSubmitBatch={async (entries) => {
                await batchReviewWords(
                  entries,
                  activePassage.id,
                  activePassage.readingMinutes || 2
                );
              }}
              onGoNextPart={() => {
                if (!nextDailyPart) return;
                if (nextDailyPart.cachedPassage) {
                  selectPassageForReading(nextDailyPart.cachedPassage);
                } else if (canUseAi) {
                  void generateForDailyPart(nextDailyPart);
                } else {
                  setStudioTab('daily');
                }
              }}
            />
          </Card>

          {/* Desktop / iPad Landscape Dismissible & Independently Scrollable Dictionary Inspector */}
          {selectedWordInfo && (
            <aside className="hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto overscroll-contain pr-0.5">
              <WordInspector
                word={selectedWordInfo.lemma}
                rawSurfaceForm={selectedWordInfo.raw}
                contextSentence={selectedWordInfo.sentence}
                passageId={activePassage.id}
                onClose={handleCloseInspector}
              />
            </aside>
          )}
        </div>
      ) : (
        <Card className="p-6 sm:p-8 text-center space-y-3 max-w-3xl mx-auto">
          <div className="w-10 h-10 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] mx-auto flex items-center justify-center text-[var(--accent-forest)]">
            {generatingSignature ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <Settings2 className="w-5 h-5" />
            )}
          </div>
          <h3 className="font-editorial text-xl font-medium text-[var(--ink-primary)]">
            {generatingSignature
              ? '正在把今天的专属待背词编织进英文短文…'
              : '点击「每日真实外刊」或配置 AI 密钥开始今日语境阅读'}
          </h3>
          <p className="text-xs text-[var(--ink-secondary)] max-w-lg mx-auto leading-relaxed">
            {generatingSignature
              ? '正在自动核验目标词覆盖率与自然度，请稍候数秒。'
              : '系统已为你拆分好今日待背词；配置云端公共 AI 服务或个人免费 Gemini Key 后可自动生成千人千面短文，也可以直接阅读上方「每日真实外刊」。'}
          </p>
          {!generatingSignature && (
            <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
              <Button variant="primary" size="sm" onClick={() => setStudioTab('news')}>
                <Newspaper className="w-4 h-4" />
                浏览每日真实外刊 ({rankedNewsArticles.length})
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setStudioTab('archive')}>
                <Eye className="w-4 h-4" />
                浏览离线经典 (12)
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* Mobile / Portrait iPad Bottom Drawer when a word is tapped on screens < 1024px */}
      <BottomSheet
        open={Boolean(selectedWordInfo && activePassage)}
        onClose={handleCloseInspector}
      >
        {selectedWordInfo && activePassage && (
          <WordInspector
            inSheet
            word={selectedWordInfo.lemma}
            rawSurfaceForm={selectedWordInfo.raw}
            contextSentence={selectedWordInfo.sentence}
            passageId={activePassage.id}
            onClose={handleCloseInspector}
          />
        )}
      </BottomSheet>
    </div>
  );
};
