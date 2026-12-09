import { fetchAndExtractUrl } from './fetchUrl';
import {
  handleGeneratePassage,
  isServerAiConfigured,
  resolveServerAiProvider,
} from './generatePassage';
import { buildLiveNewsSnapshot } from './newsFeed';
import { getDailyLimit, readQuotaStatus } from './rateLimit';
import type { ServerEnv } from './types';

function resolveCorsHeaders(req: Request, env: ServerEnv): Record<string, string> {
  const origin = req.headers.get('origin');
  const allowedRaw = (env.ALLOWED_ORIGINS || '').trim();
  let requestOrigin = '';
  try {
    requestOrigin = new URL(req.url).origin;
  } catch {
    requestOrigin = '';
  }

  let allowOrigin = '*';

  if (origin && requestOrigin && origin.replace(/\/+$/, '') === requestOrigin) {
    allowOrigin = origin;
  } else if (allowedRaw && origin) {
    const allowList = allowedRaw
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    const cleanOrigin = origin.replace(/\/+$/, '');
    if (allowList.includes('*') || allowList.includes(cleanOrigin)) {
      allowOrigin = origin;
    } else {
      allowOrigin = allowList[0] || origin;
    }
  } else if (origin) {
    allowOrigin = origin;
  }

  const headers: Record<string, string> = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-LexiContext-Quota-Token',
    'Access-Control-Expose-Headers': 'X-LexiContext-Quota-Token',
    Vary: 'Origin',
  };

  if (allowOrigin !== '*') {
    headers['Access-Control-Allow-Credentials'] = 'true';
  }

  return headers;
}

function jsonResponse(
  req: Request,
  env: ServerEnv,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...resolveCorsHeaders(req, env),
      ...extraHeaders,
    },
  });
}

export interface ApiRequestOptions {
  lightweightNews?: boolean;
  preloadedNewsSnapshot?: unknown;
}

/**
 * Platform-agnostic Web Standard API router usable by Vercel Serverless,
 * Cloudflare Workers, and local Node test servers.
 */
export async function handleApiRequest(
  req: Request,
  env: ServerEnv = {},
  options: ApiRequestOptions = {}
): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: resolveCorsHeaders(req, env),
    });
  }

  try {
    if (req.method === 'GET' && path.endsWith('/api/health')) {
      const quota = await readQuotaStatus(req, env);
      return jsonResponse(req, env, 200, {
        ok: true,
        aiConfigured: isServerAiConfigured(env),
        aiProvider: resolveServerAiProvider(env),
        dailyLimit: getDailyLimit(env),
        quota,
      });
    }

    if (req.method === 'GET' && path.endsWith('/api/news-feed')) {
      const snapshot =
        options.preloadedNewsSnapshot !== undefined
          ? options.preloadedNewsSnapshot
          : await buildLiveNewsSnapshot({ hydrateHtml: !options.lightweightNews });
      return jsonResponse(req, env, 200, snapshot, {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=7200',
      });
    }

    if (req.method === 'POST' && path.endsWith('/api/fetch-url')) {
      const body = (await req.json().catch(() => ({}))) as { url?: string };
      const extracted = await fetchAndExtractUrl(String(body?.url || ''));
      return jsonResponse(req, env, 200, extracted);
    }

    if (req.method === 'POST' && path.endsWith('/api/generate-passage')) {
      const result = await handleGeneratePassage(req, env);
      const extraHeaders: Record<string, string> = {};
      if (result.token) {
        extraHeaders['X-LexiContext-Quota-Token'] = result.token;
      }
      if (result.setCookieHeader) {
        extraHeaders['Set-Cookie'] = result.setCookieHeader;
      }
      return jsonResponse(req, env, result.status, result.body, extraHeaders);
    }

    return jsonResponse(req, env, 404, { error: 'Not Found' });
  } catch (err) {
    const message = err instanceof Error ? err.message : '服务器处理失败';
    return jsonResponse(req, env, 400, { error: message });
  }
}
