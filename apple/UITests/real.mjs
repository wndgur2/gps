// 끊겨도 열리는지 보는 검사(OfflineTests)용 진짜 서버. 데이터는 임시 폴더에만 둔다.  npx vite build && node apple/UITests/real.mjs
// 서버는 8098, 끄고 켜는 스위치는 8097: GET /down, GET /up
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..'), U = 'http://localhost:8098'
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'gps-real-'))
const { setPassword } = await import('../../server/auth.js'), { save, as } = await import('../../server/db.js')
await setPassword('offline-check'); as('owner', () => save([{ id: 'goal-offline', set: { type: 'goal', title: '끊겨도 보이는 목표', status: 'doing', blocks: [], links: [], createdAt: Date.now(), updatedAt: Date.now() } }], 'app'))
let s; const up = async () => { s ??= spawn('node', ['server/index.js'], { cwd: root, env: { ...process.env, PORT: 8098, ORIGINS: U }, stdio: 'inherit' }); for (;;) try { await fetch(U + '/healthz'); return } catch { await new Promise((r) => setTimeout(r, 200)) } }
const down = () => new Promise((ok) => { if (!s) return ok(); s.on('exit', ok); s.kill('SIGKILL'); s = null })
await up()
createServer(async (q, r) => { await (q.url === '/down' ? down() : up()); r.end('ok') }).listen(8097, '127.0.0.1')
for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => { s?.kill(); process.exit() })
