'use strict'
// Entirely offline fixture. A transparent watermark receives every pointer hit in
// the message area. A later opaque dialog must still block reads of that area.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {readCurrent,switchAndRead}=require('../conversation.js')
const {describeRow}=require('../panel.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800},offline:true})
  await page.route('**/*',route=>route.abort())
  await page.setContent(`<!doctype html><meta charset="utf-8">
   <style>
    *{box-sizing:border-box}
    body{margin:0;display:grid;grid-template-columns:220px 260px auto;font:16px sans-serif}
    #list{overflow:hidden;height:530px}
    article{height:74px;padding:8px;width:350px}
    .active{background:#def}
    section{position:relative}
    header{height:45px}
    #tabs{height:36px}
    #messages,#watermark,#modal{position:absolute;left:0;right:0;top:81px;height:430px}
    #messages{overflow-y:auto;background:white}
    #watermark{z-index:3;background:transparent;pointer-events:auto}
    #modal{z-index:4;background:white}
   </style>
   <aside>按员工</aside>
   <div id="list">客户(2)
    <article data-customer-id="a" class="active">合成甲 @微信</article>
    <article data-customer-id="b">合成乙 @微信</article>
   </div>
   <section>
    <header>测试老师 与 合成甲 @微信 的聊天</header>
    <div id="tabs"><span>消息</span><span>文件</span><span>图片</span></div>
    <div id="messages"><p>10:10 甲的通知</p><a href="#first">合成通知甲.pdf</a></div>
    <aside id="watermark" aria-hidden="true"></aside>
    <aside id="modal" hidden aria-modal="true" role="dialog">请先关闭弹窗</aside>
   </section>
   <script>
    window.changes=0
    const rows=[...document.querySelectorAll('article')]
    rows.forEach((row,i)=>row.onclick=()=>{
     window.changes++
     rows.forEach(x=>x.classList.toggle('active',x===row))
     document.querySelector('header').textContent='测试老师 与 '+row.innerText+' 的聊天'
     if(i===1)setTimeout(()=>{
       const old=document.querySelector('#messages')
       const next=old.cloneNode(false)
       next.innerHTML='<p>11:22 乙的要求</p><a href="#second">合成通知乙.pdf</a>'
       old.replaceWith(next)
     },1350)
    })
   </script>`)
  const rows=page.locator('article')
  const desc=await rows.first().evaluate(describeRow)
  const list=await page.locator('#list').boundingBox()
  assert.ok(desc.width>list.width+60,'fixture must contain an oversized row')
  assert.ok(desc.right<=list.x+list.width+1,'use the clipped boundary')
  assert.equal(await page.evaluate(()=>document.elementFromPoint(710,180).id),'watermark')
  const reads=[]
  const b={p:page,s:{chat:'#obsolete',rows:'article'},c:{simple:true},delay:450,
   root:()=>page,loc:k=>page.locator(b.s[k]),gate:async()=>{},log:()=>{},
   read:async (loc,check)=>{
    assert.equal(await loc.getAttribute('id'),'messages')
    assert.equal(await page.locator('#modal').isVisible(),false,'blocked panel must never reach read')
    assert.ok(await check(),'customer must still match immediately before read')
    const text=await loc.innerText()
    reads.push(text)
    return {text,warnings:[],files:[]}
   }}
  const direct=await readCurrent(b)
  assert.equal(direct.id,'a')
  assert.match(direct.text,/合成通知甲/)
  assert.equal(await page.evaluate(()=>window.changes),0,'current-customer check must not navigate')
  const switched=await switchAndRead(b,rows.nth(1),'b',{first:false,index:2,last:null,unresolved:false})
  assert.ok(switched.rec,switched.error)
  assert.match(switched.rec.text,/合成通知乙/)
  assert.doesNotMatch(switched.rec.text,/甲/)
  assert.equal(reads.length,2)
  assert.equal(await page.evaluate(()=>window.changes),1)
  await page.evaluate(()=>document.querySelector('#modal').hidden=false)
  assert.equal(await page.evaluate(()=>document.elementFromPoint(710,180).id),'modal')
  await assert.rejects(readCurrent(b),/弹窗|遮挡|覆盖/)
  assert.equal(reads.length,2)
  assert.equal(await page.evaluate(()=>window.changes),1)
  await page.evaluate(()=>document.querySelector('#modal').hidden=true)
  assert.equal((await readCurrent(b)).id,'b')
  assert.equal(reads.length,3)
  console.log('PASS current customer without navigation, clipped rows, watermark, delayed replacement, modal refusal and recovery')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
