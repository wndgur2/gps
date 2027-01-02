// 가져오기와 내보내기. 쓸 때만 불러온다.
import { DOMParser as Parser } from 'prosemirror-model'
import { schema, toBlocks } from './editor/schema'
import { create, find, peek, name, ctx, commit, ops, addFile, items, update } from './store'
import { toMd, fromMd } from '../shared/md.js'
import { toHtml, pageHtml, parseCsv, csv, each, fresh } from '../shared/blocks.js'
import { propsOf, blockViews, query, read, show } from '../shared/data.js'

const nm = (i) => name(peek(i)), clean = (s) => s.replace(/[\\/:*?"<>|\n]/g, ' ').trim().slice(0, 100) || '제목 없음', rows = (d, v = {}) => { const ps = propsOf(d).filter((p) => p.type !== 'button'); return [ps.map((p) => p.name), ...query(d, v, ctx).map((x) => ps.map((p) => show(read(x, p, ctx), p, ctx)))] }
export const save = (n, data, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000) }
const meta = (x) => { const d = peek(x.parent ?? '')?.type === 'db' ? peek(x.parent) : ops.isGps(x) ? find('gps') : null; if (!d) return []; return propsOf(d).filter((p) => p.type !== 'title' && p.type !== 'button').map((p) => [p.name, show(read(x, p, ctx), p, ctx)]).filter(([, v]) => v) }
const md = (x) => `# ${x.icon && !/^(https?:|\/|data:)/.test(x.icon) ? x.icon + ' ' : ''}${name(x)}\n\n${meta(x).map(([k, v]) => `${k}: ${v}\n`).join('')}${meta(x).length ? '\n' : ''}${toMd(x.blocks ?? [], nm)}\n`
const abs = (u) => u?.startsWith('/') ? location.origin + u : u
async function html(x) { const { default: katex } = await import('katex'), m = meta(x), t = (d, v) => '<table>' + rows(d, v).map((r, i) => '<tr>' + r.map((c) => `<t${i ? 'd' : 'h'}>${c.replace(/[&<]/g, (k) => k === '&' ? '&amp;' : '&lt;')}</t${i ? 'd' : 'h'}>`).join('') + '</tr>').join('') + '</table>'
  const body = toHtml(x.blocks ?? [], { name: nm, file: abs, math: (s, b) => katex.renderToString(s, { displayMode: b, throwOnError: false, output: 'mathml' }), sync: (i) => peek(i)?.blocks, table: (p) => peek(p.db) ? t(peek(p.db), p.views?.length ? blockViews(p).find((v) => v.id === p.view) ?? p.views[0] : {}) : '' }); return pageHtml({ title: name(x), icon: /^(https?:|\/|data:)/.test(x.icon ?? '') ? '' : x.icon, cover: abs(x.cover), body: (m.length ? '<table>' + m.map(([k, v]) => `<tr><th>${k.replace(/</g, '&lt;')}</th><td>${v.replace(/</g, '&lt;')}</td></tr>`).join('') + '</table>' : '') + body + (x.type === 'db' ? t(x) : '') }) }
const one = async (x, f) => x.type === 'db' && f === 'md' ? [[clean(name(x)) + '.csv', csv(rows(x))]] : [[clean(name(x)) + (f === 'md' ? '.md' : '.html'), f === 'md' ? md(x) : await html(x)]]
export async function exportItem(id, f) { const [[n, t]] = await one(peek(id), f); save(n, t, f === 'md' ? 'text/markdown' : 'text/html') }
// 하위 페이지와 올린 파일까지 묶는다
export async function exportZip(ids, f, title) {
  const { zipSync, strToU8 } = await import('fflate'), out = {}, used = new Set(), urls = new Set(), put = (p, v) => { let q = p, k = 2; while (used.has(q)) q = p.replace(/(\.\w+)$/, ` ${k++}$1`); used.add(q); out[q] = typeof v === 'string' ? strToU8(v) : v }
  const walk = async (x, dir) => { for (const [n, t] of await one(x, f)) put(dir + n, t); const s = JSON.stringify([x.blocks, x.cover, x.props]); for (const m of s.matchAll(/\/(?:files|covers)\/[\w.-]+/g)) urls.add(m[0]); for (const k of ctx.every().filter((y) => y.parent === x.id && !y.deletedAt && !y.sync).sort((a, b) => a.order - b.order)) await walk(k, dir + clean(name(x)) + '/') }
  for (const i of ids) await walk(peek(i), ''); for (const u of urls) try { const r = await fetch(u); if (r.ok) put(u.slice(1), new Uint8Array(await r.arrayBuffer())) } catch { }
  save(clean(title) + '.zip', zipSync(out, { level: 6 }), 'application/zip')
}
export const everything = () => exportZip([...(ctx.raw('home') ? ['home'] : []), ...items().filter((x) => !x.parent || !peek(x.parent)).map((x) => x.id)], 'md', 'GPS 전체')
export async function print(id) { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.srcdoc = await html(peek(id)); document.body.append(f); f.onload = async () => { await Promise.all([...f.contentDocument.images].map((i) => i.decode().catch(() => { }))); f.contentWindow.onafterprint = () => f.remove(); f.contentWindow.print() } }

const fromHtml = (h) => { const d = new DOMParser().parseFromString(h, 'text/html'); d.querySelectorAll('script,style,head').forEach((e) => e.remove()); const t = d.querySelector('h1'), title = t?.textContent.trim(); if (t) t.remove(); return { title, blocks: fresh(toBlocks(Parser.fromSchema(schema).parse(d.body))) } }
const head = (m) => { const t = /^\s*# (.+)\n?/.exec(m); return t ? { title: t[1].trim(), rest: m.slice(t[0].length) } : { rest: m } }
const mdPage = (m) => { const { title, rest } = head(m.replace(/^---\n[\s\S]*?\n---\n/, '')); return { title, blocks: fresh(fromMd(rest)) } }
const noId = (s) => s.replace(/\.\w+$/, '').replace(/\s[0-9a-f]{32}(_all)?$/, '').replace(/_all$/, '')
const table = (t, text, parent) => { const r = parseCsv(text); if (!r.length) throw new Error(`'${t}'에 내용이 없어요`); const ch = ops.fromTable(t, r, ctx, { parent: parent ?? null }); commit(ch); return ch[0].id }
const text = (f) => f.text(), ext = (n) => n.split('.').pop().toLowerCase()
export async function importFiles(files, parent = null) {
  const made = []; for (const f of files) {
    const e = ext(f.name), t = noId(f.name); if (f.size > 3e8) throw new Error('300MB보다 작은 파일만 가져올 수 있어요')
    if (e === 'zip') made.push(...await zip(new Uint8Array(await f.arrayBuffer()), t, parent)); else if (e === 'csv') made.push(table(t, await text(f), parent))
    else { let p; if (e === 'docx') { const m = await import('mammoth/mammoth.browser.js'); p = fromHtml((await (m.default ?? m).convertToHtml({ arrayBuffer: await f.arrayBuffer() })).value) } else if (e === 'html' || e === 'htm') p = fromHtml(await text(f)); else if (['md', 'markdown', 'txt'].includes(e)) p = mdPage(await text(f)); else throw new Error(`.${e} 파일은 가져올 수 없어요. Markdown, CSV, HTML, Word, ZIP을 쓸 수 있어요`); made.push(create({ type: 'page', parent, title: p.title || t, blocks: p.blocks }).id) }
  } return made
}
// 노션이나 이 앱에서 내보낸 ZIP. 폴더를 하위 페이지로 만들고, 글 속의 링크와 사진을 잇는다.
async function zip(buf, title, parent) {
  const { unzipSync, strFromU8 } = await import('fflate'); let z = {}; const add = (o, base = '') => { for (const [k, v] of Object.entries(o)) if (/\.zip$/i.test(k)) add(unzipSync(v)); else if (!k.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(k)) z[base + k] = v }; add(unzipSync(buf))
  const names = Object.keys(z), pages = names.filter((n) => /\.(md|html?)$/i.test(n)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b, 'ko')), ids = new Map(), dirs = new Map(), made = [], up = new Map()
  const csvs = names.filter((n) => /\.csv$/i.test(n) && !(names.includes(n.replace(/\.csv$/i, '_all.csv')))), home = (n) => { const d = n.split('/').slice(0, -1).join('/'); return dirs.get(d) ?? parent }, norm = (d) => d.replace(/_all$/, '')
  for (const n of [...csvs, ...pages].sort((a, b) => a.split('/').length - b.split('/').length)) { const key = norm(n.replace(/\.\w+$/, '')), up1 = home(n), t = noId(n.split('/').pop()); let id
    if (/\.csv$/i.test(n)) id = table(t, strFromU8(z[n]), up1); else { const raw = strFromU8(z[n]), p = /\.md$/i.test(n) ? mdPage(raw) : fromHtml(raw), row = up1 && peek(up1)?.type === 'db' && ctx.rows(up1).find((y) => y.title.trim() === (p.title || t).trim() && !y.blocks?.length); if (row) { update(row.id, { blocks: strip(p.blocks, find(up1)) }); id = row.id } else id = create({ type: 'page', parent: up1, title: p.title || t, blocks: p.blocks, order: Date.now() + ids.size / 1000 }).id }
    ids.set(n, id); dirs.set(key, id); dirs.set(norm(noId(key + '.x')), id); if (up1 === parent) made.push(id) }
  const resolve = (from, href) => { if (/^(\w+:|#|\/)/.test(href)) return null; let p; try { p = decodeURIComponent(href.split(/[?#]/)[0]) } catch { p = href } const out = from.split('/').slice(0, -1); for (const s of p.split('/')) s === '..' ? out.pop() : s !== '.' && out.push(s); return out.join('/') }
  const upload = async (p) => { if (!up.has(p)) { const e = ext(p), type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }[e] ?? ''; up.set(p, addFile(new File([z[p]], p.split('/').pop(), { type }))) } return up.get(p) }
  for (const [n, id] of ids) { const x = peek(id); if (!x?.blocks?.length) continue; let hit = false; const blocks = structuredClone(x.blocks), jobs = []
    each(blocks, (b) => { if (b.type === 'image') { const p = resolve(n, b.props.url); if (p && z[p]) { hit = true; jobs.push(upload(p).then((r) => b.props.url = r.url)) } } if (Array.isArray(b.content)) { const solo = b.content.length === 1 && b.content[0].type === 'link' && b.type === 'paragraph'; b.content = b.content.map((c) => { if (c.type !== 'link') return c; const p = resolve(n, c.href), to = p && (ids.get(p) ?? ids.get(p.replace(/\.csv$/i, '_all.csv'))); if (to) { hit = true; if (solo && peek(to).parent === id) { b.type = peek(to).type === 'db' ? 'database' : 'page'; b.props = b.type === 'page' ? { id: to } : { db: to } } return { type: 'mention', props: { id: to } } } if (p && z[p]) { hit = true; const o = { ...c }; jobs.push(upload(p).then((r) => o.href = location.origin + r.url)); return o } return c }); if (b.type === 'page' || b.type === 'database') delete b.content } })
    await Promise.all(jobs); if (hit) update(id, { blocks }) }
  return made.length ? made : [create({ type: 'page', parent, title }).id]
}
// 노션은 데이터베이스 페이지 첫머리에 속성을 글로 적는다. 이미 칸에 들어간 것은 뺀다.
function strip(blocks, db) { const names = new Set(propsOf(db).map((p) => p.name)), b = blocks[0], t = typeof b?.content === 'string' ? b.content : b?.content?.map((c) => c.text ?? '').join('') ?? ''; return b?.type === 'paragraph' && t.split('\n').every((l) => names.has(l.split(':')[0].trim())) ? blocks.slice(1) : blocks }
