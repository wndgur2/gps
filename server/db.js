import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync, existsSync, readdirSync, unlinkSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { TYPES, KINDS, STATUS, GPS, isGps, PTYPES, VKINDS } from '../shared/data.js'
import { addRow, due } from '../shared/ops.js'
export { TYPES, KINDS, STATUS }

export const DATA = process.env.DATA_DIR || './data'
mkdirSync(join(DATA, 'files'), { recursive: true }); mkdirSync(join(DATA, 'backups'), { recursive: true })
export const db = new DatabaseSync(join(DATA, 'gps.sqlite'))
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
create table if not exists items(id text primary key, json text not null, rev integer not null);
create index if not exists items_rev on items(rev);
create table if not exists history(id integer primary key, item text not null, at integer not null, source text not null, before text not null);
create index if not exists history_item on history(item, id);
create table if not exists kv(k text primary key, v text not null);
create table if not exists tokens(hash text primary key, kind text not null, client text, expires integer not null);
create table if not exists clients(id text primary key, json text not null, created integer not null);`)
export const kv = (k) => db.prepare('select v from kv where k=?').get(k)?.v
export const setKv = (k, v) => db.prepare('insert into kv values(?,?) on conflict(k) do update set v=excluded.v').run(k, v)
export const events = new EventEmitter().setMaxListeners(0)
export const tx = (f) => { db.exec('begin immediate'); try { const r = f(); db.exec('commit'); return r } catch (e) { db.exec('rollback'); throw e } }

const items = new Map(db.prepare('select json from items').all().map((r) => { const x = JSON.parse(r.json); return [x.id, x] }))
let rev = db.prepare('select max(rev) r from items').get().r ?? 0
export const getRev = () => rev
export const raw = (id) => items.get(id)
export const all = () => [...items.values()].filter((x) => !x.deletedAt).sort((a, b) => a.order - b.order)
export const get = (id) => { const x = items.get(id); return x ? x.deletedAt ? undefined : x : id === 'gps' ? GPS : undefined }
export const ctx = { get, raw, every: () => [...items.values()], rows: (d) => all().filter((x) => d === 'gps' ? isGps(x) : x.parent === d && x.type !== 'db' && !x.sync), linked: (id) => { const x = items.get(id); return x ? linked(x).map((y) => y.id) : [] }, newId: randomUUID }
export const since = (r) => db.prepare('select json from items where rev>? order by rev').all(r).map((x) => JSON.parse(x.json))

// 사진은 파일로 한 번만 저장하고 글에는 주소만 남긴다
const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif' }
const image = (s) => { const m = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(s); if (!m) return s; const buf = Buffer.from(m[2], 'base64'), n = createHash('sha256').update(buf).digest('hex').slice(0, 40) + '.' + EXT[m[1]], f = join(DATA, 'files', n); if (!existsSync(f)) writeFileSync(f, buf); return '/files/' + n }
const images = (v) => typeof v === 'string' ? (v.startsWith('data:image/') ? image(v) : v) : Array.isArray(v) ? v.map(images) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, images(w)])) : v

// 올린 파일. 내용 해시를 이름으로 쓴다.
export function keepFile(buf, name = '') { const ext = (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? 'bin').toLowerCase(), n = createHash('sha256').update(buf).digest('hex').slice(0, 40) + '.' + ext, f = join(DATA, 'files', n); if (!existsSync(f)) writeFileSync(f, buf); return '/files/' + n }
// 어디에서도 쓰지 않는 파일을 지운다. 방금 올린 것은 하루 기다린다.
export function sweep() { const used = new Set(), add = (s) => { for (const m of s.matchAll(/\/files\/([0-9a-f]{40}\.[a-z0-9]+)/g)) used.add(m[1]) }; for (const r of db.prepare('select json from items').iterate()) add(r.json); for (const r of db.prepare('select before from history').iterate()) add(r.before); const d = join(DATA, 'files'); for (const n of readdirSync(d)) if (!used.has(n) && Date.now() - statSync(join(d, n)).mtimeMs > 864e5) unlinkSync(join(d, n)) }

const num = (v) => typeof v === 'number' && Number.isFinite(v)
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v), id0 = (v) => v === null || (typeof v === 'string' && /^[\w-]{1,64}$/.test(v))
const OK = {
  type: (v) => Object.hasOwn(KINDS, v), status: (v) => Object.hasOwn(STATUS, v), title: (v) => typeof v === 'string' && v.length <= 10000,
  date: (v) => v === null || (/^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)), days: (v) => Array.isArray(v) && v.every((d) => Number.isInteger(d) && d >= 0 && d <= 6),
  links: (v) => Array.isArray(v) && v.every((d) => typeof d === 'string'), blocks: (v) => Array.isArray(v) && v.every((b) => b && typeof b === 'object' && typeof b.type === 'string'),
  cover: (v) => v === null || (typeof v === 'string' && /^(\/(covers|files)\/[\w.-]+$|https:\/\/|data:image\/)/.test(v)), accent: (v) => /^#[0-9a-f]{6}$/i.test(v),
  order: num, createdAt: num, updatedAt: num, deletedAt: (v) => v === null || num(v), sample: (v) => typeof v === 'boolean',
  icon: (v) => v === null || (typeof v === 'string' && v.length <= 300 && !/[<>]/.test(v)), parent: id0, sub: id0, del: id0, tplDefault: id0, props: obj, schema: (v) => Array.isArray(v) && v.length <= 500 && v.every((p) => obj(p) && /^[\w$-]{1,64}$/.test(p.id) && typeof p.name === 'string' && Object.hasOwn(PTYPES, p.type)) && new Set(v.map((p) => p.id)).size === v.length,
  views: (v) => Array.isArray(v) && v.every((w) => obj(w) && typeof w.id === 'string' && Object.hasOwn(VKINDS, w.kind)), comments: (v) => Array.isArray(v) && v.every((c) => obj(c) && typeof c.id === 'string' && typeof c.text === 'string'), fav: (v) => v === null || num(v), pub: (v) => v === null || /^[\w-]{16,64}$/.test(v), font: (v) => v === null || v === 'serif' || v === 'mono', home: (v) => v === null || (Array.isArray(v) && v.length <= 20 && v.every((k) => typeof k === 'string')), titleName: (v) => typeof v === 'string' && v.length <= 200, every: (v) => v === null || obj(v), after: (v) => Array.isArray(v) && v.every((d) => typeof d === 'string'),
  ...Object.fromEntries(['small', 'wide', 'locked', 'tpl', 'sync', 'purged'].map((k) => [k, (v) => v === null || typeof v === 'boolean'])),
}
// 없던 칸을 되돌리면 null이 온다. 이 칸들은 빈 값으로 읽는다.
const EMPTY = { title: '', titleName: '', days: [], links: [], blocks: [], props: {}, schema: [], views: [], comments: [], after: [], sample: false }
const QUIET = new Set(['order', 'updatedAt', 'createdAt', 'sample', 'fav', 'del', 'every', 'comments', 'home'])
const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

// 바뀌기 전 값을 항상 이력에 남긴다. 앱에서 이어 치는 글은 10분 단위로 한 번만 남긴다.
function write(id, set, source, known) {
  const old = items.get(id)
  if (old?.purged) return old
  // 완전히 지우면 내용과 이력을 모두 없애고, 다른 기기에 알릴 표시만 남긴다
  if (set.purged) { const x = { id, type: old?.type ?? 'page', title: '', blocks: [], links: [], days: [], order: 0, purged: true, deletedAt: old?.deletedAt ?? Date.now(), updatedAt: Date.now() }; db.prepare('delete from history where item=?').run(id); return keep(id, x) }
  const next = old ? { ...old } : id === 'gps' ? { ...GPS } : { id, type: 'plan', title: '', status: 'todo', date: null, days: [], links: [], blocks: [], cover: null, accent: '#3c6e8f', order: Date.now(), createdAt: Date.now(), updatedAt: Date.now() }, before = {}
  for (let [k, v] of Object.entries(set)) {
    if (!OK[k]) continue
    if (v === null && k in EMPTY) v = EMPTY[k]
    if (!OK[k](v)) throw new Error(`'${k}' 값이 올바르지 않습니다`)
    if (['cover', 'blocks', 'props'].includes(k)) v = images(v)
    if (k === 'parent' && v && loops(id, v)) throw new Error('자기 안으로는 옮길 수 없습니다')
    // 이 기기가 아직 보지 못한 문단은 지우지 않고 뒤에 붙인다
    if (k === 'blocks' && known && old) { const has = new Set([...known, ...v.map((b) => b.id)]); v = [...v, ...old.blocks.filter((b) => !has.has(b.id))] }
    if (same(next[k], v)) continue
    if (old && !QUIET.has(k)) before[k] = old[k] ?? null
    next[k] = v
  }
  if (old && same(old, next)) return old
  if (Object.keys(before).length) {
    const last = source === 'app' && db.prepare('select * from history where item=? order by id desc limit 1').get(id)
    const b = last && last.source === 'app' && Date.now() - last.at < 6e5 && JSON.parse(last.before)
    if (!b || Object.keys(before).some((k) => !(k in b))) db.prepare('insert into history(item,at,source,before) values(?,?,?,?)').run(id, Date.now(), source, JSON.stringify(before))
  }
  return keep(id, next)
}
const keep = (id, x) => { db.prepare('insert into items values(?,?,?) on conflict(id) do update set json=excluded.json, rev=excluded.rev').run(id, JSON.stringify(x), ++rev); items.set(id, x); return x }
const loops = (id, up) => { for (let n = 0; up && n < 100; n++) { if (up === id) return true; up = items.get(up)?.parent } return false }
export function save(changes, source) {
  const r0 = rev, undo = new Map()
  try { const out = tx(() => changes.map(({ id, set, known }) => { if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || !set || typeof set !== 'object') throw new Error('항목 형식이 올바르지 않습니다'); if (!undo.has(id)) undo.set(id, items.get(id)); return write(id, set, source, Array.isArray(known) ? known : null) })); if (rev !== r0) events.emit('rev', rev); return out }
  catch (e) { rev = r0; for (const [id, x] of undo) x ? items.set(id, x) : items.delete(id); throw e }
}
export const history = (id, n = 20) => db.prepare('select * from history where item=? order by id desc limit ?').all(id, n).map((h) => ({ ...h, before: JSON.parse(h.before) }))
export const version = (id) => { const h = db.prepare('select * from history where id=?').get(id); return h && { ...h, before: JSON.parse(h.before) } }
export const newId = randomUUID

function mentions(blocks) { const out = new Set(), walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'mention' && v.props?.id) out.add(v.props.id); walk(v.content); walk(v.children); walk(v.rows); walk(v.cells) } }; walk(blocks); return out }
export const linked = (x) => all().filter((y) => y.id !== x.id && (x.links.includes(y.id) || y.links.includes(x.id)))
export const mentionedIn = (id) => all().filter((y) => y.id !== id && mentions(y.blocks).has(id))

// 휴지통은 30일 뒤에 비우고, 반복 템플릿은 정한 시각에 만든다
export function tend() {
  const old = [...items.values()].filter((x) => x.deletedAt && !x.purged && Date.now() - x.deletedAt > 30 * 864e5).map((x) => ({ id: x.id, set: { purged: true } })); if (old.length) save(old, 'system')
  for (const t of [...items.values()].filter((x) => due(x))) { const d = get(t.parent ?? 'gps'); if (d?.type === 'db') save([...addRow(d, ctx, { tpl: t.id }), { id: t.id, set: { every: { ...t.every, last: today() } } }], 'system') }
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export function backup() {
  const dir = join(DATA, 'backups'), f = join(dir, today() + '.sqlite')
  if (!existsSync(f)) db.prepare('vacuum into ?').run(f)
  readdirSync(dir).filter((n) => n.endsWith('.sqlite')).sort().slice(0, -14).forEach((n) => unlinkSync(join(dir, n)))
}
