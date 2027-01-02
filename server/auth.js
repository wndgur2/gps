import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { InvalidGrantError, InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js'
import { acc, tx, addUser, dropUser, byLogin, userOf, OWNER } from './accounts.js'
import { providers } from './social.js'
import { brands } from '../shared/brands.js'
import { canMail, send } from './mail.js'
import { erase } from './db.js'

const hash = (t) => createHash('sha256').update(t).digest('hex'), DAY = 864e5, derive = promisify(scrypt), COST = { N: 32768, r: 8, p: 1, maxmem: 1e8 }
export const rand = () => randomBytes(32).toString('base64url')
const seal = async (p) => { const s = randomBytes(16); return s.toString('hex') + ':' + (await derive(p, s, 32, COST)).toString('hex') }
const opens = async (v, p) => { const [s, h] = v.split(':'); return timingSafeEqual(await derive(p, Buffer.from(s, 'hex'), 32, COST), Buffer.from(h, 'hex')) }
const NOBODY = await seal(rand()) // 없는 계정도 같은 시간이 걸리게 한다
export const tidyLogin = (v) => typeof v === 'string' ? v.trim().toLowerCase() : ''
export const goodLogin = (v) => v.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
export const goodPassword = (p) => typeof p === 'string' && p.length >= 10 && p.length <= 500

/** 비밀번호를 정하고 그 사람의 로그인과 MCP 연결을 모두 끊는다. 없는 이름이면 계정을 만든다. */
export async function setPassword(p, login = 'gps') {
  const pw = await seal(p)
  return tx(() => { const u = byLogin(login); const id = u?.id ?? addUser({ login, name: login, pw, ...(!userOf(OWNER) && { id: OWNER }) }); if (u) acc.prepare('update users set pw=? where id=?').run(pw, id); acc.prepare('delete from tokens where user=?').run(id); return id })
}
// 같은 곳에서 너무 자주 하지 못하게 한다
const limit = (max, ms) => { const m = new Map(), of = (k) => (m.get(k) ?? []).filter((t) => Date.now() - t < ms); return { count: (k) => of(k).length, full: (k) => of(k).length >= max, hit: (k) => { if (m.size > 1e4) m.clear(); m.set(k, [...of(k), Date.now()]) }, undo: (k) => m.set(k, of(k).slice(0, -1)) } }
const fails = limit(10, 9e5), joins = limit(10, 36e5), misses = limit(Infinity, 9e5), lost = limit(5, 36e5), mails = limit(3, 36e5), turns = limit(20, 9e5)
// 여러 곳에서 한 계정을 노리면 답을 늦춘다. 잠그면 남이 일부러 틀려 주인을 막을 수 있다.
const slow = (k) => { const n = misses.count(k); return n < 10 ? null : new Promise((r) => setTimeout(r, Math.min(500 * 2 ** (n - 10), 8000))) }
/** 맞으면 사용자 id, 틀리면 null, 너무 많이 틀렸으면 'wait' */
export async function checkPassword(login, p, ip) {
  if (fails.full(ip)) return 'wait'
  fails.hit(ip) // 확인하는 동안 한꺼번에 보내도 세도록 먼저 적는다
  const name = tidyLogin(login).slice(0, 200); await slow(name)
  const u = byLogin(name), ok = typeof p === 'string' && p.length <= 500 && await opens(u?.pw ?? NOBODY, p)
  if (!ok || !u?.pw || userOf(u.id)?.pw !== u.pw) { misses.hit(name); return null }
  fails.undo(ip); return u.id // 이번 한 번만 뺀다. 모두 지우면 자기 계정으로 로그인하며 남의 비밀번호를 계속 맞혀 볼 수 있다
}
export const canJoin = () => process.env.SIGNUP === 'open'
const refuse = (status, m) => { throw Object.assign(new Error(m), { status, say: true }) }
export async function join(login, p, ip) {
  login = tidyLogin(login)
  if (!canJoin()) refuse(403, '지금은 새로 가입할 수 없습니다')
  if (!goodLogin(login)) refuse(400, '이메일 주소를 확인해 주세요')
  if (!goodPassword(p)) refuse(400, '비밀번호는 10자 이상으로 정해 주세요')
  if (joins.full(ip)) refuse(429, '너무 많이 시도했습니다. 잠시 뒤에 다시 해주세요.')
  joins.hit(ip); const pw = await seal(p)
  return tx(() => byLogin(login) ? refuse(409, '이미 가입한 이메일입니다') : addUser({ login, name: login.split('@')[0], pw }))
}

// 소셜 계정. 이메일이 같다고 기존 계정에 붙이지 않는다. 로그인한 채로 직접 연결할 때만 붙는다.
const identity = (who) => acc.prepare('select user from identities where provider=? and sub=?').get(who.provider, who.sub)?.user
const attach = (user, who) => acc.prepare('insert into identities values(?,?,?,?)').run(who.provider, who.sub, user, who.label)
export const knows = (who) => identity(who)
/** 소셜 계정으로 새 계정을 만든다. 이미 있으면 그 계정이다. 사용자 id나 { no: 이유 }를 준다. */
export const enterWith = (who, ip) => tx(() => { const u = identity(who); if (u) return u; if (!canJoin()) return { no: 'closed' }; if (joins.full(ip)) return { no: 'wait' }; joins.hit(ip); const id = addUser({ name: who.name }); attach(id, who); return id })
export const linkTo = (user, who) => tx(() => { const u = identity(who); if (u) return u === user ? null : { no: 'taken' }; if (acc.prepare('select 1 from identities where provider=? and user=?').get(who.provider, user)) return { no: 'one' }; attach(user, who); return null })
export const unlink = (user, provider) => tx(() => { const left = acc.prepare('select provider from identities where user=? and provider<>?').all(user, provider); if (!userOf(user).pw && !left.some((x) => providers().some((p) => p.id === x.provider))) refuse(400, '로그인할 방법이 하나는 있어야 합니다. 비밀번호를 먼저 정해 주세요.'); acc.prepare('delete from identities where user=? and provider=?').run(user, provider) })
export function account(user) { const u = userOf(user), l = acc.prepare('select provider, label from identities where user=?').all(user); return { id: user, owner: user === OWNER, name: u.name, login: u.login, password: !!u.pw, social: [...new Set([...providers().map((p) => p.id), ...l.map((x) => x.provider)])].map((id) => ({ id, on: l.find((x) => x.provider === id)?.label ?? null, ready: providers().some((p) => p.id === id) })) } }
/** 이메일이나 비밀번호를 바꾼다. 비밀번호가 바뀌면 다른 기기와 MCP 연결이 끊긴다. */
export async function change(user, { login, password, current }, ip) {
  const u = userOf(user), to = tidyLogin(login)
  if (u.pw) { const r = await checkPassword(u.login, current, ip); if (r === 'wait') refuse(429, '너무 많이 시도했습니다. 15분 뒤에 다시 해주세요.'); if (r !== user) refuse(403, '지금 비밀번호가 맞지 않습니다') }
  if (to !== u.login && !goodLogin(to)) refuse(400, '이메일 주소를 확인해 주세요')
  if (password ? !goodPassword(password) : !u.pw) refuse(400, '비밀번호는 10자 이상으로 정해 주세요')
  const pw = password ? await seal(password) : u.pw
  // 확인하는 사이 다른 요청이 비밀번호나 이메일을 바꿨으면 되돌리지 않고 멈춘다
  tx(() => { const c = userOf(user), b = byLogin(to); if (c.pw !== u.pw || c.login !== u.login) refuse(409, '그사이 계정이 바뀌었습니다. 다시 해주세요.'); if (b && b.id !== user) refuse(409, '이미 가입한 이메일입니다'); acc.prepare('update users set login=?, pw=? where id=?').run(to, pw, user); acc.prepare(password ? 'delete from tokens where user=?' : "delete from tokens where user=? and kind='reset'").run(user) })
  return !!password
}

const RESET = 18e5
/** 비밀번호를 다시 정할 주소를 메일로 보낸다. 가입한 주소인지 알 수 없게 답은 늘 같고, 메일은 기다리지 않는다. */
export function forgot(login, origin, ip) {
  login = tidyLogin(login)
  if (!canMail()) refuse(503, '이 서버는 메일을 보내지 않습니다')
  if (!goodLogin(login)) refuse(400, '이메일 주소를 확인해 주세요')
  if (lost.full(ip)) refuse(429, '너무 많이 시도했습니다. 잠시 뒤에 다시 해주세요.')
  lost.hit(ip); if (mails.full(login)) return
  // 소셜로만 가입한 사람은 이메일로 로그인하지 않으므로, 어디로 들어가는지 알려 준다
  const u = byLogin(login), names = providers(), ways = [...new Set(acc.prepare('select provider from identities where user=? or lower(label)=?').all(u?.id ?? '', login).map((x) => names.find((p) => p.id === x.provider)?.name).filter(Boolean))]
  if (!u && !ways.length) return
  mails.hit(login)
  const text = ['GPS 로그인 방법을 찾아 달라는 요청을 받았습니다.', ways.length && `이 주소로 연결된 소셜 로그인: ${ways.join(', ')}`, u && `아래 주소에서 새 비밀번호를 정하세요. 30분 동안 한 번만 쓸 수 있습니다.\n${new URL('/auth/reset?token=' + issue('reset', RESET, u.id), origin).href}`, '요청한 적이 없으면 이 메일을 무시하세요. 바뀌는 것은 없습니다.'].filter(Boolean).join('\n\n')
  send(login, 'GPS 로그인 방법 찾기', text).catch((e) => console.error('메일 보내기 실패', e.code ?? '', e.responseCode ?? ''))
}
const resetForm = (token, err) => page(`<h1>새 비밀번호를 정하세요</h1><p>바꾸면 모든 기기와 MCP 연결에서 로그아웃됩니다.</p>${err ? `<p class="e" role="alert">${esc(err)}</p>` : ''}<form method="post" action="/auth/reset"><input type="hidden" name="token" value="${esc(token)}"><input type="password" name="password" aria-label="새 비밀번호 (10자 이상)" placeholder="새 비밀번호 (10자 이상)" autocomplete="new-password" minlength="10" maxlength="500" required autofocus><button>비밀번호 바꾸기</button></form>`)
const stale = (res) => res.status(400).send(page('<h1>이미 썼거나 만료된 주소입니다</h1><p>로그인 화면에서 메일을 다시 받아 주세요.</p><a class="b" href="/">GPS 열기</a>'))
export const resetPage = (req, res) => { const t = String(req.query.token ?? ''); look(t, 'reset') ? res.send(resetForm(t)) : stale(res) }
export async function reset(req, res) {
  const t = String(req.body?.token ?? ''), p = req.body?.password
  if (turns.full(req.ip)) return res.status(429).send(page('<h1>너무 많이 시도했습니다</h1><p>잠시 뒤에 다시 해주세요.</p>'))
  turns.hit(req.ip); if (!look(t, 'reset')) return stale(res)
  if (!goodPassword(p)) return res.status(400).send(resetForm(t, '비밀번호는 10자 이상으로 정해 주세요'))
  const pw = await seal(p)
  const done = tx(() => { const r = look(t, 'reset'); if (!r) return false; acc.prepare('update users set pw=? where id=?').run(pw, r.user); acc.prepare('delete from tokens where user=?').run(r.user); return true })
  done ? res.send(page('<h1>비밀번호를 바꿨습니다</h1><p>새 비밀번호로 로그인하세요.</p><a class="b" href="/">GPS 열기</a>')) : stale(res)
}
/** 계정과 그 사람의 글, 파일, 이력, 백업을 모두 지운다. 되돌릴 수 없다. */
export async function close(user, { current, sure }, ip) {
  const u = userOf(user)
  if (user === OWNER) refuse(403, '서버 주인의 계정은 지울 수 없습니다')
  if (sure !== true) refuse(400, '지울지 다시 확인해 주세요')
  if (u.pw) { const r = await checkPassword(u.login, current, ip); if (r === 'wait') refuse(429, '너무 많이 시도했습니다. 15분 뒤에 다시 해주세요.'); if (r !== user) refuse(403, '지금 비밀번호가 맞지 않습니다') }
  dropUser(user); for (const [k, v] of codes) if (v.user === user) codes.delete(k)
  erase(user)
}

export const issue = (kind, ms, user, client = null) => { const t = rand(); acc.prepare('insert into tokens values(?,?,?,?,?)').run(hash(t), user, kind, client, Date.now() + ms); return t }
export const look = (t, kind) => { const r = t && acc.prepare('select * from tokens where hash=? and kind=?').get(hash(t), kind); return r && r.expires > Date.now() ? r : null }
export const revoke = (t) => acc.prepare('delete from tokens where hash=?').run(hash(t))
export function tidy() { acc.prepare('delete from tokens where expires<?').run(Date.now()); acc.prepare("delete from clients where created<? and id not in (select client from tokens where client is not null)").run(Date.now() - DAY) }

const cookie = (req) => /(?:^|; )gps=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
/** 로그인한 사람의 id */
export const signedIn = (req) => look(cookie(req), 'session')?.user
// 처음 보는 소셜 계정은 바로 가입시키지 않고 잠깐 들고 있다가, 새로 시작할지 쓰던 계정에 연결할지 고르게 한다. 그러지 않으면 쓰던 사람에게 모르는 사이 빈 계정이 생긴다.
const news = new Map(), newKey = (req) => /(?:^|; )gps_new=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]
export function hold(req, res, v) { letGo(req, res); const k = rand(); news.set(k, { ...v, expires: Date.now() + 6e5 }); sweep(news); res.cookie('gps_new', k, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 6e5, path: '/' }) }
export const held = (req) => { const v = news.get(newKey(req)); return v && v.expires > Date.now() ? v : null }
export function letGo(req, res) { const k = newKey(req); if (k) { news.delete(k); res.clearCookie('gps_new', { path: '/' }) } }
const expired = () => refuse(410, '시간이 지났습니다. 소셜 로그인을 다시 해주세요.'), after = (v) => v.ask && isAsk(v.ask) ? '/oauth/ask/' + v.ask : null
/** 들고 있던 소셜 계정으로 새로 시작한다 */
export function startNew(req, res) { const v = held(req) ?? expired(), user = enterWith(v.who, req.ip); if (user.no) refuse(user.no === 'wait' ? 429 : 403, user.no === 'wait' ? '너무 많이 시도했습니다. 잠시 뒤에 다시 해주세요.' : '지금은 새로 가입할 수 없습니다'); signIn(req, res, user); return { ok: true, user, next: after(v) } }
/** 들고 있던 소셜 계정을 비밀번호로 확인한 계정에 연결한다 */
export async function startOld(req, res) {
  const v = held(req) ?? expired(), user = await checkPassword(req.body?.login, req.body?.password, req.ip)
  if (!user || user === 'wait') refuse(user ? 429 : 401, user ? '너무 많이 시도했습니다. 15분 뒤에 다시 해주세요.' : '이메일이나 비밀번호가 맞지 않습니다.')
  const no = linkTo(user, v.who)?.no; if (no) refuse(409, no === 'one' ? '그 계정에는 이미 같은 곳의 다른 소셜 계정이 연결되어 있습니다' : '이미 다른 GPS 계정에 연결된 소셜 계정입니다')
  signIn(req, res, user); return { ok: true, user, next: after(v) }
}
export function signIn(req, res, user) { letGo(req, res); const old = cookie(req); if (old) revoke(old); const t = issue('session', 365 * DAY, user); res.cookie('gps', t, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 365 * DAY, path: '/' }) }
export function signOut(req, res) { const t = cookie(req); if (t) revoke(t); res.clearCookie('gps', { path: '/' }) }

// MCP 연결용 OAuth. 승인 화면에서 로그인한 사람의 데이터만 그 연결에 열린다.
const asks = new Map(), codes = new Map()
export const sweep = (m) => { for (const [k, v] of m) if (v.expires < Date.now()) m.delete(k); while (m.size > 1000) m.delete(m.keys().next().value) }
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
export const page = (body, title = 'GPS 연결') => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui,sans-serif;max-width:22rem;margin:18vh auto;padding:0 20px}h1{font-size:1.4rem;line-height:1.35}input,button,.b{font:inherit;box-sizing:border-box;width:100%;padding:12px;border-radius:8px;border:1px solid #8888;margin-top:12px}.s{display:flex!important;align-items:center;justify-content:center;gap:10px;border-radius:12px!important;font-weight:500}.b{display:block;text-align:center;color:inherit;text-decoration:none}button{background:CanvasText;color:Canvas;font-weight:600;cursor:pointer}.e{color:#c33}code{word-break:break-all}</style>${body}</html>`
const ways = (id) => providers().map((p) => `<a class="b s" href="/auth/${p.id}?ask=${id}" style="${brands[p.id].css}">${brands[p.id].logo}${brands[p.id].text}</a>`).join('')
const form = (id, ask, user, err) => page(`<h1>${esc(ask.client.client_name || '이름 없는 앱')}에서 GPS를 읽고 고치도록 허용할까요?</h1><p>허용하면 <code>${esc(new URL(ask.params.redirectUri).host || ask.params.redirectUri)}</code>로 돌아갑니다. 직접 시작한 연결이 아니면 이 창을 닫으세요.</p>${user ? `<p>지금 계정: <b>${esc(user.login ?? user.name)}</b></p>` : ''}${err ? `<p class="e" role="alert">${esc(err)}</p>` : ''}<form method="post" action="/oauth/approve"><input type="hidden" name="id" value="${id}">${user ? `<input type="hidden" name="user" value="${esc(user.id)}">` : '<input name="login" inputmode="email" aria-label="이메일 또는 아이디" placeholder="이메일 또는 아이디" autocomplete="username" autocapitalize="none" required autofocus><input type="password" name="password" aria-label="비밀번호" placeholder="비밀번호" autocomplete="current-password" required>'}<button>${user ? '허용' : '로그인하고 허용'}</button></form>${user ? '' : ways(id)}`)
const live = (id) => { const a = asks.get(id); return a && a.expires > Date.now() ? a : null }, late = (res) => res.status(400).send(page('<h1>연결 요청이 만료되었습니다</h1><p>앱에서 다시 연결해 주세요.</p>'))
export const isAsk = (id) => !!live(id)
/** 소셜 로그인을 마치고 돌아온 승인 화면 */
export function ask(req, res) { const a = live(req.params.id); a ? res.set('Cache-Control', 'no-store').send(form(req.params.id, a, userOf(signedIn(req) ?? ''))) : late(res) }
export async function approve(req, res) {
  const id = req.body?.id, a = live(id); let user = req.body?.user
  if (!a) return late(res)
  // 화면에 보인 계정만 허용한다. 그사이 다른 탭에서 계정이 바뀌었으면 지금 계정으로 다시 묻는다
  if (user && user !== signedIn(req)) return res.status(409).send(form(id, a, userOf(signedIn(req) ?? ''), '그사이 로그인한 계정이 바뀌었습니다. 다시 확인해 주세요.'))
  if (!user) { user = await checkPassword(req.body.login, req.body.password, req.ip); if (!user || user === 'wait') return res.status(user ? 429 : 401).send(form(id, a, null, user ? '너무 많이 시도했습니다. 15분 뒤에 다시 해주세요.' : '이메일이나 비밀번호가 맞지 않습니다.')); signIn(req, res, user) }
  asks.delete(id); const code = rand(); codes.set(code, { ...a, user, expires: Date.now() + 6e4 }); sweep(codes)
  const u = new URL(a.params.redirectUri); u.searchParams.set('code', code); if (a.params.state) u.searchParams.set('state', a.params.state)
  res.redirect(302, u.href)
}
const grant = (user, client) => ({ access_token: issue('access', 36e5, user, client), token_type: 'bearer', expires_in: 3600, refresh_token: issue('refresh', 90 * DAY, user, client), scope: 'gps' })
const code = (client, c) => { const a = codes.get(c); if (!a || a.expires < Date.now() || a.client.client_id !== client.client_id) throw new InvalidGrantError('코드가 만료되었습니다'); return a }
export const provider = {
  clientsStore: {
    getClient: (id) => { const r = acc.prepare('select json from clients where id=?').get(id); return r && JSON.parse(r.json) },
    registerClient: (c) => { for (const u of c.redirect_uris) { const x = new URL(u); if (x.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(x.hostname) || ['javascript:', 'data:', 'vbscript:', 'file:'].includes(x.protocol)) throw new InvalidGrantError('허용하지 않는 redirect_uri입니다') } tidy(); acc.prepare('insert into clients values(?,?,?)').run(c.client_id, JSON.stringify(c), Date.now()); return c },
  },
  async authorize(client, params, res) { const id = rand(); asks.set(id, { client, params, expires: Date.now() + 6e5 }); sweep(asks); res.send(form(id, asks.get(id), userOf(signedIn(res.req) ?? ''))) },
  async challengeForAuthorizationCode(client, c) { return code(client, c).params.codeChallenge },
  async exchangeAuthorizationCode(client, c, _v, redirect) { const a = code(client, c); if (redirect && redirect !== a.params.redirectUri) throw new InvalidGrantError('redirect_uri가 다릅니다'); codes.delete(c); return grant(a.user, client.client_id) },
  async exchangeRefreshToken(client, t) { const r = look(t, 'refresh'); if (!r || r.client !== client.client_id) throw new InvalidGrantError('다시 연결해 주세요'); acc.prepare('update tokens set expires=min(expires,?) where hash=?').run(Date.now() + 6e4, r.hash); return grant(r.user, client.client_id) },
  async verifyAccessToken(t) { const r = look(t, 'access'); if (!r) throw new InvalidTokenError('만료되었거나 잘못된 토큰입니다'); return { token: t, clientId: r.client ?? 'self', scopes: ['gps'], expiresAt: Math.floor(r.expires / 1000), extra: { user: r.user } } },
  async revokeToken(client, { token }) { acc.prepare('delete from tokens where hash=? and client=?').run(hash(token), client.client_id) },
}
