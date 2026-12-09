import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const isRootHostedPlatform = Boolean(
    process.env.VERCEL ||
      process.env.WORKERS_CI ||
      process.env.CF_PAGES ||
      process.env.CLOUDFLARE_WORKERS
  );
  const base =
    process.env.VITE_BASE_PATH ||
    (isRootHostedPlatform ? '/' : mode === 'production' ? '/English-words-recital/' : '/');
  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.svg'],
        manifest: {
          name: 'LexiContext 词境 · 语境背单词',
          short_name: 'LexiContext',
          description: '语境段落精读与 FSRS 科学闪卡双模式英语背单词工具',
          theme_color: '#1B4D3E',
          background_color: '#FAF8F3',
          display: 'standalone',
          orientation: 'any',
          scope: base,
          start_url: base,
          icons: [
            {
              src: 'favicon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /\/data\/daily-news\.json$/,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'daily-news-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 2,
                  maxAgeSeconds: 60 * 60 * 24,
                },
              },
            },
            {
              urlPattern: /\/data\/.*\.json$/,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'vocab-data-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
          ],
        },
      }),
    ],
    test: {
      globals: true,
      environment: 'node',
      include: ['src/**/*.test.ts', 'api-core/**/*.test.ts'],
    },
  };
});
