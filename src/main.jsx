import { createSignal, createMemo, createEffect, onMount, onCleanup, For, Show, Switch, Match } from 'solid-js'
import { render, Dynamic } from 'solid-js/web'
import './style.css'
import { load, items, status, create, update, remove, restore, find, peek, related, graph, opening, text, name, readImage, shortDate, dayText, TYPES } from './store'
import { I, ic, IconBtn, Cover, Mark, Links, StatusSel, TypeSel, DateIn, Days, Seg, Toasts, say, use } from './ui'
import { login, logout } from './sync'
import Db from './Db'
import Graph from './Graph'

const [Doc, setDoc] = createSignal(null), SECT = { plan: ['Plan', '어떤 단계로 갈지 적어보세요'], system: ['System', '반복할 것을 적어보세요'], worry: ['고민', '걸리는 것을 적어보세요'] }, KINDS = Object.keys(SECT)
const Tick = (p) => <button class="tick" role="checkbox" aria-checked={p.x.status === 'done'} aria-label={`${name(p.x)} 완료`} onClick={() => update(p.x.id, { status: p.x.status === 'done' ? 'todo' : 'done' })}><I d={ic.check} /></button>
const When = (p) => { const t = () => { const other = related(p.x.id, 'goal').filter((i) => i !== p.g); return [p.x.type === 'system' && dayText(p.x), p.x.date && shortDate(p.x.date), other.length && `${other.map((i) => name(find(i))).join(', ')}와 함께`].filter(Boolean).join(', ') }; return <Show when={t()}><small>{t()}</small></Show> }

function Glance(p) {
  const g = use(p.id), o = createMemo(() => opening(g().blocks)), of = (k) => related(p.id, k), next = createMemo(() => of('plan').find((i) => find(i)?.status !== 'done'))
  const Empty = (e) => <button class="empty" onClick={() => p.edit(e.k)}>{SECT[e.k][1]}</button>
  const Item = (e) => <button class="t" onClick={() => p.go(e.x.id)}><span>{name(e.x)}</span><When x={e.x} g={p.id} /></button>
  return <div class="glance"><section class="hero"><Cover g={g()} class="photo" now /><div class="why"><h1>{name(g())}</h1>
    <button class="lead" onClick={() => p.edit(o()[0]?.id ?? true)}>{o()[0] ? text(o()[0]) : '왜 하고 싶은지 적어보세요'}</button><For each={o().slice(1)}>{(b) => <button class="memo" onClick={() => p.edit(b.id)}>{text(b)}</button>}</For></div></section>
    <div class="cols"><section><h2>Plan</h2><ol class="plan"><For each={of('plan')} fallback={<Empty k="plan" />}>{(i) => { const x = use(i); return <li classList={{ done: x().status === 'done', next: i === next() }}><Tick x={x()} /><Item x={x()} /></li> }}</For></ol></section>
      <For each={['system', 'worry']}>{(k) => <section><h2>{SECT[k][0]}</h2><ul class={k}><For each={of(k)} fallback={<Empty k={k} />}>{(i) => { const x = use(i); return <li classList={{ rest: x().status === 'done' || x().status === 'paused' }}><Item x={x()} /></li> }}</For></ul></section>}</For></div></div>
}

// 목표 문서 안에서 바로 쓰는 DB 줄. Enter로 다음 줄, 빈 줄에서 Backspace로 지운다.
function Rows(p) {
  let box; const list = createMemo(() => related(p.id, p.k)), at = (id) => setTimeout(() => document.getElementById('r-' + id)?.focus())
  const add = (after) => { const l = list(), i = after ? l.indexOf(after) : l.length - 1, a = peek(l[i]), n = peek(l[i + 1]); at(create({ type: p.k, links: [p.id], order: !a ? Date.now() : n ? (a.order + n.order) / 2 : a.order + 1, status: p.k === 'system' ? 'doing' : 'todo' }).id) }
  const key = (e, x) => { if (e.isComposing) return; const l = list(), i = l.indexOf(x.id); if (e.key === 'Enter') { e.preventDefault(); add(x.id) } else if (e.key === 'Backspace' && !x.title && !x.blocks.length) { e.preventDefault(); const to = l[i - 1] ?? l[i + 1]; remove([x.id]); if (to) at(to) } else if (e.key === 'ArrowDown' && l[i + 1]) at(l[i + 1]); else if (e.key === 'ArrowUp' && l[i - 1]) at(l[i - 1]) }
  onMount(() => { if (p.focus === p.k) { box.scrollIntoView({ block: 'center' }); add() } })
  return <section class="rows" ref={box}><h2>{SECT[p.k][0]}</h2><For each={list()}>{(i) => { const x = use(i); return <div classList={{ done: x().status === 'done' }}><Show when={p.k === 'plan'} fallback={<Mark x={x()} />}><Tick x={x()} /></Show>
    <input id={'r-' + i} aria-label={TYPES[p.k]} placeholder={SECT[p.k][1]} value={x().title} onInput={(e) => update(i, { title: e.target.value })} onKeyDown={(e) => key(e, x())} /><When x={x()} g={p.id} /><IconBtn label={`${name(x())} 열기`} d={ic.open} onClick={() => p.go(i)} /></div> }}</For>
    <button class="btn" onClick={() => add()}><I d={ic.plus} />{TYPES[p.k]} 추가</button></section>
}

function Page(p) {
  let title; const x = use(p.id), goal = () => x().type === 'goal', said = createMemo(() => [...graph().said.get(p.id) ?? []])
  onMount(() => { if (!x().title && !p.focus) title.focus() })
  return <article class="doc"><Show when={goal()}><Cover g={x()} class="photo" /></Show><div class="sheet"><textarea ref={title} class="title" rows="1" aria-label="제목" placeholder="제목 없음" value={x().title} onInput={(e) => update(p.id, { title: e.target.value.replace(/\n/g, '') })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); document.querySelector('.ProseMirror')?.focus() } }} />
    <dl class="props"><Show when={!goal()}><dt>유형</dt><dd><TypeSel x={x()} /></dd></Show><dt>상태</dt><dd><StatusSel x={x()} /></dd><dt>날짜</dt><dd><DateIn x={x()} /></dd><Show when={x().type === 'system'}><dt>요일</dt><dd><Days x={x()} /></dd></Show><Show when={!goal()}><dt>연결</dt><dd><Links x={x()} /></dd></Show></dl>
    <Show when={Doc()}><Dynamic component={Doc()} x={x()} focus={KINDS.includes(p.focus) ? null : p.focus} onBlocks={(blocks) => update(p.id, { blocks })} /></Show>
    <Show when={goal()}><For each={KINDS}>{(k) => <Rows id={p.id} k={k} go={p.go} focus={p.focus} />}</For></Show>
    <Show when={said().length}><section class="rows said"><h2>이 페이지를 언급한 곳</h2><For each={said()}>{(i) => <button class="ti" onClick={() => p.go(i)}><Mark x={find(i)} /><span>{name(find(i))}</span></button>}</For></section></Show></div></article>
}

function Login(p) {
  const [err, setErr] = createSignal(''), [busy, setBusy] = createSignal(false)
  const go = async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await login(new FormData(e.target).get('password')); p.done?.() } catch (r) { setErr(r.message); setBusy(false) } }
  return <form class="login" onSubmit={go}><h1 class="ds-h1">{p.again ? '다시 로그인해 주세요' : 'GPS'}</h1><Show when={p.again}><p>고친 내용은 이 기기에 남아 있어요. 로그인하면 이어서 올려요.</p></Show><input type="text" name="username" autocomplete="username" value="gps" readonly hidden /><label class="ds-field"><span class="ds-label">비밀번호</span><input class="ds-input" type="password" name="password" autocomplete="current-password" required ref={(el) => setTimeout(() => el.focus())} /></label><Show when={err()}><p role="alert">{err()}</p></Show><button class="ds-btn ds-btn--primary" disabled={busy()} aria-busy={busy()}>열기</button></form>
}
const Plain = (p) => <div class="login"><h1 class="ds-h1">{p.t}</h1><p>{p.d}</p><button class="ds-btn ds-btn--primary" onClick={() => location.reload()}>다시 열기</button></div>

const NAV = [['', '모든 목표', ic.grid], ['db', '데이터베이스', ic.db], ['graph', '그래프', ic.graph]], SAY = { saving: '저장 중', busy: '동기화 중', ok: '동기화됨', off: '오프라인, 이 기기에 저장됨', out: '로그인이 필요해요', saved: '이 기기에 저장됨', error: '저장하지 못했어요' }
function App() {
  let main, file, bye, depth = 0
  const [id, setId] = createSignal(location.hash.slice(1)), [mode, setMode] = createSignal('glance'), [focus, setFocus] = createSignal(null)
  const goals = createMemo(() => items().filter((x) => x.type === 'goal').map((x) => x.id)), x = () => find(id()), open = createMemo(() => x()?.id), isGoal = createMemo(() => x()?.type === 'goal'), here = () => open() ? null : ['db', 'graph'].includes(id()) ? id() : ''
  const show = (i, m) => { setFocus(null); setMode(m); setId(i); main?.scrollTo(0, 0) }
  const go = (i, m = 'glance') => { if (location.hash.slice(1) !== i) history.pushState({ d: ++depth }, '', i ? '#' + i : location.pathname + location.search); show(i, m) }
  const edit = (f) => { setFocus(f); setMode('doc'); if (!KINDS.includes(f)) main.scrollTo(0, 0) }, swap = (m) => { setFocus(null); setMode(m); main.scrollTo(0, 0) }
  const back = () => depth > 0 ? history.back() : go(open() && !isGoal() ? related(id(), 'goal')[0] ?? 'db' : '')
  const add = () => go(create({ type: 'goal', status: 'doing' }).id, 'doc')
  const drop = () => {
    const i = id(), g = isGoal(), own = g ? related(i).filter((y) => peek(y).type !== 'goal' && related(y, 'goal').length === 1) : [], ids = [i, ...own], up = g ? '' : related(i, 'goal')[0] ?? 'db', t = `'${name(peek(i))}'${own.length ? `와 딸린 항목 ${own.length}개` : ''}를 삭제했어요`
    go(up); remove(ids); say(t, () => { restore(ids); go(i) })
  }
  const pop = (e) => { depth = e.state?.d ?? 0; show(location.hash.slice(1), 'glance') }
  const key = (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'e' && isGoal()) { e.preventDefault(); swap(mode() === 'doc' ? 'glance' : 'doc') } }
  const mention = (e) => { const a = e.target.closest?.('a[data-mention]'); if (!a) return; e.preventDefault(); if (peek(a.dataset.mention)) go(a.dataset.mention) }
  addEventListener('popstate', pop); addEventListener('keydown', key, true); addEventListener('click', mention); onCleanup(() => { removeEventListener('popstate', pop); removeEventListener('keydown', key, true); removeEventListener('click', mention) })
  createEffect(() => { document.title = x() ? name(x()) : NAV.find(([k]) => k && k === id())?.[1] ?? 'GPS' })
  const Nav = (p) => <For each={NAV}>{([k, t, d]) => <button class={p.class} aria-current={here() === k ? 'page' : undefined} onClick={() => go(k)}><I d={d} />{t}</button>}</For>
  return <div class="app">
    <nav class="side" aria-label="메뉴"><Nav class="row" /><div class="list"><For each={goals()}>{(g) => <button class="row" aria-current={g === id() ? 'page' : undefined} onClick={() => go(g)}><Cover g={find(g)} class="thumb" /><span>{name(find(g))}</span></button>}</For><button class="row quiet" onClick={add}><I d={ic.plus} />새 목표</button></div>
      <p class="st" role="status">{SAY[status()]}<Show when={['ok', 'busy', 'off'].includes(status())}><button onClick={() => bye.showModal()}>로그아웃</button></Show></p></nav>
    <main ref={main}><Switch>
      <Match when={open()}><header class="bar"><IconBtn label="뒤로" d={ic.back} onClick={back} />
        <Show when={isGoal()} fallback={<div class="crumbs"><For each={related(open(), 'goal')}>{(g) => <button class="btn" onClick={() => go(g)}><Mark x={find(g)} /><span>{name(find(g))}</span></button>}</For></div>}><Seg label="보기 방식" opts={{ glance: '한눈에', doc: '문서' }} value={mode()} pick={swap} /></Show>
        <span class="sp" /><Show when={isGoal()}><IconBtn label="커버 사진 바꾸기" d={ic.image} onClick={() => file.click()} /></Show><IconBtn label="삭제" d={ic.trash} onClick={drop} />
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0], i = id(); e.target.value = ''; if (f) try { update(i, { cover: await readImage(f) }) } catch (r) { say(r.message) } }} /></header>
        <Show when={open()} keyed>{(i) => <Show when={isGoal() && mode() === 'glance'} fallback={<Page id={i} focus={focus()} go={go} />}><Glance id={i} go={go} edit={edit} /></Show>}</Show></Match>
      <Match when={id() === 'db'}><Db go={go} /></Match><Match when={id() === 'graph'}><Graph go={go} /></Match>
      <Match when={true}><div class="page home"><header><h1 class="ds-h1">모든 목표</h1><button class="ds-btn ds-btn--primary" onClick={add}><I d={ic.plus} />새 목표</button></header><Show when={items().some((y) => y.sample)}><p class="note">지금 보이는 내용은 예시예요. 고치거나 지워도 괜찮아요.</p></Show>
        <div class="cards"><For each={goals()}>{(i) => { const g = use(i), o = createMemo(() => opening(g().blocks)[0]), n = createMemo(() => related(i, 'plan').find((y) => find(y)?.status !== 'done')); return <button class="card" onClick={() => go(i)}><Cover g={g()} class="photo" now /><b>{name(g())}</b><Show when={o()}><span class="w">{text(o())}</span></Show><Show when={n()}><span class="n"><Mark x={find(n())} />{name(find(n()))}</span></Show></button> }}</For></div></div></Match></Switch></main>
    <nav class="tabs" aria-label="아래 메뉴"><Nav /></nav>
    <Show when={status() === 'out'}><div class="again"><Login again /></div></Show>
    <dialog class="ds-dialog" ref={bye} closedby="any"><h2>로그아웃할까요?</h2><p>이 기기에서만 지워지고, 서버의 내용은 그대로 있어요.</p><div class="ds-dialog-actions"><button class="ds-btn" onClick={() => bye.close()}>닫기</button><button class="ds-btn ds-btn--primary" onClick={() => { bye.close(); logout().catch((e) => say(e.message)) }}>로그아웃</button></div></dialog><Toasts /></div>
}
function Root(p) {
  const [h, set] = createSignal(p.how)
  return <Switch fallback={<App />}><Match when={h() === 'login'}><Login done={() => set('ready')} /></Match><Match when={h() === 'setup'}><Plain t="비밀번호를 먼저 정해 주세요" d="서버에서 비밀번호를 정하면 여기서 로그인할 수 있어요." /></Match><Match when={h() === 'offline'}><Plain t="서버에 연결하지 못했어요" d="이 기기에서 처음 열 때는 인터넷 연결이 필요해요." /></Match></Switch>
}
// 편집기는 첫 화면을 그린 뒤 미리 불러 둔다
const warm = () => import('./Doc').then((m) => setDoc(() => m.default))
load().then((how) => { render(() => <Root how={how} />, document.getElementById('root')); requestAnimationFrame(() => setTimeout(warm)) })
