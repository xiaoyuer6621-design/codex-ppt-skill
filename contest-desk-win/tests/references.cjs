'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const Collector=require('../collector.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1420,height:950},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<!doctype html><style>body{margin:0}#chat{margin-left:420px;width:860px;height:670px;overflow:auto}.msg-item{margin:8px 0 8px 35px}.pic{width:200px;height:165px;cursor:pointer;background-size:100% 100%}.promo{width:200px;height:100px;margin-left:auto}.avatar{width:24px;height:24px}</style><div id="chat"><div>没有更多消息了</div><div class="promo"></div><div class="msg-item">08:15</div><div class="msg-item"><div class="pic"></div></div><div class="msg-item">请参考这份要求</div><div class="msg-item"><canvas class="pic" width="200" height="165"></canvas></div><div class="msg-item">我想做一份课件</div></div>')
  await p.evaluate(()=>{
   const make=(w,h,s)=>{
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    const g=c.getContext('2d')
    g.fillStyle='white';g.fillRect(0,0,w,h);g.fillStyle='black';g.font='24px sans-serif';g.fillText(s,4,36)
    return c.toDataURL()
   }
   const src=make(200,165,'Document')
   document.querySelector('.promo').style.backgroundImage='url('+src+')'
   window.opened=0
   for(const n of document.querySelectorAll('.pic')){
    if(n.tagName==='DIV')n.style.backgroundImage='url('+src+')'
    else n.getContext('2d').fillRect(2,10,180,10)
    n.addEventListener('click',()=>{
     window.opened++
     const modal=document.createElement('section')
     modal.className='el-image-viewer__wrapper'
     modal.style.cssText='position:fixed;inset:0;z-index:90;background:white'
     const close=document.createElement('button');close.className='el-image-viewer__close';close.onclick=()=>modal.remove();close.textContent='关闭'
     const im=new Image()
     im.style.cssText='display:block;width:580px;height:430px'
     im.src=make(1250,850,'A single duplicate document')
     modal.append(close,im);document.body.append(modal)
    })
   }
  })
  const b=new Collector({simple:true,url:'https://example.invalid/'},()=>{},async()=>{})
  const chat=p.locator('#chat')
  b.p=p
  const rec=await b.read(chat,async()=>chat)
  assert.equal(await p.evaluate(()=>window.opened),2)
  assert.deepEqual(rec.imageStats,{found:2,opened:2,obtained:2,near:2,cue:true})
  assert.equal(rec.files.length,1,'two identical large images must only be assessed once')
  assert.equal(rec.files[0].buffer.readUInt32BE(16),1250)
  await chat.evaluate(root=>root.innerHTML='<div>没有更多消息了</div><div>请参考这份要求</div>')
  const missing=await b.read(chat,async()=>chat)
  assert.equal(missing.files.length,0)
  assert.ok(missing.warnings.some(w=>w.includes('客户提到要求')))
  await chat.evaluate(root=>{
   root.innerHTML='<div>没有更多消息了</div><div>请参考这份要求</div><canvas width="500" height="400" style="width:196px;height:168px"></canvas>'
   root.querySelector('canvas').getContext('2d').fillRect(0,0,150,50)
  })
  const plain=await b.read(chat,async()=>chat)
  assert.equal(plain.imageStats.opened,0)
  assert.equal(plain.files[0].buffer.readUInt32BE(16),500)
  console.log('PASS two incoming pictures beside a request, no employee graphic, one unique full document, missing attachment warning, inline canvas fallback')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
