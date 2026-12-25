'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {rightSide}=require('../panel.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}})
  await page.route('**/*',r=>r.abort())
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
   *{box-sizing:border-box}
   body{margin:0;display:grid;grid-template-columns:210px 265px minmax(0,1fr);font:15px sans-serif}
   #staff,#clients{height:650px;overflow:auto}
   .item{height:70px}
   .active{background:#e5f0ff}
   header{height:39px}
   #tabs{height:37px}
   #shell{height:540px;overflow:hidden;position:relative}
   .viewport{height:510px;overflow-y:auto;position:relative}
   .content{overflow-y:auto}
   .msg-item{height:87px}
   .long{height:260px}
   #inner{width:80%;height:228px;overflow:auto}
   #extra{height:0}
   .stale{position:absolute;top:0;left:0;width:100%;z-index:0}
   #live{z-index:1;background:white}
  </style>
  <section id="staff">员工甲<div style="height:1800px"></div></section>
  <section id="clients"><div class="item active">示例用户 @微信</div><div class="item">测试乙</div><div style="height:1600px"></div></section>
  <main><header>测试老师 与 示例用户 @微信 的聊天</header>
   <div id="tabs"><span>消息</span> <span>文件</span> <span>图片</span></div>
   <section id="shell" class="chat-container">
    <div class="viewport" id="live"><div class="content" id="contents">
     <div class="msg-item long"><span>28-02-04 10:01</span><div id="inner"></div></div>
    </div></div>
    <div id="extra"></div>
   </section>
  </main>`)
  await page.evaluate(()=>{
   document.querySelector('#inner').innerHTML='<p>10:01 示例附件.pdf</p>'.repeat(22)
   for(let i=2;i<=18;i++){
    const n=document.createElement('div')
    n.className='msg-item';n.dataset.messageId=String(i)
    n.textContent='28-02-04 10:'+String(i).padStart(2,'0')+' 测试消息'
    document.querySelector('#contents').append(n)
   }
  })
  const row=page.locator('.item.active')
  const expectLive=async key=>{
   const sel=await row.evaluate(rightSide,{key,pin:true})
   assert.ok(sel,'missing right pane with old pin '+key)
   assert.equal(await page.locator(sel).getAttribute('id'),'live','unexpected viewport with old pin '+key)
   return page.locator(sel)
  }
  for(const old of ['#contents','#inner','#shell','#clients','#staff','.msg-item'])await expectLive(old)
  const live=await expectLive('#contents')
  const box=await live.boundingBox()
  await page.mouse.move(box.x+box.width*.75,box.y+box.height*.78)
  await page.mouse.wheel(0,340)
  await page.waitForFunction(()=>document.querySelector('#live').scrollTop>80,null,{timeout:3000})
  await expectLive('#contents')
  await page.mouse.wheel(0,-340)
  await page.waitForFunction(()=>document.querySelector('#live').scrollTop<2,null,{timeout:3000})
  assert.deepEqual(await page.evaluate(()=>['#staff','#clients','#shell','#inner','#contents'].map(q=>document.querySelector(q).scrollTop)),[0,0,0,0,0])
  await page.evaluate(()=>{
   const shell=document.querySelector('#shell')
   shell.style.overflow='auto'
   document.querySelector('#extra').style.height='130px'
  })
  assert.ok(await page.locator('#shell').evaluate(n=>n.scrollHeight>n.clientHeight))
  await expectLive('#shell')
  await page.evaluate(()=>{
   document.querySelector('#extra').style.height='0'
   document.querySelector('#live').style.overflowY='hidden'
  })
  await expectLive('#contents')
  await page.evaluate(()=>{
   const live=document.querySelector('#live')
   live.style.overflowY='auto'
   const old=document.createElement('div');old.id='previous';old.className='viewport stale'
   old.innerHTML='<p>17:23 旧会话 旧资料.pdf</p>'.repeat(40)
   live.before(old)
  })
  await expectLive('#previous')
  console.log('PASS real wheel moves nested message viewport only, ignoring pinned content, attachment, outer scroll and stale sibling')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
