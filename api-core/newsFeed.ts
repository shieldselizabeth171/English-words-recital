import { XMLParser } from 'fast-xml-parser';
import {
  cleanPlainSnippet,
  extractArticleFromHtml,
  extractParagraphsFromHtmlFragment,
} from './readabilityExtract';
import { getBeijingDateString } from './rateLimit';
import { assertSafePublicUrl } from './urlSafety';

export interface FeedSpec {
  sourceName: string;
  category: string;
  url: string;
  maxItems: number;
}

export interface ServerNewsArticle {
  id: string;
  title: string;
  sourceName: string;
  category: string;
  url: string;
  publishedAt: string;
  summary: string;
  content: string;
  wordCount: number;
  readingMinutes: number;
}

export interface ServerNewsSnapshot {
  generatedAt: string;
  date: string;
  articles: ServerNewsArticle[];
}

export const PAYWALL_FREE_ENGLISH_FEEDS: FeedSpec[] = [
  {
    sourceName: 'The Guardian',
    category: 'World & Society',
    url: 'https://www.theguardian.com/world/rss',
    maxItems: 4,
  },
  {
    sourceName: 'The Guardian',
    category: 'Science',
    url: 'https://www.theguardian.com/science/rss',
    maxItems: 3,
  },
  {
    sourceName: 'BBC News',
    category: 'World',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    maxItems: 3,
  },
  {
    sourceName: 'BBC News',
    category: 'Technology',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    maxItems: 3,
  },
  {
    sourceName: 'NPR',
    category: 'Culture & News',
    url: 'https://feeds.npr.org/1001/rss.xml',
    maxItems: 3,
  },
  {
    sourceName: 'The Conversation',
    category: 'Academic Essay',
    url: 'https://theconversation.com/global/articles.atom',
    maxItems: 3,
  },
  {
    sourceName: 'ScienceDaily',
    category: 'Research',
    url: 'https://www.sciencedaily.com/rss/top/science.xml',
    maxItems: 3,
  },
];

interface RawFeedCandidate {
  title: string;
  sourceName: string;
  category: string;
  url: string;
  publishedAt: string;
  summary: string;
  rssBody: string;
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractXmlText(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    if (typeof rec['#text'] === 'string') return rec['#text'];
    if (typeof rec['@_href'] === 'string') return rec['@_href'];
  }
  return '';
}

function resolveAtomLink(linkVal: unknown): string {
  for (const item of asArray(linkVal)) {
    if (typeof item === 'string' && item.startsWith('http')) return item;
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const rel = String(rec['@_rel'] || 'alternate');
      const href = String(rec['@_href'] || '');
      if (rel === 'alternate' && href.startsWith('http')) return href;
    }
  }
  const first = asArray(linkVal)[0] as Record<string, unknown> | undefined;
  return first && typeof first['@_href'] === 'string' ? first['@_href'] : '';
}

function makeShortId(url: string): string {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

async function fetchTextWithTimeout(url: string, timeoutMs = 6000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'LexiContextBot/1.0 (+https://github.com/shieldselizabeth171/English-words-recital)',
        Accept: 'text/html,application/xhtml+xml,application/xml,application/atom+xml,application/rss+xml;q=0.9,*/*;q=0.8',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFeedCandidates(spec: FeedSpec): Promise<RawFeedCandidate[]> {
  const xmlText = await fetchTextWithTimeout(spec.url, 6000);
  if (!xmlText) return [];

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: true,
  });

  try {
    const doc = parser.parse(xmlText) as Record<string, unknown>;
    const results: RawFeedCandidate[] = [];

    // RSS 2.0
    const rssChannel = (doc.rss as Record<string, unknown> | undefined)?.channel as
      | Record<string, unknown>
      | undefined;
    const rssItems = asArray(rssChannel?.item as Record<string, unknown>[]);
    for (const item of rssItems.slice(0, spec.maxItems)) {
      const url = extractXmlText(item.link).trim();
      const title = cleanPlainSnippet(extractXmlText(item.title));
      if (!url || !title) continue;
      const encoded = extractXmlText(item['content:encoded']) || extractXmlText(item.description);
      const plainSummary = cleanPlainSnippet(extractXmlText(item.description));
      const pub = extractXmlText(item.pubDate) || new Date().toISOString();
      results.push({
        title,
        sourceName: spec.sourceName,
        category: spec.category,
        url,
        publishedAt: Number.isNaN(Date.parse(pub)) ? new Date().toISOString() : new Date(pub).toISOString(),
        summary: plainSummary.slice(0, 200),
        rssBody: encoded,
      });
    }

    // Atom (e.g. The Conversation)
    const atomFeed = doc.feed as Record<string, unknown> | undefined;
    const atomEntries = asArray(atomFeed?.entry as Record<string, unknown>[]);
    for (const entry of atomEntries.slice(0, spec.maxItems)) {
      const url = resolveAtomLink(entry.link).trim();
      const title = cleanPlainSnippet(extractXmlText(entry.title));
      if (!url || !title) continue;
      const body = extractXmlText(entry.content) || extractXmlText(entry.summary);
      const plainSummary = cleanPlainSnippet(extractXmlText(entry.summary) || body);
      const pub = extractXmlText(entry.published) || extractXmlText(entry.updated) || new Date().toISOString();
      results.push({
        title,
        sourceName: spec.sourceName,
        category: spec.category,
        url,
        publishedAt: Number.isNaN(Date.parse(pub)) ? new Date().toISOString() : new Date(pub).toISOString(),
        summary: plainSummary.slice(0, 200),
        rssBody: body,
      });
    }

    return results;
  } catch {
    return [];
  }
}

export interface NewsSnapshotOptions {
  hydrateHtml?: boolean;
  maxArticles?: number;
}

function buildLightweightCandidate(cand: RawFeedCandidate): ServerNewsArticle | null {
  try {
    assertSafePublicUrl(cand.url);
  } catch {
    return null;
  }

  const fragmentParagraphs = cand.rssBody
    ? extractParagraphsFromHtmlFragment(cand.rssBody, 420, 35)
    : [];
  if (fragmentParagraphs.length > 0) {
    const content = fragmentParagraphs.join('\n\n');
    const wordCount = content.split(/\s+/).filter(Boolean).length;
    if (wordCount >= 25) {
      return {
        id: makeShortId(cand.url),
        title: cand.title,
        sourceName: cand.sourceName,
        category: cand.category,
        url: cand.url,
        publishedAt: cand.publishedAt,
        summary: cand.summary || fragmentParagraphs[0].slice(0, 197),
        content,
        wordCount,
        readingMinutes: Math.max(1, Math.round(wordCount / 150)),
      };
    }
  }

  const plainRss = cleanPlainSnippet(cand.rssBody || cand.summary);
  const words = plainRss.split(/\s+/).filter(Boolean);
  if (words.length < 20) return null;
  const content = words.slice(0, 420).join(' ');
  return {
    id: makeShortId(cand.url),
    title: cand.title,
    sourceName: cand.sourceName,
    category: cand.category,
    url: cand.url,
    publishedAt: cand.publishedAt,
    summary: cand.summary || content.slice(0, 180) + '…',
    content,
    wordCount: words.length,
    readingMinutes: Math.max(1, Math.round(words.length / 150)),
  };
}

async function hydrateCandidate(cand: RawFeedCandidate): Promise<ServerNewsArticle | null> {
  try {
    assertSafePublicUrl(cand.url);
  } catch {
    return null;
  }

  let extracted = null;
  const html = await fetchTextWithTimeout(cand.url, 6500);
  if (html) {
    extracted = extractArticleFromHtml(html, cand.url, {
      maxWords: 420,
      fallbackTitle: cand.title,
      fallbackSummary: cand.summary,
    });
  }

  // Fallback: extract from RSS full-content XML (The Conversation / Guardian often ship full prose in RSS)
  if ((!extracted || extracted.wordCount < 90) && cand.rssBody) {
    const wrapped = cand.rssBody.includes('<p') ? `<article>${cand.rssBody}</article>` : `<article><p>${cand.rssBody}</p></article>`;
    const fromRss = extractArticleFromHtml(wrapped, cand.url, {
      maxWords: 420,
      fallbackTitle: cand.title,
      fallbackSummary: cand.summary,
    });
    if (fromRss && fromRss.wordCount > (extracted?.wordCount || 0)) {
      extracted = fromRss;
    }
  }

  if (!extracted || extracted.wordCount < 65) {
    return buildLightweightCandidate(cand);
  }

  return {
    id: makeShortId(cand.url),
    title: extracted.title || cand.title,
    sourceName: cand.sourceName,
    category: cand.category,
    url: cand.url,
    publishedAt: cand.publishedAt,
    summary: extracted.summary || cand.summary,
    content: extracted.content,
    wordCount: extracted.wordCount,
    readingMinutes: Math.max(1, Math.round(extracted.wordCount / 150)),
  };
}

export async function buildLiveNewsSnapshot(
  options: NewsSnapshotOptions = {}
): Promise<ServerNewsSnapshot> {
  const hydrateHtml = options.hydrateHtml ?? true;
  const maxArticles = options.maxArticles ?? (hydrateHtml ? 20 : 16);

  const feedBatches = await Promise.all(
    PAYWALL_FREE_ENGLISH_FEEDS.map((spec) => fetchFeedCandidates(spec))
  );

  const seenUrls = new Set<string>();
  const uniqueCandidates: RawFeedCandidate[] = [];
  for (const batch of feedBatches) {
    for (const item of batch) {
      if (seenUrls.has(item.url)) continue;
      seenUrls.add(item.url);
      uniqueCandidates.push(item);
    }
  }

  const sliced = uniqueCandidates.slice(0, maxArticles);
  const hydrated = hydrateHtml
    ? await Promise.all(sliced.map((c) => hydrateCandidate(c)))
    : sliced.map((c) => buildLightweightCandidate(c));

  const articles = hydrated
    .filter((a): a is ServerNewsArticle => Boolean(a))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return {
    generatedAt: new Date().toISOString(),
    date: getBeijingDateString(),
    articles,
  };
}
