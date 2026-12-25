'use strict'
// Offline right-pane fixture. Only the inner list scrolls. A click or wheel
// outside that list is always a failure, as is capturing a previous day.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {walk}=require('../history.js')
async function test(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1270,height:820},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0}#right{margin-left:420px;width:680px}#chat{height:274px;overflow-y:auto;overscroll-behavior:contain}.msg-item{height:88px}p{margin:0}.time{color:#d22}</style>'+
   '<div id="right"><header>消息</header><div id="chat"></div></div>')
  const panel=p.locator('#right'),chat=p.locator('#chat')
  await chat.evaluate(el=>{
   function row(day,i,label){
    return '<div data-message-id="'+day+i+'" class="msg-item"><span class="time">28-06-'+day+' 09:0'+i+'</span><p>'+label+i+'</p></div>'
   }
   el.innerHTML=Array.from({length:8},(_,i)=>row(17,i,'上一日条目')).join('')+Array.from({length:9},(_,i)=>row(18,i,'目标记录')).join('')
   window.stats={before:0,after:0,other:0,cancel:0}
   document.addEventListener('wheel',e=>{
    if(!el.contains(e.target))window.stats.other++
    if(e.deltaY<0){
     window.stats.before++
     if(window.stats.before===1){e.preventDefault();window.stats.cancel++}
    }else window.stats.after++
   },{passive:false})
  })
  const logs=[],capture=[]
  const b={scope:{date:'2028-06-18',today:'2028-06-18'},c:{historyWait:5},p,log:m=>logs.push(m),gate:async()=>{}}
  await walk(b,panel,async()=>panel,async (loc,state)=>{
   assert.equal(await loc.getAttribute('id'),'chat')
   assert.ok(state.day.visibleCount)
   assert.ok(!state.day.lines.join('').includes('上一日条目'))
   capture.push({offset:state.top,lines:state.day.lines.join('')})
  })
  const stats=await p.evaluate(()=>window.stats)
  assert.ok(stats.before>=2&&stats.after>=2&&stats.cancel===1&&stats.other===0,JSON.stringify(stats))
  assert.ok(capture.length>1&&capture[0].offset>0&&capture.at(-1).offset>capture[0].offset)
  assert.ok(capture[0].lines.includes('目标记录0')&&capture.at(-1).lines.includes('目标记录8'))
  assert.ok(logs.some(m=>m.includes('上翻')&&m.includes('像素')&&m.includes('09:')))
  assert.ok(logs.some(m=>m.includes('排除更早日期')))
  assert.ok(!logs.some(m=>/目标记录|上一日条目/.test(m)))
  await chat.evaluate(el=>el.innerHTML='<div>没有更多消息了</div><div class="msg-item"><span class="time">2028-06-18 09:06</span><p>单条消息</p></div>')
  let seen=0
  await walk(b,chat,async()=>chat,async()=>seen++)
  assert.equal(seen,1)
  assert.ok(logs.some(m=>m.includes('不足一屏')))
  await chat.evaluate(el=>el.innerHTML='<div>没有更多消息了</div><div class="msg-item"><p>无日期资料</p></div>')
  await assert.rejects(walk(b,chat,async()=>chat,async()=>seen++),e=>e.historyFailure&&/无法核实/.test(e.message))
  assert.equal(seen,1)
  console.log('PASS trusted right-pane wheel, nested list, blocked-wheel fallback, day boundary, real distance and time, one-screen and undated safeguards')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
