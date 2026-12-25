'use strict'
// Locate the visible right conversation using the selected middle row, never a fixed pixel on the screen.
function rightSide(row,oldPath){
 const rect=n=>n.getBoundingClientRect()
 const r=rect(row)
 const pinned=typeof oldPath==='object'&&oldPath?.pin
 const timePin=typeof oldPath==='object'&&oldPath?.timePin
 const preferTimed=typeof oldPath==='object'&&oldPath?.preferTimed
 if(typeof oldPath==='object')oldPath=oldPath?.key
 // A mounted but transparent previous conversation still has a bounding box.
 const visible=n=>{
  if(!n?.isConnected||!n.getClientRects().length||n.closest('[hidden]'))return false
  if(n.checkVisibility&&!n.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true}))return false
  for(let p=n;p;p=p.parentElement){
   const st=getComputedStyle(p)
   if(st.display==='none'||st.visibility==='hidden'||Number(st.opacity)<.1)return false
  }
  return true
 }
 const doc=row.ownerDocument
 const width=doc.defaultView?.innerWidth||doc.documentElement.clientWidth||doc.body.clientWidth
 const height=doc.defaultView?.innerHeight||doc.documentElement.clientHeight||doc.body.clientHeight
 // A selected row can extend behind a neighbouring pane, e.g. a clipped nickname.
 let right=r.right
 for(let p=row.parentElement;p&&p!==doc.body;p=p.parentElement){
  const q=rect(p)
  if(q.width>=90&&q.right>r.left+65&&/auto|scroll|hidden|clip|overlay/.test(getComputedStyle(p).overflowX))right=Math.min(right,q.right)
 }
 let cut=Math.min(right-24,r.left+width*.29)
 const minLeft=Math.max(0,r.left+Math.min(70,r.width*.32))

 function foreground(n,q){
  const x=Math.max(q.left,0),y=Math.max(q.top,0)
  const w=Math.min(q.right,width)-x,h=Math.min(q.bottom,height)-y
  if(w<64||h<32)return 0
  let seen=0
  for(const [sx,sy] of [[.18,.18],[.79,.19],[.5,.47],[.18,.8],[.79,.78]]){
   const t=doc.elementFromPoint(x+w*sx,y+h*sy)
   if(t&&n.contains(t))seen++
  }
  return seen
 }
 const path=e=>{
  const steps=[]
  for(;e&&e!==doc.documentElement;e=e.parentElement){
   let n=1
   for(let a=e.previousElementSibling;a;a=a.previousElementSibling)if(a.localName===e.localName)n++
   steps.unshift(e.localName+':nth-of-type('+n+')')
  }
  return 'html > '+steps.join(' > ')
 }
 const items=[],checked=new Set()
 let old
 try{if(oldPath)old=doc.querySelector(oldPath)}catch{}
 let top=0
 const tabs=[]
 for(const t of doc.querySelectorAll('span,div,a,button,li,label,b')){
  if(t.childElementCount>1)continue
  const s=(t.textContent||'').trim()
  if(!/^(消息|图片|语音|文件|视频|音视频通话)$/.test(s)||!visible(t))continue
  const q=rect(t)
  if(q.left>=minLeft&&q.width<150&&q.height<68&&q.top>=0&&q.top<height*.65)tabs.push({s,q})
 }
 const bar=tabs.find(t=>t.s==='消息'&&tabs.some(u=>u.s!=='消息'&&Math.abs(u.q.top-t.q.top)<18))
 if(bar){top=bar.q.top;cut=Math.max(minLeft,Math.min(cut,bar.q.left-100))}
 // A visible conversation header gives an independent column boundary, even if
 // the middle row has a misleading scrollWidth or the outer page is zoomed.
 for(const el of doc.querySelectorAll('header,div,section,span,h3,h4')){
  if(el.childElementCount>18||el.contains(row)||el.closest('nav,footer')||!visible(el))continue
  const q=rect(el)
  if(q.left<minLeft||q.height>98||q.top<0||q.top>(bar?top+10:height*.40))continue
  const label=el.innerText||''
  if(label.length<=260&&/与.{1,110}的聊天/.test(label.replace(/\s/g,'')))cut=Math.max(minLeft,Math.min(cut,q.left-50))
 }

 const messagePart='[data-message-id],[data-msg-id],[data-msgid],[data-messageid],.msg-item,.message-item,.chat-item,.message-bubble,.msg-bubble,.file-card,.file-message,.bubble'
 // Find the *painted* sender/time lines, independently of the previous CSS
 // path. A generic wrapper can include a fixed header, download history and
 // several cached conversations. Count evidence at its actual text position.
 const stamps=new Map()
 if(doc.createTreeWalker&&doc.createRange){
  const skip='nav,header,footer,button,script,style,form,textarea,a,menu,[role=toolbar],[role=menu],[role=dialog],[aria-hidden=true],.file-card,.attachment,.quote,.avatar,.customer-list,.staff-list'
  const full=/(?:^|\D)(?:(?:(?:20)?\d{2}[-./年])?\d{1,2}[-./月]\d{1,2}日?|今天|昨天|前天)\s*(?:上午|下午)?\s*\d{1,2}:\d{2}/
  const clock=/\d{1,2}:\d{2}/
  const tools=/导出聊天|下载中心|最新置顶|截止|报送|提交时间|更新时间|服务时间/
  const walk=doc.createTreeWalker(doc.body,4)
  const pos=doc.createRange()
  const found=new Set()
  function mark(el,txt){
   if(found.has(el)||el.closest(skip)||!visible(el))return
   if(txt)pos.selectNodeContents(txt)
   const b=txt?pos.getBoundingClientRect():rect(el)
   if(b.left<minLeft||b.right>width+24||b.width<1||b.height<1||b.bottom<=top||b.top>=height)return
   // Text nodes in a covered scroller still have rectangles, even outside
   // that scroller. The document body behind them is not evidence of visibility.
   const x=(b.left+b.right)/2,y=(b.top+b.bottom)/2
   if(y<=top||y>=height||x<minLeft||x>=width)return
   for(let p=el.parentElement;p&&p!==doc.body;p=p.parentElement){
    const st=getComputedStyle(p),r=rect(p)
    if(st.overflowY!=='visible'&&(y<r.top||y>=r.bottom))return
    if(st.overflowX!=='visible'&&(x<r.left||x>=r.right))return
   }
   const t=doc.elementFromPoint(x,y)
   if(!t||!el.contains(t))return
   found.add(el)
   for(let p=el;p&&p!==doc.body&&!p.contains(row);p=p.parentElement)stamps.set(p,(stamps.get(p)||0)+1)
  }
  for(let t;(t=walk.nextNode());){
   if(t.length>200)continue
   const s=t.data.normalize('NFKC').trim(),el=t.parentElement
   if(!el||!clock.test(s)||tools.test(s))continue
   if(full.test(s)){mark(el,t);continue}
   if(s.length>24)continue
   const line=el.parentElement?.textContent||''
   if(line.length<=150&&!tools.test(line)&&full.test(line))mark(el,t)
  }
  for(const el of doc.querySelectorAll('time[datetime],[data-send-time],[data-message-time],[data-msg-time],[data-timestamp]')){
   const raw=el.getAttribute('datetime')||el.dataset?.sendTime||el.dataset?.messageTime||el.dataset?.msgTime||el.dataset?.timestamp||''
   if((/^\d{10}(?:\d{3})?$/.test(raw)||full.test(raw.replace('T',' ')))&&!tools.test((el.textContent||'').slice(0,120)))mark(el)
  }
 }
 const check=n=>{
   if(!n||checked.has(n)||!visible(n))return
   checked.add(n)
   if(n===doc.scrollingElement||n.contains(row)||row.contains(n)||n.matches('body,html,nav,header,footer,script,style,aside,button,input,img,video,a,textarea,iframe,[contenteditable=true]'))return
   if(n.closest('nav,[role=navigation],[role=menu],.customer-list,.staff-list,.employee-list,.client-list,dialog,[aria-modal=true],[role=dialog]'))return
   const q=rect(n)
   if(q.left<Math.min(cut,minLeft+70)||q.width<Math.min(190,(width-cut)*.46)||q.height<46||q.top<top-15||q.top>=height-22||q.bottom<top+38||q.left>=width-65||q.right<Math.max(minLeft,width*.55))return
   if(n.querySelector('textarea,input[type=password],[contenteditable=true]'))return
   const st=getComputedStyle(n),scroll=/auto|scroll|overlay/.test(st.overflowY)
   const range=Math.max(0,n.scrollHeight-n.clientHeight)
   const overflow=range>2
   const clipped=st.overflowY==='hidden'&&overflow
   const cls=String(n.className)
   const semantic=/chat|message|msg|session|history|record|dialog|scroll|talk/i.test(cls)
   const large=q.width>=(width-cut)*.53&&q.height>=(height-top)*.34&&q.bottom<=height+24
   if(!scroll&&!clipped&&n!==old&&!large&&(!semantic||q.bottom>height+10))return
   if(/search|popover|tooltip|sidebar|left-list|customer-list|modal-mask/i.test(cls))return
   const front=foreground(n,q)
   const body=n.innerText||''
   const times=(body.match(/\d{1,2}:\d{2}/g)||[]).length
   const pics=[...n.querySelectorAll('img,canvas,a[download]')].some(el=>rect(el).width>56&&!el.closest('[class*="avatar" i]')&&visible(el))
   const msg=!!n.querySelector('[data-message-id],[data-msg-id],[class*="bubble" i]')||/\.(?:docx?|pdf|xlsx?|pptx?|zip)(?:\s|$)/i.test(body)
   if(!scroll&&!clipped&&n!==old&&!times&&!pics&&!msg)return
   if(q.height<95&&!times&&!msg&&!pics&&n!==old)return
   if(!front&&!times&&!pics&&!msg)return
   const timed=stamps.get(n)||0
   const controls=/(?:导出聊天|下载中心|切换最新置顶)/.test(body.slice(0,180))
   const score=(timed?26+Math.min(timed,6):0)-(controls?13:0)+(front?9+front*1.7:-6)+(q.left>=cut?5:0)+(q.right>width*.78?3:0)+(n===old?(pinned&&!preferTimed&&(times||pics||msg)?22:1):0)+(scroll?5:0)+((scroll||clipped)&&overflow?6:0)+(semantic?2:0)+
     (times?12+Math.min(5,times):0)+(pics?7:0)+(msg?6:0)+Math.min(q.height/100,5)+Math.min(q.width/140,5)
     -Math.min(9,Math.max(0,q.top-top-46)/24)
   const inMessage=!!n.closest(messagePart)
   // A full-height content wrapper may contain every timestamp and look like the
   // chat itself. Only the viewport with real vertical range can reveal history.
   const movable=!inMessage&&q.height>=Math.min(120,(height-top)*.25)&&q.width>=Math.min(230,(width-cut)*.42)&&
    (scroll||clipped)&&(range>2||Math.abs(n.scrollTop)>1)
   items.push({n,q,score,front,times,timed,inMessage,movable,native:scroll,hasMessages:!!(timed||times||pics||msg),hasScroll:scroll||clipped})
 }
 check(old)
 for(const n of stamps.keys())check(n)
 // Visible points work even on pages without namespaced CSS classes.
 for(const fx of [.16,.47,.81])for(const fy of [.15,.43,.76,.92]){
  const x=Math.floor(cut+(width-cut)*fx),y=Math.floor(top+(height-top)*fy)
  for(const hit of doc.elementsFromPoint(x,y))for(let t=hit;t&&!t.contains(row)&&!checked.has(t);t=t.parentElement)check(t)
 }
 for(const n of doc.querySelectorAll('div,section,ul,ol,main,article,[role=log]')){
  if(!checked.has(n)&&rect(n).left>=minLeft&&rect(n).width>140)check(n)
 }
 // Do not fall back to an old conversation during the blank/loading
 // stage of its foreground replacement. A watermark is not a replacement.
 const active=items.filter(p=>p.front||!items.some(a=>a!==p&&a.front>=3&&a.hasScroll&&
   !p.n.contains(a.n)&&!a.n.contains(p.n)&&Math.abs(a.q.left-p.q.left)<30&&
   Math.abs(a.q.top-p.q.top)<35&&a.q.width>=p.q.width*.8&&a.q.height>=p.q.height*.75))
 const messages=active.filter(a=>a.hasMessages)
 const group=preferTimed?messages.filter(a=>a.timed):messages.length?messages:active
 const containers=group.filter(p=>!p.inMessage)
 const reliable=containers.length?containers:group
 for(const p of reliable){
  // Ignore a cached pane still mounted behind its live sibling. A watermark
  // covering every eligible pane does not by itself disqualify the real one.
  if(!p.front&&reliable.some(a=>a.front>=3&&!p.n.contains(a.n)&&!a.n.contains(p.n)&&
    Math.abs(a.q.left-p.q.left)<30&&Math.abs(a.q.top-p.q.top)<35&&a.q.width>=p.q.width*.8&&a.q.height>=p.q.height*.75))p.score-=65
  // Compare only elements in the *same* subtree. A long unrelated list must
  // never win merely by having a larger scrollHeight.
  for(const a of reliable){
   if(a===p||!a.movable)continue
   if(a.n.contains(p.n)){
    if(!p.movable||p.q.width<a.q.width*.56||p.q.height<a.q.height*.32||(p.timed&&a.timed?p.timed*2+1<a.timed:p.times*2+1<a.times)){p.score-=52;break}
   }else if(p.n.contains(a.n)){
    if(a.q.width<p.q.width*.56||a.q.height<p.q.height*.32||(p.timed&&a.timed?a.timed*2+1<p.timed:a.times*2+1<p.times))continue
    if(a.native||!p.movable){p.score-=52;break}
   }
  }
  if(!p.movable&&reliable.some(a=>a!==p&&p.n.contains(a.n)&&a.hasScroll&&a.q.width>=p.q.width*.70&&a.q.height>p.q.height*.62))p.score-=17
 }
 const anchored=timePin&&preferTimed&&reliable.find(p=>p.n===old&&p.front&&p.timed&&!p.inMessage&&!reliable.some(c=>p.n.contains(c.n)&&p.n!==c.n&&c.movable&&c.timed>=p.timed))
 if(anchored)return path(anchored.n)
 const target=reliable.sort((a,b)=>b.score-a.score)[0]?.n
 return target?path(target):''
}
function describeRow(row,selector){
 if(!row?.isConnected)return null
 const keys=['data-customer-id','data-client-id','data-contact-id','data-external-userid']
 const r=row.getBoundingClientRect(),doc=row.ownerDocument
 // A clipped account tag is independent of a clipped customer name.
 const channel=/@(?:微信用户|企业微信|外部联系人|微信|服务号|公众号|微\.{2,}|企(?:业微?)?\.{2,}|服(?:务)?\.{2,}|公(?:众)?\.{2,}).*$/
 function parse(raw){
  const t=String(raw||'').normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff]/g,'').replace(channel,'').toLowerCase()
  return {key:t.replace(/\.{2,}$/,''),short:/\.{2,}$/.test(t)}
 }
 function identity(a){
  const name=a.querySelector('[class*="nickname" i],[class*="user-name" i],[class*="customer-name" i],[class*="username" i],[data-nickname]')
  const line=(name?.innerText||a.innerText||'').trim().split('\n').map(s=>s.trim()).find(s=>s&&!/^(\d{1,2}:\d\d|昨天|刚刚|\d+(?:分钟|小时|天)前|新|未读)$/.test(s))||''
  // Strip the standalone badge only. A real name can begin with 新.
  const badge=[...(name||a).querySelectorAll('span,i,b,em,div,sup')].find(x=>/^(新|未读)$/.test(x.textContent.trim())&&x.getClientRects().length)
  const first=badge&&line.startsWith(badge.textContent.trim())?line.slice(badge.textContent.trim().length):line
  const visible=parse(first)
  if(!visible.key||!visible.short)return visible
  const hints=[name,a,...a.querySelectorAll('[title],[data-name],[data-nickname],[aria-label]')].filter(Boolean)
  const full=new Set()
  for(const n of hints){
   for(const attr of ['title','data-name','data-nickname','aria-label']){
    const v=parse(n.getAttribute(attr))
    if(!v.short&&v.key.length>visible.key.length&&v.key.startsWith(visible.key))full.add(v.key)
   }
  }
  return full.size===1?{key:[...full][0],short:false}:visible
 }
 let list=[...row.parentElement.children].filter(a=>a.localName===row.localName)
 if(selector)try{
  const hits=[...doc.querySelectorAll(selector)]
  if(hits.includes(row))list=hits
 }catch{}
 const peers=list.filter(a=>a!==row&&a.getClientRects().length&&!a.closest('[hidden],[aria-hidden=true]'))
 const item=identity(row)
 // A truncated heading could be shared by two otherwise different full names.
 const others=peers.map(identity).filter(n=>n.key&&item.key.slice(0,5)===n.key.slice(0,5))
 const semantic=a=>a.matches('[aria-selected=true],[aria-current=true],[data-selected=true]')||!!a.querySelector('[aria-selected=true],[data-selected=true]')
 const active=a=>/(?:^|[\s_-])(?:active|selected|current|checked|chosen|on)(?:[\s_-]|$)/i.test(String(a.className||''))||!!a.querySelector('.item-selected,.is-current')
 // A single blue row is useful even when the site's CSS has no active class.
 function blue(a){
  const rect=a.getBoundingClientRect()
  return [a,...a.children].some(n=>{
   const box=n.getBoundingClientRect()
   if(box.width<rect.width*.65||box.height<rect.height*.6)return false
   const m=(getComputedStyle(n).backgroundColor||'').match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/)
   return !!(m&&Number(m[4]??1)>.04&&+m[3]-m[1]>=12&&+m[3]-m[2]>=5)
  })
 }
 const explicit=semantic(row),otherExplicit=peers.some(semantic)
 const tinted=blue(row),otherTinted=peers.some(blue)
 const selected=explicit||!otherExplicit&&(tinted&&!otherTinted||active(row)&&!otherTinted)
 const other=!selected&&(otherExplicit||otherTinted||peers.some(active))
 let right=r.right
 for(let p=row.parentElement;p&&p!==doc.body;p=p.parentElement){
  const q=p.getBoundingClientRect()
  if(q.width>=90&&q.right>r.left+65&&/auto|scroll|hidden|clip|overlay/.test(getComputedStyle(p).overflowX))right=Math.min(right,q.right)
 }
 return {item,others,channel:channel.source,ids:keys.map(k=>[k,row.getAttribute(k)]),selected,other,otherExplicit,left:r.left,right,width:r.width}

}
module.exports={rightSide,describeRow}
