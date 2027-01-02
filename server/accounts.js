import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

// 누가 쓰는지만 담는다. 글은 사람마다 다른 파일에 있다(db.js).
export const DATA = process.env.DATA_DIR || './data', OWNER = 'owner'
mkdirSync(join(DATA, 'backups', 'accounts'), { recursive: true })
export const acc = new DatabaseSync(join(DATA, 'accounts.sqlite'))
acc.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
create table if not exists users(id text primary key, login text unique, name text not null, pw text, created integer not null);
create table if not exists identities(provider text not null, sub text not null, user text not null, label text not null, primary key(provider, sub));
create table if not exists tokens(hash text primary key, user text not null, kind text not null, client text, expires integer not null);
create table if not exists clients(id text primary key, json text not null, created integer not null);
create table if not exists pubs(token text primary key, user text not null);`)
export const tx = (f) => { acc.exec('begin immediate'); try { const r = f(); acc.exec('commit'); return r } catch (e) { acc.exec('rollback'); throw e } }
export const userOf = (id) => acc.prepare('select * from users where id=?').get(id)
export const byLogin = (login) => acc.prepare('select * from users where login=?').get(login)
export const users = () => acc.prepare('select id from users order by created').all().map((r) => r.id)
export function addUser({ login = null, name, pw = null, id = randomBytes(12).toString('hex') }) { acc.prepare('insert into users values(?,?,?,?,?)').run(id, login, name, pw, Date.now()); return id }

// 혼자 쓰던 서버를 그대로 이어받는다. 글은 옮기지 않고, 비밀번호와 로그인, MCP 연결만 베껴 온다.
// 예전 표는 지우지 않으므로 이전 버전으로 되돌려도 그대로 열린다.
const old = join(DATA, 'gps.sqlite')
if (!userOf(OWNER) && existsSync(old)) {
  const d = new DatabaseSync(old)
  try {
    const has = (t) => d.prepare("select 1 from sqlite_master where type='table' and name=?").get(t), pw = has('kv') && d.prepare("select v from kv where k='password'").get()?.v
    if (pw) tx(() => {
      if (userOf(OWNER)) return
      addUser({ id: OWNER, login: 'gps', name: 'GPS', pw })
      for (const t of d.prepare('select * from tokens').all()) acc.prepare('insert or ignore into tokens values(?,?,?,?,?)').run(t.hash, OWNER, t.kind, t.client, t.expires)
      for (const c of d.prepare('select * from clients').all()) acc.prepare('insert or ignore into clients values(?,?,?)').run(c.id, c.json, c.created)
    })
  } finally { d.close() }
}

/** 공개 링크는 주인만 비운다. 링크를 아는 남이 같은 값을 적어 자기 글을 걸지 못하게 한다. */
export const dropUser = (id) => tx(() => { acc.prepare("update pubs set user='' where user=?").run(id); for (const t of ['tokens', 'identities']) acc.prepare(`delete from ${t} where user=?`).run(id); acc.prepare('delete from users where id=?').run(id) })

// 공개 링크가 누구의 것인지. 먼저 쓴 사람의 것이고, 남이 같은 값을 적어도 바뀌지 않는다.
export const pubUser = (t) => acc.prepare('select user from pubs where token=?').get(t)?.user
export const pubOn = (t, user) => acc.prepare('insert or ignore into pubs values(?,?)').run(t, user)
export const pubOff = (t, user) => acc.prepare('delete from pubs where token=? and user=?').run(t, user)

// 하루에 한 번, 14일치
export function keepDaily(db, dir) { const d = new Date(), f = join(dir, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.sqlite`); if (!existsSync(f)) db.prepare('vacuum into ?').run(f); readdirSync(dir).filter((n) => n.endsWith('.sqlite')).sort().slice(0, -14).forEach((n) => unlinkSync(join(dir, n))) }
export const backupAccounts = () => keepDaily(acc, join(DATA, 'backups', 'accounts'))
