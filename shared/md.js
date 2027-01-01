import { marked } from 'marked'

// 블록과 Markdown 사이를 오간다.
// 항목 언급 [제목](gps:항목id), 날짜 [2027-01-05T09:00](gps:date?r=10), 수식 [x^2](gps:math), 토글은 글 앞에 ▸, 콜아웃은 > [!💡] 글,
// 밑줄과 색은 <u>, <span color="red" background="blue">. 그 밖의 블록은 ```gps:이름 코드 블록에 JSON으로 적는다.
export const ATOMS = new Set(['video', 'audio', 'file', 'bookmark', 'embed', 'math', 'toc', 'breadcrumb', 'page', 'database', 'synced', 'button'])
const wrap = (t, s = {}) => { if (s.code) return '`' + t + '`'; const [, a, m, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); if (!m) return t; let r = m; if (s.bold) r = `**${r}**`; if (s.italic) r = `*${r}*`; if (s.strike) r = `~~${r}~~`; if (s.underline) r = `<u>${r}</u>`; if (s.textColor || s.backgroundColor) r = `<span${s.textColor ? ` color="${s.textColor}"` : ''}${s.backgroundColor ? ` background="${s.backgroundColor}"` : ''}>${r}</span>`; return a + r + z }
const inline = (c, name) => typeof c === 'string' ? c : (c ?? []).map((i) => i.type === 'mention' ? `[${name(i.props.id)}](gps:${i.props.id})` : i.type === 'date' ? `[${i.props.s}${i.props.e ? '/' + i.props.e : ''}](gps:date${typeof i.props.r === 'number' ? '?r=' + i.props.r : ''})` : i.type === 'math' ? `[${i.props.tex.replace(/([\\[\]])/g, '\\$1')}](gps:math)` : i.type === 'link' ? `[${inline(i.content, name)}](${i.href})` : wrap(i.text ?? '', i.styles)).join('')
export function toMd(blocks, name, pad = '') {
  let n = 0; const out = []
  for (const b of blocks) {
    n = b.type === 'numberedListItem' ? n + 1 : 0
    const t = inline(Array.isArray(b.content) || typeof b.content === 'string' ? b.content : '', name), p = b.props ?? {}; let list = false, s
    if (b.type === 'columnList') { const body = b.children.map((c) => toMd(c.children ?? [], name)).join('\n\n<!-- 다음 열 -->\n\n'), f = '`'.repeat(Math.max(3, ...(body.match(/`{3,}/g) ?? []).map((x) => x.length + 1))); out.push({ s: (f + 'gps:columns\n' + body + '\n' + f).split('\n').map((l) => l && pad + l).join('\n'), list }); continue }
    if (ATOMS.has(b.type)) s = '```gps:' + b.type + '\n' + JSON.stringify(p) + '\n```'
    else switch (b.type) {
      case 'heading': s = '#'.repeat(p.level ?? 1) + ' ' + (p.isToggleable ? '▸ ' : '') + t; break
      case 'callout': s = `[!${p.icon ?? '💡'}] ${t}`.split('\n').map((l) => '> ' + l).join('\n'); break
      case 'bulletListItem': case 'toggleListItem': s = '- ' + (b.type === 'toggleListItem' ? '▸ ' : '') + t; list = true; break
      case 'numberedListItem': s = `${n}. ` + t; list = 'n'; break
      case 'checkListItem': s = `- [${p.checked ? 'x' : ' '}] ` + t; list = true; break
      case 'quote': s = t.split('\n').map((l) => '> ' + l).join('\n'); break
      case 'codeBlock': s = '```' + (p.language ?? '') + '\n' + t + '\n```'; break
      case 'divider': s = '---'; break
      case 'image': s = `![${(p.caption || p.name || '').replace(/[[\]]/g, '')}](${p.url ?? ''})`; break
      case 'table': { const rows = (b.content?.rows ?? []).map((r) => '| ' + r.cells.map((c) => inline(c?.content ?? c, name).replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ') + ' |'); if (rows.length) rows.splice(1, 0, '|' + ' --- |'.repeat(b.content.rows[0].cells.length)); s = rows.join('\n'); break }
      default: s = p.url ? `[${p.name || p.url}](${p.url})` : t
    }
    out.push({ s: s.split('\n').map((l) => l && pad + l).join('\n'), list })
    if (b.children?.length) out.push({ s: toMd(b.children, name, pad + '   '), list })
  }
  return out.filter((x) => x.s.trim()).reduce((a, x, i, l) => a + (i ? (x.list && l[i - 1].list === x.list ? '\n' : '\n\n') : '') + x.s, '')
}

const un = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[k])
const safe = (u) => /^(https?:\/\/|mailto:)/i.test(u)
const pic = (u) => /^(https?:\/\/|\/(files|covers)\/[\w.-]+$)/i.test(u)
function spans(tokens = [], st = {}) {
  const out = [], put = (t) => { if (t) out.push({ type: 'text', text: t, styles: st }) }
  for (const k of tokens) {
    if (k.type === 'strong') out.push(...spans(k.tokens, { ...st, bold: true }))
    else if (k.type === 'em') out.push(...spans(k.tokens, { ...st, italic: true }))
    else if (k.type === 'del') out.push(...spans(k.tokens, { ...st, strike: true }))
    else if (k.type === 'codespan') out.push({ type: 'text', text: un(k.text), styles: { ...st, code: true } })
    else if (k.type === 'br') put('\n')
    else if (k.type === 'html') { const r = k.raw; let m; if (r === '<u>') st = { ...st, underline: true }; else if (r === '</u>') { st = { ...st }; delete st.underline } else if (m = /^<span((?:\s+(?:color|background)="[a-z]+")+)>$/.exec(r)) { const a = m[1], c = /(?:^|\s)color="([a-z]+)"/.exec(a)?.[1], g = /background="([a-z]+)"/.exec(a)?.[1]; st = { ...st, ...(c && { textColor: c }), ...(g && { backgroundColor: g }) } } else if (r === '</span>') { st = { ...st }; delete st.textColor; delete st.backgroundColor } else if (/^<br\s*\/?>$/.test(r)) put('\n'); else put(r) }
    else if (k.type === 'link' && /^gps:date(\?|$)/.test(k.href)) { const [s, e] = un(k.text).split('/'), r = /r=(\d+)/.exec(k.href)?.[1]; if (/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(s)) out.push({ type: 'date', props: { s, ...(e && { e }), ...(r && { r: +r }) } }); else put(un(k.text)) }
    else if (k.type === 'link' && k.href === 'gps:math') out.push({ type: 'math', props: { tex: /^\[([\s\S]*)\]\(gps:math\)$/.exec(k.raw)?.[1].replace(/\\([\\[\]])/g, '$1') ?? k.text } })
    else if (k.type === 'link') { const id = /^gps:([\w-]+)$/.exec(k.href)?.[1]; if (id) out.push({ type: 'mention', props: { id } }); else if (safe(k.href)) out.push({ type: 'link', href: k.href, content: spans(k.tokens, st).filter((x) => x.type === 'text') }); else put(un(k.text)) }
    else if (k.type === 'image') put(k.text || k.href)
    else if (k.type === 'checkbox') continue
    else if (k.tokens) out.push(...spans(k.tokens, st))
    else put(un(k.text ?? k.raw))
  }
  return out
}
const block = (type, content, props, children = []) => ({ id: crypto.randomUUID(), type, ...(props && { props }), ...(content !== undefined && { content }), children })
function para(k) {
  const out = []; let run = []
  const end = () => { if (run.length) { const c = spans(run); if (c.some((x) => x.type !== 'text' || x.text.trim())) out.push(block('paragraph', c)); run = [] } }
  for (const t of k.tokens ?? []) if (t.type === 'image' && pic(t.href)) { end(); out.push(block('image', undefined, { url: t.href, caption: t.text })) } else run.push(t)
  end(); return out
}
const cut = (c, n) => { c = [...c]; for (; n > 0 && c[0]?.type === 'text';) { const t = [...c[0].text]; if (t.length > n) { c[0] = { ...c[0], text: t.slice(n).join('') }; n = 0 } else { n -= t.length; c.shift() } } return c }
const lead = (c) => c[0]?.type === 'text' ? c[0].text : ''
const atom = (k) => { const t = k.lang.slice(4).trim(); if (t === 'columns') return [block('columnList', undefined, undefined, k.text.split(/\n*<!-- 다음 열 -->\n*/).map((x) => block('column', undefined, { width: 1 }, fromMd(x).length ? fromMd(x) : [block('paragraph', [])])))]; if (ATOMS.has(t)) try { return [block(t, undefined, JSON.parse(k.text || '{}'))] } catch { } return null }
function conv(tokens) {
  return tokens.flatMap((k) => {
    switch (k.type) {
      case 'space': case 'def': return []
      case 'heading': { const c = spans(k.tokens), g = lead(c).startsWith('▸ '); return [block('heading', g ? cut(c, 2) : c, { level: Math.min(k.depth, 3), ...(g && { isToggleable: true }) })] }
      case 'paragraph': return para(k)
      case 'hr': return [block('divider')]
      case 'code': return k.lang?.startsWith('gps:') && atom(k) || [block('codeBlock', [{ type: 'text', text: k.text, styles: {} }], { language: k.lang?.split(/\s/)[0] || 'text' })]
      case 'blockquote': { const c = k.tokens.flatMap((t, i) => [...(i && t.type !== 'space' ? [{ type: 'text', text: '\n', styles: {} }] : []), ...spans(t.tokens ?? [])]), m = /^\[!([^\]]{1,12})\] ?/u.exec(lead(c)); return [m ? block('callout', cut(c, [...m[0]].length), { icon: m[1] }) : block('quote', c)] }
      case 'list': return k.items.map((li) => { const ts = li.tokens.filter((t) => t.type !== 'checkbox'), head = ts[0]?.tokens && ['text', 'paragraph'].includes(ts[0].type) ? ts.shift() : null, c = head ? spans(head.tokens) : []; return li.task ? block('checkListItem', c, { checked: !!li.checked }, conv(ts)) : !k.ordered && lead(c).startsWith('▸ ') ? block('toggleListItem', cut(c, 2), undefined, conv(ts)) : block(k.ordered ? 'numberedListItem' : 'bulletListItem', c, undefined, conv(ts)) })
      case 'table': return [block('table', { type: 'tableContent', headerRows: 1, rows: [k.header, ...k.rows].map((r) => ({ cells: r.map((c) => spans(c.tokens)) })) })]
      case 'text': return [block('paragraph', spans(k.tokens ?? [k]))]
      default: return k.raw?.trim() ? [block('paragraph', [{ type: 'text', text: k.raw.trim(), styles: {} }])] : []
    }
  })
}
export const fromMd = (s) => conv(marked.lexer(s, { gfm: true, breaks: true }))
