import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ListChecks,
  Puzzle,
  Sparkles,
  Star,
} from 'lucide-react';
import type { CompactDictMap, ReviewGrade, WordProgress } from '../types/vocab';
import { Badge, Button } from './ui';

interface PassageReviewPanelProps {
  passageId: string;
  words: string[];
  isNewsPassage?: boolean;
  clozeOverrides?: Record<string, ReviewGrade> | null;
  progressMap: Record<string, WordProgress>;
  dictCore: CompactDictMap;
  readingMinutes: number;
  hasNextPart?: boolean;
  nextPartLabel?: string;
  onInspectWord: (word: string) => void;
  onToggleStar: (word: string) => void;
  onOpenCloze?: () => void;
  onSubmitBatch: (entries: Array<{ word: string; grade: ReviewGrade }>) => Promise<void>;
  onGoNextPart?: () => void;
}

const GRADE_CYCLE: Record<ReviewGrade, ReviewGrade> = {
  good: 'hard',
  hard: 'again',
  again: 'good',
  easy: 'good',
};

const GRADE_STYLE: Record<
  ReviewGrade,
  { label: string; badgeCls: string; borderCls: string }
> = {
  good: {
    label: '认识',
    badgeCls: 'text-[var(--accent-forest)] bg-[var(--accent-forest-soft)]',
    borderCls: 'border-[var(--accent-forest)]/40 bg-[var(--bg-elevated)]',
  },
  easy: {
    label: '熟词',
    badgeCls: 'text-[var(--accent-slate)] bg-[var(--bg-subtle)]',
    borderCls: 'border-[var(--accent-slate)]/40 bg-[var(--bg-elevated)]',
  },
  hard: {
    label: '模糊',
    badgeCls: 'text-[var(--accent-amber)] bg-[var(--accent-amber-bg)]',
    borderCls: 'border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)]/35',
  },
  again: {
    label: '不认识',
    badgeCls: 'text-[var(--accent-rose-ink)] bg-[var(--accent-rose-bg)]',
    borderCls: 'border-[var(--accent-rose)] bg-[var(--accent-rose-bg)]/45',
  },
};

export const PassageReviewPanel: React.FC<PassageReviewPanelProps> = ({
  passageId,
  words,
  isNewsPassage = false,
  clozeOverrides,
  progressMap,
  dictCore,
  hasNextPart = false,
  nextPartLabel,
  onInspectWord,
  onToggleStar,
  onOpenCloze,
  onSubmitBatch,
  onGoNextPart,
}) => {
  const [grades, setGrades] = useState<Record<string, ReviewGrade>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const wordsSignature = words.join(',');

  useEffect(() => {
    const initial: Record<string, ReviewGrade> = {};
    for (const w of words) {
      initial[w] = 'good';
    }
    setGrades(initial);
    setSubmitted(false);
  }, [passageId, wordsSignature]);

  useEffect(() => {
    if (!clozeOverrides) return;
    setGrades((prev) => {
      const next = { ...prev };
      for (const [w, g] of Object.entries(clozeOverrides)) {
        next[w] = g;
      }
      return next;
    });
  }, [clozeOverrides]);

  const handleCycleGrade = (word: string) => {
    setSubmitted(false);
    setGrades((prev) => {
      const curr = prev[word] || 'good';
      return { ...prev, [word]: GRADE_CYCLE[curr] };
    });
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const entries = words.map((w) => ({
        word: w,
        grade: grades[w] || 'good',
      }));
      await onSubmitBatch(entries);
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  const uncertainCount = words.filter((w) => {
    const g = grades[w] || 'good';
    return g === 'hard' || g === 'again';
  }).length;

  return (
    <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-paper)]/70 p-4 sm:p-5 space-y-3.5">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <ListChecks className="w-4 h-4 text-[var(--accent-forest)]" />
            <h3 className="font-editorial text-[16px] font-medium text-[var(--ink-primary)]">
              {words.length > 0 ? '本篇目标词速审 & FSRS 打卡' : '本篇精读打卡'}
            </h3>
            {words.length > 0 && (
              <Badge variant={uncertainCount > 0 ? 'amber' : 'forest'} mono>
                {words.length} 词 · {uncertainCount} 需加强
              </Badge>
            )}
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            {words.length > 0
              ? isNewsPassage
                ? '默认将本篇命中的今日/考纲词记为「认识」，点按词卡可切为「模糊 / 不认识」以缩短 FSRS 复习间隔。'
                : '读完后默认全员「认识」，点按没记住的词即可标为「模糊 / 不认识」，提交后统一写入记忆曲线。'
              : '读完后可一键记入今日精读打卡。'}
          </p>
        </div>

        {words.length >= 2 && onOpenCloze && (
          <Button variant="secondary" size="xs" onClick={onOpenCloze}>
            <Puzzle className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
            原段挖空自测
          </Button>
        )}
      </div>

      {words.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {words.map((word) => {
            const g = grades[word] || 'good';
            const style = GRADE_STYLE[g];
            const prog = progressMap[word];
            const zhShort = dictCore[word]?.[2]?.split('\n')[0]?.slice(0, 18);

            return (
              <div
                key={word}
                className={`inline-flex items-center rounded-[6px] border text-xs transition-colors ${style.borderCls}`}
              >
                <button
                  type="button"
                  onClick={() => handleCycleGrade(word)}
                  title="点击切换记忆掌握度：认识 → 模糊 → 不认识"
                  className="btn-tactile flex items-center gap-1.5 pl-2.5 pr-2 py-1.5 cursor-pointer text-left"
                >
                  <span className="font-editorial font-medium text-[13.5px] text-[var(--ink-primary)]">
                    {word}
                  </span>
                  {zhShort && (
                    <span className="text-[10.5px] text-[var(--ink-muted)] hidden sm:inline max-w-[96px] truncate">
                      {zhShort}
                    </span>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded-[4px] text-[10px] font-medium ${style.badgeCls}`}
                  >
                    {style.label}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleStar(word);
                  }}
                  title={prog?.starred ? '移出重点单词本' : '加入重点单词本'}
                  aria-label={`${word} 收藏到重点单词本`}
                  className={`p-1.5 border-l border-[var(--border-hairline)] cursor-pointer transition-colors ${
                    prog?.starred
                      ? 'text-[var(--accent-rose-ink)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--accent-rose-ink)]'
                  }`}
                >
                  <Star className={`w-3 h-3 ${prog?.starred ? 'fill-current' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectWord(word);
                  }}
                  title={`查看 ${word} 详尽释义`}
                  className="px-2 py-1.5 border-l border-[var(--border-hairline)] text-[10.5px] text-[var(--ink-muted)] hover:text-[var(--accent-forest)] cursor-pointer"
                >
                  释义
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-2.5 flex-wrap pt-0.5">
        <span className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-[var(--accent-forest)]" />
          与常规闪卡模式共享同一份 FSRS 记忆调度
        </span>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant={submitted ? 'secondary' : 'primary'}
            size="sm"
            disabled={submitting}
            onClick={handleSubmit}
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting
              ? '正在写入曲线…'
              : submitted
                ? '已提交本次打卡（可微调重交）'
                : words.length > 0
                  ? `提交本篇 ${words.length} 词 FSRS 打卡`
                  : '记入今日精读打卡'}
          </Button>

          {submitted && hasNextPart && onGoNextPart && (
            <Button variant="primary" size="sm" onClick={onGoNextPart}>
              继续阅读 {nextPartLabel || '下一篇'}
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
