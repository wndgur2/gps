// 혼자 쓰던 데이터에서 이어받기, 가입, 소셜 로그인, 사람 사이의 분리를 실제 서버로 확인한다
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, scryptSync } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { mailbox } from './fake-mail.mjs'
const A = join(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'gps-acc-')), PORT = 18091, U = `http://localhost:${PORT}`, sha = (t, e = 'hex') => createHash('sha256').update(t).digest(e)
const env = { ...process.env, DATA_DIR: dir, PORT, ORIGINS: U, NODE_NO_WARNINGS: '1', QUOTA_MB: '0.01', SIGNUP: 'open', SMTP_HOST: '127.0.0.1', SMTP_PORT: 18191, MAIL_FROM: 'GPS <gps@a.co>', GOOGLE_ID: 'g', GOOGLE_SECRET: 'secret', KAKAO_ID: 'k', KAKAO_SECRET: 'secret', NAVER_ID: '', NAVER_SECRET: '' }
let srv; const boot = async (more = {}) => { srv = spawn('node', ['--import', './test/fake-social.mjs', 'server/index.js'], { cwd: A, env: { ...env, ...more }, stdio: ['ignore', 'ignore', 'inherit'] }); for (let i = 0; i < 50; i++) { try { if ((await fetch(U + '/healthz')).ok) return } catch { } await new Promise((r) => setTimeout(r, 100)) } throw new Error('서버가 켜지지 않음') }
const halt = () => new Promise((r) => { srv.on('exit', r); srv.kill() })
let n = 0; const ok = async (t, f) => { const v = await f(); n++; console.log('통과', t); return v }
// 쿠키를 기억하는 기기 하나
const device = (jar = {}) => { const d = async (p, body, h = {}) => { const r = await fetch(p.startsWith('http') ? p : U + p, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(body && !(body instanceof Uint8Array) && { 'Content-Type': 'application/json' }), ...h }, body: body && (body instanceof Uint8Array ? body : JSON.stringify(body)) }); for (const c of r.headers.getSetCookie()) { const [, k, v] = /^(\w+)=([^;]*)/.exec(c); v ? jar[k] = v : delete jar[k] } return r }; d.jar = jar; d.json = async (...a) => (await d(...a)).json(); return d }
const arrive = async (d, p, code, q = '') => { const r = await d(`/auth/${p}${q}`), u = new URL(r.headers.get('location')); return d(`/auth/${p}/callback?code=${code}&state=${u.searchParams.get('state')}`) }
// 처음 보는 소셜이면 이어서 '새로 시작하기'를 누른다
const social = async (...a) => { const r = await arrive(...a); if (r.headers.get('location') !== '/?login=new') return r; const s = await a[0]('/api/social/new', {}); assert.equal(s.status, 200); return new Response(null, { status: 302, headers: { location: (await s.json()).next ?? '/' } }) }
const to = (r) => { assert.equal(r.status, 302); return r.headers.get('location') }
const pw = 'old-password-1', PUB = 'owner-public-token-1'
try {
  { // 계정이 생기기 전 모양의 데이터
    mkdirSync(join(dir, 'files')); const d = new DatabaseSync(join(dir, 'gps.sqlite')), s = randomBytes(16)
    d.exec('create table items(id text primary key, json text not null, rev integer not null); create table kv(k text primary key, v text not null); create table tokens(hash text primary key, kind text not null, client text, expires integer not null); create table clients(id text primary key, json text not null, created integer not null)')
    d.prepare('insert into kv values(?,?)').run('password', s.toString('hex') + ':' + scryptSync(pw, s, 32, { N: 32768, r: 8, p: 1, maxmem: 1e8 }).toString('hex'))
    d.prepare('insert into tokens values(?,?,?,?)').run(sha('old-session'), 'session', null, Date.now() + 1e9); d.prepare('insert into tokens values(?,?,?,?)').run(sha('old-mcp'), 'access', null, Date.now() + 1e9)
    d.prepare('insert into items values(?,?,?)').run('mine', JSON.stringify({ id: 'mine', type: 'page', title: '원래 있던 글', blocks: [], links: [], days: [], order: 1, createdAt: 1, updatedAt: 1, pub: PUB }), 7); d.close()
  }
  await boot()
  const old = device({ gps: 'old-session' }), owner = device()
  await ok('원래 글, 로그인, 공개 링크가 그대로 이어진다', async () => { const r = await old.json('/api/sync', { since: 0, changes: [] }); assert.equal(r.user, 'owner'); assert.equal(r.rev, 7); assert.equal(r.items[0].title, '원래 있던 글'); assert.ok((await (await fetch(`${U}/p/${PUB}`)).text()).includes('원래 있던 글')); assert.equal((await owner('/api/login', { login: 'gps', password: pw })).status, 200) })
  const call = async (token, name, args) => { const r = await (await fetch(U + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); return JSON.parse(r.result.content[0].text) }
  await ok('원래 MCP 연결도 이어진다', async () => assert.equal((await call('old-mcp', 'list_items', {})).items[0].id, 'mine'))

  await ok('개인정보 처리방침은 로그인하지 않아도 열린다', async () => { const r = await device()('/privacy'); assert.equal(r.status, 200); const t = await r.text(); assert.match(t, /개인정보 처리방침/); assert.match(t, /해외에 보관하는 정보[\s\S]*Oracle[\s\S]*일본/) })
  await ok('계정 삭제 안내도 로그인하지 않아도 열린다', async () => { const r = await device()('/delete-account'); assert.equal(r.status, 200); assert.match(await r.text(), /인시핏 계정 삭제/) })
  const kim = device(), kimId = await ok('이메일로 가입하면 빈 공간에서 시작한다', async () => { assert.equal((await kim('/api/join', { login: 'kim', password: 'long-enough-1' })).status, 400); assert.equal((await kim('/api/join', { login: 'kim@a.co', password: 'short' })).status, 400); const r = await kim.json('/api/join', { login: ' Kim@A.co ', password: 'long-enough-1' }); assert.deepEqual((await kim.json('/api/sync', { since: 0, changes: [], user: r.user })).items, []); assert.equal((await device()('/api/join', { login: 'kim@a.co', password: 'long-enough-2' })).status, 409); return r.user })
  const sync = (d, user, changes = []) => d.json('/api/sync', { since: 0, changes, user })
  await ok('사람마다 글, 이력, 위젯, 파일, 실시간 알림이 나뉜다', async () => {
    const up = await owner.json('/api/upload?name=a.txt', Buffer.from('주인의 파일')); assert.equal((await owner(up.url)).status, 200); assert.equal((await kim(up.url)).status, 404); assert.equal((await kim('/files/..%2f..%2f..%2fgps.sqlite')).status, 404)
    await sync(kim, kimId, [{ id: 'mine', set: { type: 'page', title: '김의 글' } }]); assert.equal((await sync(owner, 'owner')).items.find((x) => x.id === 'mine').title, '원래 있던 글'); assert.equal((await sync(kim, kimId)).items[0].title, '김의 글')
    await sync(owner, 'owner', [{ id: 'mine', set: { title: '주인이 고친 글' } }, { id: 'only', set: { type: 'page', title: '주인만' } }]); assert.equal((await kim('/api/history/only')).status, 404); assert.ok(!JSON.stringify(await kim.json('/api/history/mine')).includes('원래')); assert.ok(!(await (await kim('/api/widget?on=2027-01-05')).text()).includes('주인'))
    const ac = new AbortController(), r = (await fetch(U + '/api/events', { headers: { Cookie: 'gps=' + kim.jar.gps }, signal: ac.signal })).body.getReader(); await r.read(); await sync(owner, 'owner', [{ id: 'only', set: { title: '또' } }]); assert.equal(await Promise.race([r.read().then(() => '왔다'), new Promise((x) => setTimeout(x, 300, '조용'))]), '조용'); ac.abort()
  })
  await ok('함께 몰려도 섞이지 않는다', async () => { await Promise.all(Array.from({ length: 40 }, (_, i) => i % 2 ? sync(kim, kimId, [{ id: 'k' + i, set: { type: 'page', title: '김' } }]) : sync(owner, 'owner', [{ id: 'o' + i, set: { type: 'page', title: '주인' } }]))); const a = (await sync(kim, kimId)).items, b = (await sync(owner, 'owner')).items; assert.ok(a.every((x) => !x.id.startsWith('o')) && b.every((x) => !x.id.startsWith('k'))); assert.equal(a.filter((x) => x.id.startsWith('k')).length, 20) })
  await ok('공개를 거둔 주소도 남이 쓰지 못하고, 주인은 다시 쓸 수 있다', async () => {
    const t = 'withdrawn-token-0001', code = async () => (await fetch(`${U}/p/${t}`)).status, put = (d, u, id, pub) => sync(d, u, [{ id, set: { type: 'page', title: '거둔 글', pub } }])
    await put(owner, 'owner', 'wd', t); assert.equal(await code(), 200); await put(owner, 'owner', 'wd', null); assert.equal(await code(), 404); await put(kim, kimId, 'wd', t); assert.equal(await code(), 404); await put(owner, 'owner', 'wd', t); assert.equal(await code(), 200); await put(owner, 'owner', 'wd', null); await put(kim, kimId, 'wd', null)
  })
  await ok('남의 공개 주소를 적어도 가로채지 못한다', async () => { await sync(kim, kimId, [{ id: 'mine', set: { pub: PUB } }]); assert.ok((await (await fetch(`${U}/p/${PUB}`)).text()).includes('주인이 고친 글')); await sync(kim, kimId, [{ id: 'mine', set: { pub: null } }]); assert.equal((await fetch(`${U}/p/${PUB}`)).status, 200); await sync(kim, kimId, [{ id: 'mine', set: { pub: 'kim-public-token-01' } }]); assert.ok((await (await fetch(`${U}/p/kim-public-token-01`)).text()).includes('김의 글')) })
  await ok('다른 계정의 내용이 담긴 기기는 섞지 않고 멈춘다', async () => { for (const user of ['owner', undefined, null]) assert.equal((await kim('/api/sync', { since: 0, changes: [], user })).status, 409); assert.equal((await kim('/api/quick', { op: 'create', title: 'x' }, { 'X-GPS-User': 'owner' })).status, 409); assert.equal((await kim('/api/quick', { op: 'create', title: 'x' }, { 'X-GPS-User': kimId })).status, 200) })
  await ok('한도를 넘으면 파일과 새 항목을 받지 않고, 주인에게는 한도가 없다', async () => { const big = Buffer.alloc(20000, 1); assert.equal((await kim('/api/upload?name=a.bin', big)).status, 413); assert.equal((await owner('/api/upload?name=a.bin', big)).status, 200) })

  const g = device()
  await ok('소셜로 가입하고, 다시 오면 같은 계정이다', async () => { const r = await g('/auth/google'), u = new URL(r.headers.get('location')); assert.equal(u.host, 'accounts.google.com'); assert.equal(u.searchParams.get('redirect_uri'), U + '/auth/google/callback'); assert.ok(u.searchParams.get('code_challenge')); assert.equal(to(await social(g, 'google', '100')), '/'); const me = (await g.json('/api/me')).user, g2 = device(); await social(g2, 'google', '100'); assert.equal((await g2.json('/api/me')).user, me); const k = device(); await social(k, 'kakao', '100'); assert.notEqual((await k.json('/api/me')).user, me) })
  await ok('시작한 브라우저가 아니거나 두 번 쓰면 거절한다', async () => { const a = device(), u = new URL((await a('/auth/google')).headers.get('location')), cb = `/auth/google/callback?code=100&state=${u.searchParams.get('state')}`; assert.equal(to(await device()(cb)), '/?login=fail'); assert.equal(to(await a(cb)), '/'); assert.equal(to(await a(cb)), '/?login=fail'); assert.equal(to(await social(device(), 'google', 'bad')), '/?login=fail'); assert.equal(to(await device()('/auth/naver')), '/?login=fail') })
  await ok('원래 계정에 소셜을 연결하고, 남의 것은 연결하지 못한다', async () => { assert.equal(to(await social(owner, 'google', '100', '?link=1')), '/?login=taken'); assert.equal(to(await social(owner, 'google', '7', '?link=1')), '/?login=linked'); const d = device(); await social(d, 'google', '7'); assert.equal((await d.json('/api/me')).user, 'owner'); assert.equal(to(await device()('/auth/google?link=1')), '/?login=again'); const t = device({ ...owner.jar }), st = new URL((await t('/auth/google?link=1')).headers.get('location')).searchParams.get('state'); t.jar.gps = kim.jar.gps; assert.equal(to(await t(`/auth/google/callback?code=8&state=${st}`)), '/?login=again'); assert.equal((await kim.json('/api/account')).social.find((x) => x.id === 'google').on, null); assert.equal(to(await owner('/auth/google?link=1', null, { 'Sec-Fetch-Site': 'cross-site' })), '/?login=fail') })
  await ok('마지막 로그인 방법은 해제하지 못하고, 비밀번호를 정하면 된다', async () => { assert.equal((await g('/api/account/unlink', { provider: 'google' })).status, 400); assert.equal((await g('/api/account', { login: 'kim@a.co', password: 'long-enough-3' })).status, 409); assert.equal((await g('/api/account', { login: 'g@a.co', password: 'long-enough-3' })).status, 200); assert.equal((await g('/api/account/unlink', { provider: 'google' })).status, 200); assert.equal((await device()('/api/login', { login: 'g@a.co', password: 'long-enough-3' })).status, 200) })
  await ok('앱: 바깥 브라우저에서 로그인하고 값을 아는 앱만 이어받는다', async () => { const v = randomBytes(32).toString('base64url'), url = to(await social(device(), 'google', '55', '?app=' + sha(v, 'base64url'))), code = /^gps:\/\/login\?code=([\w-]+)$/.exec(url)[1], app = device(); assert.equal(to(await app(`/auth/app?code=${code}&verifier=wrong`)), '/?login=fail'); assert.equal(to(await app(`/auth/app?code=${code}&verifier=${v}`, null, { 'Sec-Fetch-Site': 'cross-site' })), '/?login=fail'); assert.equal(to(await app(`/auth/app?code=${code}&verifier=${v}`)), '/?login=new'); assert.ok(!(await app.json('/api/me')).ok); assert.equal((await app('/api/social/new', {})).status, 200); assert.ok((await app.json('/api/me')).ok); assert.equal(to(await app(`/auth/app?code=${code}&verifier=${v}`)), '/?login=fail') })
  await ok('앱: 그만두거나 실패해도 브라우저에 남지 않고 앱으로 돌아온다', async () => { const q = '?app=' + sha('v', 'base64url'), d = device(), st = new URL((await d('/auth/google' + q)).headers.get('location')).searchParams.get('state'); assert.equal(to(await d(`/auth/google/callback?error=access_denied&state=${st}`)), 'gps://login?login=cancel'); assert.equal(to(await arrive(device(), 'google', 'bad', q)), 'gps://login?login=fail') })
  await ok('비밀번호를 바꾸면 그 사람의 다른 기기만 풀린다', async () => { const two = device(); await two('/api/login', { login: 'gps', password: pw }); assert.equal((await owner('/api/account', { login: 'me@a.co', current: 'wrong', password: 'new-password-1' })).status, 403); assert.equal((await owner('/api/account', { login: 'me@a.co', current: pw, password: 'new-password-1' })).status, 200); assert.equal((await two('/api/account')).status, 401); assert.equal((await owner('/api/account')).status, 200); assert.equal((await kim('/api/account')).status, 200); assert.equal((await two('/api/login', { login: 'me@a.co', password: 'new-password-1' })).status, 200) })
  await ok('화면에 담긴 계정과 로그인한 계정이 다르면 파일과 계정 설정도 거절한다', async () => {
    const h = { 'X-GPS-User': 'owner' }; assert.equal((await kim('/api/upload?name=a.txt', new Uint8Array([1]), h)).status, 409); assert.equal((await kim('/api/account', null, h)).status, 409); assert.equal((await kim('/api/account/unlink', { provider: 'google' }, h)).status, 409)
  })
  await ok('겹쳐서 바꿔도 새 비밀번호가 되돌아가지 않는다', async () => {
    const d = device(), e = device(); await d('/api/join', { login: 'two@a.co', password: 'first-password' }); await e('/api/login', { login: 'two@a.co', password: 'first-password' })
    const s = (await Promise.all([d('/api/account', { login: 'two@a.co', password: 'second-password', current: 'first-password' }), e('/api/account', { login: 'two2@a.co', current: 'first-password' })])).map((r) => r.status); assert.equal(s.filter((x) => x === 200).length, 1, String(s))
    const inn = async (login, password) => (await device()('/api/login', { login, password })).status; assert.equal(await inn('two@a.co', 'second-password'), s[0] === 200 ? 200 : 401); assert.equal(await inn('two2@a.co', 'first-password'), s[0] === 200 ? 401 : 200)
  })
  await ok('앱에서 시작한 소셜 연결도 시작한 계정에만 붙는다', async () => {
    const app = device(); await social(app, 'kakao', '9100'); const { id } = await app.json('/api/account'), count = async () => (await app.json('/api/account')).social.filter((x) => x.on !== null).length
    const back = async (sub, who) => { const v = randomBytes(32).toString('base64url'), url = to(await social(device(), 'google', sub, `?link=1${who}&app=` + sha(v, 'base64url'))); return `/auth/app?code=${/^gps:\/\/login\?code=([\w-]+)$/.exec(url)[1]}&verifier=${v}` }
    const late = await back('9101', '&user=' + id); await app('/api/logout', {}); await social(app, 'kakao', '9102'); assert.equal(to(await app(late)), '/?login=again'); assert.equal(await count(), 1)
    await app('/api/logout', {}); await social(app, 'kakao', '9100'); assert.equal(to(await app(await back('9101', '&user=' + id))), '/?login=linked'); assert.equal(await count(), 2)
    assert.equal(to(await device()('/auth/google?link=1&app=' + 'x'.repeat(43))), '/?login=again')
  })
  await ok('처음 보는 소셜로 들어와도 묻기 전에는 계정이 생기지 않고, 쓰던 계정에 연결할 수 있다', async () => {
    const count = () => { const d = new DatabaseSync(join(dir, 'accounts.sqlite'), { readOnly: true }), v = d.prepare('select count(*) n from users').get().n; d.close(); return v }, at = { 'X-Forwarded-For': '10.7.0.1' }
    const d = device(); await d('/api/join', { login: 'had@a.co', password: 'had-password-1' }, at); const mine = (await d.json('/api/me')).user, before = count()
    const e = device(); assert.equal(to(await arrive(e, 'google', 'had')), '/?login=new'); assert.equal(count(), before); const me = await e.json('/api/me'); assert.ok(!me.ok); assert.deepEqual(me.fresh, { id: 'google', label: 'had@gmail.com' }); assert.equal((await device().json('/api/me')).fresh, null)
    assert.equal((await e('/api/social/old', { login: 'had@a.co', password: 'wrong' }, at)).status, 401); assert.ok((await e.json('/api/me')).fresh); assert.equal((await e('/api/social/old', { login: 'had@a.co', password: 'had-password-1' }, at)).status, 200)
    assert.equal((await e.json('/api/me')).user, mine); assert.equal((await e.json('/api/me')).fresh, null); const f = device(); assert.equal(to(await arrive(f, 'google', 'had')), '/'); assert.equal((await f.json('/api/me')).user, mine)
    // 비밀번호가 없어도 이미 연결한 다른 소셜로 확인한다
    const k = device(); assert.equal(to(await arrive(k, 'kakao', '7001')), '/?login=new'); assert.equal(to(await arrive(k, 'google', 'nobody', '?with=1')), '/?login=none'); assert.equal((await k.json('/api/me')).fresh.id, 'kakao'); assert.equal(to(await k('/auth/google?with=1', null, { 'Sec-Fetch-Site': 'cross-site' })), '/?login=fail')
    assert.equal(to(await arrive(k, 'google', 'had', '?with=1')), '/?login=linked'); assert.equal((await k.json('/api/me')).user, mine); assert.equal(count(), before)
    // 같은 곳의 소셜이 이미 있으면 바꾸지 않고, 그만두거나 들고 있지 않으면 아무것도 하지 않는다
    const g3 = device(); await arrive(g3, 'google', 'had2'); assert.equal((await g3('/api/social/old', { login: 'had@a.co', password: 'had-password-1' }, at)).status, 409); assert.ok(!(await g3.json('/api/me')).ok); await g3('/api/social/cancel', {}); assert.equal((await g3('/api/social/new', {})).status, 410); assert.equal(to(await arrive(device(), 'google', 'had', '?with=1')), '/?login=fail'); assert.equal(count(), before)
    // 앱에서는 바깥 브라우저에 쿠키가 없고 앱에서 마무리한다
    const app = device(), turn = async (p, sub, q = '') => { const v = randomBytes(32).toString('base64url'), url = to(await arrive(device(), p, sub, `?app=${sha(v, 'base64url')}${q}`)); return to(await app(`/auth/app?code=${/^gps:\/\/login\?code=([\w-]+)$/.exec(url)[1]}&verifier=${v}`)) }
    await d('/api/account/unlink', { provider: 'kakao' }); assert.equal(await turn('kakao', '7002'), '/?login=new'); assert.equal(await turn('google', 'had', '&with=1'), '/?login=linked'); assert.equal((await app.json('/api/me')).user, mine)
  })
  const post = (d, p, f, h = {}) => d(p, Buffer.from(new URLSearchParams(f).toString()), { 'Content-Type': 'application/x-www-form-urlencoded', ...h })
  await ok('메일로 받은 주소에서 비밀번호를 한 번만 다시 정하고, 있던 로그인은 끊긴다', async () => {
    await halt(); await boot(); const mail = await mailbox(18191), at = { 'X-Forwarded-For': '10.8.0.1' }, d = device(), ask = (login, ip = '10.8.0.1') => device()('/api/forgot', { login }, { 'X-Forwarded-For': ip, Host: 'evil.example' })
    try {
      await d('/api/join', { login: 'lost@a.co', password: 'first-password' }, at); await social(d, 'google', 'lost', '?link=1')
      const a = await ask('lost@a.co'), b = await ask('nobody@a.co'); assert.deepEqual([a.status, await a.json()], [b.status, await b.json()]); const m = await mail.next(1); assert.deepEqual(m.to, ['lost@a.co']); assert.match(m.text, /Google/)
      const link = /http\S+\/auth\/reset\?token=([\w-]+)/.exec(m.text); assert.ok(link[0].startsWith(U + '/auth/reset')); const token = link[1], page = await d(link[0]); assert.equal(page.status, 200); assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
      assert.equal((await post(device(), '/auth/reset', { token, password: 'short' })).status, 400); assert.equal((await d('/api/account')).status, 200); assert.equal((await post(device(), '/auth/reset', { token, password: 'brand-new-password' })).status, 200)
      assert.equal((await d('/api/account')).status, 401); assert.equal((await post(device(), '/auth/reset', { token, password: 'another-password' })).status, 400); assert.equal((await device()(link[0])).status, 400)
      assert.equal((await device()('/api/login', { login: 'lost@a.co', password: 'first-password' })).status, 401); assert.equal((await d('/api/login', { login: 'lost@a.co', password: 'brand-new-password' })).status, 200)
      // 소셜로만 가입한 사람에게는 어디로 들어가는지 알려 준다
      await social(device(), 'google', 'only'); await ask('only@gmail.com'); const o = await mail.next(2); assert.match(o.text, /Google/); assert.ok(!o.text.includes('token='))
      // 이메일을 바꾸면 먼저 보낸 주소는 쓸 수 없다
      await ask('lost@a.co'); const t2 = /token=([\w-]+)/.exec((await mail.next(3)).text)[1]; assert.equal((await d('/api/account', { login: 'found@a.co', current: 'brand-new-password' })).status, 200); assert.equal((await post(device(), '/auth/reset', { token: t2, password: 'another-password' })).status, 400)
      await ask('a@a.co'); const s = []; for (let i = 0; i < 2; i++) s.push((await ask('a@a.co')).status); assert.equal(s.at(-1), 429); for (let i = 0; i < 5; i++) await ask('found@a.co', '10.8.1.' + i); await mail.next(7); assert.equal(mail.got.filter((x) => x.to[0] === 'found@a.co').length, 3); assert.equal(mail.got.length, 6)
    } finally { mail.close() }
  })
  await ok('계정을 지우면 글, 파일, 공개 링크, 로그인이 모두 사라지고 남의 것은 그대로다', async () => {
    const at = { 'X-Forwarded-For': '10.8.2.1' }, d = device(), pub = 'bye-public-token-123'; await d('/api/join', { login: 'bye@a.co', password: 'bye-password' }, at); const { user } = await d.json('/api/me')
    assert.equal((await d('/api/sync', { since: 0, user, changes: [{ id: 'bye', set: { type: 'page', title: '지울 글', pub, order: 1, createdAt: 1, updatedAt: 1 } }] })).status, 200); await d('/api/upload?name=a.txt', new Uint8Array([1])); assert.equal((await fetch(U + '/p/' + pub)).status, 200); assert.ok(existsSync(join(dir, 'users', user, 'gps.sqlite')))
    for (const [body, s] of [[{ sure: true }, 403], [{ sure: true, current: 'wrong-password' }, 403], [{ current: 'bye-password' }, 400]]) assert.equal((await d('/api/account/delete', body)).status, s)
    assert.equal((await d('/api/account/delete', { sure: true, current: 'bye-password' })).status, 200); assert.ok(!existsSync(join(dir, 'users', user))); assert.equal((await d('/api/account')).status, 401); assert.equal((await fetch(U + '/p/' + pub)).status, 404); assert.equal((await device()('/api/login', { login: 'bye@a.co', password: 'bye-password' })).status, 401)
    // 지운 뒤 같은 이메일로 가입하면 빈 계정이고, 지운 링크는 남이 이어 쓸 수 없다
    await d('/api/join', { login: 'bye@a.co', password: 'bye-password' }, at); const again = (await d.json('/api/me')).user; assert.notEqual(again, user); assert.equal((await d.json('/api/sync', { since: 0, user: again, changes: [{ id: 'x', set: { type: 'page', title: '가로채기', pub, order: 1, createdAt: 1, updatedAt: 1 } }] })).items.length, 1); assert.equal((await fetch(U + '/p/' + pub)).status, 404)
    assert.equal((await kim('/api/account')).status, 200); const o = device(); await o('/api/login', { login: 'me@a.co', password: 'new-password-1' }); assert.equal((await o('/api/account/delete', { sure: true, current: 'new-password-1' })).status, 403); assert.ok(existsSync(join(dir, 'gps.sqlite')))
  })
  await ok('MCP 승인은 화면에 보인 계정에만 열린다', async () => {
    const redirect = 'http://localhost:9/cb', b = device(), sent = (d, f) => d('/oauth/approve', Buffer.from(new URLSearchParams(f).toString()), { 'Content-Type': 'application/x-www-form-urlencoded' })
    const { client_id } = await b.json('/register', { client_name: '시험', redirect_uris: [redirect], token_endpoint_auth_method: 'none' }), open = async () => (await b('/authorize?' + new URLSearchParams({ client_id, redirect_uri: redirect, response_type: 'code', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' }))).text(), field = (h, k) => new RegExp(`name="${k}" value="([^"]+)"`).exec(h)?.[1]
    await social(b, 'google', 'mcp-a'); const h = await open(), id = field(h, 'id'), user = field(h, 'user'); await b('/api/logout', {}); await social(b, 'google', 'mcp-b')
    const r = await sent(b, { id, user }), again = await r.text(); assert.equal(r.status, 409); assert.notEqual(field(again, 'user'), user); assert.equal(field(again, 'user'), (await b.json('/api/me')).user)
    assert.match(to(await sent(b, { id, user: field(again, 'user') })), /^http:\/\/localhost:9\/cb\?code=/)
    { const c = device(); assert.equal(to(await arrive(c, 'google', 'mcp-c', '?ask=' + field(await open(), 'id'))), '/?login=new'); assert.match((await c.json('/api/social/new', {})).next, /^\/oauth\/ask\//) }
    const h2 = await open(); await b('/api/logout', {}); const out = await sent(b, { id: field(h2, 'id'), user: field(h2, 'user') }); assert.equal(out.status, 409); assert.match(await out.text(), /name="password"/)
  })
  await ok('꺼진 소셜은 남은 로그인 방법으로 치지 않는다', async () => {
    await halt(); await boot(); const d = device(); await social(d, 'google', 'off-1'); await social(d, 'kakao', '9001', '?link=1'); assert.equal((await d.json('/api/account')).social.filter((x) => x.on !== null).length, 2); await halt(); await boot({ GOOGLE_ID: '' })
    assert.equal((await d('/api/account/unlink', { provider: 'kakao' })).status, 400); assert.equal((await d('/api/account/unlink', { provider: 'google' })).status, 200)
  })
  await ok('가입은 열어 두지 않으면 닫혀 있다. 새 사람은 못 들어오고, 있던 사람은 들어온다', async () => { await halt(); await boot({ SIGNUP: '' }); assert.equal((await device()('/api/join', { login: 'x@a.co', password: 'long-enough-1' })).status, 403); { const d = device(); assert.equal(to(await arrive(d, 'google', '999')), '/?login=new'); assert.equal((await d('/api/social/new', {})).status, 403); assert.ok(!(await d.json('/api/me')).ok); assert.equal((await d('/api/social/old', { login: 'kim@a.co', password: 'long-enough-1' })).status, 200) }; assert.equal(to(await social(device(), 'google', '7')), '/'); assert.equal((await sync(kim, kimId)).items.find((x) => x.id === 'mine').title, '김의 글'); assert.ok((await (await fetch(`${U}/p/kim-public-token-01`)).text()).includes('김의 글')) })
  await ok('자기 계정으로 로그인해도 틀린 횟수는 지워지지 않고, 여러 곳에서 틀리면 답이 늦어진다', async () => {
    const at = (ip) => ({ 'X-Forwarded-For': ip }), my = () => device()('/api/login', { login: 'kim@a.co', password: 'long-enough-1' }, at('10.9.0.1')), miss = async (ip) => (await device()('/api/login', { login: 'me@a.co', password: 'guess' }, at(ip))).status, seen = []
    for (let i = 0; i < 12; i++) { seen.push(await miss('10.9.0.1')); if (i < 9) assert.equal((await my()).status, 200) } assert.deepEqual(seen, [...Array(10).fill(401), 429, 429])
    const t = performance.now(); assert.equal(await miss('10.9.0.2'), 401); assert.ok(performance.now() - t > 450); assert.equal((await device()('/api/login', { login: 'me@a.co', password: 'new-password-1' }, at('10.9.0.3'))).status, 200)
  })
  await ok('이전 버전으로 되돌릴 수 있게 원래 표가 남아 있다', () => { const d = new DatabaseSync(join(dir, 'gps.sqlite')); assert.ok(d.prepare("select v from kv where k='password'").get()); assert.ok(d.prepare('select 1 from tokens where hash=?').get(sha('old-session'))); d.close(); assert.ok(existsSync(join(dir, 'users', kimId, 'gps.sqlite'))) })
  console.log(`\n${n}개 모두 통과`)
} catch (e) { console.error('\n실패:', e); process.exitCode = 1 } finally { srv?.kill(); rmSync(dir, { recursive: true, force: true }) }
