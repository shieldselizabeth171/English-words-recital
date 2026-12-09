import pako from 'pako';
import type { CustomDictEntry } from '../types/vocab';

/**
 * Strip unsafe tags/handlers from dictionary HTML (e.g. imported MDX entries)
 * while preserving clean Oxford dictionary typography markup.
 */
export function sanitizeDictHtml(rawHtml: string): string {
  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<link[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

/**
 * Parse a user-supplied JSON / TSV / CSV / MDX dictionary file into CustomDictEntry[].
 * Designed so learners can import their own legally-owned New Oxford English-Chinese
 * dictionary locally into browser IndexedDB without uploading to any server.
 */
export async function parseLocalDictionaryFile(
  file: File,
  onStatus?: (msg: string) => void
): Promise<{ sourceName: string; entries: CustomDictEntry[] }> {
  const sourceName = file.name.replace(/\.(mdx|json|tsv|csv|txt)$/i, '') || '新牛津词典';
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.mdx')) {
    onStatus?.('正在解析 MDX 二进制词典头与索引…');
    const buf = await file.arrayBuffer();
    const entries = parseMdxArrayBuffer(buf, sourceName, onStatus);
    if (entries.length === 0) {
      throw new Error(
        '未能从此 MDX 文件提取出有效词条（可能使用了加密压缩或 LZO 压缩）。建议先用免费工具（如 PyGlossary / mdict-utils）转为 JSON 或 TSV 后导入。'
      );
    }
    return { sourceName, entries };
  }

  onStatus?.('正在读取文本词典文件…');
  const text = await file.text();
  const trimmed = text.trim();

  if (lowerName.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const entries: CustomDictEntry[] = [];
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const word = String(item.word || item.headword || item.name || '').trim().toLowerCase();
        if (!word) continue;
        const html = item.html ? sanitizeDictHtml(String(item.html)) : undefined;
        const textDef =
          item.definition || item.translation || item.meaning || item.zh || item.text || '';
        const phonetic = item.phonetic || item.ipa || '';
        entries.push({
          word,
          sourceName,
          html,
          text: textDef ? String(textDef).trim() : undefined,
          phonetic: phonetic ? String(phonetic).trim() : undefined,
        });
      }
    } else if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        const word = k.trim().toLowerCase();
        if (!word) continue;
        if (typeof v === 'string') {
          const isHtml = /<[a-z][\s\S]*>/i.test(v);
          entries.push({
            word,
            sourceName,
            html: isHtml ? sanitizeDictHtml(v) : undefined,
            text: isHtml ? undefined : v.trim(),
          });
        } else if (v && typeof v === 'object') {
          const obj = v as Record<string, unknown>;
          const html = obj.html ? sanitizeDictHtml(String(obj.html)) : undefined;
          const textDef = obj.definition || obj.translation || obj.meaning || obj.zh || obj.text || '';
          const phonetic = obj.phonetic || obj.ipa || '';
          entries.push({
            word,
            sourceName,
            html,
            text: textDef ? String(textDef).trim() : undefined,
            phonetic: phonetic ? String(phonetic).trim() : undefined,
          });
        }
      }
    }
    if (entries.length === 0) {
      throw new Error('JSON 词典中未检测到有效词条。');
    }
    return { sourceName, entries };
  }

  // TSV / CSV / TXT: "word\tdefinition" or "word,definition"
  const lines = trimmed.split(/\r?\n/);
  const entries: CustomDictEntry[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const tabIdx = line.indexOf('\t');
    const sepIdx = tabIdx !== -1 ? tabIdx : line.indexOf(',');
    if (sepIdx <= 0) continue;
    const word = line.slice(0, sepIdx).trim().toLowerCase().replace(/^"|"$/g, '');
    const rawDef = line.slice(sepIdx + 1).trim().replace(/^"|"$/g, '').replace(/\\n/g, '\n');
    if (!word || !rawDef || word === 'word' || word === 'headword') continue;
    const isHtml = /<[a-z][\s\S]*>/i.test(rawDef);
    entries.push({
      word,
      sourceName,
      html: isHtml ? sanitizeDictHtml(rawDef) : undefined,
      text: isHtml ? undefined : rawDef,
    });
  }

  if (entries.length === 0) {
    throw new Error('未能解析出词条，请确认文件为每行「单词<Tab>释义」的 TSV/CSV 或标准 JSON 格式。');
  }
  return { sourceName, entries };
}

/**
 * Pure-browser MDict (.mdx v2.0 / v1.2, zlib-compressed, unencrypted) parser.
 * Supports standard English-Chinese MDX builds such as New Oxford v2 MDX.
 */
function parseMdxArrayBuffer(
  buffer: ArrayBuffer,
  sourceName: string,
  onStatus?: (msg: string) => void
): CustomDictEntry[] {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let offset = 0;

  // 1. Header length (4 bytes big-endian) + UTF-16LE XML header + 4 bytes adler32
  if (buffer.byteLength < 16) return [];
  const headerLen = view.getUint32(offset, false);
  offset += 4;
  if (headerLen <= 0 || offset + headerLen + 4 > buffer.byteLength) return [];

  const headerDecoder = new TextDecoder('utf-16le');
  const headerXml = headerDecoder.decode(bytes.subarray(offset, offset + headerLen));
  offset += headerLen + 4; // skip 4-byte checksum

  const versionMatch = headerXml.match(/GeneratedByEngineVersion="([^"]+)"/i);
  const version = versionMatch ? parseFloat(versionMatch[1]) : 2.0;
  const encodingMatch = headerXml.match(/Encoding="([^"]+)"/i);
  const encodingRaw = (encodingMatch?.[1] || 'UTF-8').toUpperCase();
  const isUtf16 = encodingRaw.includes('UTF-16');
  const encryptedMatch = headerXml.match(/Encrypted="([^"]+)"/i);
  const encryptedFlag = parseInt(encryptedMatch?.[1] || '0', 10) || 0;

  if ((encryptedFlag & 1) !== 0) {
    throw new Error('该 MDX 文件启用了头加密，暂不支持直接解析。请使用未加密 MDX 或转为 JSON/TSV 导入。');
  }

  const isV2 = version >= 2.0;
  const numWidth = isV2 ? 8 : 4;
  const readNum = (pos: number): number => {
    if (isV2) {
      const hi = view.getUint32(pos, false);
      const lo = view.getUint32(pos + 4, false);
      return hi * 4294967296 + lo;
    }
    return view.getUint32(pos, false);
  };

  // 2. Keyword section header
  const keyHeaderBytes = isV2 ? 40 : 16;
  if (offset + keyHeaderBytes > buffer.byteLength) return [];

  const numBlocks = readNum(offset);
  const numEntries = readNum(offset + numWidth);
  const keyIndexDecompSize = isV2 ? readNum(offset + numWidth * 2) : 0;
  const keyIndexCompSize = readNum(offset + numWidth * (isV2 ? 3 : 2));
  const keyBlocksTotalSize = readNum(offset + numWidth * (isV2 ? 4 : 3));
  offset += keyHeaderBytes;
  if (isV2) offset += 4; // adler32 checksum of key header

  onStatus?.(`检测到 MDX v${version}，共约 ${numEntries.toLocaleString()} 条索引…`);

  // 3. Key block info
  const keyBlockInfoRaw = bytes.subarray(offset, offset + keyIndexCompSize);
  offset += keyIndexCompSize;

  let keyBlockInfo: Uint8Array;
  if (isV2) {
    // Only zlib (type 2) or uncompressed (type 0) supported in pure browser
    keyBlockInfo = decompressMdictBlock(keyBlockInfoRaw, encryptedFlag);
    if (keyIndexDecompSize > 0 && keyBlockInfo.length === 0) return [];
  } else {
    keyBlockInfo = keyBlockInfoRaw;
  }

  const keyBlocksMeta: { compSize: number; decompSize: number }[] = [];
  {
    const kbView = new DataView(keyBlockInfo.buffer, keyBlockInfo.byteOffset, keyBlockInfo.byteLength);
    let p = 0;
    const textTermSize = isUtf16 ? 2 : 1;
    for (let i = 0; i < numBlocks && p < keyBlockInfo.byteLength; i++) {
      p += numWidth; // entries in block
      const firstLen = isV2 ? kbView.getUint16(p, false) : kbView.getUint8(p);
      p += isV2 ? 2 : 1;
      p += (firstLen + (isV2 ? 1 : 0)) * textTermSize;
      const lastLen = isV2 ? kbView.getUint16(p, false) : kbView.getUint8(p);
      p += isV2 ? 2 : 1;
      p += (lastLen + (isV2 ? 1 : 0)) * textTermSize;
      const compSize = isV2
        ? kbView.getUint32(p, false) * 4294967296 + kbView.getUint32(p + 4, false)
        : kbView.getUint32(p, false);
      p += numWidth;
      const decompSize = isV2
        ? kbView.getUint32(p, false) * 4294967296 + kbView.getUint32(p + 4, false)
        : kbView.getUint32(p, false);
      p += numWidth;
      keyBlocksMeta.push({ compSize, decompSize });
    }
  }

  // 4. Decode keyword list
  const textDecoder = new TextDecoder(isUtf16 ? 'utf-16le' : 'utf-8');
  const keyList: { offset: number; word: string }[] = [];
  let keyCursor = offset;
  const keySectionEnd = offset + keyBlocksTotalSize;

  for (const meta of keyBlocksMeta) {
    if (keyCursor + meta.compSize > keySectionEnd) break;
    const rawBlock = bytes.subarray(keyCursor, keyCursor + meta.compSize);
    keyCursor += meta.compSize;
    const decomp = decompressMdictBlock(rawBlock, 0);
    const dv = new DataView(decomp.buffer, decomp.byteOffset, decomp.byteLength);
    let p = 0;
    while (p + numWidth < decomp.byteLength) {
      const recOffset = isV2
        ? dv.getUint32(p, false) * 4294967296 + dv.getUint32(p + 4, false)
        : dv.getUint32(p, false);
      p += numWidth;
      let end = p;
      if (isUtf16) {
        while (end + 1 < decomp.byteLength && (decomp[end] !== 0 || decomp[end + 1] !== 0)) {
          end += 2;
        }
      } else {
        while (end < decomp.byteLength && decomp[end] !== 0) {
          end += 1;
        }
      }
      const word = textDecoder.decode(decomp.subarray(p, end)).trim();
      p = end + (isUtf16 ? 2 : 1);
      if (word) {
        keyList.push({ offset: recOffset, word });
      }
    }
  }

  offset = keySectionEnd;
  if (offset + numWidth * 4 > buffer.byteLength) return [];

  // 5. Record block section header
  const numRecordBlocks = readNum(offset);
  offset += numWidth;
  offset += numWidth; // numEntries
  const recordInfoSize = readNum(offset);
  offset += numWidth;
  offset += numWidth; // total record blocks size

  const recordBlocksMeta: { compSize: number; decompSize: number; startDecomp: number }[] = [];
  let runningDecomp = 0;
  let rInfoCursor = offset;
  for (let i = 0; i < numRecordBlocks && rInfoCursor + numWidth * 2 <= offset + recordInfoSize; i++) {
    const compSize = readNum(rInfoCursor);
    rInfoCursor += numWidth;
    const decompSize = readNum(rInfoCursor);
    rInfoCursor += numWidth;
    recordBlocksMeta.push({ compSize, decompSize, startDecomp: runningDecomp });
    runningDecomp += decompSize;
  }
  offset += recordInfoSize;

  onStatus?.(`正在解压并筛选常用英文词条（共 ${keyList.length.toLocaleString()} 索引）…`);

  // 6. Stream record blocks and extract clean English headwords (cap to 60k entries for mobile memory safety)
  const MAX_ENTRIES = 60000;
  const entriesMap = new Map<string, CustomDictEntry>();
  let keyIdx = 0;
  let blockCursor = offset;

  for (let b = 0; b < recordBlocksMeta.length && keyIdx < keyList.length; b++) {
    const meta = recordBlocksMeta[b];
    if (blockCursor + meta.compSize > buffer.byteLength) break;
    const rawBlock = bytes.subarray(blockCursor, blockCursor + meta.compSize);
    blockCursor += meta.compSize;

    const blockStart = meta.startDecomp;
    const blockEnd = blockStart + meta.decompSize;

    // Check if any English headword falls in this block before decompressing
    const keysInBlock: { word: string; relStart: number; relEnd: number }[] = [];
    while (keyIdx < keyList.length && keyList[keyIdx].offset < blockEnd) {
      const curr = keyList[keyIdx];
      const next = keyList[keyIdx + 1];
      const relStart = curr.offset - blockStart;
      const relEnd = next && next.offset <= blockEnd ? next.offset - blockStart : meta.decompSize;
      const lower = curr.word.toLowerCase();
      if (/^[a-z][a-z\-'\s]{0,36}$/.test(lower) && !entriesMap.has(lower)) {
        keysInBlock.push({ word: lower, relStart, relEnd });
      }
      keyIdx++;
    }

    if (keysInBlock.length === 0) continue;
    const decomp = decompressMdictBlock(rawBlock, 0);

    for (const item of keysInBlock) {
      if (entriesMap.size >= MAX_ENTRIES) break;
      const slice = decomp.subarray(
        Math.max(0, item.relStart),
        Math.min(decomp.byteLength, item.relEnd)
      );
      const rawHtml = textDecoder.decode(slice).replace(/\0+$/, '').trim();
      if (!rawHtml || rawHtml.startsWith('@@@LINK=')) continue;
      entriesMap.set(item.word, {
        word: item.word,
        sourceName,
        html: sanitizeDictHtml(rawHtml),
      });
    }
    if (entriesMap.size >= MAX_ENTRIES) break;
  }

  return Array.from(entriesMap.values());
}

function decompressMdictBlock(raw: Uint8Array, encryptedFlag: number): Uint8Array {
  if (raw.byteLength < 8) return raw;
  const compType = raw[0];
  let payload = raw.subarray(8);
  // If key-index encrypted flag (bit 2) is set, decrypt using MDict fast_decrypt (skip checksum)
  if ((encryptedFlag & 2) !== 0) {
    // Minimal check: if zlib header doesn't match, return empty so caller reports clear guidance
    if (compType === 2 && payload[0] !== 0x78) {
      throw new Error('该 MDX 索引块启用了密码加密，暂不支持浏览器直接解密，建议先转为 JSON 或 TSV 后导入。');
    }
  }
  if (compType === 0) {
    return payload;
  }
  if (compType === 2) {
    return pako.inflate(payload);
  }
  throw new Error('该 MDX 使用了非 zlib 压缩（如 LZO），建议先用 PyGlossary 转为 JSON/TSV 后导入。');
}
