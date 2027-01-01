import { createSignal, createMemo, createUniqueId, onMount, onCleanup, For, Show, batch, untrack } from 'solid-js'
import { EMOJI } from './emoji'
import { TYPES, STATUS, DAYS, find, items, related, toggleLink, update, name, readImage, ctx } from './store'
import { COLORS } from '../shared/data.js'

// 이끼 아이콘. 없는 것은 같은 굵기와 격자로 그렸다.
export const ic = { plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5', next: 'M9.5 6.5l5.5 5.5-5.5 5.5', back: 'M14.5 6.5L9 12l5.5 5.5', open: 'M14 4h6v6M20 4l-8.5 8.5M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4', search: 'M17.25 11a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0zM15.75 15.75L20 20', trash: 'M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.9 11.6a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7', grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z', db: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM4 10h16M4 14.5h16M10 10v9', graph: 'M8.6 7.6l7 3.4M7.4 8.8l2.2 6M15.8 13.6l-3.6 2.6M9 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM12.5 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', image: 'M6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-9A2.5 2.5 0 0 1 6.5 5zM4 16l4.5-4.5L13 16l2.5-2.5L20 17.5M15.5 9.5h.01', fit: 'M4.5 9V6a1.5 1.5 0 0 1 1.5-1.5h3M15 4.5h3A1.5 1.5 0 0 1 19.5 6v3M19.5 15v3a1.5 1.5 0 0 1-1.5 1.5h-3M9 19.5H6A1.5 1.5 0 0 1 4.5 18v-3', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', more: 'M6 12h.01M12 12h.01M18 12h.01', star: 'M12 4.5l2.3 4.7 5.2.8-3.8 3.6.9 5.2L12 16.3l-4.6 2.5.9-5.2L4.5 10l5.2-.8z', page: 'M7 4h7l4.5 4.5V18A2 2 0 0 1 16.5 20h-9A2 2 0 0 1 5.5 18V5.5A1.5 1.5 0 0 1 7 4zM13.5 4.5V9h4.5', down: 'M6.5 9.5L12 15l5.5-5.5', up: 'M6.5 14.5L12 9l5.5 5.5', filter: 'M4.5 7h15M7.5 12h9M10.5 17h3', sort: 'M8 5v14M8 19l-3-3M8 19l3-3M16 19V5M16 5l-3 3M16 5l3 3', copy: 'M9 9h9.5v10.5H9zM15 9V4.5H5.5V15H9', lock: 'M6.5 11h11v8.5h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', globe: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM4.5 12h15M12 4c2.5 2.3 3.5 5 3.5 8s-1 5.7-3.5 8c-2.5-2.3-3.5-5-3.5-8s1-5.7 3.5-8z', say: 'M5 5.5h14v10h-8l-4 3.5v-3.5H5z', clock: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM12 7.5V12l3 2', move: 'M5 12h13M13 7l5 5-5 5', x: 'M6.5 6.5l11 11M17.5 6.5l-11 11', menu: 'M4.5 7h15M4.5 12h15M4.5 17h15', eye: 'M3.5 12s3-5.5 8.5-5.5 8.5 5.5 8.5 5.5-3 5.5-8.5 5.5S3.5 12 3.5 12zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', board: 'M5 5h4v14H5zM10.5 5h4v9h-4zM16 5h3.5v6H16z', list: 'M5 7h.01M5 12h.01M5 17h.01M9 7h10.5M9 12h10.5M9 17h10.5', cal: 'M5 6.5h14v13H5zM5 10.5h14M8.5 4v4M15.5 4v4', time: 'M4.5 7h8M8.5 12h9M12 17h7.5', chart: 'M5 19.5h14M7 16v-5M12 16V6M17 16v-8', form: 'M5.5 4.5h13v15h-13zM9 9h6M9 13h6', bell: 'M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10.5 20.5h3', text: 'M6 6.5h12M12 6.5V18', gear: 'M4.5 8h9M17.5 8h2M4.5 16h2M10.5 16h9M17.5 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM10.5 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', tpl: 'M5 5h14v4H5zM5 12h6v7H5zM14 12h5v7h-5z', out: 'M12 15V5M8 9l4-4 4 4M5 15v4h14v-4', in: 'M12 5v10M8 11l4 4 4-4M5 15v4h14v-4', link: 'M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1-1' }
export const I = (p) => <svg class="ds-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={p.d} /></svg>
export const IconBtn = (p) => <button type="button" class={'icon ' + (p.class ?? '')} aria-label={p.label} title={p.label} onClick={p.onClick}><I d={p.d} /></button>
export const Cover = (p) => <Show when={p.g?.cover} fallback={<div class={p.class + ' blank'} style={{ '--tone': p.g?.accent }} />}><img class={p.class} src={p.g.cover} alt="" decoding={p.now ? 'sync' : 'async'} /></Show>
export const Icon = (p) => <Show when={/^(https?:|\/files\/|data:image)/.test(p.v)} fallback={<span class={'emo ' + (p.class ?? '')} aria-hidden="true">{p.v}</span>}><img class={'emo ' + (p.class ?? '')} src={p.v} alt="" /></Show>
export const Mark = (p) => <Show when={p.x?.icon} fallback={<Show when={['page', 'db'].includes(p.x?.type)} fallback={<Kind x={p.x} />}><I d={p.x.type === 'db' ? ic.db : ic.page} /></Show>}><Icon v={p.x.icon} /></Show>
const Kind = (p) => <Show when={p.x?.type === 'goal'} fallback={<i class={`mark m-${p.x?.type}`} classList={{ off: p.x?.status === 'done' }} aria-hidden="true" />}><Cover g={p.x} class="mark" /></Show>
// 밝기. 정하지 않으면 기기 설정을 따른다.
export const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches }
export const setTheme = (t) => { t ? (document.documentElement.dataset.theme = t, localStorage.theme = t) : (delete document.documentElement.dataset.theme, delete localStorage.theme); dispatchEvent(new Event('theme')) }
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => dispatchEvent(new Event('theme')))
// 지워지는 순간에도 마지막 값을 들고 있는 항목 읽기
export const use = (id) => { let last; return () => last = find(id) ?? last ?? { title: '', days: [], blocks: [] } }

const [toast, setToast] = createSignal(null); let hide
export const say = (t, undo, label = '되돌리기') => { clearTimeout(hide); setToast({ t, undo, label }); hide = setTimeout(setToast, undo ? 8000 : 4000, null) }
export const Toasts = () => <div class="ds-toasts" role="status" aria-live="polite"><Show when={toast()} keyed>{(m) => <div class="ds-toast"><span>{m.t}</span><Show when={m.undo}><button onClick={() => { setToast(null); m.undo() }}>{m.label}</button></Show></div>}</Show></div>

export const Seg = (p) => { const n = createUniqueId(); return <div class="ds-seg" role="radiogroup" aria-label={p.label}><For each={Object.entries(p.opts)}>{([k, t]) => <label><input type="radio" name={n} checked={p.value === k} onChange={() => p.pick(k)} /><span>{t}</span></label>}</For></div> }

// 화면 밖으로 나가지 않는 팝오버. 위에 겹쳐 연 것만 먼저 닫는다.
const [pops, setPops] = createSignal([]); let seq = 0
export const closePops = (from = 0) => { const l = pops(); if (l.length <= from) return; const back = l[from].back; setPops(l.slice(0, from)); back?.isConnected && back.focus?.({ preventScroll: true }) }
// at: 요소나 { left, top, bottom }. body는 close를 받아 내용을 그린다.
export function pop(at, body, o = {}) { const el = at instanceof Element ? at : null, level = el ? pops().findIndex((p) => p.el?.contains(el)) + 1 : o.level ?? 0; if (el && pops()[level]?.at === el) return closePops(level); const r = el ? el.getBoundingClientRect() : at, me = { k: ++seq, at: el, box: { left: r.left, right: r.right ?? r.left, top: r.top, bottom: r.bottom }, body, back: o.back ?? document.activeElement, ...o }; setPops([...pops().slice(0, level), me]); return () => { const i = pops().indexOf(me); if (i >= 0) closePops(i) } }
// 본문은 한 번만 그린다(untrack). 다시 그리면 입력칸이 초점을 잃는다.
function Pop(p) {
  let el; const m = p.m, [pos, setPos] = createSignal({ opacity: 0, left: 0, top: 0 })
  const fit = () => { const r = m.box, w = el.offsetWidth, h = el.offsetHeight; if (m.side) return setPos({ left: Math.max(8, r.right + w + 8 > innerWidth ? r.left - w : r.right) + 'px', top: Math.max(8, Math.min(r.top - 8, innerHeight - h - 8)) + 'px' }); setPos({ left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px', top: (r.bottom + h + 12 > innerHeight ? Math.max(8, r.top - h - 4 < 8 ? innerHeight - h - 8 : r.top - h - 4) : r.bottom + 4) + 'px' }) }
  onMount(() => { m.el = el; fit(); const o = new ResizeObserver(fit); o.observe(el); onCleanup(() => o.disconnect()); if (!m.still) (el.querySelector('[autofocus],input:not([type=checkbox]):not([type=date]),textarea') ?? el.querySelector('button'))?.focus({ preventScroll: true }) })
  const key = (e) => { if (e.isComposing) return; if (e.key === 'Escape') { e.stopPropagation(); closePops(pops().indexOf(m)) } else if (['ArrowDown', 'ArrowUp'].includes(e.key) && !/TEXTAREA|SELECT/.test(e.target.tagName) && !/date|time|number/.test(e.target.type)) { const l = [...el.querySelectorAll('button:not(:disabled),input')], i = l.indexOf(document.activeElement); e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus() } }
  return <div class={'pop ' + (m.class ?? '')} ref={el} style={pos()} role="dialog" aria-label={m.label} onKeyDown={key}>{untrack(() => m.body(() => closePops(pops().indexOf(m))))}</div>
}
export function Pops() {
  const d = (e) => { const l = pops(); if (!l.length) return; let i = l.length; while (i > 0 && !l[i - 1].el?.contains(e.target)) { if (l[i - 1].at?.contains(e.target)) break; i-- } if (i < l.length) setPops(l.slice(0, i)) }
  addEventListener('pointerdown', d, true); onCleanup(() => removeEventListener('pointerdown', d, true)); return <For each={pops()}>{(m) => <Pop m={m} />}</For>
}
// 메뉴. 줄: { t, icon, f, on, hint, danger, sub, mark, off } 또는 '-'(선), { head }
export function Items(p) {
  const [q, setQ] = createSignal(''), all = createMemo(() => (typeof p.items === 'function' ? p.items() : p.items).filter(Boolean)), find1 = () => p.find ?? all().length > 12, l = createMemo(() => { const s = q().trim().toLowerCase(); return s ? all().filter((i) => i.t && (i.t + ' ' + (i.k ?? '')).toLowerCase().includes(s)) : all() })
  const go = (e, i) => { if (i.sub) return pop(e.currentTarget, (c) => <Items items={i.sub} close={() => { c(); p.close() }} find={i.find} />, { side: true, label: i.t }); if (!i.keep) p.close(); i.f?.(e) }
  return <><Show when={find1()}><input class="ds-input" autofocus aria-label="찾기" placeholder={p.ph ?? '찾기'} onInput={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) { const i = l().find((x) => x.t); if (i) { e.preventDefault(); go({ currentTarget: e.currentTarget }, i) } } }} /></Show>
    <div class="opts" role="menu"><For each={l()} fallback={<p>찾는 것이 없어요</p>}>{(i) => i === '-' ? <hr /> : i.head ? <h3>{i.head}</h3> : <button role="menuitem" classList={{ danger: i.danger }} disabled={i.off} aria-checked={i.on === undefined ? undefined : !!i.on} onClick={(e) => go(e, i)}><Show when={i.icon}><I d={i.icon} /></Show><Show when={i.mark}>{i.mark()}</Show><span>{i.t}</span><Show when={i.hint}><small>{i.hint}</small></Show><Show when={i.on}><I d={ic.check} /></Show><Show when={i.sub}><I d={ic.next} /></Show></button>}</For></div></>
}
export const menu = (at, items, o = {}) => pop(at, (close) => <Items items={items} close={close} {...o} />, o)
// 한 줄 입력. Enter로 정한다.
export const askText = (at, { label, v = '', ph, ok = '적용', ...o }, f) => pop(at, (close) => <form class="ask" onSubmit={(e) => { e.preventDefault(); const t = e.target.elements.v.value.trim(); close(); f(t) }}><input class="ds-input" name="v" autofocus aria-label={label} placeholder={ph ?? label} value={v} autocomplete="off" ref={(el) => setTimeout(() => el.select())} /><button class="ds-btn ds-btn--primary">{ok}</button></form>, { label, ...o })
// 되돌릴 수 없는 일 앞에서만 묻는다
const [asking, setAsking] = createSignal(null); export const confirm = (o) => new Promise((done) => setAsking({ ...o, done }))
export const Confirm = () => <Show when={asking()} keyed>{(a) => { const end = (v) => { setAsking(null); a.done(v) }; return <dialog class="ds-dialog" ref={(el) => setTimeout(() => el.showModal())} onClose={() => asking() === a && end(false)}><h2>{a.t}</h2><p>{a.d}</p><div class="ds-dialog-actions"><button class="ds-btn" onClick={() => end(false)}>닫기</button><button class={'ds-btn ' + (a.danger ? 'ds-btn--danger' : 'ds-btn--primary')} onClick={() => end(true)}>{a.ok}</button></div></dialog> }}</Show>
export const copyText = (t, m = '복사했어요') => navigator.clipboard.writeText(t).then(() => say(m), () => say('복사하지 못했어요'))

export const pickIcon = (at, set, has) => pop(at, (close) => { const [q, setQ] = createSignal(''), hit = createMemo(() => EMOJI.filter(([e, k]) => !q() || k.includes(q().trim()) || e === q().trim())), use1 = (v) => { close(); set(v) }; let file
  return <><div class="ask"><input class="ds-input" autofocus aria-label="아이콘 찾기" placeholder="찾거나 이모지 붙여넣기" onInput={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const t = q().trim(); hit()[0] ? use1(hit()[0][0]) : /\p{Extended_Pictographic}/u.test(t) && t.length < 12 && use1(t) } }} /><button class="btn" onClick={() => use1(EMOJI[Math.random() * EMOJI.length | 0][0])}>아무거나</button></div>
    <div class="emojis"><For each={hit()}>{([e, k]) => <button aria-label={k} title={k} onClick={() => use1(e)}>{e}</button>}</For></div><div class="ask"><button class="btn" onClick={() => file.click()}>사진 올리기</button><Show when={has}><button class="btn" onClick={() => use1(null)}>지우기</button></Show></div><input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { try { use1(await readImage(e.target.files[0], 128)) } catch (r) { say(r.message) } }} /></> }, { label: '아이콘', class: 'wide' })
export const colorItems = (now, f, bg) => [{ t: '기본', on: !now, f: () => f(null) }, ...Object.entries(COLORS).map(([k, t]) => ({ t, on: now === k, mark: () => <i class={`dot ${bg ? 'b' : 'c'}-${k}`}>{bg ? '' : '가'}</i>, f: () => f(k) }))]
export function ItemList(p) {
  const [q, setQ] = createSignal(''), hit = createMemo(() => p.ids.filter((i) => name(find(i)).toLowerCase().includes(q().trim().toLowerCase())).slice(0, 40))
  return <><input class="ds-input" aria-label={p.placeholder} placeholder={p.placeholder} onInput={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing && hit()[0]) p.pick(hit()[0]) }} />
    <div class="opts"><For each={hit()} fallback={<Show when={!p.make || !q().trim()}><p>찾는 항목이 없어요</p></Show>}>{(i) => <button aria-pressed={p.on?.has(i)} onClick={() => p.pick(i)}><Mark x={find(i)} /><span>{name(find(i))}</span><Show when={p.on?.has(i)}><I d={ic.check} /></Show></button>}</For><Show when={p.make && q().trim()}><button onClick={() => p.make(q().trim())}><I d={ic.plus} /><span>'{q().trim()}' 만들기</span></button></Show></div></>
}
export const Chips = (p) => <><For each={p.ids.slice(0, p.max ?? 99)}>{(i) => <span class="chip"><Mark x={find(i)} /><span>{name(find(i))}</span></span>}</For><Show when={p.ids.length > (p.max ?? 99)}><small>+{p.ids.length - p.max}</small></Show></>
export function Links(p) {
  const mine = createMemo(() => related(p.x.id)), on = createMemo(() => new Set(mine()))
  const open = (e) => { const first = on(); pop(e.currentTarget, () => <ItemList placeholder="연결할 항목 찾기" ids={items().filter((y) => y.id !== p.x.id).map((y) => y.id).sort((a, b) => first.has(b) - first.has(a))} on={on()} pick={(i) => toggleLink(p.x.id, i)} />, { label: '연결' }) }
  return <button class="links" aria-label={`${name(p.x)} 연결 고치기`} onClick={open}><Show when={mine().length} fallback={<span class="none">연결 추가</span>}><Chips ids={mine()} max={p.max} /></Show></button>
}
export const Finder = (p) => <button class="btn" onClick={(e) => pop(e.currentTarget, (close) => <ItemList placeholder="항목 이름" ids={p.ids} pick={(i) => { p.pick(i); close() }} />, { label: '항목 찾기' })}><I d={ic.search} />찾기</button>
// 페이지 고르기(옮기기, 연결하기)
export const pickPage = (at, f, o = {}) => pop(at, (close) => <ItemList placeholder="페이지 찾기" ids={items().filter((y) => !o.not?.has(y.id) && (!o.only || o.only(y))).map((y) => y.id)} pick={(i) => { close(); f(i) }} make={o.make && ((t) => { close(); o.make(t) })} />, { label: '페이지 고르기', ...o })
const Select = (p) => <span class={`sel ${p.field}-${p.x[p.field]}`}><select aria-label={`${name(p.x)} ${p.label}`} onChange={(e) => update(p.x.id, { [p.field]: e.target.value })}><For each={Object.entries(p.opts)}>{([k, v]) => <option value={k} selected={p.x[p.field] === k}>{v}</option>}</For></select></span>
export const StatusSel = (p) => <Select x={p.x} field="status" opts={STATUS} label="상태" />
export const TypeSel = (p) => <Select x={p.x} field="type" opts={TYPES} label="유형" />
export const DateIn = (p) => <input class="date" classList={{ un: !p.x.date }} type="date" aria-label={`${name(p.x)} 날짜`} value={p.x.date ?? ''} onChange={(e) => update(p.x.id, { date: e.target.value || null })} />
export const Days = (p) => <span class="days" role="group" aria-label={`${name(p.x)} 반복 요일`}><For each={[1, 2, 3, 4, 5, 6, 0]}>{(d) => <button aria-pressed={p.x.days.includes(d)} onClick={() => update(p.x.id, { days: p.x.days.includes(d) ? p.x.days.filter((i) => i !== d) : [...p.x.days, d].sort() })}>{DAYS[d]}</button>}</For></span>

export { ctx, batch }
