import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const repositoryRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: resolve(repositoryRoot, 'apps/copilotkit-web'),
  base: './',
  plugins: [react()],
  build: {
    outDir: resolve(repositoryRoot, 'apps/web/copilot'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022'
  },
  server: {
    host: '127.0.0.1',
    port: 4180,
    strictPort: true,
    fs: {
      allow: [repositoryRoot]
    }
  },
  preview: {
    host: '127.0.0.1',
    port: 4180,
    strictPort: true
  }
});
