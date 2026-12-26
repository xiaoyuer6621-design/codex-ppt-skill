'use strict'
// Rebuild the geometry from the real customer row, the chat toolbar and
// points inside the visible viewport. No saved selector wins by itself.
function sweep(row,inside=false){
 const doc=row.ownerDocument,win=doc.defaultView,W=win.innerWidth,H=win.innerHeight
 const rect=n=>n.getBoundingClientRect()
 const live=n=>n.isConnected&&n.getClientRects().length&&!n.closest('[hidden],[inert],dialog,[role=dialog],[aria-modal=true]')&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))
 const r=rect(row)
 let right=inside?0:r.right
 if(!inside)for(let n=row.parentElement;n&&n!==doc.body;n=n.parentElement){
  const q=rect(n)
  if(q.right>r.left+70&&/hidden|auto|scroll|clip/.test(win.getComputedStyle(n).overflowX))right=Math.min(right,q.right)
 }
 const edge=inside?0:Math.max(r.left+65,Math.min(right,r.left+W*.27))
 const room=W-edge
 if(room<168)return null
 const tabs=[]
 if(!inside)for(const n of doc.querySelectorAll('span,li,button,label,a,b,div,[role=tab]')){
  if(n.childElementCount>1||!n.textContent||n.textContent.length>11)continue
  const t=n.textContent.trim()
  if(!/^(消息|文件|图片|语音|视频|音视频通话)$/.test(t))continue
  const box=rect(n)
  if(box.left<edge-45||box.width>=150||box.height>64||box.top<0||box.bottom>H*.6||!live(n))continue
  tabs.push({t,...{x:box.left,y:box.top,b:box.bottom}})
 }
 const toolbar=tabs.filter(a=>a.t==='消息'&&tabs.some(b=>b.t!=='消息'&&Math.abs(a.y-b.y)<17&&Math.abs(a.x-b.x)<340)).sort((a,b)=>a.y-b.y)[0]
 const start=toolbar?.b||0
 const path=n=>{
  if(n===doc.documentElement)return 'html'
  const p=[]
  while(n&&n!==doc.documentElement){
   let i=1
   for(let a=n.previousElementSibling;a;a=a.previousElementSibling)if(a.localName===n.localName)i++
   p.unshift(n.localName+':nth-of-type('+i+')')
   n=n.parentElement
  }
  return 'html > '+p.join(' > ')
 }
 const pool=new Map()
 // Probe the left message bubbles, the center and the far edge of the same
 // surface. Looking only at a scrollbar can select a utility drawer.
 const across=[.07,.19,.36,.53,.7,.85,.964]
 for(const [col,fx] of across.entries())for(const fy of [.13,.31,.51,.69,.86]){
  const x=edge+room*fx,y=start+(H-start)*fy
  let n=doc.elementFromPoint(x,y)
  for(;n&&n!==doc.documentElement;n=n.parentElement){
   if(!inside&&n.contains(row))break
   let it=pool.get(n)
   if(!it)pool.set(n,it={n,cols:new Set(),hits:0})
   it.cols.add(col);it.hits++
  }
 }
 if(inside&&doc.scrollingElement)pool.set(doc.scrollingElement,{n:doc.scrollingElement,cols:new Set([0,1,2,3,4,5,6]),hits:35})
 const candidates=[]
 for(const {n,cols,hits} of pool.values()){
  const page=inside&&n===doc.scrollingElement
  if(!page&&(n===doc.body||n===doc.documentElement))continue
  if(!inside&&(row.contains(n)||n.contains(row)))continue
  if(!live(n)||n.matches('input,textarea,button,a,img,svg,canvas,video,form,[contenteditable=true],nav,[role=menu],[role=toolbar],.file-card,.attachment,.bubble'))continue
  if(!page&&[...n.querySelectorAll('input[type=password],[contenteditable=true],textarea')].some(x=>live(x)&&rect(x).width>55&&rect(x).height>12))continue
  const q=rect(n)
  const x=page?0:q.left,y=page?0:q.top
  const w=page?W:Math.min(W,q.right)-Math.max(0,x),h=page?H:Math.min(H,q.bottom)-Math.max(0,y)
  if(x<edge-60||x>edge+room*.4||y<start-14||w<room*.46||h<Math.max(105,(H-start)*.22)||cols.size<2||hits<3)continue
  if(n.matches('iframe')){
   if(!inside&&w>room*.52&&h>(H-start)*.35)candidates.push({n,frame:true,score:44+hits*.5})
   continue
  }
  const st=win.getComputedStyle(n),overflow=/auto|scroll|overlay/.test(st.overflowY)
  const travel=n.scrollHeight-n.clientHeight
  const movable=page||overflow||st.overflowY==='hidden'&&travel>1
  if(!movable&&q.bottom>H+24)continue
  const body=n.innerText||''
  if(/与.{1,110}的聊天/.test(body.slice(0,160).replace(/\s/g,''))&&(!page||!inside))continue
  const times=(body.match(/(?:\d{2,4}[-./年]\d{1,2}[-./月]\d{1,2}日?|今天|昨天|前天)\s*(?:上午|下午)?\s*\d{1,2}[:：]\d{2}/g)||[]).length
  const realRows=n.querySelectorAll('[data-message-id],[data-msg-id],.msg-item,.message-item,.incoming,.outgoing,.chat-item,.message-left,.message-right,[data-message-time],[data-msg-time]').length
  const frames=n.querySelectorAll('iframe').length
  const graphics=n.querySelector('canvas,time[datetime],[data-send-time],[class*="time" i],.file-card,img[data-original]')
  if(!times&&(!realRows&&!graphics||frames>=2)&&!(toolbar&&overflow&&w>room*.62&&h>(H-start)*.4&&travel>5))continue
  if(!times&&!movable&&realRows<2)continue
  const score=(times?46+Math.min(9,times):0)+Math.min(7,realRows)+
    (movable?16:0)+(travel>8&&movable?18:0)+(overflow?7:0)+
    (st.overflowY==='hidden'?-4:0)+(page?-10:0)+Math.min(10,hits*.4)+
    (cols.has(0)?4:0)+(cols.has(6)?2:0)-Math.min(15,(y-start)*.08)-Math.min(12,frames*2)
  candidates.push({n,score,frame:false})
 }
 candidates.sort((a,b)=>b.score-a.score)
 const best=candidates[0]
 if(!best)return null
 return {css:path(best.n),frame:best.frame}
}
const hosts=new WeakMap()
const embedded=require('./embedded.js')
async function messageViewport(b,target){
 const hit=await target.evaluate(sweep,false,{timeout:1400}).catch(()=>null)
 if(!hit||hit.frame){
  const child=await embedded.findEmbedded(b,target).catch(()=>null)
  if(child)return child
 }
 if(!hit)return null
 const outer=b.root().locator(hit.css)
 if(await outer.count().catch(()=>0)!==1||!await outer.isVisible().catch(()=>false))return null
 if(!hit.frame)return {panel:outer,selector:hit.css}
 // An embedded conversation needs separate ownership and geometry checks:
 // the parent supplies the customer, the frame supplies the messages.
 const handle=await outer.elementHandle({timeout:1200}).catch(()=>null)
 if(!handle)return null
 try{
  const frame=await handle.contentFrame()
  if(!frame||frame.isDetached())return null
  const source=await handle.evaluate(n=>n.ownerDocument.location.origin)
  const url=frame.url()
  if(url!=='about:srcdoc'&&(!/^https?:/.test(url)||new URL(url).origin!==source))return null
  const inner=await frame.locator('body').evaluate(sweep,true,{timeout:1200})
  if(!inner||inner.frame)return null
  const panel=frame.locator(inner.css)
  if(!await panel.isVisible())return null
  hosts.set(panel,{frame,outer,source})
  return {panel,selector:hit.css}
 }catch{return null}
 finally{await handle.dispose().catch(()=>{})}
}
async function parentPane(panel){
 const actual=await embedded.getParent(panel)
 if(actual)return actual
 const host=hosts.get(panel)
 if(!host)return null
 const {frame,outer,source}=host
 const handle=await outer.elementHandle({timeout:1000}).catch(()=>null)
 if(!handle)throw Error('detached')
 try{
  const url=frame.url()
  if(frame.isDetached()||await handle.contentFrame()!==frame||url!=='about:srcdoc'&&(!/^https?:/.test(url)||new URL(url).origin!==source))throw Error('detached')
  return outer
 }finally{await handle.dispose().catch(()=>{})}
}
module.exports={messageViewport,parentPane}
