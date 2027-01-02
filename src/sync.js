import { createStore, get, set, clear } from 'idb-keyval'

// 기기에 먼저 저장하고, 바뀐 필드만 서버로 보낸다. 서버가 없는 곳(미리보기)에서는 기기에만 저장한다.
const kv = createStore('gps-sync', 'kv'), subs = new Set()
let state = 'local', rev = 0, pend = {}, sent = null, busy = false, again = false, timer, wait = 1000, es, hooks
export const getState = () => state
export const onState = (f) => { subs.add(f); return () => subs.delete(f) }
const to = (s) => { if (s !== state) { state = s; subs.forEach((f) => f()) } }
const json = async (url, body) => { const r = await fetch('/api/' + url, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), ok = r.headers.get('content-type')?.includes('json'); const v = ok ? await r.json() : {}; if (!r.ok) throw Object.assign(new Error(v.error || '서버에 연결하지 못했어요'), { status: r.status }); return v }
const merge = (a, b) => { const o = { ...a }; for (const [id, p] of Object.entries(b ?? {})) o[id] = { f: [...new Set([...(o[id]?.f ?? []), ...p.f])], k: o[id]?.k || p.k ? [...new Set([...(o[id]?.k ?? []), ...(p.k ?? [])])] : undefined }; return o }

// 저장소가 항목을 바꿀 때마다 부른다
export function track(old, x) {
  if (state === 'local') return
  const f = Object.keys(x).filter((k) => k !== 'id' && x[k] !== old?.[k]); if (!f.length) return
  pend = merge(pend, { [x.id]: { f, k: f.includes('blocks') ? (old?.blocks ?? []).map((b) => b.id) : undefined } })
  if (state === 'ok') to('busy'); clearTimeout(timer); timer = setTimeout(sync, 400)
}
export const keep = () => state === 'local' ? null : set('pend', merge(sent, pend), kv)
export const changed = (id) => pend[id]?.f ?? []

export async function sync() {
  if (state === 'local' || state === 'out') return
  if (busy) { again = true; return }
  busy = true; clearTimeout(timer); sent = pend; pend = {}
  try {
    const changes = Object.entries(sent).map(([id, p]) => { const x = hooks.raw(id); return x && { id, set: Object.fromEntries(p.f.map((k) => [k, x[k] ?? null])), known: p.k } }).filter(Boolean)
    let r, bad = []
    try { r = await json('sync', { since: rev, changes }) } catch (e) {
      // 서버가 받지 않는 값이 하나 섞여 있어도 나머지는 올라가게 한 항목씩 보낸다
      if (e.status !== 400 || changes.length < 2) throw e
      for (const c of changes) try { r = await json('sync', { since: rev, changes: [c] }) } catch (x) { if (x.status !== 400) throw x; bad.push(c.id) }
      if (!r) throw e
    }
    if (bad.length) pend = merge(Object.fromEntries(bad.map((i) => [i, sent[i]])), pend)
    sent = null; await hooks.apply(r.items); rev = r.rev; await set('rev', rev, kv); await keep(); wait = 1000
    to(bad.length ? 'error' : Object.keys(pend).length ? 'busy' : 'ok')
  } catch (e) {
    pend = merge(sent, pend); sent = null
    if (e.status === 401) { es?.close(); to('out') }
    else { to(e.status && e.status < 500 ? 'error' : 'off'); timer = setTimeout(sync, wait); wait = Math.min(wait * 2, 60000) }
  }
  busy = false; if (again) { again = false; sync() }
}
function listen() { es?.close(); es = new EventSource('/api/events'); es.onmessage = (e) => { if (+e.data !== rev) sync() }; es.onerror = () => { if (es.readyState === 2) setTimeout(() => state !== 'out' && state !== 'local' && listen(), 15000) } }
addEventListener('online', sync); addEventListener('visibilitychange', () => { if (!document.hidden) { if (es?.readyState === 2) listen(); sync() } else if (Object.keys(pend).length) sync() })

// 처음 여는 기기만 서버를 기다린다. 한 번 맞춘 기기는 바로 연다.
export async function start(h) {
  hooks = h
  if (await get('on', kv)) { rev = await get('rev', kv) ?? 0; pend = await get('pend', kv) ?? {}; state = 'busy'; listen(); sync(); return 'ready' }
  let me; try { me = await json('me') } catch { return h.empty() ? 'offline' : 'local' }
  if (!me.gps) return 'local'
  if (!me.ok) { state = 'out'; return me.ready ? 'login' : 'setup' }
  await join(); return 'ready'
}
async function join() {
  const r = await json('sync', { since: 0, changes: [] }); await hooks.first(r.items)
  rev = r.rev; state = 'busy'; if (!r.items.length) for (const x of hooks.every()) pend[x.id] = { f: Object.keys(x).filter((k) => k !== 'id') }
  await keep(); await set('rev', rev, kv); await set('on', true, kv); listen(); await sync()
}
export async function login(password) { await json('login', { password }); if (await get('on', kv)) { to('busy'); listen(); await sync() } else await join() }
export async function logout() { if (Object.keys(pend).length) await sync(); if (Object.keys(pend).length) throw new Error('아직 올리지 못한 내용이 있어 로그아웃하지 않았어요'); await json('logout', {}); es?.close(); state = 'local'; await clear(kv); await hooks.wipe(); await globalThis.caches?.delete('photos'); location.href = '/' }
