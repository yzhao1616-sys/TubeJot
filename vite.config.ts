import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  server: { watch: { ignored: ['**/recovery/**', '**/test-results/**'] } },
  build: { rollupOptions: { input: { newtab: 'index.html', sidepanel: 'sidepanel.html' } } },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
