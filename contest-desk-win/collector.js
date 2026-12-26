'use strict'
const {withDay}=require('./day-guard.js')
const {readCards}=require('./materials.js')
const {walk,joinHistory}=require('./history.js')
const {employeeName}=require('./staff.js')
const detect=require('./layout.js'),applyDate=require('./date-filter.js')
const {chromium}=require('playwright-core')
const {inspectPictures,isolatedPixels}=require('./pictures.js')
const {openPreview}=require('./preview.js')
const {switchAndRead,rowIdentity,readCurrent}=require('./conversation.js')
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
   this.ctx=await chromium.launchPersistentContext(c.profileDir,{channel:c.browser||'msedge',headless:bg,acceptDownloads:true,timezoneId:'Asia/Shanghai',viewport:{width:1700,height:960}})
   this.ctx.setDefaultTimeout(9000)
   this.p=this.ctx.pages()[0]||await this.ctx.newPage()
  }
  await this.p.goto(u.href,{waitUntil:'domcontentloaded',timeout:45000})
 }
 root(){return detect.root(this.p,this.s.frame)}
 loc(k){return this.root().locator(this.s[k]||({yesterday:'text="昨天"',customers:'text="客户"'})[k])}
 async connect(soft=false){
  if(!this.ctx)fail('请先打开芝麻，登录后进入会话记录')
  const pages=this.ctx.pages().filter(x=>!x.isClosed()&&/^https?:/.test(x.url())).reverse()
  let best=null
  for(const p of pages){
   let found={}
   try{found=await detect(p)}catch{}
   const n=['staff','customers','rows','chat','yesterday'].filter(k=>found[k]).length
   if(!best||n>best.n)best={p,found,n}
   if(n===5)break
  }
  if(!best)fail('请重新打开芝麻并进入会话记录')
  const {p,found}=best
  this.p=p
  const u=new URL(p.url())
  if(u.protocol!=='https:'&&u.hostname!=='127.0.0.1')fail('请从芝麻的正式会话页面登录')
  if(u.username||u.password)fail('登录网址中不应包含凭据')
  for(const k of [...u.searchParams.keys()])if(/code|token|ticket|password|secret|state|auth|session/i.test(k))u.searchParams.delete(k)
  if(/code=|token=|ticket=|session=/i.test(u.hash))u.hash=''
  let prev=this.c.url&&new URL(this.c.url).origin===u.origin?{...this.s}:{}
  // A SPA can move the viewer out of an iframe on a later login.
  if(found.customers&&found.rows&&(prev.frame||'')!==(found.frame||''))prev={}
  // A time calibration from a previous release can point at the toolbar.
  if(prev.time_pin){
   delete prev.time_pin
   delete prev.pin_chat
  }
  const selectors={...prev,...found}
  if(prev.frame!==found.frame&&found.frame)for(let k of ['staff','customers','rows','chat','yesterday'])if(!found[k])delete selectors[k]
  for(let k of Object.keys(prev))if(prev['pin_'+k])selectors[k]=prev[k]
  this.s=selectors
  if(this.c.simple&&selectors.customers&&found.rows&&selectors.rows!==found.rows){
   const c=await this.loc('customers').first().boundingBox({timeout:1200}).catch(()=>null)
   const q=selectors.rows&&await this.loc('rows').first().boundingBox({timeout:1200}).catch(()=>null)
   if(!q||c&&(q.x+q.width<c.x+20||q.x>c.x+c.width+65)){selectors.rows=found.rows;delete selectors.pin_rows}
  }
  if(selectors.rows&&this.c.simple){
   const first=this.loc('rows').first()
   const q=await first.evaluate(require('./panel.js').rightSide,{key:selectors.chat||'',pin:!!selectors.pin_chat},{timeout:1800}).catch(()=>null)
   if(q&&(!selectors.pin_chat||!selectors.chat||!await this.loc('chat').first().isVisible().catch(()=>false)))selectors.chat=q
  }
  if(selectors.rows&&this.c.simple){
   const wide=await require('./viewport.js').messageViewport(this,this.loc('rows').first()).catch(()=>null)
   if(wide){selectors.chat=wide.selector;delete selectors.pin_chat}
   else if(this.scope?.date){
    const lane=await require('./rolling.js').route(this,this.loc('rows').first()).catch(()=>null)
    if(lane?.panel){selectors.chat=lane.selector;delete selectors.pin_chat}
   }
  }
  const missing=[]
  const labels={staff:'左边员工',customers:'中间客户标签',rows:'中间客户',chat:'右边聊天记录'}
  for(const k of Object.keys(labels)){
    if(!selectors[k]){missing.push(labels[k]);continue}
    try{
     const list=this.loc(k)
     if(!await list.first().isVisible()||['chat','customers'].includes(k)&&await list.count()!==1)missing.push(labels[k])
    }catch{missing.push(labels[k])}
  }
  if(!soft&&missing.length)fail('请在芝麻点开一名有聊天的客户，再试一次。未识别到'+missing.join('、'))
  return {selectors,url:u.href,missing}
 }
 async pick(key){
  if(!this.p||this.p.isClosed())fail('请先打开芝麻')
  await this.p.bringToFront()
  return detect.pick(this.p,key,this.s.frame)
 }
 async hit(l){
  await this.gate()
  if(await l.evaluate(a=>!!a.closest('textarea,[contenteditable=true],input[type=password]')||/^(发送|清空|移除|删除|提交|撤回|转账|确认支付|解散)/.test(a.innerText.trim())))fail('点击目标异常，请重新选取')
  await l.click()
  await pause(this.delay)
 }
 async *list(k,seen=new Set(),page=1){
  const a=this.loc(k),s=this.s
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
    const pair=await row.evaluate(rowIdentity,k==='rows'?s:{}).catch(()=>null)
    if(!pair||pair[3]||!pair[0])continue
    if(k==='rows'&&this.c.simple){
     const tabBox=await this.loc('customers').boundingBox()
     const box=await row.boundingBox()
     if(!box||tabBox&&(box.x+box.width<tabBox.x+20||box.x>tabBox.x+tabBox.width+65))continue
    }
    const [value,strong,slot]=pair
    const key=strong?'id|'+value:'row|'+page+'|'+slot+'|'+value
    if(seen.has(key))continue
    seen.add(key)
    yield [row,value,strong,slot,key]
    stale=0
   }
   if(await scroll(false))stale=0
   else if(++stale>=2)return
   await pause(this.delay)
  }
  fail('列表过长，未确认翻页完成')
 }
 async listState(){
  if(!this.s.rows)return ''
  return this.loc('rows').evaluateAll(nodes=>{
   const ids=nodes.filter(e=>e.getClientRects().length&&!/^(?:加载中|正在加载|加载更多|暂无(?:更多)?(?:数据|客户)|没有更多(?:了|数据)?|已经到底了|返回顶部)[.。\s…]*$/.test(e.innerText.trim())).slice(0,40).map(e=>
    (['data-customer-id','data-client-id','data-external-userid','data-contact-id','data-user-id','data-row-key','data-id'].map(k=>e.getAttribute(k)).find(Boolean)||'')+':'+
    (e.innerText||'').trim().split('\n')[0].replace(/\s*(刚刚|昨天|\d+分钟前|\d+小时前|\d+天前|\d\d?:\d\d)\s*$/,''))
   return ids.join('|')
  }).catch(()=>'')
 }
 async settleStaff(tab,previous,staff,staffId){
  const until=Date.now()+Math.max(4600,this.delay+2600)
  let last=null,firstAt=0,looked=false
  while(Date.now()<until){
   await this.gate()
   const label=await tab.innerText({timeout:900}).catch(()=>'')
   const shown=label.replace(/\s/g,'')
   const signature=await this.listState()
   const empty=/^客户[(（]0[)）]$/.test(shown)
   const stamp=shown+'\n'+signature
   if(stamp!==last){firstAt=Date.now();last=stamp}
   const waiting=await tab.evaluate(el=>{
    const parent=el.parentElement?.parentElement
    return [...parent?.querySelectorAll('[aria-busy=true],.ant-spin-spinning,.el-loading-mask,.loading-mask')||[]].some(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden')
   },undefined,{timeout:800}).catch(()=>true)
   if(!looked&&Date.now()-firstAt>900&&!signature&&!empty){
    looked=true
    const found=await detect(this.p)
    if(found.rows&&found.frame===this.s.frame){this.s.rows=found.rows;continue}
   }
   const stale=previous&&previous===signature
   if(!waiting&&/^客户(?:[(（]\d+[)）])?$/.test(shown)&&!stale&&
    (empty?!signature:!!signature||!this.s.rows)&&Date.now()-firstAt>=(empty?1250:220)){
     if(staff&&(await staff.evaluate(rowIdentity,{}))[0]!==staffId)fail('员工位置发生变化')
     return shown
   }
   await pause(135)
  }
  fail('员工切换后客户栏未稳定，已保留这一位待重试')
 }
 async *trial(){
  this.delay=Math.max(450,+this.c.delay||950)
  let name=''
  if(this.s.staff){
   const staff=this.loc('staff')
   const active=await staff.evaluateAll(nodes=>nodes.map((n,i)=>[n,i]).filter(([n])=>n.getClientRects().length&&(nodes.length===1||n.matches('[aria-current=true],[aria-selected=true],[data-selected=true]')||/(?:^|[\s_-])(?:active|selected|current|on)(?:$|[\s_-])/i.test(String(n.className)))).map(o=>o[1])).catch(()=>[])
   if(active.length===1)name=await staff.nth(active[0]).evaluate(employeeName).catch(()=>'')
  }
  this.onStaff?.(name||'当前选中员工',1)
  this.label=(name?name+' · ':'')+'当前客户'
  this.log(this.label+' · 正在核对聊天标题与选中行')
  this.keepCurrent=true
  try{yield await readCurrent(this)}catch(e){require('./surface.js').report(this);throw e}finally{this.keepCurrent=false}
 }
 async *scan(date,limit=0,preview=false){
  const c=this.c
  this.delay=Math.max(450,+c.delay||950)
  if(!this.live||!this.p||this.p.isClosed()){
   await this.open(!this.showWindow)
   await pause(this.delay)
   if(new URL(this.p.url()).origin!==new URL(c.url).origin)fail('芝麻登录可能过期，请点“打开芝麻”重新登录')
   if(this.c.simple){
    let found
    for(let i=0;i<5;i++){
     found=await this.connect(true)
     if(found.selectors.staff&&found.selectors.customers&&await this.loc('staff').first().isVisible().catch(()=>false))break
     await pause(950)
    }
   }
  }
  if(this.showWindow)await this.p.bringToFront().catch(()=>{})
  const s=this.s
  if(!s.staff||!s.customers)fail('没有找到员工或客户列表，请先进入按员工的会话记录')
  await applyDate(this.root(),date,s,this.delay,this.gate)
  this.log('已选择 '+date+'，正在按员工查看客户')
  let count=0,staffCount=0
  const ctx={first:true,last:null,unresolved:false,preview}
  const snap=l=>l.allInnerTexts().then(a=>a.join('|'))
  for await(const [staff,staffId,staffStrong,staffSlot] of s.staff?this.list('staff'):[[null]]){
   const staffKey=staffStrong?'id:'+staffId:'name:'+staffId+'|'+staffSlot
   try{
   const staffName=await staff.evaluate(employeeName).catch(()=>'')||'当前员工（未显示姓名）'
   this.label=staffName
   this.onStaff?.(staffName,staffCount+1)
   const previous=c.simple&&staffCount>0?await this.listState():''
   if(staff){staffCount++;this.log('正在查看 '+staffName);await this.hit(staff)}
   const tab=this.loc('customers')
   if(!/^客户(?:[(（]\d+[)）])?$/.test((await tab.innerText()).replace(/\s/g,'')))fail('未定位到“客户”栏，已停止，请打开按员工视图')
   await this.hit(tab)
   const shown=c.simple?await this.settleStaff(tab,previous,staff,staffId):(await tab.innerText()).replace(/\s/g,'')
   if(/^客户[(（]0[)）]$/.test(shown)){this.log(staffName+' 在所选日期没有客户，跳过');continue}
   if(!s.rows||!s.chat){
    const detected=await detect(this.p)
    Object.assign(s,detected)
   }
   if(!s.rows||!s.chat&&!c.simple)fail('未能定位客户或聊天区，请在芝麻打开一个客户后再试')
   const rows=this.loc('rows')
   if(!await rows.first().isVisible())await pause(this.delay)
   const customers=s.customers?await this.loc('customers').innerText():''
   const total=customers.match(/客户\s*[(（]\s*(\d+)\s*[)）]/)
   if(!await rows.first().isVisible()&&(total&&+total[1]===0||s.empty&&await this.loc('empty').first().isVisible())){
     this.log(staffName+' 在目标日期下无客户');continue
   }
   if(total)this.log(staffName+' 的客户标签显示 '+total[1]+' 人')
   const expected=total?Number(total[1]):0,seenRows=new Set()
   let staffRead=0,staffOk=0
   ctx.first=true;ctx.staffChanged=!!previous;ctx.unresolved=false
   let prev='',page=0
   for(;;){
    if(++page>400)fail('超出分页上限')
    let i=0
    for await(const [row,id,strong,slot] of this.list('rows',seenRows,page)){
     await this.gate()
     if(expected&&staffRead>=expected){
       yield {staffGap:true,staff:staffCount,reason:staffName+' 核对后仍有无法归类的额外行，已按客户标签人数停止该员工并继续下一位'}
       break
     }
     i++;staffRead++
     this.label=staffName+' · 第 '+staffRead+' 位客户'
     ctx.index=staffRead;ctx.slot=slot
     const {rec,error}=await switchAndRead(this,row,id,ctx)
     ctx.first=false
     ctx.unresolved=!!error
     if(error){
      require('./surface.js').report(this)
      yield {unconfirmed:true,staff:staffCount,position:staffRead,reason:staffName+' · 第 '+staffRead+' 位客户 · '+error+'，已跳过，未上传'}
     }else{
      if(!strong)rec.warnings.push('未找到客户ID，按昵称统计，可能重名')
      if(preview)this.log(staffName+' · 第 '+staffRead+' 位客户已核对')
      staffOk++
      const identity=strong?id:staffKey+'|'+page+'|'+slot+'|'+id
      yield {id:identity,staff:staffCount,position:staffRead,...rec}
     }
     if(++count===limit)return
     if(s.back)await this.hit(this.loc('back'))
    }
    if(expected>0&&staffRead>=expected)break
    if(!i)fail('列表未识别到可用客户')
    if(!s.next)break
    let next=this.loc('next')
    if(!await next.isVisible()||await next.evaluate(e=>!!e.closest('[disabled],[aria-disabled=true],.disabled,.is-disabled,.ant-pagination-disabled')))break
    prev=await snap(rows);await this.hit(next)
    if(prev===await snap(rows))fail('分页未生效')
   }
   this.log(staffName+'：已遍历 '+staffRead+(total?'/'+expected:'')+' 位，确认 '+staffOk+' 位，继续检查下一位员工')
   if(expected&&staffRead!==expected){
    yield {staffGap:true,staff:staffCount,reason:staffName+' 的客户标签显示 '+expected+' 人，定位到 '+staffRead+' 人。已保留缺口并继续下一位员工'}
   }
   }catch(e){
    await this.gate()
    if(!this.p||this.p.isClosed()||/登录|权限|点击目标异常|手动停止|日期筛选|超出分页上限/.test(e.message))throw e
    const msg=/列表未识别|分页未生效|定位客户或聊天区|员工切换后|员工位置发生变化/.test(e.message)?e.message:'客户列表刷新或定位不成功'
    yield {staffGap:true,staff:staffCount,reason:staffName+'：'+msg+'。已标记待重试，继续下一位员工'}
   }
  }
  if(!staffCount)fail('未找到可用员工，请重新识别左边员工行')
  this.log('员工列表检查结束，共 '+staffCount+' 位员工')
 }
 async read(chat,refresh,onlyScroll=false){
  const scope=this.scope
  const dayStats={date:scope?.date||'',first:'',last:'',screens:0,unknown:0,matched:false,customer:false,staff:false,unsure:false}
  const remember=day=>{
    if(!day)return
    if(day.count)dayStats.matched=true
    if(day.customerCount)dayStats.customer=true
    if(day.staffCount)dayStats.staff=true
    if(day.unsureCount)dayStats.unsure=true
    const a=day.firstTime,z=day.lastTime
    if(a&&(!dayStats.first||a<dayStats.first))dayStats.first=a
    if(z&&(!dayStats.last||z>dayStats.last))dayStats.last=z
    dayStats.unknown=Math.max(dayStats.unknown,day.undated||0)
    dayStats.screens++
  }
  const warnings=[],files=[],links=new Map(),chunks=[],pixels=new Map(),bigPics=new Map()
  let pixelBudget=28*1024*1024
  const pictureRows=new Map(),unresolved=new Set()
  let cue=false,waitedCue=false
  const say=m=>this.log((this.label?this.label+' · ':'')+m)
  const snap=async()=>withDay(chat,scope,day=>chat.evaluate((e,day)=>{
    if(day&&day.root!==e)throw Error('会话已隐藏，日期范围发生变化')
    const owned=day?new Set(day.nodes):null
    const hiddenChild=n=>{const a=n.closest('[aria-hidden=true],[inert]');return a&&a!==e&&e.contains(a)}
    const visible=n=>n.isConnected&&n.getClientRects().length&&!n.closest('[hidden]')&&!hiddenChild(n)&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))
    if(!visible(e))throw Error('会话已隐藏，已停止读取')
    let links=[]
    for(let el of e.querySelectorAll('a[href]')){
      if(!visible(el)||owned&&!owned.has(el))continue
      if(el.closest('[class*="avatar" i],[class*="emoji" i],[class*="face-icon" i]'))continue
      const href=el.href
      if(!href||href.length>7000&&!/^data:image\/(?:png|jpeg|webp);base64,/i.test(href)||href.length>8*1024*1024||/收款码|付款|转账|二维码|支付凭证|身份证|银行卡|发票|个人简历|报价单|avatar|qrcode/i.test([el.alt,el.title,el.download,el.innerText,href].join(' ')))continue
      let u;try{u=new URL(href,location.href)}catch{continue}
      let name=el.download||el.innerText.trim()
      if(!el.download&&!/\.(docx?|xlsx?|pptx?|pdf|txt|png|jpe?g|webp|bmp|gif|zip|rtf)(?:[?#\s]|$)|下载|附件/i.test(name+' '+u.pathname))continue
      links.push([u.href,name])
    }
    if(day)return {lines:day.lines,fromCustomer:day.fromCustomer,links,day:{count:day.count,firstTime:day.firstTime,lastTime:day.lastTime,undated:day.undated,customerCount:day.customerCount,staffCount:day.staffCount,unsureCount:day.unsureCount}}
    // Exclude inert and hidden panels from both the conversation and attachments.
    const rows=[...e.querySelectorAll('[data-message-id],[data-msg-id],[data-msgid],.msg-item,.message-item,.chat-item')].filter(n=>visible(n))
    let text=e.innerText,customer=''
    if(rows.length){
     const incoming=rows.filter(n=>n.matches('[data-sender=customer],[data-role=customer],[data-direction=in],.incoming,.received,.from-customer,.is-left,.message-left')||n.querySelector('[data-role=customer],.message-left,.from-customer'))
     if(incoming.length)customer=incoming.map(n=>n.innerText.trim()).join('\n')
    }
    if([...e.querySelectorAll('[aria-hidden=true],[inert],[style*="opacity"],.off')].some(n=>n.innerText?.trim()&&!visible(n))){
      const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),list=[]
      for(let n=w.nextNode();n;n=w.nextNode())if(n.textContent.trim()&&visible(n.parentElement)&&!n.parentElement.closest('script,style'))list.push(n.textContent.trim())
      text=list.join('\n')
    }
    const split=x=>x.trim().split(/\r?\n/).map(t=>t.trim()).filter(Boolean)
    return {lines:split(text),fromCustomer:split(customer),links}
  },day,{timeout:2500}))
  const cardNames=new Set(),customerChunks=[]
  let previousLines='',previousRequests=''
  const collect=async(fresh,state)=>{
   chat=fresh
   if(onlyScroll){
    const range=state.day||await chat.evaluate(require('./day.js').inspectDay,scope,{timeout:3500})
    remember(range)
    return
   }
   const a=await snap()
   remember(a.day)
   if(scope&&(!a.day?.count||scope.customerOnly&&!a.day.customerCount))return
   if(state.reverse){a.lines.reverse();a.fromCustomer.reverse()}
   const lines=a.lines.join('\n'),requests=a.fromCustomer.join('\n')
   if(lines&&lines!==previousLines){chunks.push(a.lines);previousLines=lines}
   if(requests&&requests!==previousRequests){customerChunks.push(a.fromCustomer);previousRequests=requests}
   for(const [href,name] of a.links){
    if(links.size<48)links.set(href,{href,name,img:false})
   }
   const inventory=()=>withDay(chat,scope,day=>chat.evaluate(inspectPictures,day?{inventory:true,day}:null,{timeout:3200}))
   let found=await inventory()
   cue||=found.cue
   if(found.here&&!found.items.some(x=>x.near)&&!waitedCue){
    waitedCue=true
    say('看到客户提到具体要求，再等周围的图片加载')
    await pause(1800);await this.gate()
    if(refresh&&!await refresh()){const e=Error('等待图片时未能确认客户');e.historyFailure=true;throw e}
    found=await inventory()
   }
   for(const item of found.items.sort((a,b)=>Number(b.near)-Number(a.near))){
    await this.gate()
    const {key,src,kind,near}=item
    if(!pictureRows.has(key)){
     if(pictureRows.size>=32){warnings.push('图片数量超限，部分资料待核实');break}
     pictureRows.set(key,{near,kind})
     if(near)say('发现要求附近的图片，正在尝试打开大图')
    }
    const mark=pictureRows.get(key)
    mark.near||=near
    if(bigPics.has(key))continue
    if(links.size>=48&&!links.has(key)){warnings.push('附件数量超限，部分资料待核实');break}
    // Keys distinguish two occurrences even when the same placeholder source is used.
    links.set(key,{key,href:src,name:'',img:true})
    if(refresh&&item.center&&pixelBudget>10000){
     const hd=await openPreview(this,chat,src,refresh,item)
     if(hd&&hd.length<=pixelBudget){
      pixelBudget+=pixels.get(key)?.length||0
      pixels.delete(key);pixelBudget-=hd.length;bigPics.set(key,hd)
      say('已取得预览大图，读完对话后核实内容')
     }
    }
    if(bigPics.has(key)||pixels.has(key)||pixelBudget<10000)continue
    const pic=await isolatedPixels(chat,item,scope)
    if(pic&&pic.length<=pixelBudget){pixels.set(key,pic);pixelBudget-=pic.length}
   }
   await readCards(this,chat,files,warnings,cardNames,refresh)
  }
  let otherDateHint=''
  chat=await walk(this,chat,refresh,collect,hint=>{otherDateHint=hint})
  if(scope){
   if(!dayStats.matched){
    const e=Error('未核实到 '+scope.date+' 的消息时间，请核对右侧聊天时间和筛选日期')
    e.historyFailure=true;throw e
   }
   dayStats.summary=scope.date+' · 核对 '+dayStats.screens+' 屏'+(dayStats.first?' · '+dayStats.first+(dayStats.last&&dayStats.last!==dayStats.first?' 至 '+dayStats.last:''):'')+(dayStats.unknown?' · 时间不明的消息已排除':'')
   if(scope.customerOnly){
    if(dayStats.customer)dayStats.summary+=' · 已确认左侧客户消息'
    if(dayStats.staff)dayStats.summary+=' · 已排除员工消息'
    if(dayStats.unsure)warnings.push('部分消息无法核实发送方，已排除，待核实')
    if(!dayStats.customer&&!dayStats.unsure&&dayStats.staff)dayStats.summary+=' · 当天仅见员工消息'
   }
   say(dayStats.summary)
   if(dayStats.unknown)warnings.push('部分消息时间无法确认，已排除，待核实')
   if(onlyScroll)return {text:'',files:[],warnings,dayStats}
  }
  let text=joinHistory(chunks),budget=36*1024*1024,attempts=0
  const cards=cardNames.size
  budget-=files.reduce((n,f)=>n+f.buffer.length,0)
  if(!cards&&![...links.values()].some(x=>!x.img)&&/\.(?:pdf|docx?|xlsx?|pptx?|zip)(?:[^\w]|$)/i.test(text))warnings.push('发现非链接文件卡片，未能取得原文件，请核对下载按钮')
  const hostList=String(this.c.allowedHosts||'').toLowerCase().split(/[,，\s]+/).filter(Boolean)
  const docOrigin=await chat.evaluate(e=>location.origin)
  for(let {href,name,img,key} of [...links.values()].sort((a,b)=>Number(a.img)-Number(b.img)||Number(!!pictureRows.get(b.key)?.near)-Number(!!pictureRows.get(a.key)?.near))){
   await this.gate()
   if(cardNames.urls?.has(href))continue
   if(++attempts>24||budget<=0||files.length>=24){warnings.push('超过单次附件限额');break}
   const rememberImage=(buffer,rendered=true,ext='png')=>{
    if(!img||!buffer||buffer.length>budget||!buffer.length)return false
    const row=pictureRows.get(key)
    row.ok=true
    if(files.some(f=>f.buffer.equals(buffer)))return true
    const label=bigPics.has(key)?'预览大图':rendered?'页面图片':'图片附件'
    files.push({name:label+(files.length+1)+'.'+ext,buffer,rendered})
    budget-=buffer.length
    return true
   }
   if(img&&rememberImage(bigPics.get(key)))continue
   const visibleImage=async()=>img&&rememberImage(pixels.get(key))
   if(!href){if(!await visibleImage())unresolved.add(key);continue}
   const url=new URL(href)
   if(url.username||url.password||!(['https:','http:'].includes(url.protocol)&&(url.origin===docOrigin||url.origin===new URL(this.c.url).origin||url.protocol==='https:'&&hostList.includes(url.host)))){
    if(!await visibleImage()){if(img)unresolved.add(key);else warnings.push('附件来自未授权域名或使用特殊链接，需核实')}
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
    if(!ext)ext=({'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/msword':'doc','application/x-zip-compressed':'zip'})[r.mime]
    if(!ext)throw Error()
    if(/收款码|付款|转账|二维码|支付凭证|身份证|银行卡|发票|个人简历|报价单|avatar|qrcode/i.test(fn))continue
    if(img){
      const imageType=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[r.mime]
      if(!imageType||!rememberImage(buffer,false,imageType))throw Error('image')
      continue
    }
    if(files.some(f=>f.buffer.equals(buffer)))continue
    budget-=buffer.length
    files.push({name:'附件'+(files.length+1)+'.'+ext,buffer})
   }catch{if(!await visibleImage()){if(img)unresolved.add(key);else warnings.push('附件下载失败、跨域受限、格式不支持或超过16MB')}}
  }
  if(!text&&!files.length&&!(scope?.customerOnly&&!dayStats.customer&&(dayStats.staff||dayStats.unsure)))warnings.push('聊天内容为空，请检查授权和聊天选择器')
  const imageStats={found:pictureRows.size,opened:bigPics.size,obtained:0,near:0,cue}
  if(!files.length&&!imageStats.found&&otherDateHint){
   dayStats.imageDateHint=otherDateHint
   dayStats.summary+=' · '+otherDateHint
   say(otherDateHint)
  }
  for(const row of pictureRows.values()){
   if(row.ok)imageStats.obtained++
   if(row.near)imageStats.near++
  }
  if(imageStats.found||cue){
   say('发现图片 '+imageStats.found+' 处，其中要求附近 '+imageStats.near+' 处，取得 '+imageStats.obtained+' 处，大图 '+imageStats.opened+' 处')
   if(unresolved.size||imageStats.obtained<imageStats.found)warnings.push('图片未读全，部分图片未能单独取得，待核实')
   if(cue&&!imageStats.near&&!files.length)warnings.push('客户提到要求，未取到对应的图片或文件，待核实')
  }
  return {text,files,imageStats,dayStats,warnings:[...new Set(warnings)],...(customerChunks.length?{customerText:joinHistory(customerChunks)}:{})}
 }
}
