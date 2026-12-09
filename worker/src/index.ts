import { getBeijingDateString } from '../../api-core/rateLimit';
import { handleApiRequest } from '../../api-core/router';
import type { ServerEnv } from '../../api-core/types';

export interface CloudflareWorkerEnv extends ServerEnv {
  ASSETS?: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: CloudflareWorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const cleanPath = url.pathname.replace(/\/+$/, '');

    if (request.method === 'GET' && cleanPath === '/api/news-feed' && env.ASSETS) {
      try {
        const assetRes = await env.ASSETS.fetch(
          new Request(new URL('/data/daily-news.json', url.origin).toString())
        );
        if (assetRes.ok) {
          const snapshot = (await assetRes.json()) as {
            date?: string;
            isSeedFallback?: boolean;
            articles?: unknown[];
          };
          if (
            snapshot &&
            !snapshot.isSeedFallback &&
            Array.isArray(snapshot.articles) &&
            snapshot.articles.length > 0 &&
            snapshot.date === getBeijingDateString()
          ) {
            return handleApiRequest(request, env, { preloadedNewsSnapshot: snapshot });
          }
        }
      } catch {
        // Fall through cleanly to lightweight RSS snapshot
      }
    }

    if (cleanPath.startsWith('/api/') || !env.ASSETS) {
      return handleApiRequest(request, env, { lightweightNews: true });
    }

    return env.ASSETS.fetch(request);
  },
};
