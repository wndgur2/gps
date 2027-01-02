import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'
import { VitePWA } from 'vite-plugin-pwa'
// 미리 받아 둘 파일. 도표와 Word 읽기처럼 가끔 쓰는 큰 것은 처음 쓸 때 받아서 저장한다.
const core = new Set(), RARE = /node_modules\/(mermaid|mammoth)\//
const reach = { name: 'core-files', generateBundle(_, out) { const go = (f) => { const c = out[f]; if (!c || core.has(f)) return; core.add(f); c.imports?.forEach(go); c.dynamicImports?.forEach((d) => !RARE.test(out[d]?.facadeModuleId ?? '') && go(d)) }; for (const c of Object.values(out)) if (c.isEntry) go(c.fileName) } }
const sameOrigin = (dir) => new RegExp(`^${'https?://[^/]+'}/${dir}/`)
export default defineConfig({
  build: { target: ['chrome123', 'safari17.5', 'firefox129'], chunkSizeWarningLimit: 2000 },
  plugins: [solid(), reach, VitePWA({
    registerType: 'autoUpdate',
    manifest: { name: '인시핏', short_name: '인시핏', lang: 'ko', display: 'standalone', start_url: '/', background_color: '#fcfaf6', theme_color: '#fcfaf6', icons: [
      // Chrome은 주소가 같으면 아이콘이 바뀐 줄 모른다. 로고를 바꿀 때는 파일 이름도 바꾼다.
      { src: '/logo-192.png', sizes: '192x192', type: 'image/png' }, { src: '/logo-512.png', sizes: '512x512', type: 'image/png' }, { src: '/logo-mask-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }], shortcuts: [{ name: '새 목표', url: '/#new/goal' }, { name: '검색', url: '/#search' }] },
    workbox: {
      globPatterns: ['**/*.{js,css,html,svg,jpg}'], maximumFileSizeToCacheInBytes: 4e6, manifestTransforms: [(list) => ({ manifest: list.filter((e) => !/^assets\/.*\.js$/.test(e.url) || core.has(e.url)), warnings: [] })],
      navigateFallbackDenylist: [/^\/(api|auth|mcp|oauth|authorize|token|register|revoke|files|p|f|healthz|privacy|delete-account|app\.apk|\.well-known)(\/|$|\?)/],
      runtimeCaching: [{ urlPattern: sameOrigin('files'), handler: 'CacheFirst', options: { cacheName: 'photos', cacheableResponse: { statuses: [200] } } }, { urlPattern: sameOrigin('assets'), handler: 'CacheFirst', options: { cacheName: 'parts', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 300 } } }],
    },
  })],
})
