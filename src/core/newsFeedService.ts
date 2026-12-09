import type {
  CompactDictMap,
  DailyNewsSnapshot,
  LemmaMap,
  NewsArticleItem,
  PassageItem,
  RankedNewsArticle,
} from '../types/vocab';
import { tokenizePassage } from './textTokenizer';

const NEWS_CACHE_KEY = 'lexicontext_news_cache_v1';
const NEWS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

interface CachedNewsEntry {
  cachedAt: number;
  snapshot: DailyNewsSnapshot;
}

function readCachedNews(): DailyNewsSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(NEWS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedNewsEntry;
    if (!parsed?.snapshot?.articles?.length) return null;
    if (Date.now() - parsed.cachedAt > NEWS_CACHE_TTL_MS) return null;
    return parsed.snapshot;
  } catch {
    return null;
  }
}

function writeCachedNews(snapshot: DailyNewsSnapshot): void {
  if (typeof window === 'undefined' || !snapshot.articles?.length) return;
  try {
    const entry: CachedNewsEntry = {
      cachedAt: Date.now(),
      snapshot,
    };
    window.localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota issues
  }
}

function isSameOriginApiPossible(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (host.endsWith('github.io')) return false;
  return true;
}

/**
 * Load daily English news feed: prefers serverless live RSS+Readability API if available,
 * with local 6h caching and graceful fallback to static GitHub Actions snapshot `daily-news.json`.
 */
export async function loadDailyNews(
  apiBase: string,
  staticFallback: DailyNewsSnapshot | null,
  forceRefresh = false
): Promise<{ snapshot: DailyNewsSnapshot | null; sourceMode: 'live-api' | 'static-snapshot' | 'none' }> {
  if (!forceRefresh) {
    const cached = readCachedNews();
    if (cached && !cached.isSeedFallback) {
      return { snapshot: cached, sourceMode: 'live-api' };
    }
  }

  const cleanBase = apiBase.trim().replace(/\/+$/, '');
  const canTryApi = Boolean(cleanBase) || isSameOriginApiPossible();

  if (canTryApi) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(`${cleanBase}/api/news-feed`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as DailyNewsSnapshot;
        if (data && Array.isArray(data.articles) && data.articles.length > 0) {
          writeCachedNews(data);
          return { snapshot: data, sourceMode: 'live-api' };
        }
      }
    } catch {
      // Fall back quietly to static daily snapshot
    }
  }

  if (staticFallback && Array.isArray(staticFallback.articles) && staticFallback.articles.length > 0) {
    return { snapshot: staticFallback, sourceMode: 'static-snapshot' };
  }

  const staleCache = readCachedNews();
  if (staleCache) {
    return { snapshot: staleCache, sourceMode: 'static-snapshot' };
  }

  return { snapshot: null, sourceMode: 'none' };
}

/**
 * Score and rank real-world English news articles personally for the active user's
 * today targets, starred words, and active syllabus wordbooks.
 */
export function rankNewsForUser(
  articles: NewsArticleItem[],
  options: {
    todayTargetSet: Set<string>;
    starredSet: Set<string>;
    activeBookWordSet: Set<string>;
    lemmaMap: LemmaMap;
    dictCore: CompactDictMap;
  }
): RankedNewsArticle[] {
  const { todayTargetSet, starredSet, activeBookWordSet, lemmaMap, dictCore } = options;

  const ranked = articles.map((article): RankedNewsArticle => {
    const tokenized = tokenizePassage(article.content, {
      lemmaMap,
      dictCore,
      todayTargetSet,
      bookWordSet: activeBookWordSet,
      progressMap: {},
      highlightMode: 'all-books',
    });

    const starredHitsSet = new Set<string>();
    for (const para of tokenized.paragraphs) {
      for (const tok of para) {
        if (tok.isWord && starredSet.has(tok.lemma)) {
          starredHitsSet.add(tok.lemma);
        }
      }
    }

    const matchedTodayWords = tokenized.matchedTodayWords;
    const matchedStarredWords = Array.from(starredHitsSet);
    const matchedBookWords = tokenized.matchedBookWords;

    const score =
      matchedTodayWords.length * 25 +
      matchedStarredWords.length * 18 +
      Math.min(matchedBookWords.length, 30) * 2;

    return {
      ...article,
      score,
      matchedTodayWords,
      matchedStarredWords,
      matchedBookWords,
    };
  });

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.publishedAt || '').localeCompare(a.publishedAt || '');
  });

  return ranked;
}

/**
 * Convert a NewsArticleItem into a PassageItem ready for the reading workspace.
 */
export function newsArticleToPassage(article: NewsArticleItem): PassageItem {
  return {
    id: `news-${article.id}`,
    title: article.title,
    topic: article.sourceName,
    difficulty: article.category || '真实外刊',
    readingMinutes: article.readingMinutes || Math.max(1, Math.round(article.wordCount / 150)),
    content: article.content,
    source: 'news',
    sourceName: article.sourceName,
    sourceUrl: article.url,
    publishedAt: article.publishedAt,
    summary: article.summary,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Fetch and extract clean English article text from any arbitrary public URL via the serverless endpoint.
 */
export async function fetchWebArticleByUrl(
  rawUrl: string,
  apiBase: string
): Promise<PassageItem> {
  const url = rawUrl.trim();
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('请输入以 http:// 或 https:// 开头的有效英文网页地址。');
  }

  const cleanBase = apiBase.trim().replace(/\/+$/, '');
  if (!cleanBase && !isSameOriginApiPossible()) {
    throw new Error(
      '当前页面托管在纯静态 GitHub Pages，尚未配置云端抓取服务。请先在「设置同步」填入已部署的 Vercel / Worker 服务地址，或直接切换到「手动粘贴文本」。'
    );
  }

  const res = await fetch(`${cleanBase}/api/fetch-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `抓取网页失败（HTTP ${res.status}），可改用下方「粘贴文本」导入。`
    );
  }

  const title = String(payload.title || '网页外刊精读').trim();
  const content = String(payload.content || '').trim();
  if (content.length < 40) {
    throw new Error('未能从该页面提取出足够长的英文正文，请尝试换一篇文章或直接复制粘贴正文。');
  }

  return {
    id: `url-${Date.now()}`,
    title,
    topic: String(payload.sourceName || '网页抓取').trim(),
    difficulty: '真实网页',
    readingMinutes: Number(payload.readingMinutes) || Math.max(1, Math.round(content.split(/\s+/).length / 150)),
    content,
    source: 'url',
    sourceName: String(payload.sourceName || new URL(url).hostname),
    sourceUrl: String(payload.sourceUrl || url),
    summary: typeof payload.summary === 'string' ? payload.summary : undefined,
    createdAt: new Date().toISOString(),
  };
}
