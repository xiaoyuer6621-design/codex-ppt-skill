'use strict'
const {chromium}=require('playwright-core')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
const fail=m=>{throw Error(m)}
module.exports=class Collector{
 constructor(c,log,gate){this.c=c;this.s=c.selectors||{};this.log=log;this.gate=gate}
 async close(){if(this.ctx)await this.ctx.close().catch(()=>{});this.ctx=this.p=null}
 async open(bg=false){
  const c=this.c,u=new URL(c.url)
  if((u.protocol!=='https:'&&!(u.protocol==='http:'&&u.hostname==='127.0.0.1'))||u.username||u.password)fail('请填写 HTTPS 会话记录网址')
  if(!this.p||this.p.isClosed()){
   await this.close()
   this.ctx=await chromium.launchPersistentContext(c.profileDir,{channel:c.browser||'msedge',headless:bg,acceptDownloads:false,timezoneId:'Asia/Shanghai',viewport:{width:1700,height:960}})
   this.ctx.setDefaultTimeout(9000)
   this.p=this.ctx.pages()[0]||await this.ctx.newPage()
  }
  await this.p.goto(u.href,{waitUntil:'domcontentloaded',timeout:45000})
 }
 root(){return this.s.frame?this.p.frameLocator(this.s.frame):this.p}
 loc(k){return this.root().locator(this.s[k]||({yesterday:'text="昨天"',customers:'text="客户"'})[k])}
 async pick(key){
  if(!this.p||this.p.isClosed())fail('请先打开客服页')
  await this.p.bringToFront()
  return this.root().locator('body').evaluate((_,k)=>new Promise((ok,no)=>{
   const multi=['rows','staff'].includes(k)
   function end(){clearTimeout(t);removeEventListener('click',get,true)}
   const t=setTimeout(()=>{end();no(Error('选取超时'))},90000)
   function get(e){
    if(!e.altKey)return
    e.stopImmediatePropagation();e.preventDefault();end()
    let x=e.target
    if(k==='chat')while(x.parentElement&&x.scrollHeight<=x.clientHeight+1&&!/auto|scroll/.test(getComputedStyle(x).overflowY))x=x.parentElement
    const cls=a=>a.localName+[...a.classList].filter(z=>!/(active|current|select|hover|focus|is-)/i.test(z)).map(z=>'.'+CSS.escape(z)).join('')
    if(multi)for(let a=x;a.parentElement&&a!==document.body;a=a.parentElement){
     if([...a.parentElement.children].filter(z=>z.matches(cls(a))).length>1&&a.offsetHeight>32){x=a;break}
    }
    let q=cls(x),label=x.innerText?.trim()
    if(!multi&&['yesterday','query','more','back'].includes(k)&&label&&label.length<16&&q.includes('.')&&[...document.querySelectorAll(q)].filter(el=>el.innerText?.trim()===label).length===1)return ok(q+':text-is('+JSON.stringify(label)+')')
    while(x.parentElement&&x!==document.body){
     if(!multi&&document.querySelectorAll(q).length===1)break
     if(multi&&new Set([...document.querySelectorAll(q)].map(a=>a.parentNode)).size===1&&q.includes('>'))break
     if((!multi||q.includes('>'))&&[...x.parentNode.children].filter(a=>a.matches(cls(x))).length>1)q=q.replace(cls(x),cls(x)+':nth-child('+([...x.parentNode.children].indexOf(x)+1)+')')
     x=x.parentElement;q=cls(x)+'>'+q
    }
    ok(q)
   }
   addEventListener('click',get,true)
  }),key)
 }
 async hit(l){
  await this.gate()
  if(await l.evaluate(a=>!!a.closest('textarea,[contenteditable=true],input[type=password]')||/^(发送|清空|移除|删除|提交|撤回|转账|确认支付|解散)/.test(a.innerText.trim())))fail('点击目标异常，请重新选取')
  await l.click()
  await pause(this.delay)
 }
 async *list(k){
  const a=this.loc(k),seen=new Set(),s=this.s
  await a.first().waitFor()
  const scroll=reset=>a.first().evaluate((e,r)=>{
   let p=e.parentElement
   while(p&&p!==document.body&&!(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+1))p=p.parentElement
   if(!p||p===document.body)return false
   let y=p.scrollTop;p.scrollTop=r?0:y+Math.max(20,p.clientHeight*.8);return p.scrollTop!==y
  },reset)
  if(await scroll(true))await pause(this.delay)
  let stale=0
  for(let n=0;n<1200;n++){
   await this.gate()
   const count=await a.count()
   for(let i=0;i<count;i++){
    const row=a.nth(i)
    if(!await row.isVisible())continue
    const pair=await row.evaluate((e,s)=>{
     let t=e.innerText.trim(),id=[s.idAttr,'data-customer-id','data-user-id','data-id','data-row-key'].filter(Boolean).map(k=>e.getAttribute(k)).find(Boolean)
     const first=t.split(/\n/).find(l=>l&&!/^(\d{1,2}:\d\d|昨天|\d{4}-\d+-\d+)$/.test(l))||''
     return [id||(s.name&&e.querySelector(s.name)?.innerText.trim())||first.replace(/\s+\d\d?:\d\d$/,''),!!id]
    },k==='rows'?s:{})
    if(!pair[0])fail('未识别客户或员工标识，请重新选取')
    const identity=pair[1]?pair[0]:pair[0]+'#'+(await row.innerText()).replace(/\s?\d{1,2}:\d\d/g,'')
    if(!seen.has(identity)){seen.add(identity);yield [row,...pair];stale=0}
   }
   if(await scroll(false))stale=0
   else if(++stale>=2)return
   await pause(this.delay)
  }
  fail('列表过长，未确认翻页完成')
 }
 async *scan(date,limit=0){
  const s=this.s,c=this.c
  if(!s.rows||!s.chat)fail('请先设置客户行及聊天区')
  this.delay=Math.max(450,+c.delay||950)
  await this.open(true)
  await pause(this.delay)
  if(new URL(this.p.url()).origin!==new URL(c.url).origin)fail('客服页发生跳转，请检查登录')
  if(s.dateOpen&&date!==new Date(Date.now()-16*3600000).toISOString().slice(0,10))await this.hit(this.loc('dateOpen'))
  if(date===new Date(Date.now()-16*3600000).toISOString().slice(0,10))await this.hit(this.loc('yesterday'))
  else{
   if(!s.start||!s.end)fail('补采请先设置开始和结束日期输入框')
   for(const k of ['start','end']){
    let l=this.loc(k);await l.fill(date);await l.press('Tab')
    if((await l.inputValue()).replace(/\//g,'-').slice(0,10)!==date)fail('日期控件不兼容')
   }
  }
  if(s.query)await this.hit(this.loc('query'))
  let count=0,staffCount=0,previousChat=null,previousUser=null
  const chat=this.loc('chat'),rows=this.loc('rows'),snap=l=>l.allInnerTexts().then(a=>a.join('|'))
  for await(const [staff] of s.staff?this.list('staff'):[[null]]){
   if(staff){this.log('正在检查第 '+(++staffCount)+' 位员工');await this.hit(staff)}
   if(s.customers)await this.hit(this.loc('customers'))
   if(!await rows.first().isVisible())await pause(this.delay)
   const customers=s.customers?await this.loc('customers').innerText():''
   const total=customers.match(/客户\s*[(（]\s*(\d+)\s*[)）]/)
   if(!await rows.first().isVisible()&&(total&&+total[1]===0||s.empty&&await this.loc('empty').first().isVisible())){
     this.log('该员工在目标日期下无客户');continue
   }
   if(total)this.log('当前员工的客户标签显示 '+total[1]+' 人')
   let staffRead=0
   let prev='',page=0
   for(;;){
    if(++page>400)fail('超出分页上限')
    let i=0
    for await(const [row,id,strong] of this.list('rows')){
     await this.gate()
     i++;staffRead++
     await this.hit(row)
     await chat.waitFor()
     if(await chat.evaluate(a=>a.matches('body,html')))fail('聊天区范围过大，请重新选取')
     const fingerprint=()=>chat.evaluate(a=>[a.innerText,...[...a.querySelectorAll('a[href],img[src]')].map(t=>t.href||t.src)].join('|'))
     if(previousUser!==id&&previousChat&&previousChat===await fingerprint()){await pause(1800);if(previousChat===await fingerprint())fail('聊天窗口没有切换，为防止串单已中断')}
     const rec=await this.read(chat)
     previousChat=await fingerprint();previousUser=id
     if(!strong)rec.warnings.push('未找到客户ID，按昵称统计，可能重名')
     yield {id,...rec}
     if(++count===limit)return
     if(s.back)await this.hit(this.loc('back'))
    }
    if(!i)fail('列表未识别到可用客户')
    if(!s.next)break
    let next=this.loc('next')
    if(!await next.isVisible()||await next.evaluate(e=>!!e.closest('[disabled],[aria-disabled=true],.disabled,.is-disabled,.ant-pagination-disabled')))break
    prev=await snap(rows);await this.hit(next)
    if(prev===await snap(rows))fail('分页未生效')
   }
   if(total&&staffRead!==Number(total[1]))fail('客户标签显示 '+total[1]+' 人，实际读到 '+staffRead+' 行，请检查客户行、列表加载或下一页设置')
  }
 }
 async read(chat){
  const warnings=[],files=[],links=new Map(),chunks=[]
  const snap=async(action='read')=>chat.evaluate((e,action)=>{
    if(action==='up')e.scrollTop=0
    if(action==='down')e.scrollTop+=Math.max(35,e.clientHeight*.75)
    let links=[]
    for(let el of e.querySelectorAll('a[href],img[src],img[data-src]')){
      if(el.closest('[class*="avatar" i],[class*="emoji" i],[class*="face-icon" i],[aria-hidden=true]'))continue
      const img=el.tagName==='IMG'
      if(img&&el.closest('a[href]')&&/\.(png|webp|jpe?g|gif|bmp)(?:\?|$)/i.test(el.closest('a[href]').href))continue
      if(img&&el.naturalWidth&&Math.max(el.naturalWidth,el.naturalHeight)<90)continue
      let href=img?(el.getAttribute('data-src')||el.currentSrc||el.src):el.href
      if(!href||href.length>7000||/收款码|付款|转账|二维码|支付凭证|身份证|银行卡|发票|个人简历|报价单|avatar|qrcode/i.test([el.alt,el.title,el.download,el.innerText,href].join(' ')))continue
      let u;try{u=new URL(href,location.href)}catch{continue}
      let name=img?'':el.download||el.innerText.trim()
      if(!img&&!el.download&&!/\.(docx?|xlsx?|pptx?|pdf|txt|png|jpe?g|webp|bmp|gif|zip|rtf)(?:[?#\s]|$)|下载|附件/i.test(name+' '+u.pathname))continue
      links.push([u.href,name,img])
    }
    return {top:e.scrollTop,height:e.scrollHeight,view:e.clientHeight,lines:e.innerText.trim().split(/\r?\n/),links,blocked:e.querySelectorAll('a:not([href]),button').length>0&&/下载|\.pdf|\.doc|\.ppt|\.xlsx|\.zip/i.test(e.innerText)}
  },action)
  // Require the selected container itself to scroll. A short one-screen conversation is valid too.
  let stable=0,prev=''
  for(let step=0;step<180;step++){
   await this.gate()
   await snap('up')
   await pause(Math.max(350,this.delay/2))
   if(this.s.more){
    let more=this.loc('more').first()
    if(await more.isVisible()&&/^(点击)?(查看|加载|显示)?(更多|历史|更早)/.test((await more.innerText()).trim()))await this.hit(more)
   }
   let a=await snap(),sig=a.height+'|'+a.lines.slice(0,3).join(' ')
   if(sig===prev&&a.top<=1){if(++stable>=2)break}else stable=0
   prev=sig
   if(step===179)warnings.push('未确认聊天开头，需复核')
  }
  stable=0
  let blocked=false
  for(let step=0;step<400;step++){
   await this.gate()
   let a=await snap()
   blocked ||= a.blocked
   let last=chunks.at(-1)||[],lines=a.lines
   if(lines.join('\n')!==last.join('\n'))chunks.push(lines)
   for(let [href,name,img]of a.links)links.set(href,{href,name,img})
   if(a.height-a.top<=a.view+2){
    if(++stable>=2)break
    await pause(Math.max(400,this.delay/2))
   }else{
    stable=0;await snap('down');await pause(200)
   }
   if(step===399)warnings.push('聊天过长，需核实末尾')
  }
  let lines=[]
  for(let chunk of chunks){
   let n=Math.min(lines.length,chunk.length)
   while(n&&!(lines[lines.length-n]===chunk[0]&&chunk.slice(0,n).every((x,i)=>x===lines[lines.length-n+i])))n--
   lines.push(...chunk.slice(n))
  }
  let text=lines.join('\n').trim(),budget=36*1024*1024,attempts=0
  if(blocked||![...links.values()].some(x=>!x.img)&&/\.(?:pdf|docx?|xlsx?|pptx?|zip)(?:[^\w]|$)/i.test(text))warnings.push('可能存在非链接附件，需手动核对')
  const hostList=String(this.c.allowedHosts||'').toLowerCase().split(/[,，\s]+/).filter(Boolean)
  const docOrigin=await chat.evaluate(e=>location.origin)
  for(let {href,name,img} of [...links.values()].sort((a,b)=>Number(a.img)-Number(b.img))){
   await this.gate()
   if(++attempts>24||budget<=0){warnings.push('超过单次附件限额');break}
   let url=new URL(href)
   if(url.username||url.password||!(['https:','http:'].includes(url.protocol)&&(url.origin===docOrigin||url.origin===new URL(this.c.url).origin||url.protocol==='https:'&&hostList.includes(url.host)))){
    warnings.push('附件来自未授权域名或使用特殊链接，需核实')
    continue
   }
   try{
    let cap=Math.min(budget,16*1024*1024)
    const r=await chat.evaluate(async(e,{href,cap})=>{
     const res=await fetch(href,{redirect:'error',credentials:'same-origin',signal:AbortSignal.timeout(18000)})
     if(!res.ok||!res.body||Number(res.headers.get('content-length'))>cap)return null
     const mime=(res.headers.get('content-type')||'').split(';')[0]
     if(/html|json|javascript|xml$|svg/.test(mime)&&!mime.includes('officedocument'))return null
     const reader=res.body.getReader(),bytes=new Uint8Array(cap)
     let offset=0
     for(;;){
      let {done,value}=await reader.read()
      if(done)break
      if(value.length+offset>cap){await reader.cancel();return null}
      bytes.set(value,offset);offset+=value.length
     }
     let raw=''
     for(let i=0;i<offset;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,Math.min(i+16384,offset)))
     return {body:btoa(raw),mime,dispo:res.headers.get('content-disposition')||''}
    },{href,cap})
    if(!r||!r.body)throw Error()
    const buffer=Buffer.from(r.body,'base64')
    if(/^\s*(?:<!doctype|<html|<script|<svg)/i.test(buffer.toString('utf8',0,240)))throw Error()
    let fn=(r.dispo.match(/filename\*?\s*=\s*(?:UTF-8'')?["']?([^;"']+)/i)||[])[1]||name||url.pathname.split('/').pop()||''
    try{fn=decodeURIComponent(fn)}catch{}
    let ext=(fn+' '+url.pathname).match(/\.(docx?|pdf|pptx?|xlsx?|zip|txt|jpe?g|png|bmp|webp|gif|rtf)(?:[?#\s]|$)/i)?.[1]?.toLowerCase()
    ext=ext||({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/bmp':'bmp','application/pdf':'pdf','text/plain':'txt','application/zip':'zip'})[r.mime]
    if(!ext)throw Error()
    if(/收款码|付款|转账|二维码|支付凭证|身份证|银行卡|发票|个人简历|报价单|avatar|qrcode/i.test(fn))continue
    if(files.some(f=>f.buffer.equals(buffer)))continue
    budget-=buffer.length
    files.push({name:'附件'+(files.length+1)+'.'+ext,buffer})
   }catch{warnings.push('附件下载失败、跨域受限、格式不支持或超过16MB')}
  }
  if(!text&&!files.length)warnings.push('聊天内容为空，请检查授权和聊天选择器')
  return {text,files,warnings:[...new Set(warnings)]}
 }
}
