'use strict'
// Offline fixture only. Never visits an account or authenticates.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const detect=require('../layout.js')
const fixture='<!doctype html><meta charset=utf-8><style>'+
 '*{box-sizing:border-box}body{margin:0;font:15px sans-serif}button{font:inherit}'+
 'main{display:grid;grid-template-columns:15% 17% 22% 46%;margin-top:45px}'+
 'section{padding:5px}.list,.chat-list{height:430px;overflow-y:auto}'+
 '.staff-item,.client{display:flex;align-items:center;gap:10px;height:32px}.client{height:70px}'+
 '.avatar{width:24px;height:24px;border-radius:50%;background:#abc}.chat-list p{height:50px}'+
 '</style><main><aside>会话质检</aside>'+
 '<section><div>按员工</div><div><span>会话管理中 (2)</span><span>历史员工 (1)</span></div>'+
 '<div><span>员工</span> <span>组织架构</span> <span>分组</span></div>'+
 '<div class="staff list">'+[1,2].map(n=>'<div class="staff-item '+(n===1?'active':'')+'"><i class="avatar"></i><span>测试人员'+n+' ('+n+')</span></div>').join('')+'</div></section>'+
 '<section><div class="dates"><button>今天</button><button class="selected">昨天</button><button>今年</button></div>'+
 '<div class="tabs"><button class="active">客户 <span>(2)</span></button><button>员工 (4)</button><button>群聊 (5)</button></div>'+
 '<div>全部　未流失　已流失</div>'+
 '<div class="clients list">'+[1,2].map(n=>'<article class="client"><i class="avatar"></i><div><span>测试客户'+n+'</span><br>11:2'+n+' 测试消息</div></article>').join('')+'</div></section>'+
 '<section><header><span>消息</span> <span>图片</span> <span>文件</span> <span>语音</span> <span>视频</span> <span>导出聊天</span></header>'+
 '<div class="chat-list">'+Array.from({length:16},(_,i)=>'<p>昨天 10:00 仅供测试 '+i+'</p>').join('')+'</div>'+
 '<button id=unsafe onclick="window.wrong=true">发送</button></section></main>'
async function run(){
 const browser=await chromium.launch({channel:process.env.EDGE_CHANNEL||'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1500,height:840}})
  await page.setContent(fixture)
  const s=await detect(page)
  async function check(base,selectors){
   for(const key of ['yesterday','customers','staff','rows','chat'])assert.ok(selectors[key],'missing '+key)
   assert.equal(await base.locator(selectors.staff).count(),2)
   assert.equal(await base.locator(selectors.rows).count(),2)
   assert.match(await base.locator(selectors.customers).innerText(),/客户/)
   assert.equal(await base.locator(selectors.yesterday).innerText(),'昨天')
   assert.equal(await base.locator(selectors.chat).locator('p').count(),16)
   assert.ok(!JSON.stringify(selectors).includes('测试'))
  }
  await check(page,s)
  await page.evaluate(()=>{
   document.querySelector('.tabs button span').textContent='(21)'
   document.querySelector('.dates .selected').removeAttribute('class')
   document.querySelector('.staff .active').classList.remove('active')
   document.querySelector('.staff').lastElementChild.classList.add('active')
  })
  await check(page,s)
  async function clickPick(k,q){
   const p=detect.pick(page,k).then(value=>({value}),error=>({error}))
   await page.locator('[data-contest-picker]').waitFor({timeout:4000})
   const box=await page.locator(q).first().boundingBox()
   await page.mouse.click(box.x+4,box.y+5)
   return p
  }
  for(const [k,q] of [['staff','.staff-item span'],['rows','.client span'],['chat','.chat-list p']]){
   const result=await clickPick(k,q)
   if(result.error)throw result.error
   assert.equal(result.value,s[k])
  }
  assert.ok((await clickPick('rows','#unsafe')).error)
  assert.equal(await page.evaluate(()=>!!window.wrong),false)
  await page.setContent('<iframe style="border:none;width:1400px;height:720px"></iframe>')
  const child=page.mainFrame().childFrames()[0]
  await child.setContent(fixture)
  const nested=await detect(page)
  assert.ok(nested.frame)
  await check(page.frameLocator(nested.frame),nested)
  await page.setContent('<button>客户(3)</button><button>昨天</button><button>发送</button>')
  assert.deepEqual(await detect(page),{})
  console.log('PASS layout - three panels, count changes, picker safety, iframe, incomplete layout')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})