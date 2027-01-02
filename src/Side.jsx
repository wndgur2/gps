import { createSignal, createMemo, For, Show } from 'solid-js'
import { items, tree, find, peek, name, josa, create, draft, notDraft, update, remove, restore, copyOf, related, status, ctx, ops, trashed, rawOf, destroy } from './store'
import { I, ic, IconBtn, Mark, Cover, menu, askText, copyText, say, pickPage, pickIcon, confirm } from './ui'

const saved = (k) => { const [s, set] = createSignal(new Set(JSON.parse(localStorage[k] ?? '[]'))); return [(i) => s().has(i), (i, v) => { const n = new Set(s()); (v ?? !n.has(i)) ? n.add(i) : n.delete(i); set(n); localStorage[k] = JSON.stringify([...n]) }] }
const [isOpen, flip] = saved('tree')
export const url = (id) => location.origin + '/#' + id
// 목표를 지우면 그 목표에만 딸린 계획, 시스템, 고민도 함께 지운다
export function drop(i, go) {
  notDraft(i)
  const x = peek(i), own = x.type === 'goal' ? related(i).filter((y) => peek(y).type !== 'goal' && related(y, 'goal').length === 1) : [], kids = ops.family(i, ctx).length + own.length
  if (go && location.hash.slice(1).split('/')[0] === i) go(x.parent && peek(x.parent) ? x.parent : x.type !== 'goal' && ops.isGps(x) ? related(i, 'goal')[0] ?? 'gps' : ''); remove([i, ...own])
  say(kids ? `${josa(name(x), '과', '와')} 딸린 항목 ${kids}개를 휴지통으로 보냈어요` : `${josa(name(x), '을', '를')} 휴지통으로 보냈어요`, () => { restore([i, ...own]); go?.(i) })
}
export const moveTo = (at, id) => { const no = new Set([id, ...ops.family(id, ctx)]), from = peek(id).parent ?? null; pickPage(at, (to) => { update(id, { parent: to === '' ? null : to }); flip(to, true); say(`'${name(peek(to))}' 아래로 옮겼어요`, () => update(id, { parent: from })) }, { not: no, only: (y) => !(peek(id).type === 'db' && y.type === 'db') }) }
export const itemMenu = (at, id, go) => { const x = () => find(id) ?? {}, gps = ops.isGps(x()); menu(at, () => [{ t: x().fav ? '즐겨찾기에서 빼기' : '즐겨찾기', icon: ic.star, f: () => update(id, { fav: x().fav ? null : Date.now() }) }, { t: '이름 바꾸기', icon: ic.text, f: () => askText(at, { label: '이름', v: x().title }, (title) => update(id, { title })) }, { t: '아이콘 바꾸기', icon: ic.image, f: () => setTimeout(() => pickIcon(at, (icon) => update(id, { icon }), x().icon)) }, { t: '복제', icon: ic.copy, f: () => { const n = copyOf(id); say('복제했어요'); go(n) } }, { t: '링크 복사', icon: ic.link, f: () => copyText(url(id)) }, !gps && { t: '옮기기', icon: ic.move, f: () => setTimeout(() => moveTo(at, id)) }, !gps && x().parent && { t: '맨 위로 꺼내기', icon: ic.up, f: () => update(id, { parent: null }) }, '-', { t: '삭제', icon: ic.trash, danger: true, f: () => drop(id, go) }], { label: name(x()), find: false }) }

let held = null
function Node(p) {
  const x = createMemo((l) => find(p.id) ?? l), kids = () => x().type === 'db' ? [] : tree().get(p.id) ?? [], [over, setOver] = createSignal('')
  const at = (e) => { const r = e.currentTarget.getBoundingClientRect(), y = (e.clientY - r.top) / r.height; return y < .28 ? 'top' : y > .72 && !isOpen(p.id) ? 'end' : 'in' }
  const put = (e) => { e.preventDefault(); e.stopPropagation(); const w = at(e), id = held; setOver(''); held = null; if (!id || id === p.id || ops.family(id, ctx).includes(p.id)) return
    const me = peek(id), to = x(), goal = ops.isGps(to), db = me.type === 'db' && to.type === 'db'
    // 목표는 목표끼리 순서만 바꾸고, 페이지는 목표 안으로 들어간다. 데이터베이스는 데이터베이스 안에 넣지 않는다.
    if (ops.isGps(me) ? !goal : w === 'in' && db) return
    if (ops.isGps(me) ? false : w === 'in' || goal) { update(id, { parent: p.id }); return flip(p.id, true) } const l = (goal ? items().filter((y) => y.type === 'goal').map((y) => y.id) : tree().get(to.parent ?? '') ?? []).filter((i) => i !== id), i = l.indexOf(p.id) + (w === 'end' ? 1 : 0), a = peek(l[i - 1]), b = peek(l[i]); update(id, { ...(!goal && { parent: to.parent ?? null }), order: !a ? (b?.order ?? 0) - 1 : !b ? a.order + 1 : (a.order + b.order) / 2 }) }
  return <><div class={'row nd ' + over()} classList={{ cur: p.cur() === p.id }} style={{ '--d': p.d ?? 0 }} draggable={!p.flat} onDragStart={(e) => { held = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name(x())) }} onDragEnd={() => held = null} onDragOver={(e) => { if (held && !p.flat) { e.preventDefault(); setOver(at(e)) } }} onDragLeave={() => setOver('')} onDrop={(e) => !p.flat && put(e)} onContextMenu={(e) => { e.preventDefault(); itemMenu(e.currentTarget, p.id, p.go) }}>
    <button class="arw" aria-expanded={isOpen(p.id)} aria-label={`${name(x())} 하위 페이지`} disabled={!kids().length || p.flat} onClick={() => flip(p.id)} /><button class="nm1" aria-current={p.cur() === p.id ? 'page' : undefined} onClick={() => p.go(p.id)}><Show when={x().type === 'goal' && !x().icon} fallback={<Mark x={x()} />}><Cover g={x()} class="thumb" /></Show><span>{name(x())}</span></button>
    <span class="hv"><IconBtn label={`${name(x())} 메뉴`} d={ic.more} onClick={(e) => itemMenu(e.currentTarget, p.id, p.go)} /><Show when={x().type !== 'db'}><IconBtn label={`${name(x())} 아래에 페이지 추가`} d={ic.plus} onClick={() => { flip(p.id, true); p.go(create({ type: 'page', parent: p.id }).id) }} /></Show></span></div>
    <Show when={isOpen(p.id) && !p.flat}><For each={kids()}>{(i) => <Node id={i} d={(p.d ?? 0) + 1} cur={p.cur} go={p.go} />}</For></Show></>
}
const Sec = (p) => { const [shut, f] = saved('sec'); return <section><h3><button aria-expanded={!shut(p.k)} onClick={() => f(p.k)}>{p.t}</button><Show when={p.add}><span class="hv"><IconBtn label={p.addT} d={ic.plus} onClick={p.add} /></span></Show></h3><Show when={!shut(p.k)}>{p.children}</Show></section> }
const SAY = { saving: '저장 중', busy: '동기화 중', ok: '동기화됨', off: '오프라인, 이 기기에 저장됨', out: '로그인이 필요해요', saved: '이 기기에 저장됨', error: '저장하지 못했어요' }
export default function Side(p) {
  const favs = createMemo(() => items().filter((x) => x.fav).sort((a, b) => a.fav - b.fav).map((x) => x.id)), goals = createMemo(() => items().filter((x) => x.type === 'goal').map((x) => x.id)), L = (l) => <For each={l()}>{(i) => <Node id={i} cur={p.cur} go={p.go} flat={l === favs} />}</For>
  const Top = (t) => <button class="row" aria-current={p.cur() === t.k ? 'page' : undefined} onClick={() => t.f ? t.f() : p.go(t.k)}><I d={t.d} /><span>{t.t}</span><Show when={t.h}><kbd>{t.h}</kbd></Show></button>
  return <nav class="side" aria-label="메뉴"><div class="list"><Top k="search" t="검색" d={ic.search} h={p.mac ? '⌘K' : 'Ctrl K'} f={p.search} /><Top k="" t="모든 목표" d={ic.grid} /><Top k="gps" t="GPS" d={ic.db} /><Top k="graph" t="그래프" d={ic.graph} /></div>
    <Show when={favs().length}><Sec k="fav" t="즐겨찾기">{L(favs)}</Sec></Show><Sec k="goal" t="목표" add={p.addGoal} addT="새 목표">{L(goals)}</Sec>
    <Sec k="page" t="페이지" add={() => p.go(draft({ type: 'page' }).id)} addT="새 페이지"><div onDragOver={(e) => held && e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (held && !ops.isGps(peek(held))) update(held, { parent: null }); held = null }}><For each={tree().get('') ?? []}>{(i) => <Node id={i} cur={p.cur} go={p.go} />}</For><button class="row quiet" onClick={(e) => p.addMenu(e.currentTarget)}><I d={ic.plus} /><span>새로 만들기</span></button></div></Sec>
    <div class="foot"><Top k="trash" t="휴지통" d={ic.trash} /><button class="row" onClick={(e) => p.settings(e.currentTarget)}><I d={ic.gear} /><span>설정</span></button><p class="st" role="status">{SAY[status()]}</p></div></nav>
}
const ago = (t) => { const n = Math.floor((Date.now() - t) / 864e5); return n < 1 ? '오늘' : n < 2 ? '어제' : `${n}일 전` }
export function Trash(p) {
  const [q, setQ] = createSignal(''), l = createMemo(() => trashed().filter((i) => name(rawOf(i)).toLowerCase().includes(q().trim().toLowerCase()))), [max, setMax] = createSignal(100)
  const kill = async (ids, t) => await confirm({ t, d: '완전히 지우면 되돌릴 수 없어요.', ok: '완전히 지우기', danger: true }) && (destroy(ids), say('완전히 지웠어요'))
  return <div class="page trash"><header><h1 class="ds-h1">휴지통</h1><Show when={trashed().length}><button class="ds-btn" onClick={() => kill(trashed(), `휴지통에 있는 ${trashed().length}개를 모두 지울까요?`)}>비우기</button></Show></header><p class="note">지운 지 30일이 지나면 완전히 지워져요.</p><Show when={trashed().length > 7}><input class="ds-input" type="search" aria-label="휴지통에서 찾기" placeholder="휴지통에서 찾기" onInput={(e) => setQ(e.target.value)} /></Show>
    <div class="tr"><For each={l().slice(0, max())} fallback={<p class="note">{q() ? '찾는 것이 없어요.' : '비어 있어요.'}</p>}>{(i) => { const x = () => rawOf(i) ?? {}; return <div><Mark x={x()} /><span><b>{name(x())}</b><small>{[x().parent && rawOf(x().parent) && name(rawOf(x().parent)), ago(x().deletedAt)].filter(Boolean).join(', ')}</small></span><button class="btn" onClick={() => { restore([i]); say('되살렸어요', () => p.go(i), '열기') }}>되살리기</button><IconBtn label={`${name(x())} 완전히 지우기`} d={ic.trash} onClick={() => kill([i], `${josa(name(x()), '을', '를')} 완전히 지울까요?`)} /></div> }}</For><Show when={l().length > max()}><button class="btn" onClick={() => setMax(max() + 200)}>더 보기</button></Show></div></div>
}
