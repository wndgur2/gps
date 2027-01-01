import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'
// 휴지통, 하위 페이지, 데이터베이스 보기, 열, 동기화 블록, 댓글, 공개, 내보내기를 실제 Chrome으로 확인한다: npm run check:ui
const A = join(import.meta.dirname, '..'), d = mkdtempSync(join(tmpdir(), 'gps-ui2-')); process.env.DATA_DIR = d; const P = 18102, U = `http://localhost:${P}`
const imp = (f) => import('file://' + encodeURI(A + '/server/' + f)), { setPassword } = await imp('auth.js'), dbm = await imp('db.js'), list = () => dbm.since(0), get = (id) => list().find((x) => x.id === id), named = (t) => list().find((x) => x.title === t)
const pw = 'local-test-' + Math.random().toString(36).slice(2); setPassword(pw)
const s = spawn('node', ['server/index.js'], { cwd: A, env: { ...process.env, PORT: P, ORIGINS: U, NODE_NO_WARNINGS: '1' }, stdio: 'inherit' }); await new Promise((r) => setTimeout(r, 900))
const b = await chromium.launch({ channel: 'chrome' }); let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? '통과' : '실패', n, v ? '' : JSON.stringify(x)?.slice(0, 700) ?? '') }
const c = await b.newContext({ viewport: { width: 1280, height: 1100 }, acceptDownloads: true }); await c.grantPermissions(['clipboard-read', 'clipboard-write']); const p = await c.newPage(); p.setDefaultTimeout(5000)
p.on('pageerror', (e) => { bad++; console.log('페이지 오류', e.stack.slice(0, 600)) })
const K = (k) => p.keyboard.press(k), T = (t) => p.keyboard.type(t), W = (n) => p.waitForTimeout(n), html = JSON.stringify, slash = async (t) => { await T('/' + t); await W(120); await K('Enter'); await W(250) }, last = async () => { await p.locator('.ProseMirror > p').last().click(); await W(60) }
const fresh = async (t) => { await p.click('.side [aria-label="새 페이지"]', { force: true }); await p.waitForSelector('.title'); await W(200); await T(t); await K('Enter'); await W(500); return named(t).id }, more = async (t) => { await p.click('[aria-label="페이지 메뉴"]'); await W(100); await p.click(`.pop >> text=${t}`); await W(300) }, part = async (n, f) => { try { await f() } catch (e) { bad++; console.log('멈춤', n, e.message.slice(0, 600)); await K('Escape') } }
await p.goto(U); await p.fill('input[type=password]', pw); await K('Enter'); await p.waitForSelector('.home'); await W(900)

await part('하위 페이지와 휴지통', async () => {
  const up = await fresh('위 페이지'); await slash('페이지'); await W(300); await T('아래 페이지'); await W(700); const down = named('아래 페이지'); ok('/페이지로 하위 페이지', down?.parent === up, down); ok('경로 표시', (await p.textContent('.bar')).includes('위 페이지'))
  await p.goBack(); await W(400); ok('본문에 하위 페이지 블록', get(up).blocks.some((x) => x.type === 'page'), get(up).blocks)
  await p.click('[aria-label="페이지 메뉴"]'); await W(100); await p.click('.pop .danger'); await W(800); ok('아래까지 함께 휴지통으로', get(up).deletedAt && !!get(down.id).deletedAt)
  await p.click('.side >> text=휴지통'); await W(200); await p.click('.tr >> text=되살리기'); await W(700); ok('함께 되살리기', !get(up).deletedAt && !get(down.id).deletedAt)
  const gone = await fresh('없앨 것'); await p.click('[aria-label="페이지 메뉴"]'); await W(100); await p.click('.pop .danger'); await W(500); await p.click('.side >> text=휴지통'); await W(200); await p.click('.trash [aria-label*=완전히], .tr .icon'); await W(200); await p.click('dialog[open] .ds-btn--danger, dialog[open] .ds-btn--primary'); await W(800); ok('완전히 지우기', !get(gone)?.title, get(gone))
})
await part('데이터베이스', async () => {
  await fresh('할 일 모음'); await slash('데이터베이스 표'); await W(500); const db = list().filter((x) => x.type === 'db').at(-1); ok('표 만들기', !!db)
  await p.click('.idb >> text=새로 만들기'); await W(500); if (await p.locator('.peek').count()) { await p.waitForSelector('.peek .title'); await T('첫 줄'); await W(600); await p.click('.peek [aria-label=닫기]') } else { await T('첫 줄'); await W(600) } ok('행 추가', named('첫 줄')?.parent === db.id, list().filter((x) => x.parent === db.id))
  await p.click('.idb th.ad button, .idb .ad button'); await W(200); const all = await p.locator('.pop .opts button').allTextContents(); ok('속성 종류', ['숫자', '선택', '날짜', '체크박스', '관계형', '롤업', '수식'].every((t) => all.some((x) => x.includes(t))), all); await p.locator('.pop .opts button', { hasText: '숫자' }).first().click(); await W(500); await K('Escape'); await W(400); ok('숫자 속성', get(db.id).schema.some((q) => q.type === 'number'), get(db.id).schema)
  for (const t of ['보드', '갤러리', '리스트', '캘린더', '타임라인', '차트', '양식']) { await p.click('.idb [aria-label="보기 추가"]'); await W(100); await p.locator('.pop .opts button', { hasText: t }).first().click(); await W(250) } await W(500); ok('보기 8가지', get(db.id).views.length === 8, get(db.id).views.map((v) => v.kind))
})
await part('열과 동기화 블록', async () => {
  const id = await fresh('열 시험'); await slash('열 2개'); await T('왼쪽'); await W(500); const col = get(id).blocks.find((x) => x.type === 'columnList'); ok('열 2개', col?.children.length === 2 && html(col).includes('왼쪽'), get(id).blocks)
  await last(); await slash('동기화'); await T('함께 바뀌는 글'); await W(900); const src = list().find((x) => x.sync && html(x.blocks).includes('함께 바뀌는 글')); ok('동기화 블록 원본', !!src); ok('동기화 원본은 목록에 없다', !(await p.textContent('.side')).includes('함께 바뀌는'))
  await p.reload(); await p.waitForSelector('[data-t=columnList]'); await W(300); ok('다시 열어도 그대로', (await p.locator('[data-t=column]').count()) === 2 && (await p.textContent('.sync')).includes('함께 바뀌는 글'))
  await last(); await slash('수식'); await p.keyboard.insertText('x^2'); await W(150); await K('Escape'); await W(120); await T('이어서'); await W(600); ok('수식 뒤에 바로 이어 쓴다', html(get(id).blocks).includes('x^2') && html(get(id).blocks).includes('이어서'), get(id).blocks.slice(-3))
})
await part('댓글, 이력, 잠금, 복제, 즐겨찾기', async () => {
  const id = await fresh('댓글 시험'); await T('본문'); await W(500); await more('댓글'); await p.locator('.pane textarea, .pane input').first().fill('첫 댓글'); await p.click('.pane >> text=남기기'); await W(600); ok('댓글', get(id).comments?.[0]?.text === '첫 댓글', get(id).comments); await p.click('[aria-label="댓글 닫기"]')
  await more('이력'); ok('이력', await p.locator('.hi').count() > 0); await p.click('[aria-label="이력 닫기"]'); await p.click('.bar [aria-label*=즐겨찾기]'); await W(500); ok('즐겨찾기', !!get(id).fav && (await p.textContent('.side')).includes('즐겨찾기'))
  await more('복제'); await W(500); ok('복제', list().filter((x) => x.title?.startsWith('댓글 시험')).length === 2, list().map((x) => x.title)); await more('잠그기'); await W(400); ok('잠그면 고칠 수 없다', await p.locator('.ProseMirror').getAttribute('contenteditable') === 'false')
})
await part('공개와 내보내기', async () => {
  const id = await fresh('공개 시험'); await T('<script>alert(1)</script> 안녕'); await W(600); await more('웹에 공개'); await W(300); const on = p.locator('.pop .ds-btn--primary, .pop .ds-switch, .pop input[type=checkbox]').first(); if (!get(id).pub) await on.click(); await W(700); const t = get(id).pub; ok('공개 링크', /^[\w-]{16,64}$/.test(t ?? ''), t); const r = await (await fetch(`${U}/p/${t}`)).text(); ok('로그인 없이 읽고 코드는 실행되지 않는다', r.includes('안녕') && !r.includes('<script>alert'), r.slice(0, 500)); ok('모르는 링크는 404', (await fetch(`${U}/p/${'a'.repeat(24)}`)).status === 404); await K('Escape'); await p.mouse.click(700, 900); await W(150)
  await p.click('[aria-label="페이지 메뉴"]'); await W(150); await p.click('.pop >> text=내보내기'); await W(150); const [f] = await Promise.all([p.waitForEvent('download'), p.locator('.pop button', { hasText: 'Markdown' }).first().click()]); ok('Markdown으로 내보내기', /\.(md|zip)$/.test(f.suggestedFilename()), f.suggestedFilename())
})
await part('검색과 단축키', async () => { await K('Meta+k'); await W(150); const top = async (q) => { await p.fill('.find input', q); await W(150); return p.locator('.find [role=option]').first().innerText() }; ok('검색: 기본 데이터베이스', (await top('gps')).startsWith('GPS')); ok('검색: 종류로 찾기', (await top('데이터베이스')).includes('데이터베이스') && !(await top('데이터베이스')).includes('만들기')); await K('Escape'); await W(100); await K('Meta+k'); await W(150); await T('함께 바뀌는'); await W(300); await K('Escape'); await K('Meta+k'); await W(150); await T('열 시험'); await W(200); await K('Enter'); await W(400); ok('검색으로 이동', await p.locator('.title').textContent().then((t) => t.includes('열 시험'), () => false) || (await p.locator('.title').inputValue().catch(() => '')).includes('열 시험')); const th = () => p.evaluate(() => document.documentElement.dataset.theme), a = await th(); await K('Meta+Shift+l'); ok('밝기 단축키', (await th()) !== a) })
await b.close(); s.kill(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0)
