import { Schema, Fragment } from 'prosemirror-model'
import { tableNodes } from 'prosemirror-tables'

// 블록은 모두 문서나 열 바로 아래에 평평하게 두고 들여쓰기(indent)로 층을 나타낸다.
// 저장할 때만 children이 있는 블록 JSON으로 바꾼다.
const base = { id: { default: null }, indent: { default: 0 }, extra: { default: null } }
export const tint = (e) => [e?.textColor && 'c-' + e.textColor, e?.backgroundColor && 'b-' + e.backgroundColor].filter((c) => /^[cb]-[a-z]+$/.test(c)).join(' ')
const dom = (n, more) => ({ 'data-t': n.type.name, style: n.attrs.indent ? `--i:${n.attrs.indent}` : null, class: tint(n.attrs.extra) || null, 'data-x': n.attrs.extra ? JSON.stringify(n.attrs.extra) : null, ...more })
const more = (el) => { try { const x = JSON.parse(el.dataset.x); return x && typeof x === 'object' ? { extra: x } : {} } catch { return {} } }
const depth = (el) => { let n = -1; for (let p = el.parentElement; p; p = p.parentElement) if (/^(UL|OL)$/.test(p.tagName)) n++; return Math.max(0, n) }
const own = (t, f) => ({ tag: `[data-t=${t}]`, priority: 60, getAttrs: (el) => ({ indent: +el.style.getPropertyValue('--i') || 0, ...more(el), ...f?.(el) }) })
const item = (t, parse, attrs, draw) => ({ content: 'inline*', group: 'block', attrs: { ...base, ...attrs }, parseDOM: [own(t, draw && ((el) => ({ checked: el.dataset.c === '1' }))), ...parse], toDOM: (n) => ['div', dom(n, draw?.(n)), 0] })
const tables = tableNodes({ tableGroup: 'block', cellContent: 'inline*', cellAttributes: {} })
const li = (tag) => ({ tag: 'li', getAttrs: (el) => el.parentElement?.tagName === tag && !el.querySelector(':scope > input[type=checkbox]') ? { indent: depth(el) } : false })
// 글이 없는 블록. 값은 모두 extra에 둔다.
export const ATOMS = ['video', 'audio', 'file', 'bookmark', 'embed', 'math', 'toc', 'breadcrumb', 'page', 'database', 'synced', 'button', 'pages']
const atom = (t) => ({ group: 'block', atom: true, draggable: false, attrs: base, parseDOM: [own(t)], toDOM: (n) => ['div', dom(n)] })
export const schema = new Schema({
  nodes: {
    doc: { content: '(block | columnList)+' },
    paragraph: { content: 'inline*', group: 'block', attrs: base, parseDOM: [own('paragraph'), { tag: 'p' }], toDOM: (n) => ['p', dom(n), 0] },
    heading: { content: 'inline*', group: 'block', defining: true, attrs: { ...base, level: { default: 1 } }, parseDOM: [1, 2, 3, 4, 5, 6].map((i) => ({ tag: 'h' + i, getAttrs: (el) => ({ level: +el.dataset.l || Math.min(i, 3), indent: +el.style.getPropertyValue('--i') || 0, ...more(el) }) })), toDOM: (n) => ['h' + (n.attrs.level + 1), dom(n, { 'data-l': n.attrs.level }), 0] },
    bulletListItem: item('bulletListItem', [li('UL')]),
    numberedListItem: item('numberedListItem', [li('OL')]),
    checkListItem: item('checkListItem', [{ tag: 'li', priority: 55, getAttrs: (el) => { const c = el.querySelector(':scope > input[type=checkbox]'); return c ? { checked: c.checked, indent: depth(el) } : false } }], { checked: { default: false } }, (n) => ({ 'data-c': n.attrs?.checked ? '1' : '0' })),
    toggleListItem: item('toggleListItem', [{ tag: 'summary' }]),
    callout: item('callout', []),
    quote: { content: 'inline*', group: 'block', attrs: base, parseDOM: [own('quote'), { tag: 'blockquote' }], toDOM: (n) => ['blockquote', dom(n), 0] },
    codeBlock: { content: 'text*', marks: '', group: 'block', code: true, defining: true, attrs: { ...base, language: { default: 'text' } }, parseDOM: [{ tag: 'pre', preserveWhitespace: 'full', getAttrs: (el) => ({ language: el.dataset.lang || /language-([\w+#-]+)/.exec(el.innerHTML)?.[1] || 'text' }) }], toDOM: (n) => ['pre', dom(n, { spellcheck: 'false', 'data-lang': n.attrs.language }), ['code', 0]] },
    divider: { group: 'block', attrs: base, parseDOM: [{ tag: 'hr' }], toDOM: (n) => ['hr', dom(n)] },
    image: { group: 'block', draggable: true, attrs: { ...base, url: { default: '' }, caption: { default: '' } }, parseDOM: [{ tag: 'img[src]', getAttrs: (el) => /^(https:|data:image\/|\/(files|covers)\/)/.test(el.getAttribute('src')) ? { url: el.getAttribute('src'), caption: el.alt, ...(+el.dataset.w && { extra: { width: +el.dataset.w } }) } : false }], toDOM: (n) => ['figure', dom(n), ['img', { src: n.attrs.url, alt: n.attrs.caption, loading: 'lazy', decoding: 'async', 'data-w': n.attrs.extra?.width ?? null, style: n.attrs.extra?.width ? `width:${+n.attrs.extra.width || 100}%` : null }], ...(n.attrs.caption ? [['figcaption', n.attrs.caption]] : [])] },
    ...tables, table: { ...tables.table, attrs: base, toDOM: (n) => ['table', dom(n), ['tbody', 0]] },
    ...Object.fromEntries(ATOMS.map((t) => [t, atom(t)])),
    column: { content: 'block+', isolating: true, attrs: { id: { default: null }, extra: { default: null } }, parseDOM: [{ tag: '[data-t=column]', getAttrs: more }], toDOM: (n) => ['div', { 'data-t': 'column', 'data-x': n.attrs.extra ? JSON.stringify(n.attrs.extra) : null, style: `flex:${+n.attrs.extra?.width || 1} 1 0` }, 0] },
    columnList: { content: 'column+', attrs: base, parseDOM: [own('columnList')], toDOM: (n) => ['div', dom(n), 0] },
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
    mention: { inline: true, group: 'inline', atom: true, attrs: { id: {} }, parseDOM: [{ tag: 'a[data-mention]', getAttrs: (el) => ({ id: el.dataset.mention }) }], toDOM: (n) => ['a', { 'data-mention': n.attrs.id, class: 'mention', href: '#' + n.attrs.id }] },
    date: { inline: true, group: 'inline', atom: true, attrs: { v: {} }, parseDOM: [{ tag: 'time[data-v]', getAttrs: (el) => { try { const v = JSON.parse(el.dataset.v); return /^\d{4}-\d\d-\d\d/.test(v.s) ? { v } : false } catch { return false } } }], toDOM: (n) => ['time', { 'data-v': JSON.stringify(n.attrs.v) }, n.attrs.v.s.replace('T', ' ')], leafText: (n) => n.attrs.v.s },
    texmath: { inline: true, group: 'inline', atom: true, attrs: { tex: { default: '' } }, parseDOM: [{ tag: 'span[data-tex]', getAttrs: (el) => ({ tex: el.dataset.tex }) }], toDOM: (n) => ['span', { 'data-tex': n.attrs.tex }, n.attrs.tex], leafText: (n) => n.attrs.tex },
  },
  marks: {
    link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'a[href]', getAttrs: (el) => /^(https?:|mailto:)/i.test(el.getAttribute('href')) ? { href: el.getAttribute('href') } : false }], toDOM: (m) => ['a', { href: m.attrs.href, rel: 'noopener noreferrer' }, 0] },
    bold: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (el) => el.style.fontWeight !== 'normal' && null }], toDOM: () => ['strong', 0] },
    italic: { parseDOM: [{ tag: 'i' }, { tag: 'em' }], toDOM: () => ['em', 0] },
    underline: { parseDOM: [{ tag: 'u' }], toDOM: () => ['u', 0] },
    strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] },
    textColor: { attrs: { color: {} }, parseDOM: [{ tag: 'span[data-tc]', getAttrs: (el) => ({ color: el.dataset.tc }) }], toDOM: (m) => ['span', { 'data-tc': m.attrs.color, class: tint({ textColor: m.attrs.color }) }, 0] },
    backgroundColor: { attrs: { color: {} }, parseDOM: [{ tag: 'span[data-bc]', getAttrs: (el) => ({ color: el.dataset.bc }) }], toDOM: (m) => ['span', { 'data-bc': m.attrs.color, class: tint({ backgroundColor: m.attrs.color }) }, 0] },
    code: { code: true, parseDOM: [{ tag: 'code' }], toDOM: () => ['code', 0] },
  },
})
const N = schema.nodes, M = schema.marks
export const ITEMS = new Set([N.bulletListItem, N.numberedListItem, N.checkListItem, N.toggleListItem])
export const isToggle = (n) => n.type === N.toggleListItem || (n.type === N.heading && !!n.attrs.extra?.isToggleable)
export const isHolder = (n) => n.type === N.doc || n.type === N.column

const texts = (s, marks, plain) => { if (!s) return []; if (plain) return [schema.text(s, marks)]; return s.split('\n').flatMap((t, i) => [...(i ? [N.hard_break.create()] : []), ...(t ? [schema.text(t, marks)] : [])]) }
const inline = (c, plain) => typeof c === 'string' ? texts(c, [], plain) : !Array.isArray(c) ? [] : c.flatMap((i) => i.type === 'mention' ? [N.mention.create({ id: i.props.id })] : i.type === 'date' ? [N.date.create({ v: i.props })] : i.type === 'math' ? [N.texmath.create({ tex: i.props.tex })] : i.type === 'link' ? (i.content ?? []).flatMap((t) => texts(t.text, [M.link.create({ href: i.href }), ...styles(t.styles)])) : texts(i.text, plain ? [] : styles(i.styles), plain))
const styles = (s) => Object.entries(s ?? {}).filter(([k, v]) => v && M[k] && k !== 'link' && v !== 'default').map(([k, v]) => M[k].create(typeof v === 'string' ? { color: v } : null))
const KNOWN = new Set(['level', 'checked', 'language', 'url', 'caption'])
function toNodes(blocks, indent, out, inside) {
  for (const b of blocks) {
    if (b.type === 'columnList' && !inside) { const cols = (b.children ?? []).map((c) => { const k = toNodes(c.type === 'column' ? c.children ?? [] : [c], 0, [], true); return N.column.create({ id: c.type === 'column' ? c.id ?? null : null, extra: c.props && Object.keys(c.props).length ? c.props : null }, k.length ? k : [N.paragraph.create()]) }); if (cols.length) out.push(N.columnList.create({ id: b.id ?? null, indent }, cols)); continue }
    if (b.type === 'columnList' || b.type === 'column') { toNodes(b.children ?? [], indent, out, inside); continue }
    const type = N[b.type]?.isInGroup('block') ? N[b.type] : N.paragraph, p = b.props ?? {}, attrs = { id: b.id ?? null, indent }, extra = {}
    for (const k in p) if (type.spec.attrs[k] && KNOWN.has(k)) attrs[k] = p[k]; else if (!(/Color$/.test(k) && p[k] === 'default')) extra[k] = p[k]
    if (Object.keys(extra).length) attrs.extra = extra
    let content = null
    if (type === N.table) { const rows = (b.content?.rows ?? []).filter((r) => r.cells?.length), hr = b.content?.headerRows ?? 0, hc = b.content?.headerCols ?? 0; content = (rows.length ? rows : [{ cells: [''] }]).map((r, i) => N.table_row.create(null, r.cells.map((c, j) => (i < hr || j < hc ? N.table_header : N.table_cell).create(null, inline(c?.content ?? c))))) }
    else if (!type.isLeaf) content = inline(b.content, type === N.codeBlock).filter((n) => type !== N.codeBlock || n.isText)
    out.push(type.create(attrs, content)); if (b.children?.length) toNodes(b.children, indent + 1, out, inside)
  }
  return out
}
export const toDoc = (blocks) => { const n = toNodes(blocks ?? [], 0, []); return N.doc.create(null, n.length ? n : [N.paragraph.create({ id: crypto.randomUUID() })]) }
export const nodesOf = (blocks, indent = 0) => toNodes(blocks, indent, [])

// 바뀌지 않은 문단은 전에 만든 JSON을 그대로 쓴다 (노드는 바뀌면 새로 만들어진다)
const cache = new WeakMap()
function inlineJson(node) {
  const out = []; let link = null
  node.forEach((n) => {
    if (n.type === N.mention) { link = null; return void out.push({ type: 'mention', props: { id: n.attrs.id } }) }
    if (n.type === N.date || n.type === N.texmath) { link = null; return void out.push(n.type === N.date ? { type: 'date', props: n.attrs.v } : { type: 'math', props: { tex: n.attrs.tex } }) }
    const l = n.marks.find((m) => m.type === M.link), st = Object.fromEntries(n.marks.filter((m) => m.type !== M.link).map((m) => [m.type.name, m.attrs.color ?? true])), to = l ? (link?.href === l.attrs.href ? link.content : (out.push(link = { type: 'link', href: l.attrs.href, content: [] }), link.content)) : (link = null, out), last = to.at(-1), t = n.isText ? n.text : '\n'
    if (last?.type === 'text' && (!n.isText || JSON.stringify(last.styles) === JSON.stringify(st))) last.text += t; else to.push({ type: 'text', text: t, styles: st })
  })
  return out
}
function one(n) {
  let b = cache.get(n); if (b) return b
  const { id, indent, extra, ...a } = n.attrs, props = { ...extra }; for (const k in a) if (KNOWN.has(k)) props[k] = a[k]
  b = { id, type: n.type.name, props, children: [] }
  if (n.type === N.columnList) { n.forEach((c) => b.children.push({ id: c.attrs.id, type: 'column', props: { ...c.attrs.extra }, children: nest(c) })); cache.set(n, b); return b }
  if (n.type === N.table) { const rows = []; let head = 0, cols = Infinity; n.forEach((r) => { const cells = []; let th = 0, run = true; r.forEach((c) => { cells.push(inlineJson(c)); if (c.type !== N.table_header) run = false; else if (run) th++ }); if (run && head === rows.length) head++; else cols = Math.min(cols, th); rows.push({ cells }) }); b.content = { type: 'tableContent', headerRows: head, ...(cols && cols < Infinity && { headerCols: cols }), rows } }
  else if (!n.isLeaf) b.content = inlineJson(n)
  cache.set(n, b); return b
}
export const toBlocks = (doc) => doc.childCount === 1 && doc.firstChild.type === N.paragraph && !doc.firstChild.content.size && !doc.firstChild.attrs.extra ? [] : nest(doc)
function nest(holder) {
  const root = [], stack = []
  holder.forEach((n) => { let b = one(n); const d = Math.min(n.attrs.indent, stack.length); stack.length = d; let list = root; if (d) { const up = stack[d - 1]; up.list[up.at] = up.b = up.own ? up.b : (up.own = true, { ...up.b, children: [] }); list = up.b.children } list.push(b); if (n.type !== N.columnList) stack.push({ b, list, at: list.length - 1 }) })
  return root
}
export const isEmpty = (n) => n.type === N.paragraph && !n.content.size
export { N, M, Fragment }
