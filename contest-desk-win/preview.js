'use strict'
const {withDay}=require('./day-guard.js')
// Use only a visible, identified chat image. No URL navigation, remote fetch,
// credentials or cross-customer cache. The preview is handled in the same tab.
const attempted=new WeakMap()
const overlays=[
 '.el-image-viewer__wrapper','.ant-image-preview-wrap','.ant-image-preview-root','.viewer-container','.van-image-preview','.v-viewer','.image-preview-dialog','.image-preview-modal','.photo-viewer','[data-image-preview-dialog]','[role=dialog][aria-label="图片预览"]','[role=dialog][aria-label="查看大图"]',
 '.layui-layer-photos','.layui-layer:has(.layui-layer-phimg)','.ivu-image-preview-wrapper','.ivu-image-preview','.iv-image-viewer','.weui-gallery','.v-image-preview','.image-viewer-modal','.preview-img-modal',
 '.el-dialog:has(img,canvas)','.ivu-modal:has(img,canvas)','.iv-modal:has(img,canvas)','.ant-modal:has(img,canvas)','.layui-layer:has(.layui-layer-content img)'
].join(',')
const dismiss='.el-image-viewer__close,.ant-image-preview-close,.viewer-close,.van-image-preview__close-icon,[aria-label="关闭"],[aria-label="Close"],[title="关闭预览"],[data-preview-close],.el-dialog__headerbtn,.ivu-modal-close,.iv-modal-close,.ant-modal-close,.layui-layer-close,.ivu-image-preview-close,.image-viewer-close'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
function unsafe(msg){const e=Error(msg);e.historyFailure=true;throw e}
// Run in the frame containing the chat. Always revalidate this exact element
// after checking the conversation header and before clicking the preview.
function selectImage(chat,{href,candidate,previous,day}){
 // Playwright serializes this function. Every enclosing host must be unobstructed.
 function hitAt(n,x,y){
  const tree=n.getRootNode()
  if(tree===n.ownerDocument)return tree.elementFromPoint(x,y)
  if(tree.mode!=='open'||!tree.host||!tree.elementFromPoint||hitAt(tree.host,x,y)!==tree.host)return null
  return tree.elementFromPoint(x,y)
 }
 if(day&&day.root!==chat)return null
 const blocked='a,button,form,nav,header,footer,[target],[download],[contenteditable=true],[role=link],[role=menuitem],input,[hidden],[inert],[disabled],[aria-disabled=true],[class*="avatar" i],[class*="emoji" i],[class*="face-icon" i],[class*="head-img" i],[class*="headimg" i],[class*="qrcode" i],[class*="payment" i],[class*="sticker" i]'
 const hidden=n=>{const a=n.closest('[aria-hidden=true]');return a&&a!==chat&&chat.contains(a)}
 const secret=/付款|收款|扫码|转账|验证码|二维码|支付|发票|银行卡|身份证|联系方式|手机号|个人简历|名片|头像|报价单|订单详情|聊天红包|表情|转发|下载|打开链接|删除|撤回|私密|个人信息|收据|private|avatar|qrcode|payment|sticker|emoji|headimg|receipt|barcode|pay[-_]?code/i
 const allowed='.ant-image,.el-image,.viewer-image,.van-image[data-preview],[data-preview-image],[data-image-preview],[data-preview="true"],[title="查看大图"],[title="图片预览"],[aria-label="查看大图"],.preview-image,.image-preview-trigger,.chat-img-preview,.image-viewer-trigger,.ivu-image-preview-enabled,[lay-src],.layui-photos'
 const message='.msg-item,.message-item,.chat-item,[data-msg-id],[data-message-id],[data-msgid],.msg-img,.chat-img,.chat-message,.message-bubble,.msg-content,.message-content,.image-message,.msg-image,.msg-picture,[data-direction],[data-sender],.incoming,.message-left,.is-left,.chat-left,.msg-left'
 const bounds=chat.getBoundingClientRect()
 const attrs=['onclick','data-href','data-link','data-target','formaction','href','data-action-url','data-jump','data-open-url']
 const choose=candidate?[chat.querySelectorAll('*')[candidate.index]]:chat.querySelectorAll('img')
 for(const img of choose){
  if(day&&!day.nodes.includes(img))continue
  if(!img||!img.isConnected||img.closest(blocked)||hidden(img))continue
  const kind=candidate?.kind||'img'
  const r=img.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
  const tall=day?.customerCount>0&&candidate&&r.width>=24&&r.height>=130&&r.height>=r.width*2.6&&r.width*r.height>=3840&&
   x<bounds.left+bounds.width*.53&&!img.closest('[class*="icon" i],[class*="sticker" i],.file-card')
  let src=''
  if(kind==='img'){
   if(img.tagName!=='IMG'||!img.complete||img.naturalWidth<(tall?24:68)||img.naturalHeight<(tall?130:68))continue
   src=img.currentSrc||img.src||img.getAttribute('data-src')||img.getAttribute('data-original')
  }else if(kind==='bg'){
   if(!img.matches('div,span,figure,i,p')||img.querySelector('input,button,a,canvas,img')||img.innerText.trim())continue
   const m=getComputedStyle(img).backgroundImage.match(/^url\((?:"([^"]+)"|'([^']+)'|([^"')]+))\)$/)
   if(!m)continue
   src=m[1]||m[2]||m[3]
  }else if(kind==='canvas'){
   if(img.tagName!=='CANVAS'||img.width<(tall?24:80)||img.height<(tall?130:80)||img.width*img.height>26000000)continue
  }else continue
  if((candidate?candidate.src:href)!==src)continue
  if(kind!=='canvas'&&!/^(?:blob:|https?:|data:image\/(?:png|jpeg|webp|gif|bmp);base64,)/i.test(src))continue
  if(!tall&&(r.width<60||r.height<60)||x<=bounds.left||x>=bounds.right||y<=bounds.top||y>=bounds.bottom)continue
  if(!img.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
  const box=img.closest(allowed)
  const msg=img.closest(message)
  let marked=!!box&&chat.contains(box)&&chat!==box
  if(img.matches('.el-image__inner')&&!img.matches('.el-image__preview')&&!box?.matches('[data-preview="true"],[title="查看大图"],[data-image-preview]'))marked=false
  const incoming=img.closest('[data-sender=customer],[data-role=customer],[data-direction=in],.incoming,.received,.from-customer,.is-left,.chat-left,.msg-left,.message-left')
  const outgoing=img.closest('[data-sender=staff],[data-direction=out],.outgoing,.is-right,.message-right,.msg-right,.chat-right')
  const customerSide=x<bounds.left+bounds.width*.53&&r.left<bounds.left+bounds.width*.31&&!outgoing
  const sizeOK=tall||r.width>=108&&r.height>=84&&r.width>=r.height*.25&&r.width<=r.height*3.5
  const group=msg&&chat.contains(msg)&&msg!==chat?msg:img.parentElement===chat?img:img.parentElement
  const adjacent=!day&&[group.previousElementSibling,group.nextElementSibling].some(n=>n&&chat.contains(n)&&n.innerText?.length<180&&/按(?:照)?这个要求|比赛要求|参赛要求|照这个做|比赛通知|按这个通知|按图中要求/.test(n.innerText))
  const intent=candidate?.near===true||adjacent||!!(incoming&&chat.contains(incoming))
  const clickable=/^(?:zoom-in|pointer)$/.test(getComputedStyle(img).cursor)
  if(!marked){
   if(!customerSide||!sizeOK||!clickable)continue
   if(!(intent||kind==='img'&&msg&&chat.contains(msg)&&getComputedStyle(img).cursor==='zoom-in'))continue
  }
  const info=[img.alt,img.title,img.getAttribute('aria-label'),img.className,box?.title,box?.className,box?.getAttribute('aria-label')]
  if(msg&&msg!==chat&&chat.contains(msg))info.push(msg.innerText,msg.title,msg.className)
  else if(img.parentElement!==chat&&img.parentElement.innerText?.length<150)info.push(img.parentElement.innerText)
  if(src&&!src.startsWith('data:')){try{info.push(decodeURIComponent(src.slice(0,1800)))}catch{info.push(src.slice(0,1800))}}
  if(secret.test(info.join(' ')))continue
  const hit=hitAt(img,x,y)
  if(!hit||hit.closest(blocked)||hidden(hit)||!chat.contains(hit))continue
  if(hit!==img){
   const mask=marked&&box.contains(hit)&&hit.closest('.ant-image-mask,.el-image__mask,.preview-mask,.ivu-image-mask')
   const holder=hit===img.parentElement&&hit!==chat&&hit.children.length===1&&!hit.innerText?.trim()
   if(!mask&&!holder)continue
   const d=hit.getBoundingClientRect(),cx=d.left+d.width/2,cy=d.top+d.height/2
   if(cx<r.left||cx>r.right||cy<r.top||cy>r.bottom||hitAt(hit,cx,cy)!==hit)continue
  }
  let danger=false
  for(const start of [hit,img])for(let n=start;n&&n!==chat;n=n.parentElement){
   if(attrs.some(a=>n.hasAttribute(a))||secret.test([n.getAttribute('aria-label'),n.title,n.className].join(' ')))danger=true
  }
  if(danger)continue
  if(previous)return previous.hit===hit&&previous.img===img&&previous.source===src
  return {hit,img,source:src}
 }
 return null
}
function readLarger(el){
 // Playwright serializes this function. Every enclosing host must be unobstructed.
 function hitAt(n,x,y){
  const tree=n.getRootNode()
  if(tree===n.ownerDocument)return tree.elementFromPoint(x,y)
  if(tree.mode!=='open'||!tree.host||!tree.elementFromPoint||hitAt(tree.host,x,y)!==tree.host)return null
  return tree.elementFromPoint(x,y)
 }
 const doc=el.ownerDocument,b=el.getBoundingClientRect()
 const canvas=el.tagName==='CANVAS',photo=el.tagName==='IMG',bg=!canvas&&!photo
 const w=canvas?el.width:photo?el.naturalWidth:b.width,h=canvas?el.height:photo?el.naturalHeight:b.height
 if(photo&&!el.complete||w*h>26000000||Math.max(w,h)<300||Math.min(w,h)<120||!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||el.closest('[hidden],[inert],a,button,.viewer-list,.viewer-footer,.layui-layer-setwin,.ivu-modal-footer'))return null
 if(/付款|收款|转账|发票|报价单|银行卡|身份证|二维码|头像|私密|表情|qrcode|avatar/i.test([el.alt,el.title,el.className,el.getAttribute('aria-label')].join(' ')))return null
 const tall=!bg&&h>=w*2.6&&b.width>=26&&b.height>=300&&b.height>=b.width*2.6
 if(!tall&&(b.width<110||b.height<110)||hitAt(el,b.left+b.width/2,b.top+b.height/2)!==el)return null
 if(bg&&(!/^url\(/.test(getComputedStyle(el).backgroundImage)||el.innerText?.trim()||el.childElementCount))return null
 if(!bg)try{
  const c=doc.createElement('canvas')
  for(const maxEdge of h>=w*2.6&&h>2900?[8500,2900]:[2900]){
   const factor=Math.min(1,maxEdge/Math.max(w,h))
   c.width=Math.round(w*factor);c.height=Math.round(h*factor)
   const context=c.getContext('2d')
   context.fillStyle='white';context.fillRect(0,0,c.width,c.height)
   context.drawImage(el,0,0,c.width,c.height)
   const result=c.toDataURL('image/png')
   if(result.length<=10*1024*1024)return {png:result.split(',')[1]}
  }
 }catch{}
 // For cross-origin content only screenshot the unobstructed media, never a dialog.
 if(b.width*b.height>6000000||b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight)return null
 for(const x of [.04,.5,.96])for(const y of [.04,.5,.96]){
  if(hitAt(el,b.left+b.width*x,b.top+b.height*y)!==el)return null
 }
 return {screen:true}
}
async function openPreview(b,chat,href,check,candidate){
 if(typeof check!=='function'||!b?.p||(!href&&!candidate?.key))return null
 if(candidate&&(!candidate.key||!Number.isSafeInteger(candidate.index)||candidate.index<0||typeof candidate.src!=='string'))return null
 let visited=attempted.get(check)
 if(!visited){visited=new Set();attempted.set(check,visited)}
 const key=candidate?.key||href
 if(visited.size>=12||visited.has(key))return null
 await b.gate()
 const handle=await withDay(chat,b.scope,day=>chat.evaluateHandle(selectImage,{href,candidate,day},{timeout:1100})).catch(()=>null)
 if(!handle)return null
 const target=await handle.getProperty('hit').catch(()=>null)
 const elem=target?.asElement()
 if(!elem){await target?.dispose().catch(()=>{});await handle.dispose().catch(()=>{});return null}
 let opened=false,buf=null,roots,prior
 const visible=async()=>{
  for(const r of roots){
   const list=r.locator('css=:is('+overlays+'):visible')
   for(let i=0;i<Math.min(await list.count().catch(()=>0),8);i++){
    const modal=list.nth(i)
    if(await modal.evaluate(n=>n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&!n.querySelector('form,textarea,input[type=password],iframe,[contenteditable=true]')&&!/确认支付|确认转账|确认删除|是否删除|订单详情/.test(n.innerText||''),null,{timeout:450}).catch(()=>false))return modal
   }
  }
  return null
 }
 try{
  const frame=await elem.ownerFrame()
  if(!frame)return null
  roots=frame===b.p.mainFrame()?[frame]:[frame,b.p.mainFrame()]
  prior=roots.map(r=>r.url())
  if(await visible())return null
  if(!await check())unsafe('打开通知图片前未能核对客户，已跳过')
  if(!await withDay(chat,b.scope,day=>chat.evaluate(selectImage,{href,candidate,previous:handle,day},{timeout:1000})))return null
  visited.add(key)
  opened=true
  await elem.click({timeout:1400})
  let modal
  for(let i=0;i<18;i++){
   modal=await visible()
   if(modal)break
   await wait(120)
  }
  if(modal){
   const image=modal.locator('img:visible,canvas:visible,.weui-gallery__img:visible,.preview-image:visible,.image-preview-content:visible')
   let last=''
   for(let i=0;i<21&&!buf;i++){
    await wait(180)
    const ids=await image.evaluateAll(nodes=>nodes.map((im,i)=>[im,i]).filter(([n])=>{
     const r=n.getBoundingClientRect()
     const tall=n.matches('img,canvas')&&r.width>=26&&r.height>=300&&r.height>=r.width*2.6
     return !n.closest('.viewer-list,.viewer-footer,[hidden],.layui-layer-setwin')&&(tall||r.width>=110&&r.height>=110)&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
      (n.matches('img,canvas')||n.childElementCount===0&&/^url\(/.test(getComputedStyle(n).backgroundImage))
    }).map(a=>a[1]))
    if(ids.length!==1){last='';continue}
    const pic=image.nth(ids[0])
    const id=await pic.evaluate(n=>[n.tagName,n.naturalWidth||n.width,n.naturalHeight||n.height,(n.currentSrc||n.src||'').slice(-64)].join('|'),null,{timeout:800})
    if(id!==last){last=id;continue}
    const r=await pic.evaluate(readLarger,undefined,{timeout:800})
    if(r?.png)buf=Buffer.from(r.png,'base64')
    if(r?.screen)buf=await pic.screenshot({type:'png',animations:'disabled',timeout:1900})
   }
  }
 }catch(err){
  if(err.historyFailure)throw err
  buf=null
 }finally{
  await handle.dispose().catch(()=>{})
  await target.dispose().catch(()=>{})
  if(opened){
   if(roots.some((r,i)=>r.isDetached()||r.url()!==prior[i]))unsafe('图片预览时页面位置发生变化，暂停读取此客户')
   const modal=await visible()
   if(modal){
    const x=modal.locator('css=:is('+dismiss+'):visible').first()
    const safe=await x.evaluate(e=>!e.closest('form,[contenteditable=true]')&&(!e.closest('a')||e.matches('a.layui-layer-close')&&['','#','javascript:;','javascript:void(0)'].includes(e.getAttribute('href')||''))&&!/提交|转发|交易|确认|下载|付款|删除/.test(e.innerText||''),undefined,{timeout:450}).catch(()=>false)
    if(safe)await x.click({timeout:1200}).catch(()=>{})
    if(!safe||await modal.isVisible().catch(()=>false)){
     await wait(350)
     if(await visible())await b.p.keyboard.press('Escape').catch(()=>{})
    }
    for(let i=0;i<14&&await visible();i++)await wait(130)
    if(await visible())unsafe('图片预览未能关闭，请关闭预览后重试')
   }
   let restored=false
   for(let i=0;i<6&&!restored;i++){
    await wait(140)
    restored=!!await check().catch(()=>null)
   }
   if(!restored)unsafe('图片预览结束后客户已变化，已丢弃本次内容')
  }
 }
 return buf?.length&&buf.length<=8*1024*1024?buf:null
}
module.exports={openPreview}
