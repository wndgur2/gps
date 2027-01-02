import { createSignal, createEffect, createMemo, onMount, onCleanup, on, For, Show } from 'solid-js'
import { render } from 'solid-js/web'
import { NodeSelection, TextSelection } from 'prosemirror-state'
import { toggleMark } from 'prosemirror-commands'
import { undo, redo } from 'prosemirror-history'
import { addRowAfter, addColumnAfter, deleteRow, deleteColumn, deleteTable, isInTable, toggleHeaderRow, toggleHeaderColumn } from 'prosemirror-tables'
import { createEditor, patch, turn, insert, insertMany, newTable, newColumns, dress, range, tail, top, cut, copyBlocks, removeBlocks, move, indent } from './editor/view'
import { N, M, schema, toBlocks, nodesOf, isToggle } from './editor/schema'
import { addFile, find, name, josa, KINDS, create, update, items, remove, restore, rawOf, peek, iso, text } from './store'
import { each, fresh } from '../shared/blocks.js'
import { COLORS, VKINDS, SECTIONS, section } from '../shared/data.js'
import { Mark, I, ic, say, menu as openMenu, askText, pickIcon, pickPage, copyText, colorItems } from './ui'
import { nodeViews, embedUrl } from './Blocks'
import { makeDb } from './Db'

const Mention = (p) => <Show when={find(p.id)} fallback="삭제된 항목">{(x) => <><Mark x={x()} />{name(x())}</>}</Show>
const mentionView = (node) => { const dom = document.createElement('a'); dom.className = 'mention'; dom.dataset.mention = node.attrs.id; dom.href = '#' + node.attrs.id; dom.contentEditable = 'false'; const off = render(() => <Mention id={node.attrs.id} />, dom); return { dom, destroy: off, ignoreMutation: () => true } }
const gone = new Set(JSON.parse(localStorage.shut ?? '[]')), shut = { has: (i) => gone.has(i), flip: (i) => { gone.has(i) ? gone.delete(i) : gone.add(i); localStorage.shut = JSON.stringify([...gone].slice(-2000)) } }

const TURN = [['글', 'text p 문단', turn(N.paragraph), ic.text], ['제목 1', 'h1 heading', turn(N.heading, { level: 1 })], ['제목 2', 'h2 heading', turn(N.heading, { level: 2 })], ['제목 3', 'h3 heading', turn(N.heading, { level: 3 })], ['목록', 'bullet list 글머리', turn(N.bulletListItem)], ['번호 목록', 'number list 숫자', turn(N.numberedListItem)], ['할 일', 'todo check 체크', turn(N.checkListItem)], ['토글', 'toggle 접기', turn(N.toggleListItem)], ...[1, 2, 3].map((l) => [`토글 제목 ${l}`, 'toggle heading h' + l, turn(N.heading, { level: l, extra: { isToggleable: true } })]), ['인용', 'quote', turn(N.quote)], ['콜아웃', 'callout 강조 상자', turn(N.callout, { extra: { icon: '💡' } })], ['코드', 'code', turn(N.codeBlock)]]
const at1 = (type, extra) => insert(N[type].create(extra ? { extra } : null)), day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }
const SEC = [{ head: '모아 보기' }, ...Object.entries(SECTIONS).map(([k, s]) => [s.t, s.k + ' 모아 보기', 'sec:' + k])]
const BLOCKS = [{ head: '기본' }, ...TURN.slice(0, 8), ...TURN.slice(11), ['구분선', 'line divider hr', at1('divider')], ['표', 'table simple', (s, d) => insert(newTable())(s, d)], ['페이지', '새 페이지 page 하위', 'page'], ['페이지 연결', 'link to page', 'link'],
  { head: '미디어' }, ['이미지', 'image photo 사진', 'image'], ['동영상', 'video youtube', at1('video')], ['소리', 'audio 음악', at1('audio')], ['파일', 'file pdf 첨부', at1('file')], ['북마크', 'bookmark web', at1('bookmark')], ['끼워 넣기', 'embed youtube map figma 임베드 지도', at1('embed')],
  { head: '데이터베이스' }, ...['table', 'board', 'gallery', 'list', 'calendar', 'timeline', 'chart'].map((k) => [`데이터베이스 ${VKINDS[k]}`, 'database db ' + k, 'db:' + k]), ['연결된 데이터베이스', 'linked database view 보기', at1('database')],
  ...SEC,
  { head: '더 보기' }, ...TURN.slice(8, 11), ...[2, 3, 4, 5].map((n) => [`열 ${n}개`, 'columns ' + n + '단', (s, d) => insert(newColumns(n))(s, d)]), ['목차', 'table of contents toc', at1('toc')], ['경로', 'breadcrumb', at1('breadcrumb')], ['수식', 'math equation latex', at1('math')], ['글 속 수식', 'inline math equation', 'tex'], ['도표', 'mermaid diagram 다이어그램 순서도', turn(N.codeBlock, { language: 'mermaid' })], ['버튼', 'button', at1('button', { label: '새 버튼', actions: [] })], ['동기화 블록', 'synced block', 'sync'],
  ['날짜', 'date today 오늘', 'date'], ['알림', 'remind reminder', 'remind'], ['이모지', 'emoji', 'emoji'],
  { head: '색' }, ...Object.entries(COLORS).map(([k, t]) => [t, k + ' color 색 글자색', dress({ textColor: k, backgroundColor: null })]), ...Object.entries(COLORS).map(([k, t]) => [`${t} 배경`, k + ' background 색 배경색', dress({ backgroundColor: k, textColor: null })]), ['기본 색', 'default color 색', dress({ textColor: null, backgroundColor: null })],
  { head: '동작' }, ['블록 복제', 'duplicate copy', copyBlocks], ['블록 삭제', 'delete remove', removeBlocks], ['댓글', 'comment', 'comment'], ['다른 페이지로 옮기기', 'move to', 'moveTo']]
const MARKS = [['bold', '굵게', () => <b>B</b>], ['italic', '기울임', () => <i>I</i>], ['underline', '밑줄', () => <u>U</u>], ['strike', '취소선', () => <s>S</s>], ['code', '코드', () => <code>{'<>'}</code>]]
const CELLS = [['행 추가', addRowAfter], ['열 추가', addColumnAfter], ['제목 행', toggleHeaderRow], ['제목 열', toggleHeaderColumn], ['행 삭제', deleteRow], ['열 삭제', deleteColumn], ['표 삭제', deleteTable]]
// 글 속의 하위 페이지와 데이터베이스
const inner = (bs) => { const s = new Set(); each(bs, (b) => { const i = b.type === 'page' ? b.props?.id : b.type === 'database' ? b.props?.db : null; if (i) s.add(i) }); return s }
const when = (q) => { let m; if ((m = /^(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})$/.exec(q))) return `${m[1]}-${m[2].padStart(2, 0)}-${m[3].padStart(2, 0)}`; if ((m = /^(\d{1,2})월\s?(\d{1,2})일$/.exec(q) ?? /^(\d{1,2})\/(\d{1,2})$/.exec(q))) return `${new Date().getFullYear()}-${m[1].padStart(2, 0)}-${m[2].padStart(2, 0)}`; if ((m = /^(\d+)일 (뒤|후)$/.exec(q))) return day(+m[1]) }

export default function Doc(p) {
  let host, wrap, file, view, api, last = p.x.blocks, was = inner(p.x.blocks), closed = null, held = null
  const [menu, setMenu] = createSignal(null), [hi, setHi] = createSignal(0), [bar, setBar] = createSignal(null), [ask, setAsk] = createSignal(null), [grip, setGrip] = createSignal(null), [line, setLine] = createSignal(null), [live, setLive] = createSignal(false)
  const locked = () => !!(p.locked || p.x.locked), chain = p.chain ?? [], run = (cmd) => { cmd(view.state, view.dispatch, view); view.focus() }, caret = () => { const b = view.coordsAtPos(view.state.selection.from); return { left: b.left, right: b.left, top: b.top, bottom: b.bottom } }

  // '/' 블록 메뉴와 '@' 연결 메뉴
  const trigger = () => { const { $from, empty } = view.state.selection, n = $from.parent; if (!empty || !n.isTextblock || n.type === N.codeBlock) return null; const m = n.textBetween(0, $from.parentOffset, '\n', '\ufffc').match(/(?:^|[\s\ufffc])(\/|@|\[\[)([^/@\[\ufffc\n]{0,30})$/); return !m || (m[1] === '/' && /\s\s|^\s/.test(m[2])) ? null : { kind: m[1] === '/' ? '/' : '@', q: m[2], from: $from.pos - m[2].length - m[1].length, to: $from.pos } }
  const choices = createMemo(() => {
    const m = menu(); if (!m) return []; const q = m.q.trim().toLowerCase()
    if (m.kind === '/') { const cell = isInTable(view.state), l = (!q && p.x.id === 'home' ? [...SEC, ...BLOCKS.filter((b) => !SEC.includes(b))] : BLOCKS).filter((b) => b.head ? !q : (b[0] + ' ' + b[1]).toLowerCase().includes(q) && (!cell || ['tex', 'date', 'remind', 'emoji'].includes(b[2]))); return l.filter((b, i) => !b.head || (l[i + 1] && !l[i + 1].head)).map((b) => b.head ? b : { t: b[0], f: b[2] }) }
    const d = [['오늘', day(0)], ['내일', day(1)], ['어제', day(-1)], ['다음 주', day(7)]].filter(([t]) => q && t.startsWith(q)).map(([t, v]) => ({ t, v, d: v })), w = when(q); if (w) d.push({ t: w, v: w, d: '날짜' }); if (q && '알림'.startsWith(q)) d.push({ t: '알림', v: day(1) + 'T09:00', r: 0, d: '내일 아침 9시' })
    const hit = items().filter((y) => y.id !== p.x.id && name(find(y.id)).toLowerCase().includes(q)).slice(0, 12).map((y) => ({ id: y.id, t: name(find(y.id)), d: KINDS[y.type] }))
    return q && !/\s$/.test(m.q) ? [...d, ...hit, { fresh: m.q.trim(), t: `'${m.q.trim()}' 새로 만들기`, d: '하위 페이지로 추가' }] : [...d, ...hit]
  })
  const real = () => choices().filter((c) => !c.head)
  const choose = (c) => {
    const { from, to } = menu(), tr = view.state.tr; setMenu(null); api.born = Date.now()
    if (c.f) { view.dispatch(tr.delete(from, to)); return typeof c.f === 'string' ? special(c.f) : run(c.f) }
    view.dispatch(tr.replaceWith(from, to, [c.v ? N.date.create({ v: { s: c.v, ...(c.r !== undefined && { r: c.r }) } }) : N.mention.create({ id: c.id ?? create({ type: 'page', parent: home(), title: c.fresh }).id }), schema.text(' ')])); view.focus()
  }
  const put = (node) => { view.dispatch(view.state.tr.replaceSelectionWith(node, false).insertText(' ')); view.focus() }
  // 홈에서 만든 것은 맨 위에 둔다. 홈에서 블록을 빼도 지워지지 않는다.
  const home = () => p.x.sync || p.x.id === 'home' ? null : p.x.id
  function special(k) {
    if (k === 'image') return file.click(); if (k === 'page') { const c = create({ type: 'page', parent: home() }); run(at1('page', { id: c.id })); return p.go(c.id) }
    if (k === 'link') return pickPage(caret(), (id) => run(at1('page', { id })), { make: (title) => run(at1('page', { id: create({ type: 'page', parent: home(), title }).id })) })
    if (k.startsWith('sec:')) { const b = section(k.slice(4)); return run(at1(b.type, b.props)) }
    if (k.startsWith('db:')) return run(at1('database', { db: makeDb(k.slice(3), { parent: home() }).id })); if (k === 'sync') return run(at1('synced', { id: create({ type: 'page', sync: true }).id }))
    if (k === 'date' || k === 'remind') return put(N.date.create({ v: k === 'date' ? { s: day(0) } : { s: day(1) + 'T09:00', r: 0 } })); if (k === 'emoji') return pickIcon(caret(), (e) => { if (e && !/^(data|\/)/.test(e)) view.dispatch(view.state.tr.insertText(e)); view.focus() })
    if (k === 'tex') return askText(caret(), { label: '수식(LaTeX)' }, (tex) => tex && put(N.texmath.create({ tex }))); if (k === 'comment') return comment(); if (k === 'moveTo') return moveTo(caret())
  }
  const key = (e) => {
    const list = real(); if (!menu() || !list.length) return false
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { setHi((hi() + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length); wrap.querySelector('#pick-' + hi())?.scrollIntoView({ block: 'nearest' }); return true }
    if ((e.key === 'Enter' && !e.isComposing) || e.key === 'Tab') { choose(list[hi()] ?? list[0]); return true }
    if (e.key === 'Escape') { closed = menu().from; setMenu(null); return true }
    return false
  }
  // 고른 글자나 표 위에 뜨는 도구
  const look = (_v, tr) => {
    const t = locked() ? null : trigger(); if (!t) closed = null
    if (t && t.from !== closed && (menu() || (tr?.docChanged && !tr.getMeta('remote')))) { if (menu()?.q !== t.q) setHi(0); setMenu({ ...t, box: view.coordsAtPos(t.from) }) } else if (menu()) setMenu(null)
    if (grip() && !held && tr?.docChanged) queueMicrotask(() => grip() && !view.isDestroyed && near(grip().el.isConnected ? grip().el : document.elementFromPoint(...spot)))
    const { selection: s } = view.state, pic = s instanceof NodeSelection && s.node.type === N.image, cell = isInTable(view.state), txt = !s.empty && s instanceof TextSelection && s.$from.parent.type !== N.codeBlock
    if (locked() || (!view.hasFocus() && !ask())) return bar() && setBar(null)
    if (!pic && !cell && !txt) { if (bar()) setBar(null); if (ask()) setAsk(null); return }
    const a = view.coordsAtPos(s.from), b = view.coordsAtPos(s.to), frame = cell && !txt ? view.domAtPos(s.from).node : null, tb = (frame?.nodeType === 1 ? frame : frame?.parentElement)?.closest('table')?.getBoundingClientRect()
    setBar({ kind: pic ? 'image' : txt ? 'text' : 'table', cell, box: tb ? { left: tb.left, top: tb.top, bottom: tb.bottom } : { left: a.left, top: a.top, bottom: b.bottom }, on: txt ? Object.fromEntries(Object.keys(M).map((k) => [k, view.state.doc.rangeHasMark(s.from, s.to, M[k])])) : {} })
  }
  const place = (box, h, below, w = 300) => { const up = below ? box.bottom + h + 12 > innerHeight && box.top > innerHeight - box.bottom : box.top - h - 8 > 56; return { left: Math.max(8, Math.min(box.left, document.documentElement.clientWidth - w)) + 'px', ...(up ? { bottom: innerHeight - box.top + 6 + 'px' } : { top: box.bottom + 6 + 'px' }) } }
  const answer = (v) => {
    const { selection: s, tr } = view.state, kind = ask().kind; v = v.trim(); setAsk(null)
    if (kind === 'caption') view.dispatch(tr.setNodeAttribute(s.from, 'caption', v)); else { tr.removeMark(s.from, s.to, M.link); if (v) tr.addMark(s.from, s.to, M.link.create({ href: /^(https?:|mailto:)/i.test(v) ? v : 'https://' + v })); view.dispatch(tr) }
    view.focus()
  }
  const link = () => { let href = ''; const s = view.state.selection; view.state.doc.nodesBetween(s.from, s.to, (n) => { href ||= n.marks.find((m) => m.type === M.link)?.attrs.href ?? '' }); setAsk({ kind: 'link', v: href, t: '주소 붙여넣기' }); look() }
  const markColor = (k, color) => { const s = view.state.selection, tr = view.state.tr.removeMark(s.from, s.to, M[k]); if (color) tr.addMark(s.from, s.to, M[k].create({ color })); view.dispatch(tr); view.focus() }
  const files = async (l, pos) => { if (pos !== undefined) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos)))); for (const f of l) try { const r = await addFile(f); if (view.isDestroyed) return; run(r.kind === 'image' ? insert(N.image.create({ url: r.url })) : at1(r.kind, { url: r.url, name: r.name, size: r.size })) } catch (e) { say(e.message) } }
  const paste = (t) => {
    const one = t.trim(), s = view.state.selection
    if (/^https?:\/\/\S+$/.test(one)) {
      const href = one, tr = view.state.tr; if (!s.empty) { view.dispatch(tr.addMark(s.from, s.to, M.link.create({ href }))); return true }
      const from = s.from, solo = !s.$from.parent.content.size && !isInTable(view.state); view.dispatch(tr.replaceWith(from, from, schema.text(href, [M.link.create({ href })])).removeStoredMark(M.link)); if (!solo) return true
      const as = (type) => () => { view.dispatch(view.state.tr.delete(from, from + href.length)); run(at1(type, { url: href })) }, back = view.dom
      openMenu(caret(), [{ t: '링크로 두기', icon: ic.link, f: () => view.focus() }, { t: '북마크', icon: ic.page, f: as('bookmark') }, ...(embedUrl(href) ? [{ t: '끼워 넣기', icon: ic.open, f: as('embed') }] : [])], { label: '붙여넣은 링크', back }); return true
    }
    if (!/\n/.test(one) && !/^(#{1,3} |[-*] \S|\d+\. |> |\[[ x]?\] )/.test(one)) return false
    if (!/^(#{1,3} |[-*+] \S|\d+\. |> |```|\|.+\||\[[ x]?\] )/m.test(t)) return false
    import('../shared/md.js').then(({ fromMd }) => { const b = fromMd(t); if (!view.isDestroyed && b.length) run(insertMany(nodesOf(fresh(b)))) }); return true
  }

  // 고른 블록으로 하는 일
  const blocksIn = (r) => toBlocks(N.doc.create(null, view.state.doc.slice(r.from, r.to).content)), cutOut = (r, node) => { const tr = node ? view.state.tr.replaceWith(r.from, r.to, node) : cut(view.state.tr, r.from, r.to); view.dispatch(tr) }
  const comment = () => { const t = top(view.state); if (t) p.onComment?.({ block: t.node.attrs.id, quote: t.node.textContent.slice(0, 200) }) }
  const moveTo = (at) => { const r = range(view.state), l = r && blocksIn(r); if (l) pickPage(at, (id) => { for (const i of inner(l)) if (peek(i)?.parent === p.x.id) update(i, { parent: id === 'home' ? null : id }); update(id, { blocks: [...peek(id).blocks ?? [], ...l] }); cutOut(r); say(`${josa(name(peek(id)), '으로', '로')} 옮겼어요`) }, { not: new Set([p.x.id, ...inner(l)]), only: (y) => y.type !== 'db', also: ['home'] }) }
  const toPage = () => { const r = range(view.state), [b] = blocksIn(r), kids = b.children ?? [], c = create({ type: 'page', parent: home(), title: text(b), blocks: kids }); for (const i of inner(kids)) if (peek(i)?.parent === p.x.id) update(i, { parent: c.id }); cutOut(r, N.page.create({ id: b.id, indent: r.list[0].node.attrs.indent, extra: { id: c.id } })) }
  const toSync = () => { const r = range(view.state), blocks = blocksIn(r), c = create({ type: 'page', sync: true, blocks }); cutOut(r, N.synced.create({ extra: { id: c.id } })) }
  const blockMenu = (at) => {
    const t = top(view.state); if (!t || locked()) return; const n = t.node, e = n.attrs.extra ?? {}, tb = n.isTextblock, go = (f) => () => run(f)
    openMenu(at, [tb && { t: '바꾸기', icon: ic.swap, sub: [...TURN.map(([t1, k, f]) => ({ t: t1, k, f: go(f) })), { t: '페이지', f: toPage }] }, n.type !== N.columnList && !['image', 'divider', 'table', 'database', 'pages', 'synced', 'video', 'embed'].includes(n.type.name) && { t: '색', icon: ic.color, sub: [{ head: '글자' }, ...colorItems(e.textColor, (c) => run(dress({ textColor: c }))), { head: '배경' }, ...colorItems(e.backgroundColor, (c) => run(dress({ backgroundColor: c })), true)] },
      n.type === N.image && { t: '크기', icon: ic.wide, sub: [[25, '작게'], [50, '절반'], [75, '크게'], [null, '가득']].map(([w, t1]) => ({ t: t1, on: (e.width ?? null) === w, f: go(dress({ width: w })) })) }, n.type === N.heading && { t: '접을 수 있게', icon: ic.down, on: isToggle(n), f: go(dress({ isToggleable: isToggle(n) ? null : true })) }, '-',
      { t: '복제', icon: ic.copy, hint: '⌘D', f: go(copyBlocks) }, { t: '위로', icon: ic.up, f: go(move(-1)) }, { t: '아래로', icon: ic.down, f: go(move(1)) }, !p.x.sync && { t: '블록 링크 복사', icon: ic.link, f: () => copyText(`${location.origin}/#${p.x.id}/${n.attrs.id}`) }, p.onComment && { t: '댓글', icon: ic.say, f: comment }, { t: '다른 페이지로 옮기기', icon: ic.move, f: () => setTimeout(() => moveTo(at)) }, !p.x.sync && n.type !== N.synced && n.type !== N.columnList && { t: '동기화 블록으로 만들기', icon: ic.clock, f: toSync }, '-', { t: '삭제', icon: ic.trash, danger: true, f: go(removeBlocks) }], { label: '블록', find: false })
  }

  // 블록 왼쪽의 손잡이. 열 안의 블록도 찾는다.
  let spot = null; const holderEl = (el) => el === view.dom || (el?.dataset?.t === 'column' && el.parentElement?.parentElement === view.dom)
  const near = (el) => { while (el && el !== view.dom && !holderEl(el.parentElement)) el = el.parentElement; if (!el || el === view.dom || el.dataset.t === 'columnList' || locked()) return setGrip(null); const a = el.getBoundingClientRect(), b = wrap.getBoundingClientRect(), pad = parseFloat(getComputedStyle(el).paddingTop); setGrip({ el, top: a.top - b.top + (pad > 12 ? pad - 4 : Math.min(4, a.height / 2)), left: a.left - b.left - 32 }) }
  const hover = (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; spot = [e.clientX, e.clientY]; if (view.dom.contains(e.target) && e.target !== view.dom && !(grip()?.el.contains(e.target))) near(e.target) }
  const spotOf = (el) => { const sum = (h, i) => { let s = 0; for (let k = 0; k < i; k++) s += h.child(k).nodeSize; return s }, idx = (x) => [...x.parentElement.children].indexOf(x), i = idx(el), doc = view.state.doc; if (el.parentElement === view.dom) return i < doc.childCount ? { holder: doc, i, pos: sum(doc, i), n: doc.child(i) } : null; const c = idx(el.parentElement), k = idx(el.parentElement.parentElement), list = doc.child(k), col = list.child(c); return { holder: col, i, pos: sum(doc, k) + 1 + sum(list, c) + 1 + sum(col, i), n: col.child(i), list: sum(doc, k) } }
  const hold = () => { const s = spotOf(grip().el); if (!s) return null; view.focus(); view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, s.pos))); return s }
  const drag = (e) => { const s = grip() && hold(); if (!s) return e.preventDefault(); held = { from: s.pos, to: s.pos + tail(s.holder, s.i).size, deep: s.n.attrs.indent, at: null }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', grip().el.textContent); e.dataTransfer.setDragImage(grip().el, 0, 0) }
  // 놓을 자리는 마우스가 문단의 위쪽 절반인지 아래쪽 절반인지로 정한다. 오른쪽 끝에 놓으면 열이 생긴다.
  const over = (e) => {
    if (!held) return; e.preventDefault(); e.stopPropagation(); const w = wrap.getBoundingClientRect(), y = e.clientY, x = e.clientX; let box = view.dom
    for (const l of view.dom.children) if (l.dataset.t === 'columnList') { const r = l.getBoundingClientRect(); if (y > r.top + 4 && y < r.bottom - 4) box = [...l.children].findLast((c) => x >= c.getBoundingClientRect().left) ?? l.firstElementChild }
    let best = null; for (const el of box.children) { if (el.classList.contains('hid')) continue; const r = el.getBoundingClientRect(); if (!best || y > r.top + r.height / 2) best = { el, r, low: y > r.top + r.height / 2 } } if (!best) return
    const s = spotOf(best.el); if (!s) return; held.at = best.low ? s.pos + (shut.has(s.n.attrs.id) ? tail(s.holder, s.i).size : s.n.nodeSize) : s.pos; held.indent = s.n.type === N.columnList ? 0 : s.n.attrs.indent; held.side = null
    const inside = y > best.r.top && y < best.r.bottom; if (box === view.dom && inside && x > w.right - 60 && s.n.type !== N.columnList && !s.n.attrs.indent && view.state.doc.nodeAt(held.from).type !== N.columnList && !(s.pos >= held.from && s.pos < held.to)) { held.side = { pos: s.pos, size: tail(s.holder, s.i).size }; return setLine({ left: w.width - 2 + 'px', top: best.r.top - w.top + 'px', width: '3px', height: best.r.height + 'px' }) }
    const b = box.getBoundingClientRect(); setLine({ left: b.left - w.left + 'px', width: b.width + 'px', top: (best.low ? best.r.bottom : best.r.top) - w.top - 1 + 'px', height: '3px' })
  }
  const drop = (e) => {
    if (!held) return; e.preventDefault(); e.stopPropagation(); const { from, to, at, deep, indent: d, side } = held; held = null; setLine(null); setGrip(null); if (at === null || (!side && at >= from && at <= to)) return
    const shift = (n, by) => 'indent' in n.attrs ? n.type.create({ ...n.attrs, indent: Math.max(0, n.attrs.indent + by) }, n.content, n.marks) : n, all = (a, b, by) => view.state.doc.slice(a, b).content.content.map((n) => shift(n, by)), mine = all(from, to, (side ? 0 : d) - deep), tr = view.state.tr
    if (side) { const left = all(side.pos, side.pos + side.size, 0); cut(tr, from, to); const q = tr.mapping.map(side.pos); tr.replaceWith(q, q + side.size, N.columnList.create(null, [N.column.create(null, left), N.column.create(null, mine)])) }
    else { if (mine.some((n) => n.type === N.columnList) && view.state.doc.resolve(at).parent.type === N.column) return say('열 안에는 열을 넣을 수 없어요'); cut(tr, from, to); const q = tr.mapping.map(at, at <= from ? -1 : 1); tr.insert(q, mine); tr.setSelection(NodeSelection.create(tr.doc, q)) }
    view.dispatch(tr); view.focus()
  }

  // 글에서 하위 페이지를 지우면 휴지통으로, 되돌리거나 붙이면 다시 살린다
  const changed = (b) => { last = b; const now = inner(b); for (const i of was) if (!now.has(i) && peek(i)?.parent === p.x.id) remove([i]); for (const i of now) if (!was.has(i)) { const x = rawOf(i); if (x?.deletedAt && !x.purged && x.parent === p.x.id) restore([i]) } was = now; p.onBlocks(b) }
  const jump = (id, flash = true) => { let at = null; view.state.doc.descendants((n, pos) => { if (n.attrs.id === id) at = pos; return at === null && (!n.isTextblock) }); if (at === null) return; const el = view.nodeDOM(at); el?.scrollIntoView?.({ block: 'center', behavior: flash ? 'smooth' : 'auto' }); if (flash) el?.animate?.([{ background: 'var(--ds-accent-soft)' }, { background: 'transparent' }], 1600) }
  // 맨 끝에 블록 메뉴를 연다
  const add = () => { const { doc, tr } = view.state, l = doc.lastChild, free = l.type === N.paragraph && !l.content.size && !l.attrs.indent; if (!free) tr.insert(doc.content.size, N.paragraph.create()); view.dispatch(tr.setSelection(TextSelection.atEnd(tr.doc))); view.focus(); view.dispatch(view.state.tr.insertText('/').scrollIntoView()) }
  const menuOf = (id, at) => { let pos = null; view.state.doc.descendants((n, q) => { if (n.attrs.id === id) pos = q; return pos === null && !n.isTextblock }); if (pos === null) return; view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos))); blockMenu(at) }
  const said = createMemo(() => { const m = new Map(); for (const c of p.x.comments ?? []) if (c.block && !c.done) m.set(c.block, (m.get(c.block) ?? 0) + 1); return m })
  onMount(() => {
    api = { item: () => p.x, go: p.go, chain, Doc, locked, jump, menu: menuOf, born: 0, copySync: (id) => { const b = `<div data-t="synced" data-x='${JSON.stringify({ id })}'></div>`; navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([b], { type: 'text/html' }), 'text/plain': new Blob(['동기화 블록'], { type: 'text/plain' }) })]).then(() => say('복사했어요. 다른 페이지에 붙여 넣으세요'), () => say('복사하지 못했어요')) } }
    view = createEditor(host, { blocks: p.x.blocks, hint: p.hint ?? (p.x.type === 'goal' ? '왜 하고 싶은지, 그때의 느낌을 적어보세요' : '자유롭게 적어보세요. / 로 블록, @ 로 연결'), views: { mention: mentionView, ...nodeViews(api) }, onKey: key, onState: look, onFiles: files, onPaste: paste, onLink: link, onMenu: () => blockMenu(caret()), onIcon: (at, f) => pickIcon(at, f), onBlocks: changed, shut, marked: said, editable: () => !locked() }); p.ref?.({ jump, view, add })
    if (p.focus) { let end = null; view.state.doc.descendants((n, pos) => { if (n.isTextblock && end === null && (p.focus === true || n.attrs.id === p.focus)) end = pos + n.nodeSize - 1; return !n.isTextblock }); if (end !== null) { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end))); view.focus(); requestAnimationFrame(() => view.isDestroyed || view.dispatch(view.state.tr.scrollIntoView())) } else if (p.focus !== true) requestAnimationFrame(() => jump(p.focus)) }
    const again = () => { if (menu() || bar()) look() }, blur = () => setTimeout(() => { if (!wrap.contains(document.activeElement)) { setMenu(null); setBar(null); setAsk(null); setLive(false) } }), focus = (e) => { if (e.target !== view.dom) return; setLive(true); /* 입력칸이 있던 팝업이 사라지며 들어오면 커서 자리가 비어 글자가 안 써진다 */ setTimeout(() => !view.isDestroyed && view.hasFocus() && !getSelection().rangeCount && view.focus(), 30) }
    addEventListener('scroll', again, true); wrap.addEventListener('dragover', over, true); wrap.addEventListener('drop', drop, true); wrap.addEventListener('focusout', blur); wrap.addEventListener('focusin', focus)
    onCleanup(() => { removeEventListener('scroll', again, true); view.destroy() })
  })
  createEffect(on(() => p.x.blocks, (b) => { if (b === last) return; last = b; was = inner(b); patch(view, b) }, { defer: true }))
  createEffect(on([said, locked], () => view && !view.isDestroyed && view.dispatch(view.state.tr.setMeta('said', 1)), { defer: true }))
  const keepFocus = (e) => e.target.tagName !== 'INPUT' && e.preventDefault(), coarse = matchMedia('(pointer:coarse)').matches
  return <div class="write" classList={{ locked: locked() }} ref={wrap} onPointerMove={hover} onPointerLeave={(e) => held || e.buttons || setGrip(null)}><div ref={host} />
    <Show when={grip()}><button class="grip" tabindex="-1" aria-label="블록 메뉴" title="끌어서 옮기고, 눌러서 메뉴 열기" draggable="true" style={{ top: grip().top + 'px', left: grip().left + 'px' }} onClick={(e) => { const at = e.currentTarget.getBoundingClientRect(); if (hold()) blockMenu({ left: at.left, right: at.right, top: at.top, bottom: at.bottom }) }} onDragStart={drag} onDragEnd={() => { held = null; setLine(null); setGrip(null) }}><I d={ic.grip} /></button></Show>
    <Show when={line()}><i class="dropline at" style={line()} /></Show>
    <Show when={menu() && choices().length}><div class="pop slash" role="listbox" aria-label={menu().kind === '/' ? '블록' : '연결할 항목'} style={place(menu().box, 300, true)} onMouseDown={keepFocus}><div class="opts"><For each={choices()}>{(c) => { if (c.head) return <h3>{c.head}</h3>; const i = real().indexOf(c); return <button role="option" id={'pick-' + i} aria-selected={hi() === i} onPointerMove={() => setHi(i)} onClick={() => choose(c)}><Show when={c.id}><Mark x={find(c.id)} /></Show><span>{c.t}</span><small>{c.d}</small></button> }}</For></div></div></Show>
    <Show when={bar() && !menu()}><div class="tool" role="toolbar" aria-label="글 도구" style={place(bar().box, coarse ? 108 : 52, coarse, 460)} onMouseDown={keepFocus}>
      <Show when={ask()} fallback={<>
        <Show when={bar().kind === 'text'}><button class="wide" aria-label="바꾸기" onClick={(e) => openMenu(e.currentTarget, TURN.map(([t, k, f]) => ({ t, k, f: () => run(f) })), { find: false })}>바꾸기</button><For each={MARKS}>{([k, t, g]) => <button aria-label={t} title={t} aria-pressed={!!bar().on[k]} onClick={() => run(toggleMark(M[k]))}>{g()}</button>}</For><button aria-label="링크" title="링크" aria-pressed={!!bar().on.link} onClick={link}><I d={ic.link} /></button>
          <button aria-label="색" title="색" aria-pressed={!!(bar().on.textColor || bar().on.backgroundColor)} onClick={(e) => openMenu(e.currentTarget, [{ head: '글자' }, ...colorItems(null, (c) => markColor('textColor', c)), { head: '배경' }, ...colorItems(null, (c) => markColor('backgroundColor', c), true)], { label: '색', find: false })}><span class="ca">가</span></button><button aria-label="수식으로" title="수식으로" onClick={() => { const s = view.state.selection, tex = view.state.doc.textBetween(s.from, s.to); view.dispatch(view.state.tr.replaceWith(s.from, s.to, N.texmath.create({ tex }))); view.focus() }}>√x</button><Show when={p.onComment}><button aria-label="댓글" title="댓글" onClick={comment}><I d={ic.say} /></button></Show></Show>
        <Show when={bar().kind === 'table'}><For each={CELLS}>{([t, f]) => <button class="wide" onClick={() => run(f)}>{t}</button>}</For></Show>
        <Show when={bar().kind === 'image'}><button class="wide" onClick={() => setAsk({ kind: 'caption', v: view.state.selection.node.attrs.caption, t: '사진 설명' })}>설명</button><a class="wide" href={view.state.selection.node?.attrs.url} target="_blank" rel="noopener">크게 보기</a><button class="wide" onClick={() => run(removeBlocks)}>삭제</button></Show></>}>
        <form onSubmit={(e) => { e.preventDefault(); answer(e.target.elements.v.value) }}><input ref={(el) => setTimeout(() => el.focus())} name="v" class="ds-input" aria-label={ask().t} placeholder={ask().t} value={ask().v} autocomplete="off" onKeyDown={(e) => { if (e.key === 'Escape') { setAsk(null); view.focus() } }} /><button class="wide">적용</button></form></Show></div></Show>
    <Show when={coarse && live() && !locked() && !ask()}><div class="mtool" role="toolbar" aria-label="블록 도구" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}><For each={[['블록 추가', ic.plus, () => { const s = view.state.selection, pre = s.$from.parentOffset && !/\s$/.test(s.$from.parent.textBetween(0, s.$from.parentOffset, '', ' ')) ? ' /' : '/'; view.dispatch(view.state.tr.insertText(pre)) }], ['사진이나 파일', ic.image, () => file.click()], ['내어쓰기', ic.back, () => run(indent(-1))], ['들여쓰기', ic.next, () => run(indent(1))], ['위로', ic.up, () => run(move(-1))], ['아래로', ic.down, () => run(move(1))], ['되돌리기', ic.undo, () => run(undo)], ['다시 실행', ic.redo, () => run(redo)], ['블록 메뉴', ic.more, () => blockMenu(caret())]]}>{([t, d, f]) => <button aria-label={t} onClick={f}><I d={d} /></button>}</For></div></Show>
    <input ref={file} type="file" multiple hidden accept={coarse ? undefined : 'image/*'} onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; files(f) }} /></div>
}
