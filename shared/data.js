import { evaluate, isDate, toDate, fromDate, str } from './formula.js'
// 데이터베이스의 속성, 거르기, 정렬, 묶기, 계산. 앱과 MCP가 같은 코드를 쓴다.
// ctx: { get(id), rows(dbId), linked(id) }
export const TYPES = { goal: '목표', plan: '계획', system: '시스템', worry: '고민' }, KINDS = { ...TYPES, page: '페이지', db: '데이터베이스' }
export const STATUS = { todo: '시작 전', doing: '진행 중', paused: '쉬는 중', done: '완료' }, DAYS = ['일', '월', '화', '수', '목', '금', '토']
export const COLORS = { gray: '회색', brown: '갈색', orange: '주황', yellow: '노랑', green: '초록', blue: '파랑', purple: '보라', pink: '분홍', red: '빨강' }
export const PTYPES = { text: '텍스트', number: '숫자', select: '선택', multi: '다중 선택', status: '상태', date: '날짜', checkbox: '체크박스', url: 'URL', email: '이메일', phone: '전화번호', files: '파일', place: '장소', relation: '관계형', rollup: '롤업', formula: '수식', button: '버튼', created: '생성 일시', edited: '편집 일시', uid: 'ID' }
export const VKINDS = { table: '표', board: '보드', list: '리스트', gallery: '갤러리', calendar: '캘린더', timeline: '타임라인', chart: '차트', form: '양식' }
export const FIXED = new Set(['rollup', 'formula', 'button', 'created', 'edited', 'uid'])
const opt = (o, c) => Object.entries(o).map(([id, name]) => ({ id, name, color: c[id] }))
export const SYS = [
  { id: '$type', name: '유형', type: 'select', sys: 'type', options: opt(TYPES, { goal: 'gray', plan: 'green', system: 'blue', worry: 'orange' }) }, { id: '$status', name: '상태', type: 'status', sys: 'status', options: opt(STATUS, { todo: 'gray', doing: 'blue', paused: 'yellow', done: 'green' }).map((o) => ({ ...o, group: o.id === 'paused' ? 'doing' : o.id })) },
  { id: '$date', name: '날짜', type: 'date', sys: 'date' }, { id: '$days', name: '요일', type: 'multi', sys: 'days', options: [1, 2, 3, 4, 5, 6, 0].map((d) => ({ id: String(d), name: DAYS[d], color: 'blue' })) }, { id: '$links', name: '연결', type: 'relation', sys: 'links', db: 'gps' },
]
export const GPS = { id: 'gps', type: 'db', title: 'GPS', icon: null, schema: [], props: {}, blocks: [], links: [], days: [], order: 0, createdAt: 0, updatedAt: 0, views: [{ id: 'v-table', name: '표', kind: 'table', show: ['$type', '$status', '$date', '$links'] }, { id: 'v-board', name: '보드', kind: 'board', group: '$status', show: ['$date', '$days', '$links'] }, { id: 'v-cal', name: '캘린더', kind: 'calendar', date: '$date' }, { id: 'v-time', name: '타임라인', kind: 'timeline', date: '$date', show: ['$status'] }] }
// 모아 보기: GPS에서 골라 보여 주는 블록. 보기를 블록이 따로 가져서 바꿔도 GPS 화면은 그대로다.
const R = (p, c, v) => ({ p, c, v }), SETS = {
  goals: { t: '목표', k: 'goal 카드', v: { kind: 'gallery', cover: 'both', open: 'full', show: [], filter: { op: 'and', rules: [R('$type', 'is', ['goal'])] } } },
  today: { t: '오늘', k: 'today 할 일', v: { kind: 'list', tick: true, show: ['$links'], filter: { op: 'or', rules: [R('$date', 'is', 'today'), { op: 'and', rules: [R('$type', 'is', ['system']), R('$days', 'has', ['today']), R('$status', 'not', ['paused', 'done'])] }] } } },
  soon: { t: '다가오는 계획', k: 'soon plan 예정', v: { kind: 'list', tick: true, show: ['$date', '$links'], sorts: [{ p: '$date', dir: 'asc' }], filter: { op: 'and', rules: [R('$type', 'is', ['plan']), R('$status', 'not', ['done']), R('$date', 'after', 'today')] } } },
  worry: { t: '고민', k: 'worry', v: { kind: 'list', show: ['$links'], filter: { op: 'and', rules: [R('$type', 'is', ['worry']), R('$status', 'not', ['done'])] } } },
  won: { t: '이룬 목표', k: 'won done goal', v: { kind: 'gallery', size: 's', open: 'full', show: [], filter: { op: 'and', rules: [R('$type', 'is', ['goal']), R('$status', 'is', ['done'])] } } },
}
export const LISTS = { fav: '즐겨찾기', recent: '최근에 고친 것' }
export const SECTIONS = { ...Object.fromEntries(Object.entries(SETS).map(([k, s]) => [k, { t: s.t, k: s.k }])), fav: { t: LISTS.fav, k: 'favorite 별' }, recent: { t: LISTS.recent, k: 'recent' } }
export const section = (k) => LISTS[k] ? { type: 'pages', props: { kind: k } } : { type: 'database', props: { db: 'gps', bare: true, views: [{ id: 'v1', name: SETS[k].t, ...structuredClone(SETS[k].v) }] } }
// 홈은 id가 home인 페이지다. 고치기 전에는 저장된 것이 없고 이 모습으로 보인다. 블록 id가 늘 같아야 두 기기에서 처음 고쳐도 겹치지 않는다.
const put = (id, k) => ({ id, ...section(k), children: [] }), col = (id, l) => ({ id, type: 'column', props: { width: 1 }, children: l })
export const HOME = { id: 'home', type: 'page', title: '홈', icon: null, cover: null, accent: '#386f3b', wide: true, status: 'todo', date: null, props: {}, links: [], days: [], order: 0, createdAt: 0, updatedAt: 0, blocks: [put('home-goals', 'goals'), { id: 'home-cols', type: 'columnList', props: {}, children: [col('home-left', [put('home-today', 'today')]), col('home-right', [put('home-soon', 'soon')])] }, { id: 'home-end', type: 'paragraph', props: {}, content: [], children: [] }] }
/** 저장하지 않아도 늘 있는 것 */
export const fixed = (id) => id === 'gps' ? GPS : id === 'home' ? HOME : undefined
/** 데이터베이스 블록이 보여 줄 보기들. 블록이 따로 가진 것이 먼저다. */
export const blockViews = (p, db) => p?.views?.length ? p.views : db?.views ?? []
// 모아 보기 블록의 제목. 따로 정하지 않으면 첫 보기의 이름이다. 첫 보기를 옮기거나 지워도 제목은 남고, 하나뿐인 보기의 이름을 바꾸면 그 이름이 제목이 된다.
export const blockTitle = (p) => p?.title || p?.views?.[0]?.name || ''
export const withViews = (p, views) => { const a = p?.views?.[0], b = views[0]; return { views, ...(p?.bare && a && b && (a.id !== b.id ? { title: blockTitle(p) } : views.length < 2 && a.name !== b.name && { title: undefined })) } }
// 보기 이름을 직접 바꾼다. 하나뿐인 보기의 이름은 곧 제목이므로, 남아 있던 제목은 이름이 같더라도 비운다.
export const nameView = (p, id, name) => ({ views: p.views.map((v) => v.id === id ? { ...v, name } : v), ...(p.bare && p.views.length < 2 && { title: undefined }) })
export const isGps = (x) => !!x && Object.hasOwn(TYPES, x.type)
export const nameOf = (x) => x?.title?.trim() || '제목 없음'
export const titleProp = (db) => ({ id: 'title', name: db?.titleName || '이름', type: 'title' })
export const propsOf = (db) => [titleProp(db), ...(db?.id === 'gps' ? SYS : []), ...(db?.schema ?? [])]
export const propOf = (db, id) => propsOf(db).find((p) => p.id === id)
export const propByName = (db, n) => { const k = String(n).trim().toLowerCase(); return propsOf(db).find((p) => p.id === n || p.name.trim().toLowerCase() === k) }
export const dbIdOf = (x, ctx) => isGps(x) ? 'gps' : x?.parent && ctx.get(x.parent)?.type === 'db' ? x.parent : null
export const optOf = (p, id) => p.options?.find((o) => o.id === id)

// 값 읽기. 관계형의 반대쪽, 롤업, 수식은 읽을 때 계산한다.
export function read(x, p, ctx, deep = 0) {
  if (!x || !p) return null
  if (p.type === 'title') return x.title
  if (p.sys) { const v = p.sys === 'links' ? ctx.linked(x.id) : x[p.sys]; if (p.sys === 'date') { if (!v) return null; const m = x.props?.$date ?? {}, o = { ...m, s: m.s?.startsWith(v) ? m.s : v }; if (o.e && o.e < o.s) delete o.e; return o } return p.sys === 'days' ? (v ?? []).map(String) : v ?? null }
  const v = x.props?.[p.id]
  switch (p.type) {
    case 'created': return fromDate(new Date(x.createdAt), true); case 'edited': return fromDate(new Date(x.updatedAt), true)
    case 'relation': return p.back ? ctx.rows(p.db).filter((y) => y.props?.[p.back]?.includes(x.id)).map((y) => y.id) : (v ?? []).filter((i) => ctx.get(i))
    case 'rollup': return deep > 6 ? null : rollup(x, p, ctx, deep)
    case 'formula': { if (deep > 6) return '순환 참조'; const db = ctx.get(dbIdOf(x, ctx)); try { return evaluate(p.formula || '""', (n, at) => { const y = at?.id ? ctx.get(at.id) : x, d = at?.id ? ctx.get(dbIdOf(y, ctx)) : db, q = propByName(d, n); if (!q) throw new Error(`'${n}' 속성이 없어요`); return plain(read(y, q, ctx, deep + 1), q, ctx) }, () => x.id) } catch (e) { return { err: e.message } } }
    case 'checkbox': return !!v; case 'multi': case 'files': return v ?? []
    case 'uid': return v ?? null
    default: return v ?? null
  }
}
// 수식에서 쓰는 값: 선택지는 이름, 관계형은 페이지 목록
export const plain = (v, p, ctx) => v === null || v === undefined ? null : p.type === 'select' || p.type === 'status' ? optOf(p, v)?.name ?? null : p.type === 'multi' ? v.map((i) => optOf(p, i)?.name).filter(Boolean) : p.type === 'relation' ? v.map((i) => ctx.get(i)).filter(Boolean).map((y) => ({ id: y.id, title: nameOf(y) })) : p.type === 'files' ? v.map((f) => f.name) : v?.err ? null : v
const blank = (v) => v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length)
export const ROLL = { show: '원본 표시', count: '모두 세기', unique: '고유값 세기', filled: '값 있음 세기', empty: '비어 있음 세기', pfilled: '값 있음 비율', pempty: '비어 있음 비율', checked: '체크 표시됨', unchecked: '체크 해제됨', pchecked: '체크 비율', sum: '합계', avg: '평균', median: '중앙값', min: '최솟값', max: '최댓값', range: '범위', earliest: '가장 이른 날짜', latest: '가장 늦은 날짜' }
export const CALC = Object.fromEntries(Object.entries(ROLL).filter(([k]) => k !== 'show'))
export const calcsFor = (t) => Object.keys(CALC).filter((k) => ['sum', 'avg', 'median', 'min', 'max', 'range'].includes(k) ? ['number', 'formula', 'rollup', 'uid'].includes(t) : ['checked', 'unchecked', 'pchecked'].includes(k) ? ['checkbox', 'formula'].includes(t) : ['earliest', 'latest'].includes(k) ? ['date', 'created', 'edited', 'formula', 'rollup'].includes(t) : true)
export function calc(fn, vals) {
  const n = vals.length, full = vals.filter((v) => !blank(v)), nums = () => vals.flat().map((v) => typeof v === 'number' ? v : parseFloat(v)).filter(Number.isFinite).sort((a, b) => a - b), pc = (a) => n ? Math.round(a / n * 1000) / 10 : 0, dates = () => full.flat().filter(isDate).sort((a, b) => a.s < b.s ? -1 : 1)
  switch (fn) {
    case 'count': return n; case 'filled': return full.length; case 'empty': return n - full.length; case 'unique': return new Set(full.flat().map(str)).size; case 'pfilled': return pc(full.length); case 'pempty': return pc(n - full.length)
    case 'checked': return vals.filter((v) => v === true).length; case 'unchecked': return vals.filter((v) => v !== true).length; case 'pchecked': return pc(vals.filter((v) => v === true).length)
    case 'sum': return Math.round(nums().reduce((a, b) => a + b, 0) * 1e10) / 1e10; case 'avg': { const l = nums(); return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length * 100) / 100 : null } case 'median': { const l = nums(), m = l.length >> 1; return l.length ? l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2 : null }
    case 'min': return nums()[0] ?? null; case 'max': return nums().at(-1) ?? null; case 'range': { const l = nums(); return l.length ? l.at(-1) - l[0] : null } case 'earliest': return dates()[0] ?? null; case 'latest': return dates().at(-1) ?? null
    default: return full.flat()
  }
}
export const isPct = (fn) => /^p(filled|empty|checked)$/.test(fn)
function rollup(x, p, ctx, deep) { const db = ctx.get(dbIdOf(x, ctx)), r = propOf(db, p.rel); if (!r) return null; const d = ctx.get(r.db), t = propOf(d, p.target) ?? titleProp(d); return calc(p.fn ?? 'show', (read(x, r, ctx, deep + 1) ?? []).map((i) => plain(read(ctx.get(i), t, ctx, deep + 1), t, ctx))) }

const comma = (n) => n.toLocaleString('ko-KR', { maximumFractionDigits: 10 })
export const numText = (v, f) => v === null || v === undefined || v === '' ? '' : f === 'percent' ? comma(Math.round(v * 1e4) / 100) + '%' : f === 'won' ? '₩' + comma(v) : f === 'dollar' ? '$' + comma(v) : f === 'comma' ? comma(v) : String(v)
export const dateText = (v) => { if (!v) return ''; const one = (s) => { const [d, t] = s.split('T'), [y, m, a] = d.split('-').map(Number); return `${y === new Date().getFullYear() ? '' : y + '년 '}${m}월 ${a}일${t ? ' ' + t : ''}` }; return one(v.s) + (v.e ? ' → ' + one(v.e) : '') }
export function show(v, p, ctx) {
  if (v === null || v === undefined) return ''; if (v.err) return v.err
  if (p.type === 'uid') return (p.prefix ? p.prefix + '-' : '') + v
  if (p.type === 'checkbox') return v ? '예' : '아니요'; if (p.type === 'number') return numText(v, p.format)
  if (p.type === 'rollup' && typeof v === 'number') return isPct(p.fn) ? v + '%' : comma(v)
  if (isDate(v)) return dateText(v)
  if (typeof v === 'boolean') return v ? '예' : '아니요'
  if (p.type === 'formula' && typeof v === 'number') return numText(Math.round(v * 1e6) / 1e6, p.format)
  const q = plain(v, p, ctx); return Array.isArray(q) ? q.map((i) => isDate(i) ? dateText(i) : str(i)).join(', ') : str(q)
}
// 비교용 값
const key = (v, p, ctx) => v === null || v === undefined || v === '' || v.err ? null : p.type === 'select' || p.type === 'status' ? p.options?.findIndex((o) => o.id === v) ?? null : isDate(v) ? v.s : typeof v === 'number' || typeof v === 'boolean' ? +v : Array.isArray(v) ? v.length ? show(v, p, ctx) : null : show(v, p, ctx)
export const CONDS = {
  text: { has: '포함', hasnt: '제외', is: '같음', not: '다름', starts: '시작 문자', ends: '종료 문자', empty: '비어 있음', filled: '비어 있지 않음' }, number: { is: '=', not: '≠', gt: '>', lt: '<', gte: '≥', lte: '≤', empty: '비어 있음', filled: '비어 있지 않음' },
  select: { is: '같음', not: '다름', empty: '비어 있음', filled: '비어 있지 않음' }, multi: { has: '포함', hasnt: '제외', empty: '비어 있음', filled: '비어 있지 않음' }, date: { is: '같은 날', before: '이전', after: '이후', onbefore: '그날까지', onafter: '그날부터', within: '기간 안', empty: '비어 있음', filled: '비어 있지 않음' }, checkbox: { is: '같음' },
}
export const WHEN = { today: '오늘', tomorrow: '내일', yesterday: '어제', week: '이번 주', nextweek: '다음 주', lastweek: '지난주', month: '이번 달', nextmonth: '다음 달', lastmonth: '지난달', past7: '지난 7일', next7: '앞으로 7일', past30: '지난 30일', next30: '앞으로 30일', year: '올해' }
export const condKind = (p) => ['number', 'uid'].includes(p.type) || (p.type === 'rollup' && !['show', 'earliest', 'latest', undefined].includes(p.fn)) ? 'number' : ['select', 'status'].includes(p.type) ? 'select' : ['multi', 'relation'].includes(p.type) ? 'multi' : ['date', 'created', 'edited'].includes(p.type) || (p.type === 'rollup' && ['earliest', 'latest'].includes(p.fn)) ? 'date' : p.type === 'checkbox' ? 'checkbox' : 'text'
export function span(k) { const t = new Date(), d = (n) => fromDate(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n)).s, w = (t.getDay() + 6) % 7, m = (n) => [fromDate(new Date(t.getFullYear(), t.getMonth() + n, 1)).s, fromDate(new Date(t.getFullYear(), t.getMonth() + n + 1, 0)).s]; return { today: [d(0), d(0)], tomorrow: [d(1), d(1)], yesterday: [d(-1), d(-1)], week: [d(-w), d(6 - w)], nextweek: [d(7 - w), d(13 - w)], lastweek: [d(-7 - w), d(-1 - w)], month: m(0), nextmonth: m(1), lastmonth: m(-1), past7: [d(-7), d(0)], next7: [d(0), d(7)], past30: [d(-30), d(0)], next30: [d(0), d(30)], year: [t.getFullYear() + '-01-01', t.getFullYear() + '-12-31'] }[k] ?? [String(k ?? '').slice(0, 10), String(k ?? '').slice(0, 10)] }
const list = (v) => Array.isArray(v) ? v : [v]
// 요일 조건의 'today'는 볼 때의 요일이다
const dayOf = (p, i) => p.sys === 'days' && i === 'today' ? String(new Date().getDay()) : i
function pass(x, r, db, ctx) {
  const p = propOf(db, r.p); if (!p) return true
  const v = read(x, p, ctx), c = r.c, k = condKind(p); if (c === 'empty') return blank(v) || !!v?.err; if (c === 'filled') return !blank(v) && !v?.err
  if (k === 'checkbox') return !!v === !!(r.v ?? true); if (r.v === undefined || r.v === null || r.v === '' || (Array.isArray(r.v) && !r.v.length)) return true
  if (k === 'number') { const a = typeof v === 'number' ? v : null, b = +r.v; if (a === null) return c === 'not'; return { is: a === b, not: a !== b, gt: a > b, lt: a < b, gte: a >= b, lte: a <= b }[c] ?? true }
  if (k === 'select') { const on = list(r.v).includes(v); return c === 'not' ? !on : on } if (k === 'multi') { const on = list(r.v).some((i) => (v ?? []).includes(dayOf(p, i))); return c === 'hasnt' ? !on : on }
  if (k === 'date') { if (!isDate(v)) return false; const [a, b] = span(r.v), s = v.s.slice(0, 10), e = (v.e ?? v.s).slice(0, 10); return { is: s <= b && e >= a, within: s <= b && e >= a, before: s < a, after: s > b, onbefore: s <= b, onafter: s >= a }[c] ?? true }
  const a = show(v, p, ctx).toLowerCase(), b = String(r.v).toLowerCase(); return { has: a.includes(b), hasnt: !a.includes(b), is: a === b, not: a !== b, starts: a.startsWith(b), ends: a.endsWith(b) }[c] ?? true
}
// 아직 값을 고르지 않았거나 속성이 지워진 조건은 없는 것으로 친다
const ready = (r, db) => { if (r.rules) return r.rules.some((q) => ready(q, db)); const p = propOf(db, r.p); return !!p && (r.c === 'empty' || r.c === 'filled' || condKind(p) === 'checkbox' || !(r.v === undefined || r.v === null || r.v === '' || (Array.isArray(r.v) && !r.v.length))) }
export const match = (x, f, db, ctx) => { const l = f?.rules?.filter((r) => ready(r, db)) ?? [], on = (r) => r.rules ? match(x, r, db, ctx) : pass(x, r, db, ctx); return !l.length || (f.op === 'or' ? l.some(on) : l.every(on)) }
export function sorted(rows, sorts, db, ctx) {
  const s = (sorts ?? []).map((o) => ({ p: propOf(db, o.p), d: o.dir === 'desc' ? -1 : 1 })).filter((o) => o.p); if (!s.length) return rows
  const keys = new Map(rows.map((x) => [x, s.map((o) => key(read(x, o.p, ctx), o.p, ctx))]))
  return [...rows].sort((a, b) => { const k = keys.get(a), l = keys.get(b); for (let i = 0; i < s.length; i++) { const u = k[i], v = l[i]; if (u === v) continue; if (u === null) return 1; if (v === null) return -1; const c = typeof u === 'string' || typeof v === 'string' ? String(u).localeCompare(String(v), 'ko', { numeric: true }) : u - v; if (c) return c * s[i].d } return a.order - b.order })
}
export function query(db, view, ctx, more = {}) {
  let r = ctx.rows(db.id).filter((x) => !x.tpl && match(x, view?.filter, db, ctx) && match(x, more.filter, db, ctx)); const q = more.q?.trim().toLowerCase()
  if (q) { const ps = propsOf(db).filter((p) => !['files', 'button'].includes(p.type)); r = r.filter((x) => ps.some((p) => show(read(x, p, ctx), p, ctx).toLowerCase().includes(q))) }
  return sorted(r, view?.sorts, db, ctx)
}
// 숨긴 묶음을 가리키는 값들. 숫자 묶음은 예전에 ₩1,000처럼 보이는 글자로 저장했다.
export const hideKeys = (p, g) => p?.type === 'number' ? [g.id, g.name] : [g.id]
// 묶기: [{ id, name, color, rows }]
export function grouped(rows, pid, db, ctx, v = {}) {
  const p = propOf(db, pid); if (!p) return [{ id: '', name: '', rows }]
  const out = new Map(), add = (id, name, x, color) => { let g = out.get(id); if (!g) out.set(id, g = { id, name, color, rows: [] }); if (x) g.rows.push(x) }
  if (p.options) p.options.forEach((o) => add(o.id, o.name, null, o.color)); if (p.type === 'checkbox') { add('true', '체크됨'); add('false', '체크 안 됨') }
  for (const x of rows) { const r = read(x, p, ctx); if (blank(r) && p.type !== 'checkbox') add('', `${p.name} 없음`, x); else if (p.type === 'relation') r.forEach((i) => add(i, nameOf(ctx.get(i)), x)); else if (p.type === 'multi') r.forEach((i) => add(i, optOf(p, i)?.name ?? i, x)); else if (p.type === 'checkbox') add(String(r), '', x); else if (p.options) add(r, r, x); else if (isDate(r)) { const m = v.by === 'day' ? r.s.slice(0, 10) : v.by === 'year' ? r.s.slice(0, 4) : r.s.slice(0, 7); add(m, m.length === 7 ? `${m.slice(0, 4)}년 ${+m.slice(5)}월` : m.length === 4 ? m + '년' : dateText({ s: m }), x) } else { const t = show(r, p, ctx); add(p.type === 'number' ? String(r) : t, t, x) } }
  let g = [...out.values()]; if (!p.options && p.type !== 'checkbox') g.sort((a, b) => a.id === '' ? 1 : b.id === '' ? -1 : a.id.localeCompare(b.id, 'ko', { numeric: true })); else if (out.has('')) g = [out.get(''), ...g.filter((x) => x.id !== '')]
  const ord = v.order ?? []; if (ord.length) g.sort((a, b) => { const i = ord.indexOf(a.id), j = ord.indexOf(b.id); return (i < 0 ? 999 : i) - (j < 0 ? 999 : j) })
  const hide = new Set(v.hide ?? []); return g.filter((x) => !hideKeys(p, x).some((k) => hide.has(k)) && (!v.noEmpty || x.rows.length))
}
// 값 쓰기: 바뀔 항목들의 set을 준다. 시스템 속성과 반대쪽 관계형도 처리한다.
export function write(x, p, v, ctx) {
  const pr = (y, id, w) => ({ id: y.id, set: { props: { ...y.props, [id]: w } } })
  if (FIXED.has(p.type)) return []; if (p.type === 'title') return [{ id: x.id, set: { title: String(v ?? '') } }]
  if (p.sys === 'links') { const now = new Set(ctx.linked(x.id)), want = new Set(v ?? []), out = [], own = [...want].filter((i) => !now.has(i)), drop = [...now].filter((i) => !want.has(i)); if (own.length || drop.some((i) => x.links?.includes(i))) out.push({ id: x.id, set: { links: [...(x.links ?? []).filter((i) => !drop.includes(i)), ...own] } }); for (const i of drop) { const y = ctx.get(i); if (y?.links?.includes(x.id)) out.push({ id: i, set: { links: y.links.filter((j) => j !== x.id) } }) } return out }
  if (p.sys === 'date') { const { s, ...rest } = v ?? {}; return [{ id: x.id, set: { date: s ? s.slice(0, 10) : null, props: { ...x.props, $date: s ? { ...rest, ...(s.includes('T') && { s }) } : null } } }] }
  if (p.sys === 'days') return [{ id: x.id, set: { days: (v ?? []).map(Number).sort() } }]; if (p.sys) return v === null ? [] : [{ id: x.id, set: { [p.sys]: v } }]
  if (p.type === 'relation') { const ids = p.one ? (v ?? []).slice(-1) : v ?? []; if (p.back) { const now = new Set(read(x, p, ctx)), want = new Set(ids); return [...new Set([...now, ...want])].filter((i) => now.has(i) !== want.has(i)).map((i) => ctx.get(i)).filter(Boolean).map((y) => pr(y, p.back, want.has(y.id) ? [...(y.props?.[p.back] ?? []), x.id] : y.props[p.back].filter((j) => j !== x.id))) } return [pr(x, p.id, ids)] }
  return [pr(x, p.id, v ?? null)]
}
// 새 줄의 기본값: 거르기 조건과 묶음에 맞춘다
export function defaults(db, view, ctx, more = []) {
  const x = { id: '', props: {}, links: [], days: [] }, set = {}
  const put = (p, v) => { for (const w of write({ ...x, ...set, props: { ...set.props } }, p, v, { ...ctx, linked: () => set.links ?? [] })) if (w.id === '') Object.assign(set, w.set) }
  // '또는'이면 첫 조건에만 맞춘다
  if (view?.filter) for (const r of view.filter.op === 'or' ? view.filter.rules.slice(0, 1) : view.filter.rules) { const p = !r.rules && propOf(db, r.p); if (!p || FIXED.has(p.type) || p.back) continue; const k = condKind(p), v = Array.isArray(r.v) ? r.v[0] : r.v; if (k === 'checkbox') put(p, !!(r.v ?? true)); else if (v === undefined || v === '') continue; else if (k === 'select' && r.c === 'is') put(p, v); else if (k === 'multi' && r.c === 'has') put(p, [dayOf(p, v)]); else if (k === 'date' && r.c === 'after') { const d = toDate(span(v)[1]); if (d) { d.setDate(d.getDate() + 1); put(p, { s: fromDate(d).s }) } } else if (k === 'date' && ['is', 'within', 'onafter', 'onbefore'].includes(r.c)) put(p, { s: span(v)[0] }); else if (k === 'number' && r.c === 'is') put(p, +v); else if (k === 'text' && r.c === 'is') put(p, v) }
  for (const [pid, gid] of more) { const p = propOf(db, pid); if (!p || FIXED.has(p.type) || p.back || gid === '') continue; put(p, ['multi', 'relation'].includes(p.type) ? [gid] : p.type === 'checkbox' ? gid === 'true' : p.type === 'date' ? { s: gid.length === 4 ? gid + '-01-01' : gid.length === 7 ? gid + '-01' : gid } : p.type === 'number' ? +gid : gid) }
  return set
}
// 알림: 날짜 속성과 글 속 날짜에 걸린 것. r은 몇 분 전인지, 시각이 없으면 아침 9시.
export function reminders(x, ctx) {
  if (x.tpl) return []; const out = [], db = ctx.get(dbIdOf(x, ctx)) ?? (isGps(x) ? GPS : null), add = (v) => { if (!isDate(v) || typeof v.r !== 'number') return; const d = toDate(v.s.includes('T') ? v.s : v.s + 'T09:00'); if (!d) return; d.setMinutes(d.getMinutes() - v.r); out.push({ id: x.id, title: nameOf(x), at: fromDate(d, true).s }) }
  if (db) for (const p of propsOf(db)) if (p.type === 'date') add(read(x, p, ctx))
  const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'date') add(v.props); walk(v.content); walk(v.children); walk(v.rows); walk(v.cells) } }; walk(x.blocks); return out
}
// 버튼: 누르면 할 일들을 { confirm, puts, creates, open, blocks }로 푼다
// 휴지통에 있는 것의 번호도 피한다. 되살렸을 때 번호가 겹치지 않아야 한다.
// 종류를 정했다가 페이지로 돌린 것도 받은 번호를 갖고 있으니 함께 센다
export const nextUid = (db, p, ctx) => ctx.every().reduce((m, x) => (db.id === 'gps' || x.parent === db.id) ? Math.max(m, x.props?.[p.id] ?? 0) : m, 0) + 1
export { isDate, toDate, fromDate, str }
