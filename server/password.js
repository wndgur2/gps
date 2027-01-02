// 비밀번호 정하기: 그 계정의 로그인과 MCP 연결은 모두 끊는다. 없는 이메일이면 계정을 만든다.
// node server/password.js [이메일]. 이메일을 빼면 처음 계정(gps)이다.
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { setPassword, tidyLogin, goodLogin } from './auth.js'
import { byLogin } from './accounts.js'
const ask = (q) => new Promise((ok) => { process.stdout.write(q); const r = createInterface({ input: process.stdin, output: new Writable({ write: (c, e, f) => f() }), terminal: true }); r.on('SIGINT', () => process.exit(1)); r.question('', (a) => { r.close(); process.stdout.write('\n'); ok(a) }) })
const login = tidyLogin(process.argv[2] ?? 'gps'), known = byLogin(login)
if (!known && login !== 'gps' && !goodLogin(login)) { console.log('이메일 주소를 확인해 주세요.'); process.exit(1) }
console.log(known ? `${login} 계정의 비밀번호를 바꿉니다.` : `${login} 계정을 새로 만듭니다.`)
const a = await ask('새 비밀번호 (10자 이상): ')
if (a.length < 10) { console.log('10자 이상으로 정해주세요. 바뀌지 않았습니다.'); process.exit(1) }
if (a !== await ask('한 번 더: ')) { console.log('서로 다릅니다. 바뀌지 않았습니다.'); process.exit(1) }
await setPassword(a, login); console.log('비밀번호를 정했습니다.')
