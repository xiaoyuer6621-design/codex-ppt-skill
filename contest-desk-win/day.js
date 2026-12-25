'use strict'
// Executed as a single browser evaluation, including inside an iframe. Never
// infer a date from a file name, a deadline in the conversation, or an unanchored clock.
function inspectDay(chat,{date,today,keepNodes=false}={}){
 const all=[...chat.querySelectorAll('*')],index=new Map(all.map((n,i)=>[n,i]))
 const out={indices:[],lines:[],fromCustomer:[],earliest:'',latest:'',count:0,undated:0,firstTime:'',lastTime:'',visibleFirstTime:'',visibleLastTime:'',visibleCount:0,visibleBefore:false,visibleAfter:false}
 if(keepNodes){out.root=chat;out.nodes=[]}
 const iso=ms=>new Date(ms).toISOString().slice(0,10)
 today=today||iso(Date.now()+28800000)
 date=date||today
 const dayValue=d=>Date.parse(d+'T00:00:00Z')
 const valid=d=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(dayValue(d))&&iso(dayValue(d))===d
 if(!valid(today)||!valid(date)||!chat.isConnected)return out
 const bounds=chat.getBoundingClientRect(),win=chat.ownerDocument.defaultView
 const top=Math.max(0,bounds.top),bottom=Math.min(win.innerHeight,bounds.bottom)
 const inView=n=>{
  const b=n.getBoundingClientRect()
  return b.bottom>top&&b.top<bottom&&b.height>0&&b.width>0&&b.left<bounds.right&&b.right>bounds.left
 }
 const incoming='[data-sender=customer],[data-role=customer],[data-direction=in],.incoming,.received,.from-customer,.is-left,.message-left,.msg-left,.chat-left'
 const outgoing='[data-sender=staff],[data-role=staff],[data-direction=out],.outgoing,.from-staff,.message-right,.msg-right,.chat-right'
 const record='[data-message-id],[data-msg-id],[data-msgid],[data-messageid],[data-message-time],[data-msg-time],.message-item,.message-row,.msg-item,.msg-row,.chat-item,.chat-message,.chat-record-item,.messageItem,.chatItem,.msgItem,article,[role=listitem],'+incoming+','+outgoing
 const ignore='[hidden],[inert],[aria-hidden=true],script,style,template,iframe,nav,footer,form,blockquote,[contenteditable=true],.quoted,.quote,.reply-preview,.forward-message,[class*="avatar" i],[class*="emoji" i],.loading,.loading-mask,.el-loading-mask,.ant-spin-spinning'
 const content='a,button,textarea,input,pre,code,blockquote,[role=button],[data-filename],[data-file-name],.file-card,.file-message,.file-name,.filename,.msg-content,.message-content,.chat-content,.msg-text,.message-text,.chat-text,.text-content,.bubble,[class*="bubble" i],[class*="filename" i]'
 const visible=new Set(),rows=new Set(),marks=new Map(),counts=new Map(),rowCounts=new Map()
 const media='img,canvas,a[href],a[download],[data-filename],[data-file-name],.file-card,.file-message,[style*="url("]'
 const pad=v=>String(v).padStart(2,'0')
 const norm=s=>String(s||'').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim()
 const hint=n=>/(?:^|[-_ ])(?:time|date|timestamp|datetime|stamp|msgtime|chattime|sendtime|createtime|msgdate|dateline|dateitem|timeline)(?:$|[-_ ])/i.test(String(n.className||''))||n.tagName==='TIME'
 const attrKeys=['data-message-time','data-msg-time','data-send-time','data-created-at','data-create-time','data-timestamp','datetime','data-time','data-date']
 const dayRe='(?:今天|今日|昨天|昨日|前天|(?:(?:20)?[0-9]{2}[-./年])?[0-9]{1,2}[-./月][0-9]{1,2}日?)'
 const stamp=new RegExp('^(.*?)('+dayRe+')(?:\\s*[(]?(?:星期|周)[一二三四五六日天][)]?)?(?:[T ]*(上午|下午|晚上|中午|凌晨|早上)?\\s*(\\d{1,2}):(\\d\\d)(?::\\d\\d(?:\\.\\d+)?)?)?$')
 const clock=/^(上午|下午|晚上|中午|凌晨|早上)?\s*(\d{1,2}):(\d\d)(?::\d\d)?$/
 function parse(raw,meta=false,allowName=false){
  const s=norm(raw)
  if(!s||s.length>138)return null
  if(meta&&(/^\d{10}(?:\d{3})?$/.test(s)||/^20\d\d-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/.test(s))){
   const time=(/^\d+$/.test(s)?Number(s)*(s.length===10?1000:1):Date.parse(s))+28800000
   if(!Number.isFinite(time)||!valid(iso(time)))return null
   return {day:iso(time),time:new Date(time).toISOString().slice(11,16)}
  }
  const m=stamp.exec(s),c=!m&&clock.exec(s)
  if(!m&&!c)return null
  const [prefix,day,period,hour,minute]=m?m.slice(1):['','',...c.slice(1)]
  if(prefix&&(!allowName||!hour||prefix.length>82||/截止|截至|之前|以后|提交|报送|通知|要求|参赛|比赛|日期|时间|交稿|作品|活动|请|附件|下载|报名|工作日|有效期|^\d+$|[。:；;!?！？]/.test(prefix)))return null
  let time=''
  if(hour!=null){
   let h=+hour
   if(h>23||+minute>59)return null
   if(period&&h<12&&/下午|晚上|中午/.test(period))h+=12
   if(h===12&&/上午|凌晨/.test(period||''))h=0
   time=pad(h)+':'+minute
  }
  if(!day)return {day:'',time}
  if(/今|昨|前/.test(day))return {day:iso(dayValue(today)-(/今/.test(day)?0:/昨/.test(day)?1:2)*86400000),time}
  const parts=day.match(/\d+/g)
  let y=parts.length===3?parts.shift():today.slice(0,4)
  if(y.length===2)y='20'+y
  const suffix='-'+pad(+parts[0])+'-'+pad(+parts[1])
  let full=y+suffix
  // Month/day labels in a year boundary use the preceding year, never a future chat.
  if(day.match(/\d+/g).length===2&&full>today)full=(+y-1)+suffix
  if(!valid(full))return null
  return {day:full,time}
 }
 const within=(n,sel)=>{const a=n.closest(sel);return a&&a!==chat&&chat.contains(a)?a:null}
 for(const n of all){
  if(n.parentElement!==chat&&!visible.has(n.parentElement)||n.matches(ignore))continue
  if(n.checkVisibility&&!n.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true})&&win.getComputedStyle(n).display!=='contents')continue
  visible.add(n)
  const isRow=n.matches(record)
  if(isRow)rows.add(n)
  if(within(n,content)&&!isRow)continue
  const timeHint=hint(n)
  let t=null,explicit=false
  if(isRow||timeHint||n.hasAttribute('data-time')||n.hasAttribute('data-date')||n.hasAttribute('data-timestamp')){
   for(const k of attrKeys){
    if(n.hasAttribute(k)&&(t=parse(n.getAttribute(k),true))){explicit=true;break}
   }
   if(!t&&timeHint&&n.title){t=parse(n.title,true);explicit=!!t}
  }
  if(!t&&n.childElementCount<=5){
   const header=/head|meta|sender|author|name|info|from/i.test(String(n.className||''))||n.tagName==='HEADER'
   const own=[...n.childNodes].filter(x=>x.nodeType===3).map(x=>norm(x.textContent)).filter(Boolean)
   const row=within(n,record)
   const structural=header||timeHint||n===row||!row||n===row.firstElementChild||n.parentElement===row.firstElementChild
   if(!structural)continue
   for(const s of own){
    if(s.length>138)continue
    t=parse(s,false,header||timeHint||n===row||!!row&&n===row.firstElementChild||!row&&n.parentElement!==chat)
    if(!t&&header){
     const left=s.match(/^(.{2,16}?[ T]?\d{1,2}:\d\d(?::\d\d)?)\s+[^\s]{1,60}$/)
     if(left)t=parse(left[1])
    }
    if(t)break
   }
   if(!t&&timeHint&&n.textContent?.length<140)t=parse(n.innerText,false,false)
   if(t&&t.day&&!t.time&&!timeHint&&!header&&row)continue
  }
  if(t)marks.set(n,{...t,explicit})
 }
 // Partition wrappers at time and row boundaries, so a shared parent can
 // never authorize an adjacent, earlier message or its attachments.
 for(let i=all.length-1;i>=0;i--){
  const n=all[i]
  if(!visible.has(n))continue
  const parent=n.parentElement
  let total=counts.get(n)||0
  if(marks.has(n)&&!total)total++
  counts.set(n,total)
  counts.set(parent,(counts.get(parent)||0)+total)
  const r=rows.has(n)?1:rowCounts.get(n)||0
  rowCounts.set(parent,(rowCounts.get(parent)||0)+r)
 }
 const units=[]
 function partition(n){
  if(!visible.has(n))return
  const nested=rowCounts.get(n)||0,mc=counts.get(n)||0
  if(rows.has(n)&&nested<=1){units.push(n);return}
  if((nested>1||mc>1||!rows.has(n)&&!marks.has(n)&&(nested||mc)&&n.childElementCount>1)){
   if(!nested&&mc===1&&!marks.has(n)){
    const first=[...n.children].find(c=>visible.has(c)&&!c.matches('[class*="head-img" i]'))
    if(first&&counts.get(first)&&n.childElementCount<=4&&n.querySelector(media)&&!n.querySelector('article,li')){units.push(n);return}
   }
   const kids=[...n.children]
   if(win.getComputedStyle(n).flexDirection==='column-reverse')kids.reverse()
   for(const c of kids)partition(c)
  }else units.push(n)
 }
 const children=[...chat.children]
 if(win.getComputedStyle(chat).flexDirection==='column-reverse')children.reverse()
 for(const c of children)partition(c)
 const addDay=(day,seen)=>{
  if(!out.earliest||day<out.earliest)out.earliest=day
  if(day>out.latest)out.latest=day
  if(seen&&day<date)out.visibleBefore=true
  if(seen&&day>date)out.visibleAfter=true
 }
 const addTime=(s,first,last)=>{
  if(s&&(!out[first]||s<out[first]))out[first]=s
  if(s&&s>out[last])out[last]=s
 }
 const nonMessage=/^(?:[.。\s…]*|(?:点击)?(?:加载|查看更多|加载更多|没有更多|暂无更多|已加载全部|已经到达顶部|已到顶部|没有更早)(?:历史|聊天|消息|记录|数据|中|了|的|[.。…\s])*)$/
 let separator='',prior='',priorTime=''
 for(const root of units){
  const scope=[root,...root.querySelectorAll('*')].filter(n=>visible.has(n))
  const seen=inView(root)||scope.some(inView)
  const local=scope.map(n=>marks.get(n)).filter(Boolean)
  const days=new Set(local.map(t=>t.day).filter(Boolean))
  const time=local.find(t=>t.time)?.time||''
  const ownDay=days.size===1?[...days][0]:''
  const typed=rows.has(root)||scope.some(n=>rows.has(n))
  const payload=scope.some(n=>n.matches(media))||typed
  const label=norm(root.innerText)
  if(!payload&&!local.length&&nonMessage.test(label))continue
  if(days.size>1){out.undated++;separator='';prior='';priorTime='';continue}
  if(ownDay&&ownDay!==prior){priorTime='';separator=''}
  if(ownDay){prior=ownDay;addDay(ownDay,seen)}
  if(!typed&&!payload&&ownDay&&local.length&&
    (marks.has(root)&&!root.childElementCount||parse(label,false,true)||scope.some(n=>hint(n)&&n.innerText===root.innerText))){
   separator=ownDay;priorTime=time
   continue
  }
  // Do not carry a single stamped row's date into an unrelated undated row.
  // A time-only row may follow its day separator, but a midnight wrap needs a new anchor.
  if(!ownDay&&time&&priorTime&&time<priorTime){prior='';separator='';priorTime=''}
  const day=ownDay||separator||(time?prior:'')
  if(time&&day)priorTime=time
  if(!day){if(payload||time||label&&!nonMessage.test(label))out.undated++;continue}
  addDay(day,seen)
  if(day!==date)continue
  out.count++
  if(seen)out.visibleCount++
  addTime(time,'firstTime','lastTime')
  if(seen)addTime(time,'visibleFirstTime','visibleLastTime')
  for(const n of scope){out.indices.push(index.get(n));if(keepNodes)out.nodes.push(n)}
  const isCustomer=scope.some(n=>n.matches(incoming))&&!scope.some(n=>n.matches(outgoing))
  const parts=[]
  const walker=chat.ownerDocument.createTreeWalker(root,4)
  for(let t=walker.nextNode();t;t=walker.nextNode()){
   const n=t.parentElement
   if(!visible.has(n)||n.closest('button,style,script'))continue
   for(const text of t.textContent.split(/\r?\n/)){
    const s=text.trim()
    if(!s||marks.has(n)&&parse(s,false,true))continue
    parts.push(s)
   }
  }
  out.lines.push(...parts)
  if(isCustomer)out.fromCustomer.push(...parts)
 }
 return out
}
module.exports={inspectDay}
