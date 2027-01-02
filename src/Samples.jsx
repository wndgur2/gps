import { createMemo, Show } from 'solid-js'
import { ctx, ops, items, peek, related, remove, restore } from './store'
import { say } from './ui'

// 예시 중 손대지 않은 것. 고친 예시, 아래에 글을 넣은 예시, 내 항목과 이어진 목표는 딸린 것까지 남긴다.
const untouched = () => {
  const own = (i) => { const x = peek(i); return !x?.sample || x.updatedAt - x.createdAt > 1000 || ops.family(i, ctx).length > 0 }, mine = new Set(items().filter((x) => x.type === 'goal' && (own(x.id) || related(x.id).some(own))).map((x) => x.id))
  return items().filter((x) => x.sample && !own(x.id) && !mine.has(x.id) && !related(x.id).some((i) => mine.has(i))).map((x) => x.id)
}
export default function Samples() {
  const l = createMemo(untouched), clear = () => { const l = untouched(); remove(l); say('예시를 휴지통으로 보냈어요', () => restore(l)) }
  return <Show when={items().some((y) => y.sample)}><p class="note ex">지금 보이는 내용은 예시예요. 고치거나 지워도 괜찮아요.<Show when={l().length}><button onClick={clear}>예시 지우기</button></Show></p></Show>
}
