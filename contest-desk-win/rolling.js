'use strict'
// Interactive discovery, scoped to the strip under the conversation tools.
// The wheel does not click anything. File access is guarded later, independently.
const delay=n=>new Promise(r=>setTimeout(r,n))
const paths=new WeakMap()
const surface=require('./surface.js')
function area(row,preferred){
 const doc=row.ownerDocument,W=innerWidth,H=innerHeight,r=row.getBoundingClientRect()
 const box=n=>n.getBoundingClientRect(),visible=n=>n.isConnected&&n.getClientRects().length&&!n.closest('[hidden],[inert],dialog,[role=dialog],[aria-modal=true],[role=menu]')&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))
 const path=n=>{
  const steps=[]
  for(;n&&n!==doc.documentElement;n=n.parentElement){
   let i=1
   for(let p=n.previousElementSibling;p;p=p.previousElementSibling)if(p.localName===n.localName)i++
   steps.unshift(n.localName+':nth-of-type('+i+')')
  }
  return 'html > '+steps.join(' > ')
 }
 const min=r.left+Math.max(35,Math.min(r.width*.56,.16*W))
 let edge=Math.min(r.right,r.left+W*.275)
 for(let p=row.parentElement;p&&p!==doc.body;p=p.parentElement){
  if(box(p).right>min&&/scroll|auto|hidden|clip/.test(getComputedStyle(p).overflowX))edge=Math.min(edge,box(p).right)
 }
 const bars=[],heads=[]
 // Some deployments have intermediate wrappers, sticky tools, an editor
 // elsewhere on the same surface or a loading mask. None has to contain a clock.
 for(const n of doc.querySelectorAll('header,div,span,li,a,label,b,button,section,[role=tab]')){
  const t=n.textContent
  if(!t||t.length>245)continue
  const s=t.replace(/[\s\u200b-\u200f]/g,'')
  const tab=/^(消息|文件|图片|语音|视频|音视频通话)$/.test(s)
  if(!tab&&!/与.{1,110}的聊天/.test(s))continue
  const q=box(n)
  if(q.top<0||q.top>H*.59||q.left<min-12||q.height<4||q.height>(tab?68:90)||q.width<6||!visible(n))continue
  if(tab&&q.width<175)bars.push({x:q.left,y:q.top,b:q.bottom,s})
  if(!tab)heads.push({x:q.left,y:q.top,b:q.bottom})
 }
 const bar=bars.filter(t=>t.s==='消息'&&bars.some(s=>s.s!=='消息'&&Math.abs(t.y-s.y)<17&&Math.abs(t.x-s.x)<390)).sort((a,b)=>a.y-b.y)[0]
 const head=heads.filter(h=>!bar||h.y<bar.b&&bar.y-h.b<180).sort((a,b)=>a.y-b.y||a.x-b.x)[0]
 const start=bar?.b||head?.b
 if(head)edge=Math.max(min,Math.min(edge,head.x))
 const room=W-edge
 const diag={W,H,left:Math.round(r.left),right:Math.round(edge),bar:Math.round(bar?.b||0),head:Math.round(head?.y||0),frames:doc.querySelectorAll('iframe').length}
 if(!start||room<156)return {diag}
 const pool=new Map(),stop='button,a[href],input,textarea,select,[role=button],[contenteditable=true],video,canvas,[role=dialog],[role=menu],iframe'
 const cols=[.944,.845,.675,.535,.39,.22,.09]
 for(const fx of cols)for(const fy of [.52,.68,.38,.79,.24]){
  const x=edge+room*fx,y=start+(H-start)*fy,hit=doc.elementFromPoint(x,y)
  if(!hit||hit.closest('[role=dialog],dialog,[aria-modal=true],[role=menu],nav'))continue
  for(let n=hit;n&&n!==doc.body&&n!==doc.documentElement&&!n.contains(row);n=n.parentElement){
   if(row.contains(n)||n.matches('a,img,button,textarea,input,video,canvas,iframe,form,nav,svg,[role=button],article,li,.bubble,.file-card,.msg-item,.message-item,[data-message-id],[data-msg-id],[contenteditable=true]'))continue
   const q=box(n)
   const w=Math.min(W,q.right)-Math.max(q.left,0),h=Math.min(H,q.bottom)-Math.max(q.top,start)
   if(q.left<min-8||q.left>edge+room*.32||q.right<edge+room*.60||q.top<start-160||q.top>start+(H-start)*.42||h<Math.max(115,(H-start)*.30)||w<room*.49||!visible(n))continue
   if(!pool.has(n)){
    const st=getComputedStyle(n),scroll=/auto|scroll|overlay/.test(st.overflowY),max=n.scrollHeight-n.clientHeight
    if(!scroll&&!(st.overflowY==='hidden'&&max>2)&&!(head&&bar&&q.top>=start-5&&q.bottom<=H+8&&w>room*.65))continue
    if(n.querySelector('input[type=password]')||[...n.querySelectorAll('textarea,[contenteditable=true]')].some(a=>visible(a)&&box(a).width>50&&box(a).height>20))continue
    const text=n.innerText||''
    if(/与.{1,110}的聊天/.test(text.slice(0,160).replace(/\s/g,'')))continue
    const ticks=(text.match(/\d{1,2}[-./月]\d{1,2}日?\s*\d{1,2}[:：]\d\d/g)||[]).length
    const art=!!n.querySelector('img,canvas,[data-msg-id],[data-message-id],[data-file-id],time')
    if(!ticks&&!art&&!scroll&&!max)continue
    const zoom=q.height/Math.max(1,n.offsetHeight)
    const score=(scroll?22:0)+(max>5?23:0)+(max>h*.36?8:0)+(ticks?12:0)+(art?2:0)+(q.top>=start-8?4:0)+(q.right>W-64?4:0)
    pool.set(n,{css:path(n),pts:[],cols:new Set(),score,x:q.left,y:q.top,w:Math.round(w),h:Math.round(h),max,top:n.scrollTop,zoom})
   }
   const c=pool.get(n);c.cols.add(fx)
   if(!hit.closest(stop)&&x>q.left+6&&x<q.right-15&&y>q.top+20&&y<q.bottom-7)c.pts.push([Math.round(x-q.left),Math.round(y-q.top)])
  }
 }
 const list=[...pool.values()].filter(a=>a.cols.size>=2&&a.pts.length)
 for(const c of list)c.score+=c.cols.size*2+Math.min(c.pts.length,18)*.45+(preferred===c.css?42:0)
 list.sort((a,b)=>b.score-a.score)
 diag.n=list.length
 const first=list[0]
 if(!first)return {diag}
 const {css,w,h,max,top,pts,zoom}=first
 const point=pts.find(([x])=>x<.97*w&&x>.69*w)||pts[0]
 return {diag,css,w,h,max,top,point,zoom,alternatives:list.slice(0,8).map(a=>({css:a.css,top:a.top,max:a.max}))}
}
function metrics(a){
 const {W,H,left,right,bar,head,frames,n}=a.diag
 return '窗口 '+W+'×'+H+'，客户栏 '+left+'–'+right+'，标题 '+head+'，消息栏 '+bar+'，滚动候选 '+(n||0)+'，内嵌 '+frames
}
async function route(b,row){
 if(!b.c?.simple||!b.scope?.date)return null
 if(b.survey&&!paths.has(b)){
  const fresh=await surface.discover(b,row,b.survey).catch(()=>null)
  if(fresh?.panel)return {...fresh,hit:{diag:b.survey}}
 }
 const hit=await row.evaluate(area,paths.get(b)||'',{timeout:1450}).catch(()=>null)
 if(!hit)return null
 if(!hit.css&&paths.has(b)){
  const css=paths.get(b)
  const valid=await row.evaluate((el,{css,diag})=>{
   const n=el.ownerDocument.querySelector(css)
   if(!n||!n.isConnected||n.contains(el)||el.contains(n)||n.closest('[inert],[hidden],nav,dialog,[role=dialog],form,input,textarea,[contenteditable=true]'))return false
   const r=n.getBoundingClientRect(),start=diag.bar||diag.head+40
   return !!(diag.bar||diag.head)&&r.width>(diag.W-diag.right)*.51&&r.left>=diag.right-84&&r.top>=start-90&&r.height>(diag.H-start)*.28&&n.scrollHeight-n.clientHeight>1
  },{css,diag:hit.diag},{timeout:900}).catch(()=>false)
  if(valid)hit.css=css
 }
 if(!hit.css)return {hit}
 const panel=b.root().locator(hit.css)
 if(await panel.count().catch(()=>0)!==1||!await panel.isVisible().catch(()=>false))return {hit}
 return {hit,panel,selector:hit.css}
}
// When detection produces no usable scroller, observe just the scroll event
// below the live toolbar. A wrapper with an atypical tag or a custom scroll
// handler can still identify itself by moving. Never click or read messages here.
async function physical(b,row,hit,log){
 const {W,H,right,bar,head}=hit.diag
 if(!bar&&!head||W-right<192)return null
 const box=await row.boundingBox({timeout:850}).catch(()=>null)
 if(!box)return null
 const probe=await row.evaluateHandle((el,{W,H,right,bar,head})=>{
  const doc=el.ownerDocument,r=el.getBoundingClientRect(),start=bar||head+40
  const bad='dialog,[role=dialog],[role=menu],nav,input,textarea,button,select,video,a[href],[contenteditable=true],[aria-modal=true]'
  for(const x of [.93,.82,.66,.51,.36])for(const y of [.59,.41,.74]){
   const X=right+(W-right)*x,Y=start+(H-start)*y,t=doc.elementFromPoint(X,Y)
   if(!t||t.closest(bad)||el.contains(t)||t.contains(el))continue
   const fr=t.closest('iframe')
   if(fr&&fr.getBoundingClientRect().width<(W-right)*.54)continue
   const state={x:X-r.x,y:Y-r.y}
   const observe=e=>{
    const n=e.target
    if(!n?.isConnected||n.nodeType!==1||n.contains(el)||el.contains(n)||n.closest(bad)||n===doc.body||n===doc.documentElement)return
    const q=n.getBoundingClientRect()
    if(q.width<(W-right)*.52||q.height<(H-start)*.29||q.left<right-84||q.top<start-90||q.right<right+(W-right)*.6||q.bottom<Y-3||q.top>Y+3||q.left>X+4||q.right<X-4)return
    if(!n.contains(doc.elementFromPoint(X,Y)))return
    const steps=[]
    for(let a=n;a&&a!==doc.documentElement;a=a.parentElement){
     let i=1
     for(let p=a.previousElementSibling;p;p=p.previousElementSibling)if(p.localName===a.localName)i++
     steps.unshift(a.localName+':nth-of-type('+i+')')
    }
    state.result={css:'html > '+steps.join(' > '),width:Math.round(q.width),height:Math.round(q.height)}
   }
   state.stop=()=>doc.removeEventListener('scroll',observe,true)
   doc.addEventListener('scroll',observe,{capture:true,passive:true})
   setTimeout(state.stop,1800)
   return state
  }
  return null
 },hit.diag).catch(()=>null)
 if(!probe)return null
 try{
  const p=await probe.evaluate(s=>s&&[s.x,s.y])
  if(!p)return null
  await b.gate()
  log('正在消息栏下方靠右试滚，等待滚动区域响应')
  await b.p.mouse.move(box.x+p[0],box.y+p[1])
  await b.p.mouse.wheel(0,-215)
  await delay(520)
  await b.gate()
  const out=await probe.evaluate(s=>s.result||null)
  if(out){
   log('已确认右侧滚动区域 '+out.width+'×'+out.height+'，正在复核聊天标题')
   paths.set(b,out.css)
  }else log('暂未检测到右侧滚动，正在核对内嵌消息区')
  return out
 }finally{
  await probe.evaluate(s=>s?.stop?.()).catch(()=>{})
  await probe.dispose().catch(()=>{})
 }
}
async function measure(b,row){
 if(!b.p?.mouse||!b.c?.simple||!b.scope?.date)return
 reset(b)
 const found=await route(b,row)
 if(!found)return
 const {hit,panel}=found
 const log=s=>b.log((b.label?b.label+' · ':'')+s)
 b.positionInfo=metrics(hit)
 b.geometry=surface.metadata(b,hit.diag)
 if(!panel||b.geometry.缩放!==100){
  if(await surface.start(b,row,hit.diag).catch(()=>false))return
  if(panel)b.survey=null
 }
 if(!panel){
  if(b.geometry?.大框?.[0]&&b.geometry.命中?.every(k=>k===2))return
  if(await physical(b,row,hit,log))return
  if(b.keepCurrent||!b.noLaneLogged){log('核对右侧位置。'+b.positionInfo);b.noLaneLogged=true}
  return
 }
 const box=await panel.boundingBox({timeout:1100}).catch(()=>null)
 if(!box)return
 const [x,y]=hit.point
 const where=await panel.evaluate((n,[x,y])=>{
  const r=n.getBoundingClientRect(),d=n.ownerDocument,t=d.elementFromPoint(r.left+x,r.top+y)
  if(!t||!n.contains(t)||t.closest('a[href],input,button,textarea,video,iframe,dialog,[role=dialog],[role=button],[contenteditable=true]'))return false
  return Math.abs(n.scrollTop)
 },hit.point).catch(()=>false)
 if(where===false)return physical(b,row,hit,log)
 await b.gate()
 const distance=Math.min(265,Math.max(80,Math.floor(hit.h*.34)))
 if(b.showWindow)await panel.evaluate(n=>{n.animate?.([{outline:'3px solid #136cee',outlineOffset:'-4px'},{outline:'3px solid #136cee',outlineOffset:'-4px'},{outline:'3px solid transparent',outlineOffset:'-4px'}],{duration:3300})}).catch(()=>{})
 log('正在右侧聊天区上翻，区域 '+hit.w+'×'+hit.h+'，等待记录加载')
 await b.p.mouse.move(box.x+x,box.y+y)
 await b.p.mouse.wheel(0,-distance)
 await delay(335);await b.gate()
 const changed=await row.evaluate((el,prior)=>{
  const out=[]
  for(const {css,top,max} of prior){
   const n=el.ownerDocument.querySelector(css)
   if(!n||!n.isConnected||n.contains(el)||!n.getClientRects().length)continue
   const delta=Math.round(top-n.scrollTop)
   if(Math.abs(delta)>1)out.push({css,delta,prev:max,now:n.scrollHeight-n.clientHeight})
  }
  return out
 },hit.alternatives,{timeout:1100}).catch(()=>[])
 const moved=changed.filter(k=>k.delta>0&&Math.abs(k.prev-k.now)<3).sort((a,b)=>b.delta-a.delta)[0]
 b.geometry.滚动距离=moved?.delta||0
 b.geometry.路径=1
 b.geometry.滚动区=[box.x,box.y,hit.w,hit.h,hit.max].map(Math.round)
 if(moved){
  paths.set(b,moved.css)
  log('滚动条已移动，向上 '+moved.delta+' 像素，正在核对左侧客户消息')
 }else{
  log(changed.length?'消息列表有变化，等待加载后重新核对':'已发送上翻操作，暂未测到移动，正在等记录加载')
  await delay(590)
 }
 b.positionInfo+='，右区 '+hit.w+'×'+hit.h+'，上翻 '+(moved?.delta||0)
}
function reset(b){paths.delete(b);b.positionInfo='';b.survey=null;b.geometry=null;b.mouseScale=null;b.frameLog=false}
function tracked(b){return paths.has(b)||!!b.survey}
module.exports={route,measure,reset,tracked}
