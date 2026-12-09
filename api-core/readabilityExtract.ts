import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

export interface ExtractedArticle {
  title: string;
  content: string;
  summary: string;
  wordCount: number;
  siteName?: string;
}

const BOILERPLATE_PATTERNS = [
  /^(subscribe|sign up|log in|register|read more|related stories|advertisement|sponsored|share this|follow us|cookie policy)/i,
  /^(get the app|listen now|newsletter|copyright|all rights reserved)/i,
];

function stripHtmlTags(raw: string): string {
  return raw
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

function cleanParagraphs(rawParagraphs: string[], maxWords: number): string[] {
  const kept: string[] = [];
  let totalWords = 0;

  for (const raw of rawParagraphs) {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (clean.length < 40) continue;
    if (BOILERPLATE_PATTERNS.some((re) => re.test(clean))) continue;

    const words = clean.split(/\s+/).length;
    if (kept.length >= 2 && totalWords + words > maxWords) {
      break;
    }
    kept.push(clean);
    totalWords += words;
    if (totalWords >= maxWords) break;
  }

  return kept;
}

export function extractArticleFromHtml(
  html: string,
  pageUrl: string,
  options: { maxWords?: number; fallbackTitle?: string; fallbackSummary?: string } = {}
): ExtractedArticle | null {
  const maxWords = options.maxWords ?? 900;
  try {
    const { document } = parseHTML(html);
    const reader = new Readability(document as unknown as Document);
    const parsed = reader.parse();

    const title = (parsed?.title || options.fallbackTitle || '').replace(/\s+/g, ' ').trim();
    let paragraphs: string[] = [];

    if (parsed?.content) {
      const contentDoc = parseHTML(parsed.content).document;
      const blocks = Array.from(contentDoc.querySelectorAll('p, li, blockquote'));
      const rawBlocks = blocks
        .map((el) => (el.textContent || '').trim())
        .filter(Boolean);
      paragraphs = cleanParagraphs(rawBlocks, maxWords);
    }

    if (paragraphs.length === 0 && parsed?.textContent) {
      const split = parsed.textContent.split(/\n+/).filter(Boolean);
      paragraphs = cleanParagraphs(split, maxWords);
    }

    if (paragraphs.length === 0) {
      return null;
    }

    const content = paragraphs.join('\n\n');
    const wordCount = content.split(/\s+/).filter(Boolean).length;
    const summaryRaw = (parsed?.excerpt || options.fallbackSummary || paragraphs[0] || '').trim();
    const summary = summaryRaw.length > 200 ? `${summaryRaw.slice(0, 197).trimEnd()}…` : summaryRaw;

    return {
      title: title || new URL(pageUrl).hostname,
      content,
      summary,
      wordCount,
      siteName: parsed?.siteName || undefined,
    };
  } catch {
    const plain = stripHtmlTags(html);
    if (plain.length < 100) return null;
    const trimmed = plain.split(/\s+/).slice(0, maxWords).join(' ');
    return {
      title: options.fallbackTitle || new URL(pageUrl).hostname,
      content: trimmed,
      summary: trimmed.slice(0, 180) + '…',
      wordCount: trimmed.split(/\s+/).length,
    };
  }
}

export function cleanPlainSnippet(rawHtmlOrText: string): string {
  return stripHtmlTags(rawHtmlOrText);
}
