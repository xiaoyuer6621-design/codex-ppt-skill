'use strict'
// Read only the visible pane below the conversation toolbar. Never enumerate
// arbitrary frame documents or follow any link to locate a conversation.
const issued=new WeakMap()
const observed=new WeakSet(),versions=new WeakMap()
const timeout={timeout:950}
const innerFeed=require('./inner-feed.js')
function visibleFrames(row,options){
 const {inside,survey}=options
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
 if(!inside&&survey?.head&&survey?.bar&&survey.W===W&&survey.H===H&&Math.abs(edge-survey.right)<70){
  start=survey.bar
 }else if(!inside){
  const tabs=[]
  for(const n of d.querySelectorAll('button,span,li,label,a,b,em,div,section,[role=tab]')){
   const t=n.textContent
   if(!t||t.length>245)continue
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
  const vendor=h=>['zmwk.cn','xiaokefu.com.cn'].some(domain=>h===domain||h.endsWith('.'+domain))
  const wecom=h=>h==='work.weixin.qq.com'||h.endsWith('.work.weixin.qq.com')
  return f.hostname.endsWith('.'+p.hostname)||vendor(p.hostname)&&(vendor(f.hostname)||wecom(f.hostname))
 }catch{return false}
}
// A different HTTPS host can be bound locally by the user. Never grant
// permission from an iframe URL parameter, a path, or a document's contents.
function externalPair(frame,site){
 try{
  const child=new URL(frame.url()),owner=new URL(site),top=new URL(frame.page().url())
  const ordinary=u=>u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname.length<160&&
   /^[a-z0-9.-]+\.[a-z]{2,24}$/i.test(u.hostname)&&!/(?:^|\.)(?:internal|local|localhost|test)$/i.test(u.hostname)
  if(!ordinary(owner)||!ordinary(child)||!ordinary(top))return null
  if(/(?:^|[\/._-])(?:oauth|account|checkout|login|payment|sso|auth|captcha)(?:[\/._-]|$)/i.test(child.pathname))return null
  return {main:top.origin,owner:owner.origin,child:child.origin}
 }catch{return null}
}
// Playwright's CSS engine pierces open shadow trees. The same nth-of-type
// sequence may occur on both the feed and its first child. Reconstruct the
// exact local path in each DOM root and require one unambiguous result.
function locateLocal(nodes,path){
 const matching=[]
 for(const [idx,node] of nodes.entries()){
  let ref=node
  const actual=[]
  while(ref){
   const steps=[],scope=ref.getRootNode(),d=ref.ownerDocument
   for(let n=ref;n&&n!==d.documentElement;n=n.parentElement){
    let pos=1
    for(let prev=n.previousElementSibling;prev;prev=prev.previousElementSibling)if(prev.localName===n.localName)pos++
    steps.unshift(n.localName+':nth-of-type('+pos+')')
   }
   if(scope===d)steps.unshift('html')
   actual.unshift(steps.join(' > '))
   ref=scope.host
  }
  if(actual.length===path.length&&actual.every((step,i)=>step===path[i]))matching.push(idx)
 }
 return matching.length===1?matching[0]:-1
}
async function resolveFeed(frame,selectors){
 if(!selectors?.length)return null
 let target=frame
 for(let i=0;i<selectors.length;i++){
  const query=target.locator('css='+selectors[i])
  if(!i){
   if(await query.count()!==1)return null
   target=query
   continue
  }
  const index=await query.evaluateAll(locateLocal,selectors.slice(0,i+1))
  if(index<0)return null
  target=query.nth(index)
 }
 if(selectors.length>1&&await target.evaluateAll(locateLocal,selectors)!==0)return null
 return target
}
async function discover(b,root,item,site,chain,survey){
 const geometry=b.geometry||{},depth=chain.length+1
 const state=(code,source=0,num=1)=>{geometry.内页=[depth,num,source,code]}
 if(depth>3){state(19);return null}
 state(10,0,0)
 const paths=await item.evaluate(visibleFrames,{inside:!!chain.length,survey},timeout)
 if(paths.length!==1){state(11,0,paths.length);return null}
 state(12)
 const css=paths[0],host=root.locator(css)
 if(await host.count()!==1)return null
 const handle=await host.elementHandle(timeout)
 if(!handle)return null
 let frame
 try{
  frame=await handle.contentFrame()
  if(!site)site=await handle.evaluate(n=>n.ownerDocument.location.origin)
 }finally{await handle.dispose()}
 if(!frame||frame.isDetached())return null
 const original=frame.url(),page=frame.page()
 let source=1
 if(!firstParty(original,site)){
  const pair=externalPair(frame,site)
  if(!pair){state(13,4);return null}
  if(!b.frameAccess?.(pair)){state(13,3);return null}
  source=2
 }
 if(!observed.has(page)){
  observed.add(page)
  page.on('framenavigated',f=>versions.set(f,(versions.get(f)||0)+1))
 }
 const marker={host,frame,css,url:original,revision:versions.get(frame)||0}
 const next=[...chain,marker],body=frame.locator('body')
 state(14,source)
 const detail=await body.evaluate(innerFeed,null,{timeout:1800})
 if(frame.url()!==original||marker.revision!==(versions.get(frame)||0)){state(18,source);return null}
 geometry.内区=detail.stats
 if(detail.problem===6)return discover(b,frame,body,site,next,null)
 let selectors=detail.chain
 if(!selectors&&detail.problem===3){
  const basic=await body.evaluate(messageBody,null,timeout)
  selectors=basic?[basic]:null
 }
 if(!selectors){state(20+detail.problem,source);return null}
 state(15,source)
 const panel=await resolveFeed(frame,selectors)
 if(!panel||!await panel.isVisible())return null
 issued.set(panel,next)
 state(16,source)
 await getParent(panel)
 geometry.路径=4
 geometry.时间=detail.stats.slice(1,3)
 state(0,source)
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
async function findEmbedded(b,target,survey=b.survey){
 if(!target||!b?.root)return null
 return discover(b,b.root(),target,null,[],survey).catch(()=>null)
}
function problem(b){
 const code=b.geometry?.内页?.[3],source=b.geometry?.内页?.[2]
 if(!code)return ''
 if(code===13&&source===3)return '聊天区来自另一个网站。请在助手中核对来源，确认后试读当前客户'
 if(code===13)return '当前内页来源无法核对，未读取附件。请回到芝麻正式会话页'
 if(code===22||code===27)return '右侧内页有登录或编辑区域，请先回到显示聊天记录的页面'
 if(code===24)return '右侧内页还在加载或有弹窗遮挡，未读取附件'
 if(code===25)return '右侧内页有两个相近的滚动区域，未读取附件'
 if(code===11)return '未能确定唯一可见的聊天内页，请保持在“消息”页'
 if(code===23)return '已进入聊天内页，但没有找到可滚动的消息列表'
 return '聊天内页尚未加载完毕或发生变化，未读取附件'
}
module.exports={findEmbedded,getParent,problem,resolveFeed}
