import React, { useMemo, useState } from 'react';
import {
  ClipboardPaste,
  ExternalLink,
  Globe,
  Link2,
  Newspaper,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type { DailyNewsSnapshot, RankedNewsArticle } from '../types/vocab';
import { Badge, Button, Card, Input, Textarea } from './ui';

interface DailyNewsRailProps {
  snapshot: DailyNewsSnapshot | null;
  rankedArticles: RankedNewsArticle[];
  loading: boolean;
  sourceMode: 'live-api' | 'static-snapshot' | 'none';
  hasDailyTargets: boolean;
  canUseAi: boolean;
  canFetchUrl: boolean;
  onRefreshNews: () => void;
  onReadArticle: (article: RankedNewsArticle) => void;
  onAdaptArticleWithTodayWords: (article: RankedNewsArticle) => void;
  onImportUrl: (url: string) => Promise<void>;
  onSavePasted: (title: string, content: string) => Promise<void>;
}

const SOURCE_FILTERS = [
  '全部',
  'The Guardian',
  'BBC News',
  'NPR',
  'The Conversation',
  'ScienceDaily',
];

export const DailyNewsRail: React.FC<DailyNewsRailProps> = ({
  snapshot,
  rankedArticles,
  loading,
  sourceMode,
  hasDailyTargets,
  canUseAi,
  canFetchUrl,
  onRefreshNews,
  onReadArticle,
  onAdaptArticleWithTodayWords,
  onImportUrl,
  onSavePasted,
}) => {
  const [selectedSource, setSelectedSource] = useState('全部');
  const [showImporter, setShowImporter] = useState<'none' | 'url' | 'paste'>('none');
  const [urlInput, setUrlInput] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteContent, setPasteContent] = useState('');

  const availableSources = useMemo(() => {
    const present = new Set(rankedArticles.map((a) => a.sourceName));
    return SOURCE_FILTERS.filter((s) => s === '全部' || present.has(s));
  }, [rankedArticles]);

  const filteredArticles = useMemo(() => {
    if (selectedSource === '全部') return rankedArticles;
    return rankedArticles.filter((a) => a.sourceName === selectedSource);
  }, [rankedArticles, selectedSource]);

  const handleFetchUrl = async () => {
    setImportError(null);
    setImportingUrl(true);
    try {
      await onImportUrl(urlInput);
      setUrlInput('');
      setShowImporter('none');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '网页抓取失败');
    } finally {
      setImportingUrl(false);
    }
  };

  const handleSavePaste = async () => {
    setImportError(null);
    try {
      await onSavePasted(pasteTitle, pasteContent);
      setPasteTitle('');
      setPasteContent('');
      setShowImporter('none');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : '导入失败');
    }
  };

  return (
    <div className="space-y-4">
      {/* Control Header & URL / Paste Importer */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Newspaper className="w-4 h-4 text-[var(--accent-forest)]" />
              <span className="text-sm font-semibold text-[var(--ink-primary)]">
                每日真实英文外刊 · 按你的个人词表推荐排序
              </span>
              {snapshot && (
                <Badge variant={sourceMode === 'live-api' ? 'forest' : 'neutral'} mono>
                  {sourceMode === 'live-api' ? 'LIVE FEED' : `SNAPSHOT · ${snapshot.date}`}
                </Badge>
              )}
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              收录 The Guardian、BBC、NPR、The Conversation、ScienceDaily 无付费墙原版文章，自动匹配你今日待背与重点词；也可一键将热点改写植入今日词汇。
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant={showImporter === 'url' ? 'primary' : 'secondary'}
              size="xs"
              onClick={() => {
                setImportError(null);
                setShowImporter((v) => (v === 'url' ? 'none' : 'url'));
              }}
            >
              <Link2 className="w-3.5 h-3.5" />
              网址抓取
            </Button>
            <Button
              variant={showImporter === 'paste' ? 'primary' : 'secondary'}
              size="xs"
              onClick={() => {
                setImportError(null);
                setShowImporter((v) => (v === 'paste' ? 'none' : 'paste'));
              }}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              粘贴文本
            </Button>
            <Button variant="subtle" size="xs" disabled={loading} onClick={onRefreshNews}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {loading ? '更新中…' : '刷新外刊'}
            </Button>
          </div>
        </div>

        {/* Source Pills */}
        {availableSources.length > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {availableSources.map((src) => {
              const active = selectedSource === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSelectedSource(src)}
                  className={`btn-tactile px-2.5 py-1 rounded-[5px] border text-xs cursor-pointer ${
                    active
                      ? 'bg-[var(--band-bg)] border-[var(--accent-forest)] text-[var(--band-ink)] font-medium'
                      : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {src}
                </button>
              );
            })}
          </div>
        )}

        {/* URL Importer Form */}
        {showImporter === 'url' && (
          <div className="rounded-[6px] bg-[var(--bg-paper)] border border-[var(--border-strong)] p-3.5 space-y-2.5 animate-fade-in">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                输入任意英文文章 URL，自动提取干净正文并高亮你的考纲词
              </span>
              {!canFetchUrl && (
                <span className="text-[11px] text-[var(--accent-amber)]">
                  提示：需先部署/配置云端服务地址（或改用右侧「粘贴文本」）
                </span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.theguardian.com/science/..."
                className="flex-1"
              />
              <Button
                variant="primary"
                size="sm"
                disabled={importingUrl || !urlInput.trim()}
                onClick={handleFetchUrl}
              >
                {importingUrl ? '正在抽取正文…' : '抓取并精读'}
              </Button>
            </div>
            {importError && <p className="text-xs text-[var(--accent-rose-ink)]">{importError}</p>}
          </div>
        )}

        {/* Manual Paste Form */}
        {showImporter === 'paste' && (
          <div className="rounded-[6px] bg-[var(--bg-paper)] border border-[var(--border-strong)] p-3.5 space-y-2.5 animate-fade-in">
            <div className="text-xs font-semibold text-[var(--ink-primary)]">
              粘贴外刊 / 学术文献 / 英语真题段落（纯本地解析，无需云端接口）
            </div>
            <Input
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="标题（可选，如 The Economist · AI & Work）"
            />
            <Textarea
              rows={5}
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              placeholder="在此粘贴英文文章或段落..."
              className="font-editorial text-sm"
            />
            {importError && <p className="text-xs text-[var(--accent-rose-ink)]">{importError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="xs" onClick={() => setShowImporter('none')}>
                取消
              </Button>
              <Button variant="primary" size="xs" onClick={handleSavePaste}>
                导入并开始精读
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Personalized News Grid */}
      {filteredArticles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredArticles.map((article) => (
            <Card
              key={article.id}
              interactive
              className="p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant="forest">{article.sourceName}</Badge>
                    <Badge variant="neutral">{article.category}</Badge>
                  </div>
                  <span className="font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                    {article.wordCount} 词 · {article.readingMinutes} min
                  </span>
                </div>

                <h3 className="font-editorial text-[17px] font-medium text-[var(--ink-primary)] leading-snug">
                  {article.title}
                </h3>

                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed line-clamp-2">
                  {article.summary}
                </p>

                {/* Personalized Vocabulary Hit Badges */}
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {article.matchedTodayWords.length > 0 && (
                    <Badge variant="amber" mono>
                      命中今日词 {article.matchedTodayWords.length}
                    </Badge>
                  )}
                  {article.matchedStarredWords.length > 0 && (
                    <Badge variant="rose" mono>
                      重点词 {article.matchedStarredWords.length}
                    </Badge>
                  )}
                  <Badge variant="neutral" mono>
                    考纲词 {article.matchedBookWords.length}
                  </Badge>
                </div>

                {article.matchedTodayWords.length > 0 && (
                  <div className="text-[11px] text-[var(--ink-muted)] truncate">
                    包含今日词：{article.matchedTodayWords.slice(0, 6).join(', ')}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <Button variant="primary" size="xs" onClick={() => onReadArticle(article)}>
                    精读原文
                  </Button>
                  {hasDailyTargets && (
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={!canUseAi}
                      title={
                        canUseAi
                          ? '用这篇真实新闻事件植入你今天的待背词'
                          : '需先配置个人 API Key 或连接云端 AI 服务'
                      }
                      onClick={() => onAdaptArticleWithTodayWords(article)}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
                      植入今日词
                    </Button>
                  )}
                </div>

                <a
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--accent-forest)]"
                >
                  原链接 <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="p-6 text-center space-y-2">
          <p className="text-sm text-[var(--ink-secondary)]">
            {loading ? '正在抓取今日英文外刊…' : '暂无该来源的外刊内容，请切换来源或点击「刷新外刊」。'}
          </p>
        </Card>
      )}
    </div>
  );
};
