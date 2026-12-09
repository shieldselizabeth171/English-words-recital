import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, HelpCircle, Puzzle, RotateCcw } from 'lucide-react';
import type { ClozeBuildResult } from '../core/dailyReadingEngine';
import type { ReviewGrade } from '../types/vocab';
import { Badge, Button } from './ui';

interface ClozePracticeViewProps {
  cloze: ClozeBuildResult;
  onFinishCloze: (grades: Record<string, ReviewGrade>) => void;
  onExitCloze: () => void;
}

export const ClozePracticeView: React.FC<ClozePracticeViewProps> = ({
  cloze,
  onFinishCloze,
  onExitCloze,
}) => {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [hinted, setHinted] = useState<Record<number, boolean>>({});
  const [activeBlankId, setActiveBlankId] = useState<number | null>(
    cloze.blanks[0]?.blankId ?? null
  );
  const [checked, setChecked] = useState(false);

  const usedBankWords = useMemo(() => {
    const s = new Set<string>();
    for (const val of Object.values(answers)) {
      const clean = val.trim().toLowerCase();
      if (clean) s.add(clean);
    }
    return s;
  }, [answers]);

  const activeBlank = useMemo(
    () => cloze.blanks.find((b) => b.blankId === activeBlankId) || cloze.blanks[0] || null,
    [cloze.blanks, activeBlankId]
  );

  const isBlankCorrect = (blankId: number): boolean => {
    const blank = cloze.blanks.find((b) => b.blankId === blankId);
    if (!blank) return false;
    const val = (answers[blankId] || '').trim().toLowerCase();
    if (!val) return false;
    return val === blank.expectedRaw.toLowerCase() || val === blank.lemma.toLowerCase();
  };

  const handleSelectBankWord = (word: string) => {
    if (checked) return;
    let targetId = activeBlankId;
    if (!targetId || answers[targetId]?.trim()) {
      const nextEmpty = cloze.blanks.find((b) => !(answers[b.blankId] || '').trim());
      targetId = nextEmpty ? nextEmpty.blankId : targetId;
    }
    if (!targetId) return;

    const nextAnswers = { ...answers, [targetId]: word };
    setAnswers(nextAnswers);

    const nextAfter = cloze.blanks.find(
      (b) => b.blankId !== targetId && !(nextAnswers[b.blankId] || '').trim()
    );
    if (nextAfter) setActiveBlankId(nextAfter.blankId);
  };

  const handleCheckAnswers = () => {
    setChecked(true);
    const resultGrades: Record<string, ReviewGrade> = {};
    for (const b of cloze.blanks) {
      if (!isBlankCorrect(b.blankId)) {
        resultGrades[b.lemma] = 'again';
      } else if (hinted[b.blankId]) {
        resultGrades[b.lemma] = 'hard';
      } else {
        resultGrades[b.lemma] = 'good';
      }
    }
    onFinishCloze(resultGrades);
  };

  const handleReset = () => {
    setAnswers({});
    setHinted({});
    setChecked(false);
    setActiveBlankId(cloze.blanks[0]?.blankId ?? null);
  };

  const correctCount = checked
    ? cloze.blanks.filter((b) => isBlankCorrect(b.blankId)).length
    : 0;
  const filledCount = cloze.blanks.filter((b) => Boolean((answers[b.blankId] || '').trim())).length;

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header & Touch-friendly Word Bank for iPad / Mobile */}
      <div className="rounded-[8px] border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)]/30 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Puzzle className="w-4 h-4 text-[var(--accent-amber)]" />
            <span className="text-xs font-semibold text-[var(--ink-primary)]">
              原段挖空自测 · 零额外 AI 消耗
            </span>
            <Badge variant="amber" mono>
              {checked
                ? `正确 ${correctCount}/${cloze.blanks.length}`
                : `已填 ${filledCount}/${cloze.blanks.length}`}
            </Badge>
          </div>
          <Button variant="ghost" size="xs" onClick={onExitCloze}>
            返回精读原文
          </Button>
        </div>

        {/* Active Blank Hint Bar */}
        {activeBlank && !checked && (
          <div className="flex items-center justify-between gap-2 flex-wrap rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] px-3 py-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap text-[var(--ink-secondary)]">
              <span className="font-mono font-semibold text-[var(--accent-forest)]">
                第 #{activeBlank.blankId} 空提示
              </span>
              <span>
                {activeBlank.zhHint || '点击下方候选词直接填入，或直接拼写'}
              </span>
              {hinted[activeBlank.blankId] && (
                <Badge variant="amber" mono>
                  {activeBlank.hintFirstLetter}
                </Badge>
              )}
            </div>
            {!hinted[activeBlank.blankId] && (
              <button
                type="button"
                onClick={() =>
                  setHinted((prev) => ({ ...prev, [activeBlank.blankId]: true }))
                }
                className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-amber)] hover:underline cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                显示首字母提示
              </button>
            )}
          </div>
        )}

        {/* Word Bank (Tap to Fill on iPad / Mobile) */}
        <div className="space-y-1.5">
          <div className="text-[11px] text-[var(--ink-muted)]">
            备选词池（iPad 触屏可直接点词填入高亮空位，也可直接键盘输入）：
          </div>
          <div className="flex flex-wrap gap-1.5">
            {cloze.wordBank.map((item) => {
              const isUsed = usedBankWords.has(item.word.toLowerCase());
              return (
                <button
                  key={`${item.lemma}-${item.word}`}
                  type="button"
                  disabled={checked}
                  onClick={() => handleSelectBankWord(item.word)}
                  className={`btn-tactile px-2.5 py-1 rounded-[5px] border text-xs font-editorial cursor-pointer transition-all ${
                    isUsed
                      ? 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 text-[var(--ink-muted)] line-through'
                      : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent-forest)] hover:bg-[var(--accent-forest-soft)]/50'
                  }`}
                >
                  {item.word}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Prose with Inline Interactive Blanks */}
      <div className="font-editorial text-[18.5px] sm:text-[19.5px] leading-[2.05] text-[var(--ink-primary)] space-y-5 max-w-[68ch]">
        {cloze.paragraphsWithBlanks.map((segs, pIdx) => (
          <p key={pIdx} className="m-0">
            {segs.map((seg, sIdx) => {
              if (seg.type === 'text') {
                return <React.Fragment key={sIdx}>{seg.raw}</React.Fragment>;
              }
              const { blank } = seg;
              const val = answers[blank.blankId] || '';
              const isFocused = activeBlankId === blank.blankId;
              const correct = checked && isBlankCorrect(blank.blankId);
              const wrong = checked && !correct;

              return (
                <span key={blank.blankId} className="inline-flex items-baseline gap-1 mx-0.5">
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] select-none">
                    {blank.blankId}
                  </span>
                  <input
                    type="text"
                    value={val}
                    disabled={checked}
                    aria-label={`填空 ${blank.blankId}`}
                    onFocus={() => setActiveBlankId(blank.blankId)}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [blank.blankId]: e.target.value }))
                    }
                    placeholder={hinted[blank.blankId] ? blank.expectedRaw[0] + '…' : '______'}
                    className={`w-[116px] sm:w-[128px] px-1.5 py-0.5 text-center font-editorial text-[17px] rounded-[4px] border-b-2 focus:outline-none transition-colors ${
                      correct
                        ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)] text-[var(--accent-forest)] font-medium'
                        : wrong
                          ? 'bg-[var(--accent-rose-bg)] border-[var(--accent-rose)] text-[var(--accent-rose-ink)]'
                          : isFocused
                            ? 'bg-[var(--accent-amber-bg)]/55 border-[var(--accent-forest)] text-[var(--ink-primary)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                    }`}
                  />
                  {wrong && (
                    <span className="text-xs font-sans font-medium text-[var(--accent-forest)] bg-[var(--accent-forest-soft)] px-1.5 py-0.5 rounded-[4px]">
                      {blank.expectedRaw}
                    </span>
                  )}
                </span>
              );
            })}
          </p>
        ))}
      </div>

      {/* Cloze Footer Actions */}
      <div className="flex items-center justify-between gap-2.5 flex-wrap pt-2 border-t border-[var(--border-hairline)]">
        <div className="flex items-center gap-2">
          <Button variant="subtle" size="xs" onClick={handleReset}>
            <RotateCcw className="w-3.5 h-3.5" />
            重置重填
          </Button>
          <Button variant="ghost" size="xs" onClick={onExitCloze}>
            <Eye className="w-3.5 h-3.5" />
            对照原文
          </Button>
        </div>

        {!checked ? (
          <Button variant="primary" size="sm" onClick={handleCheckAnswers}>
            <CheckCircle2 className="w-4 h-4" />
            核对答案并同步到下方打卡
          </Button>
        ) : (
          <div className="text-xs text-[var(--accent-forest)] font-medium">
            已完成核对（答对 {correctCount}/{cloze.blanks.length}），错题已自动在下方面板标为需加强 ↓
          </div>
        )}
      </div>
    </div>
  );
};
