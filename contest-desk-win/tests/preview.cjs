'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {openPreview}=require('../preview.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1280,height:860},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<section id="chat" style="height:640px;overflow:auto"></section>')
  const urls=await p.evaluate(async()=>{
   const make=(w,h,x)=>{
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    const g=c.getContext('2d');g.fillStyle=x;g.fillRect(0,0,w,h)
    g.fillStyle='black';g.font='30px Arial';g.fillText('2027',2,55)
    return c.toDataURL()
   }
   window.unsafeClicked=window.previewed=0
   const chat=document.getElementById('chat'),urls=[]
   for(const [i,kind] of ['link','avatar','private','plain','preview'].entries()){
    const block=document.createElement(kind==='link'?'a':'div')
    block.className=kind==='plain'?'msg-item':'el-image '+(kind==='avatar'?'avatar':'')
    if(kind==='link')block.href='#unsafe'
    const img=new Image()
    img.className='el-image__inner el-image__preview'
    img.alt=kind==='private'?'转账凭证':'模拟通知'
    img.src=make(130,90,'rgb('+i*40+',200,255)')
    urls.push(img.src)
    block.append(img);chat.append(block);await img.decode()
    block.addEventListener('click',ev=>{
     ev.preventDefault()
     if(kind!=='preview'){window.unsafeClicked++;return}
     window.previewed++
     const modal=document.createElement('div')
     modal.style.cssText='position:fixed;inset:0;background:white;z-index:5'
     modal.className='el-image-viewer__wrapper'
     const close=document.createElement('button')
     close.className='el-image-viewer__close';close.innerText='关闭';close.onclick=()=>modal.remove()
     const big=new Image()
     big.style.cssText='display:block;width:450px;height:300px'
     modal.append(close,big);document.body.append(modal)
     setTimeout(()=>big.src=make(1200,800,'white'),430)
    })
   }
   return urls
  })
  const b={p,gate:async()=>{}},chat=p.locator('#chat'),confirm=async()=>chat
  for(const u of urls.slice(0,-1))assert.equal(await openPreview(b,chat,u,confirm),null)
  const image=await openPreview(b,chat,urls.at(-1),confirm)
  assert.ok(Buffer.isBuffer(image))
  assert.equal(image.readUInt32BE(16),1200);assert.equal(image.readUInt32BE(20),800)
  assert.equal(await p.locator('.el-image-viewer__wrapper').count(),0)
  assert.equal(await openPreview(b,chat,urls.at(-1),confirm),null)
  assert.deepEqual(await p.evaluate(()=>[window.unsafeClicked,window.previewed]),[0,1])
  let times=0
  await assert.rejects(()=>openPreview(b,chat,urls.at(-1),async()=>++times===1?chat:null),e=>e.historyFailure===true)
  assert.equal(await p.locator('.el-image-viewer__wrapper').count(),0)
  console.log('PASS full image preview, delayed load, same-customer guard, safe close, skip payment/avatar/link and duplicate')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
