import { getCustomDictEntry } from '../storage/db';
import type {
  CompactDictMap,
  CustomDictEntry,
  DictEntry,
  UserSettings,
  WordbookData,
} from '../types/vocab';

export interface ResolvedDictionaryResult {
  word: string;
  customDict?: CustomDictEntry;
  core?: DictEntry;
  customBookEntry?: { zh?: string; en?: string; phonetic?: string };
}

export function unpackDictEntry(word: string, dictCore: CompactDictMap): DictEntry | undefined {
  const key = word.trim().toLowerCase();
  const tuple = dictCore[key];
  if (!tuple) return undefined;
  return {
    word: key,
    ukPhone: tuple[0] || '',
    usPhone: tuple[1] || '',
    zh: tuple[2] || '',
    en: tuple[3] || '',
    bnc: tuple[4] || 0,
    frq: tuple[5] || 0,
    collins: tuple[6] || 0,
    oxford: tuple[7] || 0,
    exchange: tuple[8] || '',
  };
}

export async function lookupWord(
  word: string,
  dictCore: CompactDictMap,
  customBooks: WordbookData[],
  settings: UserSettings
): Promise<ResolvedDictionaryResult> {
  const key = word.trim().toLowerCase();
  const core = unpackDictEntry(key, dictCore);

  let customDict: CustomDictEntry | undefined;
  if (settings.customDictCount > 0) {
    try {
      customDict = await getCustomDictEntry(key);
    } catch {
      customDict = undefined;
    }
  }

  let customBookEntry: { zh?: string; en?: string; phonetic?: string } | undefined;
  for (const book of customBooks) {
    if (book.customEntries?.[key]) {
      customBookEntry = book.customEntries[key];
      break;
    }
  }

  return {
    word: key,
    customDict,
    core,
    customBookEntry,
  };
}

/**
 * Format ECDICT exchange string into human-readable Chinese labels.
 */
export function formatWordForms(exchange: string): { label: string; form: string }[] {
  if (!exchange) return [];
  const labelMap: Record<string, string> = {
    p: '过去式',
    d: '过去分词',
    i: '现在分词',
    '3': '三单',
    s: '复数',
    r: '比较级',
    t: '最高级',
    '0': '原型',
  };
  const items: { label: string; form: string }[] = [];
  const seen = new Set<string>();
  for (const part of exchange.split('/')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const code = part.slice(0, idx);
    const form = part.slice(idx + 1).trim();
    const label = labelMap[code];
    if (label && form && !seen.has(`${label}:${form}`)) {
      seen.add(`${label}:${form}`);
      items.push({ label, form });
    }
  }
  return items;
}

/**
 * Translate a word or sentence using Google Translate (quick client endpoint or user-supplied custom endpoint).
 * Always gracefully falls back to a direct Google Translate URL if CORS/network blocks inline fetch.
 */
export async function translateWithGoogle(
  text: string,
  customEndpoint?: string
): Promise<{ translatedText: string; fallbackUrl: string; isFallbackOnly: boolean }> {
  const clean = text.trim();
  const fallbackUrl = `https://translate.google.com/?sl=en&tl=zh-CN&text=${encodeURIComponent(clean)}&op=translate`;

  if (!clean) {
    return { translatedText: '', fallbackUrl, isFallbackOnly: true };
  }

  try {
    if (customEndpoint && customEndpoint.trim()) {
      const url = customEndpoint.includes('{text}')
        ? customEndpoint.replace('{text}', encodeURIComponent(clean))
        : `${customEndpoint.replace(/\/$/, '')}?sl=en&tl=zh-CN&q=${encodeURIComponent(clean)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const extracted =
          data?.translatedText ||
          data?.translation ||
          data?.data?.translations?.[0]?.translatedText ||
          (Array.isArray(data?.[0]) ? data[0].map((s: unknown[]) => s[0]).join('') : '');
        if (extracted) {
          return { translatedText: String(extracted), fallbackUrl, isFallbackOnly: false };
        }
      }
    }

    // Standard lightweight Google Translate web client endpoint (no key required)
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=${encodeURIComponent(clean)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(gtxUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.[0])) {
        const joined = data[0]
          .map((seg: unknown) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
          .join('')
          .trim();
        if (joined) {
          return { translatedText: joined, fallbackUrl, isFallbackOnly: false };
        }
      }
    }
  } catch {
    // Graceful fallback when network or CORS blocks direct fetch
  }

  return {
    translatedText: '',
    fallbackUrl,
    isFallbackOnly: true,
  };
}

let activeAudio: HTMLAudioElement | null = null;

/**
 * Pronounce an English word with natural audio (UK/US) and reliable Web Speech API fallback.
 */
export function speakWord(word: string, accent: 'uk' | 'us' = 'uk'): void {
  const clean = word.trim();
  if (!clean || typeof window === 'undefined') return;

  stopSpeaking();

  const type = accent === 'uk' ? 1 : 2;
  const audioUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=${type}`;

  try {
    const audio = new Audio(audioUrl);
    activeAudio = audio;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        speakWithWebSpeech(clean, accent, 0.95);
      });
    }
  } catch {
    speakWithWebSpeech(clean, accent, 0.95);
  }
}

/**
 * Read aloud an entire sentence or paragraph using Web Speech API (great for HKU interview shadowing).
 */
export function speakText(
  text: string,
  accent: 'uk' | 'us' = 'uk',
  rate = 0.95,
  onEnd?: () => void
): void {
  stopSpeaking();
  speakWithWebSpeech(text, accent, rate, onEnd);
}

function speakWithWebSpeech(
  text: string,
  accent: 'uk' | 'us',
  rate: number,
  onEnd?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent === 'uk' ? 'en-GB' : 'en-US';
    utterance.rate = rate;

    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = accent === 'uk' ? 'en-GB' : 'en-US';
    const matched =
      voices.find((v) => v.lang.startsWith(targetPrefix) && /natural|samantha|daniel|google|serena/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith(targetPrefix)) ||
      voices.find((v) => v.lang.startsWith('en'));
    if (matched) utterance.voice = matched;

    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
  } catch {
    onEnd?.();
  }
}

export function stopSpeaking(): void {
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
