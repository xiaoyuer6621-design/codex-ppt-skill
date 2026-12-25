'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {inspectDay}=require('../day.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1280,height:840},offline:true})
  await p.route('**/*',r=>r.abort())
  const q={date:'2028-06-14',today:'2028-06-15'}, chat=p.locator('#chat')
  async function inspect(html,args=q){
   await p.setContent('<!doctype html><meta charset="utf-8"><style>.r{color:#e11}#chat{width:800px;height:700px;overflow:auto}img{width:32px;height:32px}</style><div id="chat">'+html+'</div>')
   const s=await chat.evaluate(inspectDay,args)
   const ids=await chat.evaluate((el,idx)=>idx.map(i=>el.querySelectorAll('*')[i].id).filter(Boolean),s.indices)
   return {...s,ids}
  }
  const row=(h,id,body='')=>'<div class="msg-item"><div class="msg-content">'+h+'<div class="bubble">'+body+'<img id="'+id+'"></div></div></div>'
  const dayRows='<div class="chat-content">'+
    row('<div><span>样例甲</span><span class="r"><b>28-06-14</b> <i>08:14</i></span></div>','alpha','请按图片制作')+
    row('<div><span class="r">28-06-14 08:16</span><span>样例乙</span></div>','beta')+
    row('<div class="header">28-06-14 08:19 样例丙</div>','gamma')+
    row('<div><span>样例丁</span><span>2028年6月14日</span><span>08:23</span></div>','split')+
    row('<div class="header"><span title="2028-06-14 11:30:07">11:30</span></div>','title')+
    row('<div class="r">样例戊 28-06-15 10:19</div>','other','截止日期 2028-06-14 15:00')+'</div>'
  let s=await inspect(dayRows)
  assert.deepEqual(s.ids,['alpha','beta','gamma','split','title'])
  assert.equal(s.count,5);assert.ok(s.stampCount>=6)
  assert.equal(s.firstTime,'08:14');assert.equal(s.lastTime,'11:30')
  assert.ok(s.lines.includes('请按图片制作'))
  s=await inspect(dayRows,{...q,date:q.today})
  assert.deepEqual(s.ids,['other'])
  s=await inspect(row('<div><span>截止时间</span><span class="r">28-06-14 08:14</span></div>','deadline')+
    row('<div class="head">报价 28-06-14 12:00</div>','price')+
    row('<div class="quote"><span class="r">28-06-14 08:14</span></div>','quoted')+
    row('<time>11:20</time>','clockOnly','<span class="r">28-06-14 12:00</span>')+
    row('<div class="head"><time>28-06-14 08:14</time><time>28-06-15 12:00</time></div>','ambiguous'))
  assert.deepEqual(s.ids,[]);assert.equal(s.count,0);assert.ok(s.undated>=5)
  assert.ok(s.clockOnlyCount>=1)
  console.log('PASS nested sender and red date, split clock, title, conflicting times, quoted times and deadline rejection')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
