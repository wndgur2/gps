import { createSignal, createMemo, For, Show, Switch, Match } from 'solid-js'
import { items, find, related, graph, create, update, name, TYPES, STATUS, DAYS, iso, shortDate, isOn, dayText } from './store'
import { I, ic, IconBtn, Mark, Links, StatusSel, TypeSel, DateIn, Seg, use } from './ui'

const saved = () => { try { return JSON.parse(localStorage.dbView) } catch { return {} } }
const VIEWS = { table: '표', board: '보드', calendar: '캘린더' }, COLS = { title: '이름', type: '유형', status: '상태', date: '날짜' }, EMPTY = { type: '', status: '', goal: '' }
const rank = (o, k) => Object.keys(o).indexOf(k)

export default function Db(p) {
  const [v, set] = createSignal({ view: 'table', ...EMPTY, sort: '', asc: true, ...saved() }), [q, setQ] = createSignal('')
  const put = (o) => { set({ ...v(), ...o }); localStorage.dbView = JSON.stringify(v()) }
  const goals = createMemo(() => items().filter((x) => x.type === 'goal').map((x) => x.id)), goal = () => goals().includes(v().goal) ? v().goal : ''
  // 이름은 검색하거나 이름순일 때만 읽는다. 그래야 이름을 고칠 때 목록을 다시 만들지 않는다.
  const list = createMemo(() => {
    const o = v(), g = goal(), near = g && graph().linked.get(g), s = q().trim().toLowerCase()
    const r = items().filter((x) => (!o.type || x.type === o.type) && (!o.status || x.status === o.status) && (!near || near.has(x.id) || x.id === g) && (!s || name(find(x.id)).toLowerCase().includes(s)))
    if (o.sort) { const t = o.sort === 'title' && new Map(r.map((x) => [x.id, name(find(x.id))])); r.sort((a, b) => { if (o.sort === 'date' && !a.date !== !b.date) return a.date ? -1 : 1; const c = t ? t.get(a.id).localeCompare(t.get(b.id), 'ko') : o.sort === 'date' ? (a.date ?? '').localeCompare(b.date ?? '') : rank(o.sort === 'type' ? TYPES : STATUS, a[o.sort]) - rank(o.sort === 'type' ? TYPES : STATUS, b[o.sort]); return o.asc ? c : -c }) }
    return r
  })
  const add = (o = {}) => create({ type: v().type || 'plan', status: v().status || 'todo', links: goal() ? [goal()] : [], ...o })
  const Filter = (f) => <select class="ds-select" aria-label={f.label} onChange={(e) => put({ [f.k]: e.target.value })}><option value="" selected={!f.value}>{f.all}</option>{f.children}</select>
  const Opts = (f) => <For each={Object.entries(f.of)}>{([k, t]) => <option value={k} selected={v()[f.k] === k}>{t}</option>}</For>
  return <div class="page"><header><h1 class="ds-h1">데이터베이스</h1><button class="ds-btn ds-btn--primary" onClick={() => p.go(add().id)}><I d={ic.plus} />새 항목</button></header>
    <div class="tools"><Seg label="보기" opts={VIEWS} value={v().view} pick={(view) => put({ view })} />
      <span class="ds-input-icon"><I d={ic.search} /><input class="ds-input" type="search" aria-label="이름 검색" placeholder="검색" value={q()} onInput={(e) => setQ(e.target.value)} /></span>
      <Filter k="type" label="유형 거르기" all="모든 유형" value={v().type}><Opts k="type" of={TYPES} /></Filter><Filter k="status" label="상태 거르기" all="모든 상태" value={v().status}><Opts k="status" of={STATUS} /></Filter>
      <Filter k="goal" label="목표 거르기" all="모든 목표" value={goal()}><For each={goals()}>{(g) => <option value={g} selected={goal() === g}>{name(find(g))}</option>}</For></Filter>
      <Show when={v().type || v().status || goal() || q()}><button class="btn" onClick={() => { put(EMPTY); setQ('') }}>조건 지우기</button></Show></div>
    <Switch><Match when={v().view === 'table'}><Table list={list()} v={v()} put={put} go={p.go} add={add} /></Match><Match when={v().view === 'board'}><Board list={list()} go={p.go} add={add} /></Match><Match when={v().view === 'calendar'}><Calendar list={list()} go={p.go} add={add} /></Match></Switch></div>
}

function Row(p) {
  const x = use(p.id)
  return <tr><td class="nm"><Mark x={x()} /><input id={'t-' + p.id} aria-label="이름" placeholder="제목 없음" value={x().title} onInput={(e) => update(p.id, { title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) p.addRow() }} /><IconBtn label={`${name(x())} 열기`} d={ic.open} onClick={() => p.go(p.id)} /></td><td><TypeSel x={x()} /></td><td><StatusSel x={x()} /></td><td><DateIn x={x()} /></td><td class="lk"><Links x={x()} max={2} /></td></tr>
}
function Table(p) {
  const [max, setMax] = createSignal(60), ids = createMemo(() => p.list.slice(0, max()).map((x) => x.id))
  const addRow = () => { const x = p.add(); setMax((m) => Math.max(m, p.list.length + 1)); setTimeout(() => document.getElementById('t-' + x.id)?.focus()) }
  const sort = (k) => p.put(p.v.sort !== k ? { sort: k, asc: true } : p.v.asc ? { asc: false } : { sort: '', asc: true })
  return <><div class="scroll"><table class="tb"><thead><tr><For each={Object.entries(COLS)}>{([k, t]) => <th aria-sort={p.v.sort === k ? (p.v.asc ? 'ascending' : 'descending') : undefined}><button onClick={() => sort(k)}>{t}{p.v.sort === k ? (p.v.asc ? ' ↑' : ' ↓') : ''}</button></th>}</For><th>연결</th></tr></thead>
    <tbody><For each={ids()}>{(id) => <Row id={id} go={p.go} addRow={addRow} />}</For></tbody></table></div>
    <Show when={!p.list.length}><p class="note">조건에 맞는 항목이 없어요.</p></Show>
    <Show when={p.list.length > max()}><button class="btn" onClick={() => setMax(max() + 200)}>{p.list.length - max()}개 더 보기</button></Show>
    <button class="btn add" onClick={addRow}><I d={ic.plus} />항목 추가</button></>
}

const Card = (p) => { const x = use(p.id); return <article draggable="true" onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move' }}><button class="ti" onClick={() => p.go(p.id)}><Mark x={x()} /><span>{name(x())}</span></button>
  <div class="meta"><Show when={x().type !== 'goal' && related(p.id, 'goal').length}><span>{related(p.id, 'goal').map((g) => name(find(g))).join(', ')}</span></Show><Show when={x().date}><span>{shortDate(x().date)}</span></Show><Show when={x().type === 'system' && x().days.length}><span>{dayText(x())}</span></Show></div><StatusSel x={x()} /></article> }
function Board(p) {
  const [over, setOver] = createSignal('')
  const drop = (e, s) => { e.preventDefault(); setOver(''); const id = e.dataTransfer.getData('text/plain'); if (p.list.some((x) => x.id === id)) update(id, { status: s }) }
  return <div class="board"><For each={Object.entries(STATUS)}>{([s, t]) => { const col = createMemo(() => p.list.filter((x) => x.status === s).map((x) => x.id)); return <section classList={{ over: over() === s }} onDragOver={(e) => { e.preventDefault(); setOver(s) }} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver('')} onDrop={(e) => drop(e, s)}>
    <h2><span class={`sel status-${s}`}>{t}</span> {col().length}</h2><For each={col().slice(0, 100)}>{(id) => <Card id={id} go={p.go} />}</For>
    <button class="btn" onClick={() => p.go(p.add({ status: s }).id)}><I d={ic.plus} />추가</button></section> }}</For></div>
}

function Calendar(p) {
  const now = new Date(), today = iso(now), [m, setM] = createSignal(new Date(now.getFullYear(), now.getMonth(), 1)), [sel, setSel] = createSignal(today), move = (k) => setM(new Date(m().getFullYear(), m().getMonth() + k, 1))
  const cells = createMemo(() => { const o = m(), n = Math.ceil((o.getDay() + new Date(o.getFullYear(), o.getMonth() + 1, 0).getDate()) / 7) * 7; return Array.from({ length: n }, (_, i) => { const c = new Date(o.getFullYear(), o.getMonth(), 1 - o.getDay() + i), on = p.list.filter((x) => isOn(x, c)).sort((a, b) => !!b.date - !!a.date); return { c, k: iso(c), out: c.getMonth() !== o.getMonth(), n: on.length, on: on.slice(0, 3).map((x) => x.id) } }) })
  const d = createMemo(() => { const [y, a, b] = sel().split('-').map(Number); return new Date(y, a - 1, b) }), list = createMemo(() => p.list.filter((x) => isOn(x, d())).map((x) => x.id))
  return <div class="cal"><div class="month"><h2>{m().getFullYear()}년 {m().getMonth() + 1}월</h2><IconBtn label="이전 달" d={ic.back} onClick={() => move(-1)} /><button class="btn" onClick={() => { setM(new Date(now.getFullYear(), now.getMonth(), 1)); setSel(today) }}>오늘</button><IconBtn label="다음 달" d={ic.next} onClick={() => move(1)} /></div>
    <div class="wd"><For each={DAYS}>{(t) => <span>{t}</span>}</For></div>
    <div class="grid"><For each={cells()}>{(c) => <button classList={{ out: c.out, today: c.k === today }} aria-pressed={c.k === sel()} aria-label={`${shortDate(c.k)}, ${c.n}개`} onClick={() => setSel(c.k)}><b>{c.c.getDate()}</b><For each={c.on}>{(i) => <span><Mark x={find(i)} /><em>{name(find(i))}</em></span>}</For><Show when={c.n > 3}><small>+{c.n - 3}</small></Show></button>}</For></div>
    <section class="agenda"><h2>{shortDate(sel())} {DAYS[d().getDay()]}요일</h2><For each={list()} fallback={<p class="note">이 날은 비어 있어요.</p>}>{(i) => { const x = use(i); return <button onClick={() => p.go(i)}><Mark x={x()} /><span>{name(x())}</span><small>{x().type === 'system' && x().date !== sel() ? '매주' : STATUS[x().status]}</small></button> }}</For><button class="btn" onClick={() => p.go(p.add({ date: sel() }).id)}><I d={ic.plus} />이 날에 추가</button></section></div>
}
