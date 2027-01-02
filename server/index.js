import express from 'express'
import { createHash } from 'node:crypto'
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js'
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { save, since, getRev, onRev, backup, tend, sweep, raw, history, as, enter, everyone, awake, filesDir } from './db.js'
import { backupAccounts, OWNER } from './accounts.js'
import { privacy, deleteGuide } from './privacy.js'
import { apk, sendApk } from './app.js'
import { widget, widgetPage, quick, unfurl, pub, fileHead, keepFile } from './web.js'
import { provider, approve, ask, signedIn, signIn, signOut, checkPassword, join, canJoin, account, change, unlink, tidy, forgot, reset, resetPage, close, held, letGo, startNew, startOld } from './auth.js'
import { social, providers } from './social.js'
import { canMail } from './mail.js'
import { mcp } from './mcp.js'

const PORT = +(process.env.PORT || 8089), ORIGINS = (process.env.ORIGINS || `http://localhost:${PORT}`).split(',').map((o) => new URL(o.trim()))
const app = express(); app.disable('x-powered-by'); app.set('trust proxy', 1)
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; media-src 'self' https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src 'self' https:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'" }); if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000'); next() })
app.get('/healthz', (q, r) => r.json({ ok: true }))
app.get('/privacy', privacy)
app.get('/app.apk', sendApk)
app.get('/delete-account', deleteGuide)

// 주소마다 OAuth 안내를 따로 준다
const sites = new Map(ORIGINS.map((o) => { const url = new URL('/mcp', o); return [o.host, { origin: o, router: mcpAuthRouter({ provider, issuerUrl: o, resourceServerUrl: url, resourceName: '인시핏', scopesSupported: ['gps'] }), bearer: requireBearerAuth({ verifier: provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(url) }) }] }))
const site = (req) => sites.get(req.headers.host) ?? sites.values().next().value
app.use((q, r, n) => site(q).router(q, r, n))
app.get('/oauth/ask/:id', ask)
app.post('/oauth/approve', express.urlencoded({ extended: false, limit: '4kb' }), approve)
app.use('/auth/reset', (q, r, n) => { r.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); n() })
app.get('/auth/reset', resetPage)
app.post('/auth/reset', express.urlencoded({ extended: false, limit: '4kb' }), reset)
app.use('/auth', social((q) => site(q).origin))
app.all('/mcp', (q, r, n) => site(q).bearer(q, r, n), express.json({ limit: '4mb' }), async (req, res) => {
  if (req.method !== 'POST') return res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null })
  enter(req.auth.extra.user, res, async () => {
  const s = mcp(), t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => { t.close(); s.close() }); try { await s.connect(t); await t.handleRequest(req, res, req.body) } catch (e) { console.error(e.message); if (!res.headersSent) res.sendStatus(500) }
  })
})

app.use(pub)

// 앱 API. 쿠키 로그인만 받고, 다른 사이트에서 보낸 요청은 거절한다.
const api = express.Router()
api.use((req, res, next) => { res.set('Cache-Control', 'no-store'); const o = req.headers.origin; if (req.method !== 'GET' && o && (!URL.canParse(o) || new URL(o).host !== req.headers.host)) return res.status(403).json({ error: '다른 사이트의 요청입니다' }); next() })
const small = express.json({ limit: '4kb' })
// 소셜로 처음 온 사람이 새로 시작할지, 쓰던 계정에 연결할지 고른다
const fresh = (q) => { const w = held(q)?.who; return w ? { id: w.provider, label: w.label } : null }
api.get('/me', (q, r) => { const user = signedIn(q); r.json({ gps: true, ready: true, ok: !!user, user: user ?? null, social: providers(), join: canJoin(), mail: canMail(), apk: apk(), fresh: fresh(q) }) })
api.post('/login', small, async (q, r) => { const v = await checkPassword(q.body?.login, q.body?.password, q.ip); if (v && v !== 'wait') { signIn(q, r, v); return r.json({ ok: true, user: v }) } r.status(v ? 429 : 401).json({ error: v ? '너무 많이 시도했습니다. 15분 뒤에 다시 해주세요.' : '이메일이나 비밀번호가 맞지 않습니다.' }) })
api.post('/join', small, async (q, r) => { const user = await join(q.body?.login, q.body?.password, q.ip); signIn(q, r, user); r.json({ ok: true, user }) })
api.post('/social/new', small, (q, r) => r.json(startNew(q, r)))
api.post('/social/old', small, async (q, r) => r.json(await startOld(q, r)))
api.post('/social/cancel', small, (q, r) => { letGo(q, r); r.json({ ok: true }) })
api.post('/forgot', small, (q, r) => { forgot(q.body?.login, site(q).origin, q.ip); r.json({ ok: true }) })
api.use((q, r, n) => { q.user = signedIn(q); q.user ? n() : r.status(401).json({ error: '로그인이 필요합니다' }) })
api.post('/logout', (q, r) => { signOut(q, r); r.json({ ok: true }) })
// 기기에 담긴 내용의 주인과 로그인한 사람이 다르면 섞지 않는다
const OTHER = { error: '이 기기에는 다른 계정의 내용이 있습니다', other: true }
api.use((q, r, n) => { const u = q.get('x-gps-user'); u && u !== q.user ? r.status(409).json(OTHER) : n() })
api.get('/account', (q, r) => r.json(account(q.user)))
api.post('/account', small, async (q, r) => { if (await change(q.user, q.body ?? {}, q.ip)) signIn(q, r, q.user); r.json(account(q.user)) })
api.post('/account/unlink', small, (q, r) => { unlink(q.user, String(q.body?.provider)); r.json(account(q.user)) })
api.post('/account/delete', small, async (q, r) => { await close(q.user, q.body ?? {}, q.ip); r.clearCookie('gps', { path: '/' }); r.json({ ok: true }) })
api.use((q, r, n) => enter(q.user, r, n))
// user를 보내지 않는 것은 계정이 생기기 전부터 쓰던 기기이므로 서버 주인의 것이다
api.post('/sync', express.json({ limit: '60mb' }), (q, r) => { const { since: s, changes, user } = q.body ?? {}; if ((user ?? OWNER) !== q.user) return r.status(409).json(OTHER); if (!Number.isInteger(s) || !Array.isArray(changes)) return r.status(400).json({ error: '형식이 올바르지 않습니다' }); if (changes.length) try { save(changes, 'app') } catch (e) { return r.status(400).json({ error: e.message }) } r.json({ user: q.user, rev: getRev(), items: since(s > getRev() ? 0 : s) }) })
api.get('/events', (q, r) => { r.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' }); r.flushHeaders(); const f = (v) => r.write(`data: ${v}\n\n`), k = setInterval(() => signedIn(q) ? r.write(':\n\n') : r.end(), 25000); f(getRev()); const off = onRev(f); q.on('close', () => { clearInterval(k); off() }) })
// 위젯과 네이티브 앱
const tag = (q, r, v) => { const e = `W/"${createHash('sha1').update(JSON.stringify(v)).digest('base64url')}"`; r.set({ ETag: e, 'Cache-Control': 'private, no-cache' }); q.headers['if-none-match'] === e ? r.status(304).end() : r.json(v) }
api.get('/widget', (q, r) => /^\d{4}-\d\d-\d\d$/.test(q.query.on) && !isNaN(Date.parse(q.query.on)) ? tag(q, r, { user: q.user, ...widget(q.query.on) }) : r.status(400).json({ error: 'on에 날짜가 필요합니다' }))
api.get('/widget/page/:id', (q, r) => { const v = widgetPage(q.params.id); v ? tag(q, r, v) : r.status(404).json({ error: '없는 페이지입니다' }) })
api.post('/quick', express.json({ limit: '1mb' }), (q, r) => { try { r.json({ ok: true, id: quick(q.body ?? {}) }) } catch (e) { r.status(400).json({ error: e.message }) } })
api.post('/upload', express.raw({ type: () => true, limit: '100mb' }), (q, r) => { if (!Buffer.isBuffer(q.body) || !q.body.length) return r.status(400).json({ error: '빈 파일입니다' }); let url; try { url = keepFile(q.body, String(q.query.name ?? '')) } catch (e) { return r.status(413).json({ error: e.message }) } r.json({ url }) })
api.get('/unfurl', async (q, r) => { try { r.json(await unfurl(String(q.query.url))) } catch { r.status(422).json({ error: '미리보기를 가져오지 못했어요' }) } })
api.get('/history/:id', (q, r) => raw(q.params.id) ? r.json(history(q.params.id, 100)) : r.status(404).json({ error: '없는 항목입니다' }))
api.use((q, r) => r.status(404).json({ error: '없는 주소입니다' }))
app.use('/api', api)
app.get('/files/:f', (q, r) => { const u = signedIn(q), n = q.params.f; if (!u) return r.sendStatus(401); if (!/^[0-9a-f]{40}\.[a-z0-9]+$/.test(n)) return r.sendStatus(404); as(u, () => { fileHead(r, n); r.sendFile(n, { root: filesDir(), cacheControl: false, headers: { 'Cache-Control': 'private, max-age=31536000, immutable' } }, (e) => e && !r.headersSent && r.set('Cache-Control', 'no-store').sendStatus(404)) }) })
app.use(express.static('dist', { setHeaders: (r, p) => r.set('Cache-Control', p.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache') }))
app.use((e, q, r, n) => { if (r.headersSent) return n(e); if (!e.status) console.error(e.message); r.status(e.status ?? 500).json({ error: e.say ? e.message : e.status ? '요청을 처리할 수 없습니다' : '서버 오류' }) })

const daily = () => { try { tidy(); backupAccounts() } catch (e) { console.error('정리 실패', e.message) } everyone(() => { tend(); backup(); sweep() }) }
daily(); setInterval(daily, 36e5).unref()
setInterval(() => awake(tend), 6e4).unref()
const srv = app.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('GPS', PORT))
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { srv.close(() => process.exit(0)); srv.closeAllConnections() })
