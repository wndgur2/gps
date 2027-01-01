import { createSignal, createEffect, createMemo, onMount, onCleanup, on, For, Show } from 'solid-js'
import { render } from 'solid-js/web'
import { NodeSelection, TextSelection } from 'prosemirror-state'
import { toggleMark } from 'prosemirror-commands'
import { addRowAfter, addColumnAfter, deleteRow, deleteColumn, deleteTable, isInTable } from 'prosemirror-tables'
import { createEditor, patch, turn, insert, newTable } from './editor/view'
import { N, M, schema } from './editor/schema'
import { readImage, find, name, TYPES, create, items } from './store'
import { Mark, I, ic, say } from './ui'

const Mention = (p) => <Show when={find(p.id)} fallback="삭제된 항목">{(x) => <><Mark x={x()} />{name(x())}</>}</Show>
const mentionView = (node) => { const dom = document.createElement('a'); dom.className = 'mention'; dom.dataset.mention = node.attrs.id; dom.href = '#' + node.attrs.id; dom.contentEditable = 'false'; const off = render(() => <Mention id={node.attrs.id} />, dom); return { dom, destroy: off, ignoreMutation: () => true } }

const BLOCKS = [
  ['글', 'text p 문단', turn(N.paragraph)], ['제목 1', 'h1 heading', turn(N.heading, { level: 1 })], ['제목 2', 'h2 heading', turn(N.heading, { level: 2 })], ['제목 3', 'h3 heading', turn(N.heading, { level: 3 })],
  ['목록', 'bullet list 글머리', turn(N.bulletListItem)], ['번호 목록', 'number list 숫자', turn(N.numberedListItem)], ['할 일', 'todo check 체크', turn(N.checkListItem)], ['인용', 'quote', turn(N.quote)], ['코드', 'code', turn(N.codeBlock)],
  ['구분선', 'line divider hr', (s, d) => insert(N.divider.create())(s, d)], ['표', 'table', (s, d) => insert(newTable())(s, d)], ['이미지', 'image photo 사진', 'image'],
]
const MARKS = [['bold', '굵게', () => <b>B</b>], ['italic', '기울임', () => <i>I</i>], ['underline', '밑줄', () => <u>U</u>], ['strike', '취소선', () => <s>S</s>], ['code', '코드', () => <code>{'<>'}</code>]]
const CELLS = [['행 추가', addRowAfter], ['열 추가', addColumnAfter], ['행 삭제', deleteRow], ['열 삭제', deleteColumn], ['표 삭제', deleteTable]]

export default function Doc(p) {
  let host, wrap, file, view, last = p.x.blocks, shut = null, held = null
  const [menu, setMenu] = createSignal(null), [hi, setHi] = createSignal(0), [bar, setBar] = createSignal(null), [ask, setAsk] = createSignal(null), [grip, setGrip] = createSignal(null), [line, setLine] = createSignal(null)
  const run = (cmd) => { cmd(view.state, view.dispatch); view.focus() }

  // '/' 블록 메뉴와 '@' 연결 메뉴
  const trigger = () => { const { $from, empty } = view.state.selection, n = $from.parent; if (!empty || !n.isTextblock || n.type === N.codeBlock) return null; const m = n.textBetween(0, $from.parentOffset, '\n', '\ufffc').match(/(?:^|[\s\ufffc])([/@])([^/@\ufffc\n]{0,30})$/); return !m || (m[1] === '/' && /\s/.test(m[2])) ? null : { kind: m[1], q: m[2], from: $from.pos - m[2].length - 1, to: $from.pos } }
  const choices = createMemo(() => {
    const m = menu(); if (!m) return []; const q = m.q.trim().toLowerCase()
    if (m.kind === '/') return BLOCKS.filter(([t, k]) => (t + ' ' + k).toLowerCase().includes(q)).map(([t, , f]) => ({ t, f }))
    const hit = items().filter((y) => y.id !== p.x.id && name(find(y.id)).toLowerCase().includes(q)).slice(0, 12).map((y) => ({ id: y.id, t: name(find(y.id)), d: TYPES[y.type] }))
    return q && !/\s$/.test(m.q) ? [...hit, { fresh: m.q.trim(), t: `'${m.q.trim()}' 새로 만들기`, d: '계획으로 추가' }] : hit
  })
  const choose = (c) => {
    const { from, to } = menu(), tr = view.state.tr; setMenu(null)
    if (c.f) { view.dispatch(tr.delete(from, to)); return c.f === 'image' ? file.click() : run(c.f) }
    view.dispatch(tr.replaceWith(from, to, [N.mention.create({ id: c.id ?? create({ title: c.fresh }).id }), schema.text(' ')])); view.focus()
  }
  const key = (e) => {
    const list = choices(); if (!menu() || !list.length) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { setHi((hi() + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length); document.getElementById('pick-' + hi())?.scrollIntoView({ block: 'nearest' }); return true }
    if (e.key === 'Enter' || e.key === 'Tab') { choose(list[hi()] ?? list[0]); return true }
    if (e.key === 'Escape') { shut = menu().from; setMenu(null); return true }
    return false
  }
  // 고른 글자나 표 위에 뜨는 도구
  const look = (_v, tr) => {
    const t = trigger(); if (!t) shut = null
    if (t && t.from !== shut && (menu() || (tr?.docChanged && !tr.getMeta('remote')))) { if (menu()?.q !== t.q) setHi(0); setMenu({ ...t, box: view.coordsAtPos(t.from) }) } else if (menu()) setMenu(null)
    if (grip() && !held && tr?.docChanged) queueMicrotask(() => grip() && !view.isDestroyed && near(grip().el.isConnected ? grip().el : document.elementFromPoint(...spot)))
    const { selection: s } = view.state, pic = s instanceof NodeSelection && s.node.type === N.image, cell = isInTable(view.state), txt = !s.empty && s instanceof TextSelection && s.$from.parent.type !== N.codeBlock
    if (!view.hasFocus() && !ask()) return bar() && setBar(null)
    if (!pic && !cell && !txt) { if (bar()) setBar(null); if (ask()) setAsk(null); return }
    const a = view.coordsAtPos(s.from), b = view.coordsAtPos(s.to), frame = cell && !txt ? view.domAtPos(s.from).node : null, tb = (frame?.nodeType === 1 ? frame : frame?.parentElement)?.closest('table')?.getBoundingClientRect()
    setBar({ kind: pic ? 'image' : txt ? 'text' : 'table', cell, box: tb ? { left: tb.left, top: tb.top, bottom: tb.bottom } : { left: a.left, top: a.top, bottom: b.bottom }, on: txt ? Object.fromEntries(Object.keys(M).map((k) => [k, view.state.doc.rangeHasMark(s.from, s.to, M[k])])) : {} })
  }
  const place = (box, h, below) => { const up = below ? box.bottom + h + 12 > innerHeight : box.top - h - 8 > 56; return { left: Math.max(8, Math.min(box.left, innerWidth - 300)) + 'px', ...(up ? { bottom: innerHeight - box.top + 6 + 'px' } : { top: box.bottom + 6 + 'px' }) } }
  const answer = (v) => {
    const { selection: s, tr } = view.state, kind = ask().kind; v = v.trim(); setAsk(null)
    if (kind === 'caption') view.dispatch(tr.setNodeAttribute(s.from, 'caption', v)); else { tr.removeMark(s.from, s.to, M.link); if (v) tr.addMark(s.from, s.to, M.link.create({ href: /^(https?:|mailto:)/i.test(v) ? v : 'https://' + v })); view.dispatch(tr) }
    view.focus()
  }
  const images = async (files) => { for (const f of files) try { const url = await readImage(f); insert(N.image.create({ url }))(view.state, view.dispatch) } catch (e) { say(e.message) } }

  // 블록 왼쪽의 손잡이
  let spot = null
  const near = (el) => { while (el && el.parentElement !== view.dom) el = el.parentElement; setGrip(el ? { el, top: el.offsetTop + Math.min(4, el.offsetHeight / 2) } : null) }
  const hover = (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; spot = [e.clientX, e.clientY]; if (view.dom.contains(e.target) && e.target !== view.dom && !grip()?.el.contains(e.target)) near(e.target) }
  const posOf = (el) => { let pos = null; const i = [...view.dom.children].indexOf(el); view.state.doc.forEach((_n, q, k) => { if (k === i) pos = q }); return pos }
  const hold = () => { const pos = posOf(grip().el); if (pos === null) return false; view.focus(); view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos))); return true }
  const drag = (e) => { if (!hold()) return e.preventDefault(); const { from, to } = view.state.selection; held = { from, to, at: null }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', grip().el.textContent); e.dataTransfer.setDragImage(grip().el, 0, 0) }
  // 놓을 자리는 마우스가 문단의 위쪽 절반인지 아래쪽 절반인지로 정한다
  const over = (e) => {
    if (!held) return; e.preventDefault(); e.stopPropagation(); const kids = view.dom.children; let y = null
    view.state.doc.forEach((n, pos, i) => { const r = kids[i]?.getBoundingClientRect(); if (r && (y === null || e.clientY > r.top + r.height / 2)) { const low = e.clientY > r.top + r.height / 2; held.at = low ? pos + n.nodeSize : pos; y = low ? r.bottom : r.top } })
    if (y !== null) setLine(y - wrap.getBoundingClientRect().top)
  }
  const drop = (e) => {
    if (!held) return; e.preventDefault(); e.stopPropagation(); const { from, to, at } = held; held = null; setLine(null); setGrip(null); if (at === null || (at >= from && at <= to)) return
    const node = view.state.doc.nodeAt(from), tr = view.state.tr.delete(from, to), p2 = tr.mapping.map(at); view.dispatch(tr.insert(p2, node).setSelection(NodeSelection.create(tr.doc, p2))); view.focus()
  }

  onMount(() => {
    view = createEditor(host, { blocks: p.x.blocks, hint: p.x.type === 'goal' ? '왜 하고 싶은지, 그때의 느낌을 적어보세요' : '자유롭게 적어보세요. / 로 블록, @ 로 연결', mention: mentionView, onKey: key, onState: look, onImages: images, onBlocks: (b) => { last = b; p.onBlocks(b) } })
    if (p.focus) { let end = null; view.state.doc.forEach((n, pos, i) => { if (n.isTextblock && (p.focus === true ? i === 0 : n.attrs.id === p.focus)) end = pos + n.nodeSize - 1 }); if (end !== null) { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end))); view.focus(); requestAnimationFrame(() => view.dispatch(view.state.tr.scrollIntoView())) } }
    const again = () => { if (menu() || bar()) look() }, blur = () => setTimeout(() => { if (!wrap.contains(document.activeElement)) { setMenu(null); setBar(null); setAsk(null) } })
    addEventListener('scroll', again, true); wrap.addEventListener('dragover', over, true); wrap.addEventListener('drop', drop, true); wrap.addEventListener('focusout', blur)
    onCleanup(() => { removeEventListener('scroll', again, true); view.destroy() })
  })
  createEffect(on(() => p.x.blocks, (b) => { if (b === last) return; last = b; patch(view, b) }, { defer: true }))
  const keepFocus = (e) => e.target.tagName !== 'INPUT' && e.preventDefault()
  return <div class="write" ref={wrap} onPointerMove={hover} onPointerLeave={(e) => held || e.buttons || setGrip(null)}><div ref={host} />
    <Show when={grip()}><button class="grip" tabindex="-1" aria-label="블록 옮기기" title="끌어서 옮기기" draggable="true" style={{ top: grip().top + 'px' }} onClick={hold} onDragStart={drag} onDragEnd={() => { held = null; setLine(null); setGrip(null) }}><I d={ic.grip} /></button></Show>
    <Show when={line() !== null}><i class="dropline at" style={{ top: line() - 1 + 'px' }} /></Show>
    <Show when={menu() && choices().length}><div class="pop slash" role="listbox" aria-label={menu().kind === '/' ? '블록' : '연결할 항목'} style={place(menu().box, 300, true)} onMouseDown={keepFocus}><div class="opts"><For each={choices()}>{(c, i) => <button role="option" id={'pick-' + i()} aria-selected={hi() === i()} onPointerMove={() => setHi(i())} onClick={() => choose(c)}><Show when={c.id}><Mark x={find(c.id)} /></Show><span>{c.t}</span><small>{c.d}</small></button>}</For></div></div></Show>
    <Show when={bar() && !menu()}><div class="tool" role="toolbar" aria-label="글 도구" style={place(bar().box, 52, matchMedia('(pointer:coarse)').matches)} onMouseDown={keepFocus}>
      <Show when={ask()} fallback={<>
        <Show when={bar().kind === 'text'}><For each={MARKS}>{([k, t, g]) => <button aria-label={t} title={t} aria-pressed={!!bar().on[k]} onClick={() => run(toggleMark(M[k]))}>{g()}</button>}</For><button aria-label="링크" title="링크" aria-pressed={!!bar().on.link} onClick={() => { let href = ''; const s = view.state.selection; view.state.doc.nodesBetween(s.from, s.to, (n) => { href ||= n.marks.find((m) => m.type === M.link)?.attrs.href ?? '' }); setAsk({ kind: 'link', v: href, t: '주소 붙여넣기' }) }}><I d={ic.link} /></button></Show>
        <Show when={bar().kind === 'table'}><For each={CELLS}>{([t, f]) => <button class="wide" onClick={() => run(f)}>{t}</button>}</For></Show>
        <Show when={bar().kind === 'image'}><button class="wide" onClick={() => setAsk({ kind: 'caption', v: view.state.selection.node.attrs.caption, t: '사진 설명' })}>설명</button><button class="wide" onClick={() => run((s, d) => { d(s.tr.deleteSelection()); return true })}>삭제</button></Show></>}>
        <form onSubmit={(e) => { e.preventDefault(); answer(e.target.elements.v.value) }}><input ref={(el) => setTimeout(() => el.focus())} name="v" class="ds-input" aria-label={ask().t} placeholder={ask().t} value={ask().v} autocomplete="off" onKeyDown={(e) => { if (e.key === 'Escape') { setAsk(null); view.focus() } }} /><button class="wide">적용</button></form></Show></div></Show>
    <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; images(f) }} /></div>
}
