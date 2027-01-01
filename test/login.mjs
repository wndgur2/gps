import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'
// 가입, 소셜 로그인, 계정 연결, 한 기기에서 계정이 바뀔 때를 실제 Chrome으로 확인한다
const A = join(import.meta.dirname, '..'), P = 18104, U = `http://localhost:${P}`, env = { ...process.env, DATA_DIR: mkdtempSync(join(tmpdir(), 'gps-login-')), PORT: P, ORIGINS: U, NODE_NO_WARNINGS: '1', GOOGLE_ID: 'g', GOOGLE_SECRET: 'secret', KAKAO_ID: 'k', KAKAO_SECRET: 'secret', NAVER_ID: 'n', NAVER_SECRET: 'secret' }
const s = spawn('node', ['--import', './test/fake-social.mjs', 'server/index.js'], { cwd: A, env, stdio: 'inherit' }); await new Promise((r) => setTimeout(r, 1200))
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }); let bad = 0; const ok = (n, v) => { if (!v) bad++; console.log(v ? '통과' : '실패', n) }
const shot = (p, n) => process.env.SHOTS && p.screenshot({ path: join(process.env.SHOTS, n + '.png') })
const device = async (o = {}) => { const c = await b.newContext({ viewport: { width: 1200, height: 860 }, ...o }), p = await c.newPage(); p.on('pageerror', (e) => { bad++; console.log('페이지 오류', e.message) }); p.who = '100'; p.setDefaultTimeout(6000)
  // 회사 로그인 화면 대신, 거기서 바로 승인하고 돌아온 것처럼 보낸다
  await c.route(/\/auth\/(google|kakao)(\?|$)/, async (r) => { const a = await r.fetch({ maxRedirects: 0 }), u = new URL(a.headers().location); await r.fulfill({ status: 302, headers: { ...a.headers(), location: `${u.searchParams.get('redirect_uri')}?code=${p.who}&state=${u.searchParams.get('state')}` } }) }); return p }
const fill = async (p, login, pw) => { await p.fill('input[name=login]', login); await p.fill('input[name=password]', pw) }, title = (p, t) => p.locator('.card', { hasText: t }).count()
const settings = async (p, t) => { await p.click('.side >> text=설정'); await p.click('.pop >> text=' + t) }
try {
  const p = await device({ deviceScaleFactor: 2 }); await p.goto(U); await p.waitForSelector('.or'); await shot(p, 'login'); ok('소셜 단추가 보인다', await p.locator('a.ds-btn').count() === 3)
  await p.click('text=이메일로 가입하기'); await shot(p, 'join'); await fill(p, 'kim@a.co', 'long-enough-1'); await p.keyboard.press('Enter'); await p.waitForSelector('.home'); await p.waitForTimeout(700); ok('이메일로 가입하면 예시가 보인다', await title(p, '10km'))
  await p.click('.home .ds-btn--primary'); await p.waitForSelector('.ProseMirror'); await p.keyboard.type('김의 목표'); await p.waitForTimeout(900)
  await settings(p, '계정'); await p.waitForSelector('.acct li'); await p.waitForTimeout(300); await shot(p, 'account'); p.who = '7'; await p.click('.acct li:first-child a'); await p.waitForSelector('.acct li small'); ok('설정에서 Google을 연결한다', (await p.textContent('.acct li small')) === '7@gmail.com'); if (process.env.SHOTS) { await p.setViewportSize({ width: 390, height: 800 }); await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(400); await shot(p, 'account-phone'); await p.setViewportSize({ width: 1200, height: 860 }); await p.emulateMedia({ colorScheme: 'light' }) } await p.click('.acct >> text=닫기')
  const q = await device(); q.who = '7'; await q.goto(U); await q.click('text=Google로 계속하기'); await q.waitForSelector('.home'); await q.waitForTimeout(500); ok('다른 기기에서 Google로 들어가면 같은 내용이다', await title(q, '김의 목표'))
  const k = await device(); await k.goto(U); await k.click('text=카카오로 계속하기'); await k.waitForSelector('.home'); await k.waitForTimeout(500); ok('다른 사람에게는 보이지 않는다', !await title(k, '김의 목표') && await title(k, '10km'))
  // 로그인이 풀린 기기에서 다른 사람이 로그인
  await p.context().clearCookies(); await p.goto(U); await p.waitForSelector('.again'); p.who = '555'; await p.click('text=Google로 계속하기'); await p.waitForSelector('text=다른 계정으로 로그인했어요'); await shot(p, 'other'); ok('다른 계정이면 멈추고 묻는다', true)
  await p.click('text=이전 계정으로 로그인하기'); await p.waitForSelector('text=다시 로그인해 주세요'); await fill(p, 'kim@a.co', 'long-enough-1'); await p.keyboard.press('Enter'); await p.waitForSelector('.again', { state: 'detached' }); ok('이전 계정으로 돌아가면 그대로다', await title(p, '김의 목표'))
  await p.context().clearCookies(); await p.goto(U); await p.waitForSelector('.again'); await p.click('text=Google로 계속하기'); await p.click('text=지금 계정으로 열기'); await p.waitForSelector('.home'); await p.waitForTimeout(700); ok('새 계정으로 열면 이전 사람의 내용이 남지 않는다', !await title(p, '김의 목표') && !await p.locator('.side >> text=김의 목표').count())
  const r = await p.evaluate(async () => (await (await fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ since: 0, changes: [], user: (await (await fetch('/api/me')).json()).user }) })).json()).items.map((x) => x.title)); ok('서버에도 섞이지 않는다', r.length && !r.includes('김의 목표'))
  await settings(p, '로그아웃'); await p.click('.ds-dialog .ds-btn--primary'); await p.waitForSelector('.or'); ok('로그아웃', await p.evaluate(() => !localStorage.recent && !localStorage.tree))
  if (process.env.SHOTS) { const m = await device({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, colorScheme: 'dark' }); await m.goto(U); await m.waitForSelector('.or'); await shot(m, 'login-phone') }
} catch (e) { bad++; console.error('실패', e.message) } finally { await b.close(); s.kill() }
console.log(bad ? `${bad}개 실패` : '모두 통과'); process.exitCode = bad ? 1 : 0
