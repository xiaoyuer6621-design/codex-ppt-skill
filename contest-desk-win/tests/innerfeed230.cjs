'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const innerFeed=require('../inner-feed.js')
const {resolveFeed}=require('../embedded.js')
async function test(){
 const br=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH,headless:true}:{channel:'msedge',headless:true})
 try{
  const p=await br.newPage({viewport:{width:1500,height:950},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<!doctype html><iframe style="width:1200px;height:820px;border:none" srcdoc="<!doctype html><body></body>"></iframe>')
  const frame=p.frameLocator('iframe'),body=frame.locator('body')
  const show=async html=>body.evaluate((n,html)=>{
   n.style.margin='0'
   n.innerHTML=html
  },html)
  const read=()=>body.evaluate(innerFeed)
  const selected=async info=>{
   assert.ok(info.chain&&info.problem===0,JSON.stringify(info))
   const target=await resolveFeed(frame,info.chain)
   assert.ok(target,JSON.stringify(info))
   assert.equal(await target.count(),1)
   return target
  }
  const feed='<div id="lane" style="height:750px;overflow:auto"><div style="height:2900px"></div></div>'
  await show('<div style="height:70px"><input type="search"></div>'+feed+'<section style="position:fixed;inset:0;background:transparent"></section>')
  const start=await read()
  assert.equal((await (await selected(start)).getAttribute('id')),'lane')
  assert.deepEqual(start.stats.slice(1),[0,0,0,2150])
  const pageRows='<article style="height:100px"><span style="color:red">29-07-07 08:25</span><div>演示信息</div></article>'.repeat(21)
  await show('<main style="height:752px;overflow-y:auto"><div style="height:6px"></div>'+feed.replace('<div style="height:2900px"></div>',pageRows).replace('overflow:auto','overflow:hidden')+'</main>')
  const hidden=await read()
  assert.equal(await (await selected(hidden)).getAttribute('id'),'lane')
  assert.equal(hidden.stats[1],21)
  assert.equal(hidden.stats[2],21)
  assert.equal(hidden.stats[4],1350)
  assert.doesNotMatch(JSON.stringify(hidden),/演示|08:25/)
  await body.evaluate(n=>{
   const cover=n.ownerDocument.createElement('div')
   cover.style.cssText='position:fixed;inset:0;z-index:99;background:white'
   n.append(cover)
  })
  assert.equal((await read()).problem,4)
  await show(pageRows)
  await body.evaluate(n=>n.ownerDocument.scrollingElement.scrollTop=500)
  const whole=await selected(await read())
  assert.ok(await whole.evaluate(n=>n===n.ownerDocument.scrollingElement))
  await show('<test-frame style="display:block"></test-frame>')
  await body.evaluate((n,feed)=>{
   const root=n.firstElementChild.attachShadow({mode:'open'})
   root.innerHTML='<test-pane style="display:block"></test-pane>'
   root.firstElementChild.attachShadow({mode:'open'}).innerHTML=feed
  },feed)
  const deep=await read()
  assert.equal(deep.chain?.length,3,JSON.stringify(deep))
  assert.equal(await (await selected(deep)).getAttribute('id'),'lane')
  assert.equal(await (await selected(deep)).evaluate(n=>n.scrollHeight-n.clientHeight),2150)
  assert.equal(await resolveFeed(frame,[...deep.chain.slice(0,-1),'div']),null)
  for(const extra of ['<input type="password">','<input name="api_key">','<div class="payment" style="position:fixed;inset:0"></div>']){
   await show(extra+feed)
   assert.equal((await read()).problem,2)
  }
  await show('<section style="height:740px;overflow:auto" contenteditable="true">'+pageRows+'</section>')
  assert.equal((await read()).chain,null)
  await show('<iframe style="width:100%;height:710px"></iframe>')
  assert.equal((await read()).problem,6)
  console.log('PASS clockless, clipped, nested shadow and document scrolling inside trusted frame, overlay and sensitive controls rejected')
 }finally{await br.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
