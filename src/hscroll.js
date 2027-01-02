// 앱 전체가 함께 쓰는 가로 스크롤 막대 하나. 마우스를 올리거나 옆으로 밀 때만 그 영역의 아래에 뜬다.
// 어디에 붙일지는 style.css의 '가로 스크롤' 묶음에서 --hs로 정한다. 글 속 표처럼 편집기가 그리는 것에도 DOM을 건드리지 않고 붙는다.
const bar = document.createElement('div'), thumb = document.createElement('i'); bar.className = 'hbar'; bar.ariaHidden = 'true'; bar.append(thumb)
let box = null, drag = null, over = false, timer
const wide = (e) => e.scrollWidth > e.clientWidth + 1, kind = (e) => +getComputedStyle(e).getPropertyValue('--hs')
const find = (e) => { for (; e instanceof Element && e !== document.body; e = e.parentElement) if (wide(e) && kind(e)) return e; return null }
// 탭과 도구 줄에는 막대가 글자를 가리므로 띄우지 않고, 올려 둔 동안 마우스 휠로 옆으로 민다. 끝에 닿으면 페이지가 밀린다
let strip = null
const wheel = (e) => { if (e.deltaX || e.ctrlKey || e.shiftKey) return; const s = e.currentTarget, x = s.scrollLeft; s.scrollLeft += e.deltaMode ? e.deltaY * 16 : e.deltaY; if (s.scrollLeft !== x) e.preventDefault() }
const roll = (e) => { if (e === strip) return; strip?.removeEventListener('wheel', wheel); strip = e; e?.addEventListener('wheel', wheel, { passive: false }) }
const size = new ResizeObserver(() => place()), at = new WeakMap()

function place() {
  if (!box) return
  const r = box.getBoundingClientRect(); let left = r.left + box.clientLeft, right = left + box.clientWidth, top = r.top, bottom = r.top + box.clientTop + box.clientHeight, z = 0
  if (!box.isConnected || !wide(box)) return hide()
  // 긴 표는 아래 끝이 화면 밖에 있으므로 막대를 보이는 곳의 아래에 둔다
  for (let e = box; e && e !== document.documentElement; e = e.parentElement) {
    const s = getComputedStyle(e); z = Math.max(z, +s.zIndex || 0); if (e === box || s.overflowY === 'visible') continue
    const c = e.getBoundingClientRect(); left = Math.max(left, c.left); right = Math.min(right, c.left + e.clientLeft + e.clientWidth); top = Math.max(top, c.top); bottom = Math.min(bottom, c.top + e.clientTop + e.clientHeight)
  }
  const w = right - left, all = box.scrollWidth, n = Math.max(36, w * box.clientWidth / all)
  bar.hidden = w < 60 || bottom - top < 24
  Object.assign(bar.style, { left: left + 'px', width: w + 'px', top: bottom - 12 + 'px', zIndex: z + 1 })
  thumb.style.width = n + 'px'; thumb.style.transform = `translateX(${(w - n) * Math.min(1, Math.max(0, box.scrollLeft / (all - box.clientWidth)))}px)`
}
function show(e) { clearTimeout(timer); if (box !== e) { if (box) size.unobserve(box); box = e; size.observe(e); if (!bar.isConnected) document.body.append(bar) } place(); if (box) bar.classList.add('on') }
function hide() { clearTimeout(timer); if (drag) return; bar.classList.remove('on'); if (box) size.unobserve(box); box = null; over = false }
const later = (ms) => { clearTimeout(timer); timer = setTimeout(hide, ms) }

addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse' || drag) return; if (bar.contains(e.target)) { over = true; return clearTimeout(timer) } let f = find(e.target); roll(f && kind(f) === 2 ? f : null); if (strip) f = null; over = !!f; if (f) show(f); else if (box) later(250) }, { passive: true })
document.documentElement.addEventListener('pointerleave', () => { over = false; if (box && !drag) later(250) })
addEventListener('resize', place)
addEventListener('scroll', (e) => {
  const t = e.target; if (t instanceof Element && t.scrollLeft !== (at.get(t) ?? 0)) { at.set(t, t.scrollLeft); if (t !== box && !drag && wide(t) && kind(t) === 1) { show(t); over = false } }
  if (!box) return; place(); if (!over && !drag) later(900)
}, { capture: true, passive: true })

bar.addEventListener('pointerdown', (e) => {
  if (e.button || !box) return; e.preventDefault(); const b = bar.getBoundingClientRect(), t = thumb.getBoundingClientRect(), k = (box.scrollWidth - box.clientWidth) / Math.max(1, b.width - t.width)
  if (e.target !== thumb) box.scrollLeft = (e.clientX - b.left - t.width / 2) * k
  drag = { x: e.clientX, from: box.scrollLeft, k }; bar.setPointerCapture(e.pointerId); bar.classList.add('drag')
})
bar.addEventListener('pointermove', (e) => { if (drag && box) box.scrollLeft = drag.from + (e.clientX - drag.x) * drag.k })
bar.addEventListener('lostpointercapture', () => { drag = null; bar.classList.remove('drag'); if (box) later(900) })

// 고른 보기 탭이 가장자리에 가려 있으면 보이게 민다
const last = new WeakMap()
addEventListener('click', () => setTimeout(() => { for (const s of document.querySelectorAll('.tabs2')) {
  const t = s.querySelector('[aria-selected=true]'); if (!t || last.get(s) === t) continue; last.set(s, t); if (!wide(s)) continue
  const a = s.getBoundingClientRect(), b = t.getBoundingClientRect(), pad = 32, by = b.left < a.left + pad ? b.left - a.left - pad : b.right > a.right - pad ? b.right - a.right + pad : 0; if (by) s.scrollBy({ left: by })
} }, 60))
