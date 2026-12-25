'use strict'
const {withDay,visibleControls}=require('./day-guard.js')
const {crc32}=require('node:zlib')
const {fromBufferPromise}=require('yauzl')
const {extname,basename}=require('node:path')
const MB=1024*1024
const allowed=/\.(?:docx?|pptx|xlsx|pdf|txt|jpe?g|png|webp)$/i
const privateName=/身份证|收款|付款|收据|转账|发票|报价|二维码|银行|个人简历|通讯录|客户信息|学员名单|参赛名单|报名表|信息表|照片集|支付/
async function expand(rec,log=()=>{}){
 const out=[],warnings=new Set(rec.warnings||[])
 let remaining=36*MB
 const add=f=>{
  if(out.length>=24||f.buffer.length>remaining){warnings.add('材料总量超限，部分文件未解析');return}
  if(out.some(a=>a.buffer.equals(f.buffer)))return
  remaining-=f.buffer.length
  out.push(f)
 }
 for(const f of rec.files){
  if(!/\.zip$/i.test(f.name)){add(f);continue}
  let z,n=0
  const before=out.length
  try{
   z=await fromBufferPromise(f.buffer,{lazyEntries:true,validateEntrySizes:true,strictFileNames:true})
   if(z.entryCount>256)throw Error('count')
   for await(const e of z.eachEntry()){
    const nm=e.fileName
    if(nm.endsWith('/')||/(?:^|\/)(?:\.|__MACOSX|~\$)/.test(nm)||privateName.test(nm))continue
    if(e.isEncrypted()){warnings.add('ZIP 内有加密文件，未解析');continue}
    if(!allowed.test(nm)||((e.externalFileAttributes>>>16)&0xf000)===0xa000)continue
    if(++n>20||out.length>=24||e.uncompressedSize>Math.min(remaining,16*MB)||e.uncompressedSize>Math.max(1,e.compressedSize)*260){warnings.add('ZIP 解包超限，部分文件未解析');break}
    const parts=[];let size=0
    for await(const chunk of await z.openReadStreamPromise(e)){
     if((size+=chunk.length)>e.uncompressedSize)throw Error('bounds')
     parts.push(chunk)
    }
    const buffer=Buffer.concat(parts)
    if(size!==e.uncompressedSize||crc32(buffer)!==e.crc32)throw Error('invalid')
    if(size)add({name:'压缩包内文件'+n+extname(nm).toLowerCase(),buffer,fromZip:true})
   }
  }catch{warnings.add('ZIP 无法完整解析，可能已损坏或加密')}
  finally{if(z?.isOpen)z.close()}
  if(out.length===before)warnings.add('ZIP 内没有新增的可读材料')
  log('ZIP 中提取 '+(out.length-before)+' 个可读文件，逐件核对')
 }
 return {...rec,files:out,warnings:[...warnings]}
}
// Only native same-origin download anchors or explicitly labelled file controls.
// Accessibility attributes on a containing desktop shell do not establish whether
// a card is visible. Validate its real geometry and hit target within this chat.
function cardInfo(el,{root,hover,day}){
 if(day&&(day.root!==root||!day.nodes.includes(el)))return null
 if(!root?.contains(el)||el===root||el.closest('[hidden],[inert],form,header,footer,nav,[aria-disabled=true],[contenteditable=true],[disabled],[target],input,textarea,[href^="javascript:"]'))return null
 const anchor=el.closest('a[href]')
 const match=/^(?:下载|下载文件|文件下载|下载附件|附件下载|保存到本机|下载原文件|下载原件|立即下载|下载原图|下载到本地|download)$/i
 const sensitive=/转发|导出聊天|删除|收款|付款|转账|支付|批量|下载中心|打开链接|收据|报价|发票|身份证|通讯录|报名表|个人简历|二维码|银行|参赛名单|信息表/
 const file=/^[^\x00-\x1f\x7f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]{1,160}\.(?:docx?|pdf|pptx|xlsx|zip|txt|jpe?g|webp|png)$/i
 let href='',pathName=''
 if(anchor&&anchor.getAttribute('href')!=='#'){
  if(!anchor.hasAttribute('download')||anchor!==el)return null
  try{
   const u=new URL(anchor.href)
   if(u.username||u.password||u.origin!==location.origin||!['https:','http:','blob:'].includes(u.protocol)||!anchor.getAttribute('href').trim())return null
   href=u.href
   pathName=decodeURIComponent(u.pathname.split('/').pop()||'')
   if(sensitive.test(pathName))return null
  }catch{return null}
 }
 const label=[el.getAttribute('aria-label'),el.title,el.textContent].filter(Boolean).map(t=>t.trim())
 if(!href&&!hover&&!label.some(x=>match.test(x)))return null
 if(label.some(t=>sensitive.test(t)))return null
 const container=el.closest('[data-filename],[data-file-name],.file-card,.file-message,[class*="file-item" i],[class*="fileCard"],[class*="file-wrap" i]')
 const box=root.getBoundingClientRect()
 function check(n){
  if(n.checkVisibility&&!n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))return false
  const b=n.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2
  if(!b.width||!b.height||x<=box.left||x>=box.right||y<=box.top||y>=box.bottom)return false
  const node=n.ownerDocument.elementFromPoint(x,y)
  return !!node&&n.contains(node)&&!node.closest('form,textarea,[contenteditable=true]')&&(!node.closest('a[href]')||hover||node.closest('a[href]')===anchor)
 }
 if(!check(el))return null
 const clean=v=>String(v||'').normalize('NFKC').trim()
 const names=new Set()
 function name(raw){
  const t=clean(raw)
  if(file.test(t)&&!/(?:\.\.\.|…)/.test(t)&&!sensitive.test(t))names.add(t)
 }
 for(let q=el,i=0;q&&q!==root&&i<5;q=q.parentElement,i++){
  const b=q.getBoundingClientRect()
  const txt=q.innerText||q.textContent||''
  if(b.height>275||txt.length>420||sensitive.test(txt)||q.querySelector('input,textarea,[contenteditable=true]'))return null
  for(const n of [q,...q.querySelectorAll('[data-filename],[data-file-name],[title],[download],[aria-label],.filename,.file-name')]){
   for(const attr of ['download','data-filename','data-file-name','title','aria-label']){
    const v=n.getAttribute(attr)
    if(v&&sensitive.test(v))return null
    name(v)
   }
  }
  if(!names.size){
   const walker=q.ownerDocument.createTreeWalker(q,NodeFilter.SHOW_TEXT)
   for(let n=walker.nextNode();n;n=walker.nextNode()){
    if(!n.parentElement.closest('script,style'))for(const v of n.textContent.split(/[\r\n]+/))name(v)
   }
  }
  if(!names.size&&href&&pathName)name(pathName)
  if(names.size>1)return null
  if(names.size===1&&(!container||q===container||!root.contains(container))){
   const filename=[...names][0]
   if(href&&anchor.download&&clean(anchor.download)!==filename)return null
   return {name:filename,href}
  }
 }
 return null
}
const controls='a[download][href],button,[role=button],a:not([href]),a[href="#"],[aria-label*="下载"],[title*="下载"],span:text-is("下载"),div:text-is("下载")'
async function readCards(b,chat,files,warnings,seen,refresh){
 const checked=seen||new Set()
 checked.urls??=new Set()
 checked.hovered??=new Set()
 const root=await chat.elementHandle({timeout:1400}).catch(()=>null)
 if(!root)return checked.size
 const verify=async()=>{
  if(!refresh)return
  if(!await refresh()){
   const e=Error('下载附件时无法确认当前客户，已丢弃本次内容');e.historyFailure=true;throw e
  }
 }
 const info=(node,hover=false)=>withDay(chat,b.scope,day=>node.evaluate(cardInfo,{root,hover,day},{timeout:1050})).catch(()=>null)
 const process=async candidates=>{
  for(const i of await visibleControls(chat,b.scope,candidates,72)){
   if(files.length>=24)break
   await b.gate()
   const el=candidates.nth(i)
   const found=await info(el)
   if(!found||privateName.test(found.name))continue
   const {name,href}=found
   const key=href||name
   if(checked.has(key)||checked.has(name)||checked.urls.has(href))continue
   if(checked.size>=12){warnings.push('文件卡片超出本次读取限额');return}
   await verify()
   const again=await info(el)
   if(!again||again.name!==name||again.href!==href)continue
   checked.add(key)
   const ext=extname(name).toLowerCase()
   let d,buffer
   try{
    const event=b.p.waitForEvent('download',{timeout:11000}).catch(()=>null)
    await el.click({timeout:2300})
    d=await event
    if(!d)throw Error('download')
    const timeout=setTimeout(()=>d.cancel().catch(()=>{}),20000)
    try{
     const actual=d.suggestedFilename().normalize('NFKC')
     if(href&&d.url()!==href||basename(actual)!==actual||actual.toLowerCase()!==name.toLowerCase()||extname(actual).toLowerCase()!==ext||privateName.test(actual)||(ext!=='.zip'&&!allowed.test(actual)))throw Error('name')
     const stream=await d.createReadStream(),chunks=[]
     let bytes=0
     for await(const chunk of stream){
      if((bytes+=chunk.length)>16*MB){stream.destroy();throw Error('limit')}
      chunks.push(chunk)
     }
     const raw=Buffer.concat(chunks)
     if(!bytes||/^\s*(?:<!doctype|<html|<script|<svg)/i.test(raw.toString('utf8',0,160))||files.reduce((n,x)=>n+x.buffer.length,bytes)>36*MB)throw Error('bad')
     buffer=raw
    }finally{clearTimeout(timeout)}
   }catch(err){
    if(err.historyFailure)throw err
    if(d)await d.cancel().catch(()=>{})
    warnings.push('文件卡片下载失败或文件名不符，未上传该附件')
   }finally{if(d)await d.delete().catch(()=>{})}
   await verify()
   if(!buffer)continue
   if(href)checked.urls.add(href)
   checked.addedNames??=new Set()
   checked.addedNames.add(name)
   if(!files.some(x=>x.buffer.equals(buffer))){files.push({name:'文件卡片'+(files.length+1)+ext,buffer});b.log?.('已下载 '+ext.slice(1).toUpperCase()+' 文件，待核实内容')}
  }
 }
 try{
  await process(chat.locator(controls))
  // File attachments with controls mounted only while hovering.
  const cards=chat.locator('.file-card,.file-message,[class*="file-item" i],[class*="fileCard"],[class*="file-wrap" i],[data-filename],[data-file-name]')
  for(const j of await visibleControls(chat,b.scope,cards,48)){
   if(checked.size>=12||checked.hovered.size>=16)break
   const card=cards.nth(j)
   const data=await info(card,true)
   if(!data||checked.has(data.name)||checked.addedNames?.has(data.name)||checked.hovered.has(data.name)||privateName.test(data.name))continue
   checked.hovered.add(data.name)
   await b.gate()
   await verify()
   if(!await card.hover({timeout:900}).then(()=>true,()=>false))continue
   await new Promise(resolve=>setTimeout(resolve,260))
   await process(card.locator(controls))
  }
  return checked.size
 }finally{await root.dispose().catch(()=>{})}
}
module.exports={expand,readCards}
