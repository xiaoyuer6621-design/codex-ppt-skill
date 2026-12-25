'use strict'
// No credentials, page APIs or external services. Inspect the visible conversation only.
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const moreText=/^(?:点击|点此)?(?:查看更多消息|加载更多消息|查看历史消息|加载更早消息|加载更多聊天记录|查看更多聊天记录|查看更多历史消息|加载更多历史消息|获取更多消息|查看更早消息|查看更早的消息)$/
function inspectHistory(e,move){
 if(!e.isConnected||!e.getClientRects().length||e.closest('[hidden],[inert],[aria-hidden=true]'))return null
 const visible=n=>!!n?.getClientRects().length&&(!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))
 if(!visible(e)||e.clientHeight<28)return null
 const reverse=getComputedStyle(e).flexDirection==='column-reverse'
 const max=Math.max(0,e.scrollHeight-e.clientHeight)
 const original=reverse?max+e.scrollTop:e.scrollTop
 const amount=Math.max(20,Math.floor(e.clientHeight*.74))
 if(move){
  let to=move==='up'?Math.max(original-amount,0):move==='down'?Math.min(max,original+amount):move==='nudge'?Math.min(9,max):0
  e.scrollTop=reverse?to-max:to
  return true
 }
 const full=(e.innerText||'').trim()
 const first=full.slice(0,270),last=full.slice(-190)
 const busy=e.matches('[aria-busy=true]')||[...e.querySelectorAll('[aria-busy=true],[role=progressbar],.loading,.ant-spin-spinning,.el-loading-mask,.loading-mask,.van-loading,.ant-spin-dot-spin,.el-loading-spinner')].some(visible)||
 /^(?:正在|请稍候，?)?(?:加载|获取|刷新|请求)(?:中|更多|历史|聊天|会话|消息|记录|数据|中请稍候|请稍后|[\s.…。]){1,18}$/m.test(first+'\n'+last)
 const end=/^(?:已(?:经)?(?:到达?|是)?(?:最早(?:的)?(?:一条)?(?:消息|聊天记录)|顶部)|没有更(?:早|多)(?:的)?(?:聊天记录|消息|记录|数据)?了?|暂无更多(?:消息|记录)|以上是全部(?:消息|聊天记录)|已加载全部(?:消息|聊天记录)|聊天记录已全部加载)[.。\s…]*$/m.test(first+'\n'+(reverse?last:''))
 const pending=[...e.querySelectorAll('img')].filter(n=>!n.complete&&n.width>56&&visible(n)).some(n=>{
  const b=n.getBoundingClientRect(),q=e.getBoundingClientRect()
  return b.top<q.bottom&&b.bottom>q.top
 })
 const top=Math.max(0,Math.min(max,original))
 const sig=[first,last,full.length,e.scrollHeight,e.childElementCount,e.querySelectorAll('img,a[href],[data-message-id],[data-msg-id]').length].join('|')
 return {sig,busy,pending,end,reverse,top,max,atTop:top<2,atBottom:max-top<2}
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
 const waitTop=Math.min(6800,Math.max(3500,(b.delay||900)+1600))
 const tag=b.label?b.label+' · ':''
 const log=m=>b.log(tag+m)
 const inspect=async action=>chat.evaluate(inspectHistory,action,{timeout:1000}).catch(()=>null)
 const stable=async()=>{
  const start=Date.now()
  let prev='',sameSince=start,waiting=false,loadingSeen=false
  for(;;){
   await b.gate()
   let s=await inspect('')
   if(!s||s.busy||s.pending&&Date.now()-start<4600){
    sameSince=Date.now();prev=''
    if(!waiting&&Date.now()-start>750){log('正在加载聊天记录，等待页面恢复');waiting=true}
    if(!s&&refresh){const q=await refresh();if(q)chat=q}
    loadingSeen=true
   }else{
    if(prev!==s.sig){sameSince=Date.now();prev=s.sig}
    else if(Date.now()-sameSince>=(loadingSeen?480:175)){
     const checked=refresh?await refresh():chat
     if(checked){
      chat=checked
      const now=await inspect('')
      if(now&&!now.busy&&now.sig===s.sig)return now
     }
     prev='';sameSince=Date.now()
    }
   }
   if(Date.now()-start>25000)historyFail('聊天记录加载超时或客户身份不能确认，保留待重试')
   await pause(190)
  }
 }
 const move=async how=>{
  await b.gate()
  await inspect(how)
  await pause(145)
 }
 const clickMore=async()=>{
  const actions=chat.getByText(moreText)
  const n=Math.min(8,await actions.count().catch(()=>0))
  for(let i=0;i<n;i++){
   const x=actions.nth(i)
   if(!await x.isVisible().catch(()=>false))continue
   if(!await x.evaluate(el=>!el.closest('form,a[href]:not([href="#"]),[contenteditable=true],textarea,nav,[disabled],[aria-disabled=true]')&&el.getClientRects().length>0&&(!el.checkVisibility||el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})),null,{timeout:900}).catch(()=>false))continue
   await x.click({timeout:2600}).catch(()=>{})
   return true
  }
  return false
 }
 log('正在向上翻到最早的聊天记录')
 let state=await stable(),clicks=0,lastPage='',lastAt=Date.now(),nudged=false
 // Page up with overlap. Reacquire the panel after every replacement.
 while(steps++<1800){
  await b.gate()
  if(!state.atTop){
   await move('up')
   const next=await stable()
   if(next.sig===state.sig&&Math.abs(next.top-state.top)<1)historyFail('聊天区无法继续向上翻，待重试')
   state=next;lastPage='';continue
  }
  if(lastPage!==state.sig){
   if(lastPage)historyPages++
   lastPage=state.sig;lastAt=Date.now();nudged=false;clicks=0
   if(historyPages>180)historyFail('聊天记录过长，尚未翻到开头，待重试')
  }
  if(state.end){upComplete=true;log('已看到聊天开头标记，开始顺序核对');break}
  if(!clicks&&await clickMore()){
   clicks++;lastAt=Date.now()
   await pause(260)
  }else if(!nudged&&state.max>10&&Date.now()-lastAt>1200){
   nudged=true;await move('nudge');await move('top')
  }else if(Date.now()-lastAt>=waitTop){
   if(clicks){
    if(clicks<2&&await clickMore()){clicks++;lastAt=Date.now()}
    else if(clicks>1&&await chat.getByText(moreText).first().isVisible().catch(()=>false))historyFail('页面仍显示查看更多消息，未读完整，待重试')
    else{upComplete=true;break}
   }else{upComplete=true;break}
  }else await pause(160)
  const next=await stable()
  if(next.sig!==state.sig){
   log('已载入更早的记录，继续向上翻')
   if(!next.atTop)historyPages++
  }
  state=next
 }
 if(!upComplete)historyFail('尚未确认聊天开头，保留待重试')
 if(!state.end)log('已到当前可见顶部，等待后未发现更早记录，开始顺序核对')
 // Collect only after reaching the earliest available message. Re-check the active
 // customer before each window; nothing is uploaded while the timeline is moving.
 let finished=false,prior='',windows=0
 for(let i=0;i<1800;i++){
  await b.gate()
  state=await stable()
  const sig=state.sig+'|'+Math.round(state.top)
  if(sig===prior&&!state.atBottom)historyFail('向下核对时页面未移动，待重试')
  prior=sig
  await capture(chat,state)
  windows++
  if(state.atBottom){
   await pause(480)
   const tail=await stable()
   if(tail.atBottom&&state.sig===tail.sig){finished=true;break}
   continue
  }
  await move('down')
 }
 if(!finished)historyFail('还没有核对到对话末尾，保留待重试')
 log('已从开头核对到末尾，共查看 '+windows+' 段')
 return chat
}
module.exports={walk,joinHistory,historyFail}
