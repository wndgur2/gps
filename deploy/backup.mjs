// 배포 직전 DB 사본. 하루에 처음 배포할 때의 것을 남기고, 지난 것은 앱의 매일 백업과 함께 14개까지만 남는다.
import { DatabaseSync } from 'node:sqlite'; import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'; import { dirname, join } from 'node:path'
const DATA = process.env.DATA_DIR || './data', d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dbs = readdirSync(DATA, { recursive: true }).filter((f) => /(^|\/)(gps|accounts)\.sqlite$/.test(f) && !/(^|\/)(backups|files)\//.test(f)); let n = 0
for (const f of dbs) {
  const at = dirname(join(DATA, f)), dir = f.endsWith('accounts.sqlite') ? join(at, 'backups', 'accounts') : join(at, 'backups'), to = join(dir, `${day}-deploy.sqlite`)
  if (existsSync(to)) continue
  mkdirSync(dir, { recursive: true }); const db = new DatabaseSync(join(DATA, f)); db.exec('pragma busy_timeout=5000'); rmSync(to + '.tmp', { force: true }); db.prepare('vacuum into ?').run(to + '.tmp'); db.close(); renameSync(to + '.tmp', to); n++ // 끝까지 쓴 것만 백업으로 친다
}
console.log(`DB ${dbs.length}개 중 ${n}개 백업`)
