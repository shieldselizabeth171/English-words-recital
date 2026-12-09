#!/usr/bin/env node
/**
 * Build compact, clean, MIT-derived vocabulary datasets for LexiContext.
 * Sources:
 *   - skywind3000/ECDICT (MIT): phonetics, Chinese translations, English definitions,
 *     BNC/FRQ frequency ranks, Collins/Oxford flags, and `exchange` inflection forms.
 *   - Public exam syllabus headword lists (Gaokao 3500, IELTS, TOEFL, CET-4, CET-6, TEM-4, TEM-8).
 *
 * Outputs in public/data/:
 *   - dict-core.json       Compact dictionary map keyed by lowercase headword
 *   - lemma-map.json       Inflected form -> canonical headword map
 *   - wordbooks/index.json Metadata for all 7 built-in wordbooks
 *   - wordbooks/<id>.json  Ordered word list per wordbook
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(__dirname, '.cache');
const OUT_DIR = path.join(ROOT, 'public', 'data');
const BOOKS_DIR = path.join(OUT_DIR, 'wordbooks');

const ECDICT_URL = 'https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv';

const BOOK_SPECS = [
  {
    id: 'gaokao-3500',
    name: '高考 3500 核心词',
    shortName: '高考',
    category: '高中基础',
    description: '全国高考英语大纲必备基础词汇，夯实阅读与表达底盘',
    color: '#2E6B56',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/GaoKao_3500.json',
    ecdictTag: 'gk',
  },
  {
    id: 'ielts-3500',
    name: '雅思核心 3500 精编',
    shortName: '雅思精编',
    category: '留学/学术',
    description: '精简 3500+ 雅思高频核心词，剔除极简水词与生僻词，直击读写听说高含金量词汇',
    color: '#D97706',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/IELTS_3_T.json',
    ecdictTag: 'ielts',
  },
  {
    id: 'ielts-core',
    name: '雅思完整大词库',
    shortName: '雅思完整',
    category: '留学/学术',
    description: 'IELTS 完整顺序词库（9300+ 词），适合长周期系统积累与全面覆盖',
    color: '#C26D1F',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/IELTS_order.json',
    ecdictTag: 'ielts',
  },
  {
    id: 'toefl',
    name: '托福高频词汇',
    shortName: '托福',
    category: '留学/学术',
    description: 'TOEFL 学术讲座与人文社科高频词，强化长难段阅读理解',
    color: '#2B5B84',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/TOEFL_order.json',
    ecdictTag: 'toefl',
  },
  {
    id: 'cet4',
    name: '大学英语四级 (CET-4)',
    shortName: '四级',
    category: '通用进阶',
    description: '高中到大学学术英语的平滑桥梁，补齐中高频实用词汇',
    color: '#5C6F4E',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/CET4_T.json',
    ecdictTag: 'cet4',
  },
  {
    id: 'cet6',
    name: '大学英语六级 (CET-6)',
    shortName: '六级',
    category: '通用进阶',
    description: '高阶学术议论与外刊高频词，提升高阶英文表达准确度',
    color: '#7B5E3B',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/CET6_T.json',
    ecdictTag: 'cet6',
  },
  {
    id: 'tem4',
    name: '英语专业四级 (TEM-4)',
    shortName: '专四',
    category: '专业进阶',
    description: '英语专业核心深度词汇，精准打磨一词多义与正式语体',
    color: '#8F3D38',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/Level4luan_2_T.json',
    ecdictTag: null,
  },
  {
    id: 'tem8',
    name: '英语专业八级 (TEM-8)',
    shortName: '专八',
    category: '专业进阶',
    description: '高阶思辨与外刊精读拔高词库，适合冲刺顶尖表达深度',
    color: '#5B4675',
    url: 'https://raw.githubusercontent.com/RealKai42/qwerty-learner/master/public/dicts/Level8luan_2_T.json',
    ecdictTag: null,
  },
];

async function fetchWithCache(url, filename) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const filePath = path.join(CACHE_DIR, filename);
  try {
    const stat = await fs.stat(filePath);
    if (stat.size > 100) {
      return await fs.readFile(filePath, 'utf8');
    }
  } catch {
    // not cached yet
  }
  console.log(`Downloading ${filename}...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  const text = await res.text();
  await fs.writeFile(filePath, text, 'utf8');
  return text;
}

/**
 * Lightweight RFC-4180 CSV line parser for ECDICT rows.
 */
function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function cleanWord(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

function isValidHeadword(w) {
  return /^[a-z][a-z\-']{0,32}$/.test(w);
}

function shortenText(text, maxLines = 4, maxChars = 240) {
  if (!text) return '';
  const lines = text
    .replace(/\\n/g, '\n')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, maxLines);
  let out = lines.join('\n');
  if (out.length > maxChars) {
    out = out.slice(0, maxChars - 1).trimEnd() + '…';
  }
  return out;
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(BOOKS_DIR, { recursive: true });

  // 1. Download all 7 syllabus headword lists
  const bookWordLists = new Map();
  const fallbackMeta = new Map(); // fallback phonetic/trans if not found in ECDICT
  const allBookWords = new Set();

  for (const spec of BOOK_SPECS) {
    const raw = await fetchWithCache(spec.url, `${spec.id}.json`);
    const items = JSON.parse(raw);
    const seen = new Set();
    const ordered = [];
    for (const item of items) {
      const w = cleanWord(item.name);
      if (!w || !isValidHeadword(w) || seen.has(w)) continue;
      seen.add(w);
      ordered.push(w);
      allBookWords.add(w);
      if (!fallbackMeta.has(w)) {
        const trans = Array.isArray(item.trans) ? item.trans.join('\n') : '';
        fallbackMeta.set(w, {
          uk: item.ukphone || '',
          us: item.usphone || '',
          zh: shortenText(trans, 4, 220),
        });
      }
    }
    bookWordLists.set(spec.id, ordered);
    console.log(`Loaded ${spec.id}: ${ordered.length} words`);
  }

  // 2. Parse ECDICT CSV (MIT License)
  const ecdictCsv = await fetchWithCache(ECDICT_URL, 'ecdict.csv');
  const lines = ecdictCsv.split(/\r?\n/);
  // Header: word,phonetic,definition,translation,pos,collins,oxford,tag,bnc,frq,exchange,detail,audio
  const dictCore = {};
  const lemmaMap = {};
  const zkWordsSet = new Set();
  const academicWordsSet = new Set();

  let keptCount = 0;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (cols.length < 11) continue;

    const rawWord = cols[0];
    const w = cleanWord(rawWord);
    if (!w || !isValidHeadword(w)) continue;

    // Prefer lowercase canonical entries over capitalized duplicates
    const isCapitalized = rawWord[0] !== rawWord[0].toLowerCase();
    if (isCapitalized && dictCore[w]) continue;

    const phonetic = (cols[1] || '').trim();
    const definition = shortenText(cols[2] || '', 3, 220);
    const translation = shortenText(cols[3] || '', 4, 220);
    const collins = parseInt(cols[5], 10) || 0;
    const oxford = parseInt(cols[6], 10) || 0;
    const tag = (cols[7] || '').trim();
    const bnc = parseInt(cols[8], 10) || 0;
    const frq = parseInt(cols[9], 10) || 0;
    const exchange = (cols[10] || '').trim();

    const inAnyBook = allBookWords.has(w);
    const hasCoreTag = /\b(gk|cet4|cet6|ielts|toefl)\b/.test(tag);
    const isHighFreqGeneral = oxford === 1 || collins >= 2 || (bnc > 0 && bnc <= 12000) || (frq > 0 && frq <= 12000);

    if (!inAnyBook && !hasCoreTag && !isHighFreqGeneral) continue;
    if (!translation && !definition) continue;

    const fb = fallbackMeta.get(w);
    const ukPhone = fb?.uk || phonetic;
    const usPhone = fb?.us || phonetic;

    // Compact tuple: [ukPhone, usPhone, zh, en, bnc, frq, collins, oxford, exchange]
    dictCore[w] = [
      ukPhone,
      usPhone,
      translation || fb?.zh || '',
      definition,
      bnc,
      frq,
      collins,
      oxford,
      exchange,
    ];
    keptCount++;

    if (/\bzk\b/.test(tag)) {
      zkWordsSet.add(w);
    }
    if (/\b(toefl|cet6)\b/.test(tag)) {
      academicWordsSet.add(w);
    }

    // Build reverse lemmatization map from exchange field
    // Format: "d:perceived/p:perceived/3:perceives/i:perceiving/s:cats/r:bigger/t:biggest/0:base"
    if (exchange) {
      const parts = exchange.split('/');
      for (const p of parts) {
        const idx = p.indexOf(':');
        if (idx === -1) continue;
        const type = p.slice(0, idx);
        const target = cleanWord(p.slice(idx + 1));
        if (!target || target === w || !isValidHeadword(target)) continue;
        if (type === '0') {
          // w is an inflected form pointing to base `target`
          if (!lemmaMap[w]) lemmaMap[w] = target;
        } else if (['p', 'd', 'i', '3', 'r', 't', 's'].includes(type)) {
          // `target` is an inflected form of `w`
          if (!lemmaMap[target]) lemmaMap[target] = w;
        }
      }
    }
  }

  // Ensure every word in every built-in book exists in dictCore (fallback if ECDICT lacked it)
  let fallbackAdded = 0;
  for (const w of allBookWords) {
    if (!dictCore[w]) {
      const fb = fallbackMeta.get(w);
      if (fb && fb.zh) {
        dictCore[w] = [fb.uk, fb.us, fb.zh, '', 0, 0, 0, 0, ''];
        fallbackAdded++;
      }
    }
  }

  // Prune lemmaMap targets to words present in dictCore (and don't override a headword that is itself in a wordbook unless purely inflectional)
  const prunedLemmaMap = {};
  for (const [form, base] of Object.entries(lemmaMap)) {
    if (dictCore[base] && form !== base) {
      // Keep mapping if form is not itself a distinct exam headword, OR if form is clearly an inflection not in any book
      if (!allBookWords.has(form)) {
        prunedLemmaMap[form] = base;
      }
    }
  }

  // 3. Write wordbooks & metadata index
  const indexList = [];
  for (const spec of BOOK_SPECS) {
    const words = (bookWordLists.get(spec.id) || []).filter((w) => Boolean(dictCore[w]));
    const bookPayload = {
      id: spec.id,
      name: spec.name,
      shortName: spec.shortName,
      category: spec.category,
      description: spec.description,
      color: spec.color,
      wordCount: words.length,
      words,
    };
    await fs.writeFile(
      path.join(BOOKS_DIR, `${spec.id}.json`),
      JSON.stringify(bookPayload),
      'utf8'
    );
    indexList.push({
      id: spec.id,
      name: spec.name,
      shortName: spec.shortName,
      category: spec.category,
      description: spec.description,
      color: spec.color,
      wordCount: words.length,
    });
  }

  // Also mark words appearing in at least 2 distinct academic exam families
  const academicFamilies = [
    ['ielts-3500', 'ielts-core'],
    ['toefl'],
    ['cet6'],
    ['tem4'],
    ['tem8'],
  ];
  const academicBookHits = new Map();
  for (const familyIds of academicFamilies) {
    const familyWords = new Set();
    for (const id of familyIds) {
      for (const w of bookWordLists.get(id) || []) {
        if (dictCore[w]) familyWords.add(w);
      }
    }
    for (const w of familyWords) {
      academicBookHits.set(w, (academicBookHits.get(w) || 0) + 1);
    }
  }
  for (const [w, hits] of academicBookHits.entries()) {
    if (hits >= 2) academicWordsSet.add(w);
  }

  const basicLevels = {
    zk: Array.from(zkWordsSet).filter((w) => Boolean(dictCore[w])).sort(),
    academic: Array.from(academicWordsSet)
      .filter((w) => Boolean(dictCore[w]) && !zkWordsSet.has(w))
      .sort(),
  };

  await fs.writeFile(path.join(BOOKS_DIR, 'index.json'), JSON.stringify(indexList, null, 2), 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'dict-core.json'), JSON.stringify(dictCore), 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'lemma-map.json'), JSON.stringify(prunedLemmaMap), 'utf8');
  await fs.writeFile(path.join(OUT_DIR, 'basic-levels.json'), JSON.stringify(basicLevels), 'utf8');

  const dictSizeKB = ((await fs.stat(path.join(OUT_DIR, 'dict-core.json'))).size / 1024).toFixed(1);
  const lemmaSizeKB = ((await fs.stat(path.join(OUT_DIR, 'lemma-map.json'))).size / 1024).toFixed(1);
  const levelsSizeKB = ((await fs.stat(path.join(OUT_DIR, 'basic-levels.json'))).size / 1024).toFixed(1);
  console.log(`\nDone!`);
  console.log(`- dict-core.json: ${Object.keys(dictCore).length} entries (${keptCount} ECDICT + ${fallbackAdded} fallback), ${dictSizeKB} KB`);
  console.log(`- lemma-map.json: ${Object.keys(prunedLemmaMap).length} inflection mappings, ${lemmaSizeKB} KB`);
  console.log(`- basic-levels.json: zk=${basicLevels.zk.length}, academic=${basicLevels.academic.length}, ${levelsSizeKB} KB`);
  console.log(`- Built-in wordbooks: ${indexList.map((b) => `${b.shortName}(${b.wordCount})`).join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
