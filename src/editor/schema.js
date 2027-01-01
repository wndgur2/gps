import { Schema, Fragment } from 'prosemirror-model'
import { tableNodes } from 'prosemirror-tables'

// 블록은 모두 문서 바로 아래에 평평하게 두고 들여쓰기(indent)로 층을 나타낸다.
// 저장할 때만 children이 있는 블록 JSON으로 바꾼다.
const base = { id: { default: null }, indent: { default: 0 }, extra: { default: null } }
const dom = (n, more) => ({ 'data-t': n.type.name, style: n.attrs.indent ? `--i:${n.attrs.indent}` : null, ...more })
const depth = (el) => { let n = -1; for (let p = el.parentElement; p; p = p.parentElement) if (/^(UL|OL)$/.test(p.tagName)) n++; return Math.max(0, n) }
const own = (t, f) => ({ tag: `[data-t=${t}]`, priority: 60, getAttrs: (el) => ({ indent: +el.style.getPropertyValue('--i') || 0, ...f?.(el) }) })
const item = (t, parse, attrs, draw) => ({ content: 'inline*', group: 'block', attrs: { ...base, ...attrs }, parseDOM: [own(t, draw && ((el) => ({ checked: el.dataset.c === '1' }))), ...parse], toDOM: (n) => ['div', dom(n, draw?.(n)), 0] })
const tables = tableNodes({ tableGroup: 'block', cellContent: 'inline*', cellAttributes: {} })
const li = (tag) => ({ tag: 'li', getAttrs: (el) => el.parentElement?.tagName === tag && !el.querySelector(':scope > input[type=checkbox]') ? { indent: depth(el) } : false })
export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'inline*', group: 'block', attrs: base, parseDOM: [{ tag: 'p', getAttrs: (el) => ({ indent: +el.style.getPropertyValue('--i') || 0 }) }], toDOM: (n) => ['p', dom(n), 0] },
    heading: { content: 'inline*', group: 'block', defining: true, attrs: { ...base, level: { default: 1 } }, parseDOM: [1, 2, 3, 4, 5, 6].map((i) => ({ tag: 'h' + i, getAttrs: (el) => ({ level: +el.dataset.l || Math.min(i, 3) }) })), toDOM: (n) => ['h' + (n.attrs.level + 1), dom(n, { 'data-l': n.attrs.level }), 0] },
    bulletListItem: item('bulletListItem', [li('UL')]),
    numberedListItem: item('numberedListItem', [li('OL')]),
    checkListItem: item('checkListItem', [{ tag: 'li', priority: 55, getAttrs: (el) => { const c = el.querySelector(':scope > input[type=checkbox]'); return c ? { checked: c.checked, indent: depth(el) } : false } }], { checked: { default: false } }, (n) => ({ 'data-c': n.attrs?.checked ? '1' : '0' })),
    quote: { content: 'inline*', group: 'block', attrs: base, parseDOM: [{ tag: 'blockquote' }], toDOM: (n) => ['blockquote', dom(n), 0] },
    codeBlock: { content: 'text*', marks: '', group: 'block', code: true, defining: true, attrs: { ...base, language: { default: 'text' } }, parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }], toDOM: (n) => ['pre', dom(n, { spellcheck: 'false' }), ['code', 0]] },
    divider: { group: 'block', attrs: base, parseDOM: [{ tag: 'hr' }], toDOM: (n) => ['hr', dom(n)] },
    image: { group: 'block', draggable: true, attrs: { ...base, url: { default: '' }, caption: { default: '' } }, parseDOM: [{ tag: 'img[src]', getAttrs: (el) => /^(https:|data:image\/|\/(files|covers)\/)/.test(el.getAttribute('src')) ? { url: el.getAttribute('src'), caption: el.alt } : false }], toDOM: (n) => ['figure', dom(n), ['img', { src: n.attrs.url, alt: n.attrs.caption, loading: 'lazy', decoding: 'async' }], ...(n.attrs.caption ? [['figcaption', n.attrs.caption]] : [])] },
    ...tables, table: { ...tables.table, attrs: base, toDOM: (n) => ['table', dom(n), ['tbody', 0]] },
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
    mention: { inline: true, group: 'inline', atom: true, attrs: { id: {} }, parseDOM: [{ tag: 'a[data-mention]', getAttrs: (el) => ({ id: el.dataset.mention }) }], toDOM: (n) => ['a', { 'data-mention': n.attrs.id, class: 'mention', href: '#' + n.attrs.id }] },
  },
  marks: {
    link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'a[href]', getAttrs: (el) => /^(https?:|mailto:)/i.test(el.getAttribute('href')) ? { href: el.getAttribute('href') } : false }], toDOM: (m) => ['a', { href: m.attrs.href, rel: 'noopener noreferrer' }, 0] },
    bold: { parseDOM: [{ tag: 'strong' }, { tag: 'b', getAttrs: (el) => el.style.fontWeight !== 'normal' && null }], toDOM: () => ['strong', 0] },
    italic: { parseDOM: [{ tag: 'i' }, { tag: 'em' }], toDOM: () => ['em', 0] },
    underline: { parseDOM: [{ tag: 'u' }], toDOM: () => ['u', 0] },
    strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] },
    code: { code: true, parseDOM: [{ tag: 'code' }], toDOM: () => ['code', 0] },
  },
})
const N = schema.nodes, M = schema.marks
export const ITEMS = new Set([N.bulletListItem, N.numberedListItem, N.checkListItem])

const texts = (s, marks, plain) => { if (!s) return []; if (plain) return [schema.text(s, marks)]; return s.split('\n').flatMap((t, i) => [...(i ? [N.hard_break.create()] : []), ...(t ? [schema.text(t, marks)] : [])]) }
const inline = (c, plain) => typeof c === 'string' ? texts(c, [], plain) : !Array.isArray(c) ? [] : c.flatMap((i) => i.type === 'mention' ? [N.mention.create({ id: i.props.id })] : i.type === 'link' ? (i.content ?? []).flatMap((t) => texts(t.text, [M.link.create({ href: i.href }), ...styles(t.styles)])) : texts(i.text, plain ? [] : styles(i.styles), plain))
const styles = (s) => Object.entries(s ?? {}).filter(([k, v]) => v === true && M[k] && k !== 'link').map(([k]) => M[k].create())
const KNOWN = new Set(['level', 'checked', 'language', 'url', 'caption'])
function toNodes(blocks, indent, out) {
  for (const b of blocks) {
    const type = N[b.type]?.isInGroup('block') ? N[b.type] : N.paragraph, p = b.props ?? {}, attrs = { id: b.id ?? null, indent }, extra = {}
    for (const k in p) if (type.spec.attrs[k] && KNOWN.has(k)) attrs[k] = p[k]; else extra[k] = p[k]
    if (Object.keys(extra).length) attrs.extra = extra
    let content = null
    if (type === N.table) { const rows = (b.content?.rows ?? []).filter((r) => r.cells?.length); content = (rows.length ? rows : [{ cells: [''] }]).map((r, i) => N.table_row.create(null, r.cells.map((c) => (i < (b.content?.headerRows ?? 0) ? N.table_header : N.table_cell).create(null, inline(c?.content ?? c))))) }
    else if (!type.isLeaf) content = inline(b.content, type === N.codeBlock).filter((n) => type !== N.codeBlock || n.isText)
    out.push(type.create(attrs, content)); if (b.children?.length) toNodes(b.children, indent + 1, out)
  }
  return out
}
export const toDoc = (blocks) => { const n = toNodes(blocks, 0, []); return N.doc.create(null, n.length ? n : [N.paragraph.create({ id: crypto.randomUUID() })]) }

// 바뀌지 않은 문단은 전에 만든 JSON을 그대로 쓴다 (노드는 바뀌면 새로 만들어진다)
const cache = new WeakMap()
function inlineJson(node) {
  const out = []; let link = null
  node.forEach((n) => {
    if (n.type === N.mention) { link = null; return void out.push({ type: 'mention', props: { id: n.attrs.id } }) }
    const l = n.marks.find((m) => m.type === M.link), st = Object.fromEntries(n.marks.filter((m) => m.type !== M.link).map((m) => [m.type.name, true])), to = l ? (link?.href === l.attrs.href ? link.content : (out.push(link = { type: 'link', href: l.attrs.href, content: [] }), link.content)) : (link = null, out), last = to.at(-1), t = n.isText ? n.text : '\n'
    if (last?.type === 'text' && (!n.isText || JSON.stringify(last.styles) === JSON.stringify(st))) last.text += t; else to.push({ type: 'text', text: t, styles: st })
  })
  return out
}
function one(n) {
  let b = cache.get(n); if (b) return b
  const { id, indent, extra, ...a } = n.attrs, props = { ...extra }; for (const k in a) if (KNOWN.has(k)) props[k] = a[k]
  b = { id, type: n.type.name, props, children: [] }
  if (n.type === N.table) { const rows = []; let head = 0; n.forEach((r) => { const cells = []; let th = true; r.forEach((c) => { cells.push(inlineJson(c)); if (c.type !== N.table_header) th = false }); if (th && head === rows.length) head++; rows.push({ cells }) }); b.content = { type: 'tableContent', headerRows: head, rows } }
  else if (!n.isLeaf) b.content = inlineJson(n)
  cache.set(n, b); return b
}
export function toBlocks(doc) {
  if (doc.childCount === 1 && doc.firstChild.type === N.paragraph && !doc.firstChild.content.size) return []
  const root = [], stack = []
  doc.forEach((n) => { let b = one(n); const d = Math.min(n.attrs.indent, stack.length); stack.length = d; if (d) { const up = stack[d - 1]; up.list[up.at] = up.b = up.own ? up.b : (up.own = true, { ...up.b, children: [] }); up.b.children.push(b); stack.push({ b, list: up.b.children, at: up.b.children.length - 1 }) } else { root.push(b); stack.push({ b, list: root, at: root.length - 1 }) } })
  return root
}
export const isEmpty = (n) => n.type === N.paragraph && !n.content.size
export { N, M, Fragment }
