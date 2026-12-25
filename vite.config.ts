import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { include: ['tesseract.js'] },
  test: { environment: 'jsdom', globals: true, setupFiles: 'src/test-setup.ts', include: ['src/**/*.test.{ts,tsx}'] },
});
