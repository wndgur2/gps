// 노션과 비슷한 수식. 예: if(prop("점수") > 80, "좋음", "보통"), prop("마감").dateBetween(today(), "days")
const LEX = /\s*(?:(\d+\.?\d*)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([\p{L}_$][\p{L}\p{N}_$]*)|(==|!=|>=|<=|&&|\|\||[-+*/%^<>!?:(),.[\]]))/uy
function lex(s) { const out = []; let i = 0; while (i < s.trimEnd().length) { LEX.lastIndex = i; const m = LEX.exec(s); if (!m) throw new Error(`수식을 읽지 못했어요: ${s.slice(i, i + 12)}`); i = LEX.lastIndex; const q = m[2] ?? m[3]; out.push(m[1] !== undefined ? { n: +m[1] } : q !== undefined ? { s: q.replace(/\\(.)/g, (_, c) => c === 'n' ? '\n' : c) } : m[4] ? { id: m[4] } : { o: m[5] }) } return out }
const BIN = { '||': 1, or: 1, '&&': 2, and: 2, '==': 3, '!=': 3, '>': 4, '<': 4, '>=': 4, '<=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 8 }
const cache = new Map()
export function parse(src) {
  if (cache.has(src)) return cache.get(src)
  const t = lex(src); let i = 0
  const is = (o) => t[i]?.o === o, eat = (o) => { if (!is(o)) throw new Error(`수식에 '${o}'가 빠졌어요`); i++ }
  const args = () => { const a = []; eat('('); while (!is(')')) { a.push(expr()); if (!is(')')) eat(',') } i++; return a }
  const atom = () => {
    const k = t[i++]; if (!k) throw new Error('수식이 끝나지 않았어요')
    if (k.n !== undefined) return ['v', k.n]; if (k.s !== undefined) return ['v', k.s]
    if (k.o === '(') { const e = expr(); eat(')'); return e } if (k.o === '[') { const a = []; while (!is(']')) { a.push(expr()); if (!is(']')) eat(',') } i++; return ['list', a] }
    if (k.o === '-') return ['neg', expr(7)]; if (k.o === '!') return ['not', expr(7)]; if (k.id === 'not') return ['not', expr(2)]
    if (k.id) return k.id === 'true' || k.id === 'false' ? ['v', k.id === 'true'] : is('(') ? ['call', k.id, args()] : ['name', k.id]
    throw new Error(`수식에서 '${k.o}'를 읽지 못했어요`)
  }
  const expr = (min = 0) => {
    let a = atom()
    for (;;) {
      if (is('.')) { i++; const k = t[i++]; if (!k?.id) throw new Error("수식에서 '.' 다음이 비었어요"); a = ['call', k.id, [a, ...(is('(') ? args() : [])]]; continue }
      const o = t[i]?.o ?? t[i]?.id, p = BIN[o]
      if (p && p > min) { i++; a = ['bin', o, a, expr(o === '^' ? p - 1 : p)]; continue }
      if (o === '?' && min === 0) { i++; const b = expr(); eat(':'); a = ['call', 'if', [a, b, expr()]]; continue }
      return a
    }
  }
  const e = expr(); if (i < t.length) throw new Error('수식 끝에 남은 글자가 있어요')
  if (cache.size > 500) cache.clear(); cache.set(src, e); return e
}
const pad = (n, k = 2) => String(n).padStart(k, '0')
export const isDate = (v) => v && typeof v === 'object' && typeof v.s === 'string'
export const toDate = (v) => { const s = isDate(v) ? v.s : String(v ?? ''), m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(s); return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) : null }
export const fromDate = (d, time) => ({ s: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` + (time ? `T${pad(d.getHours())}:${pad(d.getMinutes())}` : '') })
const num = (v) => typeof v === 'number' ? v : typeof v === 'boolean' ? +v : isDate(v) ? +toDate(v) : Array.isArray(v) ? v.length : parseFloat(v) || 0
export const str = (v) => v === null || v === undefined ? '' : isDate(v) ? v.s.replace('T', ' ') + (v.e ? ' → ' + v.e.replace('T', ' ') : '') : Array.isArray(v) ? v.map(str).join(', ') : typeof v === 'object' ? v.title ?? '' : typeof v === 'number' ? String(Math.round(v * 1e10) / 1e10) : String(v)
const none = (v) => v === null || v === undefined || v === '' || v === 0 || v === false || (Array.isArray(v) && !v.length)
const yes = (v) => !(v === null || v === undefined || v === '' || v === 0 || v === false)
const arr = (v) => Array.isArray(v) ? v : none(v) ? [] : [v], flat = (a) => a.flat().map(num)
const cmp = (a, b) => isDate(a) || isDate(b) ? +toDate(a) - +toDate(b) : typeof a === 'number' || typeof b === 'number' || typeof a === 'boolean' ? num(a) - num(b) : str(a).localeCompare(str(b), 'ko')
const eq = (a, b) => a && typeof a === 'object' || b && typeof b === 'object' ? str(a) === str(b) : a === b || (a ?? '') === (b ?? '')
// 달을 더한 뒤 그 달에 없는 날이면 그 달의 마지막 날로 맞춘다 (1월 31일 + 1개월 = 2월 28일)
const months = (d, n) => { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())) }
const shift = (v, n, u, k) => { const d = toDate(v); if (!d) return null; n = num(n) * k; u = str(u); const time = isDate(v) && v.s.includes('T') || /hour|minute|시간|분/.test(u); if (/year|년/.test(u)) months(d, 12 * n); else if (/quarter|분기/.test(u)) months(d, 3 * n); else if (/month|달|개월/.test(u)) months(d, n); else if (/week|주/.test(u)) d.setDate(d.getDate() + 7 * n); else if (/hour|시간/.test(u)) d.setHours(d.getHours() + n); else if (/minute|분/.test(u)) d.setMinutes(d.getMinutes() + n); else d.setDate(d.getDate() + n); return fromDate(d, time) }
const gap = (a, b, u) => { const x = toDate(a), y = toDate(b); if (!x || !y) return null; u = str(u); const mo = (x.getFullYear() - y.getFullYear()) * 12 + x.getMonth() - y.getMonth() - (x >= y ? x.getDate() < y.getDate() : -(x.getDate() > y.getDate())), ms = x - y; return Math.trunc(/year|년/.test(u) ? mo / 12 : /quarter|분기/.test(u) ? mo / 3 : /month|달|개월/.test(u) ? mo : ms / (/week|주/.test(u) ? 6048e5 : /hour|시간/.test(u) ? 36e5 : /minute|분/.test(u) ? 6e4 : 864e5) + (/hour|minute|시간|분/.test(u) ? 0 : Math.sign(ms) * 1e-3)) }
const WD = ['일', '월', '화', '수', '목', '금', '토']
const fmt = (v, f) => { const d = toDate(v); return d ? str(f || 'YYYY-MM-DD').replace(/YYYY|YY|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|A/g, (k) => ({ YYYY: d.getFullYear(), YY: pad(d.getFullYear() % 100), MM: pad(d.getMonth() + 1), M: d.getMonth() + 1, DD: pad(d.getDate()), D: d.getDate(), dddd: WD[d.getDay()] + '요일', ddd: WD[d.getDay()], HH: pad(d.getHours()), H: d.getHours(), hh: pad(d.getHours() % 12 || 12), h: d.getHours() % 12 || 12, mm: pad(d.getMinutes()), A: d.getHours() < 12 ? '오전' : '오후' })[k]) : '' }
const part = (f) => (v) => { const d = toDate(v); return d ? f(d) : null }
const re = (s, f) => { s = str(s); if (s.length > 200) throw new Error('찾을 식이 너무 길어요'); try { return new RegExp(s, f) } catch { throw new Error('찾을 식이 올바르지 않아요') } }
const med = (a) => { a = [...a].sort((x, y) => x - y); const m = a.length >> 1; return !a.length ? 0 : a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
const F = {
  empty: none, length: (v) => Array.isArray(v) ? v.length : [...str(v)].length, substring: (s, a, b) => str(s).substring(num(a), b === undefined ? undefined : num(b)), contains: (a, b) => Array.isArray(a) ? a.some((x) => eq(x, b)) : str(a).includes(str(b)), test: (a, b) => re(b, 'u').test(str(a)), match: (a, b) => str(a).match(re(b, 'gu')) ?? [],
  replace: (a, b, c) => str(a).replace(re(b, 'u'), str(c)), replaceAll: (a, b, c) => str(a).replace(re(b, 'gu'), str(c)), lower: (s) => str(s).toLowerCase(), upper: (s) => str(s).toUpperCase(), trim: (s) => str(s).trim(), repeat: (s, n) => str(s).repeat(Math.max(0, Math.min(1000, num(n)))), padStart: (s, n, c) => str(s).padStart(Math.min(1000, num(n)), str(c ?? ' ')), padEnd: (s, n, c) => str(s).padEnd(Math.min(1000, num(n)), str(c ?? ' ')), split: (s, d) => str(s).split(str(d ?? ' ')), join: (a, d) => arr(a).map(str).join(str(d ?? ', ')), format: str, toNumber: (v) => num(typeof v === 'string' ? v.replace(/(\d),(?=\d{3})/g, '$1') : v), link: (t) => str(t), style: (t) => t, unstyle: (t) => t,
  add: (a, b) => num(a) + num(b), subtract: (a, b) => num(a) - num(b), multiply: (a, b) => num(a) * num(b), divide: (a, b) => num(a) / num(b), mod: (a, b) => num(a) % num(b), pow: (a, b) => num(a) ** num(b), abs: (a) => Math.abs(num(a)), ceil: (a) => Math.ceil(num(a)), floor: (a) => Math.floor(num(a)), round: (a, d) => { const k = 10 ** num(d ?? 0); return Math.round(num(a) * k) / k }, sqrt: (a) => Math.sqrt(num(a)), cbrt: (a) => Math.cbrt(num(a)), exp: (a) => Math.exp(num(a)), ln: (a) => Math.log(num(a)), log10: (a) => Math.log10(num(a)), log2: (a) => Math.log2(num(a)), sign: (a) => Math.sign(num(a)), pi: () => Math.PI, e: () => Math.E,
  min: (...a) => Math.min(...flat(a)), max: (...a) => Math.max(...flat(a)), sum: (...a) => flat(a).reduce((x, y) => x + y, 0), mean: (...a) => { const l = flat(a); return l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0 }, median: (...a) => med(flat(a)),
  today: () => fromDate(new Date()), now: () => fromDate(new Date(), true), dateAdd: (d, n, u) => shift(d, n, u, 1), dateSubtract: (d, n, u) => shift(d, n, u, -1), dateBetween: gap, formatDate: fmt, parseDate: (s) => toDate(s) ? { s: str(s).slice(0, 16) } : null, dateRange: (a, b) => isDate(a) && isDate(b) ? { s: a.s, e: b.s } : null, dateStart: (d) => isDate(d) ? { s: d.s } : null, dateEnd: (d) => isDate(d) ? { s: d.e ?? d.s } : null, timestamp: (d) => +toDate(d),
  year: part((d) => d.getFullYear()), month: part((d) => d.getMonth() + 1), date: part((d) => d.getDate()), day: part((d) => d.getDay() || 7), hour: part((d) => d.getHours()), minute: part((d) => d.getMinutes()), week: part((d) => { const t = new Date(d); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + 4 - (t.getDay() || 7)); return Math.ceil(((t - new Date(t.getFullYear(), 0, 1)) / 864e5 + 1) / 7) }),
  at: (a, i) => arr(a).at(num(i)) ?? null, first: (a) => arr(a)[0] ?? null, last: (a) => arr(a).at(-1) ?? null, slice: (a, b, c) => Array.isArray(a) ? a.slice(num(b), c === undefined ? undefined : num(c)) : str(a).slice(num(b), c === undefined ? undefined : num(c)), concat: (...a) => a.flatMap(arr), reverse: (a) => [...arr(a)].reverse(), unique: (a) => { const s = new Set(); return arr(a).filter((x) => !s.has(str(x)) && s.add(str(x))) }, includes: (a, b) => arr(a).some((x) => eq(x, b)), flat: (a) => arr(a).flat(), equal: eq, unequal: (a, b) => !eq(a, b), larger: (a, b) => cmp(a, b) > 0, smaller: (a, b) => cmp(a, b) < 0,
}
const LAZY = {
  if: (a, ev) => yes(ev(a[0])) ? ev(a[1]) : a[2] ? ev(a[2]) : null, ifs: (a, ev) => { for (let i = 0; i + 1 < a.length; i += 2) if (yes(ev(a[i]))) return ev(a[i + 1]); return a.length % 2 ? ev(a.at(-1)) : null },
  and: (a, ev) => a.every((x) => yes(ev(x))), or: (a, ev) => a.some((x) => yes(ev(x))),
  let: (a, ev, sc) => ev(a[2], { ...sc, [a[0][1]]: ev(a[1]) }), lets: (a, ev, sc) => { const s = { ...sc }; for (let i = 0; i + 2 < a.length; i += 2) s[a[i][1]] = ev(a[i + 1], s); return ev(a.at(-1), s) },
  map: (a, ev, sc) => arr(ev(a[0])).map((current, index) => ev(a[1], { ...sc, current, index })), filter: (a, ev, sc) => arr(ev(a[0])).filter((current, index) => yes(ev(a[1], { ...sc, current, index }))), some: (a, ev, sc) => arr(ev(a[0])).some((current, index) => yes(ev(a[1], { ...sc, current, index }))), every: (a, ev, sc) => arr(ev(a[0])).every((current, index) => yes(ev(a[1], { ...sc, current, index }))), find: (a, ev, sc) => arr(ev(a[0])).find((current, index) => yes(ev(a[1], { ...sc, current, index }))) ?? null, findIndex: (a, ev, sc) => arr(ev(a[0])).findIndex((current, index) => yes(ev(a[1], { ...sc, current, index }))),
  sort: (a, ev, sc) => { const by = (current) => a[1] ? ev(a[1], { ...sc, current }) : current; return [...arr(ev(a[0]))].sort((x, y) => cmp(by(x), by(y))) },
}
export const FUNCTIONS = ['prop', 'id', ...Object.keys(LAZY), ...Object.keys(F)]
// prop(이름, 대상)은 값을, own()은 이 페이지의 id를 준다
export function evaluate(src, prop, own) {
  let steps = 0
  const ev = (e, sc) => {
    if (++steps > 20000) throw new Error('수식이 너무 오래 걸려요')
    switch (e[0]) {
      case 'v': return e[1]; case 'list': return e[1].map((x) => ev(x, sc)); case 'neg': return -num(ev(e[1], sc)); case 'not': return !yes(ev(e[1], sc))
      case 'name': if (Object.hasOwn(sc, e[1])) return sc[e[1]]; if (['pi', 'e'].includes(e[1])) return F[e[1]](); throw new Error(`'${e[1]}'를 찾지 못했어요. 속성은 prop("이름")으로 써요`)
      case 'bin': { const o = e[1]; if (o === '&&' || o === 'and') return yes(ev(e[2], sc)) && yes(ev(e[3], sc)); if (o === '||' || o === 'or') return yes(ev(e[2], sc)) || yes(ev(e[3], sc)); const a = ev(e[2], sc), b = ev(e[3], sc); switch (o) { case '+': return typeof a === 'string' || typeof b === 'string' || (a && typeof a === 'object') || (b && typeof b === 'object') ? str(a) + str(b) : num(a) + num(b); case '-': return num(a) - num(b); case '*': return num(a) * num(b); case '/': return num(a) / num(b); case '%': return num(a) % num(b); case '^': return num(a) ** num(b); case '==': return eq(a, b); case '!=': return !eq(a, b); case '>': return cmp(a, b) > 0; case '<': return cmp(a, b) < 0; case '>=': return cmp(a, b) >= 0; default: return cmp(a, b) <= 0 } }
      case 'call': { const [, f, a] = e; if (f === 'prop') return a.length > 1 ? prop(str(ev(a[1], sc)), ev(a[0], sc)) : prop(str(ev(a[0], sc))); if (f === 'id') return a.length ? ev(a[0], sc)?.id ?? '' : own?.() ?? ''; if (Object.hasOwn(LAZY, f)) return LAZY[f](a, (x, s) => ev(x, s ?? sc), sc); if (Object.hasOwn(F, f)) return F[f](...a.map((x) => ev(x, sc))); throw new Error(`'${f}'라는 함수는 없어요`) }
    }
  }
  const v = ev(parse(src), {}); return typeof v === 'number' && !Number.isFinite(v) ? null : v
}
