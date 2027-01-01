import express from 'express'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js'
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { DATA, save, since, getRev, events, backup, tend, sweep, raw, history } from './db.js'
import { widget, widgetPage, quick, unfurl, pub, fileHead, keepFile } from './web.js'
import { provider, approve, signedIn, signIn, signOut, checkPassword, hasPassword, tidy } from './auth.js'
import { mcp } from './mcp.js'

const PORT = +(process.env.PORT || 8089), ORIGINS = (process.env.ORIGINS || `http://localhost:${PORT}`).split(',').map((o) => new URL(o.trim()))
const app = express(); app.disable('x-powered-by'); app.set('trust proxy', 1)
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src 'self' https:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'" }); if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000'); next() })
app.get('/healthz', (q, r) => r.json({ ok: true }))

// 주소마다 OAuth 안내를 따로 준다
const sites = new Map(ORIGINS.map((o) => { const url = new URL('/mcp', o); return [o.host, { router: mcpAuthRouter({ provider, issuerUrl: o, resourceServerUrl: url, resourceName: 'GPS', scopesSupported: ['gps'] }), bearer: requireBearerAuth({ verifier: provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(url) }) }] }))
const site = (req) => sites.get(req.headers.host) ?? sites.values().next().value
app.use((q, r, n) => site(q).router(q, r, n))
app.post('/oauth/approve', express.urlencoded({ extended: false, limit: '4kb' }), approve)
app.all('/mcp', (q, r, n) => site(q).bearer(q, r, n), express.json({ limit: '4mb' }), async (req, res) => {
  if (req.method !== 'POST') return res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null })
  const s = mcp(), t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => { t.close(); s.close() }); await s.connect(t); await t.handleRequest(req, res, req.body)
})

app.use(pub)

// 앱 API. 쿠키 로그인만 받고, 다른 사이트에서 보낸 요청은 거절한다.
const api = express.Router()
api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); const o = req.headers.origin; if (req.method !== 'GET' && o && (!URL.canParse(o) || new URL(o).host !== req.headers.host)) return res.status(403).json({ error: '다른 사이트의 요청입니다' }); next() })
api.get('/me', (q, r) => r.json({ gps: true, ready: hasPassword(), ok: !!signedIn(q) }))
api.post('/login', express.json({ limit: '4kb' }), (q, r) => { const v = checkPassword(q.body?.password, q.ip); if (v === 'ok') { signIn(q, r); return r.json({ ok: true }) } r.status(v === 'wait' ? 429 : 401).json({ error: v === 'wait' ? '너무 많이 시도했습니다. 15분 뒤에 다시 해주세요.' : '비밀번호가 맞지 않습니다.' }) })
api.use((q, r, n) => signedIn(q) ? n() : r.status(401).json({ error: '로그인이 필요합니다' }))
api.post('/logout', (q, r) => { signOut(q, r); r.json({ ok: true }) })
api.post('/sync', express.json({ limit: '60mb' }), (q, r) => { const { since: s, changes } = q.body ?? {}; if (!Number.isInteger(s) || !Array.isArray(changes)) return r.status(400).json({ error: '형식이 올바르지 않습니다' }); if (changes.length) try { save(changes, 'app') } catch (e) { return r.status(400).json({ error: e.message }) } r.json({ rev: getRev(), items: since(s > getRev() ? 0 : s) }) })
api.get('/events', (q, r) => { r.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' }); r.flushHeaders(); const f = (v) => r.write(`data: ${v}\n\n`), k = setInterval(() => signedIn(q) ? r.write(':\n\n') : r.end(), 25000); f(getRev()); events.on('rev', f); q.on('close', () => { clearInterval(k); events.off('rev', f) }) })
// 위젯과 네이티브 앱
const tag = (q, r, v) => { const e = `W/"${createHash('sha1').update(JSON.stringify(v)).digest('base64url')}"`; r.set({ ETag: e, 'Cache-Control': 'private, no-cache' }); q.headers['if-none-match'] === e ? r.status(304).end() : r.json(v) }
api.get('/widget', (q, r) => /^\d{4}-\d\d-\d\d$/.test(q.query.on) && !isNaN(Date.parse(q.query.on)) ? tag(q, r, widget(q.query.on)) : r.status(400).json({ error: 'on에 날짜가 필요합니다' }))
api.get('/widget/page/:id', (q, r) => { const v = widgetPage(q.params.id); v ? tag(q, r, v) : r.status(404).json({ error: '없는 페이지입니다' }) })
api.post('/quick', express.json({ limit: '1mb' }), (q, r) => { try { r.json({ ok: true, id: quick(q.body ?? {}) }) } catch (e) { r.status(400).json({ error: e.message }) } })
api.post('/upload', express.raw({ type: () => true, limit: '100mb' }), (q, r) => Buffer.isBuffer(q.body) && q.body.length ? r.json({ url: keepFile(q.body, String(q.query.name ?? '')) }) : r.status(400).json({ error: '빈 파일입니다' }))
api.get('/unfurl', async (q, r) => { try { r.json(await unfurl(String(q.query.url))) } catch { r.status(422).json({ error: '미리보기를 가져오지 못했어요' }) } })
api.get('/history/:id', (q, r) => raw(q.params.id) ? r.json(history(q.params.id, 100)) : r.status(404).json({ error: '없는 항목입니다' }))
api.use((q, r) => r.status(404).json({ error: '없는 주소입니다' }))
app.use('/api', api)
app.use('/files', (q, r, n) => signedIn(q) ? n() : r.sendStatus(401), express.static(join(DATA, 'files'), { immutable: true, maxAge: '1y', index: false, cacheControl: true, setHeaders: (r, p) => { r.set('Cache-Control', 'private, max-age=31536000, immutable'); fileHead(r, p) } }), (q, r) => r.sendStatus(404))
app.use(express.static('dist', { setHeaders: (r, p) => r.set('Cache-Control', p.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache') }))
app.use((e, q, r, n) => { if (r.headersSent) return n(e); if (!e.status) console.error(e.message); r.status(e.status ?? 500).json({ error: e.status ? '요청을 처리할 수 없습니다' : '서버 오류' }) })

const daily = () => { try { tidy(); backup(); sweep() } catch (e) { console.error('정리 실패', e.message) } }
daily(); setInterval(daily, 36e5).unref()
const mind = () => { try { tend() } catch (e) { console.error('정기 작업 실패', e.message) } }
mind(); setInterval(mind, 6e4).unref()
const srv = app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('GPS', PORT))
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { srv.close(() => process.exit(0)); srv.closeAllConnections() })
