import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  build: { target: ['chrome123', 'safari17.5', 'firefox129'] },
  plugins: [solid(), VitePWA({
    registerType: 'autoUpdate',
    manifest: { name: 'GPS', short_name: 'GPS', lang: 'ko', display: 'standalone', start_url: '/', background_color: '#fcfaf6', theme_color: '#fcfaf6', icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }] },
    workbox: { globPatterns: ['**/*.{js,css,html,svg,jpg}'], navigateFallbackDenylist: [/^\/(api|mcp|oauth|authorize|token|register|revoke|files|healthz|\.well-known)/], runtimeCaching: [{ urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/files/'), handler: 'CacheFirst', options: { cacheName: 'photos', cacheableResponse: { statuses: [200] } } }] },
  })],
})
