'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {inspectDay}=require('../day.js')
async function test(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1440,height:860},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;font:14px/20px sans-serif}#chat{margin-left:410px;width:860px;height:750px;overflow:auto}.r{color:#eb1717}.g{color:#909090}.msg-content,.msg-item{margin-bottom:12px}.badge::after{content:attr(data-clock)}.past::before{content:"29-08-13 16:58 "}.bubble{padding:3px}.bubble img{width:72px;height:62px}canvas{display:inline-block;vertical-align:middle}</style><section id="chat"></section>')
  const panel=p.locator('#chat'), day={date:'2029-08-14',today:'2029-08-15'}
  const body=id=>'<div class="bubble">正文'+id+'<img id="'+id+'"></div>'
  const box=(head,id)=>'<div class="msg-content"><div>'+head+'</div>'+body(id)+'</div>'
  const ids=s=>panel.evaluate((el,idx)=>idx.map(i=>el.querySelectorAll('*')[i].id).filter(Boolean),s.indices)
  const fill=s=>panel.evaluate((el,s)=>{el.innerHTML=s},s)
  await fill(
   box('<span class="past g"></span><span>演示甲</span>','old')+
   box('<span>7/1-演示乙 (样例)</span> <span class="badge r" data-clock="29-08-14 08:08"></span>','yes')+
   box('<span class="badge r" data-clock="29-08-13 13:22"></span><span>演示丙</span>','wrong')+
   box('<span>演示丁</span> <span class="g"><b>29‑08‑14</b> <i>09:19</i></span>','gray')+
   box('<span>报价</span><span class="badge r" data-clock="29-08-14 16:09"></span>','price')+
   box('<span class="quote"><span class="badge r" data-clock="29-08-14 16:21"></span></span>','quoted'))
  let s=await panel.evaluate(inspectDay,day)
  assert.deepEqual(await ids(s),['yes','gray'])
  assert.equal(s.earliest,'2029-08-13')
  assert.equal(s.latest,day.date)
  assert.equal(s.firstTime,'08:08')
  assert.equal(s.lastTime,'09:19')
  assert.ok(s.redCount>=2&&s.paintedCount>=4)
  assert.ok(s.lines.includes('正文yes')&&s.lines.includes('正文gray'))
  const canvas='<canvas width="126" height="22"></canvas>'
  await fill('<div class="msg-item incoming" data-message-id="one"><header><span>演示</span>'+canvas+'</header>'+body('match')+'</div>'+
   '<div class="msg-item"><div>无时间</div>'+body('blind')+'</div>'+
   '<div class="msg-item"><header><time>29-08-13 08:19</time>'+canvas+'</header>'+body('conflict')+'</div>'+
   '<div class="msg-item"><div class="bubble">'+canvas+'</div>'+body('inside')+'</div>'+
   '<div class="msg-item"><div class="file-card">'+canvas+'</div>'+body('card')+'</div>'+
   '<div class="msg-item"><blockquote>'+canvas+'</blockquote>'+body('quote')+'</div>')
  const handle=await panel.evaluateHandle((root,day)=>({root,valid:()=>!root.dataset.stale,marks:[...root.querySelectorAll('canvas')].map(node=>({node,day,time:'09:17'}))}),day.date)
  try{
   s=await panel.evaluate(inspectDay,{...day,screen:handle})
   assert.deepEqual(await ids(s),['match'])
   assert.ok(s.screenCount>0&&s.fromCustomer.includes('正文match'))
   const owned=await panel.evaluateHandle(inspectDay,{...day,screen:handle,keepNodes:true})
   assert.ok(await owned.evaluate(day=>day.nodes.includes(document.querySelector('#match'))&&!day.nodes.includes(document.querySelector('#blind'))))
   await owned.dispose()
   await panel.evaluate(el=>el.dataset.stale='1')
   s=await panel.evaluate(inspectDay,{...day,screen:handle})
   assert.equal(s.screenCount,0);assert.deepEqual(await ids(s),[])
   await panel.evaluate(el=>{delete el.dataset.stale;el.querySelector('canvas').remove()})
   s=await panel.evaluate(inspectDay,{...day,screen:handle})
   assert.deepEqual(await ids(s),[])
  }finally{await handle.dispose()}
  console.log('PASS CSS sender dates, split dates, mixed red and gray, validated screen marks, verified attachments and stale, conflicting, undated or nested labels excluded')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
