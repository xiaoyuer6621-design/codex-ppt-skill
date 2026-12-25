'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const detect=require('../layout.js')
const {switchAndRead,describeChat,proven}=require('../conversation.js')
const {inspectDay}=require('../day.js')
const Collector=require('../collector.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1380,height:800},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;display:grid;grid-template-columns:230px 265px auto}.row,header{height:58px}#tools{height:115px;overflow:auto}.scrollbox{height:483px;overflow:auto}.clock{color:red}.msg-item{height:110px}p{margin:2px}</style><aside>样例员工</aside><section><div class="row active" data-customer-id="a">模拟访客甲 @微信</div><div class="row" data-customer-id="b">模拟访客乙 @微信</div></section><section><header>样例员工 与 模拟访客甲 @微信 的聊天</header><div><span>消息</span> <span>文件</span> <span>图片</span></div><div id="tools">导出聊天 下载中心</div><div class="scrollbox"><div class="chat-content"><div class="msg-item incoming"><div class="msg-content"><span>示例发件人</span><span class="clock">28-06-18 09:18</span><p>模拟正文</p></div></div></div></div></section>')
  await p.evaluate(()=>{
   window.anyClick=0
   document.querySelector('.clock').onclick=()=>window.anyClick++
  })
  const loc=detect.pick(p,'timestamp')
  await p.locator('[data-contest-picker]').waitFor()
  const pt=await p.locator('.clock').boundingBox()
  await p.mouse.click(pt.x+pt.width/2,pt.y+pt.height/2)
  const sel=await loc
  assert.ok(sel&&!/模拟|访客|示例|2028/.test(sel))
  assert.equal(await p.evaluate(()=>window.anyClick),0)
  assert.equal(await p.locator(sel).getAttribute('class'),'scrollbox')
  const scope={today:'2028-06-18',date:'2028-06-18'}
  const result=await describeChat(p.locator(sel),scope,true)
  assert.equal(result.hits,1);assert.ok(result.found)
  assert.ok(result.info.includes('2028-06-18')&&!/模拟|访客|示例/.test(result.info))
  const logs=[],b=new Collector({simple:true,selectors:{rows:'.row',chat:'#tools',pin_chat:'1'}},s=>logs.push(s),async()=>{})
  b.p=p;b.scope=scope;b.delay=460
  await p.evaluate(()=>{
   const rows=document.querySelectorAll('.row'),live=document.querySelector('.scrollbox')
   live.innerHTML='<div class="msg-item" data-message-time="2028-06-18 09:44"><span>同样内容</span></div>'
   rows[1].onclick=()=>{
    rows[0].className='row';rows[1].className='row active'
    document.querySelector('header').innerText='样例员工 与 模拟访客乙 @微信 的聊天'
    setTimeout(()=>{live.firstElementChild.setAttribute('data-message-time','2028-06-18 09:57')},9600)
   }
  })
  let read=0
  b.read=async (q,refresh)=>{
   assert.equal(await q.getAttribute('class'),'scrollbox')
   assert.ok(await refresh())
   const d=await q.evaluate(inspectDay,scope)
   assert.equal(d.firstTime,'09:57')
   read++;return {files:[],warnings:[]}
  }
  const out=await switchAndRead(b,p.locator('.row').nth(1),'b',{first:false,preview:true})
  assert.ok(out.rec,out.error)
  assert.equal(read,1)
  assert.ok(logs.some(t=>t.includes('正在等消息更新')))
  assert.ok(!/访客|同样内容|示例/.test(logs.join('')))
  assert.equal(proven({sig:'still',ready:true,identified:true,selected:true,content:true,media:true,replaced:true},{sig:'still'},{sig:'still'},{}),false)
  console.log('PASS click a timestamp with a shield, no action leakage, event delayed 9.6s, unchanged body with updated message timestamp, no names in logs')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
