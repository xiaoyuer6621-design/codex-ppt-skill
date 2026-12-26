'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {inspectDay}=require('../day.js')
const {visibleControls,withDay}=require('../day-guard.js')
const {inspectPictures}=require('../pictures.js')
async function run(){
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH,headless:true}:{channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1500,height:1050}})
  await p.route('**/*',r=>r.abort())
  const chat=p.locator('#messages')
  const q={date:'2029-07-19',today:'2029-07-20',customerOnly:true}
  const stamp=(day,minute,red=true)=>'<span style="color:'+(red?'red':'gray')+'">29-07-'+day+' 08:'+minute+'</span>'
  const picture=id=>'<img id="'+id+'" width="114" height="92" data-src="https://example.invalid/media/'+id+'.png">'
  const markup=html=>p.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;font:14px sans-serif}#messages{margin-left:430px;width:990px;height:1010px;overflow:auto}.line{display:flex;min-height:57px;padding:2px}.pic{width:26px;height:26px;background:#abc}.stack{flex:1}.response{flex-direction:row-reverse}.response .stack{text-align:right}.bubble{min-height:24px}.wide{width:92%;margin-left:auto}.center{text-align:center}.end{text-align:right}.stamp{color:red}article{min-height:56px}</style><div id="messages">'+html+'</div>')
  const ids=s=>chat.evaluate((e,ii)=>ii.map(i=>e.querySelectorAll('*')[i].id).filter(Boolean),s.indices)
  const client=(id,stamp,text,body='')=>'<div class="line"><div class="pic avatar"></div><div class="stack"><div><span>样例来访者</span> '+stamp+'</div><div class="bubble" id="'+id+'">'+text+body+'</div></div></div>'
  const staff=(id,stamp,text,body='')=>'<div class="line response"><div class="pic avatar"></div><div class="stack"><div>'+stamp+' <span>样例接待员</span></div><div class="bubble wide" id="'+id+'">'+text+body+'</div></div></div>'
  await markup(
   client('old',stamp('18','01',false),'前日文件')+
   client('in',stamp('19','10'),'请按这个通知做',picture('notice')+'<button id="download">下载</button>')+
   staff('out',stamp('19','11'),'回复资料'+'演示'.repeat(56),picture('sent')+'<button id="staffbtn">下载</button>')+
   '<article class="center"><time class="stamp">29-07-19 08:12</time><p id="unknown">来源不明</p></article>'+
   '<article data-sender="employee"><time>29-07-19 08:13</time><a id="staffdoc" href="#">员工演示.pdf</a></article>'+
   '<article class="incoming"><time>29-07-19 08:14</time><div class="file-card" id="clientdoc">参赛说明.zip</div></article>'+
   staff('future',stamp('20','00'),'次日资料'))
  const s=await chat.evaluate(inspectDay,q)
  assert.deepEqual(await ids(s),['in','notice','download','clientdoc'])
  assert.equal(s.count,5)
  assert.equal(s.visibleCount,5)
  assert.equal(s.customerCount,2)
  assert.equal(s.staffCount,2)
  assert.equal(s.unsureCount,1)
  assert.ok(s.visibleBefore&&s.visibleAfter)
  assert.ok(s.lines.includes('请按这个通知做')&&s.lines.includes('参赛说明.zip'))
  assert.deepEqual(s.lines,s.fromCustomer)
  assert.doesNotMatch(s.lines.join(''),/前日|次日|回复|接待员|来源不明|员工演示/)
  assert.deepEqual(await visibleControls(chat,q,chat.locator('button'),20),[0])
  const inventory=await withDay(chat,q,day=>chat.evaluate(inspectPictures,{inventory:true,day}))
  assert.equal(inventory.items.length,1)
  assert.ok(inventory.items[0].src.endsWith('/notice.png'))
  const ordinary=await chat.evaluate(inspectDay,{...q,customerOnly:false})
  assert.ok((await ids(ordinary)).includes('staffdoc'))
  await markup('<article class="outgoing"><time>29-07-19 08:30</time><a id="reply">回复.zip</a></article>'+
   '<article class="end"><div class="stamp">29-07-19 08:34 模拟接待员</div><p id="reply2">演示图</p></article>')
  const onlyStaff=await chat.evaluate(inspectDay,q)
  assert.deepEqual([onlyStaff.count,onlyStaff.visibleCount,onlyStaff.staffCount,onlyStaff.customerCount],[2,2,2,0])
  assert.equal(onlyStaff.lastTime,'08:34')
  assert.deepEqual(onlyStaff.indices,[])
  assert.deepEqual(onlyStaff.lines,[])
  await markup('<article class="incoming"><time style="color:red">29-07-18 11:23</time><a id="wrong">旧日要求</a></article>'+
   client('sameDay',stamp('19','20',false),'匹配日期的灰色时间')+
   '<article class="incoming"><time>08:55</time><a id="clock">未注明日期</a></article>'+
   '<article class="received outgoing"><time>29-07-19 09:25</time><a id="conflict">冲突</a></article>')
  const conservative=await chat.evaluate(inspectDay,q)
  assert.deepEqual(await ids(conservative),['sameDay'])
  assert.ok(conservative.unsureCount>=1)
  console.log('PASS customer-only text, picture, link and control ownership, sender geometry, date limits and staff-only navigation')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
