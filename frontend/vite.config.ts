import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { attachAssistant } from './scripts/ai/api.mjs';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), {
    name:'yumai-local-assistant',
    configureServer: attachAssistant,
    configurePreviewServer: attachAssistant,
  }],
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          echarts: ['echarts'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
});
