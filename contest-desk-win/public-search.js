'use strict'
// Only a short, approved contest query goes to Baidu. Use a clean browser
// process with no shared cookies, clipboard, UI, login or referrer from chat.
const https=require('node:https')
const dns=require('node:dns')
const {isIPv4}=require('node:net')
const {chromium}=require('playwright-core')
const {expand}=require('./materials.js')
const {LocalAnalyzer}=require('./local.js')
const {queryFor,verifyNotice}=require('./public-title.js')
const MB=1024*1024
function safeUrl(raw,base){
 try{
  if(!raw||raw.length>2600||/[\u0000-\u001f\\]/.test(raw))return null
  const u=new URL(raw,base)
  if(u.username||u.password||u.port||!/^https?:$/.test(u.protocol))return null
  u.protocol='https:';u.hash=''
  if(!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:gov|edu)\.cn$/.test(u.hostname))return null
  if([...u.searchParams.keys()].some(s=>/ticket|token|session|sign|auth|password|secret|callback|redirect|returnurl|access.?key/i.test(s)))return null
  if(/\.(exe|cmd|bat|js|ps1|scr|rar|vbs|msi|html?\.\w+)$/i.test(u.pathname))return null
  return u
 }catch{return null}
}
function jump(raw){
 try{
  const u=new URL(raw,'https://www.baidu.com')
  if(u.protocol==='https:'&&u.host==='www.baidu.com'&&!u.username&&!u.password&&u.pathname==='/link'&&u.searchParams.get('url')&&u.href.length<3800)return u
 }catch{}
 return null
}
function public4(ip){
 if(!isIPv4(ip))return false
 const [a,b,c]=ip.split('.').map(Number)
 return a!==0&&a!==10&&a!==127&&a<224&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&
  !(a===100&&b>=64&&b<=127)&&!(a===192&&(b===168||b===0||b===88&&c===99))&&
  !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113)
}
function lookup(host,opts,callback){
 dns.lookup(host,{family:4,all:true},(err,list)=>{
  if(err||!list?.length||list.some(x=>!public4(x.address)))return callback(Error('address'))
  if(opts.all)return callback(null,list)
  callback(null,list[0].address,4)
 })
}
// Resolve and check each destination again, including redirects. Stream
// responses with both per-file and aggregate limits. Never execute site code.
async function get(url,limit){
 return new Promise((resolve,reject)=>{
  const req=https.get(url,{agent:false,lookup,family:4,signal:AbortSignal.timeout(10000),
   headers:{Accept:'text/html,application/pdf,application/msword,*/*;q=0.5','Accept-Encoding':'identity'}},res=>{
    const bad=()=>{res.destroy();reject(Error('unavailable'))}
    if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){
     resolve({location:res.headers.location});res.destroy();return
    }
    if(res.statusCode!==200||Number(res.headers['content-length'])>limit||
     res.headers['content-encoding']&&!/^identity$/i.test(res.headers['content-encoding']))return bad()
    const chunks=[];let n=0
    res.on('error',reject)
    res.on('data',b=>{if((n+=b.length)>limit)return bad();chunks.push(b)})
    res.on('end',()=>resolve({buffer:Buffer.concat(chunks),type:res.headers['content-type']||'',disposition:res.headers['content-disposition']||''}))
   })
  req.on('error',reject)
 })
}
function decode(data,type=''){
 const enc=/gb2312|gbk|gb18030/i.test(type+' '+data.toString('latin1',0,1000))?'gb18030':'utf-8'
 return new TextDecoder(enc).decode(data)
}
function fileKind(r,url){
 const b=r.buffer
 if(!b||b.length<8)return ''
 if(b.toString('latin1',0,5)==='%PDF-')return 'pdf'
 if(b.toString('hex',0,8)==='d0cf11e0a1b11ae1')return 'doc'
 if(b.toString('hex',0,4)==='504b0304'){
  if(/\.zip(?:[?#]|$)/i.test(url))return 'zip'
  if(/\.docx\b|wordprocessingml/i.test(url+' '+r.disposition+' '+r.type)||b.includes(Buffer.from('word/document.xml')))return 'docx'
  return 'zip'
 }
 return ''
}
function parseResults(){
 if(/百度安全验证|访问验证|请完成验证|请输入验证码/.test(document.title+' '+(document.body?.innerText||'').slice(0,360)))return {blocked:true,items:[]}
 const items=[]
 for(const link of document.querySelectorAll('#content_left h3 a, #content_left a[class*="title"],.c-container h3 a,.result h3 a')){
  const row=link.closest('[mu],.result,.result-op,.c-container')||link.parentElement
  if(row?.querySelector('[data-tuiguang],.ec-tuiguang')||/(?:^|\n)(?:广告|推广)\s*$/.test(row.innerText||''))continue
  let tools={}
  try{tools=JSON.parse(row.querySelector('[data-tools]')?.getAttribute('data-tools')||'{}')}catch{}
  const urls=[row.getAttribute('mu'),link.getAttribute('data-landurl'),row.getAttribute('data-landurl'),tools.url,link.href].filter(x=>typeof x==='string'&&x.length<3800)
  if(urls.length)items.push({urls})
  if(items.length>=12)break
 }
 return {items,blocked:false,empty:/抱歉，没有找到|没有找到相关结果|没有找到与.{0,80}相关的/.test(document.body?.innerText||'')}
}
function extractLinks(html){
 const doc=new DOMParser().parseFromString(html,'text/html')
 const links=[]
 for(const a of doc.querySelectorAll('a[href]')){
  const href=a.getAttribute('href')?.trim(),label=(a.textContent||'')+' '+(a.title||'')
  if(!href||href.length>2000||/获奖名单|公示名单|人员名单|通讯录|成绩表|报名表|信息表|汇总表|推荐表/.test(label))continue
  if(!/\.(pdf|docx?|zip)(?:$|[?#\s])|下载|附件|通知原文|原文文件/i.test(href+' '+label))continue
  links.push({href,score:(/关于|通知|方案|规程/.test(label)?4:0)+(/\.pdf/i.test(href+label)?2:0)})
  if(links.length>=75)break
 }
 return links.sort((a,b)=>b.score-a.score).map(x=>x.href).slice(0,8)
}
async function searchPage(browser,query){
 const ctx=await browser.newContext({acceptDownloads:false,serviceWorkers:'block',locale:'zh-CN'})
 try{
  await ctx.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url())
   if(req.method()!=='GET'||u.protocol!=='https:'||u.port||u.username||u.password||
      !/(^|\.)(baidu\.com|bdstatic\.com)$/.test(u.hostname)||!['document','script','stylesheet','xhr','fetch'].includes(req.resourceType()))return route.abort()
   return route.continue()
  })
  const page=await ctx.newPage()
  const res=await page.goto('https://www.baidu.com/s?wd='+encodeURIComponent(query),{waitUntil:'domcontentloaded',timeout:18000})
  if(!res?.ok()||new URL(page.url()).hostname!=='www.baidu.com')return {blocked:true,items:[]}
  await page.waitForSelector('#content_left h3 a,.result h3 a,.c-container h3 a',{state:'attached',timeout:2600}).catch(()=>{})
  return await page.evaluate(parseResults)
 }finally{await ctx.close()}
}
class PublicSearch{
 constructor(c,log=()=>{},gate=async()=>{},io={}){
  this.c=c;this.log=log;this.gate=gate;this.io=io;this.cache=new Map();this.last=0
 }
 async browser(){
  if(!this.session)this.session=await chromium.launch({channel:this.c.browser||'msedge',headless:true})
  return this.session
 }
 async close(){await this.session?.close().catch(()=>{});this.session=null;this.cache.clear()}
 async links(html){
  if(this.io.links)return this.io.links(html)
  if(!this.reader){
   const ctx=await (await this.browser()).newContext({serviceWorkers:'block',javaScriptEnabled:false,acceptDownloads:false})
   await ctx.route('**/*',r=>r.abort())
   this.reader=await ctx.newPage()
  }
  return this.reader.evaluate(extractLinks,html)
 }
 async lookup(c){
  const cacheKey=JSON.stringify(c)
  if(this.cache.has(cacheKey))return this.cache.get(cacheKey)
  if(this.blocked)return {reason:'百度要求验证或搜索页不可用，本次暂停搜索，未上传截图'}
  if(!c.query||c.query.length>130||/[\r\n@:\/\\]|\d{6}/.test(c.query))return {reason:'标题不适合公开检索，未上传截图'}
  const http=this.io.get||get
  let failed=false
  const seen=new Set()
  let bytes=0,files=0,requests=0
  const visit=async(raw,nested=false)=>{
   let u=safeUrl(raw)||(!nested&&jump(raw))
   for(let i=0;u&&i<5;i++){
    if(bytes>=48*MB||files>=8||requests>=24||seen.has(u.href))return
    seen.add(u.href)
    const isJump=!!jump(u.href),cap=isJump?128*1024:Math.min(16*MB,48*MB-bytes)
    let r
    await this.gate()
    try{requests++;r=await http(u,cap)}catch{failed=true;return}
    if(r.location){u=safeUrl(r.location,u)||(isJump&&jump(r.location));continue}
    if(!r.buffer||r.buffer.length>cap)return
    bytes+=r.buffer.length
    if(isJump){
     const link=decode(r.buffer).match(/(?:location\.replace\s*\(|location(?:\.href)?\s*=|URL\s*=)\s*["']?(https?:\/\/[^\s"'<>]+?)(?:["'<>\s])/i)?.[1]
     u=safeUrl(link);continue
    }
    const kind=fileKind(r,u.href)
    if(kind){
     files++
     const file={name:'公开比赛通知.'+kind,buffer:r.buffer}
     const pack=kind==='zip'?await expand({files:[file],warnings:[]}):{files:[file]}
     for(const f of pack.files.slice(0,8)){
      if(!/\.(?:docx?|pdf)$/i.test(f.name)||fileKind({buffer:f.buffer},f.name)!==f.name.split('.').pop().toLowerCase())continue
      const audit=new LocalAnalyzer(this.c,this.log,this.gate)
      let matches=false
      const result=await audit.analyze({files:[f],warnings:[]},(_,body)=>{matches=verifyNotice(c,body)})
      if(!matches||result.records.length!==1||result.warnings.length)continue
      const row=result.records[0]
      if(!row.比赛年份||!verifyNotice(c,[row.比赛名称,row.需要制作的内容,row.fileEvidence[0].requirement,row.参赛对象,row.作品提交截止时间].filter(Boolean).join('\n')))continue
      const publicSource=u.href
      row.备注='百度检索，已核对公开原件。'+row.备注
      return {file:{...f,publicSource},record:row}
     }
     return
    }
    if(nested||r.buffer.length>3*MB||!(/html/i.test(r.type)||/<(?:html|!doctype|head)/i.test(r.buffer.toString('utf8',0,600))))return
    const list=await this.links(decode(r.buffer,r.type))
    for(const item of list){
     const url=safeUrl(item,u)
     if(!url)continue
     const hit=await visit(url.href,true)
     if(hit)return hit
    }
    return
   }
  }
  const pause=Math.max(0,this.last+2300-Date.now())
  if(pause&&!this.io.search)await new Promise(r=>setTimeout(r,pause))
  await this.gate()
  try{
   this.last=Date.now()
   const result=await (this.io.search?this.io.search(c.query):searchPage(await this.browser(),c.query))
   if(result.blocked||!result.items?.length&&!result.empty){
    this.blocked=true
    return {reason:'百度要求验证或搜索页不可用，未取得公开文件，未上传截图'}
   }
   for(const item of result.items.slice(0,10)){
    const direct=item.urls.map(x=>safeUrl(x)).find(Boolean)
    const chosen=direct||item.urls.map(jump).find(Boolean)
    if(!chosen)continue
    const hit=await visit(chosen.href)
    if(hit){
     if(this.cache.size<10&&hit.file.buffer.length<3*MB)this.cache.set(cacheKey,hit)
     return hit
    }
   }
   return {reason:failed?'百度结果中的来源未能完整访问，未核实原文件，未上传截图':'百度未找到可核实的同一比赛原文件，已跳过图片，未上传'}
  }catch{
   await this.gate()
   return {reason:'百度搜索或原文件读取失败，未上传截图'}
  }
 }
}
const isImage=f=>/\.(?:png|jpe?g|webp|bmp|gif|tiff?|avif|heic)$/i.test(f.name)
async function resolvePictures(rec,finder,read){
 const shots=rec.files.filter(isImage),direct=rec.files.filter(f=>!isImage(f))
 const out={rec:{...rec,files:direct},hits:[],notes:[],count:shots.length,queries:0,misses:0}
 if(!shots.length)return out
 if(finder.c.baidu===false){
  out.notes.push('已关闭百度查原件，图片仅作线索，未上传');out.misses=shots.length;return out
 }
 const analyzer=read||new LocalAnalyzer(finder.c,finder.log,finder.gate)
 const candidates=new Map()
 const a=await analyzer.analyze({files:shots,warnings:[]},(i,body)=>{
  const c=queryFor(body)
  if(c?.query)candidates.set(JSON.stringify(c),c)
 })
 const msg=rec.imageStats?.cue||rec.imageStats?.near?'客户提到了文件要求。':''
 if(!candidates.size){
  out.misses=shots.length
  out.notes.push(msg+'已取得 '+shots.length+' 张图片，没认清可检索的比赛名称和年份或届次，未向百度发送内容，未上传截图')
  const technical=a.warnings.find(x=>/超限|加密|模糊|私人资料|解析未完成/.test(x))
  if(technical)out.notes.push(technical)
  return out
 }
 for(const c of candidates.values()){
  await finder.gate()
  if(out.queries>=5){out.misses++;out.notes.push('该对话有更多不同的截图标题，超过 5 个的部分待核实，未上传');break}
  finder.log('正在用比赛标题关键词搜索百度，核对公开文件')
  out.queries++
  const hit=await finder.lookup(c)
  await finder.gate()
  if(!hit.file||!hit.record){out.misses++;out.notes.push(hit.reason);continue}
  if(!safeUrl(hit.file.publicSource)||!/^.+\.(?:docx?|pdf)$/i.test(hit.file.name)){out.misses++;out.notes.push('原件来源不符合要求，已跳过');continue}
  if(direct.some(x=>x.buffer.equals(hit.file.buffer))||out.hits.some(x=>x.file.buffer.equals(hit.file.buffer))){
   out.notes.push('百度找到的原文件与已有材料相同，未重复添加');continue
  }
  out.hits.push(hit)
  out.notes.push('已从 '+new URL(hit.file.publicSource).hostname+' 核实公开比赛文件，将使用原件，跳过客户截图')
 }
 return out
}
function mergePublic(bundle,answer){
 const rec={...bundle.rec,files:[...bundle.rec.files]}
 const records=[...answer.records]
 for(const {file,record} of bundle.hits){
  const i=rec.files.length
  rec.files.push(file)
  records.push({...record,fileIndexes:[i],fileEvidence:record.fileEvidence.map(v=>({...v,fileIndex:i}))})
 }
 return {rec,answer:{records,warnings:[...new Set([...bundle.notes,...answer.warnings])]}}
}
module.exports={PublicSearch,resolvePictures,mergePublic,isImage,safeUrl,public4,parseResults,extractLinks,searchPage}
