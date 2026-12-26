'use strict'
// Synthetic, offline. Neither an off-day screenshot nor an outgoing image
// can trigger a preview, expose content or become an attachment.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
const {inspectDay}=require('../day.js')
const {withDay}=require('../day-guard.js')
const {inspectPictures}=require('../pictures.js')
async function run(){
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH,headless:true}:{channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1450,height:1080}})
  const requests=[]
  await p.route('**/*',r=>{requests.push(1);return r.abort()})
  await p.setContent(`<!doctype html><meta charset="utf-8">
    <style>
     body{margin:0;font:14px/20px sans-serif}
     #chat{margin-left:420px;width:940px;height:975px;overflow-y:auto}
     article{min-height:46px;padding:2px}
     .bubble{margin-left:30px}
     #slim{cursor:pointer;width:45px;height:185px;display:block}
     .outgoing{text-align:right}
     .image-preview-dialog{position:fixed;inset:0;z-index:5;background:white}
     .image-preview-dialog canvas{width:72px;height:585px;display:block}
    </style>
    <section id="chat">
      <article class="incoming"><time>29-04-20 11:15</time><div class="bubble">历史内容</div></article>
      <article class="incoming"><time style="color:red">29-04-21 20:02</time><div class="bubble">当日文字</div></article>
      <article class="outgoing"><time>29-04-21 21:05</time><div class="bubble"><canvas class="preview-image" width="128" height="136"></canvas></div></article>
      <article class="incoming"><time>29-04-22 08:06</time><div class="bubble"><img id="slim"></div></article>
      <article class="incoming"><time>29-04-22 08:07</time><div id="cue" class="bubble">你好，这是文件要求</div></article>
      <article class="incoming"><time>29-04-22 08:08</time><div class="avatar"><canvas width="45" height="188"></canvas></div></article>
      <article class="outgoing"><time>29-04-22 08:09</time><div class="bubble"><canvas class="preview-image" width="45" height="186"></canvas></div></article>
    </section>`)
  const chat=p.locator('#chat')
  await p.evaluate(async()=>{
   const img=document.getElementById('slim'),c=document.createElement('canvas')
   c.width=45;c.height=185
   img.src=c.toDataURL()
   await img.decode()
   window.clicks=[]
   document.getElementById('chat').addEventListener('click',e=>{
    window.clicks.push(e.target.id)
    if(e.target!==img)return
    const modal=document.createElement('div')
    modal.className='image-preview-dialog'
    modal.innerHTML='<button data-preview-close>关闭</button><canvas width="480" height="3900"></canvas>'
    modal.querySelector('button').onclick=()=>modal.remove()
    document.body.append(modal)
   })
  })
  const scope={customerOnly:true,today:'2029-04-22',date:'2029-04-21'}
  const probe=()=>chat.evaluate(inspectDay,{...scope,hintImages:true})
  const selected=await probe()
  assert.equal(selected.otherImageDay,scope.today)
  assert.ok(selected.lines.includes('当日文字'))
  assert.doesNotMatch(JSON.stringify(selected),/文件要求|历史内容|data:image/)
  assert.equal((await chat.evaluate(inspectDay,scope)).otherImageDay,undefined)
  await p.locator('#slim').evaluate(n=>n.hidden=true)
  await p.locator('#slim').evaluate(n=>n.style.visibility='hidden')
  assert.equal((await probe()).otherImageDay,undefined)
  await p.locator('#slim').evaluate(n=>{n.hidden=false;n.style.visibility='visible'})
  const logs=[],b=new Collector({simple:true,url:'https://example.invalid/'},m=>logs.push(m),async()=>{})
  b.p=p;b.keepCurrent=true;b.scope=scope
  const before=await b.read(chat,async()=>chat)
  assert.equal(before.files.length,0)
  assert.equal(before.imageStats.cue,false)
  assert.match(before.dayStats.summary,/2029-04-22.*今天/)
  assert.doesNotMatch([before.text,...logs].join(''),/文件要求|历史内容|data:image/)
  assert.deepEqual(await p.evaluate(()=>window.clicks),[])
  b.scope={...scope,date:scope.today}
  const read=()=>withDay(chat,b.scope,day=>chat.evaluate(inspectPictures,{day,inventory:true}))
  assert.equal((await read()).cue,true)
  await p.locator('#cue').evaluate(n=>n.textContent='这个是比赛要求')
  const inventory=await read()
  assert.equal(inventory.cue,true)
  assert.equal(inventory.items.length,1)
  assert.ok(inventory.items[0].near)
  const after=await b.read(chat,async()=>chat)
  assert.equal(after.files.length,1)
  assert.equal(after.imageStats.found,1)
  assert.equal(after.imageStats.opened,1)
  assert.equal(after.files[0].buffer.readUInt32BE(20),3900)
  assert.equal(after.dayStats.imageDateHint,undefined)
  assert.deepEqual(await p.evaluate(()=>window.clicks),['slim'])
  assert.deepEqual(requests,[])
  console.log('PASS off-day date-only hint, no off-day capture, both request cues, narrow thumbnail to full-size preview, no staff or avatar')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
