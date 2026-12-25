'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {rightSide}=require('../panel.js')
const {switchAndRead}=require('../conversation.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800},offline:true})
  await page.route('**/*',r=>r.abort())
  await page.setContent(`<!doctype html><meta charset="utf-8">
  <style>
  body { margin:0; display:grid; grid-template-columns:220px 280px auto; font-family:sans-serif }
  article {height:76px; padding:6px;cursor:pointer}
  .active {background:#def}
  section{position:relative}
  header{height:46px}
  #tool {height:35px}
  .chat-list {position:absolute; left:0; right:0; top:82px;height:520px;overflow-y:auto;background:white}
  .off {opacity:0;pointer-events:none}
  .chat-list p{display:block; height:45px}
  </style><aside>按员工</aside>
  <div>客户(2)
  <article class="active" data-customer-id="1">演示客户一 @微信</article>
  <article data-customer-id="2">演示客户二 @微信</article></div>
  <section>
  <header>测试老师 与 演示客户一 @微信 的聊天</header>
  <div id="tool"><span>消息</span><span>文件</span><span>图片</span></div>
  <div id="one" class="chat-list">${Array.from({length:15},(_,i)=>'<p>09:'+String(10+i)+' 首个客户的历史内容</p>').join('')}</div>
  <div id="two" class="chat-list off"><p>11:16 第二人，比赛通知.pdf</p><p>11:17 参赛要求</p></div>
  </section>
  <script>
   const all=[...document.querySelectorAll('article')]
   all.forEach((row,i)=>{row.onclick=()=>{
     document.querySelector('header').textContent='测试老师 与 '+row.textContent+' 的聊天'
     all.forEach((a,j)=>a.classList.toggle('active',i===j))
     document.querySelectorAll('.chat-list').forEach((a,j)=>a.classList.toggle('off',i!==j))
   }})
  </script>`)
  const b={c:{simple:true},s:{chat:'#one',pin_chat:"1"},p:page,root:()=>page, gate:async()=>{},delay:450,log:console.log,
   read:async loc=>({text:(await loc.innerText()).slice(0,32),files:[],warnings:[]})}
  const ctx={last:null,first:true,unresolved:false}
  const out=[]
  for(const id of ['1','2']){
   ctx.index=Number(id)
   const row=page.locator('article[data-customer-id="'+id+'"]')
   const result=await switchAndRead(b,row,id,ctx)
   const front=await page.evaluate(()=>({sel:document.querySelector('.active').innerText,title:document.querySelector('header').innerText,front:document.elementFromPoint(750,115).closest('.chat-list')?.id}))
   const auto=await row.evaluate(rightSide,b.s.chat)
   assert.equal(front.front,id==='1'?'one':'two')
   assert.equal(await page.locator(auto).getAttribute('id'),front.front)
   ctx.first=false;ctx.unresolved=!!result.error
   out.push(result)
  }
  assert.ok(out[0].rec?.text.includes('首个')&&out[1].rec?.text.includes('第二人'))
  assert.ok(!out[1].rec.text.includes('首个'))
  console.log('PASS cached transparent conversation and obsolete manual pin ignored in favor of visible messages')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=2})
