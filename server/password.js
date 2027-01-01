// 비밀번호 정하기: 화면에 보이지 않게 입력받고, 기존 로그인과 MCP 연결은 모두 끊는다
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { setPassword } from './auth.js'
const ask = (q) => new Promise((ok) => { process.stdout.write(q); const r = createInterface({ input: process.stdin, output: new Writable({ write: (c, e, f) => f() }), terminal: true }); r.on('SIGINT', () => process.exit(1)); r.question('', (a) => { r.close(); process.stdout.write('\n'); ok(a) }) })
const a = await ask('새 비밀번호 (10자 이상): ')
if (a.length < 10) { console.log('10자 이상으로 정해주세요. 바뀌지 않았습니다.'); process.exit(1) }
if (a !== await ask('한 번 더: ')) { console.log('서로 다릅니다. 바뀌지 않았습니다.'); process.exit(1) }
setPassword(a); console.log('비밀번호를 정했습니다.')
