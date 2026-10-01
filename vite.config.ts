/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

const engineEntry = fileURLToPath(new URL('./packages/engine/src/index.ts', import.meta.url));

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@before-you-paste/engine': engineEntry,
    },
  },
  plugins: [
    preact(),
    VitePWA({
      injectRegister: null,
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        name: 'Before You Paste',
        short_name: 'Before You Paste',
        description:
          'See what a command does, in plain English, before you paste it into Terminal, PowerShell, or the Run box.',
        theme_color: '#10151c',
        background_color: '#10151c',
        display: 'standalone',
        start_url: './',
        scope: './',
        lang: 'en',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,txt}'],
        navigateFallback: 'index.html',
        runtimeCaching: [],
        // Same-origin app shell only. This tool never calls an API.
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'extension/**/*.test.ts', 'packages/**/*.test.ts'],
  },
});
