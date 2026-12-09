import React, { useMemo, useState } from 'react';
import { Layers, Search, Star, Trash2, Volume2 } from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import { speakWord, unpackDictEntry } from '../core/dictionaryService';
import { getWordRetrievability } from '../core/srsScheduler';

interface StarredWordsPageProps {
  onStartStarredDrill: () => void;
}

export const StarredWordsPage: React.FC<StarredWordsPageProps> = ({
  onStartStarredDrill,
}) => {
  const {
    progressMap,
    dictCore,
    rankedWordMap,
    settings,
    toggleStarWord,
    updateWordNote,
  } = useVocab();

  const [query, setQuery] = useState('');

  const starredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(progressMap)
      .filter((p) => p.starred)
      .filter((p) => {
        if (!q) return true;
        const core = unpackDictEntry(p.word, dictCore);
        return (
          p.word.includes(q) ||
          (core?.zh || '').toLowerCase().includes(q) ||
          (p.note || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [progressMap, dictCore, query]);

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="editorial-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-crimson)]">
            <Star className="w-4 h-4 fill-current" />
            个人重点单词本
          </div>
          <h1 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">
            重点与难背词汇专练（{starredList.length} 词）
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            收录你在段落阅读或闪卡中觉得重要、易忘的词汇，保留原句语境并支持独立强化训练。
          </p>
        </div>

        <button
          type="button"
          disabled={starredList.length === 0}
          onClick={onStartStarredDrill}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-crimson)] text-white text-sm font-medium disabled:opacity-45 cursor-pointer shrink-0"
        >
          <Layers className="w-4 h-4" />
          开启重点词单独背诵训练
        </button>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索重点单词、中文释义或个人笔记…"
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-oxford)]"
        />
      </div>

      {starredList.length === 0 ? (
        <div className="editorial-card p-10 text-center space-y-2">
          <p className="text-sm font-medium text-[var(--ink-primary)]">
            {query ? '没有匹配的重点词' : '你的重点单词本还没有收藏任何单词'}
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            在「段落语境」或「常规闪卡」页面点击 ★ 按钮，即可把重要或难背的词收藏到这里。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {starredList.map((item) => {
            const core = unpackDictEntry(item.word, dictCore);
            const ranked = rankedWordMap.get(item.word);
            const retrievability = item.card ? Math.round(getWordRetrievability(item.card) * 100) : null;

            return (
              <div key={item.word} className="editorial-card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-editorial text-xl font-semibold text-[var(--ink-primary)]">
                        {item.word}
                      </span>
                      <button
                        type="button"
                        onClick={() => speakWord(item.word, settings.preferredAccent)}
                        aria-label={`朗读 ${item.word}`}
                        className="p-1 rounded-full bg-[var(--bg-subtle)] text-[var(--accent-oxford)] hover:bg-[var(--border-hairline)] cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                      {core?.ukPhone && (
                        <span className="text-xs text-[var(--ink-muted)]">/{core.ukPhone}/</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                      {ranked?.matchedBookNames.map((bn) => (
                        <span
                          key={bn}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-oxford-soft)] text-[var(--accent-oxford)]"
                        >
                          {bn}
                        </span>
                      ))}
                      {retrievability !== null && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)] tabular-nums">
                          当前记忆度 {retrievability}%
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleStarWord(item.word)}
                    title="移出重点单词本"
                    className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent-crimson)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {core?.zh && (
                  <p className="text-xs text-[var(--ink-primary)] whitespace-pre-line leading-relaxed">
                    {core.zh}
                  </p>
                )}

                {item.contextSentence && (
                  <p className="font-editorial italic text-xs text-[var(--ink-secondary)] bg-[var(--bg-paper)] border-l-2 border-[var(--accent-oxford)] px-3 py-1.5 rounded-r-lg leading-relaxed">
                    “{item.contextSentence}”
                  </p>
                )}

                <input
                  type="text"
                  defaultValue={item.note}
                  onBlur={(e) => updateWordNote(item.word, e.target.value)}
                  placeholder="补充难词笔记或搭配…"
                  className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-oxford)]"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
