'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {rightSide}=require('../panel.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}})
  await page.route('**/*',r=>r.abort())
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
   *{box-sizing:border-box}
   body{margin:0;display:grid;grid-template-columns:229px 268px minmax(0,1fr);font:15px sans-serif}
   #row{height:76px;background:#eff}
   header,#tabs{height:38px}
   #tools{height:150px;overflow-y:auto}
   #shell{position:relative;height:560px;overflow:hidden}
   #old,#live,#ghost{position:absolute;inset:0;overflow-y:auto;background:white}
   #ghost{opacity:0;pointer-events:none}
   #live>div>div,#old>div,#ghost>div{height:110px}
   #live>div>div:nth-child(odd){text-align:right}
   #live span{color:red}
   canvas{width:115px;height:70px}
  </style>
  <section>示例老师</section>
  <section>客户(2)<div id="row">演示客户 @微信</div></section>
  <main><header>示例老师 与 演示客户 @微信 的聊天 <button>切换最新置顶</button></header>
   <div id="tabs"><input placeholder="请输入关键词"><span>消息</span> <span>文件</span> <span>图片</span></div>
   <div id="tools">导出聊天 下载中心</div>
   <div id="shell"><div id="old"></div><div id="live"><div id="inner"></div></div><div id="ghost"></div></div>
  </main>`)
  await page.evaluate(()=>{
   document.querySelector('#tools').innerHTML+='<div class="file-card">28-05-08 12:14 文件说明.pdf <canvas></canvas></div>'.repeat(14)
   for(const id of ['old','ghost'])document.getElementById(id).innerHTML='<div>28-05-08 14:05 旧内容.pdf</div>'.repeat(36)
   document.querySelector('#inner').innerHTML='<div><span>28-05-08 11:12</span> 示例老师<br>收到</div><div>演示客户 <span>28-05-08</span> <span>11:13</span><br><canvas></canvas></div>'.repeat(12)
  })
  const row=page.locator('#row')
  async function expectLive(key,preferTimed){
   const p=await row.evaluate(rightSide,{key,pin:true,preferTimed})
   assert.ok(p,'no candidate for '+key)
   assert.equal(await page.locator(p).getAttribute('id'),'live','wrong pane for pin '+key+' timed '+preferTimed)
  }
  for(const key of ['#old','#tools','#shell','#inner','#ghost'])for(const timed of [false,true])await expectLive(key,timed)
  const box=await page.locator('#live').boundingBox()
  await page.mouse.move(box.x+box.width*.7,box.y+box.height*.6)
  await page.mouse.wheel(0,380)
  await page.waitForFunction(()=>document.querySelector('#live').scrollTop>70,null,{timeout:3000})
  await expectLive('#tools',true)
  await page.mouse.wheel(0,-380)
  await page.waitForFunction(()=>document.querySelector('#live').scrollTop<2,null,{timeout:3000})
  await page.evaluate(()=>{
   document.querySelector('#inner').innerHTML='<div><time datetime="2028-05-08T09:01:00"></time><span data-send-time="1840000000">示例用户</span><br>要求</div>'.repeat(10)
  })
  await expectLive('#shell',true)
  await page.evaluate(()=>document.querySelector('#inner').innerHTML='<div>加载中…</div>')
  assert.equal(await row.evaluate(rightSide,{key:'#tools',pin:true,preferTimed:true}),'')
  console.log('PASS dated text, split times and message metadata identify a plain live scroll pane while ignoring downloads and hidden or covered siblings')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
