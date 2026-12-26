'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {rightSide}=require('../panel.js')
async function run(){
 const br=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await br.newPage({viewport:{width:1240,height:830},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent(`<!doctype html><meta charset="utf-8">
  <style>
   *{box-sizing:border-box}
   body{display:grid;grid-template-columns:220px 270px 1090px;margin:0;font:14px sans-serif}
   #r{height:65px}main>header,#tabs{height:35px}
   #strip{height:77px;overflow:auto}
   #live{height:480px;overflow:auto;background:white}
   article{height:128px}
   article>header{height:26px;white-space:nowrap}
   .passive{color:#e21;pointer-events:none}
   .paint-time::after{content:"29-06-07 09:53";color:red}
   .edge{margin-left:612px;font:12px monospace}
   #cover{position:absolute;inset:147px 0 auto 490px;height:480px;background:white}
  </style>
  <section>示例员工</section><section>客户(1)<div id="r">样本用户</div></section>
  <main>
    <header>示例员工 与 样本用户 的聊天</header>
    <div id="tabs"><span>消息</span> <span>图片</span> <span>文件</span></div>
    <div id="strip">29-06-06 07:10</div>
    <div id="live"></div>
    <aside id="cover" hidden></aside>
  </main>`)
  const r=p.locator('#r'),live=p.locator('#live')
  const check=async(text,weak=false)=>{
   await live.evaluate((n,t)=>{n.innerHTML=('<article class="msg-item"><header>'+t+'</header><p>已接收</p></article>').repeat(8)},text)
   for(const pref of [true,false]){
    const q=await r.evaluate(rightSide,{key:'#strip',pin:true,timePin:true,preferTimed:pref})
    if(weak&&pref)assert.equal(q,'','a drawing alone cannot establish a timestamp')
    else{
     assert.ok(q,'missing pane')
     assert.equal(await p.locator(q).getAttribute('id'),'live')
    }
   }
  }
  await check('<span class="edge">29-06-07 09:15 Example sender name extending outside the viewport</span>')
  const hit=await p.locator('.edge').first().boundingBox()
  assert.ok(hit.x<1140&&hit.x+hit.width>1264)
  await check('样本用户 <span class="passive">29-06-07 09:18</span>')
  await check('<span class="paint-time"></span>')
  await check('<canvas width="92" height="16"></canvas>',true)
  await check('<span class="passive" style="display:inline-block;width:100px;height:17px">09:12:09</span>',true)
  await p.locator('#strip').evaluate(n=>n.textContent='')
  await live.evaluate(n=>n.innerHTML='<article><header>29-06-07 09:20 示例员工</header></article>'.repeat(8))
  await p.locator('#cover').evaluate(n=>n.hidden=false)
  assert.equal(await r.evaluate(rightSide,{key:'#live',preferTimed:true}),'')
  console.log('PASS clipped sender, passive timestamp, row header, CSS clock, stale status pin, canvas hint only and opaque overlay')
 }finally{await br.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
