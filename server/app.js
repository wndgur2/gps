import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { DATA } from './accounts.js'

// 안드로이드 앱 파일. deploy/apk.sh가 data/app에 incipit-<버전>.apk로 올리고, 가장 높은 버전을 내려 준다. 서버 주소가 들어 있어 저장소에는 두지 않는다.
const dir = join(DATA, 'app'), ver = (f) => +(/^incipit-(\d+)\.apk$/.exec(f)?.[1] ?? 0)
/** 받을 수 있는 가장 새 버전. 없으면 null */
export const apk = () => { try { return Math.max(0, ...readdirSync(dir).map(ver)) || null } catch { return null } }
export const sendApk = (q, r) => { const v = apk(); if (!v) return r.status(404).type('text').send('아직 받을 수 있는 앱이 없어요'); r.sendFile(`incipit-${v}.apk`, { root: dir, cacheControl: false, headers: { 'Cache-Control': 'no-cache', 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': `attachment; filename="incipit-1.0.${v}.apk"` } }, (e) => e && !r.headersSent && r.sendStatus(404)) }
