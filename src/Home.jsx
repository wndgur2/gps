import { createMemo, For, Show } from 'solid-js'
import { items, find, peek, related, opening, text, name, remove, restore, isOn, day, shortDate, today, lateBy, DAYS } from './store'
import { I, ic, IconBtn, Cover, Mark, say, use } from './ui'
import { Tick } from './Page'

// 예시 중 손대지 않은 것. 고친 예시나 내 항목과 이어진 목표는 딸린 것까지 남긴다.
const untouched = () => {
  const own = (i) => { const x = peek(i); return !x?.sample || x.updatedAt - x.createdAt > 1000 }, mine = new Set(items().filter((x) => x.type === 'goal' && (own(x.id) || related(x.id).some(own))).map((x) => x.id))
  return items().filter((x) => x.sample && !own(x.id) && !mine.has(x.id) && !related(x.id).some((i) => mine.has(i))).map((x) => x.id)
}

// 오늘: 오늘 요일의 시스템과, 날짜가 오늘이거나 지난 계획. 여기서 끝낸 계획은 화면을 떠날 때까지 남겨 둔다.
function Today(p) {
  const stay = new Set(), alive = (x) => { const g = related(x.id, 'goal'); return !g.length || g.some((i) => find(i)?.status !== 'done') }
  const list = createMemo(() => { const d = day(today()), l = items().filter((x) => alive(x) && (x.type === 'system' ? isOn(x, d) : x.type === 'plan' && x.date && x.date.slice(0, 10) <= today() && (x.status !== 'done' || stay.has(x.id)))); l.forEach((x) => x.type === 'plan' && stay.add(x.id)); return l.sort((a, b) => (a.type === 'system') - (b.type === 'system') || (a.date ?? '').localeCompare(b.date ?? '')).map((x) => x.id) })
  return <Show when={list().length}><section class="tdy"><h2>오늘 <small>{shortDate(today())} {DAYS[day(today()).getDay()]}요일</small></h2><ul><For each={list()}>{(i) => { const x = use(i), goals = () => related(i, 'goal').map((g) => name(find(g))).join(', ')
    return <li classList={{ done: x().status === 'done' }}><Show when={x().type === 'plan'} fallback={<span class="sy"><Mark x={x()} /></span>}><Tick x={x()} /></Show><button class="t" onClick={() => p.go(i)}><span>{name(x())}</span><small><Show when={lateBy(x())}><em class="late">{lateBy(x())}일 지남</em></Show>{goals()}</small></button></li> }}</For></ul></section></Show>
}

function Card(p) {
  const g = use(p.id), o = createMemo(() => opening(g().blocks)[0]), plans = createMemo(() => related(p.id, 'plan')), left = createMemo(() => plans().filter((y) => find(y)?.status !== 'done')), n = () => left()[0]
  const meta = () => [plans().length && `계획 ${plans().length}개 중 ${plans().length - left().length}개 완료`, g().date && g().status !== 'done' && `${shortDate(g().date)}까지`].filter(Boolean).join(', ')
  return <button class="card" onClick={() => p.go(p.id)}><Cover g={g()} class="photo" now /><b>{name(g())}</b><Show when={o()}><span class="w">{text(o())}</span></Show><Show when={n() && g().status !== 'done'}><span class="n"><Mark x={find(n())} />{name(find(n()))}</span></Show><Show when={meta()}><small>{meta()}</small></Show></button>
}

export default function Home(p) {
  const ex = createMemo(untouched), goals = createMemo(() => items().filter((y) => y.type === 'goal')), ids = (done) => goals().filter((y) => (y.status === 'done') === done).map((y) => y.id), open = createMemo(() => ids(false)), done = createMemo(() => ids(true))
  const clear = () => { const l = ex(); remove(l); say('예시를 휴지통으로 보냈어요', () => restore(l)) }
  return <div class="page home"><header><Show when={p.wide}><IconBtn label="메뉴 펴기" d={ic.menu} onClick={p.fold} /></Show><h1 class="ds-h1">모든 목표</h1><button class="ds-btn ds-btn--primary" onClick={p.add}><I d={ic.plus} />새 목표</button></header>
    <Show when={ex().length}><p class="note ex">둘러볼 수 있게 예시를 넣어 두었어요.<button onClick={clear}>예시 지우기</button></p></Show><Today go={p.go} />
    <Show when={goals().length} fallback={<div class="none1"><h2>첫 목표를 적어보세요</h2><p>왜 하고 싶은지부터 적고, 거기까지 갈 계획과 반복할 일을 붙이면 돼요.</p></div>}><div class="cards"><For each={open()}>{(i) => <Card id={i} go={p.go} />}</For></div></Show>
    <Show when={done().length}><section class="won"><h2>이룬 목표</h2><div class="cards"><For each={done()}>{(i) => <Card id={i} go={p.go} />}</For></div></section></Show></div>
}
