import React, { useMemo, useState } from 'react';
import { Layers, Search, Star, Trash2, Volume2 } from 'lucide-react';
import { Badge, Button, Card, Input } from '../components/ui';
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
      <Card className="border-t-2 border-t-[var(--accent-rose)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Star className="w-3.5 h-3.5 text-[var(--accent-rose-ink)] fill-current" />
            <span className="font-mono-label text-[10.5px] text-[var(--accent-rose-ink)]">
              STARRED LEXICON · {starredList.length} WORDS
            </span>
          </div>
          <h1 className="font-editorial text-2xl sm:text-[28px] font-medium text-[var(--ink-primary)] tracking-tight">
            重点与难背词汇专练（{starredList.length} 词）
          </h1>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            收录你在段落阅读或闪卡中觉得重要、易忘的词汇，保留原句语境并支持独立强化训练。
          </p>
        </div>

        <Button
          variant="rose-solid"
          size="md"
          disabled={starredList.length === 0}
          onClick={onStartStarredDrill}
          className="shrink-0"
        >
          <Layers className="w-4 h-4" />
          开启重点词单独背诵训练
        </Button>
      </Card>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索重点单词、中文释义或个人笔记…"
          className="pl-10 py-2.5 text-sm"
        />
      </div>

      {starredList.length === 0 ? (
        <Card className="p-10 text-center space-y-2">
          <p className="font-editorial text-base font-medium text-[var(--ink-primary)]">
            {query ? '没有匹配的重点词' : '你的重点单词本还没有收藏任何单词'}
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            在「段落语境」或「常规闪卡」页面点击 ★ 按钮，即可把重要或难背的词收藏到这里。
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {starredList.map((item) => {
            const core = unpackDictEntry(item.word, dictCore);
            const ranked = rankedWordMap.get(item.word);
            const retrievability = item.card
              ? Math.round(getWordRetrievability(item.card) * 100)
              : null;

            return (
              <Card key={item.word} interactive className="p-4 sm:p-5 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-editorial text-2xl font-medium text-[var(--ink-primary)] leading-none">
                          {item.word}
                        </span>
                        <button
                          type="button"
                          onClick={() => speakWord(item.word, settings.preferredAccent)}
                          aria-label={`朗读 ${item.word}`}
                          className="btn-tactile p-1.5 rounded-[6px] bg-[var(--bg-subtle)] text-[var(--accent-forest)] hover:bg-[var(--border-hairline)] cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        {core?.ukPhone && (
                          <span className="font-mono text-xs text-[var(--ink-muted)]">
                            /{core.ukPhone}/
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        {ranked?.matchedBookNames.map((bn) => (
                          <Badge key={bn} variant="forest" className="text-[10px]">
                            {bn}
                          </Badge>
                        ))}
                        {retrievability !== null && (
                          <Badge variant="neutral" mono className="text-[10px] tabular-nums">
                            RECALL {retrievability}%
                          </Badge>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleStarWord(item.word)}
                      title="移出重点单词本"
                      className="btn-tactile p-1.5 rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--accent-rose-ink)] hover:bg-[var(--bg-subtle)] cursor-pointer"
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
                    <p className="font-editorial italic text-[13px] text-[var(--ink-secondary)] bg-[var(--bg-paper)]/65 border-l-2 border-[var(--accent-forest)] px-3 py-2 rounded-r-[6px] leading-relaxed">
                      “{item.contextSentence}”
                    </p>
                  )}
                </div>

                <Input
                  type="text"
                  defaultValue={item.note}
                  onBlur={(e) => updateWordNote(item.word, e.target.value)}
                  placeholder="补充难词笔记或搭配…"
                  className="bg-[var(--bg-paper)]/55"
                />
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
