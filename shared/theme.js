// 테마 색. 고른 색 하나에서 밝은 화면과 어두운 화면의 이끼 강조색을 만든다.
// 계정마다 하나이고, 목록에 나오지 않는 항목(id theme, sync)의 accent에 담아 다른 항목처럼 동기화하고 이력을 남긴다.
export const BASE = '#386f3b'
export const THEMES = { [BASE]: '초록', '#1f7370': '청록', '#2f66a8': '파랑', '#4f56a6': '남색', '#7a4a9a': '보라', '#b0446f': '분홍', '#b3402b': '빨강', '#b85c1e': '주황', '#8f6b10': '노랑', '#5a5449': '먹색' }
/** 새 항목이 저절로 받는 색. 사람이 고른 색이 아니라서 테마 색을 따라간다. */
export const PLAIN = [BASE, '#3c6e8f']
/** '#ABC', 'aabbcc' 같은 표기를 '#aabbcc'로. 색이 아니면 null */
export const hexOf = (s) => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s).trim()); return m && '#' + (m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]).toLowerCase() }
export const themeSet = (hex) => ({ id: 'theme', set: { type: 'page', sync: true, accent: hex ?? BASE } })

const lin = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 })
const lum = (h) => { const [r, g, b] = lin(h); return .2126 * r + .7152 * g + .0722 * b }
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
// 눈에 보이는 밝기(l)만 바꾸고 색상은 지키려고 OKLCH로 계산한다
const toLch = (h) => { const [r, g, b] = lin(h), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b), A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s; return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)] }
function toHex(L, C, H) {
  for (let c = C; ; c = Math.max(0, c - .004)) {
    const A = c * Math.cos(H), B = c * Math.sin(H), l = (L + .3963377774 * A + .2158037573 * B) ** 3, m = (L - .1055613458 * A - .0638541728 * B) ** 3, s = (L - .0894841775 * A - 1.291485548 * B) ** 3
    const rgb = [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    if (c && rgb.some((v) => v < -.001 || v > 1.001)) continue
    return '#' + rgb.map((v) => { v = Math.min(1, Math.max(0, v)); return Math.round((v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055) * 255).toString(16).padStart(2, '0') }).join('')
  }
}
// 배경과 대비가 모자라면 모자란 만큼만 밝기를 옮긴다
const until = (hex, step, ok) => { let [l, c, h] = toLch(hex); for (let n = 0; n < 100 && !ok(hex); n++) hex = toHex(l = Math.min(1, Math.max(0, l + step)), c, h); return hex }
const WHITE = '#ffffff', INK = '#1f1c17'
/** { 토큰: [밝은 화면, 어두운 화면] } */
export function tones(hex) {
  const [l, c, h] = toLch(hex), pale = [toHex(.945, Math.min(.03, c * .3), h), toHex(.29, Math.min(.035, c * .35), h)]
  const day = until(until(hex, -.01, (x) => contrast(x, '#fcfaf6') >= 3), -.01, (x) => contrast(x, WHITE) >= 4.5 || contrast(x, INK) >= 4.5), night = until(hex, .01, (x) => contrast(x, '#171511') >= 7)
  const on = contrast(day, WHITE) >= 4.5 ? WHITE : INK, shift = (x, d) => { const [a, b, e] = toLch(x); return toHex(Math.min(.97, Math.max(.1, a + d)), b, e) }
  const ink = [until(day, -.01, (x) => contrast(x, pale[0]) >= 6), until(shift(night, .05), .01, (x) => contrast(x, pale[1]) >= 6)]
  return { accent: [day, night], 'accent-hover': [shift(day, on === WHITE ? -.06 : .04), shift(night, .05)], 'on-accent': [on, INK], 'accent-soft': pale, 'accent-ink': ink, focus: [day, ink[1]] }
}
