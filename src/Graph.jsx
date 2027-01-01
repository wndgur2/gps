import { createSignal, createMemo, createEffect, onCleanup, For, Show, on, untrack } from 'solid-js'
import { forceSimulation, forceLink, forceManyBody, forceX, forceY, forceCollide } from 'd3-force'
import { items, graph, name, KINDS, STATUS, isGps, find, peek, wordsChanged } from './store'
import { I, ic, IconBtn, Mark, Finder } from './ui'

const memo = new Map(); let view = null // 다시 열어도 자리가 그대로
const R = { goal: 30, plan: 9, system: 10, worry: 9, page: 8, db: 11 }, imgs = new Map()
// 캔버스는 CSS 변수를 못 읽으므로 이끼 색을 실제 값으로 바꿔 쓴다
const tones = () => { const e = document.createElement('i'); document.body.append(e); const t = Object.fromEntries(Object.entries({ ink: 'ink', bg: 'bg', plan: 'accent', system: 'info-ink', worry: 'ink-3' }).map(([k, v]) => { e.style.color = `var(--ds-${v})`; return [k, getComputedStyle(e).color] })); t.font = getComputedStyle(document.body).fontFamily; e.remove(); return t }

export default function Graph(p) {
  const [off, setOff] = createSignal(new Set()), [sel, setSel] = createSignal(null); let c, api = {}, tone = tones(), pick = null, close = new Set()
  const net = createMemo(() => { const nodes = items().filter((x) => !off().has(x.type)), ids = new Set(nodes.map((x) => x.id)), edges = graph().edges.filter((e) => ids.has(e.source) && ids.has(e.target)); return { nodes, edges, key: nodes.map((x) => x.id + x.type).join() + edges.map((e) => e.source + e.target + e.kind).join() } })
  const near = createMemo(() => { const s = sel(); return s ? net().edges.flatMap((e) => e.source === s ? [[e.target, e.kind]] : e.target === s ? [[e.source, e.kind]] : []) : [] }), key = createMemo(() => net().key)
  createEffect(on(key, () => {
    const { nodes, edges } = untrack(net)
    const ctx = c.getContext('2d'); let w = 0, h = 0, raf = 0, hover = null, t = view
    const ns = nodes.map((x) => ({ id: x.id, type: x.type, r: R[x.type], ...memo.get(x.id) })), by = new Map(ns.map((n) => [n.id, n])), es = edges.map((e) => ({ ...e })), fresh = ns.some((n) => n.x == null)
    // 이름표까지 하나의 상자로 보고 서로 밀어낸다
    const wide = (n) => Math.min(name(peek(n.id)).length, 17) * (n.type === 'goal' ? 7.2 : 6) + 6
    const apart = (al) => { if (ns.length > 260) return; for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) { const a = ns[i], b = ns[j], dx = b.x - a.x, dy = (b.y + b.r / 2) - (a.y + a.r / 2), ox = Math.max(wide(a), a.r) + Math.max(wide(b), b.r) - Math.abs(dx), oy = a.r + b.r + 30 - Math.abs(dy); if (ox > 0 && oy > 0) { const m = Math.min(1, al + .25) * .25; if (ox < oy) { const q = (dx < 0 ? -1 : 1) * ox * m; a.x -= q; b.x += q } else { const q = (dy < 0 ? -1 : 1) * oy * m; a.y -= q; b.y += q } } } }
    const sim = forceSimulation(ns).force('l', forceLink(es).id((n) => n.id).distance((e) => e.source.type === 'goal' && e.target.type === 'goal' ? 190 : 105).strength(.5)).force('c', forceManyBody().strength((n) => n.type === 'goal' ? -900 : -260)).force('x', forceX().strength(.05)).force('y', forceY().strength(.07)).force('o', forceCollide((n) => n.r + 20)).force('t', apart).stop()
    sim.tick(fresh ? Math.min(300, Math.ceil(60000 / (ns.length + 1))) : 0); const keep = () => ns.forEach((n) => memo.set(n.id, { x: n.x, y: n.y })); keep()
    const fit = () => { if (!ns.length) { t = { x: w / 2, y: h / 2, k: 1 }; return } const X = ns.map((n) => n.x), Y = ns.map((n) => n.y), a = Math.min(...X) - 80, b = Math.max(...X) + 80, p = Math.min(...Y) - 110, q = Math.max(...Y) + 70, k = Math.min(1.5, Math.max(.15, Math.min(w / (b - a), h / (q - p)))); t = { k, x: w / 2 - k * (a + b) / 2, y: h / 2 - k * (p + q) / 2 } }
    const pic = (src) => { if (!imgs.has(src)) { const i = new Image(); i.onload = ask; i.src = src; imgs.set(src, i) } const i = imgs.get(src); return i.complete && i.naturalWidth ? i : null }
    const draw = () => {
      raf = 0; if (!t) return; view = t; const sel = pick, near = close, { ink, bg, plan, system, worry } = tone, dpr = devicePixelRatio || 1, focus = hover && !sel ? new Set([hover, ...es.flatMap((e) => e.source.id === hover ? [e.target.id] : e.target.id === hover ? [e.source.id] : [])]) : sel ? near : null
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); ctx.translate(t.x, t.y); ctx.scale(t.k, t.k)
      const s = 1 / t.k
      for (const e of es) { const on = !focus || ((e.source.id === (sel ?? hover)) || (e.target.id === (sel ?? hover))); ctx.globalAlpha = on ? (focus ? .9 : .32) : .07; ctx.strokeStyle = ink; ctx.lineWidth = (focus && on ? 1.8 : 1.2) * s; ctx.setLineDash(e.kind === 'mention' ? [5 * s, 4 * s] : []); ctx.beginPath(); ctx.moveTo(e.source.x, e.source.y); ctx.lineTo(e.target.x, e.target.y); ctx.stroke() }
      ctx.setLineDash([])
      const boxes = [], order = [...ns].sort((a, b) => (b.type === 'goal') - (a.type === 'goal'))
      for (const n of order) {
        const x = peek(n.id); if (!x) continue; const on = !focus || focus.has(n.id), dim = on ? 1 : .16; ctx.globalAlpha = 1; ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 2, 0, 7); ctx.fill(); ctx.globalAlpha = dim
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, 7)
        if (n.type === 'goal') { const i = x.cover && pic(x.cover); if (i) { ctx.save(); ctx.clip(); const z = Math.min(i.naturalWidth, i.naturalHeight); ctx.drawImage(i, (i.naturalWidth - z) / 2, (i.naturalHeight - z) / 2, z, z, n.x - n.r, n.y - n.r, n.r * 2, n.r * 2); ctx.restore() } else { ctx.fillStyle = x.accent; ctx.fill() } }
        else if (n.type === 'plan') { ctx.fillStyle = plan; if (x.status === 'done') ctx.globalAlpha = dim * .45; ctx.fill(); ctx.globalAlpha = dim }
        else if (n.type === 'system') { ctx.lineWidth = 5; ctx.strokeStyle = system; ctx.beginPath(); ctx.arc(n.x, n.y, n.r - 2.5, 0, 7); ctx.stroke() }
        else if (n.type === 'page' || n.type === 'db') { const a = n.r * .9; ctx.beginPath(); ctx.roundRect(n.x - a, n.y - a, a * 2, a * 2, 4); ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = n.type === 'db' ? 4 : 2; ctx.strokeStyle = worry; ctx.stroke() }
        else { ctx.lineWidth = 2; ctx.setLineDash([3.5, 3]); ctx.strokeStyle = worry; ctx.stroke(); ctx.setLineDash([]) }
        if (n.id === sel) { ctx.lineWidth = 2.5 * s; ctx.strokeStyle = ink; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 5, 0, 7); ctx.stroke() }
        if (n.type === 'goal' || t.k > .72 || (focus && on)) { const big = n.type === 'goal', z = (big ? 15 : 12.5) * Math.max(s, big ? .8 : .85); ctx.font = `${big ? 700 : 500} ${z}px ${tone.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; let l = name(x); if (l.length > 17 && !(focus && on)) l = l.slice(0, 16) + '…'; const W = ctx.measureText(l).width / 2, B = [n.x - W, n.y + n.r + 5, n.x + W, n.y + n.r + 5 + z * 1.2]; if (!(focus && on) && boxes.some((o) => o[0] < B[2] && o[2] > B[0] && o[1] < B[3] && o[3] > B[1])) continue; boxes.push(B); ctx.lineWidth = 4 * s; ctx.lineJoin = 'round'; ctx.strokeStyle = bg; ctx.strokeText(l, n.x, n.y + n.r + 5); ctx.fillStyle = ink; ctx.fillText(l, n.x, n.y + n.r + 5) }
      }
      ctx.globalAlpha = 1
    }
    const ask = () => { raf ||= requestAnimationFrame(draw) }
    sim.on('tick', () => { keep(); ask() })
    const ro = new ResizeObserver(() => { const r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1, ow = w, oh = h; w = r.width; h = r.height; c.width = w * dpr; c.height = h * dpr; if (!t || (!ow && fresh)) fit(); else if (ow) { t = { ...t, x: t.x + (w - ow) / 2, y: t.y + (h - oh) / 2 } } draw() }); ro.observe(c)
    const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }, hit = ([x, y]) => { const X = (x - t.x) / t.k, Y = (y - t.y) / t.k; let best = null, d = Infinity; for (const n of ns) { const q = Math.hypot(n.x - X, n.y - Y) - Math.max(n.r, 16 / t.k); if (q < 0 && q < d) { d = q; best = n } } return best }
    const zoom = (k, [x, y]) => { k = Math.max(.15, Math.min(4, t.k * k)); t = { k, x: x - (x - t.x) * k / t.k, y: y - (y - t.y) * k / t.k }; ask() }
    const pts = new Map(); let drag = null, moved = 0
    const down = (e) => { c.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); if (pts.size === 1) { drag = hit(at(e)); moved = 0 } else { if (drag) { drag.fx = drag.fy = null; drag = null } moved = 99 } }
    const mv = (e) => {
      const p = at(e), o = pts.get(e.pointerId); if (!o) { const n = hit(p)?.id ?? null; if (n !== hover) { hover = n; c.style.cursor = n ? 'pointer' : 'grab'; ask() } return }
      if (pts.size === 2) { const q = [...pts].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(o[0] - q[0], o[1] - q[1]), b = Math.hypot(p[0] - q[0], p[1] - q[1]); t = { ...t, x: t.x + (p[0] - o[0]) / 2, y: t.y + (p[1] - o[1]) / 2 }; if (a > 0) zoom(b / a, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) }
      else { moved += Math.hypot(p[0] - o[0], p[1] - o[1]); if (drag && moved > 5) { drag.fx = (p[0] - t.x) / t.k; drag.fy = (p[1] - t.y) / t.k; if (sim.alphaTarget() === 0) sim.alphaTarget(.2).restart() } else if (!drag) { t = { ...t, x: t.x + p[0] - o[0], y: t.y + p[1] - o[1] }; ask() } }
      pts.set(e.pointerId, p)
    }
    const up = (e) => { if (!pts.delete(e.pointerId)) return; if (drag) { drag.fx = drag.fy = null; sim.alphaTarget(0) } if (e.type === 'pointerup' && moved <= 5 && !pts.size) setSel(drag?.id ?? null); if (!pts.size) drag = null }
    const wheel = (e) => { e.preventDefault(); if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 50 && !e.deltaX) zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0018)), at(e)); else { t = { ...t, x: t.x - e.deltaX, y: t.y - e.deltaY }; ask() } }
    const leave = () => { if (hover) { hover = null; ask() } }, dbl = (e) => { const n = hit(at(e)); if (n) p.go(n.id) }
    const ev = { pointerdown: down, pointermove: mv, pointerup: up, pointercancel: up, pointerleave: leave, dblclick: dbl }; for (const k in ev) c.addEventListener(k, ev[k]); c.addEventListener('wheel', wheel, { passive: false })
    api = { ask, zoom: (k) => zoom(k, [w / 2, h / 2]), fit: () => { fit(); ask() }, center: (id) => { const n = by.get(id); if (n) { const k = Math.max(t.k, 1); t = { k, x: w / 2 - n.x * k, y: h / 2 - n.y * k }; ask() } }, where: (id) => { const n = by.get(id); return n && [n.x * t.k + t.x, n.y * t.k + t.y] } }
    if (location.search.includes('test')) window.__graph = api
    onCleanup(() => { sim.stop(); ro.disconnect(); cancelAnimationFrame(raf); for (const k in ev) c.removeEventListener(k, ev[k]); c.removeEventListener('wheel', wheel) })
  }))
  createEffect(() => { pick = sel(); close = new Set([pick, ...near().map(([i]) => i)]); items(); wordsChanged(); api.ask?.() })
  const flip = () => { tone = tones(); api.ask?.() }; addEventListener('theme', flip); onCleanup(() => removeEventListener('theme', flip))
  const x = () => find(sel()), to = (i) => { setSel(i); api.center(i) }
  return <div class="graph"><canvas ref={c} role="img" aria-label={`항목 ${net().nodes.length}개와 연결 ${net().edges.length}개. 찾기에서 항목을 고르면 연결된 것을 읽을 수 있어요.`} />
    <div class="gtop"><h1 class="ds-h1">그래프</h1><div class="kinds" role="group" aria-label="보이는 유형"><For each={Object.entries(KINDS)}>{([k, t]) => <button class="btn" aria-pressed={!off().has(k)} onClick={() => { const n = new Set(off()); n.has(k) ? n.delete(k) : n.add(k); setOff(n) }}>{k === 'goal' ? <i class="mark m-goal" /> : <Mark x={{ type: k }} />}{t}</button>}</For></div><Finder ids={net().nodes.map((y) => y.id)} pick={to} /></div>
    <div class="gzoom"><IconBtn label="확대" d={ic.plus} onClick={() => api.zoom(1.3)} /><IconBtn label="축소" d={ic.minus} onClick={() => api.zoom(1 / 1.3)} /><IconBtn label="전체 보기" d={ic.fit} onClick={() => api.fit()} /></div>
    <Show when={x() && !off().has(x().type)}><aside aria-live="polite"><small>{KINDS[x().type]}{isGps(x()) ? ', ' + STATUS[x().status] : ''}</small><h2>{name(x())}</h2><button class="ds-btn ds-btn--primary ds-btn--sm" onClick={() => p.go(x().id)}>열기</button>
      <div class="nb"><For each={near()} fallback={<p class="note">아직 이어진 항목이 없어요.</p>}>{([i, k]) => <button onClick={() => to(i)}><Mark x={find(i)} /><span>{name(find(i))}</span><Show when={k === 'mention'}><small>언급</small></Show></button>}</For></div></aside></Show>
    <Show when={!net().nodes.length}><p class="note gempty">보여줄 항목이 없어요.</p></Show></div>
}
