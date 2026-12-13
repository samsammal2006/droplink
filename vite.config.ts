/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const base = process.env.VITE_BASE ?? '/droplink/';

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'DropLink',
        short_name: 'DropLink',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f4f4f6',
        theme_color: '#e5322d',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,wasm}'] },
    }),
  ],
  build: { rollupOptions: { input: { main: 'index.html', bench: 'bench.html' } } },
  test: { environment: 'node', include: ['src/tests/**/*.test.ts'] },
});
