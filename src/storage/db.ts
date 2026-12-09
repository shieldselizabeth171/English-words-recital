import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  CheckinRecord,
  CustomDictEntry,
  PassageItem,
  UserSettings,
  WordProgress,
  WordbookData,
} from '../types/vocab';

interface LexiContextDB extends DBSchema {
  progress: {
    key: string;
    value: WordProgress;
  };
  settings: {
    key: string;
    value: UserSettings;
  };
  customBooks: {
    key: string;
    value: WordbookData;
  };
  customPassages: {
    key: string;
    value: PassageItem;
  };
  checkins: {
    key: string;
    value: CheckinRecord;
  };
  customDict: {
    key: string;
    value: CustomDictEntry;
  };
}

const DB_NAME = 'lexicontext_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<LexiContextDB>> | null = null;

export function getDefaultSettings(): UserSettings {
  const defaultTarget = new Date();
  defaultTarget.setMonth(defaultTarget.getMonth() + 6);
  const hkuTargetDate = defaultTarget.toISOString().slice(0, 10);

  return {
    selectedBookIds: ['gaokao-3500', 'ielts-3500'],
    dailyNewLimit: 20,
    dailyReviewLimitOverride: null,
    vocabFilterLevel: 'highschool',
    rankingStrategy: 'academic-roi',
    preferredAccent: 'uk',
    theme: 'light',
    highlightMode: 'all-books',
    hkuTargetDate,
    hkuGoalTitle: '英语核心词汇进阶',
    gistToken: '',
    gistId: '',
    autoSync: false,
    llmBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    llmApiKey: '',
    llmModel: 'gemini-3.5-flash-lite',
    cloudApiBaseUrl: (import.meta.env.VITE_API_BASE_URL || '').trim(),
    preferredPassageStyle: 'editorial',
    translateEndpoint: '',
    customDictName: '',
    customDictCount: 0,
    preferCustomDict: true,
    updatedAt: new Date().toISOString(),
  };
}

const HIGHLIGHT_DEFAULT_MIGRATION_KEY = 'lexicontext_highlight_default_v2';

export function getDB(): Promise<IDBPDatabase<LexiContextDB>> {
  if (!dbPromise) {
    dbPromise = openDB<LexiContextDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress', { keyPath: 'word' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('customBooks')) {
          db.createObjectStore('customBooks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customPassages')) {
          db.createObjectStore('customPassages', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('checkins')) {
          db.createObjectStore('checkins', { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains('customDict')) {
          db.createObjectStore('customDict', { keyPath: 'word' });
        }
      },
    });
  }
  return dbPromise;
}

export async function loadSettings(): Promise<UserSettings> {
  const db = await getDB();
  const saved = await db.get('settings', 'main');
  const merged = { ...getDefaultSettings(), ...(saved || {}) };
  let mutated = false;

  if (merged.hkuGoalTitle === '香港大学面试降分冲刺') {
    merged.hkuGoalTitle = '英语核心词汇进阶';
    mutated = true;
  }

  // One-time upgrade: switch legacy default 'today' (which often had 0 hits on curated passages)
  // to 'all-books', while respecting any explicit choice the user makes afterwards.
  if (typeof window !== 'undefined') {
    try {
      const migrated = window.localStorage.getItem(HIGHLIGHT_DEFAULT_MIGRATION_KEY);
      if (!migrated) {
        if (saved && merged.highlightMode === 'today') {
          merged.highlightMode = 'all-books';
          mutated = true;
        }
        window.localStorage.setItem(HIGHLIGHT_DEFAULT_MIGRATION_KEY, '1');
      }
    } catch {
      // Ignore storage access errors in restricted private browsing modes
    }
  }

  if (mutated) {
    merged.updatedAt = new Date().toISOString();
    await db.put('settings', merged, 'main');
  }
  return merged;
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  const db = await getDB();
  await db.put('settings', { ...settings, updatedAt: new Date().toISOString() }, 'main');
}

export async function loadAllProgress(): Promise<Record<string, WordProgress>> {
  const db = await getDB();
  const list = await db.getAll('progress');
  const map: Record<string, WordProgress> = {};
  for (const item of list) {
    map[item.word] = item;
  }
  return map;
}

export async function saveWordProgress(item: WordProgress): Promise<void> {
  const db = await getDB();
  await db.put('progress', item);
}

export async function bulkSaveProgress(items: WordProgress[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('progress', 'readwrite');
  for (const item of items) {
    tx.store.put(item);
  }
  await tx.done;
}

export async function loadAllCheckins(): Promise<Record<string, CheckinRecord>> {
  const db = await getDB();
  const list = await db.getAll('checkins');
  const map: Record<string, CheckinRecord> = {};
  for (const item of list) {
    map[item.date] = item;
  }
  return map;
}

export async function saveCheckin(record: CheckinRecord): Promise<void> {
  const db = await getDB();
  await db.put('checkins', record);
}

export async function bulkSaveCheckins(records: CheckinRecord[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('checkins', 'readwrite');
  for (const rec of records) {
    tx.store.put(rec);
  }
  await tx.done;
}

export async function loadCustomBooks(): Promise<WordbookData[]> {
  const db = await getDB();
  return await db.getAll('customBooks');
}

export async function saveCustomBook(book: WordbookData): Promise<void> {
  const db = await getDB();
  await db.put('customBooks', book);
}

export async function deleteCustomBook(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('customBooks', id);
}

export async function loadCustomPassages(): Promise<PassageItem[]> {
  const db = await getDB();
  const all = await db.getAll('customPassages');
  return all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function saveCustomPassage(passage: PassageItem): Promise<void> {
  const db = await getDB();
  await db.put('customPassages', passage);
}

export async function deleteCustomPassage(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('customPassages', id);
}

export async function getCustomDictEntry(word: string): Promise<CustomDictEntry | undefined> {
  const db = await getDB();
  return await db.get('customDict', word.toLowerCase());
}

export async function replaceCustomDictEntries(
  entries: CustomDictEntry[],
  onProgress?: (saved: number, total: number) => void
): Promise<void> {
  const db = await getDB();
  await db.clear('customDict');
  const BATCH = 1500;
  for (let i = 0; i < entries.length; i += BATCH) {
    const chunk = entries.slice(i, i + BATCH);
    const tx = db.transaction('customDict', 'readwrite');
    for (const entry of chunk) {
      tx.store.put(entry);
    }
    await tx.done;
    onProgress?.(Math.min(i + chunk.length, entries.length), entries.length);
  }
}

export async function clearCustomDict(): Promise<void> {
  const db = await getDB();
  await db.clear('customDict');
}
