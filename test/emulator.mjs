import { _android } from 'playwright-core'; import { spawn, execFileSync } from 'node:child_process'; import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'; import http from 'node:http'
// 안드로이드 에뮬레이터에서 앱과 위젯을 확인한다. 디버그 APK 두 개(app, host)를 먼저 깔아 둔다.
const APP = 'io.github.wndgur2.incipit', A = join(import.meta.dirname, '..'), d = mkdtempSync(join(tmpdir(), 'gps-emu-')); process.env.DATA_DIR = d; const P = 18105, Q = 18106, U = `http://localhost:${Q}`, SHOT = process.env.SHOTS ?? '/tmp/emu'; mkdirSync(SHOT, { recursive: true })
const imp = (f) => import('file://' + encodeURI(A + '/server/' + f)), { setPassword } = await imp('auth.js'), dbm = await imp('db.js'), mine = (f) => dbm.as('owner', f), get = (id) => mine(() => dbm.since(0)).find((x) => x.id === id), named = (t) => mine(() => dbm.since(0)).find((x) => x.title === t)
const pw = 'emu' + Math.random().toString(36).slice(2); await setPassword(pw)
const today = dbm.today()
mine(() => dbm.save([{ id: 'eg', set: { type: 'goal', title: '한강 완주', status: 'doing' } }, { id: 'ep', set: { type: 'plan', title: '신발 사기', date: today, links: ['eg'] } }, { id: 'eq', set: { type: 'plan', title: '코스 보기', date: today, links: ['eg'] } },
  { id: 'pg', set: { type: 'page', title: '장보기', fav: 1, blocks: [{ id: 'b1', type: 'checkListItem', props: { checked: false }, content: [{ type: 'text', text: '우유', styles: {} }], children: [] }, { id: 'b2', type: 'checkListItem', props: { checked: false }, content: [{ type: 'text', text: '달걀', styles: {} }], children: [] }] } },
  { id: 'bd', set: { type: 'db', title: '빈 보드', schema: [{ id: 's', name: '분류', type: 'text' }, { id: 'n', name: '금액', type: 'number', format: 'won' }], views: [{ id: 'v1', name: '보드', kind: 'board', group: 's' }, { id: 'v2', name: '금액별', kind: 'board', group: 'n', hide: ['₩1,000'] }] } },
  { id: 'md', set: { type: 'page', title: '굵은 글', blocks: [{ id: 'm1', type: 'paragraph', content: [{ type: 'text', text: '“목표”', styles: { bold: true } }, { type: 'text', text: '를 정해요', styles: {} }], children: [] }] } }], 'app'))
const s = spawn('node', ['--import', './test/fake-social.mjs', 'server/index.js'], { cwd: A, env: { ...process.env, SIGNUP: 'open', GOOGLE_ID: 'g', GOOGLE_SECRET: 'secret', KAKAO_ID: 'k', KAKAO_SECRET: 'secret', PORT: P, ORIGINS: U, NODE_NO_WARNINGS: '1' }, stdio: 'inherit' })
let cut = null; const seen = [] // cut에 맞는 요청은 끊는다
http.createServer((q, r) => { if (cut?.test(q.url)) return q.socket.destroy(); seen.push(q.url)
  // 소셜 회사의 로그인 화면 대신: Google은 동의를 눌러야 넘어가고, 카카오는 이미 동의한 것처럼 바로 넘어간다
  if (q.url.startsWith('/fake?')) { const v = new URL(q.url, U).searchParams, to = `${v.get('redirect_uri')}?code=${v.get('client_id') === 'g' ? 71 : 72}&state=${v.get('state')}`; if (v.get('client_id') === 'k') return r.writeHead(302, { Location: to }).end(); return r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(`<meta name=viewport content="width=device-width"><h1>가짜 동의 화면</h1><p><a style="font-size:30px" href="${to}">동의하기</a>`) }
  const u = http.request({ port: P, path: q.url, method: q.method, headers: q.headers }, (x) => { if (/^https:\/\/(accounts\.google|kauth\.kakao)\.com\//.test(x.headers.location)) x.headers.location = U + '/fake' + new URL(x.headers.location).search; r.writeHead(x.statusCode, x.headers); x.pipe(r) }); u.on('error', () => r.destroy()); r.on('close', () => u.destroy()); q.pipe(u) }).listen(Q)
const W = (n) => new Promise((r) => setTimeout(r, n)), adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 }), sh = (c) => adb('shell', c); await W(1200)
let bad = 0; const ok = (n, v, x) => { if (!v) bad++; console.log(v ? '통과' : '실패', n, v ? '' : JSON.stringify(x)?.slice(0, 500) ?? '') }
const shot = (n) => writeFileSync(join(SHOT, n + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }))
const part = async (n, f) => { try { await f() } catch (e) { bad++; console.log('멈춤', n, e.message.slice(0, 500)); try { shot('멈춤-' + n) } catch { } } }
const ui = () => { for (let i = 0; i < 4; i++) try { sh('uiautomator dump /sdcard/u.xml'); return [...adb('exec-out', 'cat', '/sdcard/u.xml').matchAll(/<node [^>]*>/g)].map(([n]) => { const g = (k) => new RegExp(` ${k}="([^"]*)"`).exec(n)?.[1] ?? '', b = g('bounds').match(/\d+/g).map(Number); return { id: g('resource-id'), text: g('text'), desc: g('content-desc'), x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 } }) } catch { } return [] }
const find = async (f, n = 12) => { for (let i = 0; i < n; i++) { const e = ui().find(f); if (e) return e; await W(700) } throw new Error('화면에서 못 찾음: ' + f + ' ' + JSON.stringify(ui().map((x) => x.text || x.desc).filter(Boolean)).slice(0, 300)) }
const tap = async (f) => { const e = await find(f); sh(`input tap ${e.x} ${e.y}`); await W(600) }, until = async (f, n = 20) => { for (let i = 0; i < n; i++) { if (await f()) return true; await W(500) } return false }
const show = (spec) => sh(`am start -n app.gps.host/.HostActivity --es show '${spec}'`), widgetId = (n) => adb('logcat', '-d', '-s', 'GPSHost:I').trim().split('\n').map((l) => new RegExp(`: ${n} (\\d+)`).exec(l)?.[1]).filter(Boolean).at(-1)

sh('settings put global hide_error_dialogs 1'); { const e = ui().find((x) => x.id === 'android:id/aerr_wait'); if (e) sh(`input tap ${e.x} ${e.y}`) }
adb('reverse', `tcp:${Q}`, `tcp:${Q}`); sh('pm grant ' + APP + ' android.permission.POST_NOTIFICATIONS'); sh('appwidget grantbind --package app.gps.host --user 0'); sh('cmd uimode night no'); adb('logcat', '-c')
console.log('기기', sh('getprop ro.build.version.release').trim(), sh('dumpsys webviewupdate').match(/Current WebView package[^\n]*/)?.[0])
const [dev] = await _android.devices(); let p

await part('주소와 로그인', async () => {
  sh('am start -n ' + APP + '/app.gps.SetupActivity'); await tap((e) => e.id.endsWith('/url')); sh(`input text ${U}`); shot('주소'); await tap((e) => e.id.endsWith('/save'))
  p = await (await dev.webView({ pkg: APP }, { timeout: 30000 })).page(); p.setDefaultTimeout(15000); await p.emulateMedia({ colorScheme: null }); p.on('pageerror', (e) => { bad++; console.log('페이지 오류', e.stack.slice(0, 500)) })
  await p.waitForSelector('input[type=password]'); shot('로그인'); await p.fill('input[name=login]', 'gps'); await p.fill('input[type=password]', pw); await p.press('input[type=password]', 'Enter'); await p.waitForSelector('.home'); await W(2500); ok('주소를 적고 로그인한다', true); shot('홈')
})
const go = async (h) => { await p.evaluate((h) => { location.hash = h }, h); await W(1200) }, wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
await part('화면', async () => {
  for (const [h, n] of [['', '홈'], ['gps', 'GPS'], ['bd', '빈 보드'], ['md', '굵은 글'], ['pg', '장보기']]) { await go(h); ok(`${n}: 옆으로 넘치지 않는다`, await wide()); shot('밝게-' + n) }
  await go('bd'); ok('줄이 없는 보드가 열린다', await p.locator('.dbv [role=tab]').count() === 2)
  await p.evaluate((c) => fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ since: 0, changes: c }) }), [{ id: 'r1', set: { type: 'page', parent: 'bd', title: '천 원', props: { n: 1000 } } }, { id: 'r2', set: { type: 'page', parent: 'bd', title: '이천 원', props: { n: 2000 } } }]); await W(1200)
  await p.click('.dbv [role=tab]:has-text("금액별")'); await W(500); ok('예전에 숨긴 묶음은 숨어 있다', await p.locator('.board section', { hasText: '₩1,000' }).count() === 0 && await p.locator('.board section', { hasText: '₩2,000' }).count() === 1)
  await p.click('.dbv [aria-label="보기 설정"]'); await W(300); await p.locator('.pop button', { hasText: '보이는 묶음' }).first().click(); await W(300); await p.locator('.pop button', { hasText: '₩1,000' }).last().click(); await W(1200); shot('묶음 메뉴'); ok('메뉴에서 다시 켠다', !get('bd').views[1].hide.length, get('bd').views[1].hide); await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
})
await part('적기와 끊김', async () => {
  await go('pg'); await p.locator('.title').click(); await W(600); sh('input keyevent KEYCODE_MOVE_END'); sh('input text abc'); ok('화면 키보드로 제목을 고친다', await until(() => get('pg').title.includes('abc')), get('pg').title); shot('키보드'); sh('input keyevent 111')
  cut = /^\/api\//; await go('md'); await p.locator('.title').click(); await p.evaluate(() => { getSelection().modify('move', 'forward', 'documentboundary'); document.execCommand('insertText', false, '가'.repeat(10001)) }); await W(500); await go('pg'); await p.locator('.title').click(); await p.evaluate(() => document.execCommand('insertText', false, 'X')); await W(800); cut = null
  await p.evaluate(() => dispatchEvent(new Event('online'))); ok('끊겼다 이어지면, 거절된 것이 있어도 나머지는 올라간다', await until(() => get('pg').title.includes('X'), 60), get('pg').title); ok('거절된 글은 서버를 바꾸지 않는다', get('md').title === '굵은 글')
  await go('md'); await p.locator('.title').click(); await p.evaluate(() => { document.execCommand('selectAll'); document.execCommand('insertText', false, '고친 글') }); ok('고치면 다시 올라간다', await until(() => get('md').title === '고친 글'), get('md').title.slice(0, 30))
})
await part('내보내기', async () => { await go('md'); await p.click('[aria-label="페이지 메뉴"]'); await W(400); await p.click('.pop >> text=내보내기'); await W(400); await p.locator('.pop button', { hasText: 'Markdown' }).first().click(); const f = () => sh('ls /sdcard/Download').trim(); ok('Markdown 파일이 다운로드에 저장된다', await until(() => /\.md/.test(f())), f()); ok('굵은 글과 조사가 그대로다', sh('cat /sdcard/Download/*.md').includes('를 정해요'), sh('cat /sdcard/Download/*.md')); await p.keyboard.press('Escape') })

await part('위젯', async () => {
  show('Glance:380x190,Today:185x220,Next:185x220,Gps:380x220'); await W(5000); shot('위젯1'); show('Cal:380x300,Week:380x130,Add:380x70,Recent:185x200,Progress:185x200'); await W(4000); shot('위젯2')
  sh('cmd uimode night yes'); await W(3000); shot('위젯2-어둡게'); show('Glance:380x190,Today:185x220,Worry:185x220'); await W(4000); shot('위젯1-어둡게'); sh('cmd uimode night no'); await W(2000)
  await tap((e) => e.desc === '신발 사기, 완료' || (e.desc.includes('신발 사기') && e.desc.includes('완료'))); ok('오늘 위젯에서 체크하면 서버에 들어간다', await until(() => get('ep').status === 'done'), get('ep').status); shot('오늘 체크')
  show('Add:380x70'); await W(2500); await tap((e) => e.id.endsWith('/a_plan')); await find((e) => e.id.endsWith('/text')); sh('input text memo123'); await W(500); shot('빠른 추가'); await tap((e) => e.id.endsWith('/save')); ok('빠른 추가가 서버에 들어간다', await until(() => named('memo123')))
})
await part('테마 색', async () => {
  // 화면에서 그 색에 가까운 점을 센다. screencap은 머리 16바이트 뒤로 RGBA를 준다
  const dots = (...hex) => { const b = execFileSync('adb', ['exec-out', 'screencap'], { maxBuffer: 1 << 28 }), c = hex.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))), n = hex.map(() => 0); for (let i = 16; i + 3 < b.length; i += 4) for (let k = 0; k < c.length; k++) if (Math.abs(b[i] - c[k][0]) < 5 && Math.abs(b[i + 1] - c[k][1]) < 5 && Math.abs(b[i + 2] - c[k][2]) < 5) n[k]++; return n }
  const { tones } = await import('file://' + encodeURI(A + '/shared/theme.js')), [day, night] = tones('#7a4a9a').accent, old = ['#386f3b', '#9cc68f']
  const sets = [['목록', 'Today:185x220,Gps:380x220,Progress:185x200,Add:380x70'], ['달력', 'Cal:380x300,Week:380x130,Progress:380x200']], set = async (c) => { sh('am start -n ' + APP + '/app.gps.MainActivity'); await W(1500); await p.evaluate((c) => fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ since: 0, changes: [{ id: 'theme', set: { type: 'page', sync: true, accent: c } }] }) }), c); await W(1000) }
  const look = async (mode, accent, gone) => { sh(`cmd uimode night ${mode}`); await W(2000); for (const [n, s] of sets) { show(s); let d; const good = await until(() => { d = dots(accent, gone); return d[0] > 300 && d[1] < 30 }, 8); ok(`${n} 위젯의 강조가 ${accent} 하나다`, good, d); shot(`테마-${n}-${accent.slice(1)}`) } }
  await look('no', old[0], day); await set('#7a4a9a'); await look('no', day, old[0]); await look('yes', night, old[1])
  show('Add:380x70'); await W(2500); await tap((e) => e.id.endsWith('/a_plan')); await find((e) => e.id.endsWith('/text')); await W(800); ok('빠른 추가 창도 같은 색이다', dots(night, old[1])[0] > 300, dots(night, old[1])); shot('테마-빠른추가'); sh('input keyevent KEYCODE_BACK'); sh('input keyevent KEYCODE_BACK')
  await set('#386f3b'); await look('no', old[0], day)
})
await part('페이지 위젯', async () => {
  show('Page:380x300'); await W(2500); sh(`am start -n app.gps.host/.HostActivity --es config ${widgetId('Page')}`); await tap((e) => e.text.startsWith('장보기')); await W(3000)
  const box = (t) => ui().find((e) => e.desc.startsWith(t + ', 완료'))?.desc
  ok('고정한 페이지가 보인다', box('우유') === '우유, 완료', ui().map((e) => e.desc)); await tap((e) => e.desc === '우유, 완료'); ok('페이지 위젯에서 체크하면 서버에 들어간다', await until(() => get('pg').blocks[0].props.checked)); await W(2500); ok('체크가 그대로 보인다', box('우유') === '우유, 완료 취소', box('우유'))
  cut = /^\/api\/widget\/page\//; await tap((e) => e.desc === '달걀, 완료'); ok('페이지를 다시 못 받아도 체크는 서버에 들어간다', await until(() => get('pg').blocks[1].props.checked)); await W(5000); shot('페이지 위젯 끊김'); ok('페이지를 다시 못 받아도 체크가 남는다', box('달걀') === '달걀, 완료 취소', box('달걀'))
  cut = null; seen.length = 0; sh('am start -n ' + APP + '/app.gps.MainActivity'); await W(2500); sh('am start -n app.gps.host/.HostActivity'); ok('이어지면 페이지를 다시 받는다', await until(() => seen.some((u) => u.startsWith('/api/widget/page/'))), seen); await W(2000); ok('다시 받은 뒤에도 서버 값과 맞는다', box('달걀') === '달걀, 완료 취소', box('달걀')); shot('페이지 위젯 이어짐')
})
await part('어두운 화면', async () => { sh('am start -n ' + APP + '/app.gps.MainActivity'); await W(1500); const lum = () => p.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.body).backgroundColor; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data[0] }); ok('밝은 바탕', await lum() > 200, await lum()); sh('cmd uimode night yes'); await W(2500); ok('켜 둔 채 기기를 어둡게 하면 따라 바뀐다', await lum() < 60, await lum()); for (const [h, n] of [['', '홈'], ['bd', '보드'], ['pg', '장보기']]) { await go(h); ok(`어두운 ${n}: 옆으로 넘치지 않는다`, await wide()); shot('어둡게-' + n) } })
await part('정확한 알림 권한', async () => {
  const at = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
  // 서버를 거쳐 넣어야 위젯 데이터에 바로 실린다
  await p.evaluate((c) => fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ since: 0, changes: c }) }), [{ id: 'rm', set: { type: 'page', title: '알림 글', blocks: [{ id: 'a1', type: 'paragraph', content: [{ type: 'date', props: { s: at, r: 0 } }], children: [] }] } }])
  sh('am start -n app.gps.host/.HostActivity'); ok('권한이 없어도 알림을 예약한다', await until(() => sh('dumpsys alarm').includes('app.gps.ReminderReceiver'))); sh('am start -n ' + APP + '/app.gps.MainActivity'); await find((e) => e.text === '설정 열기'); shot('정확한 알림'); await tap((e) => e.text === '괜찮아요')
  sh('am start -n app.gps.host/.HostActivity'); await W(1000); sh('am start -n ' + APP + '/app.gps.MainActivity'); await W(3000); ok('한 번만 묻는다', !ui().some((e) => e.text === '설정 열기'))
})
if (existsSync('/tmp/preset.apk')) await part('주소를 넣어 빌드한 앱', async () => {
  sh('pm clear ' + APP); adb('install', '-r', '/tmp/preset.apk'); sh('am start -n ' + APP + '/app.gps.MainActivity')
  await find((e) => /비밀번호/.test(e.text + e.desc), 25); shot('주소 없이 시작'); ok('주소를 묻지 않고 바로 로그인 화면이 열린다', !ui().some((e) => e.id.endsWith('/url')))
})
await part('소셜 로그인', async () => {
  const B = 'com.android.chrome'; if (!sh('pm list packages ' + B).includes(B)) return ok('Chrome이 있는 기기다', false)
  // Chrome의 첫 안내 화면을 건너뛴다
  sh(`am set-debug-app --persistent ${B}`); sh('echo "chrome --disable-fre --no-first-run --no-default-browser-check" > /data/local/tmp/chrome-command-line'); sh('am force-stop ' + B); console.log('Chrome', sh(`dumpsys package ${B}`).match(/versionName=\S+/)?.[0])
  const open = async () => { sh('pm clear ' + APP); sh('pm grant ' + APP + ' android.permission.POST_NOTIFICATIONS'); sh('am start -n ' + APP + '/app.gps.MainActivity'); const e = await find((e) => e.id.endsWith('/url') || /Google/.test(e.text + e.desc), 25); if (e.id.endsWith('/url')) { sh(`input tap ${e.x} ${e.y}`); sh(`input text ${U}`); await tap((e) => e.id.endsWith('/save')) } }, front = () => sh('dumpsys activity activities').match(/(?:topResumedActivity|ResumedActivity)[^\n]*/)?.[0] ?? ''
  for (const [name, tapTo] of [['Google', '동의하기'], ['카카오', null]]) {
    await open(); await tap((e) => (e.text + e.desc).includes(name)); if (tapTo) { await find((e) => e.text === tapTo || e.desc === tapTo, 25); shot('소셜-동의'); await tap((e) => e.text === tapTo || e.desc === tapTo) }
    const back = await until(() => front().includes('app.gps.MainActivity'), 30); shot('소셜-돌아옴-' + name); ok(`${name}: 묻는 화면 없이 앱으로 돌아온다`, back, [front(), ui().map((x) => x.text || x.desc).filter(Boolean)])
    await find((e) => /새로 시작하기/.test(e.text + e.desc)); ok(`${name}: 로그인이 앱으로 이어진다`, true)
  }
})
// 검사 도구(uiautomator)가 멈춘 기록은 알려만 주고, 우리 앱의 것만 실패로 센다
const log = adb('logcat', '-d').split('\n'), crash = log.filter((l) => /AndroidRuntime: Process: (app\.gps|io\.github\.wndgur2)|ANR in (app\.gps|io\.github\.wndgur2)|GPS *: widget/.test(l)); log.forEach((l, i) => { if (/FATAL EXCEPTION/.test(l)) console.log(log.slice(i, i + 8).join('\n')) }); ok('앱이 멈춘 기록이 없다', !crash.length, crash)
s.kill(); console.log(bad ? `실패 ${bad}` : '모두 통과'); process.exit(bad ? 1 : 0)
