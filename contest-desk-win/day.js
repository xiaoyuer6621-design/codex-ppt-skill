'use strict'
// Executed as a single browser evaluation, including inside an iframe. Never
// infer a date from a file name, a deadline in the conversation, or an unanchored clock.
function inspectDay(chat,{date,today,keepNodes=false,screen=null,customerOnly=false,hintImages=false}={}){
 // Playwright serializes this function. Every enclosing host must be unobstructed.
 function hitAt(n,x,y){
  const tree=n.getRootNode()
  if(tree===n.ownerDocument)return tree.elementFromPoint(x,y)
  if(tree.mode!=='open'||!tree.host||!tree.elementFromPoint||hitAt(tree.host,x,y)!==tree.host)return null
  return tree.elementFromPoint(x,y)
 }
 const all=[...chat.querySelectorAll('*')],index=new Map(all.map((n,i)=>[n,i]))
 const out={stampCount:0,clockOnlyCount:0,paintedCount:0,redCount:0,screenCount:0,indices:[],lines:[],fromCustomer:[],earliest:'',latest:'',count:0,undated:0,firstTime:'',lastTime:'',visibleFirstTime:'',visibleLastTime:'',visibleCount:0,visibleBefore:false,visibleAfter:false}
 if(keepNodes){out.root=chat;out.nodes=[]}
 if(customerOnly)Object.assign(out,{customerCount:0,staffCount:0,unsureCount:0})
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
 const norm=s=>String(s||'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,'').replace(/[\u2010-\u2014\u2212]/g,'-').replace(/\s+/g,' ').trim()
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
 const red=(n,part=null)=>{
  const m=win.getComputedStyle(n,part).color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)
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
 // Independently follow a painted sender line to its own message. Some
 // pages paint the date using CSS content or separate inline fragments.
 // Red is a useful style hint, never evidence of which day to collect.
 const byNode=new Map(),isolated=new Map(),clashes=new Set(),painted=new Set(),highlighted=new Set()
 if(screen?.root===chat&&(!screen.valid||screen.valid())&&Array.isArray(screen.marks))for(const entry of screen.marks){
  const n=entry?.node
  if(!n||!visible.has(n)||!n.isConnected||!chat.contains(n)||!inView(n)||
    !valid(entry.day)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time))continue
  const prior=byNode.get(n)
  if(prior&&(prior.day!==entry.day||prior.time!==entry.time))clashes.add(n)
  byNode.set(n,{day:entry.day,time:entry.time})
 }
 const danger=/截止|截至|交稿|交付|报价|付款|支付|[￥¥]|提交|报送|报名|要在|请在|请于|之前|以后|前交|有效期|下载|附件|\.pdf|\.docx?|\.zip/i
 const forbidden=content+',nav,menu,footer,form,[role=toolbar],[role=menu],[role=dialog],.attachment,.file-info,.file-title,.forward,.quote,.reply-preview,[class*="quoted" i]'
 const pseudo=(n,which)=>{
  const style=win.getComputedStyle(n,which)
  if(style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0)return ''
  const s=style.content
  if(!s||s.length>180||!/^"[^"]+"$/.test(s))return ''
  return norm(s.slice(1,-1).replace(/\\([a-fA-F0-9]{1,6})\s?/g,(_,v)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(v,16)))))
 }
 const field=/(?:^|[^\d])((?:20)?\d{2}[-./年]\d{1,2}[-./月]\d{1,2}日?\s*(?:上午|下午|晚上|中午|凌晨|早上)?\s*\d{1,2}:\d\d(?::\d\d)?)(?![\d:])/
 const senderStamp=line=>{
  const s=norm(line).replace(/(\d)\s*([-.:年/月])\s*(?=\d)/g,'$1$2')
  if(s.length>150||danger.test(s)||(s.match(/\d{1,2}:\d\d/g)||[]).length!==1)return null
  const token=field.exec(s)?.[1]
  if(!token)return null
  const [before,after]=s.split(token).map(norm)
  if(before&&after||notName.test(before+after)||/^(?:前|后|交|发|写|做|需|要)/.test(after))return null
  const stamp=parse(token)
  return stamp?.day&&stamp.time?stamp:null
 }
 const ownRow=(n,r)=>{
  // Never extend a screen-derived date across message siblings. A plain
  // sender line also needs a payload immediately below it in the same item.
  const typed=within(n,record)
  if(typed&&typed!==n)return typed
  for(let x=n;x&&x.parentElement!==chat;x=x.parentElement){
   const p=x.parentElement
   if(!p||!visible.has(p)||p.childElementCount>8||p.matches(forbidden))break
   const rect=p.getBoundingClientRect()
   if(rect.height&&rect.top<r.top-42)break
   const peers=[...p.children].filter(c=>visible.has(c)&&c!==x)
   if(peers.some(c=>rows.has(c)||c.querySelector(record)))break
   const below=peers.filter(c=>{
    const q=c.getBoundingClientRect()
    return q.height&&q.width&&q.top>=r.bottom-5&&!c.matches('[class*="avatar" i],[class*="head-img" i]')
   })
   if(!below.length)continue
   if(below.length!==1||below[0].getBoundingClientRect().top>r.bottom+78)return null
   const body=below[0]
   if(marks.has(body)||[...body.querySelectorAll('*')].some(v=>marks.has(v)||byNode.has(v)))return null
   if(body.matches(media+','+content)||body.querySelector(media+','+content)||norm(body.innerText))return p
   return null
  }
  return null
 }
 for(const n of all){
  if(!visible.has(n)||n.childElementCount>9||n.matches('video,object,input')||within(n,forbidden))continue
  const obs=byNode.get(n)
  if(!obs&&rows.has(n)&&n.childElementCount)continue
  if(n.matches('img,canvas,svg')&&!obs)continue
  if(n.textContent.length>155||n.querySelector('button,a,textarea,input,video,iframe,blockquote,.bubble,.msg-text,.message-text,.file-card,[data-filename]'))continue
  const r=n.getBoundingClientRect()
  if(!r.width||!r.height||r.height>56||!inView(n))continue
  if(!obs&&n.childElementCount&&[...n.children].some(c=>visible.has(c)&&c.getBoundingClientRect().top>r.top+12))continue
  const cx=(Math.max(bounds.left,r.left,0)+Math.min(bounds.right,r.right,win.innerWidth))/2
  const cy=(Math.max(top,r.top)+Math.min(bottom,r.bottom))/2
  const hit=hitAt(n,cx,cy)
  if(!hit||!(n.contains(hit)||hit!==chat&&hit.contains(n)&&chat.contains(hit)))continue
  const before=pseudo(n,'::before'),after=pseudo(n,'::after')
  const raw=norm(n.innerText??n.textContent)
  const parts=n.childElementCount?[...n.childNodes].map(v=>v.nodeType===3||visible.has(v)?v.textContent:'').join(' '):raw
  const line=norm([before,raw,after].join(' '))
  if(danger.test(line))continue
  const parent=n.parentElement
  if(parent!==chat&&compact(parent)&&parent.getBoundingClientRect().height<=40&&danger.test(norm(parent.innerText)))continue
  const dom=senderStamp(line)||senderStamp([before,parts,after].join(' '))
  if(!obs&&!dom)continue
  const isRed=red(n)||!!(before&&red(n,'::before')||after&&red(n,'::after'))
  const headerLike=hint(n)||header(n)||parent!==chat&&header(parent)||isRed
  const owner=ownRow(n,r)
  if(!owner||owner===chat)continue
  // A visual label must be at the top of its own row. Body text and
  // attachment cards must not date unrelated files, even if colored red.
  if(owner.getBoundingClientRect().top<r.top-(obs?46:42))continue
  if(!obs&&!headerLike&&!before&&!after&&!marks.has(n)){
   const sibling=[...parent.children].some(c=>c!==n&&visible.has(c)&&
    Math.abs(c.getBoundingClientRect().top-r.top)<8&&!c.matches(forbidden)&&norm(c.innerText))
   if(!sibling&&!n.childElementCount)continue
  }
  const alt=marks.get(n),t=dom||obs
  if([alt,obs].some(m=>m&&(m.day&&m.day!==t.day||m.time&&m.time!==t.time)))clashes.add(n)
  if(!alt?.day||!alt.time)marks.set(n,{...t,explicit:true})
  if(!rows.has(owner))rows.add(owner)
  if(obs||!alt?.day)isolated.set(n,owner)
  if(dom)painted.add(owner)
  if(isRed)highlighted.add(owner)
  if(!rows.has(n)&&!n.querySelector('img,canvas,video,p,article,li'))expanded.add(n)
 }
 out.paintedCount=painted.size
 out.redCount=highlighted.size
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
 // Preserve both directions for time boundaries. Authorize text and controls
 // separately, using the actual sender side, never the date highlight color.
 const staff=outgoing+',.is-right,.sent,.from-employee,.from-self,[data-sender=employee],[data-role=employee],[data-direction=outgoing],[data-is-self=true]'
 const client=incoming+',[data-sender=client],[data-role=client],[data-direction=incoming]'
 const sideOf=(root,scope)=>{
  const fromStaff=!!within(root,staff)||scope.some(n=>n.matches(staff))
  const fromClient=!!within(root,client)||scope.some(n=>n.matches(client))
  if(fromStaff)return fromClient?'unsure':'staff'
  if(fromClient)return 'customer'
  if(bounds.width<120)return 'unsure'
  // A full-width flex row or a right-aligned long reply may begin on the
  // left. Measure the painted clock itself, not the row or message width.
  const evidence=new Set()
  const vote=(r,threshold=.39)=>{
   if(!r||r.width<2||r.height<2||r.height>62||r.width>bounds.width*.7)return
   const x=((r.left+r.right)/2-bounds.left)/bounds.width
   if(x<0||x>1)return
   if(x<=threshold)evidence.add('customer')
   if(x>=1-threshold)evidence.add('staff')
  }
  const range=chat.ownerDocument.createRange()
  for(const n of scope){
   const m=marks.get(n)
   if(!m?.time)continue
   // For mixed sender names and time stamps take only the clock's range.
   // Limit the walk to a sender line; a time in the message is not evidence.
   const short=compact(n)&&!n.querySelector('p,.file-message')
   const walker=chat.ownerDocument.createTreeWalker(n,4)
   let found=false
   for(let t=walker.nextNode();t;t=walker.nextNode()){
    const p=t.parentElement
    if(!visible.has(p)||!short&&p!==n||within(p,forbidden))continue
    const match=/[0-9０-９]{1,2}\s*[:：]\s*[0-9０-９]{2}/.exec(t.data)
    if(!match)continue
    range.setStart(t,match.index);range.setEnd(t,match.index+match[0].length)
    vote(range.getBoundingClientRect());found=true
   }
   if(!found&&(short||byNode.has(n)))vote(n.getBoundingClientRect())
  }
  // A rendered avatar next to the header can identify the author even if
  // their long name pushes the stamp into the middle. Ignore file icons.
  const box=root.getBoundingClientRect()
  for(const n of root.querySelectorAll('[class*="avatar" i],[class*="head-img" i],[class*="headimg" i],img')){
   if(n.closest('[hidden],[aria-hidden=true],.quote,blockquote,.file-card,.attachment,.bubble,[class*="emoji" i],[class*="icon" i]'))continue
   if(n.checkVisibility&&!n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
   const r=n.getBoundingClientRect()
   if(r.width<14||r.width>54||r.height<14||r.height>54||Math.abs(r.width-r.height)>8||Math.abs(r.top-box.top)>18)continue
   vote(r,.12)
  }
  return evidence.size===1?[...evidence][0]:'unsure'
 }
 // A current-chat hint only inspects the geometry of an image that is already
 // on screen. Do not take its pixels, source, labels, text or element handle.
 const visiblePicture=n=>{
  if(!n.matches('img,canvas')||!inView(n)||n.closest('[class*="avatar" i],[class*="emoji" i],[class*="head-img" i],[class*="headimg" i],[class*="face-icon" i],[class*="sticker" i],[class*="qrcode" i],[class*="icon" i],nav,form,header,footer,.file-card,button,[role=button]'))return false
  const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
  if(r.width<24||r.height<90||r.width<78&&(r.height<130||r.height<r.width*2.6)||r.width*r.height<3840)return false
  if(x<Math.max(0,bounds.left)||x>Math.min(win.innerWidth,bounds.left+bounds.width*.53)||y<=top||y>=bottom)return false
  return hitAt(n,x,y)===n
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
  const label=payload?'':norm(root.innerText)
  if(!payload&&!local.length&&nonMessage.test(label))continue
  const bound=scope.some(n=>isolated.has(n))
  if(days.size>1||scope.some(n=>clashes.has(n)||isolated.has(n)&&isolated.get(n)!==root)||
    bound&&new Set(local.map(m=>m.time).filter(Boolean)).size>1){out.undated++;separator='';prior='';priorTime='';continue}
  if(bound&&scope.some(n=>isolated.has(n)&&byNode.has(n)))out.screenCount++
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
  if(bound){separator='';prior='';priorTime=''}
  if(!day){if(payload||time||label&&!nonMessage.test(label))out.undated++;continue}
  addDay(day,seen)
  if(day!==date){
   if(hintImages&&customerOnly&&!keepNodes&&seen&&ownDay===day&&day<=today&&time&&
     local.some(m=>m.day===day&&m.time)&&scope.some(visiblePicture)&&sideOf(root,scope)==='customer'){
    if(!out.otherImageDay||Math.abs(dayValue(day)-dayValue(date))<Math.abs(dayValue(out.otherImageDay)-dayValue(date)))out.otherImageDay=day
   }
   continue
  }
  out.count++
  if(seen)out.visibleCount++
  addTime(time,'firstTime','lastTime')
  if(seen)addTime(time,'visibleFirstTime','visibleLastTime')
  if(customerOnly){
   const side=ownDay||separator&&time?sideOf(root,scope):'unsure'
   out[side+'Count']++
   if(side!=='customer')continue
  }
  for(const n of scope){out.indices.push(index.get(n));if(keepNodes)out.nodes.push(n)}
  const isCustomer=customerOnly||scope.some(n=>n.matches(incoming))&&!scope.some(n=>n.matches(outgoing))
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
