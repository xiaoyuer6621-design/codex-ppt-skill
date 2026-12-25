'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {walk}=require('../history.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({offline:true,viewport:{width:1200,height:800}})
  p.setDefaultTimeout(2800)
  await p.setContent('<!doctype html><meta charset="utf-8"><style>.chat{height:230px;overflow:auto;width:670px;margin-left:280px}p{height:50px;margin:0}</style>'+
   '<main aria-hidden="true"><div id="old" class="chat"><div data-message-id="test"><button>查看更多消息</button></div><a href="/untrusted">查看更多历史消息</a><p>下方第一条</p><p>最新消息</p></div></main>')
  await p.evaluate(()=>{
   window.wheels=0;window.bad=0
   const old=document.querySelector('#old')
   old.querySelectorAll('a,button').forEach(e=>e.onclick=ev=>{ev.preventDefault();window.bad++})
   old.addEventListener('wheel',e=>{
    if(e.deltaY>=0||window.wheels++)return
    // No spinner or other DOM activity for more than five seconds.
    setTimeout(()=>{
     const fresh=document.createElement('div')
     fresh.className='chat';fresh.id='fresh'
     const late=old.innerHTML
     old.replaceWith(fresh)
     setTimeout(()=>{
      fresh.innerHTML='<p>没有更多消息了</p><p>最早的需求</p><p>模拟通知.pdf</p>'+late
     },1400)
    },5550)
   })
  })
  const b={c:{},p,log:()=>{},gate:async()=>{}}
  const windows=[]
  await walk(b,p.locator('#old'),async()=>{
   const chat=p.locator('.chat')
   if(!await chat.count())return null
   return (await chat.innerText()).trim()?chat:null
  },async l=>windows.push(await l.innerText()))
  assert.ok(windows.length>=2)
  assert.ok(windows[0].includes('最早的需求')&&windows[0].includes('模拟通知.pdf'))
  assert.ok(windows.at(-1).includes('最新消息'))
  assert.equal(await p.evaluate(()=>window.bad),0)
  assert.ok((await p.evaluate(()=>window.wheels))>=1)
  console.log('PASS wheel-only trigger, quiet 5.5 second history fetch, empty replacement, remounted messages, no external link or message clicks')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
