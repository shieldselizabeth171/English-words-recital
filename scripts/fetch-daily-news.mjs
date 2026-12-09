#!/usr/bin/env node
/**
 * Fetch paywall-free daily English news & science/academic articles for LexiContext.
 * Sources: The Guardian, BBC News, NPR, The Conversation, ScienceDaily.
 * Outputs: public/data/daily-news.json
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readability } from '@mozilla/readability';
import { XMLParser } from 'fast-xml-parser';
import { parseHTML } from 'linkedom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '..', 'public', 'data', 'daily-news.json');

const FEEDS = [
  { sourceName: 'The Guardian', category: 'World & Society', url: 'https://www.theguardian.com/world/rss', maxItems: 4 },
  { sourceName: 'The Guardian', category: 'Science', url: 'https://www.theguardian.com/science/rss', maxItems: 3 },
  { sourceName: 'BBC News', category: 'World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', maxItems: 3 },
  { sourceName: 'BBC News', category: 'Technology', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml', maxItems: 3 },
  { sourceName: 'NPR', category: 'Culture & News', url: 'https://feeds.npr.org/1001/rss.xml', maxItems: 3 },
  { sourceName: 'The Conversation', category: 'Academic Essay', url: 'https://theconversation.com/global/articles.atom', maxItems: 3 },
  { sourceName: 'ScienceDaily', category: 'Research', url: 'https://www.sciencedaily.com/rss/top/science.xml', maxItems: 3 },
];

const BOILERPLATE_RE = /^(subscribe|sign up|log in|register|read more|related stories|advertisement|sponsored|share this|follow us|cookie policy|get the app|listen now|newsletter)/i;

function getBeijingDateString(now = new Date()) {
  return new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function asArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function cleanPlain(raw) {
  return String(raw || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlText(val) {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object') {
    if (typeof val['#text'] === 'string') return val['#text'];
    if (typeof val['@_href'] === 'string') return val['@_href'];
  }
  return '';
}

function resolveAtomLink(linkVal) {
  for (const item of asArray(linkVal)) {
    if (typeof item === 'string' && item.startsWith('http')) return item;
    if (item && typeof item === 'object') {
      const rel = String(item['@_rel'] || 'alternate');
      const href = String(item['@_href'] || '');
      if (rel === 'alternate' && href.startsWith('http')) return href;
    }
  }
  const first = asArray(linkVal)[0];
  return first && typeof first['@_href'] === 'string' ? first['@_href'] : '';
}

function makeShortId(url) {
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function extractCleanArticle(html, pageUrl, fallbackTitle, fallbackSummary) {
  try {
    const { document } = parseHTML(html);
    const reader = new Readability(document);
    const parsed = reader.parse();
    const title = (parsed?.title || fallbackTitle || '').replace(/\s+/g, ' ').trim();
    const maxWords = 420;

    let paragraphs = [];
    if (parsed?.content) {
      const contentDoc = parseHTML(parsed.content).document;
      const blocks = Array.from(contentDoc.querySelectorAll('p, li, blockquote'));
      let wordsCount = 0;
      for (const el of blocks) {
        const clean = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (clean.length < 40 || BOILERPLATE_RE.test(clean)) continue;
        const wc = clean.split(/\s+/).length;
        if (paragraphs.length >= 2 && wordsCount + wc > maxWords) break;
        paragraphs.push(clean);
        wordsCount += wc;
        if (wordsCount >= maxWords) break;
      }
    }

    if (paragraphs.length === 0 && parsed?.textContent) {
      const split = parsed.textContent.split(/\n+/);
      let wordsCount = 0;
      for (const line of split) {
        const clean = line.replace(/\s+/g, ' ').trim();
        if (clean.length < 40 || BOILERPLATE_RE.test(clean)) continue;
        const wc = clean.split(/\s+/).length;
        if (paragraphs.length >= 2 && wordsCount + wc > maxWords) break;
        paragraphs.push(clean);
        wordsCount += wc;
        if (wordsCount >= maxWords) break;
      }
    }

    if (paragraphs.length === 0) return null;
    const content = paragraphs.join('\n\n');
    const wordCount = content.split(/\s+/).filter(Boolean).length;
    const rawSummary = (parsed?.excerpt || fallbackSummary || paragraphs[0] || '').trim();
    const summary = rawSummary.length > 200 ? `${rawSummary.slice(0, 197).trimEnd()}…` : rawSummary;

    return {
      title: title || new URL(pageUrl).hostname,
      content,
      summary,
      wordCount,
    };
  } catch {
    return null;
  }
}

async function fetchText(url, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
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

async function fetchFeedItems(spec) {
  const xml = await fetchText(spec.url);
  if (!xml) return [];
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', trimValues: true });
  try {
    const doc = parser.parse(xml);
    const items = [];

    const rssItems = asArray(doc?.rss?.channel?.item);
    for (const item of rssItems.slice(0, spec.maxItems)) {
      const url = extractXmlText(item.link).trim();
      const title = cleanPlain(extractXmlText(item.title));
      if (!url || !title) continue;
      const rssBody = extractXmlText(item['content:encoded']) || extractXmlText(item.description);
      const summary = cleanPlain(extractXmlText(item.description)).slice(0, 200);
      const pub = extractXmlText(item.pubDate);
      items.push({
        title,
        sourceName: spec.sourceName,
        category: spec.category,
        url,
        publishedAt: pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : new Date().toISOString(),
        summary,
        rssBody,
      });
    }

    const atomEntries = asArray(doc?.feed?.entry);
    for (const entry of atomEntries.slice(0, spec.maxItems)) {
      const url = resolveAtomLink(entry.link).trim();
      const title = cleanPlain(extractXmlText(entry.title));
      if (!url || !title) continue;
      const rssBody = extractXmlText(entry.content) || extractXmlText(entry.summary);
      const summary = cleanPlain(extractXmlText(entry.summary) || rssBody).slice(0, 200);
      const pub = extractXmlText(entry.published) || extractXmlText(entry.updated);
      items.push({
        title,
        sourceName: spec.sourceName,
        category: spec.category,
        url,
        publishedAt: pub && !Number.isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : new Date().toISOString(),
        summary,
        rssBody,
      });
    }

    return items;
  } catch {
    return [];
  }
}

async function hydrateArticle(cand) {
  let extracted = null;
  const html = await fetchText(cand.url, 7000);
  if (html) {
    extracted = extractCleanArticle(html, cand.url, cand.title, cand.summary);
  }
  if ((!extracted || extracted.wordCount < 90) && cand.rssBody) {
    const wrapped = cand.rssBody.includes('<p') ? `<article>${cand.rssBody}</article>` : `<article><p>${cand.rssBody}</p></article>`;
    const fromRss = extractCleanArticle(wrapped, cand.url, cand.title, cand.summary);
    if (fromRss && fromRss.wordCount > (extracted?.wordCount || 0)) {
      extracted = fromRss;
    }
  }
  if (!extracted || extracted.wordCount < 60) {
    const plain = cleanPlain(cand.rssBody || cand.summary);
    const words = plain.split(/\s+/).filter(Boolean);
    if (words.length < 35) return null;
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
  return {
    id: makeShortId(cand.url),
    title: extracted.title,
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

function buildSeedFallbackArticles() {
  const today = getBeijingDateString();
  const isoNow = new Date().toISOString();
  const seeds = [
    {
      id: 'seed-guardian-energy',
      title: 'Grid Batteries Accelerate Clean Energy Transition Across Coastal Cities',
      sourceName: 'The Guardian',
      category: 'Science',
      url: 'https://www.theguardian.com/science',
      publishedAt: isoNow,
      summary: 'Utility-scale battery storage is stabilizing renewable grids and curbing peak fossil fuel reliance.',
      content:
        'As solar and wind installations expand rapidly across coastal metropolitan regions, engineers face a persistent challenge: matching intermittent generation with evening electricity demand. Recent deployments of utility-scale lithium-iron-phosphate battery parks are transforming how grid operators absorb surplus midday power without wasting clean capacity.\n\nInstead of firing up expensive gas peaker plants during sudden demand spikes, regional utilities now dispatch stored energy within milliseconds, stabilizing voltage across dense transit and residential corridors. Economists note that steep declines in battery manufacturing costs have turned energy storage from an experimental subsidy project into a pragmatic pillar of urban resilience.',
    },
    {
      id: 'seed-bbc-ai-research',
      title: 'Why Scientific Journals Are Demanding Transparent Data Logs Alongside AI Tools',
      sourceName: 'BBC News',
      category: 'Technology',
      url: 'https://www.bbc.com/news/technology',
      publishedAt: isoNow,
      summary: 'Publishers adopt pre-registration and raw dataset verification to protect scholarly credibility.',
      content:
        'Automated analysis software can scan thousands of laboratory records in seconds, uncovering subtle correlations that human researchers once spent months pursuing. Yet this surge in computational speed has prompted leading academic publishers to tighten standards around methodological transparency and independent verification.\n\nReview boards increasingly ask contributors to deposit raw experimental logs alongside finished manuscripts. Supporters argue that visible audit trails deter selective reporting and reinforce public trust, while helping young investigators distinguish genuine breakthroughs from statistical artifacts.',
    },
    {
      id: 'seed-conversation-reading',
      title: 'Deep Reading Habits Reshape Attention Spans in an Age of Endless Feeds',
      sourceName: 'The Conversation',
      category: 'Academic Essay',
      url: 'https://theconversation.com/global',
      publishedAt: isoNow,
      summary: 'Cognitive scientists examine how uninterrupted prose strengthens inference and long-term memory.',
      content:
        'Reading sustained, linear arguments demands a slower rhythm of attention than skimming rapid alerts on a glowing screen. Cognitive psychologists investigating comprehension patterns observe that learners who engage with long-form journalism retain nuanced causal connections far better than peers who constantly switch between short summaries.\n\nEncountering unfamiliar vocabulary inside coherent paragraphs allows the brain to anchor meaning through context, tone, and syntactic structure. Rather than abandoning digital devices altogether, educators recommend carving out distraction-free reading intervals where readers trace complete arguments from premise to conclusion.',
    },
    {
      id: 'seed-npr-cities',
      title: 'Cities Reclaim Former Highways as Shaded Waterfront Parks and Bike Corridors',
      sourceName: 'NPR',
      category: 'Culture & News',
      url: 'https://www.npr.org',
      publishedAt: isoNow,
      summary: 'Municipal planners convert aging elevated expressways into accessible civic greenways.',
      content:
        'For decades, towering concrete expressways severed urban neighborhoods from their historic riverfronts and coastlines. Today, municipal planners in dozens of mid-sized cities are dismantling obsolete viaducts to restore continuous pedestrian promenades, storm-absorbing wetlands, and shaded cycling lanes.\n\nLocal merchants initially worried that removing through-traffic would erode retail revenue, yet revived foot traffic and lower street temperatures have invigorated nearby cafés and community markets. Urban historians describe the shift as a long-overdue reconciliation between mobility efficiency and everyday livability.',
    },
    {
      id: 'seed-sciencedaily-sleep',
      title: 'Memory Consolidation Relies on Quiet Sleep Spindles After Intense Study',
      sourceName: 'ScienceDaily',
      category: 'Research',
      url: 'https://www.sciencedaily.com',
      publishedAt: isoNow,
      summary: 'Neuroscientists trace how brief bursts of overnight brain activity stabilize newly acquired vocabulary.',
      content:
        'Acquiring new vocabulary during intensive study sessions represents only the initial step toward durable recall. Using high-density electroencephalography, neuroscientists tracked learners mastering unfamiliar terms and observed synchronized bursts of neural oscillations—known as sleep spindles—transferring fragile hippocampal traces into stable cortical networks.\n\nParticipants who reviewed challenging words shortly before a full night of uninterrupted sleep demonstrated markedly stronger retention three days later than volunteers who crammed during prolonged morning sessions. The findings reinforce spaced repetition schedules that distribute retrieval practice across sleep cycles.',
    },
  ];

  return {
    generatedAt: isoNow,
    date: today,
    isSeedFallback: true,
    articles: seeds.map((s) => {
      const wc = s.content.split(/\s+/).filter(Boolean).length;
      return {
        ...s,
        wordCount: wc,
        readingMinutes: Math.max(1, Math.round(wc / 140)),
      };
    }),
  };
}

async function main() {
  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  console.log('Fetching paywall-free daily English RSS feeds...');

  const batches = await Promise.all(FEEDS.map((spec) => fetchFeedItems(spec)));
  const seen = new Set();
  const candidates = [];
  for (const batch of batches) {
    for (const item of batch) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      candidates.push(item);
    }
  }

  const hydrated = await Promise.all(candidates.slice(0, 20).map((c) => hydrateArticle(c)));
  const articles = hydrated.filter(Boolean).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  if (articles.length > 0) {
    const payload = {
      generatedAt: new Date().toISOString(),
      date: getBeijingDateString(),
      articles,
    };
    await fs.writeFile(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`Saved ${articles.length} live daily news articles to public/data/daily-news.json`);
    return;
  }

  // Keep existing live snapshot if offline
  try {
    const existingRaw = await fs.readFile(OUT_FILE, 'utf8');
    const existing = JSON.parse(existingRaw);
    if (existing?.articles?.length > 0 && !existing.isSeedFallback) {
      console.log(`Offline / blocked: keeping existing ${existing.articles.length} live articles.`);
      return;
    }
  } catch {
    // No existing file yet
  }

  const fallback = buildSeedFallbackArticles();
  await fs.writeFile(OUT_FILE, JSON.stringify(fallback, null, 2), 'utf8');
  console.log(`Network unavailable: wrote ${fallback.articles.length} seed fallback articles to public/data/daily-news.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
