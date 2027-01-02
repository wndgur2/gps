import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'
// 임시 서버와 실제 Chrome으로 편집, 동기화, MCP, 오프라인을 확인한다: npm run check:ui
const A=join(import.meta.dirname,'..'), d=mkdtempSync(join(tmpdir(),'gps-ui-')); process.env.DATA_DIR=d; const P=18101,U=`http://localhost:${P}`
const imp=f=>import('file://'+encodeURI(A+'/server/'+f)); const {issue,setPassword}=await imp('auth.js'); const dbm=await imp('db.js'),db={list:()=>dbm.as('owner',()=>dbm.since(0)),get:(id)=>dbm.as('owner',()=>dbm.since(0)).find(x=>x.id===id)}
const pw='local-test-'+Math.random().toString(36).slice(2); await setPassword(pw)
const s=spawn('node',['server/index.js'],{cwd:A,env:{...process.env,PORT:P,ORIGINS:U,NODE_NO_WARNINGS:'1'},stdio:'inherit'}); await new Promise(r=>setTimeout(r,900))
const b=await chromium.launch({channel:'chrome'}); let bad=0
const ok=(n,v,x)=>{if(!v)bad++;console.log(v?'통과':'실패',n,v?'':JSON.stringify(x)?.slice(0,900)??'')}
const dev=async()=>{const c=await b.newContext({viewport:{width:1200,height:1500}});await c.grantPermissions(['clipboard-read','clipboard-write']);const p=await c.newPage();p.on('pageerror',e=>{bad++;console.log('페이지 오류',e.stack.slice(0,600))});p.on('console',m=>m.type()==='error'&&!/401/.test(m.text())&&console.log('콘솔',m.text().slice(0,300)));await p.goto(U);await p.fill('input[name=login]','gps');await p.fill('input[type=password]',pw);await p.keyboard.press('Enter');await p.waitForSelector('.home');return{c,p}}
try{
 const {c,p}=await dev(); const K=k=>p.keyboard.press(k),T=t=>p.keyboard.type(t),W=n=>p.waitForTimeout(n)
 await W(700); ok('로그인하고 예시 올리기',db.list().length>10,db.list().length)
 await p.click('.home .gal .new'); await p.waitForSelector('.doc:not(.home) .ProseMirror'); await T('시험 목표'); await K('Enter')
 await T('첫 문단');await K('Enter');await T('## 작은 제목');await K('Enter');await T('- 하나');await K('Enter');await K('Tab');await T('안쪽');await K('Enter');await K('Enter');await K('Enter');await T('1. 첫째');await K('Enter');await T('둘째');await K('Enter');await K('Enter');await T('[] 할 일');await K('Enter');await K('Enter');await T('" 인용');await K('Enter');await T('**굵게** 쓰고 `코드` 쓰기');await K('Enter')
 await T('/표');await W(80);ok('/ 메뉴가 뜬다',(await p.locator('.slash button').first().textContent())==='표',await p.locator('.slash').allTextContents());await K('Enter');await W(80);await T('칸1');await K('Tab');await T('칸2')
 ok('표 도구',await p.locator('.tool button').count()>=5); await p.click('.tool >> text=행 추가');
 for(let i=0;i<20;i++)await K('ArrowDown'); await p.locator('.ProseMirror > p').last().click(); await T('@5km');await W(80);await K('Enter');await T('끝');await K('Enter');await T('```');await T('let a = 1');await K('Enter');await T('b');await K('Meta+Enter');await T('---');await T('뒤')
 await p.locator('.ds-check input').first().click(); await W(900)
 const id=new URL(p.url()).hash.slice(1),B=()=>db.get(id).blocks,ty=B().map(x=>x.type)
 ok('블록 형식',JSON.stringify(ty.filter(t=>t))===JSON.stringify(['paragraph','heading','bulletListItem','numberedListItem','numberedListItem','checkListItem','quote','paragraph','table','paragraph','codeBlock','divider','paragraph']),ty)
 ok('들여쓴 항목은 children',B()[2].children[0]?.content[0].text==='안쪽',B()[2]); ok('체크',B().find(x=>x.type==='checkListItem').props.checked===true)
 ok('굵게와 코드',B()[7].content.some(x=>x.styles?.bold)&&B()[7].content.some(x=>x.styles?.code),B()[7]); ok('표 행',B()[8].content.rows.length===4&&B()[8].content.headerRows===1,B()[8]); ok('코드 줄바꿈',B().find(x=>x.type==='codeBlock').content[0].text==='let a = 1\nb',B().find(x=>x.type==='codeBlock')); ok('id 겹치지 않음',new Set(B().map(x=>x.id)).size===B().length)
 ok('멘션과 역링크',await (async()=>{await p.locator('.mention').click();await W(200);return (await p.locator('.said').textContent()).includes('시험 목표')})())
 const before=JSON.stringify(B()); await p.goBack();await W(300); ok('열기만 하면 바뀌지 않음',JSON.stringify(B())===before)
 // 글 속 편집
 await p.evaluate(()=>document.querySelectorAll('.bar .ds-seg input')[1].click());await p.waitForSelector('.ProseMirror > p'); await p.locator('.ProseMirror > p').first().click();await K('Meta+ArrowRight');await p.keyboard.down('Shift');await K('ArrowLeft');await K('ArrowLeft');await p.keyboard.up('Shift');await W(80);await p.locator('.tool [aria-label=링크]').click({timeout:3000});await p.waitForSelector('.tool input:focus');await T('example.com');await K('Enter');await W(600);ok('링크',JSON.stringify(B()[0]).includes('https://example.com'),B()[0])
 await p.locator('.ProseMirror > p').first().click();await K('Meta+Shift+ArrowDown');await W(600);ok('블록 옮기기',B()[1].content[0].text==='첫 '||B()[1].type==='paragraph',B().slice(0,2)); await K('Meta+z');await W(600);ok('되돌리기',B()[0].type==='paragraph',B().slice(0,2))
 await p.locator('.ProseMirror > p').first().hover();const g=await p.locator('.grip').boundingBox(),q=await p.locator('.ProseMirror > blockquote').boundingBox();await p.mouse.move(g.x+10,g.y+10);await p.mouse.down();await p.mouse.move(q.x+40,q.y+10,{steps:6});await p.mouse.move(q.x+40,q.y+q.height-2,{steps:4});await p.mouse.up();await W(700);ok('손잡이로 끌기',B()[0].type==='heading'&&B().length===ty.length,B().map(x=>x.type)); await p.locator('.ProseMirror > p').first().click();await K('Meta+z');await W(600)
 // MCP로 고치는 동안 커서 유지
 await p.locator('.ProseMirror > p').nth(1).click();await K('Meta+ArrowRight')
 const tk=issue('access',1e6,'owner'); const mcp=async(name,args)=>{const r=await fetch(U+'/mcp',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',authorization:'Bearer '+tk},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})});return (await r.text())}
 const r=await mcp('append_body',{id,body:'### MCP가 붙인 글\n\n- 가\n  - 나\n\n| ㄱ | ㄴ |\n|---|---|\n| 1 | 2 |'});await W(500);ok('MCP 추가가 열린 글에 보인다',(await p.textContent('.ProseMirror')).includes('MCP가 붙인 글'),r);await T('★');await W(600);ok('커서 유지',B()[7].content.at(-1).text.endsWith('★')&&JSON.stringify(B()).includes('MCP가 붙인'),B()[7])
 // 두 기기가 동시에
 const two=await dev();await two.p.goto(U+'#'+id);await two.p.reload();await two.p.waitForSelector('.glance');await two.p.evaluate(()=>document.querySelectorAll('.bar .ds-seg input')[1].click());await two.p.waitForSelector('.ProseMirror > p');await two.p.locator('.ProseMirror > p').first().click();await two.p.keyboard.press('Meta+ArrowRight');await two.p.keyboard.type(' 둘째 기기');await W(1000);ok('다른 기기 글이 온다',(await p.textContent('.ProseMirror')).includes('둘째 기기'));await T('☆');await W(700);ok('동시에 써도 커서 유지',B()[7].content.at(-1).text.endsWith('★☆')&&JSON.stringify(B()).includes('둘째 기기'),B()[7])
 // 오프라인
 await c.setOffline(true);await T('오프');await W(600);ok('오프라인 표시',(await p.textContent('.st')).includes('오프라인'),await p.textContent('.st'));await c.setOffline(false);await W(2500);ok('연결되면 올라간다',JSON.stringify(B()).includes('★☆오프'))
 // 붙여넣기
 await p.locator('.ProseMirror > p').last().click();await K('Meta+ArrowRight');await K('Enter');await p.evaluate(()=>navigator.clipboard.write([new ClipboardItem({'text/html':new Blob(['<h2>붙인 제목</h2><ul><li>A<ul><li>B</li></ul></li></ul><p><b>굵</b><a href="javascript:alert(1)">나쁜</a></p>'],{type:'text/html'})})]));await K('Meta+v');await W(700);ok('붙여넣기',JSON.stringify(B()).includes('붙인 제목')&&!JSON.stringify(B()).includes('javascript:')&&B().some(x=>x.children[0]?.content[0]?.text==='B'),B().slice(-4))
 // 삭제와 되돌리기, 로그아웃
 await p.click('[aria-label="페이지 메뉴"]');await W(100);await p.click('.pop .danger');await W(200);ok('삭제 알림',(await p.textContent('.ds-toast')).includes('휴지통으로 보냈어요'));await p.click('.ds-toast button');await W(500);ok('휴지통에서 되돌리기',!db.get(id).deletedAt)
 await p.click('.side >> text=설정');await W(100);await p.click('.pop >> text=로그아웃');await W(100);await p.click('.ds-dialog .ds-btn--primary');await p.waitForSelector('input[type=password]');ok('로그아웃',true)
}catch(e){bad++;console.log('멈춤',e.message.slice(0,2500))}finally{await b.close();s.kill();console.log(bad?`실패 ${bad}`:'모두 통과');process.exit(bad?1:0)}
