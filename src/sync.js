import { createStore, get, set, clear } from 'idb-keyval'

// 기기에 먼저 저장하고, 바뀐 필드만 서버로 보낸다. 서버가 없는 곳(미리보기)에서는 기기에만 저장한다.
const kv = createStore('gps-sync', 'kv'), subs = new Set()
let had = false, state = 'local', user = null, rev = 0, pend = {}, sent = null, busy = false, again = false, timer, wait = 1000, es, hooks
export const getState = () => state
export const onState = (f) => { subs.add(f); return () => subs.delete(f) }
const to = (s) => { if (s !== state) { state = s; subs.forEach((f) => f()) } }
/** 이 탭에 담긴 내용의 주인. 다른 탭에서 계정이 바뀌었으면 서버가 거절한다 */
export const mine = () => had ? { 'X-GPS-User': user ?? 'owner' } : {}
const json = async (url, body) => { const r = await fetch('/api/' + url, { headers: mine(), ...body && { method: 'POST', headers: { ...mine(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) } }), ok = r.headers.get('content-type')?.includes('json'); const v = ok ? await r.json() : {}; if (!r.ok) throw Object.assign(new Error(v.error || '서버에 연결하지 못했어요'), { status: r.status }); return v }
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
  if (['local', 'out', 'other'].includes(state)) return
  if (busy) { again = true; return }
  busy = true; clearTimeout(timer); sent = pend; pend = {}
  try {
    const changes = Object.entries(sent).map(([id, p]) => { const x = hooks.raw(id); return x && { id, set: Object.fromEntries(p.f.map((k) => [k, x[k] ?? null])), known: p.k } }).filter(Boolean)
    let r, bad = []
    try { r = await json('sync', { since: rev, changes, user }) } catch (e) {
      // 서버가 받지 않는 값이 하나 섞여 있어도 나머지는 올라가게 한 항목씩 보낸다
      if (e.status !== 400 || changes.length < 2) throw e
      for (const c of changes) if (state !== 'local') try { r = await json('sync', { since: rev, changes: [c], user }) } catch (x) { if (x.status !== 400) throw x; bad.push(c.id) }
      if (!r) throw e
    }
    if (state === 'local') return // 기다리는 사이 기기의 내용을 비웠다
    if (bad.length) pend = merge(Object.fromEntries(bad.map((i) => [i, sent[i]])), pend)
    sent = null; await hooks.apply(r.items); rev = r.rev; await set('rev', rev, kv); if (user !== r.user) await set('user', user = r.user, kv); await keep(); wait = 1000
    to(bad.length ? 'error' : Object.keys(pend).length ? 'busy' : 'ok')
  } catch (e) {
    pend = merge(sent, pend); sent = null
    if (e.status === 401 || e.status === 409) { es?.close(); to(e.status === 401 ? 'out' : 'other') }
    else { to(e.status && e.status < 500 ? 'error' : 'off'); timer = setTimeout(sync, wait); wait = Math.min(wait * 2, 60000) }
  }
  busy = false; if (again) { again = false; sync() }
}
function listen() { es?.close(); es = new EventSource('/api/events'); es.onmessage = (e) => { if (+e.data !== rev) sync() }; es.onerror = () => { if (es.readyState === 2) setTimeout(() => !['out', 'other', 'local'].includes(state) && listen(), 15000) } }
addEventListener('online', sync); addEventListener('visibilitychange', () => { if (!document.hidden) { if (es?.readyState === 2) listen(); sync() } else if (Object.keys(pend).length) sync() })

// 처음 여는 기기만 서버를 기다린다. 한 번 맞춘 기기는 바로 연다.
export async function start(h) {
  hooks = h
  if (await get('on', kv)) { had = true; rev = await get('rev', kv) ?? 0; user = await get('user', kv) ?? null; pend = await get('pend', kv) ?? {}; state = 'busy'; listen(); sync(); return 'ready' }
  let me; try { me = await json('me') } catch { return h.empty() ? 'offline' : 'local' }
  if (!me.gps) return 'local'
  if (!me.ok) { state = 'out'; return 'login' }
  await join(); return 'ready'
}
async function join() {
  const r = await json('sync', { since: 0, changes: [], user: (await json('me')).user }); await hooks.first(r.items)
  rev = r.rev; state = 'busy'; if (!r.items.length) for (const x of hooks.every()) pend[x.id] = { f: Object.keys(x).filter((k) => k !== 'id') }
  await keep(); await set('rev', rev, kv); await set('user', user = r.user, kv); await set('on', true, kv); had = true; listen(); await sync()
}
export const api = json
export const unsent = () => Object.keys(merge(sent, pend)).length
/** how: 'login', 'join', 'social/new', 'social/old'. 이 기기에 이미 내용이 있으면 같은 사람일 때만 이어진다. */
export async function login(how, body) { const { next } = await json(how, body); if (next) { location.href = next; return new Promise(() => {}) } if (had && !await get('on', kv)) return leave(); if (await get('on', kv)) { to('busy'); listen(); await sync() } else await join() }
// 다른 탭이 기기의 내용을 지웠으면 이 탭에 남은 것도 버린다. 그대로 두면 다음 계정에 섞인다.
const tabs = new BroadcastChannel('gps')
const quit = () => { es?.close(); clearTimeout(timer); state = 'local'; pend = {}; sent = null; hooks?.drop() }
const leave = () => { quit(); location.href = '/'; return new Promise(() => {}) }
tabs.onmessage = () => { if (had) { quit(); location.reload() } }
// 이 기기에 담아 둔 것을 모두 지우고 처음부터 연다
async function forget() { quit(); tabs.postMessage('forget'); await clear(kv); await hooks.wipe(); await globalThis.caches?.delete('photos'); for (const k of Object.keys(localStorage)) if (!['theme', 'bell', 'wide'].includes(k)) localStorage.removeItem(k); location.href = '/' }
export async function logout() { if (Object.keys(pend).length) await sync(); if (Object.keys(pend).length) throw new Error('아직 올리지 못한 내용이 있어 로그아웃하지 않았어요'); await json('logout', {}); await forget() }
/** 계정을 지우고 이 기기에 담은 것도 지운다 */
export async function closeAccount(body) { await json('account/delete', { ...body, sure: true }); await forget() }
/** 다른 계정으로 로그인했을 때: 지금 계정으로 새로 열거나, 로그인만 풀고 이 기기의 내용은 그대로 둔다 */
export const switchUser = forget
export async function stay() { await json('logout', {}); to('out') }
