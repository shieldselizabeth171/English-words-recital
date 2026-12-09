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

export const DEFAULT_CF_AI_MODEL = '@cf/zai-org/glm-4.7-flash';

export function hasExternalLlmConfigured(env: ServerEnv): boolean {
  return Boolean((env.LLM_API_KEY || '').trim());
}

export function hasWorkersAiConfigured(env: ServerEnv): boolean {
  return Boolean(env.AI && typeof env.AI.run === 'function');
}

export function isServerAiConfigured(env: ServerEnv): boolean {
  return hasExternalLlmConfigured(env) || hasWorkersAiConfigured(env);
}

export function resolveServerAiProvider(
  env: ServerEnv
): 'custom-llm' | 'cloudflare-workers-ai' | 'none' {
  if (hasExternalLlmConfigured(env)) return 'custom-llm';
  if (hasWorkersAiConfigured(env)) return 'cloudflare-workers-ai';
  return 'none';
}

function isNativeGemini(baseUrl: string, apiKey: string): boolean {
  const u = baseUrl.trim().toLowerCase();
  const k = apiKey.trim();
  if (u.includes('generativelanguage.googleapis.com')) return true;
  if (!u && (k.startsWith('AQ.') || k.startsWith('AIza'))) return true;
  return false;
}

function extractWorkersAiText(result: unknown): string {
  if (result == null) return '';
  if (typeof result === 'string') return result.trim();
  if (typeof result !== 'object') return '';

  const rec = result as Record<string, unknown>;
  const choices = Array.isArray(rec.choices) ? rec.choices : null;
  const firstChoice = choices?.[0] as Record<string, unknown> | undefined;
  const message = (firstChoice?.message || firstChoice?.delta) as
    | Record<string, unknown>
    | undefined;
  if (message) {
    if (typeof message.content === 'string') return message.content.trim();
    if (message.content && typeof message.content === 'object') {
      return JSON.stringify(message.content);
    }
  }

  if (typeof rec.response === 'string') return rec.response.trim();
  if (rec.response && typeof rec.response === 'object') {
    return JSON.stringify(rec.response);
  }

  if (typeof rec.result === 'string') return rec.result.trim();
  if (rec.result && typeof rec.result === 'object') {
    const inner = rec.result as Record<string, unknown>;
    if (typeof inner.response === 'string') return inner.response.trim();
    if (inner.response && typeof inner.response === 'object') {
      return JSON.stringify(inner.response);
    }
    if (typeof inner.title === 'string' || typeof inner.content === 'string') {
      return JSON.stringify(inner);
    }
  }

  if (typeof rec.title === 'string' || typeof rec.content === 'string') {
    return JSON.stringify(rec);
  }

  return '';
}

function mapWorkersAiError(err: unknown): Error {
  const rec = err && typeof err === 'object' ? (err as Record<string, unknown>) : {};
  const status = rec.status ?? rec.statusCode ?? '';
  const code = rec.code ?? rec.internalCode ?? '';
  const rawMessage = err instanceof Error ? err.message : String(rec.message || err || '');
  const blob = `${status} ${code} ${rawMessage}`;

  if (/3036|daily free allocation|10,000 neurons|10000 neurons|Account limited/i.test(blob)) {
    return new Error(
      'Cloudflare Workers AI 今日免费公共额度（10,000 Neurons/天，北京时间 08:00 恢复）已用完，可在「设置同步」填写个人免费 Gemini API Key 继续生成。'
    );
  }
  if (/3040|capacity temporarily exceeded|Out of capacity/i.test(blob)) {
    return new Error('Cloudflare Workers AI 当前请求繁忙，请稍后重试。');
  }
  if (/3007|3008|\btimeout\b|timed out/i.test(blob)) {
    return new Error('Cloudflare Workers AI 生成超时，请稍后再试。');
  }
  if (/5035|Workers Paid|requires a paid/i.test(blob)) {
    return new Error(
      '当前配置的 Workers AI 模型需要付费账单，建议使用免费模型 @cf/zai-org/glm-4.7-flash。'
    );
  }

  return new Error(`Cloudflare Workers AI 调用失败：${rawMessage.slice(0, 140) || '未知错误'}`);
}

async function callWorkersAi(
  env: ServerEnv,
  systemPrompt: string,
  userPrompt: string,
  temperature: number
): Promise<string> {
  if (!hasWorkersAiConfigured(env)) {
    throw new Error('未检测到 Cloudflare Workers AI 绑定。');
  }
  const model = (env.CF_AI_MODEL || DEFAULT_CF_AI_MODEL).trim();
  let result: unknown;
  try {
    result = await env.AI!.run(model, {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature,
      max_tokens: 1400,
      max_completion_tokens: 1400,
      response_format: { type: 'json_object' },
      chat_template_kwargs: { enable_thinking: false },
      reasoning_effort: null,
    });
  } catch (err) {
    throw mapWorkersAiError(err);
  }

  if (result && typeof result === 'object') {
    const rec = result as Record<string, unknown>;
    if (rec.error) {
      throw mapWorkersAiError(typeof rec.error === 'string' ? { message: rec.error } : rec.error);
    }
    if (rec.errors) {
      throw mapWorkersAiError({ message: 'Workers AI model error' });
    }
  }

  const text = extractWorkersAiText(result);
  if (!text) {
    throw new Error('Cloudflare Workers AI 返回了空内容，请稍后再试。');
  }
  return text;
}

async function callServerLlm(
  env: ServerEnv,
  systemPrompt: string,
  userPrompt: string,
  temperature: number
): Promise<string> {
  if (!hasExternalLlmConfigured(env)) {
    if (hasWorkersAiConfigured(env)) {
      return callWorkersAi(env, systemPrompt, userPrompt, temperature);
    }
    throw new Error('服务端尚未配置公共 AI 模型。');
  }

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
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  let title = fallbackTitle;
  let content = cleaned;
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
      // keep cleaned text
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
  if (!isServerAiConfigured(env)) {
    return {
      status: 503,
      body: {
        error:
          '云端尚未绑定 Cloudflare Workers AI 且未配置公共 LLM_API_KEY，请在「设置同步」填写个人 API Key 或检查 wrangler.toml [ai] 绑定。',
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
