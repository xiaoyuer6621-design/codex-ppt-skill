'use strict'
// Offline fixture. No live accounts, external network or uploads.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {readCurrent,switchAndRead,rowIdentity}=require('../conversation.js')
const {describeRow}=require('../panel.js')

async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800},offline:true})
  await page.route('**/*',r=>r.abort())
  await page.setContent(`<!doctype html><meta charset="utf-8">
   <style>
    body{margin:0;display:grid;grid-template-columns:210px 310px auto;font:15px sans-serif}
    article{height:58px;padding:7px;cursor:pointer}
    i{color:red}.paint{background:rgb(229,240,255)}
    header{height:40px}
    #log{height:420px;overflow-y:auto}
   </style><aside>测试员工</aside>
   <div>客户(5)
    <article class="active">初始客户 @微信</article>
    <article class="paint"><i>新</i>07/11-虚构绘本创作咨询-ab...<span> @微...</span><div>请看通知</div></article>
    <article><i>新</i><span class="nickname" title="07/11-虚构绘本创作咨询-cd01">07/11-虚构绘本创作咨询-cd…</span> @企业微信</article>
    <article><span class="nickname" title="07/11-虚构绘本创作咨询-cd02">07/11-虚构绘本创作咨询-cd…</span> @企...</article>
    <article>新月测试 @服务号</article>
   </div>
   <section><header>模拟人员 与 07/11-虚构绘本创作咨询-ab00 @微信 的聊天</header>
   <div>消息 文件 图片</div>
   <div id="log"><p>10:01 合成内容一</p></div></section>
   <script>
    const rows=[...document.querySelectorAll('article')]
    const labels=['初始客户 @微信','07/11-虚构绘本创作咨询-ab00 @微信','07/11-虚构绘本创作咨询-cd01 @企业微信','07/11-虚构绘本创作咨询-cd02 @企业微信','新月测试 ＠服务号']
    rows.forEach((n,i)=>n.onclick=()=>{
     rows.forEach(a=>a.classList.toggle('paint',a===n))
     n.querySelector('i')?.remove()
     document.querySelector('header').innerText='模拟人员 与 '+labels[i]+' 的聊天'
     setTimeout(()=>document.querySelector('#log').innerHTML='<p>10:0'+i+' 合成正文'+i+'</p>',810)
    })
   </script>`)
  const rows=page.locator('article')
  let reads=0
  const b={p:page,c:{simple:true},s:{rows:'article',chat:'#log',pin_chat:'1'},root:()=>page,
   loc:k=>page.locator(b.s[k]),delay:410,log:()=>{},gate:async()=>{},
   read:async (chat,check)=>{
    assert.ok(await check())
    reads++
    return {text:await chat.innerText(),files:[],warnings:[]}
   }}
  const detail=await rows.nth(1).evaluate(describeRow)
  assert.ok(detail.selected,'a single blue row should be recognized despite a stale active class')
  assert.equal(detail.item.key,'07/11-虚构绘本创作咨询-ab')
  assert.ok(detail.item.short)
  assert.match((await readCurrent(b)).text,/内容一/)
  const before=await rows.nth(1).evaluate(rowIdentity,b.s)
  await rows.nth(1).locator('i').evaluate(n=>n.remove())
  assert.deepEqual(await rows.nth(1).evaluate(rowIdentity,b.s),before)
  const ctx={first:false,last:null,unresolved:false}
  const visit=async i=>{
   const row=rows.nth(i)
   const [id,,slot]=await row.evaluate(rowIdentity,b.s)
   ctx.index=i+1
   ctx.slot=slot
   return switchAndRead(b,row,id,ctx)
  }
  for(const i of [2,3,4]){
   const result=await visit(i)
   assert.ok(result.rec,result.error)
   assert.match(result.rec.text,new RegExp('合成正文'+i+'$'))
  }
  // Remove full titles. Two rows are now indistinguishable even when one is blue.
  await page.locator('[title]').evaluateAll(nodes=>nodes.forEach(n=>n.removeAttribute('title')))
  const blocked=await visit(2)
  assert.match(blocked.error,/无法区分/)
  assert.equal(reads,4,'ambiguous row must never reach attachment processing')
  console.log('PASS stale class, blue selection, badge removal, channel tags, tooltip disambiguation and shared prefix refusal')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
