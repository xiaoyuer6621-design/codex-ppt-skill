'use strict'
// No credentials, page APIs or external services. Inspect the visible conversation only.
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const moreText=/^(?:点击|点此)?(?:查看|加载|获取)(?:更早的?|更多的?|历史)(?:历史|聊天)?(?:消息|记录|聊天记录)[.。…]*$/
function inspectHistory(e,move){
 if(!e.isConnected||!e.getClientRects().length)return null
 const visible=n=>!!n?.getClientRects().length&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))
 if(!visible(e)||e.clientHeight<28)return null
 const reverse=getComputedStyle(e).flexDirection==='column-reverse'
 const max=Math.max(0,e.scrollHeight-e.clientHeight)
 const original=reverse?max+e.scrollTop:e.scrollTop
 const amount=Math.max(20,Math.floor(e.clientHeight*.74))
 // Wheel only over accessible points on the confirmed panel. The Playwright
 // bounding box translates frame-relative offsets to main-page coordinates.
 if(move==='point'){
  const r=e.getBoundingClientRect()
  for(const [a,b] of [[.936,.51],[.85,.43],[.65,.5],[.51,.36],[.32,.43],[.71,.55],[.48,.67]]){
   const x=Math.max(0,-r.left)+(Math.min(innerWidth,r.right)-Math.max(0,r.left))*a
   const y=Math.max(0,-r.top)+(Math.min(innerHeight,r.bottom)-Math.max(0,r.top))*b
   let hit=e.ownerDocument.elementFromPoint(x+r.left,y+r.top)
   for(let j=0;hit?.shadowRoot&&j<10;j++){
    const inner=hit.shadowRoot.elementFromPoint(x+r.left,y+r.top)
    if(!inner||inner===hit)break
    hit=inner
   }
   if(hit&&e.contains(hit)&&!hit.closest('a,input,textarea,button,video,iframe,select,[role=button],[contenteditable=true]'))return {x,y}
  }
  return null
 }
 if(move==='signal'){
  e.dispatchEvent(new Event('scroll',{bubbles:false}))
  return true
 }
 if(move){
  let to=move==='up'?Math.max(original-amount,0):move==='down'?Math.min(max,original+amount):move==='nudge'?Math.min(9,max):move==='bottom'?max:0
  e.scrollTop=reverse?to-max:to
  return true
 }
 const full=(e.innerText||'').trim()
 const first=full.slice(0,270),last=full.slice(-190)
 const loader='[aria-busy=true],[role=progressbar],.loading,.ant-spin-spinning,.el-loading-mask,.loading-mask,.van-loading,.ant-spin-dot-spin,.el-loading-spinner,.el-icon-loading,.loading-spinner,.ant-skeleton-active,.v-loading'
 const msg='[data-message-id],[data-msg-id],[data-msgid],.message-item,.msg-item,.message-left,.message-right,.chat-item,.bubble,[class*="bubble" i]'
 const head=(reverse?last:first).split(/\r?\n/).map(t=>t.trim()).filter(Boolean)
 if(reverse)head.reverse()
 const request=/^(?:正在(?:加载|获取|刷新|请求)[\u4e00-\u9fff，,\s.…。]{0,18}|(?:加载|获取|刷新|请求)(?:更多|历史|聊天|会话|消息|记录|数据){0,6}(?:中[，,]?|请稍候|请稍后|[.。…]{2,})[请稍候后，,\s.…。]*|加载|loading[.… ]*)$/i
 const stop=/^(?:已(?:经)?(?:到达?|是|为)?(?:最早(?:的)?(?:一条)?(?:消息|记录|聊天记录)|顶部)|没有更(?:早|多)(?:的)?(?:聊天记录|消息|记录|数据)?了?|暂无更多(?:消息|记录)|以上是全部(?:消息|聊天记录)|已加载全部(?:消息|聊天记录)|聊天记录已全部加载|已无更多(?:历史)?(?:聊天记录|消息|记录))[.。\s…]*$/
 const overlays=e.parentElement?[...e.parentElement.children].filter(n=>n!==e&&n.matches(loader)&&visible(n)&&n.getBoundingClientRect().bottom>=e.getBoundingClientRect().top-45):[]
 const busy=e.matches(loader)||overlays.length>0||[...e.querySelectorAll(loader)].some(n=>visible(n)&&!n.closest(msg))||head.slice(0,3).some(t=>request.test(t))
 const end=!!head.length&&head.slice(0,2).some(t=>stop.test(t))
 // An empty box or a lone spinner can briefly replace an entire chat.
 const pictureSize=n=>{const r=n.getBoundingClientRect();return r.width>55||r.width>=24&&r.height>=130&&r.height>=r.width*2.6&&r.width*r.height>=3840}
 const empty=!full&&!Array.from(e.querySelectorAll('img,canvas,video,a[download]')).some(n=>visible(n)&&pictureSize(n)&&!n.closest('[class*="avatar" i],[class*="emoji" i]'))
 const pending=[...e.querySelectorAll('img')].filter(n=>!n.complete&&visible(n)&&pictureSize(n)).some(n=>{
  const b=n.getBoundingClientRect(),q=e.getBoundingClientRect()
  return b.top<q.bottom&&b.bottom>q.top
 })
 const top=Math.max(0,Math.min(max,original))
 const sig=[first,last,full.length,e.scrollHeight,e.childElementCount,e.querySelectorAll('img,a[href],[data-message-id],[data-msg-id]').length].join('|')
 return {sig,busy,empty,pending,end,reverse,top,max,height:e.clientHeight,atTop:top<2,atBottom:max-top<2}
}
function historyFail(message){const e=Error(message);e.historyFailure=true;throw e}
// Preserve the order of virtualized, overlapping windows. Do not remove repeated
// identical lines within a real message or stitch a new copy of a full transcript.
function joinHistory(parts){
 const lines=[]
 for(const part of parts){
  if(!part.length)continue
  if(part.length>=lines.length&&lines.every((s,i)=>s===part[i])){
   for(let i=lines.length;i<part.length;i++)lines.push(part[i])
   continue
  }
  let n=Math.min(lines.length,part.length)
  while(n&&!(lines[lines.length-n]===part[0]&&part.slice(0,n).every((v,i)=>v===lines[lines.length-n+i])))n--
  for(let i=n;i<part.length;i++)lines.push(part[i])
 }
 return lines.join('\n').trim()
}
async function walk(b,initial,refresh,capture,onImageDate){
 const lease={cache:new Map(),handle:null,onImageDate}
 try{return await walkScreens(b,initial,refresh,capture,lease)}
 finally{
  if(lease.handle)await lease.handle.dispose().catch(()=>{})
  lease.cache.clear()
  // End the per-chat worker even when this walk was called directly (e.g. a
  // preview or a cancelled read without the app's normal task cleanup).
  await require('./red-clock.js').stopClock()
 }
}
async function walkScreens(b,initial,refresh,capture,lease){
 const scope=b.scope?.date?{date:b.scope.date,today:b.scope.today,customerOnly:!!b.scope.customerOnly}:null
 if(scope?.customerOnly&&b.keepCurrent&&lease.onImageDate)scope.hintImages=true
 const inspectDay=scope?require('./day.js').inspectDay:null
 let chat=initial,historyPages=0,steps=0,upComplete=false
 // A manually marked panel can wrap the real list. Even when the shell
 // scrolls a few pixels (toolbar, padding), move the message viewport.
 const inner=async root=>{
  if(!scope||!root||!root.locator)return root
  const path=await root.evaluate(el=>{
   const area=el.getBoundingClientRect()
   const scroll=n=>/scroll|auto|overlay/.test(getComputedStyle(n).overflowY)?n.scrollHeight-n.clientHeight:0
   const outer=scroll(el),matches=[]
   const row='[data-message-id],[data-msg-id],[data-msgid],[data-messageid],.msg-item,.message-item,.chat-item,.message-row,.msg-row,.incoming,.outgoing,.message-left,.message-right'
   const ignore='input,textarea,[contenteditable=true],iframe,form,nav,video,dialog,[role=dialog],.modal,[hidden],[inert],[aria-hidden=true],.quote,blockquote,.file-card,[data-filename],.bubble,[class*="bubble" i],'+row
   for(const n of el.querySelectorAll('*')){
    if(n.clientHeight<Math.max(90,area.height*.53)||n.clientWidth<area.width*.62||n.scrollHeight<=n.clientHeight+2)continue
    const skip=n.closest(ignore)
    if(skip&&skip!==el&&el.contains(skip))continue
    const distance=scroll(n)
    if(distance<=2||n.checkVisibility&&!n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
    const rect=n.getBoundingClientRect()
    if(Math.min(area.bottom,rect.bottom)-Math.max(area.top,rect.top)<area.height*.4||
       Math.min(area.right,rect.right)-Math.max(area.left,rect.left)<area.width*.5)continue
    if(!n.querySelector(row+',time,[data-message-time],[data-msg-time]')&&!/\d{1,2}[:：]\d\d/.test(n.innerText||''))continue
    // A scrolling preview inside a real conversation must never take over.
    if(outer>Math.max(20,area.height*.10)&&distance<=outer)continue
    matches.push({n,distance})
   }
   if(!matches.length)return ''
   const chosen=matches.sort((a,b)=>b.distance-a.distance)[0].n
   // Only follow a single nesting chain. Never prefer the longest of two
   // conversations, or a preview in one message over its siblings.
   if(matches.some(({n})=>!n.contains(chosen)&&!chosen.contains(n)))return ''
   for(const m of el.querySelectorAll(row)){
    if(!chosen.contains(m)&&!m.closest('[hidden],[inert],[aria-hidden=true]')&&m.getClientRects().length&&
       (!m.checkVisibility||m.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})))return ''
   }
   // An index into all descendants changes when a toolbar gains a child.
   const parts=[]
   for(let p=chosen;p!==el;p=p.parentElement)parts.unshift(':nth-child('+([...p.parentElement.children].indexOf(p)+1)+')')
   return ':scope > '+parts.join(' > ')
  },undefined,{timeout:1000}).catch(()=>'')
  return path?root.locator(path):root
 }
 chat=await inner(initial)
 const waitTop=Math.round(Math.min(30,Math.max(5,Number(b.c?.historyWait)||8))*1000)
 const maxLoad=Math.max(30000,waitTop+12000)
 const tag=b.label?b.label+' · ':''
 const log=m=>b.log(tag+m)
 const inspect=async action=>chat.evaluate(inspectHistory,action,{timeout:850}).catch(()=>null)
 // Numbers and ISO dates only. Never copy a message, URL, filename, or
 // customer name into diagnostics, even if a pane contains no timestamps.
 let earliest='',latest='',stamps=0,clocks=0,maxTravel=0,upPixels=0,otherDay=''
 const hintText=()=>{
  if(!otherDay)return ''
  const label=otherDay===scope.today?'今天':Date.parse(scope.today)-Date.parse(otherDay)===86400000?'昨天':'自选日期'
  return '另见客户在 '+otherDay+' 发的图片，未读取图片内容。如需查这张图，请选「'+label+'」后重新收集'
 }
 const rememberDay=(day,s)=>{
  const d=day.otherImageDay
  if(scope.hintImages&&/^20\d\d-\d\d-\d\d$/.test(d)&&d!==scope.date&&d<=scope.today&&
     (!otherDay||Math.abs(Date.parse(d)-Date.parse(scope.date))<Math.abs(Date.parse(otherDay)-Date.parse(scope.date)))){
   otherDay=d
   lease.onImageDate(hintText())
  }
  for(const date of [day.earliest,day.latest]){
   if(!/^20\d\d-\d\d-\d\d$/.test(date))continue
   if(!earliest||date<earliest)earliest=date
   if(!latest||date>latest)latest=date
  }
  stamps=Math.max(stamps,Number(day.stampCount)||0)
  clocks=Math.max(clocks,Number(day.clockOnlyCount)||0)
  maxTravel=Math.max(maxTravel,Math.round(s.max)||0)
 }
 const dates=()=>earliest?'右栏显示 '+earliest+(latest!==earliest?' 至 '+latest:''):
  stamps?'右栏有日期，但无法对应到具体消息':clocks?'右栏只有时分，没有对应日期':'右栏未读到消息时间'
 const movement=()=>'最大可滚动 '+maxTravel+' 像素，已确认上翻 '+upPixels+' 像素'
 let attempted=false,readRed=0,redSpots=0,seenSlots=0,clockFault=false,loggedScreen=false,loggedDom=false
 const report=()=>clockFault?'本机数字识别未完成':redSpots?'红色时间候选 '+redSpots+' 处，识别完整时间 '+readRed+' 处':seenSlots?'检查了 '+seenSlots+' 处消息标题，没有可核实的红色时间':'未找到可读取的消息标题'
 const readWindow=async()=>{
  if(lease.handle){await lease.handle.dispose().catch(()=>{});lease.handle=null}
  let day=await chat.evaluate(inspectDay,scope,{timeout:3200}).catch(()=>null)
  if(!day)return null
  if(day.redCount&&!loggedDom){
   loggedDom=true
   log('已找到消息行的红色时间，正在按 '+scope.date+' 核对日期')
  }
  // A busy panel may still show old gray dates and hide the selected day's
  // graphic time labels. Avoid taking any screenshots of normal chat content.
  if((!day.visibleCount||day.undated)&&b.p?.screenshot){
   const {scanClock}=require('./red-clock.js')
   const result=await scanClock(chat,b.p,lease.cache,b.gate).catch(()=>{clockFault=true;return null})
   await b.gate()
   if(result){
    seenSlots=Math.max(seenSlots,result.candidates)
    redSpots=Math.max(redSpots,result.red)
    readRed=Math.max(readRed,result.read)
    if(result.screen){
     lease.handle=result.screen
     day=await chat.evaluate(inspectDay,{...scope,screen:lease.handle},{timeout:4000}).catch(()=>null)
     if(day?.screenCount&&!loggedScreen){
      loggedScreen=true;log('本机已识别红色时间并核对消息归属，'+report())
     }
    }
   }
   if(!attempted&&(!day||!day.earliest)){log('自动检查右栏。'+report());attempted=true}
  }
  return day
 }
 let generation=0
 const stable=async()=>{
  const start=Date.now()
  let prev='',sameSince=start,waiting=false,loadingSeen=false,lastCheck=0
  for(;;){
   await b.gate()
   const s=await inspect('')
   const elapsed=Date.now()-start
   if(!s||s.empty||s.busy||s.pending&&elapsed<Math.min(12000,waitTop+1000)){
    if(!loadingSeen)generation++
    loadingSeen=true
    sameSince=Date.now();prev=''
    // A stale pane can remain mounted and busy while its successor is ready.
    if(refresh&&Date.now()-lastCheck>800){
     lastCheck=Date.now()
     const q=await refresh()
     if(q)chat=await inner(q)
    }
   }else{
    if(prev!==s.sig){sameSince=Date.now();prev=s.sig}
    else if(Date.now()-sameSince>=(loadingSeen?500:175)){
     const checked=refresh?await refresh():chat
     if(checked){
      chat=refresh?await inner(checked):checked
      const now=await inspect('')
      if(now&&!now.busy&&!now.empty&&now.sig===s.sig&&Math.abs(now.top-s.top)<2){
       if(!scope)return now
       const day=await readWindow()
       const check=day&&await inspect('')
       if(check&&!check.busy&&check.sig===now.sig&&Math.abs(check.top-now.top)<2){
        rememberDay(day,check)
        return {...check,day}
       }
      }
     }
     generation++;loadingSeen=true;prev='';sameSince=Date.now()
    }
   }
   if(!waiting&&elapsed>750){log('正在加载聊天记录，等待页面恢复');waiting=true}
   if(elapsed>maxLoad)historyFail('聊天记录加载超时或客户身份不能确认，保留待重试')
   await pause(190)
  }
 }
 const wheel=async delta=>{
  if(b.survey||b.geometry?.缩放&&b.geometry.缩放!==100){
   const sent=await require('./surface.js').wheel(b,chat,delta).catch(()=>false)
   if(sent)await pause(175)
   return sent
  }
  if(!b.p?.mouse||typeof chat.boundingBox!=='function')return false
  const box=await chat.boundingBox({timeout:900}).catch(()=>null)
  const point=box&&await inspect('point')
  if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))return false
  try{
   await b.p.mouse.move(box.x+point.x,box.y+point.y)
   await b.p.mouse.wheel(0,delta)
   await pause(180)
   return true
  }catch{return false}
 }
 const move=async how=>{
  await b.gate()
  await inspect(how)
  await pause(145)
 }
 const clickMore=async(doClick=true)=>{
  const actions=chat.getByText(moreText)
  const n=Math.min(8,await actions.count().catch(()=>0))
  if(!n)return false
  // Only a known history control at the top, never a link or a customer's message.
  const area=await chat.boundingBox({timeout:900}).catch(()=>null)
  if(!area)return false
  for(let i=0;i<n;i++){
   const x=await actions.nth(i).elementHandle({timeout:850}).catch(()=>null)
   if(!x)continue
   try{
    const box=await x.boundingBox()
    if(!box||box.y<area.y-3||box.y>area.y+Math.min(150,area.height*.5)||box.height>70)continue
    if(!await x.evaluate(el=>{
     if(el.closest('[inert],form,a[href],textarea,input,nav,[contenteditable=true],[data-message-id],[data-msg-id],[data-msgid],.message-item,.msg-item,.chat-item,[class*="bubble" i],.incoming,.received,.sent,.message-left,.message-right'))return false
     const control=el.closest('button,[role=button],[data-load-more],.load-more,.loadMore,.history-more,.more-history,.more-msg,.more-message,.get-more,[class*="load-more" i],[class*="loadMore" i]')
     if(!control||control.getAttribute('aria-hidden')==='true'||control.querySelector('a,input,textarea,video,iframe,img')||control.innerText.trim()!==el.innerText.trim())return false
     return el.getClientRects().length>0&&(!el.checkVisibility||el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))
    }).catch(()=>false))continue
    if(doClick)await x.click({timeout:2000}).catch(()=>{})
    return true
   }finally{await x.dispose().catch(()=>{})}
  }
  return false
 }
 let up=0,down=0,scopedBeginning=false,hitPrior=false,readDay=false
 const when=d=>{
  if(!d)return ''
  const a=d.visibleFirstTime,z=d.visibleLastTime
  if(a||z)return '，'+scope.date+' '+(a||z)+(a&&z&&a!==z?' 至 '+z:'')
  if(d.visibleCount)return '，看到 '+scope.date+' 的消息'
  if(d.visibleBefore)return '，看到早于 '+scope.date+' 的消息'
  if(d.visibleAfter)return '，看到晚于 '+scope.date+' 的消息'
  return '，'+dates()
 }
 // Use a real wheel in the right panel, with overlap for items at a page
 // edge. Only fall back to setting the scroll offset when the wheel stalled.
 const traverse=async(before,direction)=>{
  await b.gate()
  const rising=direction==='up',sign=rising?-1:1
  const distance=Math.min(Math.max(28,Math.floor(before.height*.61)),rising?before.top:before.max-before.top)
  const sent=await wheel(sign*distance)
  if(!sent)await move(direction)
  let next=await stable()
  if(sent&&next.sig===before.sig&&Math.abs(next.top-before.top)<1){
   await move(direction)
   next=await stable()
  }
  const pixels=Math.round(sign*(next.top-before.top))
  if(next.max===before.max&&pixels>0){
   const counter=rising?++up:++down
   if(rising){
    upPixels+=pixels
    if(b.geometry)b.geometry.滚动距离=(b.geometry.滚动距离||0)+pixels
   }
   log((rising?'右侧上翻':'向下核对')+'第 '+counter+' 次，移动 '+pixels+' 像素'+when(next.day))
  }else if(next.sig!==before.sig){
   log('聊天列表已更新，重新核对位置'+when(next.day))
  }else log('右栏暂未移动，正在复核可滚动区域')
  return next
 }
 log(scope?'只查看 '+scope.date+' 的聊天，正在核对右边的消息列表':'正在向上翻到最早的聊天记录')
 let state=await stable(),clicks=0,lastPage='',lastAt=Date.now(),nudged=false
 if(scope){
  const startHere=b.keepCurrent&&state.day.visibleCount>0
  if(b.showWindow){
   await chat.evaluate(n=>n.animate?.([{outline:'3px solid #1974ff',outlineOffset:'-4px'},{outline:'3px solid #1974ff',outlineOffset:'-4px'},{outline:'3px solid transparent',outlineOffset:'-4px'}],{duration:3500})&&true,undefined,{timeout:900}).catch(()=>{})
  }
  const bounds=await chat.boundingBox?.({timeout:850}).catch(()=>null)
  if(bounds)log('已找到右侧消息区 '+Math.round(bounds.width)+'×'+Math.round(bounds.height)+'，可滚动 '+Math.round(state.max)+' 像素')
  if(startHere)log('从当前画面向上翻，再向下核对至当日末尾')
  if(!state.atBottom&&!startHere){
   await move('bottom')
   state=await stable()
   for(let attempt=0;attempt<3&&!state.atBottom;attempt++){
    await move('bottom');state=await stable()
   }
   if(!state.atBottom)historyFail('右侧聊天未能定位到最新消息，待重试')
  }
  log(dates()+'，窗口高 '+Math.round(state.height)+' 像素，可滚动 '+Math.round(state.max)+' 像素')
  if(state.max<2)log('当前聊天不足一屏，正在核查是否还有更早消息')
  else if(!startHere)log('已到右侧聊天底部，准备逐段上翻'+when(state.day))
  // The title can change before the most recent messages are painted.
  if(!state.day.count&&(!state.day.latest||state.day.latest<scope.date)){
   log('暂未看到指定日期，等待该客户的聊天加载')
   const start=Date.now()
   while(Date.now()-start<waitTop&&!state.day.count&&(!state.day.latest||state.day.latest<scope.date)){
    await pause(350);state=await stable()
    if(!state.atBottom){await move('bottom');state=await stable()}
    // Do not block a wheel-only history loader on a short, undated page.
    if(state.atTop&&!state.day.latest&&Date.now()-start>1500)break
   }
  }
 }
 let stalled=0,signalSent=false,firstLoad=0,revision=generation
 while(steps++<1800){
  await b.gate()
  if(scope&&state.day.visibleBefore){
   upComplete=true;hitPrior=true
   log('已到 '+scope.date+' 的起点，排除更早日期的消息和附件')
   break
  }
  if(!state.atTop){
   const previous=state
   if(scope)state=await traverse(previous,'up')
   else{
    if(stalled&&await wheel(-220))await pause(120)
    else await move('up')
    state=await stable()
   }
   stalled=state.sig===previous.sig&&Math.abs(state.top-previous.top)<1?stalled+1:0
   if(stalled>=3)historyFail('聊天区无法继续向上翻'+(scope?'，'+movement()+'，请打开右侧“消息”并重试':'，待重试'))
   lastPage='';continue
  }
  if(lastPage!==state.sig){
   if(lastPage)historyPages++
   lastPage=state.sig;lastAt=Date.now();firstLoad=lastAt;revision=generation
   nudged=false;clicks=0;signalSent=false
   if(historyPages>180)historyFail('聊天记录过长，尚未翻到开头，待重试')
  }
  if(revision!==generation){
   lastAt=Date.now();revision=generation
  }
  if(Date.now()-firstLoad>maxLoad+waitTop*2)historyFail('顶部持续刷新，聊天尚未读全，待重试')
  if(state.end){upComplete=true;log('已看到聊天开头标记，开始顺序核对');break}
  if(!clicks&&await clickMore()){
   clicks++;lastAt=Date.now()
   await pause(260)
  }else if(!clicks&&!signalSent){
   signalSent=true
   if(scope)log('已到当前顶部，再等 '+Math.round(waitTop/1000)+' 秒确认是否还有消息')
   if(!await wheel(-150))await inspect('signal')
   lastAt=Date.now()
  }else if(!clicks&&!nudged&&Date.now()-lastAt>1250){
   nudged=true
   if(state.max>10){
    await move('nudge')
    const middle=await inspect('')
    if(middle&&!middle.empty&&!middle.busy&&middle.sig===state.sig)await move('top')
   }else await inspect('signal')
  }else if(Date.now()-lastAt>=waitTop){
   if(clicks&&await clickMore(false)){
    if(clicks>=2)historyFail('页面仍显示查看更多消息，未读完整，待重试')
    await clickMore();clicks++;lastAt=Date.now()
   }else{upComplete=true;break}
  }else await pause(175)
  const next=await stable()
  if(next.sig!==state.sig){
   log('已载入更早的记录，继续向上翻')
   if(!next.atTop)historyPages++
  }
  state=next
 }
 if(!upComplete)historyFail('尚未确认聊天开头，保留待重试')
 if(!state.end&&!hitPrior)log('已到当前可见顶部，等待后未发现更早记录，开始顺序核对')
 // Re-check the owner immediately before each window and after the final
 // refresh. Do not submit any material if the original top becomes stale.
 let prior='',windows=0,stuck=0
 for(let i=0;i<1800;i++){
  await b.gate()
  const now=await stable()
  if(!scopedBeginning&&(!now.atTop&&!(scope&&now.day.visibleBefore)||now.sig!==state.sig))historyFail('开始读取时又出现更早消息，需重新核对')
  scopedBeginning=true
  state=now
  const sig=state.sig+'|'+Math.round(state.top)
  if(sig===prior&&!state.atBottom){
   if(++stuck>2)historyFail('向下核对时页面未移动，待重试')
   if(!await wheel(185))await move('down')
   continue
  }
  prior=sig;stuck=0
  if(!scope||state.day.visibleCount||state.day.count&&!state.day.visibleBefore&&!state.day.visibleAfter){
   // The reader and each preview/download guard share exactly the same
   // validated DOM nodes. An old handle expires as soon as the view changes.
   if(lease.handle){
    if(!await lease.handle.evaluate(s=>s.valid()).catch(()=>false))historyFail('读取时间时消息刷新，已取消这次读取')
    b.scope.screen=lease.handle
   }
   try{await capture(chat,state)}
   finally{if(lease.handle&&b.scope)delete b.scope.screen}
   windows++;readDay=true
  }
  if(scope&&state.day.visibleAfter&&readDay){
   log('已到 '+scope.date+' 的结束位置，共核对 '+windows+' 段，跳过之后的日期')
   return chat
  }
  if(state.atBottom){
   await pause(520)
   const tail=await stable()
   if(tail.atBottom&&state.sig===tail.sig){
    if(scope&&!readDay){
     log(dates()+'，'+movement()+'，未读取其他日期的资料')
     const diag=await chat.evaluate(el=>{
      const raw=(el.innerText||'').normalize('NFKC')
      const stamps=(raw.match(/(?:\d{2,4}[-./年]\d{1,2}[-./月]\d{1,2}日?|今天|昨天)\s*\d{1,2}:\d{2}/g)||[]).length
      const pics=el.querySelectorAll('canvas,img').length
      const frames=el.querySelectorAll('iframe').length
      const nested=[...el.querySelectorAll('*')].filter(n=>n.shadowRoot).length
      return '时间字样 '+stamps+' 处，图像元素 '+pics+' 处，内嵌区域 '+frames+'/'+nested
     },undefined,{timeout:1300}).catch(()=>'消息区正在更新')
     log('自动检查结果。'+diag+'，'+report())
     const hint=hintText()||(earliest&&(scope.date<earliest||scope.date>latest)?'请核对所选日期':report()+'，'+diag+'，'+movement())
     historyFail('无法核实 '+scope.date+' 的聊天时间，'+dates()+'，'+hint+'，未读取其他日期的资料')
    }
    log(scope?'已核对 '+scope.date+' 的聊天 '+windows+' 段，实际上翻 '+up+' 次':'已核对到对话末尾，共查看 '+windows+' 段')
    return chat
   }
   continue
  }
  if(scope)await traverse(state,'down')
  else await move('down')
 }
 historyFail('还没有核对到对话末尾，保留待重试')
}
module.exports={walk,joinHistory,historyFail}
