// 편집 명령이 딸린 블록과 열을 지키는지 본다 (브라우저 없이)
import assert from 'node:assert/strict'
import { EditorState, TextSelection } from 'prosemirror-state'
import { fromMd, toMd } from '../shared/md.js'
globalThis.document = { createElement: () => ({}), documentElement: { style: {} } }
const { toDoc, toBlocks, N } = await import('../src/editor/schema.js'), v = await import('../src/editor/view.js')
const md = (s) => toMd(toBlocks(s.doc), () => 'x'), st = (m, t) => { const s = EditorState.create({ doc: toDoc(fromMd(m)) }); let p; s.doc.descendants((n, q) => { if (n.isText && n.text === t) p = q }); return s.apply(s.tr.setSelection(TextSelection.create(s.doc, p))) }, run = (s, c) => { let o = s; c(s, (tr) => o = s.apply(tr)); o.doc.check(); return md(o) }
const L = '- a\n   - b\n- c\n- d', C = 'x\n\n```gps:columns\nL\n\n<!-- 다음 열 -->\n\nR\n```'
assert.equal(run(st(L, 'a'), v.move(1)), '- c\n- a\n   - b\n- d')
assert.equal(run(st(L, 'c'), v.move(-1)), '- c\n- a\n   - b\n- d')
assert.equal(run(st(L, 'a'), v.copyBlocks), '- a\n   - b\n- a\n   - b\n- c\n- d')
assert.equal(run(st(L, 'a'), v.removeBlocks), '- c\n- d')
assert.equal(run(st(L, 'c'), v.indent(1)), '- a\n   - b\n   - c\n- d')
assert.match(run(st(C, 'L'), v.turn(N.heading, { level: 2 })), /gps:columns\n## L\n/)
assert.doesNotMatch(run(st(C, 'L'), v.removeBlocks), /\nL\n/)
console.log('편집 명령 7개 모두 통과')
