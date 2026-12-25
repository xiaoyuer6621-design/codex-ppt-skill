'use strict'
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
// Use only a button explicitly labelled "Download" inside an individual file card.
// Never click arbitrary message links, document previews or the global export menu.
function cardInfo(el){
 if(el.closest('[hidden],[aria-hidden=true],[inert]')||el.checkVisibility&&!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))return null
 const label=(el.getAttribute('aria-label')||el.title||el.innerText||'').trim()
 if(!/^(?:下载|下载文件|下载附件|保存到本机|下载原文件|下载原件|立即下载)$/.test(label)||
 el.closest('a[href]:not([href="#"]),form,header,footer,nav,[aria-disabled=true],[contenteditable=true]')||el.matches('[disabled]'))return null
 for(let q=el.parentElement,i=0;q&&i<4;q=q.parentElement,i++){
  const box=q.getBoundingClientRect(),txt=q.innerText||''
  if(box.height>245||txt.length>350||/转发|导出聊天|删除|收款|付款|转账|批量|下载中心|打开链接|[收付]据|报价|发票|身份证|通讯录|报名表|个人简历|二维码/.test(txt))return null
  const hits=txt.match(/[^\r\n\\/:*?"<>|]{1,130}\.(?:docx?|pdf|pptx|xlsx|zip|txt|jpe?g|webp|png)\b/gi)
  if(hits?.length===1&&!q.querySelector('input,textarea,a[download]'))return hits[0].trim()
 }
 return null
}
async function readCards(b,chat,files,warnings,seen){
 const candidates=chat.locator('button,[role=button],a:not([href]),[aria-label*="下载"],[title*="下载"],span:text-is("下载"),div:text-is("下载")')
 const count=Math.min(60,await candidates.count())
 const checked=seen||new Set()
 for(let i=0;i<count&&files.length<24;i++){
  await b.gate()
  const el=candidates.nth(i)
  if(!await el.isVisible().catch(()=>false))continue
  if(seen){
   const [box,area]=await Promise.all([el.boundingBox({timeout:850}).catch(()=>null),chat.boundingBox({timeout:850}).catch(()=>null)])
   if(!box||!area||box.y+box.height<=area.y||box.y>=area.y+area.height)continue
  }
  const name=await el.evaluate(cardInfo,undefined,{timeout:1200}).catch(()=>null)
  if(!name||privateName.test(name)||checked.has(name))continue
  checked.add(name)
  if(checked.size>12){warnings.push('文件卡片超出本次读取限额');break}
  const ext=extname(name).toLowerCase()
  let d
  try{
   if(await el.evaluate(cardInfo)!==name)throw Error('changed')
   const event=b.p.waitForEvent('download',{timeout:5500}).catch(()=>null)
   await el.click({timeout:3000})
   d=await event
   if(!d)throw Error('no file')
   const actual=basename(d.suggestedFilename()).normalize('NFKC')
   if(extname(actual).toLowerCase()!==ext||actual.toLowerCase()!==name.normalize('NFKC').toLowerCase()||privateName.test(actual))throw Error('name')
   const timeout=setTimeout(()=>d.cancel().catch(()=>{}),20000)
   try{
    const stream=await d.createReadStream(),chunks=[]
    let bytes=0
    for await(const chunk of stream){
     if((bytes+=chunk.length)>16*MB){stream.destroy();throw Error('limit')}
     chunks.push(chunk)
    }
    const buffer=Buffer.concat(chunks)
    if(!bytes||/^\s*(?:<!doctype|<html|<script|<svg)/i.test(buffer.toString('utf8',0,160))||files.reduce((n,x)=>n+x.buffer.length,bytes)>36*MB)throw Error('bad')
    if(!files.some(x=>x.buffer.equals(buffer)))files.push({name:'文件卡片'+(files.length+1)+ext,buffer})
   }finally{clearTimeout(timeout)}
  }catch{warnings.push('文件卡片下载失败或文件名不符，未上传该附件')}
  finally{if(d)await d.delete().catch(()=>{})}
 }
 return checked.size
}
module.exports={expand,readCards}
