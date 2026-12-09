import { describe, expect, it, vi } from 'vitest';
import { handleGeneratePassage, verifyServerWordCoverage } from '../generatePassage';
import { extractArticleFromHtml, extractParagraphsFromHtmlFragment } from '../readabilityExtract';
import { handleApiRequest } from '../router';
import { consumeQuota, getBeijingDateString, signQuotaToken, verifyQuotaToken } from '../rateLimit';
import { assertSafePublicUrl } from '../urlSafety';
import workerEntry from '../../worker/src/index';

describe('Serverless SSRF safety guard', () => {
  it('blocks localhost, private IPv4/IPv6, link-local metadata, and non-http protocols', () => {
    expect(() => assertSafePublicUrl('http://localhost:3000')).toThrow();
    expect(() => assertSafePublicUrl('http://127.0.0.1/secret')).toThrow();
    expect(() => assertSafePublicUrl('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => assertSafePublicUrl('http://10.0.0.1/admin')).toThrow();
    expect(() => assertSafePublicUrl('http://192.168.1.1')).toThrow();
    expect(() => assertSafePublicUrl('http://[::1]/')).toThrow();
    expect(() => assertSafePublicUrl('file:///etc/passwd')).toThrow();
    expect(() => assertSafePublicUrl('https://user:pass@example.com/a')).toThrow();

    const safe = assertSafePublicUrl('https://www.theguardian.com/science/2026/article');
    expect(safe.hostname).toBe('www.theguardian.com');
  });
});

describe('Public quota HMAC rate limiter', () => {
  it('signs, verifies, decrements daily quota, and returns not allowed once limit reached', async () => {
    const secret = 'test-quota-secret-123';
    const token = await signQuotaToken({ d: '2026-12-09', c: 2 }, secret);
    const verified = await verifyQuotaToken(token, secret);
    expect(verified).toEqual({ d: '2026-12-09', c: 2 });
    expect(await verifyQuotaToken(token + 'tampered', secret)).toBeNull();

    const env = {
      PUBLIC_DAILY_LIMIT: '3',
      QUOTA_SECRET: secret,
    };

    let currentToken = '';
    const fixedNow = new Date('2026-12-09T04:00:00Z'); // 2026-12-09 Beijing
    for (let step = 1; step <= 3; step++) {
      const req = new Request('https://example.com/api/generate-passage', {
        method: 'POST',
        headers: {
          'x-forwarded-for': '203.0.113.10',
          ...(currentToken ? { 'X-LexiContext-Quota-Token': currentToken } : {}),
        },
      });
      const res = await consumeQuota(req, env, fixedNow);
      expect(res.allowed).toBe(true);
      expect(res.quota.used).toBe(step);
      expect(res.quota.remaining).toBe(3 - step);
      currentToken = res.token;
    }

    const blockedReq = new Request('https://example.com/api/generate-passage', {
      method: 'POST',
      headers: {
        'x-forwarded-for': '203.0.113.10',
        'X-LexiContext-Quota-Token': currentToken,
      },
    });
    const blocked = await consumeQuota(blockedReq, env, fixedNow);
    expect(blocked.allowed).toBe(false);
    expect(blocked.quota.remaining).toBe(0);
  });
});

describe('Server passage generator & coverage auto-repair', () => {
  it('checks suffix coverage accurately and performs 1 automatic repair pass when words are omitted', async () => {
    const cov = verifyServerWordCoverage(
      'Researchers advocates resilient policies and scrutinized outcomes.',
      ['advocate', 'resilient', 'scrutiny', 'pragmatic']
    );
    expect(cov.coveredWords).toEqual(['advocate', 'resilient']);
    expect(cov.missingWords).toEqual(['scrutiny', 'pragmatic']);

    const fetchMock = vi
      .fn()
      // First call omits 'pragmatic'
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'First Draft',
                        content: 'Resilient planners advocate careful scrutiny.',
                        prompt: 'Why does scrutiny matter?',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // Repair call adds 'pragmatic'
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'Repaired Final Draft',
                        content: 'Resilient planners advocate pragmatic solutions under public scrutiny.',
                        prompt: 'Why does pragmatic design matter?',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    vi.stubGlobal('fetch', fetchMock);
    try {
      const req = new Request('https://example.com/api/generate-passage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
        body: JSON.stringify({
          targetWords: ['resilient', 'advocate', 'pragmatic', 'scrutiny'],
          topic: 'Urban Policy',
          style: 'editorial',
        }),
      });

      const res = await handleGeneratePassage(req, {
        LLM_API_KEY: 'AQ.mock-key',
        PUBLIC_DAILY_LIMIT: '5',
        QUOTA_SECRET: 'repair-test-secret',
      });

      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(res.body.title).toBe('Repaired Final Draft');
      expect(res.body.missingWords).toEqual([]);
      // Repair pass must NOT deduct a second quota unit!
      expect((res.body.quota as { used: number; remaining: number }).used).toBe(1);
      expect((res.body.quota as { used: number; remaining: number }).remaining).toBe(4);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('handles /api/health endpoint cleanly via router for custom-llm and Workers AI', async () => {
    const req = new Request('https://example.com/api/health', { method: 'GET' });
    const res = await handleApiRequest(req, { LLM_API_KEY: 'sk-test', PUBLIC_DAILY_LIMIT: '5' });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      aiConfigured: boolean;
      aiProvider: string;
      dailyLimit: number;
    };
    expect(data.ok).toBe(true);
    expect(data.aiConfigured).toBe(true);
    expect(data.aiProvider).toBe('custom-llm');
    expect(data.dailyLimit).toBe(5);

    const workersAiRes = await handleApiRequest(req, {
      AI: { run: async () => ({ response: '{}' }) },
      PUBLIC_DAILY_LIMIT: '5',
    });
    expect(workersAiRes.status).toBe(200);
    const cfData = (await workersAiRes.json()) as {
      ok: boolean;
      aiConfigured: boolean;
      aiProvider: string;
    };
    expect(cfData.ok).toBe(true);
    expect(cfData.aiConfigured).toBe(true);
    expect(cfData.aiProvider).toBe('cloudflare-workers-ai');
  });

  it('reflects same-origin workers.dev requests even when ALLOWED_ORIGINS lists another origin', async () => {
    const req = new Request('https://lexicontext.demo.workers.dev/api/health', {
      method: 'GET',
      headers: { Origin: 'https://lexicontext.demo.workers.dev' },
    });
    const res = await handleApiRequest(req, {
      ALLOWED_ORIGINS: 'https://shieldselizabeth171.github.io',
      LLM_API_KEY: 'sk-test',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://lexicontext.demo.workers.dev');
  });

  it('generates passages using free Cloudflare Workers AI binding, repairs omitted words once, and maps 3036 errors', async () => {
    const aiRunMock = vi
      .fn()
      // First pass wrapped in <think> + choices[0].message.content omitting 'scrutiny'
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content:
                '<think>drafting silently</think>```json\n' +
                JSON.stringify({
                  title: 'Coastal Grid Draft',
                  content: 'Resilient planners advocate pragmatic energy reforms.',
                  prompt: 'How do pragmatic grids stay resilient?',
                }) +
                '\n```',
            },
          },
        ],
      })
      // Second repair pass returned as parsed object in `response`
      .mockResolvedValueOnce({
        response: {
          title: 'Coastal Grid Final',
          content: 'Resilient planners advocate pragmatic reforms under public scrutiny.',
          prompt: 'Why does scrutiny strengthen resilient systems?',
        },
      });

    const req = new Request('https://lexicontext.demo.workers.dev/api/generate-passage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.88' },
      body: JSON.stringify({
        targetWords: ['resilient', 'advocate', 'pragmatic', 'scrutiny'],
        topic: 'Energy Policy',
        style: 'editorial',
      }),
    });

    const res = await handleGeneratePassage(req, {
      AI: { run: aiRunMock },
      PUBLIC_DAILY_LIMIT: '5',
      QUOTA_SECRET: 'workers-ai-secret',
    });

    expect(res.status).toBe(200);
    expect(aiRunMock).toHaveBeenCalledTimes(2);
    expect(aiRunMock.mock.calls[0][0]).toBe('@cf/zai-org/glm-4.7-flash');
    expect(res.body.title).toBe('Coastal Grid Final');
    expect(res.body.missingWords).toEqual([]);
    expect((res.body.quota as { used: number; remaining: number }).used).toBe(1);
    expect((res.body.quota as { used: number; remaining: number }).remaining).toBe(4);

    // Verify 3036 daily neurons exhausted error maps cleanly
    const exhaustedReq = new Request('https://lexicontext.demo.workers.dev/api/generate-passage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.89' },
      body: JSON.stringify({ targetWords: ['resilient'], topic: 'Test' }),
    });
    await expect(
      handleGeneratePassage(exhaustedReq, {
        AI: {
          run: vi.fn().mockRejectedValueOnce({ code: 3036, message: 'Daily free allocation of 10,000 neurons exceeded' }),
        },
        QUOTA_SECRET: 'workers-ai-secret',
      })
    ).rejects.toThrow('10,000 Neurons');
  });
});

describe('Cloudflare Worker full-stack entry & CPU-safe HTML extraction', () => {
  it('serves same-day static daily-news.json via ASSETS binding and forwards SPA routes', async () => {
    const today = getBeijingDateString();
    const snapshot = {
      generatedAt: new Date().toISOString(),
      date: today,
      articles: [{ id: 'a1', title: 'Sample News', content: 'Hello world', wordCount: 2 }],
    };

    const assetsFetch = vi.fn(async (input: RequestInfo | URL) => {
      const targetUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (targetUrl.endsWith('/data/daily-news.json')) {
        return new Response(JSON.stringify(snapshot), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('<html>SPA Shell</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    });

    const env = {
      LLM_API_KEY: 'AQ.worker-key',
      ALLOWED_ORIGINS: 'https://shieldselizabeth171.github.io',
      ASSETS: { fetch: assetsFetch },
    };

    const newsReq = new Request('https://lexicontext.demo.workers.dev/api/news-feed', {
      method: 'GET',
      headers: { Origin: 'https://lexicontext.demo.workers.dev' },
    });
    const newsRes = await workerEntry.fetch(newsReq, env);
    expect(newsRes.status).toBe(200);
    expect(newsRes.headers.get('Access-Control-Allow-Origin')).toBe('https://lexicontext.demo.workers.dev');
    expect(newsRes.headers.get('Cache-Control')).toContain('s-maxage=3600');
    const newsBody = (await newsRes.json()) as { date: string; articles: unknown[] };
    expect(newsBody.date).toBe(today);
    expect(newsBody.articles).toHaveLength(1);

    const spaReq = new Request('https://lexicontext.demo.workers.dev/reading', { method: 'GET' });
    const spaRes = await workerEntry.fetch(spaReq, env);
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toBe('<html>SPA Shell</html>');
  });

  it('strips heavy inline script/style/svg blocks before linkedom parsing and extracts RSS HTML fragments cleanly', () => {
    const noisyHtml = `
      <!doctype html>
      <html>
        <head>
          <style>.hero { color: red; }</style>
          <script>window.__HUGE__ = "${'x'.repeat(2000)}";</script>
        </head>
        <body>
          <svg viewBox="0 0 100 100"><path d="M0 0h100v100z"/></svg>
          <article>
            <h1>Resilient Urban Design Matters</h1>
            <p>Urban planners across coastal regions are redesigning transit corridors to absorb extreme rainfall and stabilize public infrastructure.</p>
            <p>Careful investment in shaded greenways strengthens ecological resilience while improving everyday neighborhood mobility for residents.</p>
          </article>
        </body>
      </html>
    `;
    const extracted = extractArticleFromHtml(noisyHtml, 'https://example.com/article');
    expect(extracted).not.toBeNull();
    expect(extracted?.content).toContain('Urban planners across coastal regions');
    expect(extracted?.content).not.toContain('window.__HUGE__');

    const fragment =
      '<p>Subscribe now</p><p>Scientists measured synchronized neural waves across sleeping volunteers using non-invasive sensors overnight.</p><p>The findings demonstrate how spaced intervals consolidate subtle academic vocabulary into durable long-term memory.</p>';
    const paras = extractParagraphsFromHtmlFragment(fragment);
    expect(paras).toHaveLength(2);
    expect(paras[0]).toContain('Scientists measured synchronized neural waves');
  });
});
