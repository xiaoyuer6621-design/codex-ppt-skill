'use strict'
// Executed as a single browser evaluation, including inside an iframe. Never
// infer a date from a file name, a deadline in the conversation, or an unanchored clock.
function inspectDay(chat,{date,today,keepNodes=false}={}){
 const all=[...chat.querySelectorAll('*')],index=new Map(all.map((n,i)=>[n,i]))
 const out={stampCount:0,clockOnlyCount:0,indices:[],lines:[],fromCustomer:[],earliest:'',latest:'',count:0,undated:0,firstTime:'',lastTime:'',visibleFirstTime:'',visibleLastTime:'',visibleCount:0,visibleBefore:false,visibleAfter:false}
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
 const ignore='[hidden],[inert],[aria-hidden=true],script,style,template,iframe,nav,footer,form,blockquote,[contenteditable=true],.quoted,.quote,.reply-preview,.forward-message,[class*="quote-" i],[class*="-quote" i],[class*="forward-record" i],[class*="reply-content" i],[class*="avatar" i],[class*="emoji" i],.loading,.loading-mask,.el-loading-mask,.ant-spin-spinning'
 const content='a,button,textarea,input,pre,code,blockquote,[role=button],[data-filename],[data-file-name],.file-card,.file-message,.file-name,.filename,.msg-text,.message-text,.chat-text,.text-content,.bubble,[class*="bubble" i],[class*="filename" i]'
 const generic='.msg-content,.message-content,.chat-content'
 const visible=new Set(),rows=new Set(),marks=new Map(),counts=new Map(),rowCounts=new Map()
 const media='img,canvas,a[href],a[download],[data-filename],[data-file-name],.file-card,.file-message,[style*="url("]'
 const pad=v=>String(v).padStart(2,'0')
 const norm=s=>String(s||'').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim()
 const hint=n=>/(?:^|[-_ ])(?:time|date|timestamp|datetime|stamp|msgtime|chattime|sendtime|createtime|msgdate|dateline|dateitem|timeline)(?:$|[-_ ])/i.test(String(n.className||''))||n.tagName==='TIME'
 const attrKeys=['data-message-time','data-msg-time','data-send-time','data-created-at','data-create-time','data-timestamp','datetime','data-time','data-date']
 const dayRe='(?:今天|今日|昨天|昨日|前天|(?:(?:20)?[0-9]{2}[-./年])?[0-9]{1,2}[-./月][0-9]{1,2}日?)'
 const notName=/截止|截至|之前|以后|提交|报送|通知|要求|参赛|比赛|日期|时间|交稿|作品|活动|请|附件|下载|报名|工作日|有效期|报价|价格|付款|支付|元(?:整|起|每|\/)|[￥¥]|[。:；;!?！？]/
 const startStamp=new RegExp('^('+dayRe+'[ T]*(?:上午|下午|晚上|中午|凌晨|早上)?\\s*\\d{1,2}:\\d\\d(?::\\d\\d)?)([^\\d:][^\\r\\n]{0,80})$')
 const stamp=new RegExp('^(.*?)('+dayRe+')(?:\\s*[(]?(?:星期|周)[一二三四五六日天][)]?)?(?:[T ]*(上午|下午|晚上|中午|凌晨|早上)?\\s*(\\d{1,2}):(\\d\\d)(?::\\d\\d(?:\\.\\d+)?)?)?$')
 const clock=/^(上午|下午|晚上|中午|凌晨|早上)?\s*(\d{1,2}):(\d\d)(?::\d\d)?$/
 function parse(raw,meta=false,allowName=false){
  const s=norm(raw).replace(/(\d)\s*([-.:年/月])\s*(?=\d)/g,'$1$2')
  if(!s||s.length>138)return null
  if(meta&&(/^\d{10}(?:\d{3})?$/.test(s)||/^20\d\d-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/.test(s))){
   const time=(/^\d+$/.test(s)?Number(s)*(s.length===10?1000:1):Date.parse(s))+28800000
   if(!Number.isFinite(time)||!valid(iso(time)))return null
   return {day:iso(time),time:new Date(time).toISOString().slice(11,16)}
  }
  const m=stamp.exec(s),c=!m&&clock.exec(s)
  if(!m&&!c&&allowName){
   const leading=startStamp.exec(s)
   if(leading&&leading[2].trim()&&!notName.test(leading[2])&&!/^\s*(?:前|后|交|发|付|需|做|定|要|交稿)/.test(leading[2]))return parse(leading[1])
  }
  if(!m&&!c)return null
  const [prefix,day,period,hour,minute]=m?m.slice(1):['','',...c.slice(1)]
  if(prefix&&(!allowName||!hour||prefix.length>82||notName.test(prefix)||/^\d+$/.test(prefix)))return null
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
 const header=n=>!!n&&(n.tagName==='HEADER'||/(?:head|meta|sender|author|name|info|from|nickname|send-user|top-bar)/i.test(String(n.className||'')))
 const red=n=>{
  const m=win.getComputedStyle(n).color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  return !!m&&+m[1]>=150&&+m[1]-m[2]>65&&+m[1]-m[3]>55
 }
 // A generic content wrapper may contain the entire chat, including its time
 // labels. A bubble, quote, filename, or input is never a metadata source.
 for(const n of all){
  if(n.parentElement!==chat&&!visible.has(n.parentElement)||n.matches(ignore))continue
  if(n.checkVisibility&&!n.checkVisibility({opacityProperty:true,visibilityProperty:true,checkOpacity:true,checkVisibilityCSS:true})&&win.getComputedStyle(n).display!=='contents')continue
  visible.add(n)
  if(n.matches(record))rows.add(n)
 }
 const compact=n=>n&&n.childElementCount<=6&&n.textContent?.length<=145&&
    !n.querySelector('img,canvas,video,button,a,iframe,textarea,input,[data-filename],.bubble,blockquote,.quote,.msg-text,.message-text,.file-card')
 const expanded=new Set()
 const expandedAncestor=n=>{for(let a=n;a&&a!==chat;a=a.parentElement)if(expanded.has(a))return true;return false}
 for(const n of all){
  if(!visible.has(n)||n.matches('img,canvas,video,svg,object'))continue
  const body=within(n,content)
  if(body&&(body!==n||!rows.has(n)))continue
  const isRow=rows.has(n),timeHint=hint(n),container=within(n,generic)
  let t=null,explicit=false
  for(const k of attrKeys){
   if(n.hasAttribute(k)&&(t=parse(n.getAttribute(k),true))){explicit=true;break}
  }
  if(!t&&(body||n.childElementCount>6))continue
  const own=[...n.childNodes].filter(x=>x.nodeType===3).map(x=>norm(x.textContent)).filter(Boolean)
  const short=compact(n)
  const text=short?norm(n.innerText??n.textContent):''
  const clue=/今天|今日|昨天|昨日|前天|\d\s*[:：./年月-]\s*\d/
  if(!t&&!timeHint&&!clue.test(text)&&!clue.test(n.title)&&!own.some(x=>clue.test(x)))continue
  const row=within(n,record)
  const parent=n.parentElement
  const inHeader=header(n)||parent!==chat&&header(parent)
  const label=short&&red(n)
  const first=row&&[...row.children].find(c=>visible.has(c)&&!c.matches('img,svg,[class*="avatar" i],[class*="head-img" i],[class*="headimg" i]'))
  const headBranch=!!first&&first.contains(n)
  const adjacent=short&&parent!==chat&&compact(parent)&&parent.childElementCount<=5&&
    [...parent.children].some(c=>c!==n&&visible.has(c)&&norm(c.innerText)&&!c.matches(content))
  const splitLine=short&&n.childElementCount>=2&&[...n.children].some(c=>clock.test(norm(c.innerText)))&&
    [...n.children].some(c=>parse(c.innerText)?.day)
  const hasTooltip=short&&clock.test(text)&&['title','data-original-title','aria-label'].some(k=>n.hasAttribute(k)&&parse(n.getAttribute(k),true)?.day)
  const metadata=inHeader||label||timeHint||hasTooltip||splitLine&&headBranch
  if(!explicit&&parent!==chat&&parent!==row&&compact(parent)&&
    /截止|截至|交稿|报价|付款|支付|[￥¥]|提交日期|提交时间|报名时间|报送时间/.test(norm(parent.innerText)))continue
  // A nested unlabelled clock still needs to be on a sender/header line.
  const structural=isRow||metadata||headBranch||!row
  if(!t&&(!structural||container&&!metadata&&!isRow&&!(headBranch&&adjacent)))continue
  if(!t&&(metadata||headBranch&&adjacent)){
   for(const attr of ['title','data-original-title','aria-label']){
    const title=n.getAttribute(attr)
    if(!title||!clue.test(norm(title)))continue
    const a=parse(title,true)
    if(a?.day&&(timeHint||a.time&&(clock.test(text)||label&&clue.test(text)))){
     if(clock.test(text)&&a.time&&parse(text)?.time!==a.time)continue
     t=a;explicit=true;break
    }
   }
  }
  const named=metadata||isRow||headBranch||!row&&parent!==chat
  if(!t)for(const str of own){
   if(str.length>138)continue
   const found=parse(str,false,named)
   if(found){t=found;break}
  }
  // Dates are sometimes wrapped separately from hours, minutes and seconds.
  // Join only short header fragments. Never concatenate two messages.
  if((!t||!t.day||!t.time)&&short&&n.childElementCount&&
    (metadata||headBranch||!row)&&![...n.children].some(c=>!visible.has(c)||rows.has(c)||c.matches(content))){
    const separate=norm([...n.childNodes].map(c=>c.textContent).join(' '))
    for(const line of [separate,text]){
     if((line.match(/\d{1,2}:\d\d/g)||[]).length>1)continue
     const joined=parse(line,false,named)
     if(joined?.day&&joined.time){
      t=joined
      if(!isRow&&!n.querySelector("p"))expanded.add(n)
      break
     }
    }
  }
  if(!t)continue
  if(t.day&&!t.time&&!timeHint&&!inHeader&&row&&!explicit)continue
  // Ignore a lone time in ordinary paragraph text, including deadlines.
  if(!metadata&&!explicit&&!isRow&&!adjacent&&n.matches('p,pre,code')&&row)continue
  marks.set(n,{...t,explicit})
 }
 // An outer row may carry explicit data attributes and a visible time label.
 // Keep conflicting stamps so the row is discarded, rather than guessing.
 for(const m of marks.values()){
  if(m.day)out.stampCount++
  else if(m.time)out.clockOnlyCount++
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
   if(expanded.size&&expandedAncestor(n))continue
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
