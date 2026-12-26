'use strict'
// Read only the visible pane below the conversation toolbar. Never enumerate
// arbitrary frame documents or follow any link to locate a conversation.
const issued=new WeakMap()
const observed=new WeakSet(),versions=new WeakMap()
const timeout={timeout:950}
function visibleFrames(row,inside){
 const d=row.ownerDocument,w=d.defaultView,W=w.innerWidth,H=w.innerHeight
 const frames=d.querySelectorAll('iframe')
 if(!frames.length)return []
 const rect=n=>n.getBoundingClientRect()
 const live=n=>n.isConnected&&n.getClientRects().length&&!n.closest('[hidden],[inert],[aria-hidden=true],[aria-modal=true],dialog,[role=dialog],[role=menu],nav,.attachment,.bubble,.file-card,blockquote')&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))
 const r=rect(row),edge=inside?0:Math.min(r.right,r.left+.28*W),room=W-edge
 if(room<160)return []
 // Quickly eliminate resize listeners, thumbnails and narrow sidebars.
 const region=[...frames].filter(n=>{
  const q=rect(n)
  return q.left>=edge-60&&q.left<=edge+room*.3&&Math.min(q.right,W)-Math.max(q.left,0)>=room*.55&&
   Math.min(q.bottom,H)-Math.max(q.top,0)>=Math.max(H*.23,110)&&live(n)&&!n.closest('a,button,[role=button],form')&&
   !/(?:^|[\W_])(?:advert|advertisement|ads?|track(?:er|ing)?|analytics|captcha|widget|video|payment|login|oauth)(?:[\W_]|$)/i.test([n.title,n.name,n.className,n.id].join(' '))
 })
 if(!region.length)return []
 let start=0
 if(!inside){
  const tabs=[]
  for(const n of d.querySelectorAll('button,span,li,label,a,b,em,div,[role=tab]')){
   const t=n.textContent
   if(!t||t.length>16)continue
   const s=t.replace(/[\s\u200b-\u200f]/g,'')
   if(!/^(消息|文件|图片|语音|视频|音视频通话)$/.test(s))continue
   const q=rect(n)
   if(q.left>=edge-45&&q.width>4&&q.width<=185&&q.height<=66&&q.top>=0&&q.bottom<H*.61&&live(n))tabs.push({x:q.left,y:q.top,b:q.bottom,s})
  }
  const bar=tabs.filter(t=>t.s==='消息'&&tabs.some(a=>a.s!==t.s&&Math.abs(a.x-t.x)<400&&Math.abs(a.y-t.y)<19)).sort((a,b)=>a.y-b.y)[0]
  if(!bar)return []
  start=bar.b
 }
 const paths=[]
 for(const n of region){
  if(!inside&&(row.contains(n)||n.contains(row)))continue
  const q=rect(n),top=Math.max(q.top,0),h=Math.min(q.bottom,H)-top,left=Math.max(0,q.left),width=Math.min(W,q.right)-left
  if(q.top<start-(inside?55:22)||q.top>start+(H-start)*.38||h<(H-start)*.40)continue
  let hits=0
  for(const x of [.17,.52,.81])for(const y of [.19,.47,.77]){
   if(d.elementFromPoint(left+x*width,top+y*h)===n)hits++
  }
  if(hits<5)continue
  const parts=[]
  for(let a=n;a&&a!==d.documentElement;a=a.parentElement){
   let k=1
   for(let p=a.previousElementSibling;p;p=p.previousElementSibling)if(p.localName===a.localName)k++
   parts.unshift(a.localName+':nth-of-type('+k+')')
  }
  paths.push('html > '+parts.join(' > '))
 }
 return paths
}
function messageBody(body){
 const d=body.ownerDocument,w=d.defaultView,W=w.innerWidth,H=w.innerHeight
 const scroll=d.scrollingElement
 if(W<150||H<96||d.querySelector('input[type=password]'))return null
 const rows='.msg-item,.message-item,.chat-item,.chat-message,.message-row,[data-message-id],[data-msg-id],[data-msgid],.message-left,.message-right,.incoming,.received,.outgoing,.from-staff,.from-customer,[data-sender],[data-direction]'
 const avoid='[hidden],[aria-hidden=true],[inert],[contenteditable=true],form,nav,dialog,button,[role=dialog],[role=menu],[aria-modal=true],.file-card,.attachment,.quote,blockquote,.bubble,[class*="avatar" i],a,footer,script,style,iframe'
 const pool=new Map()
 for(const x of [.10,.28,.58,.79,.94])for(const y of [.13,.4,.68,.9]){
  for(let n=d.elementFromPoint(x*W,y*H);n;n=n.parentElement){
   if(n===d.documentElement&&n!==scroll||n.closest(avoid)||n.matches(rows))continue
   const q=n.getBoundingClientRect(),page=n===scroll
   if(!page&&(n.clientWidth<W*.5||n.clientHeight<Math.max(94,H*.26)||q.left>W*.31||q.top>H*.42||
       Math.min(H,q.bottom)-Math.max(0,q.top)<H*.24||n===body&&q.height>H+8))continue
   const style=w.getComputedStyle(n)
   const travel=n.scrollHeight-n.clientHeight,moving=page||/scroll|auto|overlay/.test(style.overflowY)||style.overflowY==='hidden'&&travel>1
   if(!moving&&q.bottom>H+8)continue
   if(!pool.has(n))pool.set(n,{hits:0,score:(moving?15:0)+(moving&&travel>3?36:0)+(page?-8:0)})
   pool.get(n).hits++
  }
 }
 let best,score=-1
 for(const [n,m] of pool){
  if(m.hits<4||n.querySelector('[contenteditable=true],form input:not([type=hidden])'))continue
  const date=/(?:^|[^\d])(?:(?:20)?\d{2}[-./年]\d{1,2}[-./月]\d{1,2}日?|今天|昨天|前天)\s*(?:上午|下午)?\s*\d{1,2}[:：]\d{2}/
  let marked=0,sides=0
  const positions=new Set()
  for(const a of n.querySelectorAll('span,time,b,em,font,small,label,div,header,[data-send-time],[data-message-time],[data-msg-time]')){
   if(a.childElementCount>4||a.closest(avoid)||!a.getClientRects().length)continue
   const t=(a.textContent||'').trim()
   const meta=a.getAttribute('datetime')||a.getAttribute('data-send-time')||a.getAttribute('data-message-time')||a.getAttribute('data-msg-time')||''
   if(!(date.test(meta.replace('T',' '))||/^\d{10}(?:\d{3})?$/.test(meta)||t.length<151&&date.test(t)))continue
   const r=a.getBoundingClientRect()
   if(r.height>65||r.height<4||r.width<4||a.checkVisibility&&!a.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
   const y=Math.round(r.top/8)
   const row=a.closest(rows)
   if(row&&n.contains(row))marked++
   if(!positions.has(y)){
    positions.add(y)
    // Prefer sender lines with the clock and a separate bubble, not dates in body text.
    if(row||a.matches('time')||/(time|sender|date|meta|head)/i.test(a.className||'')||
       r.width<W*.49&&a.parentElement?.childElementCount>=2&&(r.left<W*.41||r.right>W*.6))sides++
   }
   if(positions.size>6&&sides>1)break
  }
  const messages=n.querySelectorAll(rows).length
  const graphical=n.querySelector('canvas,[data-filename],.file-card,img[data-original]')
  if(!marked&&!(positions.size&&messages)&&!(positions.size>=2&&sides>=1)&&!(messages>=2&&graphical))continue
  const s=m.score+m.hits+Math.min(10,positions.size)
  if(s>score){score=s;best=n}
 }
 if(!best)return null
 if(best===d.documentElement)return 'html'
 const parts=[]
 for(let a=best;a&&a!==d.documentElement;a=a.parentElement){
  let i=1
  for(let p=a.previousElementSibling;p;p=p.previousElementSibling)if(p.localName===a.localName)i++
  parts.unshift(a.localName+':nth-of-type('+i+')')
 }
 return 'html > '+parts.join(' > ')
}
function firstParty(url,site){
 if(url==='about:srcdoc'||url==='about:blank')return true
 try{
  const f=new URL(url)
  if(f.username||f.password)return false
  if(f.protocol==='blob:')return f.origin===site
  if(!/^https?:$/.test(f.protocol)||site==='null')return false
  if(f.origin===site)return true
  const p=new URL(site)
  if(f.protocol!=='https:'||p.protocol!=='https:'||p.port!==f.port)return false
  // No general eTLD guessing. Accept a direct child of the current site,
  // or sibling application hosts of the vendor's known parent domain.
  const family=h=>h==='zmwk.cn'||h.endsWith('.zmwk.cn')
  return f.hostname.endsWith('.'+p.hostname)||family(f.hostname)&&family(p.hostname)
 }catch{return false}
}
async function discover(root,item,site,chain){
 if(chain.length>=3)return null
 const paths=await item.evaluate(visibleFrames,chain.length>0,timeout)
 if(paths.length!==1)return null
 const css=paths[0],host=root.locator(css)
 if(await host.count()!==1)return null
 const handle=await host.elementHandle(timeout)
 if(!handle)return null
 let frame
 try{
  frame=await handle.contentFrame()
  if(!site)site=await handle.evaluate(n=>n.ownerDocument.location.origin)
 }finally{await handle.dispose()}
 if(!frame||frame.isDetached()||!firstParty(frame.url(),site))return null
 const page=frame.page()
 if(!observed.has(page)){
  observed.add(page)
  page.on('framenavigated',f=>versions.set(f,(versions.get(f)||0)+1))
 }
 const marker={host,frame,css,url:frame.url(),revision:versions.get(frame)||0}
 const next=[...chain,marker],body=frame.locator('body')
 const selector=await body.evaluate(messageBody,null,timeout)
 if(!selector)return discover(frame,body,site,next)
 const panel=frame.locator(selector)
 if(await panel.count()!==1||!await panel.isVisible())return null
 issued.set(panel,next)
 await getParent(panel)
 return {panel,selector:next[0].css}
}
async function getParent(panel){
 const links=issued.get(panel)
 if(!links)return null
 for(const {frame,host,url,revision} of links){
  if(frame.isDetached()||frame.url()!==url||(versions.get(frame)||0)!==revision)throw Error('detached')
  const handle=await host.elementHandle(timeout).catch(()=>null)
  if(!handle)throw Error('detached')
  try{
   if(await handle.contentFrame()!==frame||!await handle.evaluate(n=>{
    if(!n.isConnected||!n.getClientRects().length||n.closest('[hidden],[inert],[aria-hidden=true],dialog,[role=dialog]'))return false
    const d=n.ownerDocument,w=d.defaultView,r=n.getBoundingClientRect()
    if(n.checkVisibility&&!n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return false
    const x=Math.max(0,r.left),y=Math.max(0,r.top),width=Math.min(r.right,w.innerWidth)-x,height=Math.min(r.bottom,w.innerHeight)-y
    return width>155&&height>92&&[.25,.5,.75].filter(f=>d.elementFromPoint(x+width*f,y+height*.44)===n).length>=2
   }))throw Error('detached')
  }finally{await handle.dispose().catch(()=>{})}
 }
 return links[0].host
}
async function findEmbedded(b,target){
 if(!target||!b?.root)return null
 return discover(b.root(),target,null,[]).catch(()=>null)
}
module.exports={findEmbedded,getParent}
