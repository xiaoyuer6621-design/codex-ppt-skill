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
 // Playwright serializes this function. Every enclosing host must be unobstructed.
 function hitAt(n,x,y){
  const tree=n.getRootNode()
  if(tree===n.ownerDocument)return tree.elementFromPoint(x,y)
  if(tree.mode!=='open'||!tree.host||!tree.elementFromPoint||hitAt(tree.host,x,y)!==tree.host)return null
  return tree.elementFromPoint(x,y)
 }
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
  const node=hitAt(n,x,y)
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
  await readCompact(b,chat,root,verify,files,warnings,checked)
  return checked.size
 }finally{await root.dispose().catch(()=>{})}
}
// Compact file bubbles can contain an icon, a clipped name and a size only.
// Find the real bubble around a size label, never an arbitrary message link.
// This function is serialized into the owning frame.
function compactCards(root,{day,expected,focus,select}){
 // Playwright serializes this function. Every enclosing host must be unobstructed.
 function hitAt(n,x,y){
  const tree=n.getRootNode()
  if(tree===n.ownerDocument)return tree.elementFromPoint(x,y)
  if(tree.mode!=='open'||!tree.host||!tree.elementFromPoint||hitAt(tree.host,x,y)!==tree.host)return null
  return tree.elementFromPoint(x,y)
 }
 if(!root.isConnected||day&&day.root!==root)return select?null:[]
 const owned=day?new Set(day.nodes):null,box=root.getBoundingClientRect(),doc=root.ownerDocument
 const forbidden='form,header,nav,footer,blockquote,[hidden],[inert],.quote,.quoted,.reply-preview,.forward-message,[role=menu],[role=dialog],[aria-disabled=true],[disabled],[contenteditable=true],[target],input,textarea,select,iframe,.avatar,.emoji'
 const out='[data-sender=staff],[data-role=staff],[data-direction=out],.outgoing,.from-staff,.message-right,.msg-right,.chat-right'
 const incoming='[data-sender=customer],[data-role=customer],[data-direction=in],.incoming,.received,.from-customer,.message-left,.msg-left,.chat-left'
 const card='[data-filename],[data-file-name],[data-file-id],[data-file-type],[class*="file" i],[class*="attach" i]'
 const controls='a,button,[role=button],[role=menuitem],[tabindex="0"],[data-action],[title*="下载"],[aria-label*="下载"],[class*="download" i]'
 const unsafe=/转发|删除|导出|撤回|付[款费]|收款|转账|支付|发票|收据|报价|开户|银行|客户信息|学员名单|参赛名单|报名表|身份证|个人简历|信息表|二维码|通讯录|下载中心|批量|链接|扫一扫|分享|购买|交易|发送给|登录|复制|打开网页|打开网址|小程序|确认操作|授权登录|加好友|进群|加入群|红包|优惠券|https?:\/\/|javascript:|[\\<>|*?]|\.(?:exe|bat|msi|vbs|js|com|scr|cmd|ps1|hta|lnk|html?|docm|xlsm)\b/i
 const extension=/\.(docx?|pdf|zip)$/i
 const sizeRe=/(?:\d{1,6}(?:\.\d{1,3})?)\s*(?:kb|mb|gb|kib|mib|gib|字节|兆|k|m|b)(?![a-z0-9])/ig
 const action=/^(?:下载|下载文件|下载附件|文件下载|附件下载|保存到本机|下载原文件|下载原件|立即下载|下载到本地|download)$/i
 const clean=v=>String(v||'').normalize('NFKC').trim().replace(/[\u200b-\u200f\ufeff]/g,'')
 const sameDay=n=>root.contains(n)&&(!owned||owned.has(n))
 const visible=n=>{
  if(!n?.isConnected||!sameDay(n)||n.closest(forbidden)||n.closest(out))return false
  const hidden=n.closest('[aria-hidden=true]')
  if(hidden&&root.contains(hidden))return false
  if(n.checkVisibility&&!n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))return false
  const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
  if(r.width<3||r.height<3||x<box.left||x>=box.right||y<box.top||y>=box.bottom)return false
  return n.contains(hitAt(n,x,y))
 }
 const link=n=>{
  const a=n.closest('a[href]')
  if(!a)return ''
  if(!a.hasAttribute('download')||a.hasAttribute('target')||!a.getAttribute('href')?.trim())return null
  try{
   const u=new URL(a.href)
   if(u.origin!==location.origin||u.username||u.password||!['https:','http:','blob:'].includes(u.protocol))return null
   return u.href
  }catch{return null}
 }
 // In some templates only a background, mask or SVG identifies the file.
 // The image is never requested here. A generic icon needs the geometry of a
 // document tile and a separate filename and size, in a verified incoming row.
 const typeFrom=s=>{
  const kind=s.toLowerCase().match(/(?:^|[^a-z]|file)(pdf|word|docx?|zip|msword|x-zip-compressed)(?=[^a-z]|$)/)?.[1]
  return kind?(/doc|word/.test(kind)?'word':kind.includes('zip')?'zip':'pdf'):''
 }
 const rows=[],cards=new Set()
 const textWalker=doc.createTreeWalker(root,NodeFilter.SHOW_TEXT)
 for(let tn=textWalker.nextNode();tn&&rows.length<20;tn=textWalker.nextNode()){
  const starting=tn.parentElement
  if(!starting||starting===root||!sameDay(starting)||starting.closest('script,style,'+forbidden+','+out))continue
  const raw=clean(tn.data)
  if(!raw.match(sizeRe)&&!(/^\d{1,6}(?:\.\d{1,3})?$/.test(raw)&&clean(starting.parentElement?.textContent).match(sizeRe)))continue
  for(let n=starting,i=0;n&&n!==root&&i<5;n=n.parentElement,i++){
   if(!sameDay(n)||cards.has(n))break
   const r=n.getBoundingClientRect()
   if(r.width<92||r.height<27)continue
   if(r.width>455||r.height>174||n.matches('article,[data-message-id],[data-msg-id],.msg-item,.message-item,.chat-item')&&!n.matches(card))break
   const text=clean(n.innerText)
   const sizes=text.match(sizeRe)||[]
   if(sizes.length!==1||text.length>260||unsafe.test(text))break
   if(!visible(n)||!n.closest(incoming)&&r.left>box.left+box.width*.55)continue
   if(n.querySelector(forbidden)||link(n)===null)break
   const info=[n,...n.querySelectorAll('*')]
   if(info.length>64||info.some(x=>x.matches('a[href]')&&link(x)===null))break
   const types=new Set(),names=new Set(),fragments=new Set()
   let blocked=false,icon=false,tile=null,titleBox=null
   for(const x of info){
    const keys=['title','data-filename','data-file-name','aria-label','alt','download']
    const attrs=keys.map(k=>clean(x.getAttribute(k))).filter(Boolean)
    if(attrs.some(v=>unsafe.test(v))){blocked=true;break}
    const own=[...x.childNodes].filter(t=>t.nodeType===3).map(t=>clean(t.data))
    for(const v of [...attrs,...own]){
     const s=v.replace(sizeRe,'').trim()
     if(!s||s.length>165||unsafe.test(s))continue
     if(extension.test(s)&&!s.includes('...')&&!s.includes('/')){
      names.add(s)
      if(own.includes(v))titleBox=x.getBoundingClientRect()
     }
     else if(s.includes('...')){
      const a=s.split('...')[0].trim()
      if(a.length>=3&&!/[\\/:]/.test(a)){
       fragments.add(a)
       if(own.includes(v))titleBox=x.getBoundingClientRect()
      }
     }
    }
    const meta=['class','data-type','data-file-type','data-ext','data-icon','type','alt','src','xlink:href'].map(k=>x.getAttribute(k)||'')
    if(x.localName==='use')meta.push(x.getAttribute('href')||'')
    const kind=typeFrom(meta.join(' '))
    if(kind)types.add(kind)
    if(x!==n&&x.matches('img,svg,[class*="icon" i]'))icon=true
    if(x===n||x.matches('a,button,[role=button],input')||!x.matches('img,svg,i,span,b,div,em'))continue
    const q=x.getBoundingClientRect()
    if(q.width<15||q.height<19||q.width>70||q.height>80||q.left<r.left-2||q.left>r.left+42)continue
    const css=getComputedStyle(x)
    if(css.visibility==='hidden'||css.display==='none'||Number(css.opacity)<.15)continue
    const ownLabel=clean(x.textContent)
    if(ownLabel&&!/^(?:pdf|zip|word|docx?)$/i.test(ownLabel))continue
    const paint=[css,getComputedStyle(x,'::before'),getComputedStyle(x,'::after')].flatMap(st=>[st.backgroundImage,st.maskImage,st.content])
    const painted=paint.some(v=>v&&/(?:url|gradient)\(/.test(v))
    if(!painted&&!x.matches('img,svg')&&!ownLabel)continue
    for(const v of [ownLabel,...paint]){
     if(!v||v.length>850||/data:/i.test(v))continue
     const k=typeFrom(v.split(/[?#]/)[0])
     if(k)types.add(k)
    }
    icon=true;tile=q
   }
   if(blocked||names.size>1||types.size>1||fragments.size>1)break
   const name=[...names][0]||'',prefix=[...fragments][0]||''
   if(!name&&!prefix)continue
   if(name&&prefix&&!name.startsWith(prefix))break
   const ext=extension.exec(name)?.[1].toLowerCase()
   const type=ext?.startsWith('doc')?'word':ext
   if(type&&types.size&&!types.has(type))break
   const kind=type||[...types][0]||''
   if(!n.matches(card)&&!icon&&!types.size)continue
   if(!kind&&!icon)continue
   const sizeBox=starting.getBoundingClientRect()
   const caption=text.replace(sizeRe,'').replace(/\s+/g,'').replace(/^(pdf|docx?|word|zip)/i,'')
   const onlyDocument=!!(name&&caption===name.replace(/\s+/g,'')||prefix&&caption===prefix.replace(/\s+/g,'')+'...')
   const tileLayout=onlyDocument&&tile&&titleBox&&titleBox.width>0&&tile.right<=titleBox.left+6&&
    titleBox.top<tile.bottom&&titleBox.bottom>=tile.top-10&&
    sizeBox.top>=titleBox.bottom-5&&sizeBox.top<tile.bottom+16&&sizeBox.left>=tile.right-6&&
    r.height>=36&&r.height<=112&&r.width>=122&&r.width<=400&&
    !n.querySelector('a,button,input,textarea,select,[role]:not([role=img]):not([role=presentation]),[tabindex],[data-action],video,iframe,object,embed')&&
    !n.closest('a,[data-href],[data-url],[role=link],[role=menuitem],[role=switch]')&&
    !n.querySelector('[data-url],[data-href],[role=link]')&&
    !!(n.closest(incoming)||r.right<=box.left+box.width*.54)&&
    !!(kind||prefix.length>=5&&/通知|比赛|竞赛|方案|征文|关于|参赛|评选|大赛|活动|材料|附件|要求|文件/.test(prefix))
   const buttons=info.filter(x=>x!==n&&x.matches(controls)&&visible(x))
   const marked=x=>[x.getAttribute('aria-label'),x.title,x.getAttribute('data-action'),x.textContent].some(v=>action.test(clean(v)))||x.matches('a[download][href]')
   const hits=buttons.filter(marked)
   let target=null
   if(hits.length===1&&buttons.every(x=>x===hits[0]||hits[0].contains(x)))target=hits[0]
   else if(!buttons.length&&(marked(n)||n.matches('[role=button],button')||typeof n.onclick==='function'||getComputedStyle(n).cursor==='pointer')&&
     (kind&&(n.matches(card)||types.size&&icon)||tileLayout)&&!n.querySelector('a,button,[role=button],input,textarea,select'))target=n
   if(target&&link(target)===null)target=null
   if(target&&!visible(target))target=null
   const id=n.closest('[data-message-id],[data-msg-id],[data-msgid]')
   const mid=id&&(id.getAttribute('data-message-id')||id.getAttribute('data-msg-id')||id.getAttribute('data-msgid'))
   // On a document scroller the root and its cards move together.
   const position=mid||Math.round((r.top-box.top+(root===doc.scrollingElement?0:root.scrollTop))/4)
   const key=['card',position,prefix||name,sizes[0]].join('|')
   const meta={key,name,prefix,kind,href:target?link(target):'',clickable:!!target}
   if(select){
    if(key!==expected.key||focus&&n!==focus)break
    if(expected.kind&&kind!==expected.kind||expected.name&&name!==expected.name)return null
    if(select==='card')return n
    if(select==='status')return meta
    if(select==='click'&&target&&expected.href===meta.href)return target
    return null
   }
   rows.push(meta);cards.add(n);break
  }
 }
 return select?null:rows
}
async function compactBytes(raw,ext){
 if(ext==='.pdf')return raw.toString('ascii',0,5)==='%PDF-'
 if(ext==='.doc')return raw.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex'))
 if(!['.docx','.zip'].includes(ext)||raw.readUInt32LE(0)!==0x04034b50)return false
 let zip
 try{
  zip=await fromBufferPromise(raw,{lazyEntries:true,validateEntrySizes:true,strictFileNames:true})
  if(zip.entryCount<1||zip.entryCount>256)return false
  if(ext==='.zip')return true
  let content=false,word=false
  for await(const e of zip.eachEntry()){
   if(e.isEncrypted()||/vbaProject\.bin$/i.test(e.fileName))return false
   if(e.fileName==='[Content_Types].xml')content=true
   if(e.fileName==='word/document.xml')word=true
  }
  return word&&content
 }finally{if(zip?.isOpen)zip.close()}
}
async function readCompact(b,chat,root,verify,files,warnings,checked){
 if(!b.scope?.date||!b.p||!b.gate)return
 const run=(expected=null,focus=null,select='')=>withDay(chat,b.scope,day=>{
  const args={day,expected,focus,select}
  return select==='card'||select==='click'?root.evaluateHandle(compactCards,args):root.evaluate(compactCards,args)
 })
 const options=await run().catch(()=>null)
 if(!options)return
 checked.compact??=new Set()
 for(const meta of options){
  if(checked.size>=12||files.length>=24){warnings.push('文件卡片超出本次读取限额，待核实');break}
  if(checked.compact.has(meta.key)||meta.name&&(privateName.test(meta.name)||checked.has(meta.name)||checked.addedNames?.has(meta.name)))continue
  await b.gate()
  await verify()
  let handle,element,d,buffer,ext,actual,url
  try{
   handle=await run(meta,null,'card')
   const card=handle.asElement()
   if(!card)continue
   checked.compact.add(meta.key)
   b.log?.('发现带大小的文件卡片，正在核对下载入口')
   await card.hover({timeout:1300})
   await new Promise(resolve=>setTimeout(resolve,300))
   await verify()
   const status=await run(meta,card,'status')
   if(!status?.clickable){warnings.push('发现文件卡片，未找到可核实的下载入口，待核实');continue}
   if(status.name&&(checked.has(status.name)||checked.addedNames?.has(status.name)))continue
   element=await run(status,card,'click')
   const target=element.asElement()
   if(!target)throw Error('changed')
   checked.add(meta.key)
   const before=await root.evaluate(n=>location.origin)
   const event=b.p.waitForEvent('download',{timeout:9000}).catch(()=>null)
   await target.click({timeout:1800})
   d=await event
   if(!d)throw Error('missing')
   url=new URL(d.url())
   const allowedHosts=String(b.c?.allowedHosts||'').split(/[\s,，]+/).filter(Boolean)
   if(status.href&&url.href!==status.href||url.username||url.password||!['https:','http:','blob:'].includes(url.protocol)||
      url.origin!==before&&!(url.protocol==='https:'&&allowedHosts.includes(url.host)))throw Error('source')
   actual=d.suggestedFilename().normalize('NFKC')
   ext=extname(actual).toLowerCase()
   if(basename(actual)!==actual||privateName.test(actual)||!/^[^\\/:\x00-\x1f\x7f*?"<>|\u202a-\u202e\u2066-\u2069]{1,165}\.(pdf|docx?|zip)$/i.test(actual)||
    status.name&&actual.toLowerCase()!==status.name.toLowerCase()||status.prefix&&!actual.toLowerCase().startsWith(status.prefix.toLowerCase())||
    status.kind&&status.kind!==(ext.startsWith('.doc')?'word':ext.slice(1)))throw Error('name')
   const timer=setTimeout(()=>d.cancel().catch(()=>{}),20000)
   try{
    const stream=await d.createReadStream(),chunks=[]
    let n=0
    for await(const chunk of stream){
     if((n+=chunk.length)>16*MB){stream.destroy();throw Error('limit')}
     chunks.push(chunk)
    }
    const raw=Buffer.concat(chunks)
    if(!n||files.reduce((sum,x)=>sum+x.buffer.length,n)>36*MB||!await compactBytes(raw,ext))throw Error('format')
    buffer=raw
   }finally{clearTimeout(timer)}
  }catch(err){
   if(err.historyFailure)throw err
   if(d)await d.cancel().catch(()=>{})
   const reason=({
    changed:'文件卡片在加载中发生变化',
    missing:'点击后未收到浏览器下载，可能只打开了预览或文件已过期',
    source:'下载来源不符或域名未授权，请核对芝麻的附件域名',
    name:'下载文件名或后缀与聊天卡片不符',
    format:'文件内容与格式不符、文件损坏或本次附件总量超过 36 MB',
    limit:'单份附件超过 16 MB'
   })[err.message]||'未能读取附件'
   warnings.push('文件卡片下载失败，'+reason+'，未上传该附件')
  }finally{
   if(d)await d.delete().catch(()=>{})
   if(handle)await handle.dispose().catch(()=>{})
   if(element)await element.dispose().catch(()=>{})
  }
  await verify()
  if(!buffer)continue
  checked.addedNames??=new Set()
  checked.addedNames.add(actual)
  checked.urls.add(url.href)
  if(!files.some(x=>x.buffer.equals(buffer))){
   files.push({name:'文件卡片'+(files.length+1)+ext,buffer})
   b.log?.('已核对并下载 '+ext.slice(1).toUpperCase()+' 文件，待分析')
  }
 }
}

module.exports={expand,readCards}
