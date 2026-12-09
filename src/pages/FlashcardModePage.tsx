import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCheck,
  CheckCircle2,
  Eye,
  Globe,
  RotateCcw,
  Star,
  Volume2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EditorialRule,
  Input,
  SegmentedTabs,
} from '../components/ui';
import { useVocab } from '../context/VocabContext';
import {
  lookupWord,
  speakWord,
  stopSpeaking,
  translateWithGoogle,
  type ResolvedDictionaryResult,
} from '../core/dictionaryService';
import { previewReviewIntervals } from '../core/srsScheduler';
import type { ReviewGrade } from '../types/vocab';

interface FlashcardModePageProps {
  initialMode?: 'daily' | 'starred' | 'extra';
  onGoToParagraph: () => void;
  onGoToDashboard?: () => void;
}

export const FlashcardModePage: React.FC<FlashcardModePageProps> = ({
  initialMode = 'daily',
  onGoToParagraph,
  onGoToDashboard,
}) => {
  const {
    dictCore,
    customBooks,
    settings,
    dailyPlan,
    starredQueue,
    progressMap,
    rankedWordMap,
    reviewWord,
    toggleStarWord,
    markWordMastered,
    updateWordNote,
  } = useVocab();

  const [mode, setMode] = useState<'daily' | 'starred' | 'extra'>(initialMode);
  const [cursor, setCursor] = useState(0);
  const [cardTurn, setCardTurn] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionDoneCount, setSessionDoneCount] = useState(0);
  const [entry, setEntry] = useState<ResolvedDictionaryResult | null>(null);
  const [googleText, setGoogleText] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  const preferredAccentRef = useRef(settings.preferredAccent);
  preferredAccentRef.current = settings.preferredAccent;

  useEffect(() => {
    setMode(initialMode);
    setCursor(0);
    setRevealed(false);
  }, [initialMode]);

  const queue = useMemo(() => {
    if (mode === 'starred') return starredQueue;
    if (mode === 'extra') return dailyPlan.extraQueueWords;
    return dailyPlan.todayAllTargets;
  }, [mode, starredQueue, dailyPlan.extraQueueWords, dailyPlan.todayAllTargets]);

  const currentWord = queue[cursor] || queue[0] || null;
  const currentProgress = currentWord ? progressMap[currentWord] : undefined;
  const ranked = currentWord ? rankedWordMap.get(currentWord) : undefined;

  const intervals = useMemo(
    () => previewReviewIntervals(currentProgress?.card),
    [currentProgress?.card]
  );

  // Auto-pronounce the word immediately when a card appears or advances
  useEffect(() => {
    if (!currentWord) {
      stopSpeaking();
      return;
    }
    speakWord(currentWord, preferredAccentRef.current);
  }, [currentWord, mode, cardTurn]);

  useEffect(() => () => stopSpeaking(), []);

  useEffect(() => {
    setRevealed(false);
    setGoogleText(null);
    if (!currentWord) {
      setEntry(null);
      setNoteInput('');
      return;
    }
    setNoteInput(progressMap[currentWord]?.note || '');
    let active = true;
    lookupWord(currentWord, dictCore, customBooks, settings).then((res) => {
      if (active) setEntry(res);
    });
    return () => {
      active = false;
    };
  }, [currentWord, dictCore, customBooks, settings, progressMap]);

  const handleGrade = async (grade: ReviewGrade) => {
    if (!currentWord) return;
    await reviewWord(currentWord, grade);
    setSessionDoneCount((c) => c + 1);
    setRevealed(false);
    if (mode === 'starred') {
      setCursor((prev) => (prev + 1 < queue.length ? prev + 1 : 0));
    } else {
      setCursor(0);
    }
    setCardTurn((n) => n + 1);
  };

  const handleSlashWord = async () => {
    if (!currentWord) return;
    await markWordMastered(currentWord, true);
    setRevealed(false);
    setCursor(0);
    setCardTurn((n) => n + 1);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!currentWord) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setRevealed((r) => !r);
      } else if (revealed) {
        if (e.key === '1') void handleGrade('again');
        if (e.key === '2') void handleGrade('hard');
        if (e.key === '3') void handleGrade('good');
        if (e.key === '4') void handleGrade('easy');
      }
      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        speakWord(currentWord, settings.preferredAccent);
      }
      if (e.key.toLowerCase() === 's') {
        void toggleStarWord(currentWord);
      }
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        void handleSlashWord();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleGoogleLookup = async () => {
    if (!currentWord) return;
    const res = await translateWithGoogle(currentWord, settings.translateEndpoint);
    if (res.translatedText) {
      setGoogleText(res.translatedText);
    } else {
      window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const customDict = settings.preferCustomDict ? entry?.customDict : undefined;
  const core = entry?.core;

  return (
    <div className="max-w-2xl mx-auto space-y-5 animate-fade-in">
      {/* Mode Switcher */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-2.5">
        <SegmentedTabs
          variant="forest"
          value={mode}
          onChange={(tab) => {
            setMode(tab);
            setCursor(0);
            setCardTurn((n) => n + 1);
          }}
          items={[
            { id: 'daily', label: '今日计划', count: dailyPlan.todayAllTargets.length },
            { id: 'starred', label: '重点单词本', count: starredQueue.length },
            { id: 'extra', label: '待背词列表', count: dailyPlan.extraQueueWords.length },
          ]}
        />

        <span className="font-mono-label text-[10.5px] text-[var(--ink-muted)] tabular-nums">
          SESSION · {sessionDoneCount} DONE
        </span>
      </Card>

      {/* Empty / Completed State */}
      {!currentWord ? (
        <Card variant="topped" className="p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-full border border-[var(--accent-forest)]/25 bg-[var(--accent-forest-soft)] text-[var(--accent-forest)] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="font-editorial text-2xl font-medium text-[var(--ink-primary)]">
            {mode === 'daily'
              ? '今日闪卡任务已全部完成！'
              : mode === 'starred'
                ? '重点单词本暂时为空'
                : '待背词列表已清空'}
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] max-w-md mx-auto leading-relaxed">
            {mode === 'daily'
              ? '非常棒！建议趁热去「段落语境模式」精读一篇精选英文短文，或在首页调高今日词数继续冲刺。'
              : '在段落阅读中点击任意不熟悉的单词，即可一键加入重点单词本或待背词列表。'}
          </p>
          <div className="flex items-center justify-center gap-2.5 flex-wrap">
            <Button variant="primary" size="md" onClick={onGoToParagraph}>
              前往段落语境阅读
            </Button>
            {onGoToDashboard && (
              <Button variant="secondary" size="md" onClick={onGoToDashboard}>
                返回今日总览
              </Button>
            )}
          </div>
        </Card>
      ) : (
        /* Editorial Monograph Flashcard */
        <Card variant="topped" className="p-6 sm:p-10 space-y-6">
          {/* Card Top Metadata */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center flex-wrap gap-1.5">
              {ranked && ranked.overlapCount >= 2 && (
                <Badge variant="forest-solid" mono>
                  OVERLAP ×{ranked.overlapCount}
                </Badge>
              )}
              {ranked?.matchedBookNames.map((bn) => (
                <Badge key={bn} variant="forest">
                  {bn}
                </Badge>
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="subtle"
                size="xs"
                onClick={() => void handleSlashWord()}
                title="太简单，永久跳过且不占今日新词名额（快捷键 K）"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                太简单 / 斩
              </Button>
              <Button
                variant={currentProgress?.starred ? 'rose' : 'secondary'}
                size="xs"
                onClick={() => toggleStarWord(currentWord)}
              >
                <Star className={`w-3.5 h-3.5 ${currentProgress?.starred ? 'fill-current' : ''}`} />
                {currentProgress?.starred ? '重点词' : '收藏重点'}
              </Button>
            </div>
          </div>

          {/* Headword & Pronunciation */}
          <div className="text-center py-4 space-y-3.5">
            <h1 className="font-editorial text-4xl sm:text-5xl font-medium text-[var(--ink-primary)] tracking-tight">
              {currentWord}
            </h1>

            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => speakWord(currentWord, 'uk')}
                className="btn-tactile inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-[6px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] hover:border-[var(--accent-forest)] text-[var(--ink-primary)] cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                <span>英</span>
                {core?.ukPhone && (
                  <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                    /{core.ukPhone}/
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => speakWord(currentWord, 'us')}
                className="btn-tactile inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-[6px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] hover:border-[var(--accent-amber)] text-[var(--ink-primary)] cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
                <span>美</span>
                {core?.usPhone && (
                  <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                    /{core.usPhone}/
                  </span>
                )}
              </button>
            </div>

            {currentProgress?.contextSentence && (
              <p className="font-editorial italic text-[15px] text-[var(--ink-secondary)] max-w-lg mx-auto pt-2 leading-relaxed border-l-2 border-[var(--accent-forest)]/45 pl-3 text-left sm:text-center sm:border-l-0 sm:pl-0">
                “{currentProgress.contextSentence}”
              </p>
            )}
          </div>

          {/* Reveal Area */}
          {!revealed ? (
            <div className="pt-2 flex flex-col items-center gap-2.5">
              <Button
                variant="primary"
                size="lg"
                onClick={() => setRevealed(true)}
                className="w-full sm:w-auto px-8"
              >
                <Eye className="w-4 h-4" />
                查看释义（空格键）
              </Button>
              <span className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                认识可直接点右上「太简单 / 斩」或按 K 跳过
              </span>
            </div>
          ) : (
            <div className="space-y-4 animate-fade-in">
              <EditorialRule tone="forest" className="opacity-25" />

              {customDict && (
                <div className="rounded-[6px] border border-[var(--accent-forest)]/30 bg-[var(--accent-forest-soft)]/50 p-3.5 space-y-1">
                  <div className="font-mono-label text-[10px] text-[var(--accent-forest)]">
                    {customDict.sourceName} · LOCAL MDX
                  </div>
                  {customDict.html ? (
                    <div
                      className="oxford-mdx-body max-h-48 overflow-y-auto"
                      dangerouslySetInnerHTML={{ __html: customDict.html }}
                    />
                  ) : (
                    <p className="text-sm whitespace-pre-line">{customDict.text}</p>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-base font-medium whitespace-pre-line text-[var(--ink-primary)] leading-relaxed">
                  {core?.zh || entry?.customBookEntry?.zh || '暂无内置释义，请点击谷歌翻译'}
                </p>
                {core?.en && (
                  <p className="font-editorial text-[14.5px] whitespace-pre-line text-[var(--ink-secondary)] leading-relaxed">
                    {core.en}
                  </p>
                )}
              </div>

              {/* Google Translate */}
              <div className="flex items-center gap-2 flex-wrap">
                <Button variant="subtle" size="xs" onClick={handleGoogleLookup}>
                  <Globe className="w-3.5 h-3.5 text-[var(--accent-slate)]" />
                  谷歌翻译
                </Button>
                {googleText && (
                  <span className="text-xs text-[var(--accent-slate)]">Google：{googleText}</span>
                )}
              </div>

              <Input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                onBlur={() => updateWordNote(currentWord, noteInput)}
                placeholder="添加助记笔记（自动保存）…"
              />

              {/* 4-grade FSRS Rating Bar */}
              <div className="grid grid-cols-4 gap-2 pt-2">
                {(
                  [
                    {
                      grade: 'again',
                      label: '忘记',
                      keyHint: '1',
                      color: 'var(--accent-rose-ink)',
                      hoverCls: 'hover:border-[var(--accent-rose-ink)]',
                    },
                    {
                      grade: 'hard',
                      label: '模糊',
                      keyHint: '2',
                      color: 'var(--accent-amber)',
                      hoverCls: 'hover:border-[var(--accent-amber)]',
                    },
                    {
                      grade: 'good',
                      label: '认识',
                      keyHint: '3',
                      color: 'var(--accent-forest)',
                      hoverCls: 'hover:border-[var(--accent-forest)]',
                    },
                    {
                      grade: 'easy',
                      label: '秒杀',
                      keyHint: '4',
                      color: 'var(--accent-slate)',
                      hoverCls: 'hover:border-[var(--accent-slate)]',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.grade}
                    type="button"
                    onClick={() => handleGrade(item.grade)}
                    className={`btn-tactile flex flex-col items-center py-2.5 px-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] cursor-pointer ${item.hoverCls}`}
                  >
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-semibold" style={{ color: item.color }}>
                        {item.label}
                      </span>
                      <span className="hidden sm:inline font-mono text-[9.5px] px-1 rounded-[3px] border border-[var(--border-hairline)] text-[var(--ink-muted)]">
                        {item.keyHint}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                      {intervals[item.grade]}
                    </span>
                  </button>
                ))}
              </div>

              <div className="font-mono text-[10.5px] text-center text-[var(--ink-muted)] flex items-center justify-center gap-1.5">
                <RotateCcw className="w-3 h-3" /> SPACE 翻面 · R 重听 · 1-4 评分 · S 收藏 · K 斩熟词
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
};
