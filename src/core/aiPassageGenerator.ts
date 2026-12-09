import type { PassageItem, UserSettings } from '../types/vocab';

export interface GeneratePassageParams {
  targetWords: string[];
  topic: string;
  settings: UserSettings;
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
  const cleanModel = model.trim() || 'gemini-2.5-flash';
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');

  if (!cleanKey) {
    throw new Error('请先填写你的 API Key。');
  }

  if (isNativeGeminiTarget(cleanBase, cleanKey)) {
    // Strip optional /openai suffix if user had the older preset saved in IndexedDB
    const geminiRoot = (cleanBase || 'https://generativelanguage.googleapis.com/v1beta')
      .replace(/\/openai$/i, '');
    const endpoint = `${geminiRoot}/models/${encodeURIComponent(cleanModel)}:generateContent`;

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

  // OpenAI-compatible route (DeepSeek / OpenAI / custom)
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
 * Generate a cohesive HKU-interview-style academic English passage weaving in
 * the learner's target vocabulary words.
 */
export async function generateContextPassage({
  targetWords,
  topic,
  settings,
}: GeneratePassageParams): Promise<PassageItem> {
  const apiKey = settings.llmApiKey.trim();
  const baseUrl = (settings.llmBaseUrl || 'https://generativelanguage.googleapis.com/v1beta').trim();
  const model = (settings.llmModel || 'gemini-2.5-flash').trim();

  if (!apiKey) {
    throw new Error(
      '请先在「设置同步 → 大模型 API 配置」中填写你的 API Key（支持 Google Gemini AQ. 密钥 / DeepSeek / OpenAI）。'
    );
  }

  const words = targetWords.slice(0, 14);
  if (words.length === 0) {
    throw new Error('当前没有可用于生成短文的待背词，请先选择词书或收藏重点词。');
  }

  const systemPrompt =
    'You are an experienced Hong Kong University (HKU) admissions interview coach and academic English editor. ' +
    'Write concise, intellectually engaging, natural English reading passages suitable for an ambitious high school student preparing for HKU English interviews. ' +
    'Return strict JSON with keys: "title" (string), "content" (string, 2 crisp paragraphs, 180-240 words total, no markdown bolding), and "prompt" (1 HKU interview discussion question in English).';

  const userPrompt =
    `Topic: ${topic}\n` +
    `Weave ALL of these target words naturally into the passage (exact base form or natural grammatical inflection): ${words.join(', ')}.\n` +
    `Make the tone clear, thoughtful, and authentic—like The Economist or an HKU seminar brief. Output ONLY valid JSON.`;

  const rawContent = await callLlmText({
    baseUrl,
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    temperature: 0.7,
  });

  // Extract JSON object even if wrapped in markdown fences
  const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
  let title = `${topic} · 专属语境短文`;
  let content = rawContent.trim();
  let prompt = 'What is the strongest counterargument to the central view in this passage?';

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

  return {
    id: `ai-${Date.now()}`,
    title,
    topic,
    difficulty: 'AI 定制语境',
    readingMinutes: 2,
    prompt,
    content,
    source: 'ai',
    targetWords: words,
    createdAt: new Date().toISOString(),
  };
}
