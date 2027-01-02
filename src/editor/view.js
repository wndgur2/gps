import { EditorState, Plugin, TextSelection, NodeSelection } from 'prosemirror-state'
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, toggleMark, newlineInCode, exitCode, chainCommands, selectAll } from 'prosemirror-commands'
import { history, undo, redo } from 'prosemirror-history'
import { inputRules, InputRule } from 'prosemirror-inputrules'
import { dropCursor } from 'prosemirror-dropcursor'
import { tableEditing, goToNextCell, isInTable } from 'prosemirror-tables'
import { schema, N, M, ITEMS, Fragment, toDoc, toBlocks, isEmpty, isToggle, isHolder, tint } from './schema.js'

// 블록은 문서나 열(holder) 바로 아래에 있다
const level = ($p) => { for (let d = $p.depth; d > 0; d--) if (isHolder($p.node(d - 1)) && $p.node(d).type !== N.columnList) return d; return 0 }
const flat = ($p) => $p.depth > 0 && isHolder($p.node($p.depth - 1)) && $p.parent.isTextblock
export const top = (state) => { const { $from, node } = state.selection; if (node?.isBlock) return { node, pos: $from.pos, holder: $from.parent }; const d = level($from); return d ? { node: $from.node(d), pos: $from.before(d), holder: $from.node(d - 1) } : null }
// 선택한 블록들과 그것이 놓인 자리
export function area(state) {
  const { $from, $to, from, to } = state.selection; let d = $from.sharedDepth(to); while (d > 0 && !isHolder($from.node(d))) d--
  const holder = $from.node(d), start = $from.start(d), list = []; holder.forEach((node, off, i) => { const pos = start + off; if (pos < Math.max(to, from + 1) && pos + node.nodeSize > from) list.push({ node, pos, i }) }); return { holder, start, list, $to }
}
export const picked = (state) => area(state).list
// 딸린 블록(더 깊게 들여쓴 것)까지의 끝
export function tail(holder, i) { const at = holder.child(i), deep = at.attrs.indent ?? 0; let size = at.nodeSize, k = i + 1; for (; k < holder.childCount && at.type !== N.columnList && holder.child(k).attrs.indent > deep; k++) size += holder.child(k).nodeSize; return { size, next: k } }
export const range = (state) => { const { holder, start, list } = area(state); if (!list.length) return null; const from = list[0].pos; let to = from; for (const { pos, i } of list) to = Math.max(to, pos + tail(holder, i).size); return { from, to, holder, start, list } }
const colors = (e) => { const { textColor, backgroundColor } = e ?? {}, o = { ...(textColor && { textColor }), ...(backgroundColor && { backgroundColor }) }; return Object.keys(o).length ? o : null }

export const turn = (type, attrs = {}) => (state, dispatch) => {
  const list = picked(state).filter(({ node }) => node.isTextblock); if (!list.length) return false
  if (dispatch) { const tr = state.tr; for (const { node, pos } of list) { const p = tr.mapping.map(pos), { id, indent, extra } = node.attrs, x = { ...colors(extra), ...attrs.extra }; if (type === N.codeBlock) { const t = node.textBetween(0, node.content.size, '\n', (l) => l.type.spec.leafText?.(l) ?? ''); tr.replaceWith(p, p + node.nodeSize, N.codeBlock.create({ id, indent, ...attrs, extra: null }, t ? schema.text(t) : null)) } else tr.setNodeMarkup(p, type, { id, indent, ...attrs, extra: Object.keys(x).length ? x : null }) } dispatch(tr.scrollIntoView()) }
  return true
}
// 블록 전체의 속성
export const dress = (o) => (state, dispatch) => { const tr = state.tr; for (const { node, pos } of picked(state)) { if (node.type === N.columnList) continue; const x = { ...node.attrs.extra, ...o }; for (const k in x) if (x[k] === null || x[k] === undefined) delete x[k]; tr.setNodeAttribute(pos, 'extra', Object.keys(x).length ? x : null) } dispatch?.(tr); return true }
export const indent = (by) => (state, dispatch) => {
  if (isInTable(state)) return false
  const { holder, start, list } = area(state); if (!list.length) return false
  if (dispatch) { const tr = state.tr; let prev = list[0].i ? holder.child(list[0].i - 1).attrs.indent : -1; if (list[0].i && holder.child(list[0].i - 1).type === N.columnList) prev--; const last = list.at(-1), rows = [...list]; for (let k = last.i + 1, end = tail(holder, last.i).next; k < end; k++) { let p = start; for (let j = 0; j < k; j++) p += holder.child(j).nodeSize; rows.push({ node: holder.child(k), pos: p }) }
    for (const { node, pos } of rows) { const v = Math.max(0, Math.min(node.attrs.indent + by, prev + 1, 12)); prev = v; if (v !== node.attrs.indent) tr.setNodeAttribute(pos, 'indent', v) } if (tr.docChanged) dispatch(tr) }
  return true
}
export const insert = (node) => (state, dispatch) => {
  const t = top(state); if (!t || (node.type === N.columnList && t.holder.type === N.column)) return false
  const at0 = t.node.attrs.indent ?? 0; node = node.type.create({ ...node.attrs, indent: at0 }, node.content)
  const clear = isEmpty(t.node), at = clear ? t.pos : t.pos + t.node.nodeSize, after = at + node.nodeSize, tr = state.tr
  clear ? tr.replaceWith(t.pos, t.pos + t.node.nodeSize, node) : tr.insert(at, node)
  const into = node.type === N.table || node.type === N.columnList || node.isTextblock
  if (!into && !tr.doc.nodeAt(after)?.isTextblock) tr.insert(after, N.paragraph.create({ indent: at0 }))
  dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(into ? at + 1 : after + 1))).scrollIntoView()); return true
}
export const insertMany = (nodes) => (state, dispatch) => { const t = top(state); if (!t || !nodes.length) return false; if (t.holder.type === N.column) nodes = nodes.flatMap((n) => n.type === N.columnList ? n.content.content.flatMap((c) => c.content.content) : [n]); const clear = isEmpty(t.node), at = clear ? t.pos : t.pos + t.node.nodeSize, d = t.node.attrs.indent ?? 0, l = nodes.map((n) => n.type.create({ ...n.attrs, indent: (n.attrs.indent ?? 0) + d }, n.content, n.marks)), f = Fragment.from(l), tr = state.tr; clear ? tr.replaceWith(t.pos, t.pos + t.node.nodeSize, f) : tr.insert(at, f); dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(tr.doc.content.size, at + f.size)), -1)).scrollIntoView()); return true }
export const newTable = (w = 3, h = 3, head = true) => N.table.create(null, Array.from({ length: h }, (_, i) => N.table_row.create(null, Array.from({ length: w }, () => (head && !i ? N.table_header : N.table_cell).create()))))
export const newColumns = (n) => N.columnList.create(null, Array.from({ length: n }, () => N.column.create(null, N.paragraph.create())))

// 열이 비면 표시해 두고 ids가 정리한다
const GONE = { gone: 1 }
export function cut(tr, from, to) { const $f = tr.doc.resolve(from), h = $f.parent; if (h.type === N.column && from === $f.start() && to === $f.end()) tr.replaceWith(from, to, N.paragraph.create({ extra: GONE })); else if (h.type === N.doc && from === 0 && to === tr.doc.content.size) tr.replaceWith(from, to, N.paragraph.create()); else tr.delete(from, to); return tr }
export const removeBlocks = (state, dispatch) => { const r = range(state); if (!r) return false; if (dispatch) { const tr = cut(state.tr, r.from, r.to); dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(r.from, tr.doc.content.size)), r.from ? -1 : 1)).scrollIntoView()) } return true }
const again = (n) => n.type.create({ ...n.attrs, ...('id' in n.attrs && { id: null }) }, n.type === N.columnList || n.type === N.column ? Fragment.from(n.content.content.map(again)) : n.content, n.marks)
export const copyBlocks = (state, dispatch) => { const r = range(state); if (!r) return false; if (dispatch) { const l = []; state.doc.slice(r.from, r.to).content.forEach((n) => l.push(again(n))); const tr = state.tr.insert(r.to, l); dispatch(tr.setSelection(NodeSelection.create(tr.doc, r.to)).scrollIntoView()) } return true }

// 코드에서 나갈 때 바로 아래에 빈 문단이 있으면 그리로 간다
const leave = (state, dispatch) => { const { $from } = state.selection; if ($from.parent.type !== N.codeBlock) return false; const at = $from.after(), n = state.doc.nodeAt(at); if (!n || !isEmpty(n)) return exitCode(state, dispatch); dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, at + 1)).scrollIntoView()); return true }
const br = (state, dispatch) => { dispatch?.(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true }
const enter = (shut) => (state, dispatch) => {
  const { $from, empty } = state.selection, n = $from.parent
  if (isInTable(state)) return br(state, dispatch)
  if (state.selection instanceof NodeSelection && state.selection.node.isBlock) { const at = state.selection.to, tr = state.tr.insert(at, N.paragraph.create({ indent: state.selection.node.attrs.indent ?? 0 })); dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView()); return true }
  if (!flat($from) || n.type === N.codeBlock) return false
  // 콜아웃 안에서는 줄을 바꾸고, 빈 줄에서 한 번 더 누르면 밖으로 나온다
  if (n.type === N.callout && n.content.size) { const { $from } = state.selection; if ($from.parentOffset < n.content.size || $from.nodeBefore?.type !== N.hard_break) return br(state, dispatch); if (dispatch) { const tr = state.tr.delete($from.pos - 1, $from.pos), at = tr.mapping.map($from.after()); tr.insert(at, N.paragraph.create({ indent: n.attrs.indent })); dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView()) } return true }
  if (empty && !n.content.size && n.type !== N.paragraph) return n.attrs.indent && !isToggle(n) ? indent(-1)(state, dispatch) : turn(N.paragraph)(state, dispatch)
  if (empty && !n.content.size && n.attrs.indent) return indent(-1)(state, dispatch)
  if (!dispatch) return true
  const tr = state.tr; if (!empty) tr.deleteSelection()
  const $p = tr.selection.$from, me = $p.parent, a = { indent: me.attrs.indent }; if (!flat($p)) return dispatch(tr.scrollIntoView()), true
  if (isToggle(me) && $p.parentOffset) { // 펼친 토글에서는 안쪽 첫 줄로, 접힌 토글에서는 숨은 글 뒤로
    const rest = me.content.cut($p.parentOffset), open = !shut.has(me.attrs.id), at = open ? $p.after() : $p.before() + tail($p.node($p.depth - 1), $p.index($p.depth - 1)).size, next = (open || me.type === N.heading ? N.paragraph : me.type).create({ indent: a.indent + (open ? 1 : 0) }, rest)
    tr.insert(at, next); if (rest.size) tr.delete($p.pos, $p.end()); const p = at - rest.size; tr.setSelection(TextSelection.create(tr.doc, p + 1))
  } else { const keep = ITEMS.has(me.type); if ($p.parentOffset === 0 && me.content.size && !keep) tr.insert($p.before(), N.paragraph.create(a)); else tr.split($p.pos, 1, [{ type: keep ? me.type : N.paragraph, attrs: a }]) }
  dispatch(tr.scrollIntoView()); return true
}
const back = (state, dispatch) => {
  const { $from, empty } = state.selection; if (!empty || $from.parentOffset || !flat($from)) return false
  const n = $from.parent, holder = $from.node($from.depth - 1)
  if (n.type !== N.paragraph) return turn(N.paragraph)(state, dispatch); if (n.attrs.indent) return indent(-1)(state, dispatch)
  const prev = state.doc.resolve($from.before()).nodeBefore
  if (!prev) { if (holder.type !== N.column || n.content.size) return holder.type === N.column; if (holder.childCount > 1) { dispatch?.(state.tr.delete($from.before(), $from.after())); return true } dispatch?.(cut(state.tr, $from.before(), $from.after())); return true }
  if (prev.type === N.columnList) { dispatch?.((n.content.size ? state.tr : state.tr.delete($from.before(), $from.after())).setSelection(TextSelection.near(state.doc.resolve($from.before() - 1), -1))); return true }
  if (!prev.isTextblock) { const tr = state.tr; if (!n.content.size && holder.childCount > 1 && $from.after() < state.doc.content.size) tr.delete($from.before(), $from.after()); dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, $from.before() - prev.nodeSize))); return true }
  if (!n.content.size) { const tr = state.tr.delete($from.before(), $from.after()); dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.before() - 1)).scrollIntoView()); return true }
  if (prev.type === N.codeBlock) return false
  const at = $from.before() - 1, tr = state.tr.delete($from.before(), $from.after()).insert(at, n.content); dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at)).scrollIntoView()); return true
}
// 처음에는 지금 블록만, 한 번 더 누르면 모두 고른다
const all = (state, dispatch) => { const { $from, from, to } = state.selection; if (!$from.parent.isTextblock || !$from.parent.content.size || (from === $from.start() && to === $from.end())) return selectAll(state, dispatch); dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, $from.start(), $from.end()))); return true }
const whole = (state, dispatch) => { const t = top(state); if (!t || state.selection instanceof NodeSelection || t.node.type === N.columnList) return false; dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, t.pos))); return true }

const rule = (re, type, attrs) => new InputRule(re, (state, m, start, end) => { const $s = state.doc.resolve(start), n = $s.parent; if (!flat($s) || n.type === N.codeBlock || (n.type !== N.paragraph && !(n.type === N.heading && type === N.toggleListItem) && type !== N.checkListItem)) return null; const a = typeof attrs === 'function' ? attrs(m) : attrs, keep = { id: n.attrs.id, indent: n.attrs.indent, extra: colors(n.attrs.extra) }; return n.type === N.heading ? state.tr.delete(start, end).setNodeMarkup($s.before(), N.heading, { ...n.attrs, extra: { ...n.attrs.extra, isToggleable: true } }) : state.tr.delete(start, end).setNodeMarkup($s.before(), type, { ...keep, ...a }) })
const mark = (re, type) => new InputRule(re, (state, m, start, end) => { if (state.doc.resolve(start).parent.type === N.codeBlock) return null; const full = m[0], t = m[2], s = start + full.indexOf(m[1]); return state.tr.replaceWith(s, end, schema.text(t, type.create())).removeStoredMark(type) })
const rules = inputRules({ rules: [
  rule(/^(#{1,3})\s$/, N.heading, (m) => ({ level: m[1].length })), rule(/^[-*+]\s$/, N.bulletListItem), rule(/^\d+\.\s$/, N.numberedListItem), rule(/^\[( |x)?\]\s$/, N.checkListItem, (m) => ({ checked: m[1] === 'x' })), rule(/^>\s$/, N.toggleListItem), rule(/^["|“]\s$/, N.quote), rule(/^```$/, N.codeBlock),
  new InputRule(/^---$/, (state, m, start) => { const $s = state.doc.resolve(start); if (!flat($s) || $s.parent.type !== N.paragraph) return null; const a = { indent: $s.parent.attrs.indent }, tr = state.tr.replaceWith($s.before(), $s.after(), [N.divider.create(a), N.paragraph.create(a)]); return tr.setSelection(TextSelection.create(tr.doc, $s.before() + 2)) }),
  new InputRule(/->$/, (state, m, start, end) => state.doc.resolve(start).parent.type === N.codeBlock ? null : state.tr.insertText('→', start, end)),
  new InputRule(/\$\$([^$]+)\$\$$/, (state, m, start, end) => state.doc.resolve(start).parent.type === N.codeBlock ? null : state.tr.replaceWith(start, end, N.texmath.create({ tex: m[1] }))),
  mark(/(?:^|\s)(\*\*([^*\s](?:[^*]*[^*\s])?)\*\*)$/, M.bold), mark(/(?:^|[\s(])(\*([^*\s](?:[^*]*[^*\s])?)\*)$/, M.italic), mark(/(?:^|\s)(~~([^~]+)~~)$/, M.strike), mark(/(?:^|[^`])(`([^`]+)`)$/, M.code),
] })

// 새 블록에 id를 붙이고, 들여쓰기가 두 칸씩 뛰지 않게 하고, 빈 열을 치운다
const ids = new Plugin({ appendTransaction(trs, _o, state) {
  if (!trs.some((t) => t.docChanged) || trs.some((t) => t.getMeta('remote'))) return
  const seen = new Set(), tr = state.tr, fix = [], id = (n, pos) => { if (!n.attrs.id || seen.has(n.attrs.id)) { const v = crypto.randomUUID(); tr.setNodeAttribute(pos, 'id', v); seen.add(v) } else seen.add(n.attrs.id) }
  const walk = (holder, start) => { let prev = -1; holder.forEach((n, off) => {
    const pos = start + off, i = n.attrs.indent; id(n, pos); if (i > prev + 1) tr.setNodeAttribute(pos, 'indent', prev + 1); prev = Math.min(i, prev + 1)
    if (n.type === N.columnList) { prev--; const cols = []; n.forEach((c, o) => { const gone = c.childCount === 1 && c.firstChild.attrs.extra?.gone; if (!gone) { cols.push(c); id(c, pos + 1 + o); walk(c, pos + 2 + o) } }); if (cols.length < n.childCount || cols.length < 2) fix.push([pos, pos + n.nodeSize]) }
  }) }; walk(state.doc, 0)
  for (const [a, b] of fix.reverse()) { const n = tr.doc.nodeAt(a), cols = n.content.content.filter((c) => !(c.childCount === 1 && c.firstChild.attrs.extra?.gone)); if (!cols.length) tr.replaceWith(a, b, N.paragraph.create({ id: crypto.randomUUID() })); else if (cols.length < 2) tr.replaceWith(a, b, cols[0].content); else tr.replaceWith(a, b, N.columnList.create(n.attrs, cols)) }
  const last = tr.doc.lastChild; if (!last.isTextblock || last.type === N.codeBlock) tr.insert(tr.doc.content.size, N.paragraph.create({ id: crypto.randomUUID() }))
  return tr.docChanged ? tr : null
} })
const look = (hint, shut, marked) => new Plugin({ props: { decorations(state) {
  const out = [], { $from, empty } = state.selection, said = marked?.()
  const walk = (holder, start) => { const cnt = []; let hide = Infinity; holder.forEach((n, off) => {
    const i = n.attrs.indent ?? 0, pos = start + off, end = pos + n.nodeSize; if (i <= hide) hide = Infinity; else return void out.push(Decoration.node(pos, end, { class: 'hid' }))
    if (isToggle(n) && shut.has(n.attrs.id)) hide = i
    if (said?.has(n.attrs.id)) out.push(Decoration.node(pos, end, { 'data-cm': said.get(n.attrs.id) }))
    if (n.type === N.numberedListItem) { cnt[i] = (cnt[i] ?? 0) + 1; cnt.length = i + 1; out.push(Decoration.node(pos, end, { 'data-n': cnt[i] + '.' })) } else cnt.length = Math.min(cnt.length, i)
    if (n.type === N.columnList) n.forEach((c, o) => walk(c, pos + 2 + o))
  }) }; walk(state.doc, 0)
  if (state.doc.childCount === 1 && isEmpty(state.doc.firstChild)) out.push(Decoration.node(0, state.doc.firstChild.nodeSize, { 'data-ph': hint }))
  else if (empty && flat($from) && !$from.parent.content.size && $from.parent.type !== N.codeBlock) out.push(Decoration.node($from.before(), $from.after(), { 'data-ph': { heading: '제목', toggleListItem: '토글', quote: '인용', callout: '눈에 띄게 둘 글', checkListItem: '할 일' }[$from.parent.type.name] ?? '/ 로 블록, @ 로 연결' }))
  return DecorationSet.create(state.doc, out)
} } })
// 코드 색은 처음 코드 블록을 만났을 때 불러온다. 바뀐 블록만 다시 칠한다.
let low = null; const paint = new WeakMap()
const colour = new Plugin({
  view(view) { const need = () => { if (low) return; let has = false; view.state.doc.descendants((n) => { if (n.type === N.codeBlock && !['text', 'mermaid'].includes(n.attrs.language)) has = true; return !has }); if (has) { low = []; import('./lowlight.js').then((m) => { low = m.default; if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta('paint', 1)) }, () => low = null) } }; need(); return { update: need } },
  props: { decorations(state) { if (!low?.registered) return null; const out = []; state.doc.descendants((n, pos) => { if (n.type !== N.codeBlock) return !n.isTextblock; let l = paint.get(n); if (!l) { l = []; if (low.registered(n.attrs.language) && n.content.size < 30000) { let p = 0; const go = (ks, cl) => { for (const k of ks) if (k.type === 'text') { if (cl) l.push([p, p += k.value.length, cl]); else p += k.value.length } else go(k.children, [cl, ...(k.properties?.className ?? [])].filter(Boolean).join(' ')) }; try { go(low.highlight(n.attrs.language, n.textContent).children, '') } catch { } } paint.set(n, l) } for (const [a, b, c] of l) out.push(Decoration.inline(pos + 1 + a, pos + 1 + b, { class: c })); return false }); return DecorationSet.create(state.doc, out) } },
})

// 왼쪽에 체크, 화살표, 아이콘이 붙는 블록
const boxed = (kind, shut, onIcon) => (node, view, pos) => {
  if (kind === 'toggle' && !isToggle(node)) return
  const head = node.type === N.heading, dom = document.createElement(head ? 'h' + (node.attrs.level + 1) : 'div'), ctl = document.createElement(kind === 'check' ? 'input' : 'button'), body = document.createElement('div'); let now = node; ctl.contentEditable = 'false'; if (kind === 'check') { ctl.type = 'checkbox'; ctl.setAttribute('aria-label', '완료') } else ctl.type = 'button'; dom.append(ctl, body)
  let cls = ''; const draw = (n) => { now = n; dom.dataset.t = n.type.name; dom.style.setProperty('--i', n.attrs.indent); const c = ((kind === 'check' ? 'ds-check ' : kind === 'toggle' ? 'tog ' : 'call ') + tint(n.attrs.extra)).trim(); if (c !== cls) { for (const k of cls.split(' ')) k && dom.classList.remove(k); dom.classList.add(...c.split(' ')); cls = c } if (head) dom.dataset.l = n.attrs.level; if (kind === 'check') { dom.dataset.c = n.attrs.checked ? '1' : '0'; ctl.checked = n.attrs.checked } else if (kind === 'toggle') { ctl.setAttribute('aria-expanded', !shut.has(n.attrs.id)); ctl.setAttribute('aria-label', '접기와 펼치기'); ctl.className = 'arw' } else { const v = n.attrs.extra?.icon ?? '💡'; ctl.textContent = v; ctl.setAttribute('aria-label', '아이콘 바꾸기'); ctl.className = 'ico' } }; draw(node)
  ctl.onmousedown = (e) => e.preventDefault(); ctl.onclick = () => { if (kind === 'check') view.dispatch(view.state.tr.setNodeAttribute(pos(), 'checked', ctl.checked)); else if (kind === 'toggle') { shut.flip(now.attrs.id); ctl.setAttribute('aria-expanded', !shut.has(now.attrs.id)); view.dispatch(view.state.tr.setMeta('fold', 1)) } else if (view.editable) onIcon(ctl, (icon) => view.dispatch(view.state.tr.setNodeAttribute(pos(), 'extra', { ...now.attrs.extra, icon: icon ?? '💡' }))) }
  return { dom, contentDOM: body, update: (n) => n.type === now.type && (!head || (isToggle(n) && n.attrs.level === now.attrs.level)) && (draw(n), true), stopEvent: (e) => ctl.contains(e.target), ignoreMutation: (m) => m.type !== 'selection' && !body.contains(m.target) }
}
const flipAt = (shut) => (state, dispatch, view) => { const t = top(state); if (!t) return false; if (t.node.type === N.checkListItem) { dispatch?.(state.tr.setNodeAttribute(t.pos, 'checked', !t.node.attrs.checked)); return true } if (!isToggle(t.node)) return false; shut.flip(t.node.attrs.id); view?.nodeDOM(t.pos)?.querySelector('.arw')?.setAttribute('aria-expanded', !shut.has(t.node.attrs.id)); dispatch?.(state.tr.setMeta('fold', 1)); return true }

export function createEditor(host, { blocks, hint, onBlocks, onState, onKey, views, onFiles, onPaste, onLink, onMenu, onIcon, shut, marked, editable }) {
  const key = (k) => toggleMark(M[k]), T = (type, a) => turn(type, a), move1 = (d) => move(d)
  const view = new EditorView(host, {
    editable,
    state: EditorState.create({ doc: toDoc(blocks), plugins: [
      new Plugin({ props: { handleKeyDown: (v, e) => onKey(e) } }), rules,
      keymap({ Enter: chainCommands(newlineInCode, enter(shut)), 'Shift-Enter': chainCommands(leave, br), 'Mod-Enter': chainCommands(leave, flipAt(shut)), Backspace: back, Tab: chainCommands(goToNextCell(1), (s, d) => s.selection.$from.parent.type === N.codeBlock ? (d?.(s.tr.insertText('  ')), true) : indent(1)(s, d)), 'Shift-Tab': chainCommands(goToNextCell(-1), indent(-1)), 'Mod-Shift-ArrowUp': move1(-1), 'Mod-Shift-ArrowDown': move1(1), 'Mod-b': key('bold'), 'Mod-i': key('italic'), 'Mod-u': key('underline'), 'Mod-Shift-x': key('strike'), 'Mod-Shift-s': key('strike'), 'Mod-e': key('code'), 'Mod-Shift-c': key('code'), 'Mod-k': (s) => !s.selection.empty && (onLink(), true), 'Mod-d': copyBlocks, 'Mod-/': () => (onMenu(), true), 'Mod-a': all, Escape: whole, 'Mod-z': undo, 'Mod-Shift-z': redo, 'Mod-y': redo,
        'Mod-Alt-0': T(N.paragraph), 'Mod-Alt-1': T(N.heading, { level: 1 }), 'Mod-Alt-2': T(N.heading, { level: 2 }), 'Mod-Alt-3': T(N.heading, { level: 3 }), 'Mod-Alt-4': T(N.checkListItem), 'Mod-Alt-5': T(N.bulletListItem), 'Mod-Alt-6': T(N.numberedListItem), 'Mod-Alt-7': T(N.toggleListItem), 'Mod-Alt-8': T(N.codeBlock) }),
      keymap(baseKeymap), history(), dropCursor({ color: false, class: 'dropline', width: 3 }), tableEditing(), ids, look(hint, shut, marked), colour] }),
    nodeViews: { ...views, checkListItem: boxed('check'), toggleListItem: boxed('toggle', shut), heading: boxed('toggle', shut), callout: boxed('icon', shut, onIcon) }, attributes: { 'aria-label': '본문', role: 'textbox', 'aria-multiline': 'true' },
    transformPastedHTML: (h) => h.replace(/<li([^>]*)>\s*<p[^>]*>/gi, '<li$1>'),
    handlePaste: (v, e) => { const c = e.clipboardData, f = [...c?.files ?? []]; if (f.length && !c.getData('text/html')) { onFiles(f); return true } return !c.getData('text/html') && v.state.selection.$from.parent.type !== N.codeBlock && onPaste(c.getData('text/plain')) },
    handleDrop: (v, e, s, moved) => { const f = [...e.dataTransfer?.files ?? []]; if (!moved && f.length) { e.preventDefault(); onFiles(f, v.posAtCoords({ left: e.clientX, top: e.clientY })?.pos); return true } },
    dispatchTransaction(tr) { view.updateState(view.state.apply(tr)); if (tr.docChanged && !tr.getMeta('remote')) onBlocks(toBlocks(view.state.doc)); onState(view, tr) },
  })
  return view
}
// 블록을 딸린 것과 함께 위나 아래로 옮긴다
// 열의 맨 위나 맨 아래에서 더 옮기면 열 밖으로 나간다
function leap(state, dispatch, { holder, from, to }, by) {
  if (holder.type !== N.column) return false
  if (dispatch) { const $f = state.doc.resolve(from), d = $f.depth - 1, at = by < 0 ? $f.before(d) : $f.after(d), tr = state.tr.insert(at, state.doc.slice(from, to).content), k = tr.mapping.maps.length; cut(tr, tr.mapping.map(from), tr.mapping.map(to, -1)); dispatch(tr.setSelection(NodeSelection.create(tr.doc, tr.mapping.slice(k).map(at, -1))).scrollIntoView()) }
  return true
}
export const move = (by) => (state, dispatch) => {
  const r = range(state); if (!r) return false; const { holder, start, from, to, list } = r, deep = Math.min(...list.map((l) => l.node.attrs.indent ?? 0)); let a = null, b = null
  if (by < 0) { let i = list[0].i - 1; while (i > 0 && (holder.child(i).attrs.indent ?? 0) > deep) i--; if (i < 0) return leap(state, dispatch, r, by); a = start; for (let k = 0; k < i; k++) a += holder.child(k).nodeSize; b = from } else { let i = 0, p = start; while (p < to && i < holder.childCount) p += holder.child(i++).nodeSize; if (i >= holder.childCount) return leap(state, dispatch, r, by); a = to; b = to + tail(holder, i).size }
  if (dispatch) { const near = state.doc.slice(a, b).content, tr = by < 0 ? state.tr.insert(to, near).delete(a, b) : state.tr.delete(a, b).insert(from, near); dispatch(tr.scrollIntoView()) } return true
}

// 다른 기기나 MCP에서 바뀐 부분만 바꿔 끼운다. 커서가 있는 문단이 그대로면 그 앞과 뒤를 따로 고쳐 커서를 지킨다.
function swap(tr, base, a, b) {
  const start = a.findDiffStart(b); if (start === null) return
  let { a: ea, b: eb } = a.findDiffEnd(b); const o = start - Math.min(ea, eb); if (o > 0) { ea += o; eb += o }
  tr.replace(base + start, base + ea, N.doc.create(null, b).slice(start, eb))
}
export function patch(view, blocks) {
  const { doc, selection } = view.state, next = toDoc(blocks), i = selection.$from.index(0), at = i < doc.childCount ? doc.child(i) : null, tr = view.state.tr
  let j = -1; if (at?.attrs.id) next.forEach((n, _p, k) => { if (n.eq(at)) j = k })
  const part = (d, a, b) => { const out = []; d.forEach((n, _p, k) => { if (k >= a && k < b) out.push(n) }); return Fragment.from(out) }
  if (j < 0) swap(tr, 0, doc.content, next.content)
  else { const head = part(doc, 0, i); swap(tr, head.size + at.nodeSize, part(doc, i + 1, doc.childCount), part(next, j + 1, next.childCount)); swap(tr, 0, head, part(next, 0, j)) }
  if (tr.docChanged) view.dispatch(tr.setMeta('remote', true).setMeta('addToHistory', false))
}
