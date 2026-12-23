import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backendHost = process.env.VITE_PROXY_TARGET || '127.0.0.1:8010';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5180,
    proxy: {
      '/api': {
        target: `http://${backendHost}`,
        changeOrigin: true,
      },
      '/ws': {
        target: `ws://${backendHost}`,
        ws: true,
        changeOrigin: true,
      },
      '/media': {
        target: `http://${backendHost}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
