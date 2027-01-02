import { createSignal, createMemo, createEffect, onCleanup, For, Show, Switch, Match, lazy } from 'solid-js'
import { render } from 'solid-js/web'
import './style.css'
import { load, items, status, draft, unused, discard, wasDraft, create, update, find, peek, related, opening, text, name, rawOf, restore, trashed, pathOf, ctx, isGps, TYPES } from './store'
import { I, ic, IconBtn, Cover, Mark, Seg, Toasts, Pops, Confirm, say, use, menu, copyText, closePops, setTheme } from './ui'
import { login, logout, onState, getState } from './sync'
import { reminders, VKINDS } from '../shared/data.js'
import Page, { setDoc, SECT, PARTS, Tick, When, pageMenu, importInto } from './Page'
import Side, { Trash } from './Side'
import Find, { visited } from './Find'
import Home from './Home'
import { makeDb } from './Db'
const Graph = lazy(() => import('./Graph'))

// 한눈에 화면에서 바로 적기. Enter로 이어 적고, 빈 줄에서 Enter나 Esc로 닫는다.
function Add(p) {
  const [on, setOn] = createSignal(false); let btn, box
  const put = (el) => { const title = el.value.trim(); el.value = ''; if (title) create({ type: p.k, title, links: [p.id], order: Math.max(Date.now(), ...related(p.id, p.k).map((i) => peek(i).order + 1)), status: p.k === 'system' ? 'doing' : 'todo' }); return title }
  // 적던 중에 단축키 등으로 화면이 바뀌어도 적은 것은 남긴다
  onCleanup(() => box && put(box))
  const shut = () => { setOn(false); setTimeout(() => btn?.focus()) }
  const key = (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); put(e.target) || shut() } else if (e.key === 'Escape') { e.stopPropagation(); e.target.value = ''; shut() } }
  return <Show when={on()} fallback={<button ref={btn} class={p.n ? 'btn more' : 'empty'} onClick={() => setOn(true)}><Show when={p.n} fallback={SECT[p.k][1]}><I d={ic.plus} />{TYPES[p.k]} 추가</Show></button>}>
    <input class="ds-input" enterkeyhint="done" aria-label={`새 ${TYPES[p.k]}`} placeholder={SECT[p.k][1]} ref={(el) => { box = el; setTimeout(() => el.focus()) }} onKeyDown={key} onBlur={(e) => { put(e.target); setOn(false) }} /></Show>
}
function Glance(p) {
  const g = use(p.id), o = createMemo(() => opening(g().blocks)), of = (k) => related(p.id, k), next = createMemo(() => of('plan').find((i) => find(i)?.status !== 'done'))
  const Item = (e) => <button class="t" onClick={() => p.go(e.x.id)}><span>{name(e.x)}</span><When x={e.x} g={p.id} /></button>
  return <div class="glance"><section class="hero"><Cover g={g()} class="photo" now /><div class="why"><h1>{name(g())}</h1>
    <button class="lead" onClick={() => p.edit(o()[0]?.id ?? true)}>{o()[0] ? text(o()[0]) : '왜 하고 싶은지 적어보세요'}</button><For each={o().slice(1)}>{(b) => <button class="memo" onClick={() => p.edit(b.id)}>{text(b)}</button>}</For></div></section>
    <div class="cols"><section><h2>Plan</h2><ol class="plan"><For each={of('plan')}>{(i) => { const x = use(i); return <li classList={{ done: x().status === 'done', next: i === next() }}><Tick x={x()} /><Item x={x()} /></li> }}</For></ol><Add id={p.id} k="plan" n={of('plan').length} /></section>
      <For each={['system', 'worry']}>{(k) => <section><h2>{SECT[k][0]}</h2><ul class={k}><For each={of(k)}>{(i) => { const x = use(i); return <li classList={{ rest: x().status === 'done' || x().status === 'paused' }}><Item x={x()} /></li> }}</For></ul><Add id={p.id} k={k} n={of(k).length} /></section>}</For></div></div>
}

function Login(p) {
  const [err, setErr] = createSignal(''), [busy, setBusy] = createSignal(false)
  const go = async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await login(new FormData(e.target).get('password')); p.done?.() } catch (r) { setErr(r.message); setBusy(false) } }
  return <form class="login" onSubmit={go}><h1 class="ds-h1">{p.again ? '다시 로그인해 주세요' : 'GPS'}</h1><Show when={p.again}><p>고친 내용은 이 기기에 남아 있어요. 로그인하면 이어서 올려요.</p></Show><input type="text" name="username" autocomplete="username" value="gps" readonly hidden /><label class="ds-field"><span class="ds-label">비밀번호</span><input class="ds-input" type="password" name="password" autocomplete="current-password" required ref={(el) => setTimeout(() => el.focus())} /></label><Show when={err()}><p role="alert">{err()}</p></Show><button class="ds-btn ds-btn--primary" disabled={busy()} aria-busy={busy()}>열기</button></form>
}
const Plain = (p) => <div class="login"><h1 class="ds-h1">{p.t}</h1><p>{p.d}</p><button class="ds-btn ds-btn--primary" onClick={() => location.reload()}>다시 열기</button></div>

const coarse = matchMedia('(pointer:coarse)').matches, narrow = matchMedia('(max-width:760px)'), mac = /Mac/.test(navigator.platform), FIXED = { '': 'GPS', graph: '그래프', trash: '휴지통' }
// 주소: #항목, #항목/블록, #gps, #graph, #trash, #search, #new/유형
const parse = () => { const [a, b] = decodeURIComponent(location.hash.slice(1)).split('/'); return { id: a === 'db' ? 'gps' : a, sub: b ?? null } }
function App() {
  let main, bye, depth = 0
  const first = parse(), [id, setId] = createSignal(first.id), [mode, setMode] = createSignal(first.sub ? 'doc' : 'glance'), [focus, setFocus] = createSignal(first.sub), [near, setNear] = createSignal(null), [finding, setFinding] = createSignal(false), [drawer, setDrawer] = createSignal(false), [wide, setWide] = createSignal(localStorage.wide === '1'), [pane, setPane] = createSignal(null), [pane2, setPane2] = createSignal(null)
  const x = () => find(id()), open = createMemo(() => x()?.id), isGoal = createMemo(() => x()?.type === 'goal')
  const fresh = (t, o) => (t === 'db' ? create : draft)({ type: TYPES[t] ? t : t === 'db' ? 'db' : 'page', ...(TYPES[t] && { status: ['goal', 'system'].includes(t) ? 'doing' : 'todo' }), ...o }).id
  const show = (i, o = {}) => {
    const left = id(); closePops(); setDrawer(false); setNear(null); setPane(null)
    if (i === 'search') { setFinding(true); i = '' } else if (i === 'new') { i = fresh(o.sub ?? 'page'); o = { mode: 'doc' }; history.replaceState(history.state, '', '#' + i) }
    setFocus(o.focus ?? (i === 'new' ? null : o.sub) ?? null); setMode(o.mode ?? (o.sub || o.focus ? 'doc' : 'glance')); setId(i); if (left !== i && unused(left)) discard(left); main?.scrollTo(0, 0); if (peek(i)) visited(i)
  }
  const go = (i, o = {}) => {
    if (typeof o === 'string') o = { mode: o }; i ??= ''
    if (o.peek && o.peek !== 'full' && !narrow.matches && peek(i)) { closePops(); setPane2(null); visited(i); return setNear({ id: i, how: o.peek }) }
    if (parse().id !== i || location.hash.includes('/')) { const u = i ? '#' + i : location.pathname + location.search; unused(id()) ? history.replaceState(history.state, '', u) : history.pushState({ d: ++depth }, '', u) } show(i, o)
  }
  const edit = (f) => { setFocus(f); setMode('doc'); if (!PARTS.includes(f)) main.scrollTo(0, 0) }, swap = (m) => { setFocus(null); setMode(m); main.scrollTo(0, 0) }
  const up = () => { const y = x(); return pathOf(id()).at(-1) ?? (y && isGps(y) && y.type !== 'goal' ? related(id(), 'goal')[0] ?? 'gps' : '') }, back = () => depth > 0 ? history.back() : go(up())
  const add = () => go(fresh('goal'), 'doc'), pops = (e) => { depth = e.state?.d ?? 0; let { id: i, sub } = parse(); if (wasDraft(i)) { i = ''; history.replaceState(history.state, '', location.pathname + location.search) } show(i, { sub }) }
  const addMenu = (at) => menu(at, [{ t: '페이지', icon: ic.page, f: () => go(fresh('page')) }, { t: '데이터베이스', icon: ic.db, sub: Object.entries(VKINDS).filter(([k]) => k !== 'form').map(([k, t]) => ({ t, f: () => go(makeDb(k).id) })) }, '-', ...Object.entries(TYPES).map(([k, t]) => ({ t, mark: () => <Mark x={{ type: k }} />, f: () => go(fresh(k), 'doc') })), '-', { t: '가져오기', icon: ic.in, f: () => importInto(null, go) }], { label: '새로 만들기', find: false })
  const settings = (at) => menu(at, () => [{ t: '화면 밝기', icon: ic.eye, sub: [[null, '기기 설정대로'], ['light', '밝게'], ['dark', '어둡게']].map(([k, t]) => ({ t, on: (localStorage.theme ?? null) === k, f: () => setTheme(k) })) }, !window.GPSAndroid && 'Notification' in window && { t: '알림', icon: ic.bell, on: localStorage.bell === '1' && Notification.permission === 'granted', f: bell }, '-', { t: '가져오기', icon: ic.in, f: () => importInto(null, go) }, { t: '모두 내보내기(ZIP)', icon: ic.out, f: () => import('./port').then((m) => m.everything()).catch((e) => say(e.message)) }, { t: 'MCP 주소 복사', icon: ic.link, f: () => copyText(location.origin + '/mcp', 'MCP 주소를 복사했어요') }, ['ok', 'busy', 'off'].includes(status()) && '-', ['ok', 'busy', 'off'].includes(status()) && { t: '로그아웃', icon: ic.x, f: () => bye.showModal() }], { label: '설정', find: false })
  const bell = async () => { if (localStorage.bell === '1' && Notification.permission === 'granted') { localStorage.bell = '0'; return say('알림을 껐어요') } const ok = await Notification.requestPermission() === 'granted'; localStorage.bell = ok ? '1' : '0'; say(ok ? '이 기기에서 알림을 받아요. 앱이 열려 있을 때 알려요.' : '브라우저에서 알림을 허용해 주세요') }
  const key = (e) => {
    const cmd = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), typing = e.target.closest?.('.ProseMirror,input,textarea,select')
    if (e.key === 'Escape' && near() && !typing && !document.querySelector('.pop,dialog[open]')) return setNear(null); if (!cmd || e.altKey) return
    if (k === 'e' && isGoal() && !e.shiftKey && !near()) { e.preventDefault(); swap(mode() === 'doc' ? 'glance' : 'doc') }
    else if ((k === 'k' || k === 'p') && !e.shiftKey) { if (k === 'k' && e.target.closest?.('.ProseMirror') && !getSelection().isCollapsed) return; e.preventDefault(); e.stopPropagation(); closePops(); setFinding(true) }
    else if (k === '\\') { e.preventDefault(); foldSide() } else if (k === 'l' && e.shiftKey) { e.preventDefault(); setTheme(document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme:dark)').matches) ? 'light' : 'dark') }
  }
  const foldSide = () => { if (narrow.matches) return setDrawer(!drawer()); setWide(!wide()); localStorage.wide = wide() ? '1' : '0' }
  // 글 속 링크. 이 앱의 주소면 안에서 연다.
  const tap = (e) => { const a = e.target.closest?.('a[href]'); if (!a || e.defaultPrevented || e.button) return; if (a.dataset.mention) { e.preventDefault(); return peek(a.dataset.mention) && go(a.dataset.mention) } if (!a.closest('[contenteditable]')?.classList.contains('ProseMirror')) return; let u; try { u = new URL(a.href) } catch { return } e.preventDefault(); if (u.origin === location.origin && u.hash && u.pathname === '/') { const [i, sub] = u.hash.slice(1).split('/'); history.pushState({ d: ++depth }, '', u.hash); show(i, { sub }) } else if (getSelection().isCollapsed) window.open(u.href, '_blank', 'noopener') }
  addEventListener('popstate', pops); addEventListener('keydown', key, true); addEventListener('click', tap); onCleanup(() => { removeEventListener('popstate', pops); removeEventListener('keydown', key, true); removeEventListener('click', tap) })
  createEffect(() => { document.title = x() ? name(x()) : FIXED[id()] ?? 'GPS' }); if (['search', 'new'].includes(first.id)) show(first.id, { sub: first.sub })
  const Bar = (p) => { const y = () => find(p.id) ?? {}, n = () => (y().comments ?? []).filter((c) => !c.to && !c.done).length, star = () => update(p.id, { fav: y().fav ? null : Date.now() }); return <><span class="sp" /><Show when={n()}><button class="btn" onClick={() => p.pane('comments')}><I d={ic.say} />{n()}</button></Show><Show when={p.id !== 'gps'}><IconBtn label={y().fav ? '즐겨찾기에서 빼기' : '즐겨찾기'} class={y().fav ? 'on' : ''} d={ic.star} onClick={star} /></Show><IconBtn label="페이지 메뉴" d={ic.more} onClick={(e) => pageMenu(e.currentTarget, p.id, p.go, { pane: p.pane })} /></> }
  const Path = (p) => <div class="crumbs"><For each={pathOf(p.id).length ? pathOf(p.id) : isGps(find(p.id)) && find(p.id).type !== 'goal' ? related(p.id, 'goal') : []}>{(g) => <><button class="btn" onClick={() => go(g)}><Mark x={find(g)} /><span>{name(find(g))}</span></button></>}</For></div>
  const TABS = [['', '목표', ic.grid], ['gps', 'GPS', ic.db], ['search', '검색', ic.search, () => setFinding(true)], ['new', '새로 만들기', ic.plus, (e) => addMenu(e.currentTarget)], ['menu', '메뉴', ic.menu, () => setDrawer(!drawer())]]
  return <div class="app" classList={{ noside: wide(), drawer: drawer() }}><Show when={drawer()}><div class="shade" onClick={() => setDrawer(false)} /></Show>
    <Side cur={id} go={go} search={() => setFinding(true)} addGoal={add} addMenu={addMenu} settings={settings} mac={mac} />
    <main ref={main}><Switch>
      <Match when={open()}><header class="bar"><IconBtn label="메뉴 접기와 펴기" class="fold" d={ic.menu} onClick={foldSide} /><IconBtn label="뒤로" d={ic.back} onClick={back} />
        <Show when={isGoal()} fallback={<Path id={open()} />}><Seg label="보기 방식" opts={{ glance: '한눈에', doc: '문서' }} value={mode()} pick={swap} /></Show><Bar id={open()} go={go} pane={(k) => { if (k && isGoal()) setMode('doc'); setPane(k) }} /></header>
        <Show when={open()} keyed>{(i) => <Show when={isGoal() && mode() === 'glance'} fallback={<Page id={i} focus={focus()} go={go} show={pane()} pane={setPane} />}><Glance id={i} go={go} edit={edit} /></Show>}</Show></Match>
      <Match when={id() === 'graph'}><Graph go={go} /></Match><Match when={id() === 'trash'}><Trash go={go} /></Match>
      <Match when={trashed().includes(id())}><div class="page"><h1 class="ds-h1">{name(rawOf(id()))}</h1><p class="note">휴지통에 있는 페이지예요.</p><p class="ask"><button class="ds-btn ds-btn--primary" onClick={() => restore([id()])}>되살리기</button><button class="ds-btn" onClick={() => go('trash')}>휴지통 보기</button></p></div></Match>
      <Match when={id()}><div class="page"><h1 class="ds-h1">페이지를 찾지 못했어요</h1><p class="note">지워졌거나 주소가 바뀌었어요.</p><p class="ask"><button class="ds-btn ds-btn--primary" onClick={() => go('')}>모든 목표 보기</button></p></div></Match>
      <Match when={true}><Home go={go} add={add} wide={wide()} fold={foldSide} /></Match></Switch></main>
    <Show when={near() && find(near().id)}><Show when={near()} keyed>{(n) => <><Show when={n.how === 'center'}><div class="veil" onClick={() => setNear(null)} /></Show><aside class={'peek ' + n.how} aria-label={name(peek(n.id))}><header class="bar"><IconBtn label="닫기" d={ic.x} onClick={() => setNear(null)} /><IconBtn label="전체 화면으로 열기" d={ic.open} onClick={() => go(n.id, 'doc')} /><Bar id={n.id} go={go} pane={setPane2} /></header><Page id={n.id} go={go} show={pane2()} pane={setPane2} /></aside></>}</Show></Show>
    <nav class="tabs" aria-label="아래 메뉴"><For each={TABS}>{([k, t, d, f]) => <button aria-current={id() === k && !drawer() ? 'page' : undefined} aria-expanded={k === 'menu' ? drawer() : undefined} onClick={(e) => f ? f(e) : go(k)}><I d={d} />{t}</button>}</For></nav>
    <Show when={finding()}><Find go={go} goal={isGoal() ? id() : x() && isGps(x()) ? related(id(), 'goal')[0] : null} close={() => setFinding(false)} /></Show><Show when={status() === 'out'}><div class="again"><Login again /></div></Show>
    <dialog class="ds-dialog" ref={bye} closedby="any"><h2>로그아웃할까요?</h2><p>이 기기에서만 지워지고, 서버의 내용은 그대로 있어요.</p><div class="ds-dialog-actions"><button class="ds-btn" onClick={() => bye.close()}>닫기</button><button class="ds-btn ds-btn--primary" onClick={() => { bye.close(); logout().catch((e) => say(e.message)) }}>로그아웃</button></div></dialog><Pops /><Confirm /><Toasts /></div>
}
function Root(p) {
  const [h, set] = createSignal(p.how)
  return <Switch fallback={<App />}><Match when={h() === 'login'}><Login done={() => set('ready')} /></Match><Match when={h() === 'setup'}><Plain t="비밀번호를 먼저 정해 주세요" d="서버에서 비밀번호를 정하면 여기서 로그인할 수 있어요." /></Match><Match when={h() === 'offline'}><Plain t="서버에 연결하지 못했어요" d="이 기기에서 처음 열 때는 인터넷 연결이 필요해요." /></Match></Switch>
}
// 알림. 안드로이드 앱에서는 앱이 직접 알린다.
const due = new WeakMap(), pad = (n) => String(n).padStart(2, '0'), now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` }
let seen = now(); const ring = async () => { const t = now(); if (localStorage.bell !== '1' || t === seen || !('Notification' in window) || Notification.permission !== 'granted') return void (seen = t); const from = seen; seen = t; for (const x of ctx.every()) { if (x.deletedAt) continue; let l = due.get(x); if (!l) due.set(x, l = reminders(x, ctx)); for (const r of l) if (r.at > from && r.at <= t) { const o = { body: '알림', tag: r.id + r.at, icon: '/icon.svg' }; try { const n = new Notification(r.title, o); n.onclick = () => { window.focus(); location.hash = r.id } } catch { (await navigator.serviceWorker?.getRegistration())?.showNotification(r.title, o) } } } }
if (!window.GPSAndroid) setInterval(ring, 20000)
// 안드로이드 위젯은 서버 값을 읽으므로, 다 올라간 뒤 새로 고치라고 알린다
let busy = false; onState(() => { const s = getState(); if (s === 'busy') busy = true; else if (s === 'ok' && busy) { busy = false; (window.GPSAndroid ?? window.GPSApple)?.refresh?.() } })
if (localStorage.theme) document.documentElement.dataset.theme = localStorage.theme
if (coarse) document.documentElement.classList.add('touch')
// 화면 키보드가 올라온 동안은 아래 메뉴를 숨긴다. 화면 높이가 눈에 띄게 줄면 올라온 것으로 본다.
const vv = window.visualViewport; let tall = 0, across = 0
if (coarse && vv) { const fit = () => { if (vv.scale > 1.01) return; if (vv.width !== across) { across = vv.width; tall = 0 } tall = Math.max(tall, vv.height); document.documentElement.classList.toggle('kb', tall - vv.height > 150) }; fit(); vv.addEventListener('resize', fit) }
// 편집기는 첫 화면을 그린 뒤 미리 불러 둔다
const warm = () => import('./Doc').then((m) => setDoc(() => m.default))
load().then((how) => { render(() => <Root how={how} />, document.getElementById('root')); requestAnimationFrame(() => setTimeout(warm)) })
