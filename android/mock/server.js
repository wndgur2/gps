// 안드로이드, 아이폰 앱 검사용 가짜 서버. 데이터는 메모리에만 있다.  node mock/server.js [포트]
// 검사용 스위치: POST /mock {"down":true} 연결 끊기, {"reject":true} 변경 거절, {"delay":ms}, {"signedOut":true}, {"remind":분}, {"theme":{"accent":[밝게, 어둡게],"on":[밝게, 어둡게]}} 테마 색, GET /mock 기록 보기
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), covers = join(here, '../../public/covers'), PORT = +(process.argv[2] || 8099)
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const plus = (n, from = new Date()) => { const d = new Date(from); d.setDate(d.getDate() + n); return iso(d) }
const P = (id, title, status, date) => ({ id, type: 'plan', title, status, date }), S = (id, title, days) => ({ id, type: 'system', title, status: 'doing', days, date: null }), W = (id, title) => ({ id, type: 'worry', title, status: 'todo' })
let rev = 1, sw = {}, log = [], n = 0
const files = new Map()
const goals = [
  { id: 'g-run', type: 'goal', title: '10km 쉬지 않고 달리기', icon: null, cover: '/covers/run.jpg', accent: '#386f3b', status: 'doing', date: plus(100), why: ['기록은 상관없다. 힘들 때 멈추지 않는 사람이 되고 싶다.', '작년 가을, 3km에서 걸었던 날이 계속 마음에 남아 있다. 그날 강바람은 정말 좋았는데.'], plans: [P('p1', '3km를 멈추지 않고 달리기', 'done', plus(-6)), P('p2', '5km를 멈추지 않고 달리기', 'doing', plus(0)), P('p3', '7km를 편한 속도로 달리기', 'todo', plus(3)), P('p4', '봄 10km 대회 나가기', 'todo', plus(100))], systems: [S('s1', '퇴근하고 바로 강변으로', [2, 4, new Date().getDay()]), S('s2', '전날 밤 운동화를 문 앞에 꺼내두기', [1, 3]), S('s3', '밤 11시에 휴대폰을 거실에 두기', [0, 1, 2, 3, 4, 5, 6])], worries: [W('w1', '무릎이 다시 아프면 어떡하지?'), W('w2', '퇴근이 늦은 날엔 둘 다 못 할 것 같다')] },
  { id: 'g-read', type: 'goal', title: '2027 트렌드 책 읽기', icon: '📚', cover: '/covers/read.jpg', accent: '#8a5a2b', status: 'doing', date: null, why: ['남의 요약 말고 내 생각으로 말하고 싶다.'], plans: [P('p5', '1장 읽고 한 줄 남기기', 'done', plus(-2)), P('p6', '2장 읽고 한 줄 남기기', 'todo', plus(0)), P('p7', '동료 한 명에게 이야기해 보기', 'todo', plus(8))], systems: [S('s3', '밤 11시에 휴대폰을 거실에 두기', [0, 1, 2, 3, 4, 5, 6])], worries: [W('w2', '퇴근이 늦은 날엔 둘 다 못 할 것 같다')] },
  { id: 'g-talk', type: 'goal', title: '영어 회의에서 먼저 말하기', icon: null, cover: null, accent: '#2c5a78', status: 'doing', date: null, why: ['틀려도 먼저 말하면 그 자리에 있는 사람이 된다.', '지난 회의에서 아는 내용이었는데도 끝까지 듣기만 했다.'], plans: [P('p8', '회의 전에 첫 문장 적어 두기', 'todo', null)], systems: [], worries: [] },
]
const pages = [{ id: 'pg1', type: 'page', title: '대회 준비물', icon: '🎒', cover: null, lines: [['h1', '챙길 것'], ['check', '운동화', true], ['check', '얇은 장갑', false], ['check', '번호표 옷핀, 네 개 넉넉하게', false], ['h2', '순서'], ['number', '한 시간 전에 도착하기'], ['number', '가볍게 몸 풀기'], ['bullet', '종아리', false, 1], ['bullet', '발목', false, 1], ['number', '맨 뒤에서 출발하기'], ['quote', '처음 1km는 일부러 천천히.'], ['code', 'pace = 7:00 / km'], ['text', '끝나면 강변에서 커피 마시기.']].map(([kind, text, checked = false, indent = 0], i) => ({ block: 'b' + i, kind, text, checked, indent })) },
  ...['올해 하고 싶은 것', '읽고 싶은 책', '주간 기록', '이사 체크리스트', '여행 계획', '회의 메모', '좋았던 문장', '가계부', '운동 기록'].map((title, i) => ({ id: 'pg' + (i + 2), type: 'page', title, icon: i % 3 ? null : '🌿', cover: i === 1 ? '/covers/read.jpg' : null, lines: [{ block: 'x' + i, kind: 'text', text: title + '에 적어 둔 글이에요.', checked: false, indent: 0 }] }))]
let extra = [], reminders = []
const all = () => { const m = new Map(); for (const g of goals) { m.set(g.id, g); for (const k of ['plans', 'systems', 'worries']) for (const x of g[k]) if (!m.has(x.id)) m.set(x.id, x) } for (const x of [...pages, ...extra]) m.set(x.id, x); return m }
const on = (x, d) => x.date === d || (x.days ?? []).includes(new Date(d + 'T12:00').getDay())
const linked = (x) => goals.filter((g) => [...g.plans, ...g.systems, ...g.worries].some((y) => y.id === x.id)).map((g) => g.id)
function widget(day) {
  const [y, m] = day.split('-').map(Number), days = {}, list = [...all().values()].filter((x) => x.type !== 'page')
  for (let d = new Date(y, m - 1, -6); d <= new Date(y, m, 14); d.setDate(d.getDate() + 1)) { const k = iso(d), v = list.filter((x) => on(x, k)).map(({ id, type, title, status }) => ({ id, type, title, status })); if (v.length) days[k] = v }
  const brief = ({ id, title, icon = null, type, cover = null }) => ({ id, title, icon, type, cover })
  return { rev, ...(sw.theme && { theme: sw.theme }), goals: goals.map(({ type, ...g }) => g), today: list.filter((x) => on(x, day)).map((x) => ({ id: x.id, type: x.type, title: x.title, status: x.status, date: x.date ?? null, goals: linked(x) })), days,
    favorites: [pages[0], goals[0], pages[1]].map(brief), recent: [goals[1], ...pages.slice(0, 7), goals[0].plans[1]].map(brief).slice(0, 12), pages: pages.map(({ id, title, icon }) => ({ id, title, icon })), reminders }
}
const html = `<!doctype html><html lang=ko><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content"><style>:root{color-scheme:light dark}body{font:17px system-ui;margin:0;padding:16px;background:#fcfaf6;color:#1f1c17}@media(prefers-color-scheme:dark){body{background:#171511;color:#f1ece2}}button,a,input{font:inherit;padding:10px;margin:4px 0;display:inline-block}footer{position:fixed;bottom:0;left:0;right:0;padding:12px;background:#386f3b;color:#fff}</style>
<h1>가짜 GPS</h1><p id=h></p><p id=v></p><p id=n></p><button onclick="fetch('/api/login',{method:'POST'}).then(()=>{n.textContent='로그인됨';window.GPSAndroid?.refresh()})">로그인</button><br>
<input type=file accept="image/*" onchange="n.textContent='고른 파일 '+this.files[0].name+' '+this.files[0].size"><br><button onclick="const a=document.createElement('a'),u=window.URL.createObjectURL(new Blob(['# 내보낸 글'],{type:'text/markdown'}));a.href=u;a.download='내보내기.md';a.click();window.URL.revokeObjectURL(u)">내보내기</button>
<a href="/files/get.txt" download>파일</a> <a href="/covers/run.jpg" target="_blank">사진</a> <a href="https://example.com/">바깥</a> <a href="/away">옮겨 가기</a> <a href="#in1">안1</a> <a href="#in2">안2</a><br><input placeholder="아래 입력" style="margin-top:380px"><footer>아래 바</footer>
<script>const s=()=>{h.textContent='위치 ['+location.hash+'] '+(window.c=(window.c||0)+1)};addEventListener('popstate',s);s();v.textContent='앱 '+(window.GPSAndroid?GPSAndroid.version():'없음')+', 어둡게 '+matchMedia('(prefers-color-scheme:dark)').matches;matchMedia('(prefers-color-scheme:dark)').onchange=e=>v.textContent='어둡게 바뀜 '+e.matches;addEventListener('click',e=>fetch('/hit?'+encodeURIComponent(e.target.textContent)))</script>`

createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), body = await new Promise((ok) => { const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => ok(Buffer.concat(b))) })
  const send = (code, v, h = {}) => { const b = Buffer.isBuffer(v) ? v : typeof v === 'string' ? v : JSON.stringify(v); r.writeHead(code, { 'Content-Type': typeof v === 'string' ? 'text/html; charset=utf-8' : 'application/json', 'Cache-Control': 'no-store', ...h }); r.end(b) }
  if (u.pathname === '/mock') { if (q.method === 'POST') { const v = JSON.parse(body); Object.assign(sw, v); if ('remind' in v) { const d = new Date(Date.now() + v.remind * 60000); reminders = [{ id: 'p2', title: '5km를 멈추지 않고 달리기', at: `${iso(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }]; rev++ } if (v.clear) log = []; if (v.bump) rev++ } return send(200, { rev, sw, reminders, log, extra, plans: goals.flatMap((g) => g.plans.map((p) => p.id + ' ' + p.status)), checks: pages[0].lines.filter((l) => l.kind === 'check').map((l) => l.checked) }) }
  if (sw.down) return q.socket.destroy()
  if (sw.delay && u.pathname.startsWith('/api')) await new Promise((ok) => setTimeout(ok, sw.delay))
  const mine = !sw.signedOut && /(?:^|; )gps=mock/.test(q.headers.cookie ?? '')
  const note = (code) => log.push(`${new Date().toISOString().slice(11, 23)} ${q.method} ${q.url} ${code} cookie=${!!q.headers.cookie} ${body.length && body.length < 400 ? body : body.length ? body.length + 'B' : ''}`)
  if (u.pathname === '/') return send(200, html, { 'Content-Security-Policy': "default-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:" })
  if (u.pathname === '/hit') { note(200); return send(200, {}) }
  if (u.pathname === '/away') { r.writeHead(302, { Location: 'https://example.com/' }); return r.end() }
  if (u.pathname === '/api/login') { sw.signedOut = false; return send(200, { ok: true }, { 'Set-Cookie': 'gps=mock; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000' }) }
  if (!mine) { note(401); return send(401, { error: '로그인이 필요합니다' }) }
  if (u.pathname.startsWith('/covers/')) { const f = join(covers, basename(u.pathname)); note(200); return existsSync(f) ? send(200, readFileSync(f), { 'Content-Type': 'image/jpeg' }) : send(404, {}) }
  if (u.pathname === '/files/get.txt') return send(200, Buffer.from('받은 파일'), { 'Content-Type': 'text/plain', 'Content-Disposition': 'attachment; filename="get.txt"' })
  if (u.pathname.startsWith('/files/')) { const f = files.get(u.pathname); return f ? send(200, f.body, { 'Content-Type': f.type }) : send(404, {}) }
  if (u.pathname === '/api/widget') { const s = JSON.stringify(widget(u.searchParams.get('on'))), tag = '"' + createHash('sha1').update(s).digest('hex').slice(0, 16) + '"'; if (q.headers['if-none-match'] === tag) { note(304); r.writeHead(304, { ETag: tag }); return r.end() } note(200); return send(200, Buffer.from(s), { ETag: tag }) }
  if (u.pathname.startsWith('/api/widget/page/')) { const p = pages.find((x) => x.id === decodeURIComponent(u.pathname.slice(17))); note(p ? 200 : 404); return p ? send(200, p) : send(404, {}) }
  if (u.pathname === '/api/upload') { const url = `/files/${++n}-${u.searchParams.get('name')}`; files.set(url, { body, type: q.headers['content-type'] }); note(200); return send(200, { url }) }
  if (u.pathname === '/api/quick') {
    const o = JSON.parse(body); if (sw.reject) { note(400); return send(400, { error: '거절' }) }
    const x = all().get(o.id); let id = o.id
    if (o.op === 'status') { if (!x) return note(404), send(404, {}); for (const g of goals) for (const p of [g, ...g.plans, ...g.systems]) if (p.id === o.id) p.status = o.status; for (const e of extra) if (e.id === o.id) e.status = o.status }
    else if (o.op === 'check') { const l = x?.lines?.find((l) => l.block === o.block); if (!l) return note(404), send(404, {}); l.checked = o.checked }
    else if (o.op === 'create') { id = 'n' + ++n; const e = { id, type: o.type, title: o.title, status: 'todo', date: o.date ?? null, body: o.body, link: o.link }; const g = goals.find((g) => g.id === o.link); if (o.type === 'page') pages.push({ ...e, icon: null, cover: null, lines: [{ block: 'z', kind: 'text', text: o.body ?? '', checked: false, indent: 0 }] }); else if (g && o.type !== 'goal') g[{ plan: 'plans', system: 'systems', worry: 'worries' }[o.type]].push(e); extra.push(e) }
    rev++; note(200); return send(200, { ok: true, id })
  }
  note(404); send(404, { error: '없는 주소' })
}).listen(PORT, '127.0.0.1', () => console.log('mock', PORT))
