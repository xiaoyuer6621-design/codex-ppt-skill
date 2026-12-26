'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {inspectDay}=require('../day.js')
const {withDay}=require('../day-guard.js')
const {readCards}=require('../materials.js')
const {inspectPictures}=require('../pictures.js')
const {openPreview}=require('../preview.js')
const {scanClock}=require('../red-clock.js')

async function run(){
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH,headless:true}:{channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1280,height:880}})
  await page.route('**/*',r=>r.abort())
  await page.setContent('<!doctype html><meta charset="utf-8"><div id="outer"></div>')
  await page.evaluate(()=>{
   const outer=document.getElementById('outer').attachShadow({mode:'open'})
   outer.innerHTML='<div id="inner"></div>'
   const inner=outer.getElementById('inner').attachShadow({mode:'open'})
   inner.innerHTML='<style>#chat{margin-left:380px;width:820px;height:780px;overflow:auto;font:14px sans-serif}article{min-height:80px}time{color:red;display:block;width:140px;height:20px}.file-card{height:48px;width:246px;background:#eee}.pdf-icon{display:inline-block;width:16px;height:22px;background:red}#photo{cursor:zoom-in}.outgoing{text-align:right}.outgoing time{margin-left:auto}</style>'+
    '<div id="chat">'+
    '<article class="incoming"><time>29-04-20 13:14</time><canvas id="photo" data-preview-image width="170" height="140"></canvas></article>'+
    '<article class="incoming"><time>29-04-20 13:15</time><div id="short" class="file-card"><i class="pdf-icon"></i><span>项目竞赛...</span><div>8.4 KB</div></div></article>'+
    '<article class="incoming"><time>29-04-20 13:16</time><div class="file-card" data-filename="活动原文.pdf"><button id="full">下载</button></div></article>'+
    '<article class="outgoing"><time>29-04-20 13:17</time><canvas width="150" height="150"></canvas></article>'+
    '<article class="incoming"><time style="color:gray">29-04-21 08:18</time><canvas width="150" height="150"></canvas></article>'+
    '</div>'
   window.clicks=[]
   const save=(id,name)=>{
    window.clicks.push(id)
    const a=document.createElement('a')
    a.download=name
    a.href=URL.createObjectURL(new Blob(['%PDF-1.5 '+id],{type:'application/octet-stream'}))
    document.body.append(a);a.click();a.remove()
   }
   inner.getElementById('full').onclick=()=>save('full','活动原文.pdf')
   inner.getElementById('short').onclick=()=>save('short','项目竞赛通知.pdf')
   inner.getElementById('photo').addEventListener('click',()=>{
    window.clicks.push('photo')
    const viewer=document.createElement('div')
    viewer.className='photo-viewer'
    viewer.style.cssText='position:fixed;inset:0;z-index:100;background:white'
    viewer.innerHTML='<canvas width="460" height="380"></canvas><button data-preview-close>关闭</button>'
    viewer.querySelector('button').onclick=()=>viewer.remove()
    inner.append(viewer)
   })
   window.coverAt=level=>{
    window.cover?.remove()
    if(!level)return
    const mask=document.createElement('div')
    mask.style.cssText='position:fixed;inset:0;z-index:200;background:white'
    ;({document:document.body,outer,inner})[level].append(mask)
    window.cover=mask
   }
  })
  const chat=page.locator('#chat'),scope={date:'2029-04-20',today:'2029-04-21',customerOnly:true}
  const b={scope,p:page,gate:async()=>{},log:()=>{}}
  // Exercise header discovery alone, without screenshots or the OCR engine.
  const clocks=async()=>(await scanClock(chat,{screenshot:()=>assert.fail('unexpected capture'),viewportSize:()=>null})).candidates
  const state=await chat.evaluate(inspectDay,scope)
  assert.equal(state.customerCount,3)
  assert.equal(state.staffCount,1)
  assert.ok(state.redCount>=3)
  assert.ok(await clocks()>=3)
  const {items}=await withDay(chat,scope,day=>chat.evaluate(inspectPictures,{day,inventory:true}))
  assert.equal(items.length,1)
  const item=items[0]
  async function pictureVisible(){
   return withDay(chat,scope,async day=>{
    const match=await chat.evaluateHandle(inspectPictures,{...item,day,screen:true})
    try{return !!match.asElement()}finally{await match.dispose()}
   })
  }
  assert.ok(await pictureVisible())
  for(const level of ['document','outer','inner']){
   await page.evaluate(level=>window.coverAt(level),level)
   assert.equal((await chat.evaluate(inspectDay,scope)).redCount,0,level)
   assert.equal(await clocks(),0,level)
   assert.equal(await pictureVisible(),false,level)
   assert.equal(await openPreview(b,chat,'',async()=>chat,item),null,level)
   const files=[]
   await readCards(b,chat,files,[],new Set(),async()=>chat)
   assert.equal(files.length,0,level)
   assert.deepEqual(await page.evaluate(()=>window.clicks),[],level)
  }
  await page.evaluate(()=>window.coverAt(null))
  const image=await openPreview(b,chat,'',async()=>chat,item)
  assert.equal(image?.subarray(1,4).toString(),'PNG')
  const files=[],warnings=[]
  await readCards(b,chat,files,warnings,new Set(),async()=>chat)
  assert.deepEqual(files.map(f=>f.buffer.toString()).sort(),['%PDF-1.5 full','%PDF-1.5 short'],JSON.stringify(warnings))
  assert.deepEqual(await page.evaluate(()=>window.clicks.sort()),['full','photo','short'])
  console.log('Nested open shadow roots and overlay rejection passed')
 }finally{await browser.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})
