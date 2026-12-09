import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCheck,
  Eye,
  EyeOff,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { unpackDictEntry } from '../core/dictionaryService';
import {
  countFilteredBasicWords,
  PLACEMENT_QUIZ_BANDS,
  recommendFilterLevelFromQuiz,
} from '../core/wordbookRanker';
import { Badge, Button, EditorialRule, Input, SegmentedTabs } from './ui';

export type WorkbenchTab = 'batch' | 'quiz' | 'mastered';

interface VocabFilterWorkbenchProps {
  open: boolean;
  initialTab?: WorkbenchTab;
  onClose: () => void;
}

const BATCH_SIZE = 24;

export const VocabFilterWorkbench: React.FC<VocabFilterWorkbenchProps> = ({
  open,
  initialTab = 'batch',
  onClose,
}) => {
  const {
    rankedWords,
    progressMap,
    dictCore,
    selectedBooks,
    zkSet,
    settings,
    updateSettings,
    markWordMastered,
    batchMarkWordsMastered,
    showToast,
  } = useVocab();

  const [tab, setTab] = useState<WorkbenchTab>(initialTab);

  // Batch rapid-screening state
  const [selectedBatch, setSelectedBatch] = useState<Set<string>>(() => new Set());
  const [skippedBatchWords, setSkippedBatchWords] = useState<Set<string>>(() => new Set());
  const [showBatchZh, setShowBatchZh] = useState(false);

  // 30-second placement quiz state
  const [knownQuizWords, setKnownQuizWords] = useState<Set<string>>(() => new Set());
  const [showQuizZh, setShowQuizZh] = useState(false);

  // Mastered words search
  const [masteredQuery, setMasteredQuery] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const unreviewedPool = useMemo(() => {
    return rankedWords.filter((rw) => {
      const prog = progressMap[rw.word];
      return !prog?.mastered && (!prog || prog.reviewCount === 0);
    });
  }, [rankedWords, progressMap]);

  const batchWords = useMemo(() => {
    const filtered = unreviewedPool.filter((rw) => !skippedBatchWords.has(rw.word));
    const source = filtered.length > 0 ? filtered : unreviewedPool;
    return source.slice(0, BATCH_SIZE);
  }, [unreviewedPool, skippedBatchWords]);

  const masteredList = useMemo(() => {
    const q = masteredQuery.trim().toLowerCase();
    return Object.values(progressMap)
      .filter((p) => p.mastered)
      .filter((p) => {
        if (!q) return true;
        const core = unpackDictEntry(p.word, dictCore);
        return p.word.includes(q) || (core?.zh || '').toLowerCase().includes(q);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [progressMap, dictCore, masteredQuery]);

  const totalMasteredCount = useMemo(
    () => Object.values(progressMap).filter((p) => p.mastered).length,
    [progressMap]
  );

  const quizRec = useMemo(
    () => recommendFilterLevelFromQuiz(knownQuizWords),
    [knownQuizWords]
  );

  const recFilteredCount = useMemo(
    () => countFilteredBasicWords(selectedBooks, dictCore, quizRec.level, zkSet),
    [selectedBooks, dictCore, quizRec.level, zkSet]
  );

  if (!open || typeof document === 'undefined') return null;

  const toggleBatchWord = (w: string) => {
    setSelectedBatch((prev) => {
      const next = new Set(prev);
      if (next.has(w)) next.delete(w);
      else next.add(w);
      return next;
    });
  };

  const handleToggleSelectAllPage = () => {
    const pageWords = batchWords.map((b) => b.word);
    const allSelected = pageWords.length > 0 && pageWords.every((w) => selectedBatch.has(w));
    if (allSelected) {
      setSelectedBatch(new Set());
    } else {
      setSelectedBatch(new Set(pageWords));
    }
  };

  const handleNextBatch = () => {
    setSkippedBatchWords((prev) => {
      const next = new Set(prev);
      for (const item of batchWords) next.add(item.word);
      if (next.size >= unreviewedPool.length) {
        return new Set();
      }
      return next;
    });
    setSelectedBatch(new Set());
  };

  const handleSlashSelected = async () => {
    const wordsToSlash = Array.from(selectedBatch);
    if (wordsToSlash.length === 0) return;
    await batchMarkWordsMastered(wordsToSlash, true);
    setSelectedBatch(new Set());
  };

  const toggleQuizWord = (w: string) => {
    setKnownQuizWords((prev) => {
      const next = new Set(prev);
      if (next.has(w)) next.delete(w);
      else next.add(w);
      return next;
    });
  };

  const handleApplyQuizRecommendation = async () => {
    await updateSettings({ vocabFilterLevel: quizRec.level });
    showToast(`已切换起步档位为「${quizRec.title}」（自动过滤 ${recFilteredCount.toLocaleString()} 个基础词）`);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#141713]/55 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="熟词速筛与定级工作台"
    >
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-[10px] bg-[var(--bg-surface)] border border-[var(--border-strong)] border-t-2 border-t-[var(--accent-forest)] shadow-xl overflow-hidden animate-fade-in">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="font-mono-label text-[10px] text-[var(--accent-forest)]">
              VOCABULARY SCREENING WORKBENCH
            </div>
            <h2 className="font-editorial text-xl sm:text-2xl font-medium text-[var(--ink-primary)] tracking-tight">
              快速清熟词与起步定级
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭速筛工作台"
            className="btn-tactile p-1.5 rounded-[6px] hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-5 py-3 bg-[var(--bg-paper)]/65 border-b border-[var(--border-hairline)] shrink-0">
          <SegmentedTabs
            variant="forest"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'batch', label: '批量速筛熟词' },
              { id: 'quiz', label: '30 秒自测定级' },
              { id: 'mastered', label: '已斩熟词管理', count: totalMasteredCount },
            ]}
          />
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === 'batch' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-[var(--ink-secondary)]">
                  勾选下面你<strong>一眼认识</strong>的词一键斩掉（不占今日名额），待学队列还剩{' '}
                  <span className="font-mono font-semibold text-[var(--accent-forest)] tabular-nums">
                    {unreviewedPool.length.toLocaleString()}
                  </span>{' '}
                  词。
                </p>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => setShowBatchZh((v) => !v)}
                  >
                    {showBatchZh ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showBatchZh ? '隐藏中文' : '显示中文'}
                  </Button>
                  <Button variant="secondary" size="xs" onClick={handleToggleSelectAllPage}>
                    {batchWords.length > 0 && batchWords.every((b) => selectedBatch.has(b.word))
                      ? '取消全选'
                      : '本页全选'}
                  </Button>
                </div>
              </div>

              {batchWords.length === 0 ? (
                <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-8 text-center text-xs text-[var(--ink-secondary)]">
                  当前所选词书的待学词汇已经全部学完或斩完啦！可以在「词书中心」启用新词书或调整起步档位。
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {batchWords.map((rw) => {
                    const checked = selectedBatch.has(rw.word);
                    const core = showBatchZh ? unpackDictEntry(rw.word, dictCore) : null;
                    const shortZh = core?.zh ? core.zh.split('\n')[0] : '';
                    return (
                      <button
                        key={rw.word}
                        type="button"
                        onClick={() => toggleBatchWord(rw.word)}
                        className={`btn-tactile text-left p-2.5 rounded-[6px] border cursor-pointer flex items-start justify-between gap-1.5 min-w-0 ${
                          checked
                            ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)]'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-editorial text-[15px] font-medium text-[var(--ink-primary)] truncate">
                            {rw.word}
                          </div>
                          {showBatchZh && shortZh && (
                            <div className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5">
                              {shortZh}
                            </div>
                          )}
                        </div>
                        <span
                          className={`w-4 h-4 rounded-[4px] flex items-center justify-center border shrink-0 mt-0.5 ${
                            checked
                              ? 'bg-[var(--band-bg)] border-[var(--accent-forest)] text-[var(--band-ink)]'
                              : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'quiz' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="text-[var(--ink-secondary)]">
                  花 30 秒勾选下面<strong>不用想就能秒懂核心意思</strong>的词，系统自动算出最适合你的起步过滤档位：
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="subtle"
                    size="xs"
                    onClick={() => setShowQuizZh((v) => !v)}
                  >
                    {showQuizZh ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showQuizZh ? '隐藏核对释义' : '核对释义'}
                  </Button>
                  {knownQuizWords.size > 0 && (
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setKnownQuizWords(new Set())}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      清空重选
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {PLACEMENT_QUIZ_BANDS.map((band) => (
                  <div
                    key={band.band}
                    className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-semibold text-[var(--accent-forest)]">
                          {band.title}
                        </span>
                        <span className="text-[11px] text-[var(--ink-muted)] ml-2">
                          {band.subtitle}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {band.words.filter((w) => knownQuizWords.has(w)).length} / {band.words.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {band.words.map((w) => {
                        const checked = knownQuizWords.has(w);
                        const core = showQuizZh ? unpackDictEntry(w, dictCore) : null;
                        const shortZh = core?.zh ? core.zh.split('\n')[0] : '';
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => toggleQuizWord(w)}
                            className={`btn-tactile text-left px-3 py-2 rounded-[6px] border cursor-pointer flex items-center justify-between gap-1.5 min-w-0 ${
                              checked
                                ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)]'
                                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-editorial text-[15px] font-medium text-[var(--ink-primary)] truncate">
                                {w}
                              </div>
                              {showQuizZh && shortZh && (
                                <div className="text-[10.5px] text-[var(--ink-muted)] truncate">
                                  {shortZh}
                                </div>
                              )}
                            </div>
                            <span
                              className={`w-4 h-4 rounded-[4px] flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-[var(--band-bg)] border-[var(--accent-forest)] text-[var(--band-ink)]'
                                  : 'border-[var(--border-strong)]'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Live Recommendation Box */}
              <div className="rounded-[8px] border border-[var(--accent-forest)]/45 bg-[var(--accent-forest-soft)]/60 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[var(--accent-forest)]" />
                    <span className="font-semibold text-sm text-[var(--ink-primary)]">
                      系统推荐档位：{quizRec.title}
                    </span>
                  </div>
                  {settings.vocabFilterLevel === quizRec.level && (
                    <Badge variant="forest-solid" mono>
                      CURRENT
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {quizRec.reason}（在当前已选词书中可自动帮你跳过{' '}
                  <strong className="font-mono text-[var(--accent-forest)] tabular-nums">
                    {recFilteredCount.toLocaleString()}
                  </strong>{' '}
                  个基础词）
                </p>
              </div>
            </>
          )}

          {tab === 'mastered' && (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  value={masteredQuery}
                  onChange={(e) => setMasteredQuery(e.target.value)}
                  placeholder="搜索已斩熟词或中文释义，支持随时移回待背…"
                  className="pl-9"
                />
              </div>

              {masteredList.length === 0 ? (
                <div className="rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-8 text-center space-y-1.5">
                  <p className="font-editorial text-base font-medium text-[var(--ink-primary)]">
                    {masteredQuery ? '没有匹配的已斩熟词' : '还没有手动斩掉的熟词'}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    在闪卡、查词面板或「批量速筛」中斩掉认识的简单词后，都会收录在这里方便随时找回。
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {masteredList.slice(0, 80).map((item) => {
                    const core = unpackDictEntry(item.word, dictCore);
                    const firstZh = core?.zh ? core.zh.split('\n')[0] : '';
                    return (
                      <div
                        key={item.word}
                        className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-editorial text-[16px] font-medium text-[var(--ink-primary)]">
                            {item.word}
                          </div>
                          {firstZh && (
                            <div className="text-xs text-[var(--ink-muted)] truncate">{firstZh}</div>
                          )}
                        </div>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void markWordMastered(item.word, false)}
                          className="shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          移回待背
                        </Button>
                      </div>
                    );
                  })}
                  {masteredList.length > 80 && (
                    <p className="text-[11px] text-center text-[var(--ink-muted)]">
                      仅展示最近 80 个，请用上方搜索框定位更多熟词。
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <EditorialRule />

        {/* Modal Footer Actions */}
        <div className="p-4 sm:px-5 bg-[var(--bg-paper)]/65 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {tab === 'batch' && (
            <>
              <Button variant="secondary" size="sm" onClick={handleNextBatch}>
                换一批
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={onClose}>
                  完成
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={selectedBatch.size === 0}
                  onClick={handleSlashSelected}
                >
                  <CheckCheck className="w-4 h-4" />
                  一键斩掉已选 {selectedBatch.size} 词
                </Button>
              </div>
            </>
          )}

          {tab === 'quiz' && (
            <>
              <span className="text-xs text-[var(--ink-muted)]">
                可随时在「词书中心」重新切换起步档位
              </span>
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={onClose}>
                  取消
                </Button>
                <Button variant="primary" size="sm" onClick={handleApplyQuizRecommendation}>
                  应用推荐档位
                </Button>
              </div>
            </>
          )}

          {tab === 'mastered' && (
            <>
              <span className="font-mono text-xs text-[var(--ink-muted)] tabular-nums">
                TOTAL MASTERED: {totalMasteredCount}
              </span>
              <Button variant="secondary" size="sm" onClick={onClose}>
                关闭
              </Button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
