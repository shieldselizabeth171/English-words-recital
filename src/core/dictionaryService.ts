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

let speechSessionId = 0;
let activeAudio: HTMLAudioElement | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeSpeechTimer: ReturnType<typeof setTimeout> | null = null;
let currentSpeechRate = 0.95;

function clearSpeechTimer(): void {
  if (activeSpeechTimer !== null) {
    clearTimeout(activeSpeechTimer);
    activeSpeechTimer = null;
  }
}

/**
 * Split long English text into natural sentence/clause chunks (<= maxLen chars)
 * so external TTS endpoints and browser SpeechSynthesis never silently truncate or hang.
 */
export function splitTextIntoSpeechChunks(text: string, maxLen = 140): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const pushByWordBoundary = (segment: string, out: string[]) => {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= maxLen) {
        current += ` ${w}`;
      } else {
        out.push(current);
        current = w;
      }
    }
    if (current) out.push(current);
  };

  const chunks: string[] = [];
  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    const sentences = para.match(/[^.!?。！？;；]+(?:[.!?。！？;；]+|$)/g) || [para];
    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;
      if (sentence.length <= maxLen) {
        if (/[A-Za-z0-9\u4e00-\u9fa5]/.test(sentence)) chunks.push(sentence);
        continue;
      }

      const clauses = sentence.match(/[^,，:：—–]+(?:[,，:：—–]+|$)/g) || [sentence];
      let buffer = '';
      for (const rawClause of clauses) {
        const clause = rawClause.trim();
        if (!clause) continue;
        if (clause.length > maxLen) {
          if (buffer) {
            if (/[A-Za-z0-9\u4e00-\u9fa5]/.test(buffer)) chunks.push(buffer);
            buffer = '';
          }
          pushByWordBoundary(clause, chunks);
        } else if (!buffer) {
          buffer = clause;
        } else if (buffer.length + 1 + clause.length <= maxLen) {
          buffer += ` ${clause}`;
        } else {
          if (/[A-Za-z0-9\u4e00-\u9fa5]/.test(buffer)) chunks.push(buffer);
          buffer = clause;
        }
      }
      if (buffer && /[A-Za-z0-9\u4e00-\u9fa5]/.test(buffer)) {
        chunks.push(buffer);
      }
    }
  }

  return chunks.filter((c) => /[A-Za-z0-9\u4e00-\u9fa5]/.test(c));
}

function pickLocalFirstVoice(accent: 'uk' | 'us'): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return undefined;

  const targetPrefix = accent === 'uk' ? 'en-GB' : 'en-US';
  const naturalRe =
    /samantha|daniel|serena|karen|moira|arthur|martha|aria|jenny|guy|libby|sonia|natural|enhanced/i;

  return (
    voices.find((v) => v.localService && v.lang.startsWith(targetPrefix) && naturalRe.test(v.name)) ||
    voices.find((v) => v.localService && v.lang.startsWith(targetPrefix)) ||
    voices.find((v) => v.localService && v.lang.startsWith('en')) ||
    voices.find((v) => !/google/i.test(v.name) && v.lang.startsWith(targetPrefix)) ||
    voices.find((v) => !/google/i.test(v.name) && v.lang.startsWith('en')) ||
    voices.find((v) => v.lang.startsWith('en'))
  );
}

export function setSpeakingRate(rate: number): void {
  currentSpeechRate = Math.max(0.5, Math.min(2, rate));
  if (activeAudio) {
    try {
      activeAudio.playbackRate = currentSpeechRate;
    } catch {
      // ignore invalid playbackRate state
    }
  }
}

/**
 * Pronounce an English word with natural audio (UK/US) and reliable Web Speech API fallback.
 */
export function speakWord(word: string, accent: 'uk' | 'us' = 'uk'): void {
  const clean = word.trim();
  if (!clean || typeof window === 'undefined') return;

  stopSpeaking();
  const sessionId = speechSessionId;
  currentSpeechRate = 0.95;

  const type = accent === 'uk' ? 1 : 2;
  const audioUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=${type}`;

  try {
    const audio = new Audio(audioUrl);
    activeAudio = audio;
    let fallenBack = false;
    const triggerFallback = () => {
      if (fallenBack || sessionId !== speechSessionId) return;
      fallenBack = true;
      audio.onended = null;
      audio.onerror = null;
      if (activeAudio === audio) activeAudio = null;
      speakChunksWithWebSpeech([clean], 0, accent, sessionId);
    };
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
    };
    audio.onerror = triggerFallback;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err: unknown) => {
        if (sessionId !== speechSessionId) return;
        const errName = (err as { name?: string } | null)?.name;
        if (errName === 'NotAllowedError') {
          if (activeAudio === audio) activeAudio = null;
          return;
        }
        triggerFallback();
      });
    }
  } catch {
    if (sessionId === speechSessionId) {
      speakChunksWithWebSpeech([clean], 0, accent, sessionId);
    }
  }
}

/**
 * Read aloud an entire sentence or paragraph using chunked natural audio + local-first Web Speech fallback.
 */
export function speakText(
  text: string,
  accent: 'uk' | 'us' = 'uk',
  rate = 0.95,
  onEnd?: () => void
): void {
  stopSpeaking();
  const sessionId = speechSessionId;
  currentSpeechRate = Math.max(0.5, Math.min(2, rate));

  if (typeof window === 'undefined') {
    onEnd?.();
    return;
  }

  const chunks = splitTextIntoSpeechChunks(text, 140);
  if (chunks.length === 0) {
    onEnd?.();
    return;
  }

  let audio: HTMLAudioElement;
  try {
    audio = new Audio();
    audio.preload = 'auto';
  } catch {
    speakChunksWithWebSpeech(chunks, 0, accent, sessionId, onEnd);
    return;
  }

  activeAudio = audio;
  const type = accent === 'uk' ? 1 : 2;

  const playAudioChunk = (idx: number) => {
    if (sessionId !== speechSessionId) return;
    if (idx >= chunks.length) {
      clearSpeechTimer();
      audio.onplaying = null;
      audio.onended = null;
      audio.onerror = null;
      if (activeAudio === audio) activeAudio = null;
      onEnd?.();
      return;
    }

    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(chunks[idx])}&type=${type}`;
    let settled = false;

    const fallbackToWebSpeech = () => {
      if (settled || sessionId !== speechSessionId) return;
      settled = true;
      clearSpeechTimer();
      audio.onplaying = null;
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
        audio.src = '';
      } catch {
        // ignore cleanup error
      }
      if (activeAudio === audio) activeAudio = null;
      speakChunksWithWebSpeech(chunks, idx, accent, sessionId, onEnd);
    };

    clearSpeechTimer();
    activeSpeechTimer = setTimeout(fallbackToWebSpeech, 6000);

    audio.onplaying = () => {
      clearSpeechTimer();
    };
    audio.onended = () => {
      if (settled || sessionId !== speechSessionId) return;
      settled = true;
      clearSpeechTimer();
      playAudioChunk(idx + 1);
    };
    audio.onerror = fallbackToWebSpeech;

    try {
      audio.src = url;
      audio.playbackRate = currentSpeechRate;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: unknown) => {
          if (settled || sessionId !== speechSessionId) return;
          const errName = (err as { name?: string } | null)?.name;
          if (errName === 'NotAllowedError') {
            settled = true;
            clearSpeechTimer();
            audio.onplaying = null;
            audio.onended = null;
            audio.onerror = null;
            if (activeAudio === audio) activeAudio = null;
            onEnd?.();
            return;
          }
          fallbackToWebSpeech();
        });
      }
    } catch {
      fallbackToWebSpeech();
    }
  };

  playAudioChunk(0);
}

function speakChunksWithWebSpeech(
  chunks: string[],
  startIdx: number,
  accent: 'uk' | 'us',
  sessionId: number,
  onEnd?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }

  const speakIdx = (idx: number) => {
    if (sessionId !== speechSessionId) return;
    if (idx >= chunks.length) {
      clearSpeechTimer();
      activeUtterance = null;
      onEnd?.();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      activeUtterance = utterance;
      utterance.lang = accent === 'uk' ? 'en-GB' : 'en-US';
      utterance.rate = currentSpeechRate;

      const voice = pickLocalFirstVoice(accent);
      if (voice) utterance.voice = voice;

      clearSpeechTimer();
      activeSpeechTimer = setTimeout(() => {
        if (sessionId !== speechSessionId) return;
        stopSpeaking();
        onEnd?.();
      }, 4000);

      utterance.onstart = () => {
        clearSpeechTimer();
      };
      utterance.onend = () => {
        if (sessionId !== speechSessionId) return;
        clearSpeechTimer();
        speakIdx(idx + 1);
      };
      utterance.onerror = () => {
        if (sessionId !== speechSessionId) return;
        clearSpeechTimer();
        activeUtterance = null;
        onEnd?.();
      };

      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      clearSpeechTimer();
      activeUtterance = null;
      onEnd?.();
    }
  };

  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore cancel error
  }
  speakIdx(startIdx);
}

export function stopSpeaking(): void {
  speechSessionId++;
  clearSpeechTimer();

  if (activeAudio) {
    try {
      activeAudio.onplaying = null;
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.src = '';
    } catch {
      // ignore
    }
    activeAudio = null;
  }

  if (activeUtterance) {
    try {
      activeUtterance.onstart = null;
      activeUtterance.onend = null;
      activeUtterance.onerror = null;
    } catch {
      // ignore
    }
    activeUtterance = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
  }
}
