import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { InvalidGrantError, InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js'
import { db, kv, setKv } from './db.js'

const hash = (t) => createHash('sha256').update(t).digest('hex'), rand = () => randomBytes(32).toString('base64url'), DAY = 864e5
export const hasPassword = () => !!kv('password')
export function setPassword(p) { const s = randomBytes(16); setKv('password', s.toString('hex') + ':' + scryptSync(p, s, 32, { N: 32768, r: 8, p: 1, maxmem: 1e8 }).toString('hex')); db.exec('delete from tokens') }
const fails = new Map()
export function checkPassword(p, ip) {
  const now = Date.now(), f = (fails.get(ip) ?? []).filter((t) => now - t < 9e5)
  if (f.length >= 10) return 'wait'
  const v = kv('password'); if (!v || typeof p !== 'string' || p.length > 500) return 'no'
  const [s, h] = v.split(':'), ok = timingSafeEqual(scryptSync(p, Buffer.from(s, 'hex'), 32, { N: 32768, r: 8, p: 1, maxmem: 1e8 }), Buffer.from(h, 'hex'))
  if (ok) fails.delete(ip); else { if (fails.size > 1e4) fails.clear(); fails.set(ip, [...f, now]) }
  return ok ? 'ok' : 'no'
}
export const issue = (kind, ms, client = null) => { const t = rand(); db.prepare('insert into tokens values(?,?,?,?)').run(hash(t), kind, client, Date.now() + ms); return t }
export const look = (t, kind) => { const r = t && db.prepare('select * from tokens where hash=? and kind=?').get(hash(t), kind); return r && r.expires > Date.now() ? r : null }
export const revoke = (t) => db.prepare('delete from tokens where hash=?').run(hash(t))
export function tidy() { db.prepare('delete from tokens where expires<?').run(Date.now()); db.prepare("delete from clients where created<? and id not in (select client from tokens where client is not null)").run(Date.now() - DAY) }

const cookie = (req) => /(?:^|; )gps=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
export const signedIn = (req) => look(cookie(req), 'session')
export function signIn(req, res) { const t = issue('session', 365 * DAY); res.cookie('gps', t, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 365 * DAY, path: '/' }) }
export function signOut(req, res) { const t = cookie(req); if (t) revoke(t); res.clearCookie('gps', { path: '/' }) }

// MCP 연결용 OAuth. 승인 화면에서 비밀번호를 아는 사람만 연결을 허용할 수 있다.
const asks = new Map(), codes = new Map()
const sweep = (m) => { for (const [k, v] of m) if (v.expires < Date.now()) m.delete(k); if (m.size > 1000) m.clear() }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const page = (body) => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GPS 연결</title><style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui,sans-serif;max-width:22rem;margin:18vh auto;padding:0 20px}h1{font-size:1.4rem;line-height:1.35}input,button{font:inherit;box-sizing:border-box;width:100%;padding:12px;border-radius:8px;border:1px solid #8888;margin-top:12px}button{background:CanvasText;color:Canvas;font-weight:600;cursor:pointer}.e{color:#c33}code{word-break:break-all}</style>${body}</html>`
const form = (ask, id, need, err) => page(`<h1>${esc(ask.client.client_name || '이름 없는 앱')}에서 GPS를 읽고 고치도록 허용할까요?</h1><p>허용하면 <code>${esc(new URL(ask.params.redirectUri).host || ask.params.redirectUri)}</code>로 돌아갑니다. 직접 시작한 연결이 아니면 이 창을 닫으세요.</p>${err ? `<p class="e" role="alert">${esc(err)}</p>` : ''}<form method="post" action="/oauth/approve"><input type="hidden" name="id" value="${id}">${need ? '<input type="password" name="password" aria-label="비밀번호" placeholder="비밀번호" autocomplete="current-password" required autofocus>' : ''}<button>허용</button></form>`)
export function approve(req, res) {
  const id = req.body?.id, ask = asks.get(id)
  if (!ask || ask.expires < Date.now()) return res.status(400).send(page('<h1>연결 요청이 만료되었습니다</h1><p>앱에서 다시 연결해 주세요.</p>'))
  if (!signedIn(req)) { const r = checkPassword(req.body.password, req.ip); if (r !== 'ok') return res.status(r === 'wait' ? 429 : 401).send(form(ask, id, true, r === 'wait' ? '너무 많이 시도했습니다. 15분 뒤에 다시 해주세요.' : '비밀번호가 맞지 않습니다.')); signIn(req, res) }
  asks.delete(id); sweep(codes); const code = rand(); codes.set(code, { ...ask, expires: Date.now() + 6e4 })
  const u = new URL(ask.params.redirectUri); u.searchParams.set('code', code); if (ask.params.state) u.searchParams.set('state', ask.params.state)
  res.redirect(302, u.href)
}
const grant = (client) => ({ access_token: issue('access', 36e5, client), token_type: 'bearer', expires_in: 3600, refresh_token: issue('refresh', 90 * DAY, client), scope: 'gps' })
const code = (client, c) => { const a = codes.get(c); if (!a || a.expires < Date.now() || a.client.client_id !== client.client_id) throw new InvalidGrantError('코드가 만료되었습니다'); return a }
export const provider = {
  clientsStore: {
    getClient: (id) => { const r = db.prepare('select json from clients where id=?').get(id); return r && JSON.parse(r.json) },
    registerClient: (c) => { for (const u of c.redirect_uris) { const x = new URL(u); if (x.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(x.hostname) || ['javascript:', 'data:', 'vbscript:', 'file:'].includes(x.protocol)) throw new InvalidGrantError('허용하지 않는 redirect_uri입니다') } tidy(); db.prepare('insert into clients values(?,?,?)').run(c.client_id, JSON.stringify(c), Date.now()); return c },
  },
  async authorize(client, params, res) { sweep(asks); const id = rand(); asks.set(id, { client, params, expires: Date.now() + 6e5 }); if (!hasPassword()) return void res.status(503).send(page('<h1>아직 비밀번호를 정하지 않았습니다</h1>')); res.send(form(asks.get(id), id, !signedIn(res.req))) },
  async challengeForAuthorizationCode(client, c) { return code(client, c).params.codeChallenge },
  async exchangeAuthorizationCode(client, c, _v, redirect) { const a = code(client, c); if (redirect && redirect !== a.params.redirectUri) throw new InvalidGrantError('redirect_uri가 다릅니다'); codes.delete(c); return grant(client.client_id) },
  async exchangeRefreshToken(client, t) { const r = look(t, 'refresh'); if (!r || r.client !== client.client_id) throw new InvalidGrantError('다시 연결해 주세요'); db.prepare('update tokens set expires=min(expires,?) where hash=?').run(Date.now() + 6e4, r.hash); return grant(client.client_id) },
  async verifyAccessToken(t) { const r = look(t, 'access'); if (!r) throw new InvalidTokenError('만료되었거나 잘못된 토큰입니다'); return { token: t, clientId: r.client ?? 'self', scopes: ['gps'], expiresAt: Math.floor(r.expires / 1000) } },
  async revokeToken(client, { token }) { db.prepare('delete from tokens where hash=? and client=?').run(hash(token), client.client_id) },
}
