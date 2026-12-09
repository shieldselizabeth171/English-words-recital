import type { PassageItem, UserSettings } from '../types/vocab';

export interface GeneratePassageParams {
  targetWords: string[];
  topic: string;
  settings: UserSettings;
}

/**
 * Generate a cohesive HKU-interview-style academic English passage weaving in
 * the learner's target vocabulary words via any OpenAI-compatible API endpoint.
 */
export async function generateContextPassage({
  targetWords,
  topic,
  settings,
}: GeneratePassageParams): Promise<PassageItem> {
  const apiKey = settings.llmApiKey.trim();
  const baseUrl = (settings.llmBaseUrl || 'https://api.openai.com/v1').trim().replace(/\/$/, '');
  const model = (settings.llmModel || 'gpt-4o-mini').trim();

  if (!apiKey) {
    throw new Error('请先在「设置 → AI 专属短文配置」中填写你的大模型 API Key（支持 OpenAI / DeepSeek / Gemini 兼容接口）。');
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

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`大模型接口返回 HTTP ${res.status}：${errText.slice(0, 160) || '请检查 API Base URL、Key 或模型名称'}`);
  }

  const data = await res.json();
  const rawContent: string = data?.choices?.[0]?.message?.content || '';
  if (!rawContent) {
    throw new Error('模型未返回有效文本内容。');
  }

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
