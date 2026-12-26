'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {findEmbedded,getParent}=require('../embedded.js')
const surface=require('../surface.js')
async function run(){
 const br=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await br.newPage({offline:true,viewport:{width:2125,height:1200}})
  const outer='<!doctype html><meta charset=utf-8><style>body{margin:0;display:grid;grid-template-columns:540px 319px 1fr;padding-top:225px}#row{height:90px}header{height:35px}section{height:30px;display:inline-block}iframe{display:block;border:0;width:1244px;height:884px}</style><aside></aside><div id=row>模拟客户甲</div><main><header>演示人员 与 模拟客户甲 的聊天</header><section>消息</section><section>文件</section><section>图片</section><iframe></iframe></main>'
  const body='<!doctype html><meta charset=utf-8><style>body{margin:0}#stream{overflow:auto;height:100vh}article{height:140px}time{color:red}</style><div id="stream">'+
     '<article class=incoming><time>29-06-01 10:32</time><p>测试通知内容</p></article>'.repeat(24)+'</div>'
  await p.route('**/*',r=>r.fulfill({status:200,contentType:'text/html;charset=utf-8',body:r.request().url()==='https://zmwk.cn/'?outer:body}))
  await p.goto('https://zmwk.cn/')
  const row=p.locator('#row'),b={p,root:()=>p,geometry:{},gate:async()=>{},log:()=>{}}
  const show=async url=>{
   await p.locator('iframe').evaluate((n,v)=>{n.src=v},url)
   await p.waitForFunction(v=>document.querySelector('iframe').src===v,url)
   const frame=(await p.locator('iframe').elementHandle())
   try{await (await frame.contentFrame()).waitForURL(url,{timeout:7000})}finally{await frame.dispose()}
   const feed=p.frameLocator('iframe').locator('#stream')
   await feed.waitFor({timeout:3000})
   await feed.evaluate(n=>n.scrollTop=n.scrollHeight)
   return feed
  }
  const feed=await show('https://open.work.weixin.qq.com/demo')
  const g={W:2125,H:1200,left:540,right:859,head:225,bar:290,n:0,frames:1}
  const before=await feed.evaluate(n=>n.scrollTop)
  const viewport=p.viewportSize.bind(p)
  p.viewportSize=()=>({width:1700,height:960})
  assert.equal(await surface.start(b,row,g),true,JSON.stringify(b.geometry))
  p.viewportSize=viewport
  assert.equal(b.geometry.缩放,80)
  assert.deepEqual(b.geometry.内页,[1,1,1,0])
  assert.ok(b.geometry.内区[1]>1&&b.geometry.内区[2]>1)
  assert.ok(await feed.evaluate(n=>n.scrollTop)<before)
  const hit=await findEmbedded(b,row)
  assert.equal(await hit.panel.getAttribute('id'),'stream')
  await show('https://another.invalid/demo?example=123')
  await assert.rejects(getParent(hit.panel))
  let offered
  b.frameAccess=pair=>{offered=pair;return false}
  assert.equal(await findEmbedded(b,row),null)
  assert.deepEqual(b.geometry.内页,[1,1,3,13])
  assert.deepEqual(offered,{main:'https://zmwk.cn',owner:'https://zmwk.cn',child:'https://another.invalid'})
  b.frameAccess=pair=>JSON.stringify(pair)===JSON.stringify(offered)
  assert.ok(await findEmbedded(b,row))
  assert.deepEqual(b.geometry.内页,[1,1,2,0])
  await show('https://another.invalid.evil.invalid/demo')
  assert.equal(await findEmbedded(b,row),null)
  await show('https://another.invalid/login')
  assert.equal(await findEmbedded(b,row),null)
  assert.deepEqual(b.geometry.内页,[1,1,4,13])
  console.log('PASS offline cross-site simulated chat, distinct CSS and viewport coordinates, exact paired host, unapproved source and login excluded')
 }finally{await br.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
