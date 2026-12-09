import React, { useMemo, useRef, useState } from 'react';
import { BookMarked, Check, Plus, Trash2, Upload } from 'lucide-react';
import { WordbookOverlapChart } from '../components/Charts';
import { useVocab } from '../context/VocabContext';
import { unpackDictEntry } from '../core/dictionaryService';
import { computeOverlapBreakdown, parseCustomWordbookFile } from '../core/wordbookRanker';

export const WordbooksPage: React.FC = () => {
  const {
    allBooks,
    settings,
    rankedWords,
    dictCore,
    updateSettings,
    addCustomWordbook,
    removeCustomWordbook,
    showToast,
  } = useVocab();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customName, setCustomName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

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
      <div className="editorial-card p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[var(--accent-oxford)] flex items-center gap-1.5">
            <BookMarked className="w-4 h-4" />
            多词书交叉优先级引擎
          </div>
          <h1 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">
            同时勾选多本词书，高重合高频词自动置顶
          </h1>
          <p className="text-xs text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
            例如同时勾选「高考 3500」与「雅思核心词」，系统会自动计算词书交集与语料考频，把两本词书都高频考察的核心词汇排在每日背诵队列最前面，帮你用最少时间拿到最高提分效率。
          </p>
        </div>

        <div className="px-4 py-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-right shrink-0">
          <div className="text-xs text-[var(--ink-muted)]">当前合并去重词量</div>
          <div className="text-2xl font-bold tabular-nums text-[var(--accent-oxford)]">
            {rankedWords.length.toLocaleString()}
          </div>
          <div className="text-[11px] text-[var(--ink-secondary)]">
            已选 {settings.selectedBookIds.length} 本词书
          </div>
        </div>
      </div>

      {/* Wordbook Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {allBooks.map((book) => {
          const active = selectedSet.has(book.id);
          return (
            <div
              key={book.id}
              onClick={() => toggleBook(book.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void toggleBook(book.id);
                }
              }}
              className={`editorial-card editorial-card-interactive p-4 cursor-pointer flex flex-col justify-between gap-3 ${
                active
                  ? 'border-[var(--accent-oxford)] bg-[var(--accent-oxford-soft)]/35'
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
                    <span className="text-[11px] text-[var(--ink-muted)]">{book.category}</span>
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
                        className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] hover:text-[var(--accent-crimson)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <span
                      className={`w-5 h-5 rounded-md flex items-center justify-center border text-xs ${
                        active
                          ? 'bg-[var(--accent-oxford)] border-[var(--accent-oxford)] text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </div>
                </div>

                <h3 className="font-semibold text-base text-[var(--ink-primary)]">{book.name}</h3>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {book.description}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)] text-xs">
                <span className="tabular-nums font-medium text-[var(--ink-primary)]">
                  {book.wordCount.toLocaleString()} 词
                </span>
                <span className={active ? 'text-[var(--accent-oxford)] font-medium' : 'text-[var(--ink-muted)]'}>
                  {active ? '已加入联合排程' : '点击勾选'}
                </span>
              </div>
            </div>
          );
        })}

        {/* Import Custom Wordbook Card */}
        <div className="editorial-card p-4 border-dashed border-2 border-[var(--border-strong)] bg-[var(--bg-paper)] flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--accent-oxford)] flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> 添加自定义词书
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              支持导入 TXT（每行一词）、CSV（单词,释义）或 JSON 词表，导入后立即可与其他考纲词书叠加排序。
            </p>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="词书名称（可选，如 港大面试核心词）"
              className="w-full text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
            />
            {importError && <p className="text-xs text-[var(--accent-crimson)]">{importError}</p>}
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.tsv,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2 px-3 rounded-lg bg-[var(--accent-oxford)] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-95 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              选择词书文件导入
            </button>
          </div>
        </div>
      </div>

      {/* Overlap Visualization + Top Ranked Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 editorial-card p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
            已选词书交集分布图
          </h3>
          <p className="text-xs text-[var(--ink-muted)]">
            同时命中词书越多，越会优先进入你的每日计划队列。
          </p>
          <WordbookOverlapChart
            totalUnique={overlapStats.totalUnique}
            buckets={overlapStats.buckets}
          />
        </div>

        <div className="lg:col-span-7 editorial-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              当前最高优先级词汇预览（Top 12）
            </h3>
            <span className="text-[11px] text-[var(--ink-muted)]">按交集重合度 + 考频得分降序</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {rankedWords.slice(0, 12).map((rw, idx) => {
              const core = unpackDictEntry(rw.word, dictCore);
              const firstLineZh = (core?.zh || '').split('\n')[0] || '';
              return (
                <div
                  key={rw.word}
                  className="p-2.5 rounded-xl bg-[var(--bg-paper)] border border-[var(--border-hairline)] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold tabular-nums text-[var(--ink-muted)]">
                        #{idx + 1}
                      </span>
                      <span className="font-editorial font-semibold text-sm text-[var(--ink-primary)]">
                        {rw.word}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--ink-secondary)] truncate mt-0.5">
                      {firstLineZh}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1 shrink-0 max-w-[110px]">
                    {rw.matchedBookNames.map((bn) => (
                      <span
                        key={bn}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-oxford-soft)] text-[var(--accent-oxford)]"
                      >
                        {bn}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
