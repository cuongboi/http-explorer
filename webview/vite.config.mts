import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Builds a single IIFE bundle + CSS that the webview loads with a CSP nonce.
export default defineConfig({
  root: r('.'),
  plugins: [svelte()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  resolve: {
    alias: { '@shared': r('../src/shared'), '@core': r('../src/core') },
  },
  build: {
    outDir: r('../dist/webview'),
    emptyOutDir: true,
    target: 'es2022',
    cssCodeSplit: false,
    lib: { entry: r('src/main.ts'), name: 'HttpExplorer', formats: ['iife'], fileName: () => 'index.js', cssFileName: 'index' },
    rollupOptions: { output: { assetFileNames: 'index[extname]' } },
  },
});
