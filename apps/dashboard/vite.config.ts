import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import { assertLiveConfig } from '../../scripts/live-config';

const root = fileURLToPath(new URL('.', import.meta.url));
const workspace = resolve(root, '../..');

export default defineConfig(({ mode }) => {
  if (mode === 'live') assertLiveConfig(loadEnv(mode, workspace));
  return {
    root, envDir: workspace, plugins: [react(), tailwind()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/@firebase/firestore/') || id.includes('/node_modules/firebase/firestore/')) return 'firestore';
            if (id.includes('/node_modules/@firebase/') || id.includes('/node_modules/firebase/')) return 'firebase';
            if (id.includes('/node_modules/recharts/') || id.includes('/node_modules/d3-')) return 'charts';
          },
        },
      },
    },
  };
});
