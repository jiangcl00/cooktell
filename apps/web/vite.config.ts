import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// base './' → the built site works from any sub-path, e.g. https://<user>.github.io/cooktell/
export default defineConfig({
  base: './',
  plugins: [react()],
  // the plain build of the engine that reads receipts: half the size of the one with graphics card support
  resolve: { alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' }] },
  worker: { format: 'es' },
  optimizeDeps: { include: ['@paddleocr/paddleocr-js', '@techstark/opencv-js'] },
  build: { target: 'es2020', sourcemap: true },
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
});
