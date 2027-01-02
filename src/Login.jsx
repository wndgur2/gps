import { createSignal, createResource, onMount, For, Show } from 'solid-js'
import { login, api, unsent, switchUser, stay, closeAccount } from './sync'
import { say, confirm, canApk } from './ui'
import { logos } from '../shared/brands.js'

// 소셜 로그인을 마치고 돌아오면 주소에 결과가 붙어 온다
const SAID = { fail: '로그인하지 못했어요. 다시 해 주세요.', cancel: '로그인을 취소했어요.', closed: '지금은 새로 가입할 수 없어요.', wait: '너무 많이 시도했어요. 잠시 뒤에 다시 해 주세요.', again: '로그인이 풀리거나 계정이 바뀌어서 연결하지 못했어요. 로그인하고 다시 연결해 주세요.', taken: '이미 다른 인시핏 계정에 연결된 소셜 계정이에요. 그 계정을 쓰지 않으면, 그 소셜로 로그인해 계정을 삭제한 뒤 다시 연결해 주세요.', none: '그 소셜 계정으로 만든 인시핏 계정이 없어요. 다른 방법으로 확인해 주세요.', same: '그 계정에는 이미 같은 곳의 다른 소셜 계정이 연결되어 있어요.', one: '이미 같은 곳의 다른 계정이 연결되어 있어요. 먼저 해제해 주세요.', linked: '연결했어요. 이제 이 계정으로도 로그인할 수 있어요.' }
const how = new URLSearchParams(location.search).get('login'); if (how) history.replaceState(history.state, '', location.pathname + location.hash)
/** 계정 설정에서 떠났다가 돌아왔으면 'account' */
export const arrived = ['linked', 'taken', 'one'].includes(how) ? 'account' : null
const Social = (p) => <a class="ds-btn social" href={p.href}><span innerHTML={logos[p.id]} />{p.children}</a>
const Name = (p) => ({ google: 'Google', kakao: '카카오', naver: '네이버' })[p.id] ?? p.id

export default function Login(p) {
  const [me] = createResource(() => api('me').catch(() => ({ social: [] }))), [fresh, setFresh] = createSignal(false), [err, setErr] = createSignal(SAID[how] ?? ''), [busy, setBusy] = createSignal(false)
  const go = async (e) => { e.preventDefault(); const f = new FormData(e.target); setBusy(true); setErr(''); try { await login(fresh() ? 'join' : 'login', { login: f.get('login'), password: f.get('password') }); p.done?.() } catch (r) { setErr(r.message); setBusy(false) } }
  const flip = () => { setErr(''); setFresh(!fresh()) }
  const [lost, setLost] = createSignal(null), find = async (e) => { e.preventDefault(); setBusy(true); setErr(''); const to = new FormData(e.target).get('login'); try { await api('forgot', { login: to }); setLost(to) } catch (r) { setErr(r.message) } setBusy(false) }
  const back = <button class="ds-btn ds-btn--ghost" type="button" onClick={() => { setErr(''); setLost(null) }}>로그인으로 돌아가기</button>
  const [skip, setSkip] = createSignal(false)
  return <Show when={!(me.loading && ['new', 'none', 'same'].includes(how))}><Show when={skip() || !me()?.fresh} fallback={<Fresh me={me()} again={p.again} done={p.done} skip={() => { setErr(''); setSkip(true) }} />}><Show when={lost() === null} fallback={<div class="login"><h1 class="ds-h1">{lost() ? '메일을 확인해 주세요' : '비밀번호 찾기'}</h1>
    <Show when={lost()} fallback={<><p>가입한 이메일로 로그인 방법과 비밀번호를 다시 정하는 주소를 보내요.</p><form class="alt" onSubmit={find}><label class="ds-field"><span class="ds-label">이메일</span><input class="ds-input" type="email" name="login" autocomplete="username" required ref={(el) => setTimeout(() => el.focus())} /></label><Show when={err()}><p role="alert">{err()}</p></Show><button class="ds-btn ds-btn--primary" disabled={busy()} aria-busy={busy()}>메일 받기</button></form></>}><p role="status">{lost()} 주소로 가입했거나 연결한 계정이 있으면 메일이 도착해요. 보이지 않으면 스팸함도 확인해 주세요.</p></Show>{back}</div>}>
  <div class="login"><h1 class="ds-h1">{p.again ? '다시 로그인해 주세요' : fresh() ? '인시핏 시작하기' : '인시핏'}</h1><Show when={p.again}><p>고친 내용은 이 기기에 남아 있어요. 쓰던 계정으로 로그인하면 이어서 올려요.</p></Show>
    <form class="alt" onSubmit={go}><label class="ds-field"><span class="ds-label">{fresh() ? '이메일' : '이메일 또는 아이디'}</span><input class="ds-input" type="text" inputmode="email" name="login" autocomplete="username" autocapitalize="none" spellcheck={false} required ref={(el) => setTimeout(() => el.focus())} /></label>
      <label class="ds-field"><span class="ds-label">비밀번호{fresh() ? ' (10자 이상)' : ''}</span><input class="ds-input" type="password" name="password" autocomplete={fresh() ? 'new-password' : 'current-password'} minlength={fresh() ? 10 : undefined} required /></label>
      <Show when={err()}><p role="alert">{err()}</p></Show><button class="ds-btn ds-btn--primary" disabled={busy()} aria-busy={busy()}>{fresh() ? '가입하기' : '로그인'}</button><Show when={me()?.mail && !fresh()}><button class="ds-btn ds-btn--ghost" type="button" onClick={() => { setErr(''); setLost('') }}>비밀번호를 잊었어요</button></Show></form>
    <Show when={me()?.social.length}><div class="or">또는</div><div class="alt"><For each={me().social}>{(s) => <Social id={s.id} href={'/auth/' + s.id}>{s.name}로 계속하기</Social>}</For></div></Show>
    <Show when={me()?.join && !p.again}><button class="ds-btn ds-btn--ghost" type="button" onClick={flip}>{fresh() ? '이미 계정이 있어요' : '처음이에요. 이메일로 가입하기'}</button></Show><Show when={me()?.apk && canApk}><a class="ds-btn ds-btn--ghost" href="/app.apk">안드로이드 앱 받기</a></Show><a class="ds-btn ds-btn--ghost" href="/privacy" target="_blank" rel="noopener">개인정보 처리방침</a></div></Show></Show></Show>
}

// 처음 보는 소셜 계정으로 들어왔을 때. 묻지 않고 가입시키면 쓰던 사람에게 빈 계정이 생긴다.
function Fresh(p) {
  const f = p.me.fresh, [old, setOld] = createSignal(!p.me.join || ['none', 'same'].includes(how)), [err, setErr] = createSignal(SAID[how] ?? ''), [busy, setBusy] = createSignal(false), others = () => p.me.social.filter((s) => s.id !== f.id)
  const act = async (to, body, said) => { setBusy(true); setErr(''); try { await login(to, body); if (said) say(said); p.done?.() } catch (r) { setErr(r.message); setBusy(false) } }
  const cancel = async () => { await api('social/cancel', {}).catch(() => {}); p.skip() }
  return <div class="login"><h1 class="ds-h1">{old() ? '쓰던 계정에 연결하기' : '처음 쓰는 소셜 계정이에요'}</h1>
    <Show when={old()} fallback={<><p>{Name(f)} 계정 <b>{f.label}</b>에 연결된 인시핏 계정이 없어요. 이미 인시핏을 쓰고 있었다면 쓰던 계정에 연결해 주세요.</p><Show when={err()}><p role="alert">{err()}</p></Show>
      <div class="alt"><button class="ds-btn ds-btn--primary" disabled={busy()} onClick={() => { setErr(''); setOld(true) }}>쓰던 계정에 연결하기</button><button class="ds-btn" disabled={busy()} aria-busy={busy()} onClick={() => act('social/new', {})}>새로 시작하기</button></div></>}>
      <p>쓰던 계정으로 한 번 확인하면, 다음부터 {Name(f)}로 바로 들어와요.</p>
      <form class="alt" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.target); act('social/old', { login: v.get('login'), password: v.get('password') }, SAID.linked) }}><label class="ds-field"><span class="ds-label">이메일 또는 아이디</span><input class="ds-input" type="text" inputmode="email" name="login" autocomplete="username" autocapitalize="none" spellcheck={false} required ref={(el) => setTimeout(() => el.focus())} /></label>
        <label class="ds-field"><span class="ds-label">비밀번호</span><input class="ds-input" type="password" name="password" autocomplete="current-password" required /></label><Show when={err()}><p role="alert">{err()}</p></Show><button class="ds-btn ds-btn--primary" disabled={busy()} aria-busy={busy()}>확인하고 연결하기</button></form>
      <Show when={others().length}><div class="or">또는</div><div class="alt"><For each={others()}>{(s) => <Social id={s.id} href={`/auth/${s.id}?with=1`}>{s.name}로 확인하기</Social>}</For></div></Show></Show>
    <Show when={old() && p.me.join} fallback={<button class="ds-btn ds-btn--ghost" type="button" disabled={busy()} onClick={cancel}>다른 방법으로 로그인하기</button>}><button class="ds-btn ds-btn--ghost" type="button" disabled={busy()} onClick={() => { setErr(''); setOld(false) }}>뒤로</button></Show></div>
}

export function Other() {
  const n = unsent(), [err, setErr] = createSignal(''), fresh = async () => { if (!n || await confirm({ t: '이 기기의 내용을 지울까요?', d: `이전 계정에 올리지 못한 항목 ${n}개가 사라져요.`, ok: '지우고 열기', danger: true })) await switchUser() }
  return <div class="login"><h1 class="ds-h1">다른 계정으로 로그인했어요</h1><p>이 기기에는 이전 계정의 내용이 담겨 있어요. 두 계정의 내용은 섞지 않아요.</p><Show when={n}><p>아직 올리지 못한 항목이 {n}개 있어요. 이전 계정으로 로그인하면 올릴 수 있어요.</p></Show><Show when={err()}><p role="alert">{err()}</p></Show>
    <div class="alt"><button class="ds-btn ds-btn--primary" onClick={fresh}>지금 계정으로 열기</button><button class="ds-btn" onClick={() => stay().catch((e) => setErr(e.message))}>이전 계정으로 로그인하기</button></div></div>
}

export function Account(p) {
  let box; const [end, setEnd] = createSignal(false), [a, setA] = createSignal(null), [err, setErr] = createSignal(arrived && how !== 'linked' ? SAID[how] : ''), [busy, setBusy] = createSignal(false)
  onMount(async () => { box.showModal(); if (how === 'linked') say(SAID.linked); try { setA(await api('account')) } catch (e) { setErr(e.message) } })
  const act = async (f) => { setBusy(true); setErr(''); try { await f() } catch (e) { setErr(e.message) } setBusy(false) }
  const save = (e) => { e.preventDefault(); const t = e.target, f = Object.fromEntries(new FormData(t)); act(async () => { setA(await api('account', f)); t.reset(); say(f.password ? '바꿨어요. 다른 기기와 MCP는 다시 로그인해야 해요.' : '바꿨어요') }) }
  const wipe = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); if (!a().password && f.word.trim() !== '삭제') return setErr("'삭제'라고 적어 주세요."); act(() => closeAccount({ current: f.current })) }
  return <dialog class="ds-dialog acct" ref={box} closedby="any" onClose={p.close}><h2>{end() ? '계정을 삭제할까요?' : '계정'}</h2><Show when={a()} fallback={<p>{err() || '불러오는 중'}</p>}><Show when={!end()} fallback={<form onSubmit={wipe}><p>글, 파일, 이력, 공개 링크를 모두 지워요. 되돌릴 수 없어요. 남길 것은 먼저 내보내 주세요.</p>
      <Show when={a().password} fallback={<label class="ds-field"><span class="ds-label">확인하려면 '삭제'라고 적어 주세요</span><input class="ds-input" name="word" autocomplete="off" required /></label>}><label class="ds-field"><span class="ds-label">지금 비밀번호</span><input class="ds-input" type="password" name="current" autocomplete="current-password" required /></label></Show>
      <Show when={err()}><p role="alert">{err()}</p></Show><div class="ds-dialog-actions"><button type="button" class="ds-btn" onClick={() => { setErr(''); setEnd(false) }}>취소</button><button class="ds-btn ds-btn--danger" disabled={busy()} aria-busy={busy()}>계정 삭제</button></div></form>}>
    <ul><For each={a().social}>{(s) => <li><span>{Name(s)}<Show when={s.on}><small>{s.on}</small></Show></span><Show when={s.on} fallback={<a class="ds-btn" href={`/auth/${s.id}?link=1&user=${a().id}`}>연결</a>}><button class="ds-btn" disabled={busy()} onClick={() => act(async () => setA(await api('account/unlink', { provider: s.id })))}>해제</button></Show></li>}</For></ul>
    <form onSubmit={save}><label class="ds-field"><span class="ds-label">이메일</span><input class="ds-input" type="text" inputmode="email" name="login" autocomplete="username" autocapitalize="none" value={a().login ?? ''} required /></label>
      <Show when={a().password}><label class="ds-field"><span class="ds-label">지금 비밀번호</span><input class="ds-input" type="password" name="current" autocomplete="current-password" required /></label></Show>
      <label class="ds-field"><span class="ds-label">{a().password ? '새 비밀번호 (바꿀 때만)' : '비밀번호 (10자 이상)'}</span><input class="ds-input" type="password" name="password" autocomplete="new-password" minlength="10" required={!a().password} /></label>
      <Show when={err()}><p role="alert">{err()}</p></Show><div class="ds-dialog-actions"><button type="button" class="ds-btn" onClick={() => box.close()}>닫기</button><button class="ds-btn ds-btn--primary" disabled={busy()} aria-busy={busy()}>저장</button></div></form><Show when={!a().owner}><button type="button" class="ds-btn ds-btn--ghost bye" onClick={() => { setErr(''); setEnd(true) }}>계정 삭제</button></Show></Show></Show></dialog>
}
