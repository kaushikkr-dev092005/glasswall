import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import { assertLiveConfig } from '../../scripts/live-config';

const root = fileURLToPath(new URL('.', import.meta.url));
const workspace = resolve(root, '../..');

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, workspace);
  if (mode === 'live') assertLiveConfig(env);
  return {
    root, envDir: workspace, base: './',
    plugins: [react(), tailwind(), {
      name: 'glasswall-manifest',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify({
          manifest_version: 3,
          name: 'GlassWall — Private AI',
          description: 'Review locally abstracted data before any cloud inference.',
          version: '1.0.0',
          minimum_chrome_version: '139',
          permissions: ['activeTab', 'scripting', 'contextMenus', 'sidePanel', 'storage'],
          background: { service_worker: 'background.js', type: 'module' },
          action: { default_title: 'GlassWall', default_popup: 'popup.html' },
          side_panel: { default_path: 'index.html' },
          incognito: 'not_allowed',
          content_security_policy: { extension_pages: "script-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; connect-src 'self';" },
          ...(env.VITE_EXTENSION_PUBLIC_KEY ? { key: env.VITE_EXTENSION_PUBLIC_KEY } : {}),
        }, null, 2) });
      },
    }],
    build: {
      target: 'chrome139',
      rollupOptions: {
        input: {
          panel: resolve(root, 'index.html'), popup: resolve(root, 'popup.html'),
          background: resolve(root, 'src/background.ts'), content: resolve(root, 'src/content.ts'),
        },
        output: { entryFileNames: '[name].js' },
      },
    },
  };
});
