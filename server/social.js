import { createHash } from 'node:crypto'
import express from 'express'
import { knows, linkTo, signIn, signedIn, hold, held, isAsk, rand, sweep } from './auth.js'

// 소셜 로그인. 열쇠(<이름>_ID, <이름>_SECRET)를 넣은 것만 켜진다. 번호와 이름, 이메일(네이버는 별명만)만 읽고 토큰은 저장하지 않는다.
const text = (v) => typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null
const ALL = {
  google: { name: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', me: 'https://openidconnect.googleapis.com/v1/userinfo', more: { scope: 'openid email profile', prompt: 'select_account' }, pkce: true, read: (v) => ({ sub: v.sub, name: v.name, mail: v.email }) },
  kakao: { name: '카카오', auth: 'https://kauth.kakao.com/oauth/authorize', token: 'https://kauth.kakao.com/oauth/token', me: 'https://kapi.kakao.com/v2/user/me', read: (v) => ({ sub: v.id, name: v.kakao_account?.profile?.nickname, mail: v.kakao_account?.email }) },
  naver: { name: '네이버', auth: 'https://nid.naver.com/oauth2.0/authorize', token: 'https://nid.naver.com/oauth2.0/token', me: 'https://openapi.naver.com/v1/nid/me', read: ({ response: v }) => ({ sub: v?.id, name: v?.nickname }) /* 별명만 쓴다고 검수를 받는다 */ },
}
const key = (id, k) => process.env[`${id.toUpperCase()}_${k}`]?.trim()
export const providers = () => Object.entries(ALL).filter(([id]) => key(id, 'ID') && key(id, 'SECRET')).map(([id, p]) => ({ id, name: p.name }))

const sha = (t) => createHash('sha256').update(t).digest('base64url'), get = async (url, o) => { const r = await fetch(url, { ...o, redirect: 'error', signal: AbortSignal.timeout(10000) }), v = await r.json(); if (!r.ok || v.error) throw new Error(`${new URL(url).host} ${r.status} ${v.error ?? ''}`); return v }
async function whoIs(id, f, code, state) {
  const p = ALL[id], t = await get(p.token, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: key(id, 'ID'), client_secret: key(id, 'SECRET'), redirect_uri: f.back, code, state, ...(p.pkce && { code_verifier: f.verifier }) }) })
  const v = p.read(await get(p.me, { headers: { Authorization: 'Bearer ' + t.access_token } })); if (!v.sub) throw new Error('사용자 번호가 없습니다')
  return { provider: id, sub: String(v.sub), name: text(v.name) ?? text(v.mail) ?? p.name, label: text(v.mail) ?? text(v.name) ?? p.name }
}

/** origin(req)은 이 요청이 들어온 우리 주소를 돌려준다 */
export function social(origin) {
  const r = express.Router(), flows = new Map(), passes = new Map(), known = (id) => providers().some((p) => p.id === id)
  const foreign = (q) => q.get('sec-fetch-site') === 'cross-site', flow = (q) => /(?:^|; )gps_flow=([\w-]+)/.exec(q.headers.cookie ?? '')?.[1]
  const home = (s, how) => s.redirect(302, how ? '/?login=' + how : '/')
  function finish(q, s, who, f) {
    const user = signedIn(q)
    if (f.link) { if (!user || f.by !== user) return home(s, 'again'); return home(s, linkTo(user, who)?.no ?? 'linked') }
    const u = knows(who), old = held(q), go = (ask, how) => { signIn(q, s, u); ask && isAsk(ask) ? s.redirect(302, '/oauth/ask/' + ask) : home(s, how) }
    // 처음 보는 소셜 계정을 들고 있다가, 쓰던 계정을 다른 소셜로 확인하고 돌아왔다
    if (f.with) { if (!old) return home(s, 'fail'); if (!u) return home(s, 'none'); const no = linkTo(u, old.who)?.no; return no ? home(s, no === 'one' ? 'same' : 'fail') : go(old.ask, 'linked') }
    if (u) return go(f.ask)
    hold(q, s, { who, ask: f.ask }); home(s, 'new')
  }
  r.use((q, s, n) => { s.set('Cache-Control', 'no-store'); n() })

  // 안드로이드 앱: 소셜 로그인은 바깥 브라우저에서 하고, 앱이 만든 값을 아는 쪽만 마무리할 수 있다
  r.get('/app', (q, s) => { const c = String(q.query.code), p = passes.get(c); if (foreign(q) || !p || p.expires < Date.now() || sha(String(q.query.verifier)) !== p.app) return home(s, 'fail'); passes.delete(c); finish(q, s, p.who, p) })

  r.get('/:p', (q, s) => {
    const id = q.params.p; if (!known(id)) return home(s, 'fail')
    const p = ALL[id], link = q.query.link === '1', more = !link && q.query.with === '1', app = /^[\w-]{43}$/.test(q.query.app) ? q.query.app : null
    if ((link || more) && foreign(q)) return home(s, 'fail')
    // 연결은 시작한 계정에만 붙는다. 앱에서는 바깥 브라우저로 열려 쿠키가 없으므로 화면이 적어 준 계정(user)을 기억했다가 앱으로 돌아왔을 때 견준다
    const now = signedIn(q), by = link ? String(q.query.user ?? (app ? '' : now ?? '')) : null
    if (link && (!by || (!app && by !== now))) return home(s, 'again')
    const state = rand(), verifier = rand(), mine = rand(), back = new URL(`/auth/${id}/callback`, origin(q)).href
    flows.set(state, { id, verifier, mine: sha(mine), back, link, with: more, app, by, ask: isAsk(q.query.ask) ? q.query.ask : null, expires: Date.now() + 6e5 }); sweep(flows)
    s.cookie('gps_flow', mine, { httpOnly: true, sameSite: 'lax', secure: q.secure, maxAge: 6e5, path: '/auth' })
    const u = new URL(p.auth); for (const [k, v] of Object.entries({ response_type: 'code', client_id: key(id, 'ID'), redirect_uri: back, state, ...p.more, ...(p.pkce && { code_challenge: sha(verifier), code_challenge_method: 'S256' }) })) u.searchParams.set(k, v)
    s.redirect(302, u.href)
  })

  r.get('/:p/callback', async (q, s) => {
    const state = String(q.query.state), f = flows.get(state)
    if (!f || f.id !== q.params.p || f.expires < Date.now() || sha(flow(q) ?? '') !== f.mine) return home(s, 'fail')
    flows.delete(state); s.clearCookie('gps_flow', { path: '/auth' })
    // 앱으로는 안내 화면 없이 바로 넘긴다. 화면을 한 번 거치면 Chrome이 앱을 열지 묻는다. 그만두거나 실패해도 브라우저에 남지 않는다
    const app = (v) => s.redirect(302, 'gps://login?' + v), stop = (how) => f.app ? app('login=' + how) : home(s, how)
    if (typeof q.query.code !== 'string') return stop('cancel')
    let who; try { who = await whoIs(f.id, f, q.query.code, state) } catch (e) { console.error('소셜 로그인 실패', e.message); return stop('fail') }
    if (!f.app) return finish(q, s, who, f)
    const c = rand(); passes.set(c, { who, app: f.app, link: f.link, with: f.with, by: f.by, ask: f.ask, expires: Date.now() + 3e5 }); sweep(passes)
    app('code=' + c)
  })
  return r
}
