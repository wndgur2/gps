// 블록을 훑고, 글자를 읽고, 복사하고, HTML로 바꾼다
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
export function each(blocks, f, up = null) { for (const b of blocks ?? []) { f(b, up); if (b.children?.length) each(b.children, f, b) } }
export const runs = (c, name) => typeof c === 'string' ? c : Array.isArray(c) ? c.map((i) => i.type === 'mention' ? name?.(i.props.id) ?? '' : i.type === 'date' ? dateOf(i.props) : i.type === 'math' ? i.props.tex : i.type === 'link' ? runs(i.content, name) : i.text ?? '').join('') : ''
const dateOf = (p) => (p.s ?? '').replace('T', ' ') + (p.e ? ' → ' + p.e.replace('T', ' ') : '')
export const textOf = (b, name) => b.content?.rows ? b.content.rows.map((r) => r.cells.map((c) => runs(c?.content ?? c, name)).join(' ')).join('\n') : runs(b.content, name) || b.props?.text || b.props?.caption || b.props?.title || b.props?.name || b.props?.tex || b.props?.label || ''
export const plainText = (blocks, name) => { const out = []; each(blocks, (b) => { const t = textOf(b, name); if (t) out.push(t) }); return out.join('\n') }
// 새 id로 복사한다
export const fresh = (blocks, id = () => crypto.randomUUID()) => (blocks ?? []).map((b) => ({ ...b, id: id(), children: fresh(b.children, id) }))
// 글 속에서 가리키는 페이지 id를 바꾼다(복제할 때)
export const remap = (v, m) => Array.isArray(v) ? v.map((x) => remap(x, m)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, (k === 'id' || k === 'db') && typeof w === 'string' && m.has(w) ? m.get(w) : remap(w, m)])) : v

const safe = (u) => /^(https?:\/\/|mailto:|tel:|\/|#)/i.test(u ?? '') ? esc(u) : '#'
const MK = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', code: 'code' }
function inl(c, x) {
  if (typeof c === 'string') return esc(c).replace(/\n/g, '<br>'); if (!Array.isArray(c)) return ''
  return c.map((i) => { if (i.type === 'mention') { const u = x.url?.(i.props.id), t = esc(x.name(i.props.id)); return u ? `<a href="${safe(u)}">${t}</a>` : `<b>${t}</b>` } if (i.type === 'date') return `<time>${esc(dateOf(i.props))}</time>`; if (i.type === 'math') return x.math ? x.math(i.props.tex, false) : `<code>${esc(i.props.tex)}</code>`; if (i.type === 'link') return `<a href="${safe(i.href)}" rel="noopener noreferrer nofollow">${inl(i.content, x)}</a>`
    let t = esc(i.text).replace(/\n/g, '<br>'); const s = i.styles ?? {}; for (const k in MK) if (s[k]) t = `<${MK[k]}>${t}</${MK[k]}>`; const cl = [s.textColor && 'c-' + s.textColor, s.backgroundColor && 'b-' + s.backgroundColor].filter((v) => /^[cb]-[a-z]+$/.test(v)).join(' '); return cl ? `<span class="${cl}">${t}</span>` : t }).join('')
}
const LIST = { bulletListItem: 'ul', numberedListItem: 'ol', checkListItem: 'ul' }
export function toHtml(blocks, x, all = blocks) {
  let out = '', open = ''; const f = x.file ?? ((u) => u), kids = (b) => b.children?.length ? toHtml(b.children, x, all) : ''
  for (const b of blocks ?? []) {
    const p = b.props ?? {}, L = LIST[b.type] ?? '', kind = L && L + (b.type === 'checkListItem' ? ' class="todo"' : ''); if (kind !== open) { if (open) out += `</${open.slice(0, 2)}>`; if (kind) out += `<${kind}>`; open = kind }
    const t = inl(b.content, x), cls = [p.textColor && p.textColor !== 'default' && 'c-' + p.textColor, p.backgroundColor && p.backgroundColor !== 'default' && 'b-' + p.backgroundColor].filter((v) => /^[cb]-[a-z]+$/.test(v)).join(' '), c = cls ? ` class="${cls}"` : '', cap = p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''
    switch (b.type) {
      case 'heading': { const h = Math.min(6, (p.level ?? 1) + 1); out += p.isToggleable ? `<details open><summary><h${h} id="${esc(b.id)}"${c}>${t}</h${h}></summary>${kids(b)}</details>` : `<h${h} id="${esc(b.id)}"${c}>${t}</h${h}>` + kids(b); break }
      case 'bulletListItem': case 'numberedListItem': out += `<li${c}>${t}${kids(b)}</li>`; break
      case 'checkListItem': out += `<li${c}><input type="checkbox" disabled${p.checked ? ' checked' : ''}> ${t}${kids(b)}</li>`; break
      case 'toggleListItem': out += `<details${c}><summary>${t}</summary>${kids(b)}</details>`; break
      case 'quote': out += `<blockquote${c}>${t}${kids(b)}</blockquote>`; break
      case 'callout': out += `<aside${c}><span>${esc(p.icon ?? '💡')}</span><div>${t}${kids(b)}</div></aside>`; break
      case 'codeBlock': out += `<pre><code class="language-${esc(p.language ?? 'text')}">${esc(runs(b.content))}</code></pre>`; break
      case 'divider': out += '<hr>'; break
      case 'image': out += p.url ? `<figure><img src="${/^data:image\//.test(p.url) ? esc(p.url) : safe(f(p.url))}" alt="${esc(p.caption)}"${p.width ? ` style="width:${+p.width || 100}%"` : ''}>${cap}</figure>` : ''; break
      case 'video': case 'audio': out += p.url ? `<figure><${b.type} src="${safe(f(p.url))}" controls></${b.type}>${cap}</figure>` : ''; break
      case 'file': out += p.url ? `<p><a href="${safe(f(p.url))}" download>${esc(p.name || p.url)}</a></p>` : ''; break
      case 'bookmark': case 'embed': out += p.url ? `<p class="card"><a href="${safe(p.url)}" rel="noopener noreferrer nofollow">${esc(p.title || p.url)}</a>${p.desc ? `<small>${esc(p.desc)}</small>` : ''}</p>` : ''; break
      case 'math': out += `<div class="math">${x.math ? x.math(p.tex ?? '', true) : `<code>${esc(p.tex)}</code>`}</div>`; break
      case 'table': { const h = b.content?.headerRows ?? 0, hc = b.content?.headerCols ?? 0; out += '<table>' + (b.content?.rows ?? []).map((r, i) => '<tr>' + r.cells.map((k, j) => { const g = i < h || j < hc ? 'th' : 'td'; return `<${g}>${inl(k?.content ?? k, x)}</${g}>` }).join('') + '</tr>').join('') + '</table>'; break }
      case 'columnList': out += `<div class="columns">${(b.children ?? []).map((k) => `<div style="flex:${+k.props?.width || 1}">${toHtml(k.children, x, all)}</div>`).join('')}</div>`; break
      case 'page': { const u = x.url?.(p.id); out += `<p class="page">${u ? `<a href="${safe(u)}">${esc(x.name(p.id))}</a>` : esc(x.name(p.id))}</p>`; break }
      case 'toc': { let l = ''; each(all, (k) => { if (k.type === 'heading') l += `<li style="margin-left:${((k.props?.level ?? 1) - 1) * 1.2}em"><a href="#${esc(k.id)}">${esc(runs(k.content, x.name))}</a></li>` }); out += `<ul class="toc">${l}</ul>`; break }
      case 'synced': out += toHtml(x.sync?.(p.id) ?? [], x, all); break
      case 'database': out += x.table?.(p) ?? ''; break
      case 'button': case 'breadcrumb': case 'pages': break
      default: out += `<p${c}>${t || '<br>'}</p>` + (b.children?.length ? `<div class="in">${kids(b)}</div>` : '')
    }
  }
  return out + (open ? `</${open.slice(0, 2)}>` : '')
}
const H = { gray: [0, 0], brown: [30, 25], orange: [28, 80], yellow: [45, 85], green: [140, 35], blue: [205, 60], purple: [270, 40], pink: [330, 50], red: [5, 65] }
export const CSS = `:root{color-scheme:light dark;--bg:light-dark(#fcfaf6,#171511);--ink:light-dark(#1f1c17,#f1ece2);--sub:light-dark(#5a5449,#c2baab);--line:light-dark(#e4dfd4,#35312a);--soft:light-dark(#f5f2eb,#1e1b16);--acc:light-dark(#386f3b,#9cc68f)}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:1rem/1.7 Pretendard,system-ui,sans-serif;word-break:keep-all;overflow-wrap:anywhere}main{max-width:46rem;margin:auto;padding:2.5rem 1.25rem 6rem}.cover{width:100%;height:30vh;object-fit:cover;display:block}h1{font-size:2.2rem;line-height:1.25}h2{font-size:1.6rem}h3{font-size:1.3rem}h4{font-size:1.1rem}h1,h2,h3,h4{margin:1.3em 0 .3em;letter-spacing:-.015em}p{margin:.35em 0}a{color:var(--acc)}img,video{max-width:100%;border-radius:12px}figure{margin:1em 0}figcaption,small{color:var(--sub);font-size:.875rem;display:block}.todo{list-style:none;padding-left:.2em}blockquote{margin:.6em 0;padding-left:1em;border-left:3px solid var(--sub);color:var(--sub)}pre{background:var(--soft);padding:1em;border-radius:8px;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent;font-size:.875rem}aside{display:flex;gap:.7em;background:var(--soft);border-radius:12px;padding:.9em 1em;margin:.6em 0}hr{border:0;border-top:1px solid var(--line);margin:1.4em 0}table{border-collapse:collapse;display:block;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent;margin:.8em 0}td,th{border:1px solid var(--line);padding:.45em .7em;text-align:left;vertical-align:top}th{background:var(--soft)}summary>*{display:inline}.columns{display:flex;gap:2rem;flex-wrap:wrap}.columns>div{min-width:12rem}.in{padding-left:1.6rem}.card{border:1px solid var(--line);border-radius:12px;padding:.8em 1em}.toc{list-style:none;padding:0}${Object.entries(H).map(([k, [h, s]]) => `.c-${k}{color:light-dark(hsl(${h} ${s}% 34%),hsl(${h} ${s}% 72%))}.b-${k}{background:light-dark(hsl(${h} ${s}% 92%),hsl(${h} ${Math.round(s * .6)}% 22%))}`).join('')}@media print{main{max-width:none;padding:0}}`
export const pageHtml = ({ title, icon, cover, body, head = '' }) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${head}<style>${CSS}</style></head><body>${cover ? `<img class="cover" src="${/^data:image\//.test(cover) ? esc(cover) : safe(cover)}" alt="">` : ''}<main><h1>${icon ? esc(icon) + ' ' : ''}${esc(title)}</h1>${body}</main></body></html>`
export const csv = (rows) => '\ufeff' + rows.map((r) => r.map((c) => { let s = String(c ?? ''); if (/^'*([=+@\t\r]|-(?!\d))/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }).join(',')).join('\r\n')
// 내보낼 때 수식으로 읽히지 않게 붙인 작은따옴표는 가져올 때 뗀다
const bare = (s) => /^'+([=+@\t\r]|-(?!\d))/.test(s) ? s.slice(1) : s
export function parseCsv(s) { const out = []; let r = [], c = '', q = false; s = s.replace(/^\ufeff/, ''); for (let i = 0; i < s.length; i++) { const k = s[i]; if (q) { if (k === '"') { if (s[i + 1] === '"') { c += '"'; i++ } else q = false } else c += k } else if (k === '"' && !c) q = true; else if (k === ',') { r.push(c); c = '' } else if (k === '\n' || k === '\r') { if (k === '\r' && s[i + 1] === '\n') i++; r.push(c); c = ''; out.push(r); r = [] } else c += k } if (c || r.length) { r.push(c); out.push(r) } return out.filter((x) => x.some((y) => y.trim())).map((x) => x.map(bare)) }
export { esc }
