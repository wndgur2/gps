// 검사용 메일 서버. 받은 메일을 { to, text }로 모은다
import { createServer } from 'node:net'
export async function mailbox(port) {
  const got = [], s = createServer((c) => { let to = [], data = null, buf = ''; c.on('error', () => {}); c.write('220 test\r\n'); c.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2)
    if (data) { if (l !== '.') { data.push(l); continue } const raw = data.join('\n'), cut = raw.indexOf('\n\n'), body = raw.slice(cut + 2); got.push({ to, text: /base64/i.test(raw.slice(0, cut)) ? Buffer.from(body, 'base64').toString() : Buffer.from(body.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1').toString() }); data = null; to = []; c.write('250 ok\r\n') }
    else if (/^rcpt to:/i.test(l)) { to.push(/<(.*)>/.exec(l)[1]); c.write('250 ok\r\n') } else if (/^data/i.test(l)) { data = []; c.write('354 go\r\n') } else if (/^quit/i.test(l)) c.end('221 bye\r\n'); else c.write('250 ok\r\n') } }) })
  await new Promise((r) => s.listen(port, '127.0.0.1', r))
  return { got, next: async (n) => { for (let i = 0; i < 60 && got.length < n; i++) await new Promise((r) => setTimeout(r, 50)); return got[n - 1] }, close: () => s.close() }
}
