import type {
  CompactDictMap,
  LemmaMap,
  PassageItem,
  PassageStyleKind,
  PublicQuotaInfo,
  UserSettings,
} from '../types/vocab';
import { verifyPassageWordCoverage } from './dailyReadingEngine';

export interface GeneratePassageParams {
  targetWords: string[];
  topic: string;
  settings: UserSettings;
  style?: PassageStyleKind;
  newsContext?: {
    title: string;
    sourceName: string;
    summary: string;
    url?: string;
  };
  dailyDate?: string;
  partIndex?: number;
  chunkSignature?: string;
  reuseId?: string;
  lemmaMap?: LemmaMap;
  dictCore?: CompactDictMap;
  bookWordSet?: Set<string>;
}

export interface GeneratePassageResult {
  passage: PassageItem;
  quota?: PublicQuotaInfo;
}

export interface CloudHealthResult {
  ok: boolean;
  aiConfigured: boolean;
  dailyLimit: number;
  quota?: PublicQuotaInfo;
}

export interface LlmCallParams {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

export const PASSAGE_STYLES: Record<
  PassageStyleKind,
  { label: string; shortLabel: string; promptDirective: string }
> = {
  editorial: {
    label: '外刊思辨评论',
    shortLabel: '外刊评论',
    promptDirective:
      'Write in the style of The Economist or a thoughtful analytical essay—clear thesis, balanced nuance, concrete examples.',
  },
  story: {
    label: '沉浸叙事故事',
    shortLabel: '叙事故事',
    promptDirective:
      'Write an engaging short literary narrative with vivid scenes, characters, dialogue or inner reflection so each word carries memorable context.',
  },
  science: {
    label: '前沿科技与科普',
    shortLabel: '科技科普',
    promptDirective:
      'Write an accessible science/technology explainer in the style of Nature News or Scientific American, grounding concepts clearly.',
  },
  'news-adapt': {
    label: '热点新闻植词改写',
    shortLabel: '新闻植词',
    promptDirective:
      'Adapt the provided real-world news story faithfully into a cohesive reading passage that preserves its factual storyline while weaving in every target vocabulary word.',
  },
};

const QUOTA_TOKEN_STORAGE_KEY = 'lexicontext_public_quota_token_v1';

export function readStoredQuotaToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(QUOTA_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function writeStoredQuotaToken(token: string): void {
  if (typeof window === 'undefined' || !token) return;
  try {
    window.localStorage.setItem(QUOTA_TOKEN_STORAGE_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function isSameOriginCloudAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  // GitHub Pages only serves static files, never serverless /api/* endpoints
  return !host.endsWith('github.io');
}

export function resolveCloudApiBase(
  settings: Pick<UserSettings, 'cloudApiBaseUrl'>
): string {
  const custom = (settings.cloudApiBaseUrl || '').trim().replace(/\/+$/, '');
  if (custom) return custom;
  const envDefault = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envDefault) return envDefault;
  return '';
}

export function hasCloudEndpointConfigured(
  settings: Pick<UserSettings, 'cloudApiBaseUrl'>
): boolean {
  return Boolean(resolveCloudApiBase(settings) || isSameOriginCloudAvailable());
}

/**
 * Probe whether the configured cloud API (same-origin Vercel or external Vercel/Worker URL)
 * is reachable and has a station LLM key configured.
 */
export async function probeCloudApiHealth(
  settings: Pick<UserSettings, 'cloudApiBaseUrl'>
): Promise<CloudHealthResult | null> {
  if (!hasCloudEndpointConfigured(settings)) {
    return null;
  }

  const base = resolveCloudApiBase(settings);
  const token = readStoredQuotaToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(`${base}/api/health`, {
      method: 'GET',
      credentials: 'include',
      headers: token ? { 'X-LexiContext-Quota-Token': token } : undefined,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<CloudHealthResult>;
    return {
      ok: Boolean(data.ok),
      aiConfigured: Boolean(data.aiConfigured),
      dailyLimit: Number(data.dailyLimit) || 5,
      quota: data.quota,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Detect whether the configured endpoint/key should use the native Google Gemini REST API
 * (`x-goog-api-key` header) instead of OpenAI-compatible `Authorization: Bearer`.
 * Crucial because Google's new `AQ.` Gemini API keys require native `x-goog-api-key` auth.
 */
export function isNativeGeminiTarget(baseUrl: string, apiKey: string): boolean {
  const url = baseUrl.trim().toLowerCase();
  const key = apiKey.trim();
  if (url.includes('generativelanguage.googleapis.com')) return true;
  if (!url && (key.startsWith('AQ.') || key.startsWith('AIza'))) return true;
  return false;
}

/**
 * Unified browser-side LLM caller supporting:
 * 1. Native Google Gemini Developer API (works with new `AQ.` Auth keys & `AIza` keys via `x-goog-api-key`)
 * 2. OpenAI-compatible `/chat/completions` endpoints (DeepSeek, OpenAI, custom proxies)
 */
export async function callLlmText({
  baseUrl,
  apiKey,
  model,
  systemPrompt,
  userPrompt,
  temperature = 0.7,
  maxTokens,
}: LlmCallParams): Promise<string> {
  const cleanKey = apiKey.trim();
  const cleanModel = model.trim() || 'gemini-3.5-flash-lite';
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');

  if (!cleanKey) {
    throw new Error('请先填写你的 API Key。');
  }

  if (isNativeGeminiTarget(cleanBase, cleanKey)) {
    const geminiRoot = (cleanBase || 'https://generativelanguage.googleapis.com/v1beta')
      .replace(/\/openai$/i, '');
    const normalizedModel = cleanModel.replace(/^models\//i, '');
    const endpoint = `${geminiRoot}/models/${encodeURIComponent(normalizedModel)}:generateContent`;

    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature,
        ...(maxTokens ? { maxOutputTokens: maxTokens } : {}),
      },
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cleanKey,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(
        `Gemini 接口返回 HTTP ${res.status}：${errText.slice(0, 180) || '请检查 API Key 或模型名称'}`
      );
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p: { text?: string }) => p.text || '').join('').trim()
      : '';
    if (!text) {
      throw new Error('Gemini 未返回有效文本内容。');
    }
    return text;
  }

  const openaiBase = cleanBase || 'https://api.openai.com/v1';
  const res = await fetch(`${openaiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cleanKey}`,
    },
    body: JSON.stringify({
      model: cleanModel,
      temperature,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `大模型接口返回 HTTP ${res.status}：${errText.slice(0, 180) || '请检查 API Base URL、Key 或模型名称'}`
    );
  }

  const data = await res.json();
  const rawContent: string = data?.choices?.[0]?.message?.content || '';
  if (!rawContent) {
    throw new Error('模型未返回有效文本内容。');
  }
  return rawContent;
}

/**
 * Fetch available text-generation models from the configured endpoint.
 */
export async function fetchAvailableModels(baseUrl: string, apiKey: string): Promise<string[]> {
  const cleanKey = apiKey.trim();
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  if (!cleanKey) {
    throw new Error('请先填写 API Key。');
  }

  if (isNativeGeminiTarget(cleanBase, cleanKey)) {
    const geminiRoot = (cleanBase || 'https://generativelanguage.googleapis.com/v1beta')
      .replace(/\/openai$/i, '');
    const res = await fetch(`${geminiRoot}/models`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': cleanKey,
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`拉取模型失败 HTTP ${res.status}：${errText.slice(0, 160) || '请检查 API Key'}`);
    }
    const data = await res.json();
    const list: { name?: string; supportedGenerationMethods?: string[] }[] = Array.isArray(data?.models)
      ? data.models
      : [];

    const filtered = list
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//i, '').trim())
      .filter(
        (id) =>
          Boolean(id) &&
          /^(gemini|gemma)/i.test(id) &&
          !/(embedding|imagen|veo|lyria|tts|image|audio|aqa)/i.test(id)
      );

    const priority = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'];
    filtered.sort((a, b) => {
      const pa = priority.indexOf(a);
      const pb = priority.indexOf(b);
      if (pa !== -1 || pb !== -1) {
        if (pa === -1) return 1;
        if (pb === -1) return -1;
        return pa - pb;
      }
      return a.localeCompare(b);
    });
    return filtered.slice(0, 20);
  }

  const openaiBase = cleanBase || 'https://api.openai.com/v1';
  const res = await fetch(`${openaiBase}/models`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cleanKey}`,
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`拉取模型失败 HTTP ${res.status}：${errText.slice(0, 160) || '请检查接口或 API Key'}`);
  }
  const data = await res.json();
  const rows: { id?: string }[] = Array.isArray(data?.data) ? data.data : [];
  return rows
    .map((m) => String(m.id || '').trim())
    .filter(Boolean)
    .slice(0, 20);
}

function parsePassageJson(
  rawContent: string,
  fallbackTitle: string
): { title: string; content: string; prompt: string } {
  const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
  let title = fallbackTitle;
  let content = rawContent.trim();
  let prompt = 'What is the strongest takeaway or counterargument from this passage?';

  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (typeof parsed.title === 'string' && parsed.title.trim()) title = parsed.title.trim();
      if (typeof parsed.content === 'string' && parsed.content.trim()) {
        content = parsed.content.replace(/\*\*/g, '').trim();
      }
      if (typeof parsed.prompt === 'string' && parsed.prompt.trim()) prompt = parsed.prompt.trim();
    } catch {
      // keep raw text fallback
    }
  }

  return { title, content, prompt };
}

/**
 * Generate a cohesive English reading passage weaving in the learner's target vocabulary words.
 * Supports:
 * 1) Direct BYOK LLM calls when user configured their own API key (unlimited), OR
 * 2) Serverless public API endpoint (/api/generate-passage) with daily per-visitor quota.
 * Automatically verifies target word coverage and performs 1 repair pass if any word was missed.
 */
export async function generateContextPassage({
  targetWords,
  topic,
  settings,
  style = settings.preferredPassageStyle || 'editorial',
  newsContext,
  dailyDate,
  partIndex,
  chunkSignature,
  reuseId,
  lemmaMap = {},
  dictCore = {},
  bookWordSet = new Set(),
}: GeneratePassageParams): Promise<GeneratePassageResult> {
  const words = Array.from(
    new Set(targetWords.map((w) => w.trim().toLowerCase()).filter(Boolean))
  ).slice(0, 12);

  if (words.length === 0) {
    throw new Error('当前没有可用于生成短文的待背词，请先选择词书或收藏重点词。');
  }

  const effectiveStyle: PassageStyleKind = newsContext ? 'news-adapt' : style;
  const apiKey = settings.llmApiKey.trim();

  // Path B: Public cloud API when no personal BYOK key is set
  if (!apiKey) {
    if (!hasCloudEndpointConfigured(settings)) {
      throw new Error(
        '尚未连接云端公共 AI 服务，且未填写个人 API Key。你可以在「设置同步」填入自建 Vercel/Worker 地址或免费 Gemini Key，或先切换到「每日真实外刊」阅读。'
      );
    }

    const base = resolveCloudApiBase(settings);
    const quotaToken = readStoredQuotaToken();
    const res = await fetch(`${base}/api/generate-passage`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(quotaToken ? { 'X-LexiContext-Quota-Token': quotaToken } : {}),
      },
      body: JSON.stringify({
        targetWords: words,
        topic,
        style: effectiveStyle,
        newsContext,
      }),
    });

    const headerToken = res.headers.get('X-LexiContext-Quota-Token');
    const data = await res.json().catch(() => ({}));
    if (headerToken) writeStoredQuotaToken(headerToken);
    if (typeof data?.quotaToken === 'string' && data.quotaToken) {
      writeStoredQuotaToken(data.quotaToken);
    }

    if (!res.ok) {
      if (res.status === 429) {
        const limit = data?.quota?.limit || 5;
        throw new Error(
          `今日免费公共 AI 额度（${limit} 篇/天）已用完。你可以切换「每日真实外刊」继续语境阅读，或在「设置同步」填写自己的免费 Gemini Key 无限制使用。`
        );
      }
      throw new Error(
        typeof data?.error === 'string' && data.error
          ? data.error
          : `云端 AI 生成失败（HTTP ${res.status}）`
      );
    }

    const content = String(data.content || '').replace(/\*\*/g, '').trim();
    const coverage = verifyPassageWordCoverage(content, words, lemmaMap, dictCore, bookWordSet);

    const passage: PassageItem = {
      id: reuseId || (chunkSignature ? `daily-${partIndex ?? 0}-${Date.now()}` : `ai-${Date.now()}`),
      title: String(data.title || `${topic} · 今日语境精读`).trim(),
      topic: newsContext ? newsContext.sourceName : topic,
      difficulty: `${PASSAGE_STYLES[effectiveStyle].shortLabel} · ${coverage.coveredWords.length}/${words.length} 词`,
      readingMinutes: Math.max(1, Math.round((coverage.wordCount || 200) / 140)),
      prompt: typeof data.prompt === 'string' ? data.prompt : undefined,
      content,
      source: 'ai',
      targetWords: words,
      coveredWords: coverage.coveredWords,
      missingWords: coverage.missingWords,
      dailyDate,
      partIndex,
      chunkSignature,
      style: effectiveStyle,
      sourceName: newsContext?.sourceName,
      sourceUrl: newsContext?.url,
      createdAt: new Date().toISOString(),
    };

    return {
      passage,
      quota: data.quota,
    };
  }

  // Path A: Direct BYOK LLM call
  const baseUrl = (settings.llmBaseUrl || 'https://generativelanguage.googleapis.com/v1beta').trim();
  const model = (settings.llmModel || 'gemini-3.5-flash-lite').trim();
  const styleDirective = PASSAGE_STYLES[effectiveStyle].promptDirective;

  const systemPrompt =
    'You are an experienced English editor and comprehensible-input curriculum designer. ' +
    'Write engaging, completely natural English passages (2-3 crisp paragraphs, 180-250 words total, target vocabulary density around 4%-5%). ' +
    'NEVER bold or highlight words with markdown asterisks. ' +
    'Return strict JSON with keys: "title" (string), "content" (string), and "prompt" (1 thought-provoking English reflection question).';

  const newsBlock = newsContext
    ? `\nSource News Headline: ${newsContext.title} (${newsContext.sourceName})\nNews Facts Summary: ${newsContext.summary}\nKeep the real-world event accurate while naturally weaving all target words into the narrative.`
    : '';

  const userPrompt =
    `Style Directive: ${styleDirective}\n` +
    `Topic / Angle: ${topic}${newsBlock}\n` +
    `MANDATORY Target Words (must include ALL ${words.length} of them naturally in exact base form or natural grammatical inflection): ${words.join(', ')}.\n` +
    `Double-check every single target word appears at least once before outputting. Output ONLY valid JSON.`;

  const rawContent = await callLlmText({
    baseUrl,
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    temperature: 0.7,
  });

  let { title, content, prompt } = parsePassageJson(rawContent, `${topic} · 专属语境短文`);
  let coverage = verifyPassageWordCoverage(content, words, lemmaMap, dictCore, bookWordSet);

  // Automatic 1-pass repair if any target word was omitted
  if (coverage.missingWords.length > 0 && coverage.missingWords.length < words.length) {
    try {
      const repairPrompt =
        `Your previous draft missed these required target words: ${coverage.missingWords.join(', ')}.\n` +
        `Please revise the passage cleanly so that ALL ${words.length} target words (${words.join(', ')}) appear naturally, while preserving readability and length (180-260 words, no markdown bold).\n\n` +
        `Previous Title: ${title}\nPrevious Content:\n${content}\n\n` +
        `Output ONLY valid JSON with keys: "title", "content", "prompt".`;

      const repairedRaw = await callLlmText({
        baseUrl,
        apiKey,
        model,
        systemPrompt,
        userPrompt: repairPrompt,
        temperature: 0.5,
      });
      const repaired = parsePassageJson(repairedRaw, title);
      const repairedCoverage = verifyPassageWordCoverage(
        repaired.content,
        words,
        lemmaMap,
        dictCore,
        bookWordSet
      );
      if (repairedCoverage.coveredWords.length >= coverage.coveredWords.length) {
        title = repaired.title;
        content = repaired.content;
        prompt = repaired.prompt || prompt;
        coverage = repairedCoverage;
      }
    } catch {
      // Keep initial draft cleanly if optional repair pass hits transient error
    }
  }

  const passage: PassageItem = {
    id: reuseId || (chunkSignature ? `daily-${partIndex ?? 0}-${Date.now()}` : `ai-${Date.now()}`),
    title,
    topic: newsContext ? newsContext.sourceName : topic,
    difficulty: `${PASSAGE_STYLES[effectiveStyle].shortLabel} · ${coverage.coveredWords.length}/${words.length} 词`,
    readingMinutes: Math.max(1, Math.round((coverage.wordCount || 200) / 140)),
    prompt,
    content,
    source: 'ai',
    targetWords: words,
    coveredWords: coverage.coveredWords,
    missingWords: coverage.missingWords,
    dailyDate,
    partIndex,
    chunkSignature,
    style: effectiveStyle,
    sourceName: newsContext?.sourceName,
    sourceUrl: newsContext?.url,
    createdAt: new Date().toISOString(),
  };

  return { passage };
}
