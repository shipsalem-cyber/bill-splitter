import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      // A new version waits until the app is closed, so it never reloads during a receipt.
      registerType: 'prompt',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Bill Splitter',
        short_name: 'Bill Splitter',
        description: 'Split receipts from a trip and settle up once. Everything stays on your device.',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1a1a19',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        clientsClaim: true,
        globIgnores: ['ocr/**'],
        // The receipt reader is large, so it is kept from its first use, not from the first visit.
        runtimeCaching: [{
          urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes('/ocr/'),
          handler: 'CacheFirst',
          options: { cacheName: 'receipt-reader-7', cacheableResponse: { statuses: [200] } },
        }],
      },
    }),
  ],
  optimizeDeps: { include: ['tesseract.js'] },
  test: { environment: 'jsdom', globals: true, setupFiles: 'src/test-setup.ts', include: ['src/**/*.test.{ts,tsx}'] },
});
