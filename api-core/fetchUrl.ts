import { extractArticleFromHtml } from './readabilityExtract';
import { assertSafePublicUrl } from './urlSafety';

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

export interface FetchedUrlArticle {
  title: string;
  content: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  wordCount: number;
  readingMinutes: number;
}

export async function fetchAndExtractUrl(rawUrl: string): Promise<FetchedUrlArticle> {
  let currentUrl = assertSafePublicUrl(rawUrl).toString();
  let finalResponse: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; LexiContextReader/1.0)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        },
        signal: controller.signal,
      });
    } catch {
      clearTimeout(timer);
      throw new Error('请求目标网页超时或无法连接，请检查链接是否可公开访问。');
    }
    clearTimeout(timer);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('目标网页重定向地址缺失。');
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = assertSafePublicUrl(nextUrl).toString();
      continue;
    }

    finalResponse = res;
    break;
  }

  if (!finalResponse) {
    throw new Error('网页重定向次数过多，已停止抓取。');
  }
  if (!finalResponse.ok) {
    throw new Error(`目标网页返回 HTTP ${finalResponse.status}，可能存在反爬限制或付费墙，可改用手动粘贴正文。`);
  }

  const contentType = (finalResponse.headers.get('content-type') || '').toLowerCase();
  const isHtml = contentType.includes('text/html') || contentType.includes('application/xhtml+xml') || contentType === '';
  const isPlain = contentType.includes('text/plain');
  if (!isHtml && !isPlain) {
    throw new Error(`不支持该资源格式（${contentType}），请粘贴英文网页文章链接。`);
  }

  const rawText = await finalResponse.text();
  if (rawText.length > MAX_HTML_BYTES) {
    throw new Error('目标网页体积过大（超过 2MB），请直接复制段落文本粘贴。');
  }

  const hostname = new URL(currentUrl).hostname.replace(/^www\./i, '');

  if (isPlain) {
    const paragraphs = rawText
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length > 20)
      .slice(0, 20);
    const content = paragraphs.join('\n\n');
    const wordCount = content.split(/\s+/).filter(Boolean).length;
    if (wordCount < 25) {
      throw new Error('未能从该文本链接读取到足够长的英文内容。');
    }
    return {
      title: hostname,
      content,
      summary: paragraphs[0]?.slice(0, 180) || '',
      sourceName: hostname,
      sourceUrl: currentUrl,
      wordCount,
      readingMinutes: Math.max(1, Math.round(wordCount / 150)),
    };
  }

  const extracted = extractArticleFromHtml(rawText, currentUrl, { maxWords: 1400 });
  if (!extracted || extracted.wordCount < 35) {
    throw new Error('未能从此网页提取出清晰的英文正文（可能是动态 JS 页面或受版权墙保护），建议直接复制文章段落粘贴。');
  }

  return {
    title: extracted.title,
    content: extracted.content,
    summary: extracted.summary,
    sourceName: extracted.siteName || hostname,
    sourceUrl: currentUrl,
    wordCount: extracted.wordCount,
    readingMinutes: Math.max(1, Math.round(extracted.wordCount / 150)),
  };
}
