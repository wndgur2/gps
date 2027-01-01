import { createSignal, createMemo, createRoot, batch } from 'solid-js'
import { createStore, setMany, values, clear } from 'idb-keyval'
import * as net from './sync'

export const TYPES = { goal: '목표', plan: '계획', system: '시스템', worry: '고민' }
export const STATUS = { todo: '시작 전', doing: '진행 중', paused: '쉬는 중', done: '완료' }
export const DAYS = ['일', '월', '화', '수', '목', '금', '토']
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const shortDate = (s) => { const d = day(s); return `${d.getMonth() + 1}월 ${d.getDate()}일` }
export const name = (x) => x?.title.trim() || '제목 없음'


// 항목마다 신호를 따로 둔다. 제목 한 글자를 고치면 그 제목을 그리는 곳만 다시 그린다.
const db = createStore('gps', 'items'), map = new Map(), cells = new Map(), dirty = new Set()
const [shape, bump] = createSignal(0, { equals: false }), [words, say] = createSignal(0, { equals: false }), [saving, setSaving] = createSignal('saved'), [netState, setNet] = createSignal(net.getState())
net.onState(() => setNet(net.getState()))
export const status = () => saving() === 'saved' && netState() !== 'local' ? netState() : saving()
export const wordsChanged = words
const cell = (id) => { let c = cells.get(id); if (!c) cells.set(id, c = createSignal(map.get(id))); return c }
export const find = (id) => { if (!id) return; const x = cell(id)[0](); return x && !x.deletedAt ? x : undefined }
export const peek = (id) => { const x = map.get(id); return x && !x.deletedAt ? x : undefined }

const LIGHT = new Set(['title', 'blocks', 'cover', 'accent', 'updatedAt', 'sample'])
function place(x) {
  const old = map.get(x.id); map.set(x.id, x); cell(x.id)[1](x)
  const heavy = !old || Object.keys(x).some((k) => !LIGHT.has(k) && x[k] !== old[k])
  if (heavy || (x.blocks !== old.blocks && !sameSet(mentions(x.blocks), mentions(old.blocks)))) bump(); if (!old || x.title !== old.title || x.blocks !== old.blocks) say()
}
let timer
const put = (x) => { net.track(map.get(x.id), x); place(x); dirty.add(x.id); setSaving('saving'); clearTimeout(timer); timer = setTimeout(flush, 250) }
export async function flush() {
  clearTimeout(timer); if (!dirty.size) return
  const ids = [...dirty]; dirty.clear()
  try { await net.keep(); await setMany(ids.map((i) => [i, map.get(i)]), db); if (!dirty.size) setSaving('saved') } catch { ids.forEach((i) => dirty.add(i)); setSaving('error') }
}
addEventListener('visibilitychange', () => document.hidden && flush()); addEventListener('pagehide', flush)

const make = (x) => ({ id: crypto.randomUUID(), type: 'plan', title: '', status: 'todo', date: null, days: [], links: [], blocks: [], cover: null, accent: '#386f3b', order: Date.now(), createdAt: Date.now(), updatedAt: Date.now(), ...x })
export function create(p) { const x = make(p); batch(() => put(x)); return x }
export function update(id, p) { const x = map.get(id); if (x) batch(() => put({ ...x, ...p, updatedAt: Date.now() })) }
export const remove = (ids) => batch(() => ids.forEach((i) => put({ ...map.get(i), deletedAt: Date.now() })))
export const restore = (ids) => batch(() => ids.forEach((i) => put({ ...map.get(i), deletedAt: null, updatedAt: Date.now() })))
export const toggleLink = (a, b) => batch(() => {
  const x = map.get(a), y = map.get(b), on = x.links.includes(b) || y.links.includes(a)
  if (!on) return update(a, { links: [...x.links, b] })
  if (x.links.includes(b)) update(a, { links: x.links.filter((i) => i !== b) }); if (y.links.includes(a)) update(b, { links: y.links.filter((i) => i !== a) })
})

// 연결: 직접 이은 것(links)과 글 속의 @언급을 모아 양방향으로 읽는다
const perBlock = new WeakMap(), perDoc = new WeakMap()
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x))
function walk(v, out) { if (Array.isArray(v)) v.forEach((w) => walk(w, out)); else if (v && typeof v === 'object') { if (v.type === 'mention' && v.props?.id) out.push(v.props.id); walk(v.content, out); walk(v.children, out); walk(v.rows, out); walk(v.cells, out) } return out }
export function mentions(blocks) { let s = perDoc.get(blocks); if (!s) { s = new Set(); for (const b of blocks) { let m = perBlock.get(b); if (!m) perBlock.set(b, m = walk(b, [])); for (const i of m) s.add(i) } perDoc.set(blocks, s) } return s }

// items: 순서, 유형, 상태, 날짜, 연결이 바뀔 때만 새로 만든다. 제목과 글은 find(id)로 읽는다.
export const [items, graph] = createRoot(() => {
  const items = createMemo(() => { shape(); return [...map.values()].filter((x) => !x.deletedAt).sort((a, b) => a.order - b.order) })
  const graph = createMemo(() => {
    const list = items(), ids = new Set(list.map((x) => x.id)), linked = new Map(list.map((x) => [x.id, new Set()])), said = new Map(list.map((x) => [x.id, new Set()])), edges = new Map()
    const add = (a, b, kind) => { if (a === b || !ids.has(b)) return; const k = a < b ? a + b : b + a; if (!edges.has(k)) edges.set(k, { source: a, target: b, kind }); if (kind === 'link') { linked.get(a).add(b); linked.get(b).add(a) } else said.get(b).add(a) }
    for (const x of list) for (const l of x.links) add(x.id, l, 'link')
    for (const x of list) for (const m of mentions(map.get(x.id).blocks)) add(x.id, m, 'mention')
    return { linked, said, edges: [...edges.values()], rank: new Map(list.map((x, i) => [x.id, i])), type: new Map(list.map((x) => [x.id, x.type])) }
  })
  return [items, graph]
})
export const related = (id, type) => { const g = graph(), s = g.linked.get(id); return s ? [...s].filter((i) => !type || g.type.get(i) === type).sort((a, b) => g.rank.get(a) - g.rank.get(b)) : [] }
export const isOn = (x, d) => x.date === iso(d) || (x.type === 'system' && x.status !== 'paused' && x.status !== 'done' && x.days.includes(d.getDay()))
export const dayText = (x) => x.days.length === 7 ? '매일' : [1, 2, 3, 4, 5, 6, 0].filter((d) => x.days.includes(d)).map((d) => DAYS[d]).join(' ')

export const text = (b) => Array.isArray(b?.content) ? b.content.map((i) => i.type === 'mention' ? name(find(i.props.id)) : i.text ?? (i.content || []).map((j) => j.text).join('')).join('') : typeof b?.content === 'string' ? b.content : ''
// 목표 본문 첫머리. 첫 소제목이 나오기 전까지 쓴 그대로 읽는다.
export function opening(blocks) { const out = []; for (const b of blocks) { if (b.type === 'heading') { if (out.length) break; continue } if (text(b).trim()) out.push(b); if (out.length === 4) break } return out }

const p = (t) => ({ id: crypto.randomUUID(), type: 'paragraph', content: t })
function samples() {
  const now = new Date(), on = (n) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n)); let o = 0
  const G = (title, cover, accent, body, date) => make({ type: 'goal', title, cover, accent, blocks: body.map(p), status: 'doing', date, order: ++o, sample: true })
  const C = (type, title, links, x = {}) => make({ type, title, links: links.map((g) => g.id), order: ++o, sample: true, ...x })
  const run = G('10km 쉬지 않고 달리기', '/covers/run.jpg', '#d9622b', ['기록은 상관없다. 힘들 때 멈추지 않는 사람이 되고 싶다.', '작년 가을, 3km에서 걸었던 날이 계속 마음에 남아 있다. 그날 강바람은 정말 좋았는데.'], on(100))
  const read = G('2027 트렌드 책 읽기', '/covers/read.jpg', '#b0702a', ['남이 정리해준 요약 말고, 내 생각으로 올해를 내다보고 싶다.', '연말에 서점에서 훑어보다가 오랜만에 설렜다.'], on(30))
  const talk = G('영어 회의에서 먼저 말하기', '/covers/talk.jpg', '#4f7a3a', ['완벽한 문장보다, 하고 싶은 말을 제때 하는 사람이 되고 싶다.', '지난 회의에서 좋은 생각이 있었는데 문장을 고르다가 지나가 버렸다.'], null)
  return [run, read, talk,
    C('plan', '3km를 멈추지 않고 달리기', [run], { status: 'done', date: on(-6) }), C('plan', '5km를 멈추지 않고 달리기', [run], { status: 'doing', date: on(12) }), C('plan', '7km를 편한 속도로 달리기', [run], { date: on(45) }), C('plan', '봄 10km 대회 나가기', [run], { date: on(100) }),
    C('plan', '목차를 보고 궁금한 장 세 개 고르기', [read], { date: on(2) }), C('plan', '고른 세 장 먼저 읽기', [read], { date: on(16) }), C('plan', '내 일과 연결되는 생각 한 쪽 쓰기', [read], { date: on(30) }),
    C('plan', '자주 쓰는 첫마디 열 개 모으기', [talk], { status: 'done', date: on(-9) }), C('plan', '회의마다 질문 하나 하기', [talk], { status: 'doing' }), C('plan', '책에서 얻은 생각을 영어로 5분 공유하기', [talk, read], { date: on(34) }),
    C('system', '퇴근하고 바로 강변으로', [run], { status: 'doing', days: [2, 4] }), C('system', '전날 밤 운동화를 문 앞에 꺼내두기', [run], { status: 'doing', days: [1, 3] }), C('system', '밤 11시에 휴대폰을 거실에 두기', [read, run], { status: 'doing', days: [0, 1, 2, 3, 4] }), C('system', '자기 전 스탠드만 켜고 10쪽', [read], { status: 'doing', days: [0, 1, 3] }), C('system', '점심에 20분 소리 내어 말하기', [talk], { status: 'doing', days: [5] }),
    C('worry', '무릎이 다시 아프면 어떡하지?', [run]), C('worry', '끝까지 다 읽어야 할까?', [read]), C('worry', '퇴근이 늦은 날엔 둘 다 못 할 것 같다', [run, read]), C('worry', '못 알아들었을 때 다시 묻는 게 부끄럽다', [talk])]
}

// 서버에서 온 값. 아직 보내지 않은 필드는 이 기기의 것을 지킨다.
async function apply(list) {
  const out = []
  for (const y of list) {
    const x = map.get(y.id), n = { ...y }, mine = net.changed(y.id)
    if (x) for (const k of Object.keys(x)) if (mine.includes(k) || (k in y && JSON.stringify(x[k]) === JSON.stringify(y[k]))) n[k] = x[k]
    if (x && Object.keys(n).length === Object.keys(x).length && Object.keys(n).every((k) => n[k] === x[k])) continue
    out.push([n.id, n])
  }
  if (out.length) { batch(() => out.forEach(([, n]) => place(n))); await setMany(out, db) }
}
const fill = (all) => batch(() => { map.clear(); all.forEach((x) => map.set(x.id, x)); for (const [id, c] of cells) c[1](map.get(id)); bump(); say() })
const wipe = async () => { clearTimeout(timer); dirty.clear(); await clear(db) }
export async function load() {
  const all = await values(db); if (all.length) fill(all)
  const seed = async () => { const s = samples(); await setMany(s.map((x) => [x.id, x]), db); fill(s) }
  const how = await net.start({ raw: (id) => map.get(id), every: () => [...map.values()], empty: () => !all.length, apply, wipe,
    first: async (list) => { if (list.length) { await wipe(); await setMany(list.map((x) => [x.id, x]), db); fill(list) } else if (!map.size) await seed() } })
  if (how === 'local' && !all.length) await seed()
  return how
}
export function readImage(file, max = 1800) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), i = new Image()
    i.onerror = () => { URL.revokeObjectURL(url); no(new Error('이 이미지는 열 수 없어요')) }
    i.onload = () => { const k = Math.min(1, max / Math.max(i.width, i.height)), cv = document.createElement('canvas'); cv.width = i.width * k; cv.height = i.height * k; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(i, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); ok(cv.toDataURL('image/jpeg', .85)) }
    i.src = url
  })
}
