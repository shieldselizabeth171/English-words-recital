import type { ServerEnv, ServerQuotaInfo } from './types';

const COOKIE_NAME = 'lc_pub_quota';
const TOKEN_HEADER = 'X-LexiContext-Quota-Token';

interface QuotaPayload {
  d: string;
  c: number;
}

export interface QuotaCheckResult {
  allowed: boolean;
  quota: ServerQuotaInfo;
  token: string;
  setCookieHeader: string;
}

const ipDailyMap = new Map<string, { date: string; count: number }>();

export function getBeijingDateString(now: Date = new Date()): string {
  return new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function getDailyLimit(env: ServerEnv): number {
  const parsed = Number(env.PUBLIC_DAILY_LIMIT);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100) {
    return Math.floor(parsed);
  }
  return 5;
}

function getSecret(env: ServerEnv): string {
  return (
    (env.QUOTA_SECRET || '').trim() ||
    (env.LLM_API_KEY || '').trim() ||
    'lexicontext-default-dev-quota-secret'
  );
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function signString(input: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(input));
  return toBase64Url(new Uint8Array(sig));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signQuotaToken(payload: QuotaPayload, secret: string): Promise<string> {
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await signString(body, secret);
  return `${body}.${sig}`;
}

export async function verifyQuotaToken(token: string, secret: string): Promise<QuotaPayload | null> {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = await signString(body, secret);
  if (!constantTimeEqual(sig, expectedSig)) return null;
  const rawBytes = fromBase64Url(body);
  if (!rawBytes) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(rawBytes)) as QuotaPayload;
    if (typeof parsed?.d !== 'string' || typeof parsed?.c !== 'number' || parsed.c < 0) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!cookieHeader) return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    map[key] = decodeURIComponent(val);
  }
  return map;
}

function extractClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const realIp = req.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}

function buildCookieHeader(req: Request, token: string): string {
  const isHttps =
    req.url.startsWith('https://') ||
    req.headers.get('x-forwarded-proto') === 'https';
  if (isHttps) {
    return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Max-Age=172800`;
  }
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=172800`;
}

async function resolveCurrentUsed(req: Request, env: ServerEnv, today: string): Promise<number> {
  const secret = getSecret(env);
  const headerToken = req.headers.get(TOKEN_HEADER) || '';
  const cookies = parseCookies(req.headers.get('cookie'));
  const cookieToken = cookies[COOKIE_NAME] || '';

  let maxUsed = 0;
  for (const cand of [headerToken, cookieToken]) {
    if (!cand) continue;
    const verified = await verifyQuotaToken(cand, secret);
    if (verified && verified.d === today && verified.c > maxUsed) {
      maxUsed = verified.c;
    }
  }
  return maxUsed;
}

export async function readQuotaStatus(
  req: Request,
  env: ServerEnv,
  now: Date = new Date()
): Promise<ServerQuotaInfo> {
  const today = getBeijingDateString(now);
  const limit = getDailyLimit(env);
  const used = await resolveCurrentUsed(req, env, today);
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetDate: today,
  };
}

export async function consumeQuota(
  req: Request,
  env: ServerEnv,
  now: Date = new Date()
): Promise<QuotaCheckResult> {
  const today = getBeijingDateString(now);
  const limit = getDailyLimit(env);
  const secret = getSecret(env);
  const used = await resolveCurrentUsed(req, env, today);

  // Per-IP coarse abuse shield to stop cookie-clearing scripts
  const ip = extractClientIp(req);
  const ipCeiling = Math.max(limit * 4, 20);
  const ipRec = ipDailyMap.get(ip);
  const ipCount = ipRec && ipRec.date === today ? ipRec.count : 0;

  if (used >= limit || (ip !== 'unknown' && ipCount >= ipCeiling)) {
    const token = await signQuotaToken({ d: today, c: Math.max(used, limit) }, secret);
    return {
      allowed: false,
      quota: {
        used: Math.min(used, limit),
        limit,
        remaining: 0,
        resetDate: today,
      },
      token,
      setCookieHeader: buildCookieHeader(req, token),
    };
  }

  const nextUsed = used + 1;
  if (ip !== 'unknown') {
    if (ipDailyMap.size > 5000) ipDailyMap.clear();
    ipDailyMap.set(ip, { date: today, count: ipCount + 1 });
  }

  const token = await signQuotaToken({ d: today, c: nextUsed }, secret);
  return {
    allowed: true,
    quota: {
      used: nextUsed,
      limit,
      remaining: Math.max(0, limit - nextUsed),
      resetDate: today,
    },
    token,
    setCookieHeader: buildCookieHeader(req, token),
  };
}
