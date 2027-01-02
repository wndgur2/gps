import { createMemo, For, Show } from 'solid-js'
import { Dynamic } from 'solid-js/web'
import { ctx, ops, items, find, peek, related, opening, text, name, remove, restore, update, HOME, homeOf, isOn, day, shortDate, today, DAYS } from './store'
import { I, ic, IconBtn, Cover, Mark, say, use, pop } from './ui'
import { Tick } from './Page'

// 예시 중 손대지 않은 것. 고친 예시, 아래에 글을 넣은 예시, 내 항목과 이어진 목표는 딸린 것까지 남긴다.
const untouched = () => {
  const own = (i) => { const x = peek(i); return !x?.sample || x.updatedAt - x.createdAt > 1000 || ops.family(i, ctx).length > 0 }, mine = new Set(items().filter((x) => x.type === 'goal' && (own(x.id) || related(x.id).some(own))).map((x) => x.id))
  return items().filter((x) => x.sample && !own(x.id) && !mine.has(x.id) && !related(x.id).some((i) => mine.has(i))).map((x) => x.id)
}

// 한 줄. 계획은 여기서 바로 끝낼 수 있다.
const Row = (p) => { const x = use(p.id), goals = () => related(p.id, 'goal').map((g) => name(find(g))).join(', ')
  return <li classList={{ done: x().status === 'done' }}><Show when={x().type === 'plan'} fallback={<span class="sy"><Mark x={x()} /></span>}><Tick x={x()} /></Show><button class="t" onClick={() => p.go(p.id)}><span>{name(x())}</span><small>{[x().type === 'plan' && x().date && x().date.slice(0, 10) !== today() && shortDate(x().date), goals()].filter(Boolean).join(', ')}</small></button></li> }
// 비어 있으면 숨기고, 홈을 직접 꾸몄으면 왜 비었는지 알려 준다
const Rows = (p) => <Show when={p.ids.length || p.mine}><section class="tdy"><h2>{p.t} <Show when={p.sub}><small>{p.sub}</small></Show></h2><Show when={p.ids.length} fallback={<p class="note">{p.none}</p>}><ul><For each={p.ids}>{(i) => <Row id={i} go={p.go} />}</For></ul></Show></section></Show>
const alive = (x) => { const g = related(x.id, 'goal'); return !g.length || g.some((i) => find(i)?.status !== 'done') }, byDate = (a, b) => (a.date ?? '').localeCompare(b.date ?? ''), ids = (l) => l.map((x) => x.id)
// 그 자리에서 끝낸 계획은 화면을 떠날 때까지 남겨 둔다
const planList = (ok, sort) => { const stay = new Set(); return createMemo(() => { const l = items().filter((x) => alive(x) && ok(x) && (x.type !== 'plan' || x.status !== 'done' || stay.has(x.id))); l.forEach((x) => x.type === 'plan' && stay.add(x.id)); return ids(l.sort(sort)) }) }

function Card(p) {
  const g = use(p.id), o = createMemo(() => opening(g().blocks)[0]), n = createMemo(() => related(p.id, 'plan').find((y) => find(y)?.status !== 'done'))
  return <button class="card" onClick={() => p.go(p.id)}><Cover g={g()} class="photo" now /><b>{name(g())}</b><Show when={o()}><span class="w">{text(o())}</span></Show><Show when={n() && g().status !== 'done'}><span class="n"><Mark x={find(n())} />{name(find(n()))}</span></Show></button>
}

const Cards = (p) => <div class="cards"><For each={p.ids}>{(i) => <Card id={i} go={p.go} />}</For></div>
const goals = (done) => ids(items().filter((y) => y.type === 'goal' && (y.status === 'done') === done))

const SECTION = {
  // 오늘 요일의 시스템과, 날짜가 오늘이거나 지난 계획
  today: (p) => { const l = planList((x) => x.type === 'system' ? isOn(x, day(today())) : x.type === 'plan' && x.date && x.date.slice(0, 10) <= today(), (a, b) => (a.type === 'system') - (b.type === 'system') || byDate(a, b)); return <Rows {...p} ids={l()} sub={`${shortDate(today())} ${DAYS[day(today()).getDay()]}요일`} none="오늘로 정해 둔 것이 없어요." /> },
  goals: (p) => { const l = createMemo(() => goals(false)), any = createMemo(() => items().some((y) => y.type === 'goal')); return <section class="won"><Show when={any()} fallback={<div class="none1"><h2>첫 목표를 적어보세요</h2><p>왜 하고 싶은지부터 적고, 거기까지 갈 계획과 반복할 일을 붙이면 돼요.</p></div>}><Show when={l().length || p.mine}><h2>{p.t}</h2><Show when={l().length} fallback={<p class="note">진행 중인 목표가 없어요.</p>}><Cards ids={l()} go={p.go} /></Show></Show></Show></section> },
  won: (p) => { const l = createMemo(() => goals(true)); return <Show when={l().length || p.mine}><section class="won past"><h2>{p.t}</h2><Show when={l().length} fallback={<p class="note">완료로 바꾼 목표가 여기에 모여요.</p>}><Cards ids={l()} go={p.go} /></Show></section></Show> },
  soon: (p) => { const l = planList((x) => x.type === 'plan' && x.date && x.date.slice(0, 10) > today(), byDate); return <Rows {...p} ids={l().slice(0, 8)} none="날짜를 정한 계획이 여기에 나와요." /> },
  worry: (p) => { const l = createMemo(() => ids(items().filter((x) => x.type === 'worry' && x.status !== 'done' && alive(x)))); return <Rows {...p} ids={l()} none="적어 둔 고민이 없어요." /> },
  fav: (p) => { const l = createMemo(() => ids(items().filter((x) => x.fav).sort((a, b) => a.fav - b.fav))); return <Rows {...p} ids={l()} none="페이지에서 별을 누르면 여기에 모여요." /> },
  // items()는 제목이나 글만 바뀌면 그대로라서, 고친 시각은 항목마다 읽는다
  recent: (p) => { const l = createMemo(() => ids(items().map((x) => find(x.id) ?? x).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8))); return <Rows {...p} ids={l()} none="아직 고친 것이 없어요." /> },
}
const shown = () => homeOf(find('gps'))
function Edit() {
  // 누른 버튼이 사라져도 키보드와 Esc가 이 창에 남게 한다
  let box; const set = (home) => { update('gps', { home }); setTimeout(() => box?.isConnected && !box.contains(document.activeElement) && box.focus()) }, move = (k, n) => { const l = [...shown()], i = l.indexOf(k); l.splice(i, 1); l.splice(i + n, 0, k); set(l) }, rest = () => Object.keys(HOME).filter((k) => !shown().includes(k))
  return <div class="hed" ref={box} tabindex="-1"><Show when={shown().length}><h3>보이는 것</h3></Show><ul><For each={shown()}>{(k, i) => <li><span>{HOME[k]}</span><IconBtn label={`${HOME[k]} 위로`} d={ic.up} off={!i()} onClick={() => move(k, -1)} /><IconBtn label={`${HOME[k]} 아래로`} d={ic.down} off={i() === shown().length - 1} onClick={() => move(k, 1)} /><IconBtn label={`${HOME[k]} 빼기`} d={ic.x} onClick={() => set(shown().filter((j) => j !== k))} /></li>}</For></ul>
    <Show when={rest().length}><h3>더 넣을 수 있는 것</h3><div class="opts"><For each={rest()}>{(k) => <button onClick={() => set([...shown(), k])}><I d={ic.plus} /><span>{HOME[k]}</span></button>}</For></div></Show><Show when={find('gps')?.home}><hr /><div class="opts"><button onClick={() => set(null)}><I d={ic.back} /><span>처음 구성으로</span></button></div></Show></div>
}

export default function Home(p) {
  const ex = createMemo(untouched), list = createMemo(shown), edit = (e) => pop(e.currentTarget, () => <Edit />, { label: '홈 편집' })
  const clear = () => { const l = untouched(); remove(l); say('예시를 휴지통으로 보냈어요', () => restore(l)) }
  return <div class="page home"><header><Show when={p.wide}><IconBtn label="메뉴 펴기" d={ic.menu} onClick={p.fold} /></Show><h1 class="ds-h1">홈</h1><button class="btn" onClick={edit}><I d={ic.gear} />편집</button><button class="ds-btn ds-btn--primary" onClick={p.add}><I d={ic.plus} />새 목표</button></header>
    <Show when={ex().length}><p class="note ex">둘러볼 수 있게 예시를 넣어 두었어요.<button onClick={clear}>예시 지우기</button></p></Show>
    <For each={list()} fallback={<p class="note">홈이 비어 있어요. 편집에서 보일 것을 골라 주세요.</p>}>{(k) => <Dynamic component={SECTION[k]} t={HOME[k]} go={p.go} mine={!!find('gps')?.home} />}</For></div>
}
