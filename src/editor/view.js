import { EditorState, Plugin, TextSelection, NodeSelection } from 'prosemirror-state'
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, toggleMark, newlineInCode, exitCode, chainCommands } from 'prosemirror-commands'
import { history, undo, redo } from 'prosemirror-history'
import { inputRules, InputRule } from 'prosemirror-inputrules'
import { dropCursor } from 'prosemirror-dropcursor'
import { tableEditing, goToNextCell, isInTable } from 'prosemirror-tables'
import { schema, N, M, ITEMS, Fragment, toDoc, toBlocks, isEmpty } from './schema'

const top = (state) => { const { $from } = state.selection; return $from.depth ? { node: $from.node(1), pos: $from.before(1) } : null }
// 선택한 블록들
export const picked = (state) => { const { from, to } = state.selection, out = []; state.doc.forEach((node, pos) => { if (pos < Math.max(to, from + 1) && pos + node.nodeSize > from) out.push({ node, pos }) }); return out }
export const turn = (type, attrs = {}) => (state, dispatch) => {
  const list = picked(state).filter(({ node }) => node.isTextblock); if (!list.length) return false
  if (dispatch) { const tr = state.tr; for (const { node, pos } of list) { const p = tr.mapping.map(pos), { id, indent } = node.attrs; if (type === N.codeBlock) { const t = node.textBetween(0, node.content.size, '\n', (l) => l.type.spec.leafText?.(l) ?? ''); tr.replaceWith(p, p + node.nodeSize, N.codeBlock.create({ id, indent }, t ? schema.text(t) : null)) } else tr.setNodeMarkup(p, type, { id, indent, ...attrs }) } dispatch(tr.scrollIntoView()) }
  return true
}
export const indent = (by) => (state, dispatch) => {
  if (isInTable(state)) return false
  const list = picked(state); if (!list.length) return false
  if (dispatch) { const tr = state.tr; let prev = -1; state.doc.forEach((n, p) => { if (p < list[0].pos) prev = n.attrs.indent }); for (const { node, pos } of list) { const v = Math.max(0, Math.min(node.attrs.indent + by, prev + 1, 6)); prev = v; if (v !== node.attrs.indent) tr.setNodeAttribute(pos, 'indent', v) } if (tr.docChanged) dispatch(tr) }
  return true
}
export const insert = (node) => (state, dispatch) => {
  const t = top(state) ?? { pos: state.selection.from, node: state.selection.node }; if (!t.node) return false
  const clear = isEmpty(t.node), at = clear ? t.pos : t.pos + t.node.nodeSize, after = at + node.nodeSize, tr = state.tr
  clear ? tr.replaceWith(t.pos, t.pos + t.node.nodeSize, node) : tr.insert(at, node)
  if (node.type !== N.table && !tr.doc.nodeAt(after)?.isTextblock) tr.insert(after, N.paragraph.create({ indent: t.node.attrs.indent }))
  dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(node.type === N.table ? at + 1 : after + 1))).scrollIntoView()); return true
}
export const newTable = () => { const row = (t) => N.table_row.create(null, [0, 1, 2].map(() => t.create())); return N.table.create(null, [row(N.table_header), row(N.table_cell), row(N.table_cell)]) }

// 코드에서 나갈 때 바로 아래에 빈 문단이 있으면 그리로 간다
const leave = (state, dispatch) => { const { $from } = state.selection; if ($from.parent.type !== N.codeBlock) return false; const at = $from.after(1), n = state.doc.nodeAt(at); if (!n || !isEmpty(n)) return exitCode(state, dispatch); dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, at + 1)).scrollIntoView()); return true }
const enter = (state, dispatch) => {
  const { $from, empty } = state.selection, n = $from.parent
  if (isInTable(state)) { dispatch?.(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true }
  if ($from.depth !== 1 || n.type === N.codeBlock) return false
  if (empty && !n.content.size && n.type !== N.paragraph) return n.attrs.indent ? indent(-1)(state, dispatch) : turn(N.paragraph)(state, dispatch)
  if (empty && !n.content.size && n.attrs.indent) return indent(-1)(state, dispatch)
  if (!dispatch) return true
  const tr = state.tr.deleteSelection(), $p = tr.selection.$from, keep = ITEMS.has(n.type), a = { indent: n.attrs.indent }
  if ($p.parentOffset === 0 && $p.parent.content.size && !keep) tr.insert($p.before(), N.paragraph.create(a)); else tr.split($p.pos, 1, [{ type: keep ? n.type : N.paragraph, attrs: a }])
  dispatch(tr.scrollIntoView()); return true
}
const back = (state, dispatch) => {
  const { $from, empty } = state.selection; if (!empty || $from.parentOffset || $from.depth !== 1) return false
  const n = $from.parent
  if (n.type !== N.paragraph) return turn(N.paragraph)(state, dispatch); if (n.attrs.indent) return indent(-1)(state, dispatch)
  const prev = state.doc.resolve($from.before()).nodeBefore; if (!prev) return false
  if (!prev.isTextblock) { dispatch?.(n.content.size ? state.tr.setSelection(NodeSelection.create(state.doc, $from.before() - prev.nodeSize)) : state.tr.delete($from.before(), $from.after()).setSelection(NodeSelection.create(state.doc, $from.before() - prev.nodeSize))); return true }
  if (!n.content.size) { const tr = state.tr.delete($from.before(), $from.after()); dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.before() - 1)).scrollIntoView()); return true }
  if (prev.type === N.codeBlock) return false
  const at = $from.before() - 1, tr = state.tr.delete($from.before(), $from.after()).insert(at, n.content); dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at)).scrollIntoView()); return true
}

const rule = (re, type, attrs) => new InputRule(re, (state, m, start, end) => { const $s = state.doc.resolve(start), n = $s.parent; if ($s.depth !== 1 || n.type === N.codeBlock || (n.type !== N.paragraph && type !== N.checkListItem)) return null; const a = typeof attrs === 'function' ? attrs(m) : attrs; return state.tr.delete(start, end).setNodeMarkup($s.before(), type, { id: n.attrs.id, indent: n.attrs.indent, ...a }) })
const mark = (re, type) => new InputRule(re, (state, m, start, end) => { if (state.doc.resolve(start).parent.type === N.codeBlock) return null; const full = m[0], t = m[2], s = start + full.indexOf(m[1]); return state.tr.replaceWith(s, end, schema.text(t, type.create())).removeStoredMark(type) })
const rules = inputRules({ rules: [
  rule(/^(#{1,3})\s$/, N.heading, (m) => ({ level: m[1].length })), rule(/^[-*+]\s$/, N.bulletListItem), rule(/^\d+\.\s$/, N.numberedListItem), rule(/^\[( |x)?\]\s$/, N.checkListItem, (m) => ({ checked: m[1] === 'x' })), rule(/^>\s$/, N.quote), rule(/^```$/, N.codeBlock),
  new InputRule(/^---$/, (state, m, start) => { const $s = state.doc.resolve(start); if ($s.depth !== 1 || $s.parent.type !== N.paragraph) return null; const tr = state.tr.replaceWith($s.before(), $s.after(), [N.divider.create({ indent: $s.parent.attrs.indent }), N.paragraph.create({ indent: $s.parent.attrs.indent })]); return tr.setSelection(TextSelection.create(tr.doc, $s.before() + 2)) }),
  mark(/(?:^|\s)(\*\*([^*\s](?:[^*]*[^*\s])?)\*\*)$/, M.bold), mark(/(?:^|\s)(~~([^~]+)~~)$/, M.strike), mark(/(?:^|[^`])(`([^`]+)`)$/, M.code),
] })

// 새 문단에 id를 붙이고, 들여쓰기가 두 칸씩 뛰지 않게 한다
const ids = new Plugin({ appendTransaction(trs, _o, state) {
  if (!trs.some((t) => t.docChanged) || trs.some((t) => t.getMeta('remote'))) return
  const seen = new Set(), tr = state.tr; let prev = -1
  state.doc.forEach((n, pos) => { const { id, indent: i } = n.attrs; if (!id || seen.has(id)) tr.setNodeAttribute(pos, 'id', crypto.randomUUID()); else seen.add(id); if (i > prev + 1) tr.setNodeAttribute(pos, 'indent', prev + 1); prev = Math.min(i, prev + 1) })
  const last = state.doc.lastChild; if (!last.isTextblock || last.type === N.codeBlock) tr.insert(tr.doc.content.size, N.paragraph.create({ id: crypto.randomUUID() }))
  return tr.docChanged ? tr : null
} })
const look = (hint) => new Plugin({ props: { decorations(state) {
  const out = [], cnt = [], { $from, empty } = state.selection
  state.doc.forEach((n, pos) => { const i = n.attrs.indent; if (n.type === N.numberedListItem) { cnt[i] = (cnt[i] ?? 0) + 1; cnt.length = i + 1; out.push(Decoration.node(pos, pos + n.nodeSize, { 'data-n': cnt[i] + '.' })) } else cnt.length = Math.min(cnt.length, i) })
  if (state.doc.childCount === 1 && isEmpty(state.doc.firstChild)) out.push(Decoration.node(0, state.doc.firstChild.nodeSize, { 'data-ph': hint }))
  else if (empty && $from.depth === 1 && !$from.parent.content.size && $from.parent.type !== N.codeBlock) out.push(Decoration.node($from.before(), $from.after(), { 'data-ph': $from.parent.type === N.heading ? '제목' : '/ 로 블록, @ 로 연결' }))
  return DecorationSet.create(state.doc, out)
} } })

const checkView = (node, view, pos) => {
  const dom = document.createElement('div'), box = document.createElement('input'), body = document.createElement('div'); dom.className = 'ds-check'; box.type = 'checkbox'; box.contentEditable = 'false'; box.setAttribute('aria-label', '완료'); dom.append(box, body)
  const draw = (n) => { dom.dataset.t = 'checkListItem'; dom.dataset.c = n.attrs.checked ? '1' : '0'; dom.style.setProperty('--i', n.attrs.indent); box.checked = n.attrs.checked }; draw(node)
  box.onmousedown = (e) => e.preventDefault(); box.onclick = () => view.dispatch(view.state.tr.setNodeAttribute(pos(), 'checked', box.checked))
  return { dom, contentDOM: body, update: (n) => n.type === N.checkListItem && (draw(n), true), stopEvent: (e) => e.target === box, ignoreMutation: (m) => m.type !== 'selection' && !body.contains(m.target) }
}

export function createEditor(host, { blocks, hint, onBlocks, onState, onKey, mention, onImages }) {
  const key = (k) => toggleMark(M[k]), view = new EditorView(host, {
    state: EditorState.create({ doc: toDoc(blocks), plugins: [
      new Plugin({ props: { handleKeyDown: (v, e) => onKey(e) } }), rules,
      keymap({ Enter: chainCommands(newlineInCode, enter), 'Shift-Enter': chainCommands(leave, (s, d) => { d?.(s.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true }), 'Mod-Enter': leave, Backspace: back, Tab: chainCommands(goToNextCell(1), (s, d) => s.selection.$from.parent.type === N.codeBlock ? (d?.(s.tr.insertText('  ')), true) : indent(1)(s, d)), 'Shift-Tab': chainCommands(goToNextCell(-1), indent(-1)), 'Mod-Shift-ArrowUp': move(-1), 'Mod-Shift-ArrowDown': move(1), 'Mod-b': key('bold'), 'Mod-i': key('italic'), 'Mod-u': key('underline'), 'Mod-Shift-x': key('strike'), 'Mod-Shift-c': key('code'), 'Mod-z': undo, 'Mod-Shift-z': redo, 'Mod-y': redo }),
      keymap(baseKeymap), history(), dropCursor({ color: false, class: 'dropline', width: 3 }), tableEditing(), ids, look(hint)] }),
    nodeViews: { mention, checkListItem: checkView }, attributes: { 'aria-label': '본문', role: 'textbox', 'aria-multiline': 'true' },
    transformPastedHTML: (h) => h.replace(/<li([^>]*)>\s*<p[^>]*>/gi, '<li$1>'),
    handlePaste: (v, e) => { const f = [...e.clipboardData?.files ?? []].filter((x) => x.type.startsWith('image/')); if (f.length && !e.clipboardData.getData('text/html')) { onImages(f); return true } },
    handleDrop: (v, e, s, moved) => { const f = [...e.dataTransfer?.files ?? []].filter((x) => x.type.startsWith('image/')); if (!moved && f.length) { e.preventDefault(); onImages(f); return true } },
    handleClick: (v, p, e) => { const a = e.target.closest?.('a[href]:not(.mention)'); if (a) { open(a.href, '_blank', 'noopener'); return true } },
    dispatchTransaction(tr) { view.updateState(view.state.apply(tr)); if (tr.docChanged && !tr.getMeta('remote')) onBlocks(toBlocks(view.state.doc)); onState(view, tr) },
  })
  return view
}
// 블록 하나를 위나 아래로 옮긴다
export const move = (by) => (state, dispatch) => {
  const list = picked(state); if (!list.length) return false
  const from = list[0].pos, last = list.at(-1), to = last.pos + last.node.nodeSize, near = by < 0 ? state.doc.resolve(from).nodeBefore : state.doc.resolve(to).nodeAfter; if (!near) return false
  dispatch?.((by < 0 ? state.tr.delete(from - near.nodeSize, from).insert(to - near.nodeSize, near) : state.tr.delete(to, to + near.nodeSize).insert(from, near)).scrollIntoView()); return true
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
  const cut = (d, a, b) => { const out = []; d.forEach((n, _p, k) => { if (k >= a && k < b) out.push(n) }); return Fragment.from(out) }
  if (j < 0) swap(tr, 0, doc.content, next.content)
  else { const head = cut(doc, 0, i); swap(tr, head.size + at.nodeSize, cut(doc, i + 1, doc.childCount), cut(next, j + 1, next.childCount)); swap(tr, 0, head, cut(next, 0, j)) }
  if (tr.docChanged) view.dispatch(tr.setMeta('remote', true).setMeta('addToHistory', false))
}
