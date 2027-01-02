// 떠 있는 서버의 MCP를 공개 주소로 확인한다: node server/live.js https://주소
// 처음 만든 계정으로 10분짜리 임시 토큰을 만들어 쓰고 끝나면 지운다. 만든 시험 항목은 휴지통을 거쳐 완전히 지운다.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { issue, revoke } from './auth.js'
import { users } from './accounts.js'
const U = process.argv[2], token = issue('access', 6e5, users()[0]), c = new Client({ name: 'live-check', version: '1' }), say = (t, v) => console.log(t, v)
try {
  const no = await fetch(U + '/mcp', { method: 'POST' }); say('로그인 없이 MCP', no.status); say('안내', no.headers.get('www-authenticate'))
  say('자원 안내', JSON.stringify(await (await fetch(U + '/.well-known/oauth-protected-resource/mcp')).json())); const m = await (await fetch(U + '/.well-known/oauth-authorization-server')).json(); say('인증 안내', [m.issuer, m.authorization_endpoint, m.token_endpoint, m.registration_endpoint].join(' '))
  await c.connect(new StreamableHTTPClientTransport(new URL(U + '/mcp'), { requestInit: { headers: { Authorization: 'Bearer ' + token } } }))
  say('도구', (await c.listTools()).tools.map((t) => t.name).join(', '))
  const call = async (name, args) => { const t = performance.now(), r = await c.callTool({ name, arguments: args }); if (r.isError) throw new Error(r.content[0].text); say(name, Math.round(performance.now() - t) + 'ms'); return JSON.parse(r.content[0].text) }
  const x = await call('create_item', { type: 'plan', title: 'MCP 확인용', body: '처음 글' }); await call('append_body', { id: x.id, body: '- 덧붙인 글' })
  const y = await call('get_item', { id: x.id }); if (y.body !== '처음 글\n\n- 덧붙인 글') throw new Error('본문이 다름: ' + y.body)
  const h = await call('list_history', { id: x.id }); if (h[0].before.body !== '처음 글') throw new Error('이력이 다름'); await call('delete_item', { id: x.id }); await call('restore_item', { id: x.id }); await call('delete_item', { id: x.id }); await call('delete_forever', { ids: [x.id] }); console.log('통과')
} catch (e) { console.error('실패', e.message); process.exitCode = 1 } finally { revoke(token); await c.close() }
