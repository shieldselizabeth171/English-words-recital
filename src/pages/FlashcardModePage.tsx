import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Globe,
  RotateCcw,
  Star,
  Volume2,
} from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import {
  lookupWord,
  speakWord,
  translateWithGoogle,
  type ResolvedDictionaryResult,
} from '../core/dictionaryService';
import { previewReviewIntervals } from '../core/srsScheduler';
import type { ReviewGrade } from '../types/vocab';

interface FlashcardModePageProps {
  initialMode?: 'daily' | 'starred' | 'extra';
  onGoToParagraph: () => void;
}

export const FlashcardModePage: React.FC<FlashcardModePageProps> = ({
  initialMode = 'daily',
  onGoToParagraph,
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
    updateWordNote,
  } = useVocab();

  const [mode, setMode] = useState<'daily' | 'starred' | 'extra'>(initialMode);
  const [cursor, setCursor] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionDoneCount, setSessionDoneCount] = useState(0);
  const [entry, setEntry] = useState<ResolvedDictionaryResult | null>(null);
  const [googleText, setGoogleText] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setCursor(0);
    setRevealed(false);
  }, [initialMode]);

  // Snapshot queue for current mode; re-compute when mode changes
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
  };

  // Keyboard shortcuts for desktop/iPad external keyboard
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
      if (e.key.toLowerCase() === 's') {
        void toggleStarWord(currentWord);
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
      <div className="editorial-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 text-xs">
          {(
            [
              { id: 'daily', label: `今日计划 (${dailyPlan.todayAllTargets.length})` },
              { id: 'starred', label: `重点单词本专练 (${starredQueue.length})` },
              { id: 'extra', label: `待背词列表 (${dailyPlan.extraQueueWords.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setCursor(0);
              }}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                mode === tab.id
                  ? 'bg-[var(--bg-surface)] text-[var(--accent-oxford)] font-semibold'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-xs text-[var(--ink-muted)] tabular-nums">
          本轮已完成 {sessionDoneCount} 词
        </span>
      </div>

      {/* Empty / Completed State */}
      {!currentWord ? (
        <div className="editorial-card p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-[var(--accent-oxford-soft)] text-[var(--accent-oxford)] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">
            {mode === 'daily'
              ? '今日闪卡任务已全部完成！'
              : mode === 'starred'
                ? '重点单词本暂时为空'
                : '待背词列表已清空'}
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] max-w-md mx-auto">
            {mode === 'daily'
              ? '非常棒！建议趁热去「段落语境模式」精读一篇港大面试短文，或在首页调高今日词数继续冲刺。'
              : '在段落阅读中点击任意不熟悉的单词，即可一键加入重点单词本或待背词列表。'}
          </p>
          <button
            type="button"
            onClick={onGoToParagraph}
            className="px-4 py-2 rounded-xl bg-[var(--accent-oxford)] text-white text-sm font-medium cursor-pointer"
          >
            前往段落语境阅读
          </button>
        </div>
      ) : (
        /* Active Flashcard */
        <div className="editorial-card p-6 sm:p-8 space-y-6">
          {/* Card Top Metadata */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-1.5">
              {ranked && ranked.overlapCount >= 2 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--accent-oxford)] text-white">
                  多词书交集 ×{ranked.overlapCount}
                </span>
              )}
              {ranked?.matchedBookNames.map((bn) => (
                <span
                  key={bn}
                  className="text-[11px] px-2 py-0.5 rounded bg-[var(--accent-oxford-soft)] text-[var(--accent-oxford)]"
                >
                  {bn}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={() => toggleStarWord(currentWord)}
              className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                currentProgress?.starred
                  ? 'bg-[var(--accent-crimson-bg)] border-[var(--accent-crimson)] text-[var(--accent-crimson)]'
                  : 'border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${currentProgress?.starred ? 'fill-current' : ''}`} />
              {currentProgress?.starred ? '重点词' : '收藏重点'}
            </button>
          </div>

          {/* Headword & Pronunciation */}
          <div className="text-center py-4 space-y-3">
            <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[var(--ink-primary)] tracking-tight">
              {currentWord}
            </h1>
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => speakWord(currentWord, 'uk')}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-oxford)] text-[var(--ink-primary)] cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-oxford)]" />
                英 {core?.ukPhone ? `/${core.ukPhone}/` : ''}
              </button>
              <button
                type="button"
                onClick={() => speakWord(currentWord, 'us')}
                className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-amber)] text-[var(--ink-primary)] cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
                美 {core?.usPhone ? `/${core.usPhone}/` : ''}
              </button>
            </div>

            {/* Context sentence hint if collected from a paragraph */}
            {currentProgress?.contextSentence && (
              <p className="font-editorial italic text-sm text-[var(--ink-secondary)] max-w-lg mx-auto pt-2 leading-relaxed">
                “{currentProgress.contextSentence}”
              </p>
            )}
          </div>

          {/* Reveal Area */}
          {!revealed ? (
            <div className="pt-2 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="w-full sm:w-auto px-8 py-3 rounded-xl bg-[var(--accent-oxford)] text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-95 cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                查看释义（空格键）
              </button>
            </div>
          ) : (
            <div className="space-y-4 border-t border-[var(--border-hairline)] pt-5 animate-fade-in">
              {customDict && (
                <div className="rounded-xl border border-[var(--accent-oxford)]/30 bg-[var(--accent-oxford-soft)]/35 p-3.5 space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--accent-oxford)]">
                    {customDict.sourceName}（本地导入）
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
                  <p className="font-editorial text-sm whitespace-pre-line text-[var(--ink-secondary)] leading-relaxed">
                    {core.en}
                  </p>
                )}
              </div>

              {/* Google Translate + Note */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleGoogleLookup}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] text-[var(--ink-primary)] cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-[var(--accent-slate)]" />
                  谷歌翻译
                </button>
                {googleText && (
                  <span className="text-xs text-[var(--accent-slate)]">Google：{googleText}</span>
                )}
              </div>

              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                onBlur={() => updateWordNote(currentWord, noteInput)}
                placeholder="添加助记笔记（自动保存）…"
                className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-oxford)]"
              />

              {/* 4-grade FSRS Rating Bar */}
              <div className="grid grid-cols-4 gap-2 pt-2">
                {(
                  [
                    {
                      grade: 'again',
                      label: '忘记',
                      keyHint: '1',
                      color: 'var(--accent-crimson)',
                    },
                    {
                      grade: 'hard',
                      label: '模糊',
                      keyHint: '2',
                      color: 'var(--accent-amber)',
                    },
                    {
                      grade: 'good',
                      label: '认识',
                      keyHint: '3',
                      color: 'var(--accent-oxford)',
                    },
                    {
                      grade: 'easy',
                      label: '秒杀',
                      keyHint: '4',
                      color: 'var(--accent-slate)',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.grade}
                    type="button"
                    onClick={() => handleGrade(item.grade)}
                    className="flex flex-col items-center py-2.5 px-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-all"
                  >
                    <span className="text-sm font-semibold" style={{ color: item.color }}>
                      {item.label}
                    </span>
                    <span className="text-[11px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                      {intervals[item.grade]}
                    </span>
                  </button>
                ))}
              </div>
              <div className="text-[11px] text-center text-[var(--ink-muted)] flex items-center justify-center gap-1">
                <RotateCcw className="w-3 h-3" /> 键盘快捷键：Space 翻面 · 1-4 评分 · S 收藏重点
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
