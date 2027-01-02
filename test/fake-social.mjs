// 검사용: 소셜 로그인 회사의 서버를 흉내 낸다. node --import 로 먼저 불러온다. code가 곧 사용자 번호다.
const real = globalThis.fetch, json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url, o) => {
  const { host } = new URL(url), n = o?.headers?.Authorization?.slice(7)
  if (['oauth2.googleapis.com', 'kauth.kakao.com', 'nid.naver.com'].includes(host)) { const b = o.body; if (b.get('client_secret') !== 'secret' || !b.get('redirect_uri').endsWith('/callback') || (host === 'oauth2.googleapis.com' && !b.get('code_verifier')) || b.get('code') === 'bad') return json({ error: 'invalid_grant' }, 400); return json({ access_token: b.get('code') }) }
  if (host === 'openidconnect.googleapis.com') return json({ sub: n, name: '구글 ' + n, email: n + '@gmail.com' })
  if (host === 'kapi.kakao.com') return json({ id: +n, kakao_account: { profile: { nickname: '카카오 ' + n } } })
  if (host === 'openapi.naver.com') return json({ resultcode: '00', response: { id: n, nickname: '네이버 ' + n } })
  return real(url, o)
}
