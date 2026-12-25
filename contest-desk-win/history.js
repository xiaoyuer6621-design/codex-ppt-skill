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
  for(const [a,b] of [[.51,.36],[.32,.43],[.71,.55],[.48,.67]]){
   const x=r.width*a,y=r.height*b
   const hit=e.ownerDocument.elementFromPoint(x+r.left,y+r.top)
   if(hit&&e.contains(hit)&&!hit.closest('a,input,textarea,button,video,iframe,select,[role=button],[contenteditable=true]'))return {x,y}
  }
  return null
 }
 if(move==='signal'){
  e.dispatchEvent(new Event('scroll',{bubbles:false}))
  return true
 }
 if(move){
  let to=move==='up'?Math.max(original-amount,0):move==='down'?Math.min(max,original+amount):move==='nudge'?Math.min(9,max):0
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
 const empty=!full&&!Array.from(e.querySelectorAll('img,canvas,video,a[download]')).some(n=>visible(n)&&n.getBoundingClientRect().width>55&&!n.closest('[class*="avatar" i],[class*="emoji" i]'))
 const pending=[...e.querySelectorAll('img')].filter(n=>!n.complete&&n.width>56&&visible(n)).some(n=>{
  const b=n.getBoundingClientRect(),q=e.getBoundingClientRect()
  return b.top<q.bottom&&b.bottom>q.top
 })
 const top=Math.max(0,Math.min(max,original))
 const sig=[first,last,full.length,e.scrollHeight,e.childElementCount,e.querySelectorAll('img,a[href],[data-message-id],[data-msg-id]').length].join('|')
 return {sig,busy,empty,pending,end,reverse,top,max,atTop:top<2,atBottom:max-top<2}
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
async function walk(b,initial,refresh,capture){
 let chat=initial,historyPages=0,steps=0,upComplete=false
 const waitTop=Math.round(Math.min(30,Math.max(5,Number(b.c?.historyWait)||8))*1000)
 const maxLoad=Math.max(30000,waitTop+12000)
 const tag=b.label?b.label+' · ':''
 const log=m=>b.log(tag+m)
 const inspect=async action=>chat.evaluate(inspectHistory,action,{timeout:850}).catch(()=>null)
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
     if(q)chat=q
    }
   }else{
    if(prev!==s.sig){sameSince=Date.now();prev=s.sig}
    else if(Date.now()-sameSince>=(loadingSeen?500:175)){
     const checked=refresh?await refresh():chat
     if(checked){
      chat=checked
      const now=await inspect('')
      if(now&&!now.busy&&!now.empty&&now.sig===s.sig&&Math.abs(now.top-s.top)<2)return now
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
 log('正在向上翻到最早的聊天记录')
 let state=await stable(),clicks=0,lastPage='',lastAt=Date.now(),nudged=false
 let stalled=0,signalSent=false,firstLoad=0,revision=generation
 while(steps++<1800){
  await b.gate()
  if(!state.atTop){
   const previous=state
   if(stalled&&await wheel(-220))await pause(120)
   else await move('up')
   state=await stable()
   stalled=state.sig===previous.sig&&Math.abs(state.top-previous.top)<1?stalled+1:0
   if(stalled>=3)historyFail('聊天区无法继续向上翻，待重试')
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
 if(!state.end)log('已到当前可见顶部，等待后未发现更早记录，开始顺序核对')
 // Re-check the owner immediately before each window and after the final
 // refresh. Do not submit any material if the original top becomes stale.
 let prior='',windows=0,stuck=0
 for(let i=0;i<1800;i++){
  await b.gate()
  const now=await stable()
  if(!windows&&(!now.atTop||now.sig!==state.sig))historyFail('开始读取时又出现更早消息，需重新核对')
  state=now
  const sig=state.sig+'|'+Math.round(state.top)
  if(sig===prior&&!state.atBottom){
   if(++stuck>2)historyFail('向下核对时页面未移动，待重试')
   if(!await wheel(185))await move('down')
   continue
  }
  prior=sig;stuck=0
  await capture(chat,state)
  windows++
  if(state.atBottom){
   await pause(520)
   const tail=await stable()
   if(tail.atBottom&&state.sig===tail.sig){
    log('已核对到对话末尾，共查看 '+windows+' 段')
    return chat
   }
   continue
  }
  await move('down')
 }
 historyFail('还没有核对到对话末尾，保留待重试')
}
module.exports={walk,joinHistory,historyFail}
