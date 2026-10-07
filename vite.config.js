import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  preview: { port: 4185, strictPort: true, host: true },
  server: { port: 5185, host: true },
});
