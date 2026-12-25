'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {inspectDay}=require('../day.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1200,height:840},offline:true})
  await p.route('**/*',route=>route.abort())
  const q={today:'2028-03-11',date:'2028-03-11'}
  const chat=p.locator('#chat')
  const markup=html=>p.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0}#chat{height:224px;width:650px;overflow:auto}article{box-sizing:border-box;height:110px;padding:5px}p{margin:2px}</style><div id="chat">'+html+'</div>')
  const get=(args=q)=>chat.evaluate(inspectDay,args)
  const ids=async data=>chat.evaluate((e,indices)=>indices.map(i=>e.querySelectorAll("*")[i].id).filter(Boolean),data.indices)
  await markup('<div class="records">'+
    '<article class="incoming"><span class="time">28-03-10 22:40</span><p>旧消息</p><img id="old"></article>'+
    '<article class="incoming" id="a"><div class="head">示例甲 <span>28-03-11 09:12</span></div><p>我要制作海报</p><img id="pic"></article>'+
    '<article data-direction="out"><div class="header">2028-03-11 09:15 示例客服</div><time datetime="2028-03-11T01:15:00Z"></time><p>已收到</p><a id="doc" download>2027-06-02的文件.pdf</a></article>'+
    '<article data-sender="customer"><span class="msg-time">今天 10:05:07</span><p>截止时间 2028-03-29 12:00</p><blockquote>昨天 20:00</blockquote><button id="download">下载</button><span style="opacity:0">隐藏历史</span></article>'+
    '<article aria-hidden="true"><time>今天 12:00</time><a id="hidden">隐藏文件</a></article></div>')
  let s=await get()
  assert.equal(s.earliest,'2028-03-10')
  assert.equal(s.latest,q.today)
  assert.equal(s.count,3)
  assert.equal(s.visibleBefore,true)
  assert.equal(s.firstTime,'09:12');assert.equal(s.lastTime,'10:05')
  assert.equal(s.visibleFirstTime,'09:12')
  assert.deepEqual(await ids(s),['a','pic','doc','download'])
  assert.ok(s.lines.includes('已收到'))
  assert.ok(s.fromCustomer.includes('我要制作海报'))
  assert.ok(!s.fromCustomer.includes('已收到'))
  assert.ok(!s.lines.join('').match(/旧消息|隐藏/))
  const handle=await chat.evaluateHandle(inspectDay,{...q,keepNodes:true})
  assert.ok(await handle.evaluate(o=>o.nodes.length===o.indices.length&&o.nodes.every((n,i)=>o.root.querySelectorAll('*')[o.indices[i]]===n)))
  await handle.dispose()
  await chat.evaluate(e=>e.scrollTop=e.scrollHeight)
  s=await get();assert.equal(s.visibleBefore,false);assert.equal(s.visibleLastTime,'10:05')
  const old=await get({...q,date:'2028-03-10'})
  assert.equal(old.visibleAfter,true);assert.deepEqual(await ids(old),['old'])
  await markup('<div class="date">昨天</div><div class="msg-item"><time>21:52</time><a id="prev">前一日资料.zip</a></div>'+
    '<div class="date">今天</div><div class="msg-item"><time>08:04</time><div class="file-card"><button id="cur">下载</button></div></div>')
  s=await get();assert.equal(s.firstTime,'08:04');assert.deepEqual(await ids(s),['cur'])
  await markup('<div class="msg-item"><time>10:30</time><a id="unverified">2028-03-11 11:20</a></div><div class="msg-item"><div class="bubble">2028-03-11 12:56</div><p>作品提交截止日期 2028年3月11日</p><img id="undated"></div>')
  s=await get();assert.equal(s.count,0);assert.ok(s.undated>=2);assert.deepEqual(s.indices,[])
  await markup('<div class="msg-item"><div class="head">示例客户 28-03-11 16:18</div><div class="bubble"><canvas id="canvas"></canvas></div></div>'+
    '<div class="msg-item"><img id="unverified"></div><div data-msg-id="x"><span class="time">昨天 15:00</span><p>请在2028-03-11 15:00前提交</p><img id="previous"></div>')
  s=await get();assert.deepEqual(await ids(s),['canvas']);assert.ok(s.undated>0)
  await markup('<div class="date">12月31日</div><div class="msg-item"><time>23:18</time><img id="last"></div><div class="date">今日</div><div class="msg-item"><time>上午 9:10</time><img id="first"></div>')
  s=await get({today:'2029-01-01',date:'2029-01-01'});assert.equal(s.earliest,'2028-12-31');assert.deepEqual(await ids(s),['first'])
  console.log('PASS exact message day, viewport boundaries, ISO/Chinese dates, date groups, rollover, unknown clocks, no old attachments or deadline inference')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
