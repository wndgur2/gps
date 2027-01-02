import { propsOf, propOf, FIXED, TYPES, write, match, defaults, nextUid, fromDate, isGps, dbIdOf } from './data.js'
import { fresh, remap } from './blocks.js'
// 여러 항목이 함께 바뀌는 동작. 바꿀 것을 [{ id, set }]로 돌려주고, 저장은 부르는 쪽이 한다.
// ctx: shared/data.js의 것에 every()(지운 것 포함 모든 항목), raw(id), newId()를 더한 것
export function family(id, ctx, live = true) { const by = new Map(); for (const x of ctx.every()) if (x.parent && !x.purged && (!live || !x.deletedAt)) { let l = by.get(x.parent); if (!l) by.set(x.parent, l = []); l.push(x.id) } const out = [], seen = new Set([id]); const go = (i) => { for (const c of by.get(i) ?? []) if (!seen.has(c)) { seen.add(c); out.push(c); go(c) } }; go(id); return out }
export function trash(ids, ctx) { const at = Date.now(), out = new Map(); for (const id of ids) for (const i of [id, ...family(id, ctx)]) if (!out.has(i) && !ctx.raw(i)?.deletedAt) out.set(i, { id: i, set: { deletedAt: at, del: id } }); return [...out.values()] }
export function untrash(id, ctx) {
  const x = ctx.raw(id); if (!x || x.purged) throw new Error('되살릴 수 없는 항목이에요'); const up = x.parent && ctx.raw(x.parent), lost = up && (up.deletedAt || up.purged)
  return [{ id, set: { deletedAt: null, del: null, ...(lost && { parent: null }) } }, ...family(id, ctx, false).filter((i) => ctx.raw(i).deletedAt && ctx.raw(i).del === (x.del ?? id)).map((i) => ({ id: i, set: { deletedAt: null, del: null } }))]
}
export const purge = (ids, ctx) => { const out = new Set(); for (const id of ids) for (const i of [id, ...family(id, ctx, false)]) if (ctx.raw(i)?.deletedAt) out.add(i); return [...out].map((id) => ({ id, set: { purged: true } })) }
const KEEP = ['type', 'title', 'icon', 'cover', 'accent', 'status', 'date', 'days', 'links', 'blocks', 'props', 'font', 'small', 'wide', 'schema', 'views', 'titleName', 'parent', 'sync', 'sub', 'tpl', 'tplDefault', 'every']
// 함께 복제한 항목을 가리키는 값은 모두 새 id로 바꾼다
const swap = (v, m) => typeof v === 'string' ? m.get(v) ?? v : Array.isArray(v) ? v.map((w) => swap(w, m)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, swap(w, m)])) : v
const clone = (x, m, over) => { const s = {}; for (const k of KEEP) if (x[k] !== undefined) s[k] = x[k]; s.blocks = remap(fresh(s.blocks), m); s.props = remap(s.props ?? {}, m); for (const k in s.props) if (Array.isArray(s.props[k])) s.props[k] = s.props[k].map((v) => m.get(v) ?? v); if (s.parent && m.has(s.parent)) s.parent = m.get(s.parent); if (s.sub && m.has(s.sub)) s.sub = m.get(s.sub); if (s.tplDefault) s.tplDefault = m.get(s.tplDefault) ?? null; if (s.schema) s.schema = swap(s.schema, m); if (s.views) s.views = swap(s.views.map(({ pub, ...v }) => v), m); const now = Date.now(); return { ...s, createdAt: now, updatedAt: now, ...over } }
const uids = (db, set, ctx, plus = 0) => { for (const p of db?.schema ?? []) if (p.type === 'uid') set.props = { ...set.props, [p.id]: nextUid(db, p, ctx) + plus }; return set }
// 페이지로 되돌린 것은 받은 번호를 갖고 있다. 사본은 가져가지 않고, 유형을 정할 때 새로 받는다.
const bare = (props, ctx) => { const no = new Set((ctx.get('gps')?.schema ?? []).filter((p) => p.type === 'uid').map((p) => p.id)); return Object.fromEntries(Object.entries(props ?? {}).filter(([k]) => !no.has(k))) }
const copy = (i, m, ctx, over = {}) => { const s = clone(ctx.raw(i), m, over); return over.props ? s : { ...s, props: bare(s.props, ctx) } }
export function duplicate(id, ctx, over = {}) {
  const x = ctx.get(id); if (!x) throw new Error('복제할 항목이 없어요'); const ids = [id, ...family(id, ctx)], m = new Map(ids.map((i) => [i, ctx.newId()]))
  const sib = ctx.every().filter((y) => !y.deletedAt && y.parent === x.parent && y.order > x.order).map((y) => y.order), next = sib.length ? Math.min(...sib) : x.order + 2
  return ids.map((i) => ({ id: m.get(i), set: copy(i, m, ctx, i === id ? uids(ctx.get(dbIdOf(x, ctx)), { title: x.title ? x.title + ' 사본' : '', order: (x.order + next) / 2, props: bare(remap(x.props ?? {}, m), ctx), ...over }, ctx) : {}) }))
}
// 데이터베이스에 새 페이지. 템플릿이 있으면 그 내용으로 시작한다.
export function addRow(db, ctx, { set = {}, tpl, id = ctx.newId(), plus = 0 } = {}) {
  const t = tpl === null ? null : ctx.raw(tpl ?? db.tplDefault), gps = db.id === 'gps', now = Date.now(), first = { status: ['goal', 'system'].includes(set.type) ? 'doing' : 'todo' }, base = { type: gps ? 'plan' : 'page', title: '', order: now + plus, createdAt: now, updatedAt: now, ...(!gps && { parent: db.id }), blocks: [], props: {} }
  if (!t || t.deletedAt) return [{ id, set: uids(db, { ...base, ...(gps && first), ...set, props: { ...set.props } }, ctx, plus) }]
  const kids = family(t.id, ctx), m = new Map([[t.id, id], ...kids.map((i) => [i, ctx.newId()])]), c = clone(t, m, {}); delete c.every
  return [{ id, set: uids(db, { ...c, ...base, type: c.type, blocks: c.blocks, title: c.title, ...(gps && { parent: null, ...(set.type && set.type !== t.type && first) }), ...set, props: { ...c.props, ...set.props }, tpl: false }, ctx, plus) }, ...kids.map((i) => ({ id: m.get(i), set: copy(i, m, ctx) }))]
}
// 페이지를 목표, 계획, 시스템, 고민으로 정한다. 목표 아래에 있었거나 목표를 보다가 만들었으면 그 목표에 잇는다.
export function become(x, type, ctx, goal) {
  // 직접 바꾼 상태는 유형을 다시 정해도 지킨다
  const first = (t) => ['goal', 'system'].includes(t) ? 'doing' : 'todo'
  const up = [x.parent, goal].map((i) => i && ctx.get(i)).filter((y) => y?.type === 'goal' && y.id !== x.id).map((y) => y.id)
  const set = uids(ctx.get('gps'), { type, status: isGps(x) && x.status !== first(x.type) ? x.status : first(type), parent: null, links: type === 'goal' ? x.links ?? [] : [...new Set([...(x.links ?? []), ...up])], props: { ...x.props } }, ctx)
  // 이미 받은 번호는 종류를 바꿔도 그대로 둔다
  for (const [k, v] of Object.entries(x.props ?? {})) if (v !== null && v !== undefined) set.props[k] = v
  return [{ id: x.id, set }]
}
export function setValues(x, db, vals, ctx) {
  const out = new Map(); for (const [pid, v] of Object.entries(vals)) { const p = propOf(db, pid); if (!p) continue; const cur = out.get(x.id) ? { ...x, ...out.get(x.id) } : x; for (const w of write(cur, p, v, ctx)) out.set(w.id, { ...out.get(w.id), ...w.set }) } return [...out].map(([id, set]) => ({ id, set }))
}
const resolve = (v) => v === '$today' ? fromDate(new Date()) : v === '$now' ? fromDate(new Date(), true) : v
// 버튼 누르기. actions: blocks | add { db, title, set, tpl } | edit { db: 'this' | dbId, filter, set } | open { url | id } | confirm { text }
export function press(actions, x, ctx) {
  const out = { puts: [], blocks: [], open: null }; let n = 0
  for (const a of actions ?? []) {
    const vals = Object.fromEntries(Object.entries(a.set ?? {}).map(([k, v]) => [k, resolve(v)]))
    if (a.kind === 'blocks') out.blocks.push(...fresh(a.blocks)); else if (a.kind === 'open') out.open = a.id ?? a.url ?? null
    else if (a.kind === 'add') { const db = ctx.get(a.db); if (!db) continue; const id = ctx.newId(), rows = addRow(db, ctx, { id, tpl: a.tpl ?? null, set: { title: a.title ?? '' }, plus: n++ }); const first = { id, ...rows[0].set, links: rows[0].set.links ?? [] }; for (const w of setValues(first, db, vals, { ...ctx, linked: (i) => i === id ? first.links : ctx.linked(i) })) if (w.id === id) Object.assign(rows[0].set, w.set); else out.puts.push(w); out.puts.push(...rows) }
    else if (a.kind === 'edit') { const d = a.db === 'this' || !a.db ? dbIdOf(x, ctx) : a.db, db = ctx.get(d); if (!db) continue; const rows = a.db === 'this' || !a.db ? [x] : ctx.rows(d).filter((y) => !y.tpl && match(y, a.filter, db, ctx)); for (const y of rows) out.puts.push(...setValues(y, db, vals, ctx)) }
  }
  return out
}
// 반복 템플릿: 오늘 만들어야 하는 것
export function due(t, now = new Date()) { const e = t.every; if (!t.tpl || t.deletedAt || !e?.kind) return false; const d = fromDate(now, true).s, day = d.slice(0, 10); if (e.last === day || d.slice(11) < (e.at || '00:00')) return false; return e.kind === 'day' || (e.kind === 'week' && (e.days ?? []).includes(now.getDay())) || (e.kind === 'month' && Math.min(e.day ?? 1, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) === now.getDate()) }
// 표의 날짜 한 칸. 없는 날짜이거나 다른 말이 섞여 있으면 null이고, 그 칸은 글로 남는다.
const dateIn = (s) => {
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/.test(s)) { const d = new Date(s); return isNaN(d) ? null : fromDate(d, true) }
  const m = /^(\d{4})([-./])\s?(\d{1,2})\2\s?(\d{1,2})\.?(?:\s*\([월화수목금토일]\))?(?:[T\s]+(\d{1,2}):(\d\d)(?::\d\d(?:\.\d+)?)?)?$/.exec(s); if (!m) return null
  const d = new Date(+m[1], m[3] - 1, +m[4], +(m[5] ?? 0), +(m[6] ?? 0)); return d.getMonth() === m[3] - 1 && d.getDate() === +m[4] && +(m[5] ?? 0) < 24 && +(m[6] ?? 0) < 60 ? fromDate(d, m[5] !== undefined) : null
}
// CSV나 표에서 데이터베이스를 만든다
export function fromTable(title, rows, ctx, over = {}) {
  const [head, ...body] = rows, dbId = ctx.newId(), now = Date.now(), num = { test: (s) => /^[-+]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(s) && !/^[-+]?0\d/.test(s) && s.replace(/\D/g, '').length < 16 }, iso = { test: (s) => !!dateIn(s) }, pal = ['gray', 'green', 'blue', 'orange', 'purple', 'yellow', 'pink', 'red', 'brown']
  const cols = head.slice(1).map((name, i) => { const v = body.map((r) => (r[i + 1] ?? '').trim()).filter(Boolean), id = 'p' + (i + 1), uniq = [...new Set(v)], p = { id, name: name.trim() || `속성 ${i + 1}` }; if (v.length && v.every((x) => num.test(x))) return { ...p, type: 'number' }; if (v.length && v.every((x) => iso.test(x))) return { ...p, type: 'date' }; if (v.length && v.every((x) => /^(yes|no|true|false|예|아니요)$/i.test(x))) return { ...p, type: 'checkbox' }; if (v.length && v.every((x) => /^https?:\/\//.test(x))) return { ...p, type: 'url' }; if (uniq.length <= 12 && v.length > uniq.length * 1.5 && uniq.every((x) => x.length < 30)) return { ...p, type: 'select', options: uniq.map((n, k) => ({ id: 'o' + (k + 1), name: n, color: pal[k % pal.length] })) }; return { ...p, type: 'text' } })
  const val = (p, s) => { s = (s ?? '').trim(); if (!s) return null; if (p.type === 'number') return +s.replace(/,/g, ''); if (p.type === 'date') return dateIn(s); if (p.type === 'checkbox') return /^(yes|true|예)$/i.test(s); if (p.type === 'select') return p.options.find((o) => o.name === s).id; return s }
  return [{ id: dbId, set: { type: 'db', title, titleName: head[0]?.trim() || '이름', schema: cols, views: [{ id: 'v1', name: '표', kind: 'table' }], order: now, createdAt: now, updatedAt: now, ...over } }, ...body.map((r, i) => ({ id: ctx.newId(), set: { type: 'page', parent: dbId, title: r[0] ?? '', props: Object.fromEntries(cols.map((p, k) => [p.id, val(p, r[k + 1])]).filter(([, v]) => v !== null)), order: now + i, createdAt: now, updatedAt: now } }))]
}
export { TYPES, propsOf, FIXED, defaults, isGps }
