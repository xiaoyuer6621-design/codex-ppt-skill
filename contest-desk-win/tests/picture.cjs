'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {openPreview}=require('../preview.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1280,height:900},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<section id="chat" style="width:800px;height:850px;overflow:auto"></section>')
  const samples=await p.evaluate(async()=>{
   const root=document.getElementById('chat'),samples=[]
   window.taps=[]
   function canvas(w,h,color){
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    const g=c.getContext('2d')
    g.fillStyle=color;g.fillRect(0,0,w,h);g.fillStyle='black';g.font='28px Arial';g.fillText('2027',2,40)
    return c
   }
   for(const [i,kind] of ['bg','canvas','img','img','img','img'].entries()){
    const row=document.createElement(i===3?'a':'div')
    row.className='msg-item'+(i===4?' avatar':'')
    if(i===3)row.href='#unsafe'
    const thumb=canvas(200,165,'rgb(240,'+(240-i*10)+',255)')
    const node=kind==='bg'?document.createElement('div'):kind==='img'?new Image():thumb
    const src=kind==='canvas'?'':thumb.toDataURL()
    node.style.cssText='display:block;width:200px;height:165px;cursor:pointer'
    if(kind==='bg')node.style.backgroundImage='url("'+src+'")'
    if(kind==='img')node.src=src
    if(i===5)node.alt='收款二维码'
    if(i===3){
     const note=document.createElement('p');note.innerText='请参考比赛通知完成'
     root.append(note)
    }
    if(i>=3)row.style.cssText='float:left;margin-right:6px'
    row.append(node);root.append(row)
    if(kind==='img')await node.decode()
    const index=[...root.querySelectorAll('*')].indexOf(node)
    samples.push({key:'img-'+i,kind,index,src,near:true})
    node.addEventListener('click',evt=>{
     evt.preventDefault()
     window.taps.push(i)
     const overlay=document.createElement('section')
     overlay.className=['layui-layer-photos','el-dialog','ivu-modal'][i]||'unexpected'
     overlay.style.cssText='position:fixed;inset:0;background:white;z-index:20'
     const close=document.createElement(i===0?'a':'button')
     close.className=['layui-layer-close','el-dialog__headerbtn','ivu-modal-close'][i]||'unexpected-close'
     close.innerText='关闭';close.onclick=()=>overlay.remove()
     const large=canvas(1200,800,'white')
     const pic=i===1?large:new Image()
     if(i!==1)pic.src=large.toDataURL()
     pic.style.cssText='display:block;width:480px;height:320px'
     overlay.append(close,pic);document.body.append(overlay)
    })
   }
   return samples
  })
  const chat=p.locator('#chat'),check=async()=>chat,b={p,gate:async()=>{}}
  for(const x of [...samples.slice(3),{...samples[0],src:'blob:mismatch'},{...samples[1],index:samples[0].index}])
   assert.equal(await openPreview(b,chat,x.src,check,x),null)
  assert.deepEqual(await p.evaluate(()=>window.taps),[])
  for(const [i,x] of samples.slice(0,3).entries()){
   const arg=i===2?undefined:x
   const pic=await openPreview(b,chat,x.src,check,arg)
   assert.ok(Buffer.isBuffer(pic),'missing '+x.kind)
   assert.equal(pic.readUInt32BE(16),1200);assert.equal(pic.readUInt32BE(20),800)
   assert.equal(await openPreview(b,chat,x.src,check,arg),null)
   assert.equal(await p.locator('body>section').count(),1)
  }
  assert.deepEqual(await p.evaluate(()=>window.taps),[0,1,2])
  console.log('PASS local screenshot previews, CSS images, canvas, adjacent requests, modal closure, duplicate and unsafe guards')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
