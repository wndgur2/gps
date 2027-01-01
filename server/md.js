import { marked } from 'marked'
import { randomUUID } from 'node:crypto'

// 글(BlockNote 블록)과 Markdown 사이를 오간다. 항목 언급은 [제목](gps:항목id)로 쓴다.
const wrap = (t, s = {}) => { if (s.code) return '`' + t + '`'; const [, a, m, z] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); if (!m) return t; let r = m; if (s.bold) r = `**${r}**`; if (s.italic) r = `*${r}*`; if (s.strike) r = `~~${r}~~`; return a + r + z }
const inline = (c, name) => typeof c === 'string' ? c : (c ?? []).map((i) => i.type === 'mention' ? `[${name(i.props.id)}](gps:${i.props.id})` : i.type === 'link' ? `[${inline(i.content, name)}](${i.href})` : wrap(i.text ?? '', i.styles)).join('')
export function toMd(blocks, name, pad = '') {
  let n = 0; const out = []
  for (const b of blocks) {
    n = b.type === 'numberedListItem' ? n + 1 : 0
    const t = inline(Array.isArray(b.content) || typeof b.content === 'string' ? b.content : '', name), p = b.props ?? {}; let list = false, s
    switch (b.type) {
      case 'heading': s = '#'.repeat(p.level ?? 1) + ' ' + t; break
      case 'bulletListItem': case 'toggleListItem': s = '- ' + t; list = true; break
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
const pic = (u) => /^(https:\/\/|\/(files|covers)\/[\w.-]+$)/i.test(u)
function spans(tokens = [], st = {}) {
  const out = [], put = (t) => { if (t) out.push({ type: 'text', text: t, styles: st }) }
  for (const k of tokens) {
    if (k.type === 'strong') out.push(...spans(k.tokens, { ...st, bold: true }))
    else if (k.type === 'em') out.push(...spans(k.tokens, { ...st, italic: true }))
    else if (k.type === 'del') out.push(...spans(k.tokens, { ...st, strike: true }))
    else if (k.type === 'codespan') out.push({ type: 'text', text: un(k.text), styles: { ...st, code: true } })
    else if (k.type === 'br') put('\n')
    else if (k.type === 'link') { const id = /^gps:([\w-]+)$/.exec(k.href)?.[1]; if (id) out.push({ type: 'mention', props: { id } }); else if (safe(k.href)) out.push({ type: 'link', href: k.href, content: spans(k.tokens, st).filter((x) => x.type === 'text') }); else put(un(k.text)) }
    else if (k.type === 'image') put(k.text || k.href)
    else if (k.type === 'checkbox') continue
    else if (k.tokens) out.push(...spans(k.tokens, st))
    else put(un(k.text ?? k.raw))
  }
  return out
}
const block = (type, content, props, children = []) => ({ id: randomUUID(), type, ...(props && { props }), ...(content !== undefined && { content }), children })
function para(k) {
  const out = []; let run = []
  const end = () => { if (run.length) { const c = spans(run); if (c.some((x) => x.type !== 'text' || x.text.trim())) out.push(block('paragraph', c)); run = [] } }
  for (const t of k.tokens ?? []) if (t.type === 'image' && pic(t.href)) { end(); out.push(block('image', undefined, { url: t.href, caption: t.text })) } else run.push(t)
  end(); return out
}
function conv(tokens) {
  return tokens.flatMap((k) => {
    switch (k.type) {
      case 'space': case 'def': return []
      case 'heading': return [block('heading', spans(k.tokens), { level: Math.min(k.depth, 3) })]
      case 'paragraph': return para(k)
      case 'hr': return [block('divider')]
      case 'code': return [block('codeBlock', [{ type: 'text', text: k.text, styles: {} }], { language: k.lang?.split(/\s/)[0] || 'text' })]
      case 'blockquote': return [block('quote', k.tokens.flatMap((t, i) => [...(i && t.type !== 'space' ? [{ type: 'text', text: '\n', styles: {} }] : []), ...spans(t.tokens ?? [])]))]
      case 'list': return k.items.map((li) => { const ts = li.tokens.filter((t) => t.type !== 'checkbox'), head = ts[0]?.tokens && ['text', 'paragraph'].includes(ts[0].type) ? ts.shift() : null, c = head ? spans(head.tokens) : []; return li.task ? block('checkListItem', c, { checked: !!li.checked }, conv(ts)) : block(k.ordered ? 'numberedListItem' : 'bulletListItem', c, undefined, conv(ts)) })
      case 'table': return [block('table', { type: 'tableContent', headerRows: 1, rows: [k.header, ...k.rows].map((r) => ({ cells: r.map((c) => spans(c.tokens)) })) })]
      case 'text': return [block('paragraph', spans(k.tokens ?? [k]))]
      default: return k.raw?.trim() ? [block('paragraph', [{ type: 'text', text: k.raw.trim(), styles: {} }])] : []
    }
  })
}
export const fromMd = (s) => conv(marked.lexer(s, { gfm: true, breaks: true }))
