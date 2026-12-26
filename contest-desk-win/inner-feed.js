'use strict'
// Serialized by Playwright inside a visible, authorized conversation frame.
// This returns only layout selectors and counts. Even a positive result is
// not authorization to open a file: the caller still checks owner and date.
function innerFeed(body){
 const d=body.ownerDocument,w=d.defaultView,W=w.innerWidth,H=w.innerHeight
 const reject=problem=>({chain:null,stats:[0,0,0,0,0],problem})
 if(!body.isConnected||!d.documentElement||W<150||H<96)return reject(1)
 const roots=[d],items=[]
 const rect=n=>n.getBoundingClientRect()
 const visible=n=>n.isConnected&&n.getClientRects().length&&
   (!n.checkVisibility||n.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true}))
 const secret='input[type=password],input[autocomplete*="password" i],input[autocomplete^="cc-" i],input[autocomplete="one-time-code"],[name*="secret" i],[name*="api_key" i],[name*="apikey" i]'
 const blocked='[hidden],[aria-hidden=true],[inert],nav,dialog,[role=dialog],[role=menu],[aria-modal=true],button,a,input,textarea,select,video,iframe,object,embed,canvas,img,svg,script,style,[role=textbox],[contenteditable]:not([contenteditable=false]),[data-ad-slot],.file-card,.attachment,.quote,blockquote,.bubble'
 const privateArea=/(?:^|[\s._-])(?:oauth|sign-?in|log-?in|captcha|advert(?:isement)?|ads?|payment|checkout|cashier|password|secret|api-?key)(?:$|[\s._-])/i
 const tag=n=>[n.localName,n.id,n.getAttribute('class'),n.getAttribute('role')].join(' ')
 const frameTitle=(d.title||'').trim()
 if(/^(?:登录|扫码登录|支付|收银台|密钥管理|广告|login|sign in|checkout|payment)(?:$|[ |_-])/i.test(frameTitle))return reject(2)
 const inFrame=q=>q.left<W&&q.top<H&&q.bottom>0&&q.right>0
 const controls='[contenteditable]:not([contenteditable=false]),[role=textbox],textarea,input:not([type=hidden]):not([type=button]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit])'
 const page=d.scrollingElement
 let covered=false,editor=false,inner=false
 for(let i=0;i<roots.length&&i<128;i++){
  const root=roots[i]
  for(const n of root.querySelectorAll('*')){
   if(n.shadowRoot&&roots.length<128&&visible(n)&&!n.closest(blocked)&&!privateArea.test(tag(n)))roots.push(n.shadowRoot)
   if(n.matches(secret)&&visible(n))return reject(2)
   if(n.clientWidth<W*.47||n.clientHeight<Math.max(76,H*.24))continue
   const q=rect(n)
   if(!inFrame(q)||!visible(n))continue
   if(n.matches('iframe,embed,object')&&Math.min(H,q.bottom)-Math.max(q.top,0)>H*.41){inner=true;continue}
   if(n.matches(controls)){editor=true;continue}
   if(n.matches('dialog,[role=dialog],[aria-modal=true],.loading-mask,.el-loading-mask,.ant-modal-mask')){covered=true;continue}
   if(privateArea.test(tag(n)))return reject(2)
   if(n.closest(blocked))continue
   const top=Math.max(0,q.top),left=Math.max(0,q.left)
   const width=Math.min(W,q.right)-left,height=Math.min(H,q.bottom)-top
   if(left>W*.31||top>H*.41||width<W*.5||height<Math.max(72,H*.25))continue
   const style=w.getComputedStyle(n),travel=Math.max(0,n.scrollHeight-n.clientHeight)
   const native=/scroll|auto|overlay/.test(style.overflowY),clipped=style.overflowY==='hidden'&&travel>1
   const moving=n===page||native||clipped
   if(!moving&&(q.top< -12||q.bottom>H+12))continue
   if(n===body&&n!==page&&q.height>H+16)continue
   if([...n.querySelectorAll(controls)].some(a=>visible(a)&&a.clientWidth>30&&a.clientHeight>14)){editor=true;continue}
   if(n.querySelector('iframe')&&[...n.querySelectorAll('iframe')].some(a=>visible(a)&&a.clientWidth>W*.5&&a.clientHeight>H*.39))continue
   items.push({n,moving,travel,native,clipped,width,height,top,left})
  }
 }
 if(inner)return reject(6)
 if(covered)return reject(4)
 // A transparent decoration can be in front of the feed. A visible modal,
 // image or opaque layer must not expose any conversation beneath it.
 function clear(n,x,y){
  for(let node=n;node;){
   const scope=node.getRootNode()
   let seen=false
   for(const t of scope.elementsFromPoint(x,y)){
    if(t===node||node.contains(t)){seen=true;break}
    if(t.contains(node))break
    if(t.closest('dialog,[role=dialog],[aria-modal=true],.loading-mask,.el-loading-mask,.ant-modal-mask'))return false
    const st=w.getComputedStyle(t)
    const a=st.backgroundColor.match(/rgba\(.+,\s*([.\d]+)\s*\)/)
    if(Number(st.opacity)>.15&&(t.matches('iframe,object,embed,canvas,video,img')||
       st.backgroundImage!=='none'||st.backgroundColor.startsWith('rgb(')||a&&Number(a[1])>.4))return false
   }
   if(!seen)return false
   node=scope.host
  }
  return true
 }
 const stamp=/(?:(?:20)?\d\d[-./年]\d{1,2}[-./月]\d{1,2}日?|今天|昨天|前天)[T ]*(?:上午|下午)?\s*\d{1,2}[:：]\d\d/
 const pool=[],shields=[]
 for(const item of items){
  const {n,moving,travel,native,clipped,width,height,top,left}=item
  const free=[[.12,.22],[.5,.27],[.86,.4],[.25,.64],[.72,.8]].filter(([x,y])=>clear(n,left+width*x,top+height*y)).length
  if(free<3){
   covered=true
   if(native||clipped||n===page&&travel>1)shields.push(n)
   continue
  }
  const clocks=new Set(),reds=new Set()
  for(const t of n.querySelectorAll('time,span,font,b,small,header,em,div,label,[data-send-time],[data-message-time],[data-msg-time]')){
   if(t.childElementCount>5)continue
   const meta=t.getAttribute('datetime')||t.getAttribute('data-message-time')||t.getAttribute('data-send-time')||t.getAttribute('data-msg-time')||''
   const raw=(t.textContent||'').trim()
   if(!stamp.test(meta)&&!/^\d{10}(?:\d{3})?$/.test(meta)&&!(raw.length<155&&stamp.test(raw.replace(/[\s\u200b-\u200f]/g,''))))continue
   const b=rect(t)
   if(b.height<4||b.height>66||b.width<4||!visible(t)||t.closest(blocked))continue
   const key=Math.round((b.top+b.bottom)/16)
   clocks.add(key)
   const rgb=w.getComputedStyle(t).color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
   if(rgb&&+rgb[1]>142&&+rgb[1]-rgb[2]>50&&+rgb[1]-rgb[3]>50)reds.add(key)
  }
  const images=n.querySelectorAll('img,canvas,[data-original]').length
  const messages=n.querySelectorAll('[data-message-id],[data-msg-id],[data-msgid],.msg-item,.message-item,.chat-item,.incoming,.outgoing,.message-left,.message-right,.file-card,[data-filename]').length
  const hint=/(?:conversation|message|chat|session|scroll|feed|history|record|virtual|msg|聊天|消息)/i.test(tag(n))
  // A blank, wide, scrollable viewport is a useful probe before lazy paint.
  // Never choose an arbitrary static wrapper simply because it is large.
  if(!moving&&!clocks.size&&!messages)continue
  if(!clocks.size&&!messages&&!images&&!(moving&&travel>1)&&!native&&!hint)continue
  if(!clocks.size&&!messages&&width*height<W*H*.34)continue
  const score=(moving&&travel>1?25:0)+(moving&&travel>22?24:0)+(moving&&travel>height*.6?7:0)+
    (native?16:clipped?10:0)+(clocks.size?24:0)+Math.min(7,clocks.size)+(reds.size?4:0)+
    Math.min(5,messages)+(hint?6:0)+(n===page?-4:0)+Math.round(width*height/(W*H)*6)+free
  pool.push({n,score,clocks:clocks.size,reds:reds.size,images,travel:moving?travel:0})
 }
 for(let i=pool.length-1;i>=0;i--)if(shields.some(n=>pool[i].n.contains(n)))pool.splice(i,1)
 if(!pool.length)return reject(covered?4:editor?7:3)
 pool.sort((a,b)=>b.score-a.score)
 const best=pool[0],next=pool[1]
 if(next&&best.score-next.score<4&&!best.n.contains(next.n)&&!next.n.contains(best.n))return reject(5)
 const chain=[]
 for(let n=best.n;n;){
  const scope=n.getRootNode(),parts=[]
  for(let x=n;x&&x!==d.documentElement;x=x.parentElement){
   if(!/^[a-z][a-z0-9_-]*$/i.test(x.localName))return reject(3)
   let i=1
   for(let prev=x.previousElementSibling;prev;prev=prev.previousElementSibling)if(prev.localName===x.localName)i++
   parts.unshift(x.localName+':nth-of-type('+i+')')
  }
  if(scope===d)parts.unshift('html')
  chain.unshift(parts.join(' > '))
  n=scope.host
 }
 return {chain,stats:[pool.length,best.clocks,best.reds,best.images,Math.round(best.travel)],problem:0}
}
module.exports=innerFeed
