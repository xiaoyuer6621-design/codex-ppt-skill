'use strict'
// Locate the visible right conversation using the selected middle row, never a fixed pixel on the screen.
function rightSide(row,oldPath){
 const rect=n=>n.getBoundingClientRect()
 const r=rect(row)
 const pinned=typeof oldPath==='object'&&oldPath?.pin
 if(typeof oldPath==='object')oldPath=oldPath?.key
 // A mounted but transparent previous conversation still has a bounding box.
 const visible=n=>{
  if(!n?.isConnected||!n.getClientRects().length||n.closest('[hidden],[inert],[aria-hidden=true]'))return false
  if(n.checkVisibility&&!n.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true}))return false
  for(let p=n;p;p=p.parentElement){
   const st=getComputedStyle(p)
   if(st.display==='none'||st.visibility==='hidden'||Number(st.opacity)<.1)return false
  }
  return true
 }
 const doc=row.ownerDocument
 const width=doc.documentElement.clientWidth,height=doc.documentElement.clientHeight
 const cut=r.right-18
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
  if(q.left>=cut&&q.width<150&&q.height<68&&q.top>=0&&q.top<height*.65)tabs.push({s,q})
 }
 const bar=tabs.find(t=>t.s==='消息'&&tabs.some(u=>u.s!=='消息'&&Math.abs(u.q.top-t.q.top)<18))
 if(bar)top=bar.q.top
 const check=n=>{
   if(!n||checked.has(n)||!visible(n))return
   checked.add(n)
   if(n.contains(row)||row.contains(n)||n.matches('body,html,nav,header,footer,script,style,aside,button,input,img,video,a,textarea,iframe,[contenteditable=true]'))return
   const q=rect(n)
   if(q.left<cut||q.right>width+40||q.width<Math.min(220,(width-cut)*.48)||q.height<48||q.top<top-6||q.top>=height-22||q.bottom<top+40)return
   if(n.querySelector('textarea,input[type=password],[contenteditable=true]'))return
   const st=getComputedStyle(n),scroll=/auto|scroll|overlay/.test(st.overflowY)
   const overflow=n.scrollHeight>n.clientHeight+2
   const clipped=st.overflowY==='hidden'&&overflow
   const cls=String(n.className)
   const semantic=/chat|message|msg|session|history|record|dialog|scroll|talk/i.test(cls)
   const large=q.width>=(width-cut)*.53&&q.height>=(height-top)*.34&&q.bottom<=height+24
   if(!scroll&&!clipped&&n!==old&&!large&&(!semantic||q.bottom>height+10))return
   if(/search|popover|tooltip|sidebar|left-list|customer-list|modal-mask/i.test(cls))return
   const front=foreground(n,q)
   if(!front)return
   const body=n.innerText||''
   const times=(body.match(/\d{1,2}:\d{2}/g)||[]).length
   const pics=[...n.querySelectorAll('img,canvas,a[download]')].some(el=>rect(el).width>56&&!el.closest('[class*="avatar" i]')&&visible(el))
   const msg=!!n.querySelector('[data-message-id],[data-msg-id],[class*="bubble" i]')||/\.(?:docx?|pdf|xlsx?|pptx?|zip)(?:\s|$)/i.test(body)
   if(!scroll&&!clipped&&n!==old&&!times&&!pics&&!msg)return
   if(q.height<95&&!times&&!msg&&!pics&&n!==old)return
   const score=front*1.6+(n===old?(pinned&&(times||pics||msg)?22:1):0)+(scroll?5:0)+((scroll||clipped)&&overflow?6:0)+(semantic?2:0)+
     (times?12+Math.min(5,times):0)+(pics?7:0)+(msg?6:0)+Math.min(q.height/100,5)+Math.min(q.width/140,5)
     -Math.min(9,Math.max(0,q.top-top-46)/24)
   items.push({n,score,hasMessages:!!(times||pics||msg),hasScroll:scroll||clipped})
 }
 check(old)
 // Visible points work even on pages without namespaced CSS classes.
 for(const fx of [.16,.47,.81])for(const fy of [.15,.43,.76,.92]){
  const x=Math.floor(cut+(width-cut)*fx),y=Math.floor(top+(height-top)*fy)
  for(const hit of doc.elementsFromPoint(x,y))for(let t=hit;t&&!t.contains(row)&&!checked.has(t);t=t.parentElement)check(t)
 }
 for(const n of doc.querySelectorAll('div,section,ul,ol,main,article,[role=log]')){
  if(!checked.has(n)&&rect(n).left>=cut&&rect(n).width>150)check(n)
 }
 for(const p of items){
  if(items.some(a=>a!==p&&p.n.contains(a.n)&&a.score>=p.score-12&&rect(a.n).height>rect(p.n).height*.6&&a.n.scrollHeight>a.n.clientHeight+1&&/scroll|auto/.test(getComputedStyle(a.n).overflowY)))p.score-=14
  if(items.some(a=>a!==p&&p.n.contains(a.n)&&a.hasMessages&&a.hasScroll&&rect(a.n).width>=rect(p.n).width*.70&&rect(a.n).height>rect(p.n).height*.62))p.score-=17
 }
 const reliable=items.some(a=>a.hasMessages)?items.filter(a=>a.hasMessages):items
 const target=reliable.sort((a,b)=>b.score-a.score)[0]?.n
 return target?path(target):''
}
function describeRow(row){
 if(!row?.isConnected)return null
 const keys=['data-customer-id','data-client-id','data-contact-id','data-external-userid']
 const act=a=>!!a&&(/(?:^|[\s_-])(?:active|selected|current|checked|chosen|on)(?:[\s_-]|$)/i.test(String(a.className||''))||a.matches('[aria-selected=true],[aria-current=true],[data-selected=true]'))
 const selected=act(row)
 const other=!selected&&[...(row.parentElement?.children||[])].some(a=>a.localName===row.localName&&act(a))
 const text=(row.innerText||'').trim().split('\n').map(s=>s.trim()).filter(Boolean)
 const nameel=row.querySelector('[class*="nickname" i],[class*="user-name" i],[class*="customer-name" i],[class*="username" i]')
 const first=text.find(s=>!/^(\d{1,2}:\d\d|昨天|刚刚|\d+[分小][钟时]前|新|未读)$/.test(s))||''
 return {names:[nameel?.title,nameel?.innerText,first,first==='新'?text[1]:''].filter(Boolean),ids:keys.map(k=>[k,row.getAttribute(k)]),selected,other,right:row.getBoundingClientRect().right}
}
module.exports={rightSide,describeRow}
