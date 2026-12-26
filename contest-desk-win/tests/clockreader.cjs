'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {scanClock,dateAndTime,stopClock}=require('../red-clock.js')
const {inspectDay}=require('../day.js')
const {withDay}=require('../day-guard.js')
const {walk}=require('../history.js')
async function run(){
 assert.equal(dateAndTime('29-04-31 09:12'),null)
 assert.equal(dateAndTime('29-06-08 25:05'),null)
 assert.equal(dateAndTime('09:05'),null)
 const br=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await br.newPage({offline:true,viewport:{width:1400,height:890}})
  const downloads=[]
  await p.route('**/*',a=>{downloads.push(1);return a.abort()})
  await p.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;font:15px sans-serif}#chat{margin-left:460px;margin-top:150px;overflow:auto;width:823px;height:620px}article{height:95px}header{height:32px}canvas{vertical-align:middle}img{width:75px;height:60px}</style><div id="chat"><div>没有更多消息了</div></div>')
  const chat=p.locator('#chat')
  await chat.evaluate(el=>{
   for(const [id,color,label] of [['gray','#858585','29-06-07 11:15'],['other','#e21','29-06-07 15:30'],['yes','#e11','29-06-08 09:15'],['body','#e11','29-06-08 10:35']]){
    const row=document.createElement('article')
    row.className='msg-item incoming'
    row.innerHTML='<header><span>演示用户</span></header><div class="bubble"><img id="'+id+'">示例内容</div>'
    const c=document.createElement('canvas')
    c.height=24;c.width=154
    row.querySelector(id==='body'?'.bubble':'header').appendChild(c)
    const g=c.getContext('2d')
    g.fillStyle=color;g.font='17px Arial';g.fillText(label,4,18)
    el.appendChild(row)
   }
  })
  const scope={date:'2029-06-08',today:'2029-06-09'}
  const base=await chat.evaluate(inspectDay,scope)
  assert.equal(base.count,0)
  const found=await scanClock(chat,p)
  assert.equal(found.candidates,3)
  assert.equal(found.red,2)
  assert.ok(found.read>=1)
  assert.ok(found.screen)
  const authorized=async scope=>withDay(chat,scope,h=>h.evaluate(day=>day.nodes.filter(n=>n.matches('img')).map(n=>n.id)))
  try{
   assert.deepEqual(await authorized({...scope,screen:found.screen}),['yes'])
   await chat.locator('article').nth(2).locator('header span').evaluate(n=>n.innerText='已刷新')
   assert.deepEqual(await authorized({...scope,screen:found.screen}),[])
  }finally{await found.screen.dispose()}
  let passes=0
  const messages=[]
  const b={scope,p,c:{},gate:async()=>{},log:s=>messages.push(s)}
  await walk(b,chat,async()=>chat,async(loc,s)=>{
   assert.ok(s.day.screenCount)
   assert.equal(s.day.firstTime,'09:15')
   assert.deepEqual(await authorized(b.scope),['yes'])
   passes++
  })
  assert.equal(passes,1)
  assert.equal(b.scope.screen,undefined)
  assert.deepEqual(downloads,[])
  assert.ok(!/演示|已刷新|示例内容/.test(messages.join('')))
  console.log('PASS local red clock OCR with graphics only, gray and different dates excluded, stale DOM rejected and the same date enforced for attachments')
 }finally{await stopClock();await br.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
