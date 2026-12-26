'use strict'
const {withDay}=require('./day-guard.js')
// Isolate graphics in the confirmed conversation. No full-screen or full-chat capture.
// The browser runs this function for inventory and again on the same element at read time.
async function inspectPictures(chat,request){
 // Playwright serializes this function. Every enclosing host must be unobstructed.
 function hitAt(n,x,y){
  const tree=n.getRootNode()
  if(tree===n.ownerDocument)return tree.elementFromPoint(x,y)
  if(tree.mode!=='open'||!tree.host||!tree.elementFromPoint||hitAt(tree.host,x,y)!==tree.host)return null
  return tree.elementFromPoint(x,y)
 }
 const day=request?.day
 if(day&&day.root!==chat)throw Error('会话已隐藏，无法确定图片时间')
 const owned=day?new Set(day.nodes):null
 if(request?.inventory)request=null
 const bounds=chat.getBoundingClientRect(),d=chat.ownerDocument,win=d.defaultView
 const nodes=[...chat.querySelectorAll('*')]
 const hidden=n=>{
  if(!n.isConnected||!n.getClientRects().length||n.closest('[hidden]'))return true
  const a=n.closest('[aria-hidden=true],[inert]')
  if(a&&a!==chat&&chat.contains(a))return true
  return !!n.checkVisibility&&!n.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true})
 }
 const forbidden='[class*="avatar" i],[class*="emoji" i],[class*="head-img" i],[class*="headimg" i],[class*="face-icon" i],[class*="qrcode" i],nav,form,header,footer,[contenteditable=true],video,svg,script,style'
 const sensitive=/收款|付款|转账|二维码|支付|验证码|身份证|银行卡|发票|个人简历|报价|头像|表情|转发|撤回|删除|订单详情|价目表|服务流程|avatar|emoji|qrcode|sticker|payment/i
 const sender='[data-sender=employee],[data-role=staff],[data-sender=staff],[data-direction=out],.outgoing,.sent,.from-staff,.is-right,.message-right'
 const recipient='[data-role=customer],[data-sender=customer],[data-direction=in],.incoming,.received,.from-customer,.is-left,.message-left'
 const cue=/(?:按(?:照)?|参考|根据|照着|参照|就是|看下|看一下|这是|这个是|以上是|上面是|下面是|要求在)(?:上面|下面|前面|后面|刚才|这份|这个|这个图|这张|这个比赛|这些|图上|图片|通知|文件|附件|比赛|的|里|中){0,5}(?:要求|通知|文件|图片|图里|截图|附件|做|写)|(?:上面|下面|图中|图上|图片里|通知里|文件里)的?要求|(?:比赛|征文|参赛|评选|竞赛|评比|报送|提交|活动)(?:的)?(?:通知|要求|文件|方案|规程)/
 const inside=(n,q)=>{const t=n.closest(q);return t&&t!==chat&&chat.contains(t)}
 const centers=[]
 const walk=d.createTreeWalker(chat,NodeFilter.SHOW_TEXT)
 for(let n=walk.nextNode();n;n=walk.nextNode()){
  const p=n.parentElement
  if(owned&&!owned.has(p))continue
  const s=n.textContent?.trim()
  if(!s||s.length>300||!cue.test(s.replace(/\s/g,'')))continue
  if(inside(p,sender+','+forbidden)||hidden(p))continue
  const range=d.createRange();range.selectNodeContents(n)
  const r=range.getBoundingClientRect()
  if(r.width&&r.height&&(p.closest(recipient)||r.left<bounds.left+bounds.width*.6))centers.push((r.top+r.bottom)/2)
 }
 const items=[]
 const limit=Math.min(bounds.bottom,win.innerHeight),top=Math.max(0,bounds.top)
 const onScreen=y=>y>top&&y<limit
 const selected=request?[nodes[request.index]]:nodes
 for(let j=0;j<selected.length;j++){
  const n=selected[j]
  if(owned&&!owned.has(n))continue
  if(!n||n.nodeType!==1)continue
  const img=n.tagName==='IMG',canvas=n.tagName==='CANVAS'
  const r=n.getBoundingClientRect()
  // Multi-page phone screenshots can collapse to a very narrow strip. Admit
  // those only when the date filter has already confirmed the sender.
  const tall=day?.customerCount>0&&r.width>=24&&r.height>=130&&r.height>=r.width*2.6&&r.width*r.height>=3840&&
    r.left+r.width/2<bounds.left+bounds.width*.53&&!inside(n,'[class*="icon" i],[class*="sticker" i],.file-card')
  if(!tall&&(r.width<56||r.height<48||r.width*r.height<4800)||r.right<=bounds.left||r.left>=bounds.right)continue
  if(!request&&(r.bottom<=top||r.top>=limit))continue
  if(inside(n,forbidden+','+sender)||hidden(n))continue
  const incoming=!!inside(n,recipient)
  if(!incoming&&r.left>bounds.left+bounds.width*.59&&r.width<bounds.width*.52)continue
  const near=centers.some(y=>y>=r.top-290&&y<=r.bottom+290)
  const kind=img?'img':canvas?'canvas':'bg'
  let src=''
  if(img)src=n.currentSrc||n.src||n.getAttribute('data-src')||n.getAttribute('data-original')||''
  if(kind==='bg'){
   if(r.width>bounds.width*.87&&!incoming||r.height>bounds.height*1.2||n.querySelector('img,canvas,svg,button,iframe,input,video')||n.innerText?.trim())continue
   const bg=getComputedStyle(n).backgroundImage
   const m=bg.match(/^url\(["']?([^"']+)["']?\)$/i)
   if(!m||!near&&!incoming&&!n.closest('[data-message-id],[data-msg-id],.msg-item,.chat-item,.message-item,[class*="image" i],[class*="picture" i],[class*="photo" i],[class*="msg" i]'))continue
   src=m[1]
  }
  if(canvas&&!near&&!incoming&&!n.closest('[data-message-id],[data-msg-id],.msg-item,.chat-item,.message-item,[class*="image" i],[class*="photo" i]'))continue
  if(!canvas){
   if(!src||src.length>8*1024*1024)continue
   try{src=new URL(src,d.baseURI).href}catch{continue}
   if(!/^(?:blob:|https?:|data:image\/(?:png|jpe?g|webp|gif|bmp);base64,)/i.test(src))continue
  }
  const labels=[n.alt,n.title,n.className,n.getAttribute('aria-label'),n.getAttribute('data-filename'),src.startsWith('data:')?'':src.slice(0,1800)]
  if(sensitive.test(labels.join(' ')))continue
  if(img&&n.complete&&Math.max(n.naturalWidth,n.naturalHeight)<72&&!near)continue
  const keyPart=src.length>1500?src.length+'-'+src.slice(0,110)+'-'+src.slice(-100):src
  const holder=n.closest('[data-msg-id],[data-message-id],[data-msgid]')
  const owner=holder&&(holder.dataset.msgId||holder.dataset.messageId||holder.dataset.msgid)||''
  // The document root's rectangle already moves with the viewport.
  const pos=Math.round((r.top-bounds.top+(chat===d.scrollingElement?0:chat.scrollTop))/3)
  const key=[kind,owner,pos,keyPart].join('|')
  if(!request){
   items.push({kind,index:j,src,key,near,center:onScreen((r.top+r.bottom)/2),width:Math.round(r.width),height:Math.round(r.height)})
   if(items.length===32)break
   continue
  }
  if(request.key!==key||request.src!==src||request.kind!==kind)return null
  const okForScreen=()=>{
   if(r.left<0||r.right>win.innerWidth||r.top<top||r.bottom>limit||r.width*r.height>4800000||r.left<bounds.left||r.right>bounds.right)return false
   if(kind==='bg'&&(n.childElementCount||n.innerText?.trim()||['::after','::before'].some(p=>!['none','normal','""'].includes(getComputedStyle(n,p).content))))return false
   for(const x of [.04,.5,.96])for(const y of [.04,.5,.96])if(hitAt(n,r.left+x*r.width,r.top+y*r.height)!==n)return false
   return true
  }
  if(request.screen)return okForScreen()?n:null
  let pix=n
  if(kind==='bg'){
   pix=new Image()
   // Background pixels only from a URL the page has already displayed.
   if(!src.startsWith('data:')&&!src.startsWith('blob:')&&new URL(src).origin!==location.origin)return null
   pix.src=src
   await Promise.race([pix.decode().catch(()=>{}),new Promise(done=>setTimeout(done,900))])
  }
  if(img&&!pix.complete)await Promise.race([pix.decode().catch(()=>{}),new Promise(done=>setTimeout(done,850))])
  const w=canvas?pix.width:pix.naturalWidth,h=canvas?pix.height:pix.naturalHeight
  if(!w||!h||w*h>24000000||Math.max(w,h)<72)return null
  try{
   const c=d.createElement('canvas')
   for(const maxEdge of tall&&h>2700&&h>=w*2.6?[8500,2700]:[2700]){
    const scale=Math.min(1,maxEdge/Math.max(w,h))
    c.width=Math.round(w*scale);c.height=Math.round(h*scale)
    const cx=c.getContext('2d')
    cx.fillStyle='white';cx.fillRect(0,0,c.width,c.height);cx.drawImage(pix,0,0,c.width,c.height)
    const x=c.toDataURL('image/png')
    if(x.length<=9*1024*1024)return x.split(',')[1]
   }
   return null
  }catch{return null}
 }
 if(request)return null
 return {items,cue:centers.length>0,here:centers.some(onScreen)}
}
async function isolatedPixels(chat,item,scope){
 const data=await withDay(chat,scope,day=>chat.evaluate(inspectPictures,{...item,day},{timeout:2400})).catch(()=>null)
 if(data)return Buffer.from(data,'base64')
 if(!item.center)return null
 const h=await withDay(chat,scope,day=>chat.evaluateHandle(inspectPictures,{...item,screen:true,day},{timeout:1300})).catch(()=>null)
 if(!h)return null
 try{
  const el=h.asElement()
  if(!el)return null
  const raw=await el.screenshot({type:'png',timeout:2000,animations:'disabled'})
  const valid=await withDay(chat,scope,day=>chat.evaluate((root,{index,el,day})=>root.querySelectorAll('*')[index]===el&&el.isConnected&&(!day||day.root===root&&day.nodes.includes(el)),{index:item.index,el,day})).catch(()=>false)
  return valid&&raw.length<=7*1024*1024?raw:null
 }catch{return null}finally{await h.dispose().catch(()=>{})}
}
module.exports={inspectPictures,isolatedPixels}
