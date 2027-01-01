import { createSignal, createMemo, createEffect, onMount, For, Show } from 'solid-js'
import { items, name, find, KINDS, pathOf, create, ctx, peek } from './store'
import { plainText } from '../shared/blocks.js'
import { I, ic, Mark, say } from './ui'
const body = new WeakMap(), textIn = (x) => { const b = x.blocks; if (!b?.length) return ''; let t = body.get(b); if (t === undefined) body.set(b, t = plainText(b, (i) => name(ctx.raw(i)))); return t }
// 맥 파일 이름처럼 풀어 쓴 한글도 같은 글자로 본다
const norm = (t) => t.normalize('NFC').toLowerCase()
const recent = () => JSON.parse(localStorage.recent ?? '[]')
export const visited = (id) => { if (id && id !== recent()[0]) localStorage.recent = JSON.stringify([id, ...recent().filter((i) => i !== id)].slice(0, 20)) }
// 제목이 맞는 것을 먼저, 그다음 본문에서 찾은 것을 보여준다
export default function Find(p) {
  let box; const [q, setQ] = createSignal(''), [hi, setHi] = createSignal(0), [kind, setKind] = createSignal('')
  const hits = createMemo(() => { const s = norm(q().trim()), ok = (x) => !kind() || x.type === kind(); if (!s) { const seen = recent().filter((i) => peek(i) && ok(peek(i))), rest = items().filter((x) => ok(x) && !seen.includes(x.id)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30 - seen.length).map((x) => x.id); return [...seen, ...rest].map((id) => ({ id })) }
    const a = [], b = [], w = s.split(/\s+/); for (const y of [find('gps'), ...items()]) { const x = ctx.raw(y.id) ?? y; if (!ok(x)) continue; const t = norm(name(x)), as = t + (x.type === 'db' ? ' 데이터베이스 database db' : ''); if (w.every((k) => t.includes(k))) a.push({ id: x.id, r: t.startsWith(s) ? 0 : 1 }); else if (w.every((k) => as.includes(k))) a.push({ id: x.id, r: 2 }); else { const c = textIn(x), l = c.toLowerCase(); if (w.every((k) => l.includes(k) || t.includes(k))) { const i = Math.max(0, l.indexOf(w.find((k) => l.includes(k)))); b.push({ id: x.id, s: (i > 24 ? '…' : '') + c.slice(Math.max(0, i - 24), i + 90).replace(/\n/g, ' ') }) } } } return [...a.sort((x, y) => x.r - y.r), ...b].slice(0, 60) })
  const fresh = () => q().trim() ? (kind() && kind() !== 'db' ? [kind()] : ['page', 'plan', 'worry']).map((as) => ({ make: q().trim(), as })) : [], all = createMemo(() => [...hits(), ...fresh()])
  // 계획, 시스템, 고민은 보던 화면을 떠나지 않고 적는다. 목표를 보고 있었으면 그 목표에 잇는다.
  const to = (k) => ['plan', 'system', 'worry'].includes(k) && find(p.goal)
  const go = (h, full) => { p.close(); if (!h.make) return p.go(h.id, full); const gps = !['page', 'db'].includes(h.as), g = to(h.as), { id } = create({ type: h.as, title: h.make, ...(gps && { status: ['goal', 'system'].includes(h.as) ? 'doing' : 'todo' }), ...(g && { links: [g.id] }) }); if (!gps || h.as === 'goal') return p.go(id); say(g ? `'${name(g)}'에 적었어요` : `${KINDS[h.as]}에 적었어요`, () => p.go(id), '열기') }
  createEffect(() => { q(); kind(); setHi(0) }); onMount(() => box.showModal())
  const key = (e) => { if (e.isComposing) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = all().length; if (!n) return; setHi((hi() + (e.key === 'ArrowDown' ? 1 : n - 1)) % n); document.getElementById('hit-' + hi())?.scrollIntoView({ block: 'nearest' }) } else if (e.key === 'Enter') { e.preventDefault(); const h = all()[hi()]; if (h) go(h) } }
  return <dialog class="find" ref={box} aria-label="검색" onClose={p.close} onClick={(e) => e.target === box && box.close()}><div><label class="fq1"><I d={ic.search} /><input autofocus role="combobox" aria-expanded="true" aria-controls="hits" aria-activedescendant={'hit-' + hi()} aria-label="검색" placeholder="찾거나 새로 적기" value={q()} onInput={(e) => setQ(e.target.value)} onKeyDown={key} /><select aria-label="유형" onChange={(e) => setKind(e.target.value)}><option value="">전체</option><For each={Object.entries(KINDS)}>{([k, t]) => <option value={k}>{t}</option>}</For></select></label>
    <div class="opts" id="hits" role="listbox"><Show when={!q().trim() && hits().length}><h3>최근</h3></Show><For each={all()} fallback={<p>아직 아무것도 없어요</p>}>{(h, i) => <button role="option" id={'hit-' + i()} aria-selected={hi() === i()} onPointerMove={() => setHi(i())} onClick={() => go(h)}><Show when={h.make} fallback={<><Mark x={find(h.id)} /><span><b>{name(find(h.id))}</b><Show when={h.s}><small>{h.s}</small></Show></span><small class="wh">{pathOf(h.id).map((j) => name(find(j))).join(' / ') || KINDS[find(h.id)?.type]}</small></>}><I d={ic.plus} /><span>'{h.make}' {KINDS[h.as]} 만들기<Show when={to(h.as)}>{(g) => <small>{name(g())}에 연결돼요</small>}</Show></span></Show></button>}</For></div></div></dialog>
}
