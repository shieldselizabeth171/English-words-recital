import React, { useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Check,
  CheckCheck,
  Compass,
  Plus,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { WordbookOverlapChart } from '../components/Charts';
import { VocabFilterWorkbench, type WorkbenchTab } from '../components/VocabFilterWorkbench';
import { Badge, Button, Card, EditorialRule, Input, SegmentedTabs } from '../components/ui';
import { useVocab } from '../context/VocabContext';
import { unpackDictEntry } from '../core/dictionaryService';
import {
  computeOverlapBreakdown,
  parseCustomWordbookFile,
  VOCAB_FILTER_LEVELS,
} from '../core/wordbookRanker';

export const WordbooksPage: React.FC = () => {
  const {
    allBooks,
    settings,
    rankedWords,
    filteredBasicCount,
    progressMap,
    dictCore,
    updateSettings,
    addCustomWordbook,
    removeCustomWordbook,
    showToast,
  } = useVocab();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customName, setCustomName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('batch');

  const openWorkbench = (tab: WorkbenchTab) => {
    setWorkbenchTab(tab);
    setWorkbenchOpen(true);
  };

  const masteredCount = useMemo(
    () => Object.values(progressMap).filter((p) => p.mastered).length,
    [progressMap]
  );

  const selectedSet = useMemo(() => new Set(settings.selectedBookIds), [settings.selectedBookIds]);

  const overlapStats = useMemo(() => computeOverlapBreakdown(rankedWords), [rankedWords]);

  const toggleBook = async (bookId: string) => {
    const next = new Set(settings.selectedBookIds);
    if (next.has(bookId)) {
      if (next.size === 1) {
        showToast('请至少保留一本正在背诵的词书');
        return;
      }
      next.delete(bookId);
    } else {
      next.add(bookId);
    }
    await updateSettings({ selectedBookIds: Array.from(next) });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsedBook = parseCustomWordbookFile(text, file.name, customName);
      await addCustomWordbook(parsedBook);
      setCustomName('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入词书失败');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <Card variant="topped" className="p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="font-mono-label text-[10.5px] text-[var(--accent-forest)] flex items-center gap-1.5">
            <BookMarked className="w-3.5 h-3.5" />
            INTERSECTION PRIORITY ENGINE
          </div>
          <h1 className="font-editorial text-2xl sm:text-[28px] font-medium text-[var(--ink-primary)] tracking-tight">
            同时勾选多本词书，高重合高频词自动置顶
          </h1>
          <p className="text-xs text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
            例如同时勾选「高考 3500」与「雅思核心词」，系统会自动计算词书交集与语料考频，把两本词书都高频考察的核心词汇排在每日背诵队列最前面，帮你用最少时间拿到最高提分效率。
          </p>
        </div>

        <div className="px-4 py-3 rounded-[6px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] text-left md:text-right shrink-0">
          <div className="font-mono-label text-[10px] text-[var(--ink-muted)]">
            UNIQUE RANKED QUEUE
          </div>
          <div className="font-editorial text-3xl font-medium tabular-nums text-[var(--accent-forest)] mt-0.5 leading-none">
            {rankedWords.length.toLocaleString()}
          </div>
          <div className="text-[11px] text-[var(--ink-secondary)] mt-1">
            已联合 {settings.selectedBookIds.length} 本词书
          </div>
        </div>
      </Card>

      {/* Smart Simple-Word Filtering & Ranking Strategy Card */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <SlidersHorizontal className="w-4 h-4 text-[var(--accent-forest)]" />
              <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                智能过滤基础词与排序策略
              </h2>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              已自动过滤{' '}
              <strong className="font-mono text-[var(--accent-forest)] tabular-nums">
                {filteredBasicCount.toLocaleString()}
              </strong>{' '}
              个基础词，当前有效词书队列{' '}
              <strong className="font-mono text-[var(--ink-primary)] tabular-nums">
                {rankedWords.length.toLocaleString()}
              </strong>{' '}
              词
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="secondary" size="xs" onClick={() => openWorkbench('quiz')}>
              <Compass className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
              30 秒自测定级
            </Button>
            <Button variant="primary" size="xs" onClick={() => openWorkbench('batch')}>
              <CheckCheck className="w-3.5 h-3.5 text-[var(--band-accent)]" />
              批量速筛熟词
            </Button>
            <Button variant="subtle" size="xs" onClick={() => openWorkbench('mastered')}>
              已斩熟词 ({masteredCount})
            </Button>
          </div>
        </div>

        {/* 4 Baseline Tiers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {VOCAB_FILTER_LEVELS.map((tier) => {
            const active = settings.vocabFilterLevel === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  void updateSettings({ vocabFilterLevel: tier.id });
                  showToast(`已切换起步过滤档位：${tier.label}`);
                }}
                className={`btn-tactile text-left p-3.5 rounded-[6px] border cursor-pointer flex flex-col justify-between gap-2 ${
                  active
                    ? 'bg-[var(--accent-forest-soft)]/60 border-[var(--accent-forest)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <Badge variant={active ? 'forest-solid' : 'neutral'} mono>
                    {tier.badge}
                  </Badge>
                  <span
                    className={`w-4 h-4 rounded-[4px] flex items-center justify-center border ${
                      active
                        ? 'bg-[var(--band-bg)] border-[var(--accent-forest)] text-[var(--band-ink)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                  </span>
                </div>
                <div>
                  <div className="text-xs sm:text-[13px] font-semibold text-[var(--ink-primary)]">
                    {tier.label}
                  </div>
                  <p className="text-[11px] text-[var(--ink-secondary)] mt-1 leading-relaxed">
                    {tier.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <EditorialRule />

        {/* Ranking Strategy Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-[var(--ink-primary)]">
              同重合度词书排序偏好
            </div>
            <p className="text-[11px] text-[var(--ink-muted)]">
              「学术实用优先」重点推雅思/托福/学术高复用词；「进阶拔高优先」优先推送中高难度词汇。
            </p>
          </div>
          <SegmentedTabs
            variant="forest"
            value={settings.rankingStrategy}
            onChange={(strategy) => void updateSettings({ rankingStrategy: strategy })}
            items={[
              { id: 'academic-roi', label: '学术实用优先' },
              { id: 'challenge-first', label: '进阶拔高优先' },
            ]}
          />
        </div>
      </Card>

      {/* Wordbook Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {allBooks.map((book) => {
          const active = selectedSet.has(book.id);
          return (
            <Card
              key={book.id}
              interactive
              onClick={() => toggleBook(book.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void toggleBook(book.id);
                }
              }}
              className={`p-4 sm:p-5 cursor-pointer flex flex-col justify-between gap-3 ${
                active
                  ? 'border-[var(--accent-forest)] bg-[var(--accent-forest-soft)]/40'
                  : ''
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: book.color }}
                    />
                    <span className="font-mono-label text-[10px] text-[var(--ink-muted)]">
                      {book.category}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {book.isCustom && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void removeCustomWordbook(book.id);
                        }}
                        title="删除自定义词书"
                        className="p-1 rounded-[4px] hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--accent-rose-ink)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <span
                      className={`w-5 h-5 rounded-[4px] flex items-center justify-center border text-xs transition-colors ${
                        active
                          ? 'bg-[var(--band-bg)] border-[var(--accent-forest)] text-[var(--band-ink)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </div>
                </div>

                <h3 className="font-editorial font-medium text-lg text-[var(--ink-primary)]">
                  {book.name}
                </h3>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {book.description}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2.5 border-t border-[var(--border-hairline)] text-xs">
                <span className="font-mono tabular-nums font-medium text-[var(--ink-primary)]">
                  {book.wordCount.toLocaleString()} 词
                </span>
                <span
                  className={
                    active
                      ? 'text-[var(--accent-forest)] font-semibold'
                      : 'text-[var(--ink-muted)]'
                  }
                >
                  {active ? '已加入联合排程' : '点击勾选'}
                </span>
              </div>
            </Card>
          );
        })}

        {/* Import Custom Wordbook Card */}
        <Card className="p-4 sm:p-5 border-dashed border-[1.5px] border-[var(--border-strong)] bg-[var(--bg-paper)]/70 flex flex-col justify-between gap-3">
          <div className="space-y-2.5">
            <div className="font-mono-label text-[10.5px] text-[var(--accent-forest)] flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" /> CUSTOM WORDBOOK
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              支持导入 TXT（每行一词）、CSV（单词,释义）或 JSON 词表，导入后立即可与其他考纲词书叠加排序。
            </p>
            <Input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="词书名称（可选，如 外刊高频核心词）"
            />
            {importError && <p className="text-xs text-[var(--accent-rose-ink)]">{importError}</p>}
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.tsv,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <Button
              variant="primary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="w-full"
            >
              <Upload className="w-3.5 h-3.5" />
              选择词书文件导入
            </Button>
          </div>
        </Card>
      </div>

      {/* Overlap Visualization + Top Ranked Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-5 p-5 sm:p-6 space-y-3">
          <div>
            <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
              已选词书交集分布图
            </h3>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              同时命中词书越多，越会优先进入你的每日计划队列。
            </p>
          </div>
          <WordbookOverlapChart
            totalUnique={overlapStats.totalUnique}
            buckets={overlapStats.buckets}
          />
        </Card>

        <Card className="lg:col-span-7 p-5 sm:p-6 space-y-3.5">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
              当前最高优先级词汇预览（Top 12）
            </h3>
            <span className="font-mono-label text-[10px] text-[var(--ink-muted)]">
              {settings.rankingStrategy === 'challenge-first'
                ? 'OVERLAP + CHALLENGE PRIORITY'
                : 'OVERLAP + ACADEMIC ROI'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {rankedWords.slice(0, 12).map((rw, idx) => {
              const core = unpackDictEntry(rw.word, dictCore);
              const firstLineZh = (core?.zh || '').split('\n')[0] || '';
              return (
                <div
                  key={rw.word}
                  className="p-2.5 rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] font-semibold tabular-nums text-[var(--ink-muted)]">
                        #{String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-editorial font-medium text-[15px] text-[var(--ink-primary)]">
                        {rw.word}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--ink-secondary)] truncate mt-0.5">
                      {firstLineZh}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1 shrink-0 max-w-[115px]">
                    {rw.matchedBookNames.map((bn) => (
                      <Badge key={bn} variant="forest" className="text-[10px] px-1.5 py-0">
                        {bn}
                      </Badge>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <VocabFilterWorkbench
        open={workbenchOpen}
        initialTab={workbenchTab}
        onClose={() => setWorkbenchOpen(false)}
      />
    </div>
  );
};
