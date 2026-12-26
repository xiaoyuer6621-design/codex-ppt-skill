'use strict'
// Search by the geometry of the conversation rather than the event target.
// Read only structural metadata at this stage; the caller separately verifies
// the selected customer, a matching heading and dates before opening any file.
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const embedded=require('./embedded.js')
function profile(row,g){
 const d=row.ownerDocument,W=innerWidth,H=innerHeight,edge=g.right,top=g.bar||g.head+38,room=W-edge
 const h=H-top,round=Math.round,rect=n=>n.getBoundingClientRect()
 const shown=n=>!!n?.isConnected&&n.getClientRects().length&&!n.closest('[inert],[hidden],dialog,[role=dialog],[aria-modal=true]')&&
  (!n.checkVisibility||n.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true}))
 const obscures=n=>{
  if(n.closest('dialog,[aria-modal=true],[role=dialog],.el-loading-mask,.ant-modal-mask,.loading-mask,[role=menu]'))return true
  const s=getComputedStyle(n)
  if(Number(s.opacity)<.1)return false
  const rgba=s.backgroundColor.match(/rgba\(.+,\s*([.\d]+)\s*\)/)
  return n.matches('iframe,object,canvas,video,img')||s.backgroundImage!=='none'||s.backgroundColor.startsWith('rgb(')||rgba&&+rgba[1]>.75
 }
 const describe=n=>!n?0:n.matches('iframe')?2:n.shadowRoot?3:n.matches('canvas')?4:
   n.closest('dialog,[role=dialog],.el-loading-mask,.loading-mask,[aria-modal=true]')?5:
   n.matches('input,button,textarea,video,a[href],select')?6:n.matches('body,html')?7:1
 const result={命中:[.9,.55,.18].map(x=>describe(d.elementFromPoint(edge+room*x,top+h*.56))),大框:[0,0,0],遮挡:0,时间:[0,0],滚动区:[0,0,0,0,0]}
 const roots=[d],list=[]
 if(!g.bar&&!g.head||room<170)return {result}
 const path=n=>{
  const chain=[]
  for(let x=n;x;){
   const seq=[]
   const scope=x.getRootNode()
   while(x&&x!==d.documentElement){
    let idx=1
    for(let s=x.previousElementSibling;s;s=s.previousElementSibling)if(s.localName===x.localName)idx++
    if(!/^[a-z][a-z0-9_-]*$/i.test(x.localName))return null
    seq.unshift(x.localName+':nth-of-type('+idx+')')
    x=x.parentElement
   }
   chain.unshift((scope===d?'html > ':'')+seq.join(' > '))
   x=scope.host
  }
  return chain
 }
 // Confirm that the viewport isn't behind a different, opaque window.
 function check(n,x,y){
  for(let node=n;node;){
   const scope=node.getRootNode()
   const stack=scope.elementsFromPoint?.(x,y)||[]
   let found=false
   for(const t of stack){
    if(t===node||node.contains(t)){found=true;break}
    if(t.contains(node)){found=true;break}
    if(obscures(t))return -1
   }
   if(scope===d)return found?1:0
   node=scope.host
  }
  return 0
 }
 for(let i=0;i<roots.length&&i<96;i++){
  const scope=roots[i]
  for(const n of scope.querySelectorAll('*')){
   if(n.shadowRoot&&roots.length<96)roots.push(n.shadowRoot)
   if(n.clientHeight<70||n.clientWidth<115)continue
   const r=rect(n),x=Math.max(0,r.left),y=Math.max(top,r.top),w=Math.min(W,r.right)-x,height=Math.min(H,r.bottom)-y
   if(n.matches('iframe')){
    if(w>room*.43&&height>h*.25&&x>=edge-72&&shown(n)){
     const f=result.大框
     f[0]++
     if(f[1]*f[2]<w*height){f[1]=round(w);f[2]=round(height)}
    }
    continue
   }
   if(x<edge-80||x>edge+room*.34||r.top<top-136||r.top>top+.39*h||w<room*.49||height<h*.31||r.right<edge+room*.66)continue
   if(n.contains(row)||row.contains(n)||!shown(n)||n.closest('[contenteditable=true],form,nav,footer,[role=menu],dialog,[role=dialog],.file-card,.attachment,blockquote,.quote'))continue
   if(n.matches('body,html,a,img,canvas,svg,video,button,select,textarea,input,object,[data-message-id],[data-msg-id],.msg-item,.message-item,.bubble'))continue
   const style=getComputedStyle(n),max=n.scrollHeight-n.clientHeight,native=/scroll|auto|overlay/.test(style.overflowY),clipped=style.overflowY==='hidden'&&max>2
   if(!native&&!clipped&&r.bottom>H+16)continue
   if([...n.querySelectorAll('input[type=password],textarea,[contenteditable=true]')].some(el=>shown(el)&&rect(el).width>30&&rect(el).height>16))continue
   const text=(n.innerText||'').slice(0,72000)
   const stamps=(text.match(/(?:\d{2,4}[-./年]\d{1,2}[-./月]\d{1,2}日?|今天|昨天)\s*(?:上午|下午)?\s*\d{1,2}[:：]\d\d/g)||[]).length
   const rows=n.querySelectorAll('time,[data-message-id],[data-msg-id],.message-item,.msg-item,.incoming,.outgoing,[data-message-time]')
   let red=0
   for(const t of n.querySelectorAll('time,span,strong,b,font,em,div')){
    if(t.childElementCount||t.textContent.length>62||!/[0-9][:：][0-9]/.test(t.textContent))continue
    const rgb=getComputedStyle(t).color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
    if(rgb&&+rgb[1]>142&&+rgb[1]-rgb[2]>50&&+rgb[1]-rgb[3]>50)red++
    if(red>40)break
   }
   const media=n.querySelectorAll('img,canvas,[data-file-id],.file-card').length
   const ownsHeader=/与.{1,100}?的聊天/.test(text.slice(0,155).replace(/\s/g,''))
   if(ownsHeader&&(!native||!g.head||!g.bar||r.top>g.bar))continue
   if(!native&&!clipped&&!stamps&&!red&&rows.length<2)continue
   if(!stamps&&!rows.length&&!red&&!media&&!(native&&max>1&&g.head&&g.bar))continue
   if(!stamps&&!red&&!rows.length&&n.querySelector('iframe')&&(!native||max<2))continue
   let front=0,blocked=0
   for(const [u,v] of [[.14,.27],[.45,.39],[.79,.52],[.35,.79],[.87,.76]]){
    const a=check(n,x+w*u,y+height*v)
    if(a>0)front++
    if(a<0)blocked++
   }
   if(blocked>=3||(!front&&blocked)){result.遮挡++;continue}
   const chain=path(n)
   if(!chain)continue
   const score=(stamps?36:0)+Math.min(stamps,10)+(red?11:0)+Math.min(6,rows.length)+
      (native?24:clipped?7:0)+(max>4&&(native||clipped)?18:0)+(max>height*.5?4:0)+
      (h*.67<height?8:0)+(ownsHeader?-12:0)+front*1.5-Math.min(10,Math.abs(r.top-top)*.08)
   list.push({chain,score,stamps,red,bounds:[x,y,w,height,Math.max(0,max)].map(round)})
  }
 }
 list.sort((a,b)=>b.score-a.score)
 const best=list[0]
 if(best){
  result.时间=[best.stamps,best.red];result.滚动区=best.bounds
  result.路径=best.chain.length>1?3:2
 }
 return {result,chain:best?.chain}
}
function metadata(b,g){
 const v=b.p?.viewportSize?.()||{width:g.W,height:g.H}
 return {窗口:[g.W,g.H],客户栏:[g.left,g.right],标题:g.head,消息栏:g.bar,滚动候选:g.n||0,内嵌:g.frames,页面:[v.width,v.height],缩放:Math.round(100*v.width/g.W),路径:0,滚动距离:0}
}
async function locate(b,chain){
 let panel=b.root()
 for(const [i,part] of chain.entries()){
  let next=panel.locator('css='+part)
  const n=await next.count()
  if(!n)return null
  if(n>1){
   const index=await next.evaluateAll((els,query)=>{
    const ok=els.map((el,i)=>[el,i]).filter(([el])=>el.getRootNode().querySelector(query)===el)
    return ok.length===1?ok[0][1]:-1
   },part)
   if(index<0)return null
   next=next.nth(index)
  }
  panel=next
 }
 return await panel.isVisible()?panel:null
}
async function discover(b,row,g){
 if(!g||!g.bar&&!g.head)return null
 const obj=await row.evaluate(profile,g,{timeout:2000}).catch(()=>null)
 if(!obj)return null
 b.geometry={...metadata(b,g),滚动距离:b.geometry?.滚动距离||0,...obj.result}
 const main=async()=>{
  const panel=obj.chain&&await locate(b,obj.chain)
  if(panel)return {panel,selector:obj.chain[0]}
 }
 if(obj.chain&&obj.result.时间[0]&&!obj.result.命中.every(k=>k===2))return main()
 if(obj.result.大框[0]){
  const child=await embedded.findEmbedded(b,row,g).catch(()=>null)
  if(child){
   b.geometry.路径=4
   b.geometry.滚动区=await child.panel.evaluate(n=>{
    const r=n.getBoundingClientRect()
    return [r.x,r.y,r.width,r.height,n.scrollHeight-n.clientHeight].map(Math.round)
   })
   return child
  }
  if(obj.result.命中.every(k=>k===2))return null
 }
 return main()
}
function report(b){
 if(b.geometry)b.onGeometry?.(b.geometry)
}
// Mouse coordinates and DOM coordinates differ when the browser has a
// per-site zoom. Check hover in the real document before wheeling. This
// installs no persistent hooks and receives only events in the chosen panel.
async function wheel(b,panel,delta){
 if(!b.p?.mouse||!panel?.boundingBox||!delta)return false
 const bounds=await panel.boundingBox({timeout:1100}).catch(()=>null)
 if(!bounds)return false
 const ticket=await panel.evaluateHandle(el=>{
  const d=el.ownerDocument,root=el.getRootNode(),r=el.getBoundingClientRect()
  const live={hits:0}
  const handler=e=>{
   if(!e.isTrusted||!e.composedPath().includes(el)||e.target.closest?.('input,select,textarea,video,iframe,dialog,button,a[href],[role=dialog],[contenteditable=true]'))return
   live.hits++
  }
  root.addEventListener('mousemove',handler,true)
  live.stop=()=>root.removeEventListener('mousemove',handler,true)
  setTimeout(live.stop,2000)
  const a=Math.max(0,r.left),t=Math.max(0,r.top),h=Math.min(innerHeight,r.bottom)-t,w=Math.min(innerWidth,r.right)-a
  live.points=[[.93,.54],[.63,.61],[.35,.37]].map(([x,y])=>[a+w*x-r.left,t+h*y-r.top])
  return live
 },undefined,{timeout:1000}).catch(()=>null)
 if(!ticket)return false
 try{
  const points=await ticket.evaluate(h=>h.points)
  const v=b.p.viewportSize?.()
  let scale=b.geometry?.缩放/100
  if(!Number.isFinite(scale)||scale<.4||scale>2.5)scale=1
  const scales=[...new Set([b.mouseScale||scale,1,scale])]
  for(const [x,y] of points)for(const factor of scales){
   const X=(bounds.x+x)*factor,Y=(bounds.y+y)*factor
   if(X<1||Y<1||v&&(X>v.width*2.5||Y>v.height*2.5))continue
   await ticket.evaluate(h=>{h.hits=0})
   await b.p.mouse.move(X-2,Y)
   await b.p.mouse.move(X,Y)
   if(!await ticket.evaluate(h=>h.hits>0))continue
   await b.gate()
   await b.p.mouse.wheel(0,delta)
   b.mouseScale=factor
   return true
  }
  return false
 }finally{
  await ticket.evaluate(h=>h.stop()).catch(()=>{})
  await ticket.dispose().catch(()=>{})
 }
}
async function start(b,row,g){
 b.survey=g
 const found=await discover(b,row,g)
 if(!found?.panel)return false
 const panel=found.panel
 if(b.geometry.路径===4&&!b.frameLog){
  b.frameLog=true
  b.log('已进入右侧聊天内页，开始检查内部滚动条')
 }
 const info=await panel.evaluate(n=>({max:n.scrollHeight-n.clientHeight,top:n.scrollTop,h:n.clientHeight,reverse:getComputedStyle(n).flexDirection==='column-reverse'}),undefined,{timeout:1100})
 const log=m=>b.log((b.label?b.label+' · ':'')+m)
 log('已定位右侧'+(b.geometry.路径===4?'内嵌':'')+'消息区，正在上翻并等待加载')
 if(b.showWindow)await panel.evaluate(n=>{n.animate?.([{outline:'3px solid #156cec',outlineOffset:'-4px'},{outline:'3px solid #156cec',outlineOffset:'-4px'},{outline:'3px solid transparent',outlineOffset:'-4px'}],{duration:3500})}).catch(()=>{})
 const step=Math.min(300,Math.max(75,Math.floor(info.h*.35)))
 const sent=await wheel(b,panel,-step).catch(()=>false)
 await b.gate()
 if(sent)await delay(345)
 const movement=()=>panel.evaluate(n=>({top:n.scrollTop,max:n.scrollHeight-n.clientHeight}),undefined,{timeout:1100}).catch(()=>null)
 let after=await movement()
 if(after&&Math.abs(after.top-info.top)<1&&info.max>2&&after.max===info.max){
  await b.gate()
  await panel.evaluate((n,{step,info})=>{
   if(!n.isConnected||n.scrollTop!==info.top||n.scrollHeight-n.clientHeight!==info.max)return
   n.scrollTop=Math.max(info.reverse?-info.max:0,info.top-step)
  },{step,info},{timeout:1000})
  await delay(340);after=await movement()
 }
 const pixels=after?.max===info.max?Math.max(0,Math.round(info.top-after.top)):0
 b.geometry.滚动距离=pixels
 log(pixels?'已确认上翻 '+pixels+' 像素，继续核对消息日期':'等待右侧消息显示，重新核对滚动位置')
 b.positionInfo='消息区 '+b.geometry.滚动区.slice(2,4).join('×')+'，上翻 '+pixels+' 像素'
 return true
}
module.exports={discover,start,report,metadata,wheel}
