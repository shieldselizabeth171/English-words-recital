import { consumeQuota } from './rateLimit';
import type { ServerEnv, ServerQuotaInfo } from './types';

export interface GeneratePassageApiBody {
  targetWords: string[];
  topic?: string;
  style?: 'editorial' | 'story' | 'science' | 'news-adapt';
  newsContext?: {
    title: string;
    sourceName: string;
    summary: string;
    url?: string;
  };
}

export interface GeneratePassageApiResult {
  status: number;
  body: Record<string, unknown>;
  token?: string;
  setCookieHeader?: string;
}

const STYLE_DIRECTIVES: Record<string, string> = {
  editorial:
    'Write in the style of The Economist or a thoughtful analytical essay—clear thesis, balanced nuance, concrete examples.',
  story:
    'Write an engaging short narrative with vivid scenes, characters, and memorable context.',
  science:
    'Write a clear science/technology explainer in the style of Nature News or Scientific American.',
  'news-adapt':
    'Adapt the provided real-world news story faithfully into a cohesive reading passage that preserves its factual storyline while naturally weaving in every target word.',
};

function isNativeGemini(baseUrl: string, apiKey: string): boolean {
  const u = baseUrl.trim().toLowerCase();
  const k = apiKey.trim();
  if (u.includes('generativelanguage.googleapis.com')) return true;
  if (!u && (k.startsWith('AQ.') || k.startsWith('AIza'))) return true;
  return false;
}

async function callServerLlm(
  env: ServerEnv,
  systemPrompt: string,
  userPrompt: string,
  temperature: number
): Promise<string> {
  const apiKey = (env.LLM_API_KEY || '').trim();
  const baseUrl = (env.LLM_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').trim().replace(/\/+$/, '');
  const model = (env.LLM_MODEL || 'gemini-3.5-flash-lite').trim();

  if (isNativeGemini(baseUrl, apiKey)) {
    const geminiRoot = baseUrl.replace(/\/openai$/i, '');
    const normalizedModel = model.replace(/^models\//i, '');
    const endpoint = `${geminiRoot}/models/${encodeURIComponent(normalizedModel)}:generateContent`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`上游 Gemini API 错误（HTTP ${res.status}）：${errText.slice(0, 140)}`);
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p: { text?: string }) => p.text || '').join('').trim()
      : '';
    if (!text) throw new Error('Gemini 返回了空内容。');
    return text;
  }

  const openaiRoot = baseUrl || 'https://api.openai.com/v1';
  const res = await fetch(`${openaiRoot}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`上游模型接口错误（HTTP ${res.status}）：${errText.slice(0, 140)}`);
  }
  const data = await res.json();
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('模型返回了空内容。');
  return text;
}

function parseLlmJson(raw: string, fallbackTitle: string): { title: string; content: string; prompt: string } {
  const match = raw.match(/\{[\s\S]*\}/);
  let title = fallbackTitle;
  let content = raw.trim();
  let prompt = 'What is the central claim of this passage and how might a skeptic respond?';

  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      if (typeof parsed.title === 'string' && parsed.title.trim()) title = parsed.title.trim();
      if (typeof parsed.content === 'string' && parsed.content.trim()) {
        content = parsed.content.replace(/\*\*/g, '').trim();
      }
      if (typeof parsed.prompt === 'string' && parsed.prompt.trim()) prompt = parsed.prompt.trim();
    } catch {
      // keep raw text
    }
  }
  return { title, content, prompt };
}

/**
 * Lightweight suffix-aware target word coverage verifier for stateless serverless runtime.
 */
export function verifyServerWordCoverage(
  content: string,
  targetWords: string[]
): { coveredWords: string[]; missingWords: string[] } {
  const tokens = (content.toLowerCase().match(/[a-z]+(?:[-'][a-z]+)*/g) || []);
  const tokenSet = new Set(tokens);
  const stemSet = new Set<string>(tokens);

  for (const t of tokens) {
    if (t.endsWith('ies') && t.length > 4) stemSet.add(t.slice(0, -3) + 'y');
    if (t.endsWith('es') && t.length > 3) {
      stemSet.add(t.slice(0, -2));
      stemSet.add(t.slice(0, -1));
    }
    if (t.endsWith('s') && !t.endsWith('ss') && t.length > 3) stemSet.add(t.slice(0, -1));
    if (t.endsWith('ied') && t.length > 4) stemSet.add(t.slice(0, -3) + 'y');
    if (t.endsWith('ed') && t.length > 4) {
      stemSet.add(t.slice(0, -2));
      stemSet.add(t.slice(0, -1));
    }
    if (t.endsWith('ing') && t.length > 5) {
      stemSet.add(t.slice(0, -3));
      stemSet.add(t.slice(0, -3) + 'e');
    }
    if (t.endsWith('ly') && t.length > 4) stemSet.add(t.slice(0, -2));
  }

  const coveredWords: string[] = [];
  const missingWords: string[] = [];

  for (const w of targetWords) {
    const hit =
      tokenSet.has(w) ||
      stemSet.has(w) ||
      (w.endsWith('e') && stemSet.has(w.slice(0, -1))) ||
      (w.endsWith('y') && stemSet.has(w.slice(0, -1) + 'ies'));
    if (hit) coveredWords.push(w);
    else missingWords.push(w);
  }

  return { coveredWords, missingWords };
}

export async function handleGeneratePassage(
  req: Request,
  env: ServerEnv
): Promise<GeneratePassageApiResult> {
  if (!(env.LLM_API_KEY || '').trim()) {
    return {
      status: 503,
      body: {
        error: '站长尚未在云函数环境变量配置公共 LLM_API_KEY，请在「设置同步」填写个人 API Key 或联系站长配置。',
      },
    };
  }

  let payload: GeneratePassageApiBody;
  try {
    payload = (await req.json()) as GeneratePassageApiBody;
  } catch {
    return { status: 400, body: { error: '请求体 JSON 格式无效。' } };
  }

  const rawWords = Array.isArray(payload?.targetWords) ? payload.targetWords : [];
  const cleanWords = Array.from(
    new Set(
      rawWords
        .map((w) => String(w || '').trim().toLowerCase())
        .filter((w) => /^[a-z][a-z\-']{0,31}$/.test(w))
    )
  ).slice(0, 12);

  if (cleanWords.length === 0) {
    return { status: 400, body: { error: '请提供 1–12 个有效英文目标单词。' } };
  }

  const quotaCheck = await consumeQuota(req, env);
  if (!quotaCheck.allowed) {
    return {
      status: 429,
      body: {
        error: `今日免费公共 AI 额度（${quotaCheck.quota.limit} 篇/天）已用完，请明日再试或填写自己的免费 Gemini API Key。`,
        quota: quotaCheck.quota,
        quotaToken: quotaCheck.token,
      },
      token: quotaCheck.token,
      setCookieHeader: quotaCheck.setCookieHeader,
    };
  }

  const style = payload.style && STYLE_DIRECTIVES[payload.style] ? payload.style : 'editorial';
  const topic = String(payload.topic || 'Contemporary Society & Ideas').slice(0, 120);
  const newsCtx = payload.newsContext;

  const systemPrompt =
    'You are an experienced English editor and comprehensible-input curriculum designer. ' +
    'Write engaging, completely natural English passages (2-3 crisp paragraphs, 180-250 words total, target vocabulary density around 4%-5%). ' +
    'NEVER bold or highlight words with markdown asterisks. ' +
    'Return strict JSON with keys: "title" (string), "content" (string), and "prompt" (1 English reflection question).';

  const newsBlock = newsCtx?.title
    ? `\nSource News Headline: ${String(newsCtx.title).slice(0, 180)} (${String(newsCtx.sourceName || 'News').slice(0, 60)})\nNews Summary: ${String(newsCtx.summary || '').slice(0, 500)}\nAdapt the real news storyline accurately while weaving in all target words.`
    : '';

  const userPrompt =
    `Style Directive: ${STYLE_DIRECTIVES[style]}\n` +
    `Topic: ${topic}${newsBlock}\n` +
    `MANDATORY Target Words (must include ALL ${cleanWords.length} naturally in exact base form or natural grammatical inflection): ${cleanWords.join(', ')}.\n` +
    `Output ONLY valid JSON.`;

  const rawText = await callServerLlm(env, systemPrompt, userPrompt, 0.7);
  let { title, content, prompt } = parseLlmJson(rawText, `${topic} · 专属精读`);
  let coverage = verifyServerWordCoverage(content, cleanWords);

  // Automatic 1-pass repair without consuming extra visitor quota
  if (coverage.missingWords.length > 0 && coverage.missingWords.length < cleanWords.length) {
    try {
      const repairPrompt =
        `Your draft omitted these required words: ${coverage.missingWords.join(', ')}.\n` +
        `Revise the passage smoothly so ALL ${cleanWords.length} words (${cleanWords.join(', ')}) appear naturally while preserving length (180-260 words, no markdown bold).\n\n` +
        `Previous Title: ${title}\nPrevious Content:\n${content}\n\n` +
        `Output ONLY valid JSON with keys: "title", "content", "prompt".`;
      const repairedRaw = await callServerLlm(env, systemPrompt, repairPrompt, 0.5);
      const repaired = parseLlmJson(repairedRaw, title);
      const repairedCov = verifyServerWordCoverage(repaired.content, cleanWords);
      if (repairedCov.coveredWords.length >= coverage.coveredWords.length) {
        title = repaired.title;
        content = repaired.content;
        prompt = repaired.prompt || prompt;
        coverage = repairedCov;
      }
    } catch {
      // Keep first draft cleanly if repair fails
    }
  }

  const quota: ServerQuotaInfo = quotaCheck.quota;
  return {
    status: 200,
    body: {
      title,
      content,
      prompt,
      coveredWords: coverage.coveredWords,
      missingWords: coverage.missingWords,
      quota,
      quotaToken: quotaCheck.token,
    },
    token: quotaCheck.token,
    setCookieHeader: quotaCheck.setCookieHeader,
  };
}
