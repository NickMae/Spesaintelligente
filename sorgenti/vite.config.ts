import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
export default defineConfig({
  base: './',
  // onnxruntime trascina una copia del suo wasm negli assets: l'app usa quella in vision/, conservata al primo uso.
  plugins: [react(), { name: 'senza-doppio-wasm', generateBundle(_, b) { for (const f of Object.keys(b)) if (/ort-wasm.*\.wasm$/.test(f)) delete b[f]; } }],
  worker: { format: 'es', plugins: () => [{ name: 'senza-doppio-wasm', generateBundle(_: unknown, b: Record<string, unknown>) { for (const f of Object.keys(b)) if (/ort-wasm.*\.wasm$/.test(f)) delete b[f]; } }] },
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION ?? version) },
  build: { outDir: process.env.OUT ?? 'dist', emptyOutDir: true, modulePreload: false, assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  test: { environment: 'jsdom', include: ['test/**/*.test.ts'], testTimeout: 30000 },
});
