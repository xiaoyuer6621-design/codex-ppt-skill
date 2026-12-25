'use strict'
// Only open a known image preview within the currently verified chat. No direct
// request to the image host and no store of image identifiers across customers.
const attempted=new WeakMap()
const overlays='.el-image-viewer__wrapper,.ant-image-preview-wrap,.ant-image-preview-root,.viewer-container,.van-image-preview,.v-viewer,.image-preview-dialog,.image-preview-modal,.photo-viewer,[data-image-preview-dialog],[role=dialog][aria-label="图片预览"],[role=dialog][aria-label="查看大图"]'
const dismiss='.el-image-viewer__close,.ant-image-preview-close,.viewer-close,.van-image-preview__close-icon,[aria-label="关闭"],[aria-label="Close"],[title="关闭预览"],[data-preview-close]'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
function unsafe(msg){const e=Error(msg);e.historyFailure=true;throw e}
function selectImage(chat,href){
 const blocked='a,button,form,nav,header,footer,[target],[download],[contenteditable=true],[role=link],[role=menuitem],input,[hidden],[class*="avatar" i],[class*="emoji" i],[class*="face-icon" i],[class*="qrcode" i],[class*="payment" i]'
 const hiddenChild=n=>{const a=n.closest('[aria-hidden=true],[inert]');return a&&a!==chat&&chat.contains(a)}
 const secret=/付款|收款|扫码|转账|验证码|二维码|支付|发票|银行卡|身份证|联系方式|手机号|个人简历|名片|头像|报价单|订单详情|表情|转发|下载|打开链接|删除|撤回|private|avatar|qrcode|payment|sticker|emoji/i
 const bounds=chat.getBoundingClientRect()
 for(const img of chat.querySelectorAll('img')){
  const src=img.currentSrc||img.src||img.getAttribute('data-src')||img.getAttribute('data-original')
  if(src!==href||img.closest(blocked)||hiddenChild(img)||!img.complete||img.naturalWidth<68||img.naturalHeight<68)continue
  let box=img.closest('.ant-image,.el-image,.viewer-image,.van-image[data-preview],[data-preview-image],[data-image-preview],[data-preview="true"],[title="查看大图"],[title="图片预览"],[aria-label="查看大图"],.preview-image,.image-preview-trigger,.chat-img-preview,.image-viewer-trigger')
  if(!box&&img.closest('.msg-item,.message-item,.chat-item,[data-msg-id],[data-message-id],.msg-img,.chat-img')&&/^(?:zoom-in|pointer)$/.test(getComputedStyle(img).cursor))box=img
  if(!box||!chat.contains(box)||box===chat||box.querySelectorAll('img').length>1)continue
  if(img.matches('.el-image__inner')&&!img.matches('.el-image__preview')&&!box.matches('[data-preview="true"],[title="查看大图"],[data-image-preview]')&&getComputedStyle(img).cursor!=='zoom-in')continue
  const msg=img.closest('.msg-item,.message-item,.chat-item,[data-message-id],[data-msg-id]')||box
  const info=[img.alt,img.title,box.title,box.getAttribute('aria-label'),msg.innerText,img.className,box.className]
  if(!src.startsWith('data:'))info.push(src.slice(0,1800))
  if(secret.test(info.join(' ')))continue
  const r=img.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
  if(r.width<60||r.height<60||x<=bounds.left||x>=bounds.right||y<=bounds.top||y>=bounds.bottom)continue
  if(!img.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
  const hit=img.ownerDocument.elementFromPoint(x,y)
  if(!hit||hit.closest(blocked)||hiddenChild(hit)||hit!==img&&(!box.contains(hit)||!hit.closest('.ant-image-mask,.el-image__mask,.preview-mask')))continue
  let danger=false
  for(let n=hit;n&&n!==chat;n=n.parentElement){
   if(n.hasAttribute('onclick')||n.hasAttribute('data-href')||n.hasAttribute('formaction')||n.hasAttribute('href'))danger=true
  }
  if(!danger)return hit
 }
 return null
}
function readLarger(img){
 const w=img.naturalWidth,h=img.naturalHeight
 if(!img.complete||w*h>26000000||Math.max(w,h)<300||Math.min(w,h)<120||!img.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||img.closest('[aria-hidden=true],[hidden],a,button,.viewer-list'))return null
 if(/付款|收款|转账|发票|报价单|银行卡|身份证|二维码|头像|私密|表情|qrcode|avatar/i.test(img.alt+' '+img.title+' '+img.className))return null
 const b=img.getBoundingClientRect(),doc=img.ownerDocument
 if(b.width<110||b.height<110||doc.elementFromPoint(b.left+b.width/2,b.top+b.height/2)!==img)return null
 const factor=Math.min(1,2900/Math.max(w,h)),c=doc.createElement('canvas')
 c.width=Math.round(w*factor);c.height=Math.round(h*factor)
 try{
  const context=c.getContext('2d')
  context.fillStyle='white';context.fillRect(0,0,c.width,c.height)
  context.drawImage(img,0,0,c.width,c.height)
  const result=c.toDataURL('image/png')
  return result.length<=10*1024*1024?{png:result.split(',')[1]}:null
 }catch{
  // A cross-origin preview may only expose its displayed pixels. Never
  // screenshot a dialog, the conversation, or an image with covered edges.
  if(b.width*b.height>6000000||b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight)return null
  for(const x of [.04,.5,.96])for(const y of [.04,.5,.96]){
   if(doc.elementFromPoint(b.left+b.width*x,b.top+b.height*y)!==img)return null
  }
  return {screen:true}
 }
}
async function openPreview(b,chat,href,check){
 if(typeof check!=='function'||!b?.p||!href)return null
 let visited=attempted.get(check)
 if(!visited){visited=new Set();attempted.set(check,visited)}
 if(visited.size>=12||visited.has(href))return null
 await b.gate()
 const handle=await chat.evaluateHandle(selectImage,href,{timeout:1100}).catch(()=>null)
 if(!handle)return null
 const elem=handle.asElement()
 if(!elem){await handle.dispose();return null}
 let opened=false,buf=null,frame,roots,prior
 const visible=async()=>{
  for(const r of roots){
   const modal=r.locator('css=:is('+overlays+'):visible').first()
   if(await modal.isVisible().catch(()=>false))return modal
  }
  return null
 }
 try{
  frame=await elem.ownerFrame()
  if(!frame)return null
  roots=frame===b.p.mainFrame()?[frame]:[frame,b.p.mainFrame()]
  prior=roots.map(r=>r.url())
  if(await visible())return null
  if(!await check())unsafe('打开通知图片前未能核对客户，已跳过')
  if(!await elem.evaluate((n,source)=>{
   const img=n.tagName==='IMG'?n:n.closest('.ant-image,.el-image,.image-preview-trigger')?.querySelector('img')
   return n.isConnected&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
    img&&(img.currentSrc||img.src||img.getAttribute('data-src')||img.getAttribute('data-original'))===source
  },href))return null
  visited.add(href)
  opened=true
  await elem.click({timeout:1400})
  let modal
  for(let i=0;i<15;i++){
   modal=await visible()
   if(modal)break
   await wait(120)
  }
  if(modal){
   const image=modal.locator('img:visible')
   for(let i=0;i<18&&!buf;i++){
    await wait(170)
    const ids=await image.evaluateAll(nodes=>nodes.map((im,i)=>[im,i]).filter(([n])=>!n.closest('.viewer-list,[aria-hidden=true]')&&n.width>=110&&n.height>=110&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})).map(a=>a[1]))
    if(ids.length!==1)continue
    const pic=image.nth(ids[0]),r=await pic.evaluate(readLarger,undefined,{timeout:800})
    if(r?.png)buf=Buffer.from(r.png,'base64')
    if(r?.screen)buf=await pic.screenshot({type:'png',animations:'disabled',timeout:1900})
   }
  }
 }catch(err){
  if(err.historyFailure)throw err
  buf=null
 }finally{
  await handle.dispose().catch(()=>{})
  if(opened){
   if(roots.some((r,i)=>r.isDetached()||r.url()!==prior[i]))unsafe('图片预览时页面位置发生变化，暂停读取此客户')
   const modal=await visible()
   if(modal){
    const x=modal.locator('css=:is('+dismiss+'):visible').first()
    const safe=await x.evaluate(e=>!e.closest('form,a,[contenteditable=true]')&&!/提交|转发|交易|确认|下载|付款|删除/.test(e.innerText||''),undefined,{timeout:450}).catch(()=>false)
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
