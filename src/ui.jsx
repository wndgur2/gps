import { createSignal, createMemo, createUniqueId, onMount, onCleanup, For, Show } from 'solid-js'
import { Portal } from 'solid-js/web'
import { TYPES, STATUS, DAYS, find, items, related, toggleLink, update, name } from './store'

// 이끼 아이콘. 없는 것은 같은 굵기와 격자로 그렸다.
export const ic = { plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5', next: 'M9.5 6.5l5.5 5.5-5.5 5.5', back: 'M14.5 6.5L9 12l5.5 5.5', open: 'M14 4h6v6M20 4l-8.5 8.5M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4', search: 'M17.25 11a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0zM15.75 15.75L20 20', trash: 'M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.9 11.6a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7', grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z', db: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM4 10h16M4 14.5h16M10 10v9', graph: 'M8.6 7.6l7 3.4M7.4 8.8l2.2 6M15.8 13.6l-3.6 2.6M9 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM12.5 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', image: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM4 16l4.5-4.5L13 16l2.5-2.5L20 17.5M15.5 9.5h.01', fit: 'M4.5 9V6a1.5 1.5 0 0 1 1.5-1.5h3M15 4.5h3A1.5 1.5 0 0 1 19.5 6v3M19.5 15v3a1.5 1.5 0 0 1-1.5 1.5h-3M9 19.5H6A1.5 1.5 0 0 1 4.5 18v-3', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', link: 'M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1-1' }
export const I = (p) => <svg class="ds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={p.d} /></svg>
export const IconBtn = (p) => <button type="button" class={'icon ' + (p.class ?? '')} aria-label={p.label} title={p.label} onClick={p.onClick}><I d={p.d} /></button>
export const Cover = (p) => <Show when={p.g?.cover} fallback={<div class={p.class + ' blank'} style={{ '--tone': p.g?.accent }} />}><img class={p.class} src={p.g.cover} alt="" decoding={p.now ? 'sync' : 'async'} /></Show>
export const Mark = (p) => <Show when={p.x?.type === 'goal'} fallback={<i class={`mark m-${p.x?.type}`} classList={{ off: p.x?.status === 'done' }} aria-hidden="true" />}><Cover g={p.x} class="mark" /></Show>
// 지워지는 순간에도 마지막 값을 들고 있는 항목 읽기
export const use = (id) => { let last; return () => last = find(id) ?? last ?? { title: '', days: [], blocks: [] } }

const [toast, setToast] = createSignal(null); let hide
export const say = (t, undo) => { clearTimeout(hide); setToast({ t, undo }); hide = setTimeout(setToast, undo ? 8000 : 4000, null) }
export const Toasts = () => <div class="ds-toasts" role="status" aria-live="polite"><Show when={toast()} keyed>{(m) => <div class="ds-toast"><span>{m.t}</span><Show when={m.undo}><button onClick={() => { setToast(null); m.undo() }}>되돌리기</button></Show></div>}</Show></div>

export const Seg = (p) => { const n = createUniqueId(); return <div class="ds-seg" role="radiogroup" aria-label={p.label}><For each={Object.entries(p.opts)}>{([k, t]) => <label><input type="radio" name={n} checked={p.value === k} onChange={() => p.pick(k)} /><span>{t}</span></label>}</For></div> }

// 화면 밖으로 나가지 않는 팝오버
function Pop(p) {
  let el; const [pos, setPos] = createSignal({ visibility: 'hidden', left: 0, top: 0 })
  onMount(() => {
    const r = p.at.getBoundingClientRect(), b = el.getBoundingClientRect()
    setPos({ visibility: 'visible', left: Math.max(8, Math.min(r.left, innerWidth - b.width - 8)) + 'px', top: (r.bottom + b.height + 12 > innerHeight ? Math.max(8, r.top - b.height - 4) : r.bottom + 4) + 'px' }); el.querySelector('input')?.focus()
    const d = (e) => !el.contains(e.target) && !p.at.contains(e.target) && p.onClose(), k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); p.onClose(); p.at.focus() } }
    addEventListener('pointerdown', d, true); addEventListener('keydown', k, true); onCleanup(() => { removeEventListener('pointerdown', d, true); removeEventListener('keydown', k, true) })
  })
  return <Portal><div class="pop" ref={el} style={pos()} role="dialog" aria-label={p.label}>{p.children}</div></Portal>
}
export function ItemList(p) {
  const [q, setQ] = createSignal(''), hit = createMemo(() => p.ids.filter((i) => name(find(i)).toLowerCase().includes(q().trim().toLowerCase())).slice(0, 40))
  return <><input class="ds-input" aria-label={p.placeholder} placeholder={p.placeholder} onInput={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing && hit()[0]) p.pick(hit()[0]) }} />
    <div class="opts"><For each={hit()} fallback={<p>찾는 항목이 없어요</p>}>{(i) => <button aria-pressed={p.on?.has(i)} onClick={() => p.pick(i)}><Mark x={find(i)} /><span>{name(find(i))}</span><Show when={p.on?.has(i)}><I d={ic.check} /></Show></button>}</For></div></>
}
export function Links(p) {
  const [at, setAt] = createSignal(null), mine = createMemo(() => related(p.x.id)), on = createMemo(() => new Set(mine())), max = () => p.max ?? 99
  let first = new Set(); const open = (e) => { first = on(); setAt(at() ? null : e.currentTarget) }
  return <><button class="links" aria-label={`${name(p.x)} 연결 고치기`} aria-expanded={!!at()} onClick={open}><For each={mine().slice(0, max())} fallback={<span class="none">연결 추가</span>}>{(i) => <span class="chip"><Mark x={find(i)} /><span>{name(find(i))}</span></span>}</For><Show when={mine().length > max()}><small>+{mine().length - max()}</small></Show></button>
    <Show when={at()}><Pop at={at()} label="연결" onClose={() => setAt(null)}><ItemList placeholder="연결할 항목 찾기" ids={items().filter((y) => y.id !== p.x.id).map((y) => y.id).sort((a, b) => first.has(b) - first.has(a))} on={on()} pick={(i) => toggleLink(p.x.id, i)} /></Pop></Show></>
}
export function Finder(p) {
  const [at, setAt] = createSignal(null)
  return <><button class="btn" aria-expanded={!!at()} onClick={(e) => setAt(at() ? null : e.currentTarget)}><I d={ic.search} />찾기</button><Show when={at()}><Pop at={at()} label="항목 찾기" onClose={() => setAt(null)}><ItemList placeholder="항목 이름" ids={p.ids} pick={(i) => { p.pick(i); setAt(null) }} /></Pop></Show></>
}
const Select = (p) => <span class={`sel ${p.field}-${p.x[p.field]}`}><select aria-label={`${name(p.x)} ${p.label}`} onChange={(e) => update(p.x.id, { [p.field]: e.target.value })}><For each={Object.entries(p.opts)}>{([k, v]) => <option value={k} selected={p.x[p.field] === k}>{v}</option>}</For></select></span>
export const StatusSel = (p) => <Select x={p.x} field="status" opts={STATUS} label="상태" />
export const TypeSel = (p) => <Select x={p.x} field="type" opts={TYPES} label="유형" />
export const DateIn = (p) => <input class="date" classList={{ un: !p.x.date }} type="date" aria-label={`${name(p.x)} 날짜`} value={p.x.date ?? ''} onChange={(e) => update(p.x.id, { date: e.target.value || null })} />
export const Days = (p) => <span class="days" role="group" aria-label={`${name(p.x)} 반복 요일`}><For each={[1, 2, 3, 4, 5, 6, 0]}>{(d) => <button aria-pressed={p.x.days.includes(d)} onClick={() => update(p.x.id, { days: p.x.days.includes(d) ? p.x.days.filter((i) => i !== d) : [...p.x.days, d].sort() })}>{DAYS[d]}</button>}</For></span>
