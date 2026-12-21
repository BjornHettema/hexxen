import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

function resolveCommitSha(): string {
  const fromEnv = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.CF_PAGES_COMMIT_SHA ?? '';
  if (fromEnv.trim()) return fromEnv.trim().slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().slice(0, 7) || 'local';
  } catch {
    return 'local';
  }
}

const buildStamp = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const appVersion = `v0.7 · ${resolveCommitSha()} · ${buildStamp}`;

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Hexxen',
        short_name: 'Hexxen',
        description: 'The bar version of Mexxen, on your phone.',
        lang: 'nl',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#120d0a',
        theme_color: '#120d0a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: ['/push-sw.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,wasm}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
