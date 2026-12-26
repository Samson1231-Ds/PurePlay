import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:3199'
    }
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true
  }
});
