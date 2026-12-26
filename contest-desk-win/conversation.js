'use strict'
// Use only the visible conversation page. Never infer ownership from a changed highlight alone.
const rolling=require('./rolling.js')
const {messageViewport,parentPane}=require('./viewport.js')
const {rightSide,describeRow}=require('./panel.js')
const {inspectDay}=require('./day.js')
const pause=ms=>new Promise(done=>setTimeout(done,ms))
const ttl={timeout:1600}
function rowIdentity(e,s){
 const id=[s.idAttr,'data-customer-id','data-external-userid','data-client-id','data-contact-id','data-user-id','data-id','data-row-key'].filter(Boolean).map(k=>e.getAttribute(k)).find(Boolean)
 const lines=e.innerText.trim().split(/\n/).map(t=>t.trim())
 const nameEl=e.querySelector('[class*="nickname" i],[class*="user-name" i],[class*="customer-name" i],[class*="username" i]')
 const first=lines.find(l=>l&&!/^(\d{1,2}:\d\d|昨天|前天|刚刚|\d{4}-\d+-\d+|\d+(分钟|小时|天)前|新|未读)$/.test(l))||''
 const name=(s.name&&e.querySelector(s.name)?.innerText.trim())||nameEl?.title||nameEl?.innerText?.trim()||first
 const badge=[...(nameEl||e).querySelectorAll('span,i,b,em,div,sup')].find(x=>/^(新|未读)$/.test(x.textContent.trim())&&x.getClientRects().length)
 const raw=badge&&name.startsWith(badge.textContent.trim())?name.slice(badge.textContent.trim().length):name
 const clean=raw.replace(/\s*(刚刚|昨天|\d+分钟前|\d+小时前|\d+天前|\d\d?:\d\d)\s*$/,'').replace(/[\s\u200b]+/g,' ').trim()
 const stable=clean.replace(/\s*[(（]\d+[)）]\s*$/,'').trim()||clean||name
 let slot=e.getAttribute('aria-posinset')||e.getAttribute('data-index')||e.getAttribute('data-item-index')
 if(slot==null){
  let p=e.parentElement
  while(p&&p!==document.body&&!(/auto|scroll|overlay/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+1))p=p.parentElement
  const base=p&&p!==document.body?p:e.parentElement
  const y=e.getBoundingClientRect().top-base.getBoundingClientRect().top+base.scrollTop
  const fixed=base===e.parentElement&&!e.style.transform&&getComputedStyle(e).position!=='absolute'&&!e.parentElement.style.transform
  slot=fixed?'i'+Array.prototype.indexOf.call(e.parentElement.children,e):'y'+Math.round(y/4)
 }
 const service=/^(?:加载中|正在加载|加载更多|暂无(?:更多)?(?:数据|客户)|没有更多(?:了|数据)?|已经到底了|返回顶部|全部|未流失|已流失|查看全部|下一页|上一页)[.。\s…]*$/
 const skip=service.test(e.innerText.trim())||e.matches('[role=separator],[aria-hidden=true],.loading,.load-more,.list-footer,.list-header,.empty')
 return [id||stable,!!id,String(slot),skip]
}
// Pick an actual point on the customer name line. Never activate a tag, link, menu or action button.
function clickPoint(e,attempt){
 const r=e.getBoundingClientRect()
 if(!r.width||r.height<16||e.closest('button,a[href],input,textarea,[contenteditable=true],form,[role=button][aria-haspopup]'))return null
 if(/^(?:发送|移除|删除|清空|提交|转账|撤回|解散|确认支付|导出|保存|下载)/.test(e.innerText.trim()))return null
 const avoid='a[href],button,input,textarea,label,select,[contenteditable=true],[aria-haspopup],[role=menuitem],[role=checkbox],[role=switch],[class*="tag" i],[class*="label" i],[class*="badge" i],[class*="more" i],[class*="menu" i],[class*="action" i],[class*="popover" i],[class*="dropdown" i],[class*="icon" i],[class*="avatar" i]'
 const options=[]
 const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT)
 for(let n=walker.nextNode();n&&options.length<12;n=walker.nextNode()){
  if(!n.textContent.trim()||n.parentElement.closest(avoid)||/^(?:新|未读|\d+分钟前|\d+小时前|\d+:\d+|@微信|昨天)$/.test(n.textContent.trim()))continue
  const line=document.createRange()
  line.selectNodeContents(n)
  const b=line.getClientRects()[0]
  if(!b||b.width<3||b.height<4||b.top>r.top+r.height*.48)continue
  options.push([b.left+Math.min(b.width/2,22),b.top+b.height*.47])
 }
 const upper=[[.30,.18],[.47,.20],[.62,.21],[.20,.19],[.7,.15],[.15,.16],[.1,.1]]
 .map(([x,y])=>[r.left+x*r.width,r.top+y*r.height])
 const points=attempt?[...upper.slice(2),...options,...upper.slice(0,2)]:[...options,...upper]
 for(const [x,y] of points){
  const hit=document.elementFromPoint(x,y)
  if(!hit||!e.contains(hit)||hit.closest(avoid)||x<r.left+1||x>r.right-1||y<r.top+1||y>r.bottom-1)continue
  if(/^(?:发送|移除|删除|清空|提交|转账|撤回|付款|支付|确认|导出|保存|下载)/.test((hit.innerText||'').trim()))continue
  return {x:Math.floor(x-r.left-e.clientLeft),y:Math.floor(y-r.top-e.clientTop)}
 }
 return null
}
function remember(el){
 return {el,first:el.firstElementChild,last:el.lastElementChild,child:el.firstElementChild?.firstElementChild}
}
function observe(el,row){
 const refuse=reason=>({problem:reason})
 if(!el.isConnected||el.matches('body,html')&&!row.embedded)return refuse('聊天区域已重建，正在重新定位')
 const shown=n=>n?.isConnected&&n.getClientRects().length&&!n.closest('[hidden]')&&
  (!n.checkVisibility||n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,opacityProperty:true,visibilityProperty:true}))
 if(!shown(el))return refuse('已定位的会话不在显示层')
 const box=el.getBoundingClientRect()
 if(box.width<65||box.height<32)return refuse('聊天容器尺寸异常，请指认消息气泡附近的区域')
 const d=el.ownerDocument
 const width=d.defaultView?.innerWidth||d.documentElement.clientWidth||d.body.clientWidth
 const height=d.defaultView?.innerHeight||d.documentElement.clientHeight||d.body.clientHeight
 let uncertain=false
 if(row.checkFront){
  if(row.requirePane&&!row.embedded){
   const room=width-Math.min(row.right,row.left+width*.27)
   const actual=Math.min(box.right,width)-Math.max(box.left,0)
   if(actual<room*.43&&(el.querySelectorAll('iframe').length>1||!/(?:\d{2,4}[-./年]\d{1,2}[-./月]\d{1,2}日?|今天|昨天)\s*\d{1,2}:\d{2}/.test(el.innerText||'')))return refuse('排除了无消息时间的窄侧栏，未读取附件')
   if(el.querySelectorAll('iframe').length>2&&!/\d{1,2}:\d{2}/.test(el.innerText||''))return refuse('找到了多个内嵌区域，正在重新核对消息列表')
  }
  if(box.right<=row.left+60||box.left<row.left-20)return refuse('定位到了客户栏，需重新指定右边聊天区')
  const left=Math.max(0,box.left),top=Math.max(0,box.top)
  const w=Math.min(box.right,width)-left,h=Math.min(box.bottom,height)-top
  if(w<64||h<32)return refuse('聊天区域在视口外，请将芝麻窗口最大化')
  let front=0,shield=0,covered=0
  for(const [x,y] of [[.18,.18],[.79,.19],[.5,.47],[.18,.8],[.79,.78]]){
   const px=left+w*x,py=top+h*y
   let t=d.elementFromPoint(px,py)
   for(let depth=0;t?.shadowRoot&&depth<10;depth++){
    const next=t.shadowRoot.elementFromPoint(px,py)
    if(!next||next===t)break
    t=next
   }
   if(!t)continue
   if(el.contains(t)){front++;continue}
   const stack=d.elementsFromPoint(px,py)
   const above=stack.slice(0,stack.findIndex(n=>el.contains(n))<0?stack.length:stack.findIndex(n=>el.contains(n)))
   if(above.some(n=>!n.contains(el)&&n.matches('dialog[open],[role=dialog],[aria-modal=true],.el-overlay,.ant-modal-mask,.el-loading-mask,.loading-mask'))){covered++;continue}
   if(above.some(n=>{
    if(n.contains(el))return false
    const st=getComputedStyle(n)
    if(n.matches('iframe,video,canvas')&&!/watermark/i.test(n.className||''))return true
    return Number(st.opacity)>.9&&(/^rgb\(/.test(st.backgroundColor)||st.backgroundImage!=='none'&&!/watermark/i.test(n.className||''))
   })){covered++;continue}
   if(stack.some(n=>el.contains(n))||t.contains(el))shield++
  }
  if(!front&&covered>=3)return refuse('消息上方有弹窗或其他页面，请先关闭弹窗')
  uncertain=!front||box.left<row.right-40||!!el.closest('[inert],[aria-hidden=true]')
 }
 const normal=t=>String(t||'').normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff]/g,'').replace(new RegExp(row.channel),'').toLowerCase()
 let sameId=false,wrongId=false
 for(const [k,a] of row.ids){
  const b=el.getAttribute(k)
  if(a&&b){if(a===b)sameId=true;else wrongId=true}
 }
 const selected=row.selected
 let label=''
 // The conversation heading belongs to the right-hand panel only. Do not treat a message as a heading.
 for(let node=el,i=0;node&&i<9&&!label;node=node.parentElement,i++){
  if(node.getBoundingClientRect().left<row.left+25)break
  for(let p=node.previousElementSibling,j=0;p&&j<6&&!label;p=p.previousElementSibling,j++){
   const b=p.getBoundingClientRect()
   if(b.width<20||b.height<3||b.bottom>box.top+15||b.bottom<box.top-195||b.right<box.left+40||b.height>220)continue
   if(!shown(p))continue
   const h=(p.innerText||'').replace(/\s+/g,'')
   const m=h.match(/与(.{1,100}?)的聊天(?:记录)?/)
   if(m)label=normal(m[1])
  }
 }
 if(!label&&row.checkFront){
  // The customer header may live in a sibling toolbar in a different wrapper.
  for(const n of d.querySelectorAll('header,[class*="title" i],[class*="header" i],div,span')){
   if(el.contains(n)||n.contains(el)||n.childElementCount>15)continue
   const b=n.getBoundingClientRect()
   if(b.left<Math.max(row.left+36,box.left-70)||b.top>box.top+6||b.bottom<box.top-225||b.height>96||b.height<4||!shown(n))continue
   const h=(n.innerText||'').replace(/\s+/g,'')
   const m=h.length<230&&h.match(/与(.{1,100}?)的聊天(?:记录)?/)
   if(m){label=normal(m[1]);break}
  }
 }
 const key=label.replace(/\.{2,}$/,''),short=key!==label
 const fits=n=>!!key&&!!n.key&&(key===n.key&&!short&&!n.short||
   Math.min(n.key.length,key.length)>=5&&(n.short&&key.startsWith(n.key)||short&&n.key.startsWith(key)))
 const duplicates=row.others.filter(fits)
 const overlap=!label&&row.item.key&&row.others.some(n=>n.short&&row.item.key.startsWith(n.key)||row.item.short&&n.key.startsWith(row.item.key))
 const ambiguous=!sameId&&(!!overlap||fits(row.item)&&duplicates.length>0&&
   (short||row.item.short||duplicates.some(n=>n.short)||!selected))
 const matched=fits(row.item)&&!ambiguous
 // A stale decorative CSS class must not veto a unique, verified title.
 // Respect explicit accessibility state and never use a highlight to overrule a mismatched name.
 const elsewhere=row.otherExplicit||row.other&&!sameId&&(!matched||duplicates.length>0)
 const conflict=wrongId||ambiguous||!!(label&&row.item.key&&!matched&&!sameId)||elsewhere
 const text=(el.innerText||'').replace(/\r/g,'').split('\n').filter(s=>!/^(?:(?:导出聊天|下载中心|切换最新置顶|消息|文件|图片|语音|视频|音视频通话|更多)\s*)+$/.test(s.trim())&&!/^(?:导出聊天|下载中心|切换最新置顶|加载更多消息|查看更多消息|加载更早消息|查看历史消息|消息|文件|图片|语音|视频|音视频通话|更多)$/.test(s.trim())).join('\n').trim()
 const excluded=n=>{
  const parent=n.closest('[aria-hidden=true],[inert]')
  return parent&&parent!==el&&el.contains(parent)
 }
 const media=[...el.querySelectorAll('img[src],img[data-src],img[data-original],a[href],video[src],canvas,[style*="url("],[data-filename],[data-file-name],[data-file-id]')].filter(n=>shown(n)&&!excluded(n)&&!n.closest('[class*="avatar" i],[class*="emoji" i],[class*="watermark" i],nav,button,[role=toolbar]')&&
  (n.matches('a,[data-filename],[data-file-name],[data-file-id]')||n.getBoundingClientRect().width>52||n.getBoundingClientRect().height>52))
 // Do not use query signatures or rotating download tokens as message identity.
 function resource(raw){
  let id=raw.split(/[?#]/)[0]
  if(raw.includes('?'))try{
   for(const [k,v] of new URL(raw,el.ownerDocument.baseURI).searchParams){
    if(/^(?:id|media_?id|file_?id|image_?id|msg_?id|file_?key|obj_?key|file_?path|media_?key|uuid|md5)$/i.test(k))id+='|'+k+'='+v
   }
  }catch{}
  return id
 }
 const files=media.map(n=>{
  const bg=(n.style?.backgroundImage||'').match(/url\(["']?([^'")]+)/)?.[1]
  const src=n.getAttribute('data-original')||n.getAttribute('data-src')||n.currentSrc||n.src||n.href||bg||''
  return [resource(String(src)),n.getAttribute('data-file-id'),n.getAttribute('data-filename')||n.getAttribute('data-file-name')]
 })
 // If a transparent watermark or clipped row prevents a hit-test, require
 // a matching heading or explicit customer ID, never trust a highlight alone.
 if(uncertain&&!matched&&!sameId&&!wrongId&&!label)return refuse('页面层次有重叠，无法核对聊天标题和客户，未读取')
 const busy=el.matches('[aria-busy=true]')||[...el.querySelectorAll('[aria-busy=true],.ant-spin-spinning,.el-loading-mask,.loading-mask')].some(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden')
 const ready=!busy&&!!(files.length||text&&!/^(?:加载中|正在加载|请稍候|消息|导出聊天|下载中心|请选择客户|请选择会话)[\.…。 ]*$/.test(text))
 const replaced=false
 // A timestamp attached to a message may be in a data attribute, not innerText.
 // Only use stable message metadata. A changed toolbar, viewport or CSS state cannot certify a switch.
 const markers=[...el.querySelectorAll('[data-message-time],[data-msg-time],[data-send-time],time[datetime],.msg-item[data-timestamp],.message-item[data-timestamp],[data-msg-id][data-timestamp]')]
  .filter(n=>shown(n)&&!excluded(n)&&!n.closest('header,nav,footer,button,.quote,blockquote,[role=toolbar]'))
  .map(n=>['data-message-time','data-msg-time','data-send-time','datetime','data-timestamp'].map(k=>n.getAttribute(k)).find(Boolean))
  .filter(v=>v&&/^(?:\d{10}(\d{3})?|(?:\d{2,4}[-./年]\d{1,2}[-./月]\d{1,2}日?)[T ]\d{1,2}:\d\d.*)$/.test(v))
 const ids=[...el.querySelectorAll('[data-message-id],[data-msg-id],[data-msgid],[data-messageid]')].filter(shown).map(n=>n.getAttribute('data-message-id')||n.getAttribute('data-msg-id')||n.getAttribute('data-msgid')||n.getAttribute('data-messageid'))
 return {uncertain,sig:JSON.stringify([text,files,ids,markers]),selected,elsewhere,ambiguous,conflict,identified:matched||sameId,
  hasTitle:!!label,ready,replaced,media:files.length>0,content:!!(files.length||ids.length||/\d{1,2}:\d{2}/.test(text)),busy}
}
async function currentChat(b,target){
 const key=b.s.chat
 let fresh=''
 if(b.c.simple){
  if(b.scope?.date){
   const measured=rolling.tracked(b)
   if(measured){
    const lane=await rolling.route(b,target).catch(()=>null)
    if(lane?.panel)return lane.panel
    if(b.geometry?.大框?.[0]&&b.geometry.命中?.every(k=>k===2)){
     b.panelIssue=require('./embedded.js').problem(b)||'正在等待内嵌聊天区'
     return null
    }
   }
   const actual=await messageViewport(b,target).catch(()=>null)
   if(actual)return actual.panel
   if(!measured){
    const lane=await rolling.route(b,target).catch(()=>null)
    if(lane?.panel)return lane.panel
    if(lane?.hit?.diag){
     const g=lane.hit.diag
     const extra=await require('./surface.js').discover(b,target,g).catch(()=>null)
     if(extra?.panel){b.survey=g;return extra.panel}
    }
   }
  }
  if(b.scope?.date)fresh=await target.evaluate(rightSide,{key,preferTimed:true,timePin:false}).catch(()=>'')
  if(!fresh)fresh=await target.evaluate(rightSide,{key,pin:!!b.s.pin_chat}).catch(()=>{b.panelIssue='定位右侧消息区时页面已刷新';return ''})
 }
 for(const selector of [fresh,key].filter(Boolean)){
  const list=b.root().locator(selector)
  const n=await list.count().catch(()=>0)
  if(!n||n>14){b.panelIssue='找不到右侧消息列表，请重新识别三栏';continue}
  const visible=[]
  for(let i=0;i<n;i++){
   const item=list.nth(i)
   if(await item.isVisible().catch(()=>false))visible.push(item)
  }
  if(visible.length===1)return visible[0]
  b.panelIssue=visible.length?'有多个右侧消息区，请重新指定聊天气泡所在区':'右侧消息区暂时隐藏'
 }
 return null
}
// Report dates and layout metrics only. Do not persist chat text, sender names, or IDs.
async function describeChat(chat,scope,highlight=false){
 if(!chat||!scope?.date)return ''
 try{
  const pos=await chat.evaluate((el,flash)=>{
   const r=el.getBoundingClientRect()
   if(flash&&el.animate)el.animate([{outline:'3px solid #1876ff',outlineOffset:'-4px'},{outline:'3px solid #1876ff',outlineOffset:'-4px'},{outline:'3px solid transparent',outlineOffset:'-4px'}],{duration:3400})
   return [Math.round(r.width),Math.round(r.height),Math.max(0,el.scrollHeight-el.clientHeight)]
  },highlight,ttl)
  const day=await chat.evaluate(inspectDay,scope,{timeout:3200})
  const days=day.earliest?day.earliest+(day.latest!==day.earliest?' 至 '+day.latest:''):day.clockOnlyCount?'仅有时分，未找到日期':'未找到消息日期'
  const info='右栏 '+pos[0]+'×'+pos[1]+'，可滚动 '+pos[2]+' 像素，'+days+(day.earliest?'，所选日匹配 '+day.count+' 段':'')
  return {info,found:!!day.earliest,hits:day.count}
 }catch{return null}
}
async function snapshot(chat,target,old,b){
 if(!chat)return null
 try{
  const row=await target.evaluate(describeRow,b.s.rows)
  if(!row){b.panelIssue='客户行已刷新';return null}
  row.checkFront=!!b.c.simple
  row.requirePane=!!b.scope?.date
  const parent=await parentPane(chat)
  let identity
  if(parent){
   identity=await parent.evaluate(observe,row,ttl)
   if(!identity?.identified||identity.conflict||identity.problem){b.panelIssue=identity?.problem||'嵌入聊天的标题与当前客户不一致';return null}
  }
  const data=await chat.evaluate(observe,parent?{...row,others:[],other:false,otherExplicit:false,left:-60,right:0,embedded:true}:row,ttl)
  if(parent&&data&&!data.problem){
   data.identified=identity.identified&&!data.conflict
   data.hasTitle=true
   data.uncertain||=identity.uncertain
  }
  if(!data||data.problem){b.panelIssue=data?.problem||'聊天容器尚未就绪';return null}
  if(old)data.replaced=await old.evaluate(a=>!a.el.isConnected||
    !!(a.first&&!a.first.isConnected&&a.last&&!a.last.isConnected)||!!(a.child&&!a.child.isConnected)).catch(()=>false)
  return data
 }catch(err){
   b.panelIssue=/timeout/i.test(err.message)?'等待右侧聊天超时':/strict mode/i.test(err.message)?'右侧消息区定位不唯一':'读取消息区失败，请手动指认聊天气泡所在区'
   return null
 }
}
function proven(s,before,prior,context){
 if(!s?.ready||s.conflict||s.uncertain&&!s.identified)return false
 const trusted=s.identified||s.selected
 const unchanged=s.sig===before?.sig||s.sig===prior?.sig||s.sig===prior?.initial
 // The first customer may already be open. On a later row a new title alone is insufficient.
 const open=before?.ready&&before.sig===s.sig&&!before.conflict&&(before.identified||before.selected)
 const already=open&&s.identified&&s.selected&&prior?.sig!==s.sig&&prior?.initial!==s.sig&&!context.unresolved
 if(unchanged){
  if(already||(!prior&&context.first&&open&&trusted))return true
  if(context.staffChanged&&context.first&&open&&s.identified&&prior?.sig!==s.sig&&prior?.initial!==s.sig)return true
  return !!(s.identified&&s.selected&&s.replaced&&!s.media&&s.content)
 }
 if((context.unresolved||!before&&prior)&&!trusted)return false
 if(before?.hasTitle&&!s.identified)return false
 return !!(trusted||s.content||!s.hasTitle&&before)
}
async function switchAndRead(b,row,id,ctx){
 let why='未确认聊天切换';b.panelIssue=''
 rolling.reset(b)
 const handles=[]
 try{
  await b.gate()
  await row.scrollIntoViewIfNeeded({timeout:3500})
  let target=await row.elementHandle(ttl)
  if(!target)return {error:'客户列表已刷新'}
  handles.push(target)
  const verify=async()=>{
   if(await target.evaluate(t=>t.isConnected).catch(()=>false)){
    return target.evaluate(rowIdentity,b.s).then(x=>x[0]===id&&(x[1]||!ctx.slot||ctx.slot===x[2])).catch(()=>false)
   }
   const fresh=await row.elementHandle(ttl).catch(()=>null)
   if(!fresh)return false
   handles.push(fresh)
   const [name,strong,slot]=await fresh.evaluate(rowIdentity,b.s)
   if(name!==id||!strong&&ctx.slot&&slot!==ctx.slot||!strong&&!(await fresh.evaluate(describeRow,b.s.rows))?.selected)return false
   target=fresh
   return true
  }
  if(!await verify())return {error:'客户列表位置已变化'}
  const start=await currentChat(b,target)
  const before=await snapshot(start,target,null,b)
  const old=start&&await start.evaluateHandle(remember,undefined,ttl).catch(()=>null)
  if(old)handles.push(old)
  let panel=start,last=null,confirmed=null,probed=false
  for(let attempt=0;attempt<2&&!confirmed;attempt++){
   await b.gate()
   if(!await verify())return {error:'客户列表顺序已变化'}
   if(!attempt||!last?.selected&&!last?.identified){
    const point=await target.evaluate(clickPoint,attempt)
    if(!point){why='没有找到安全的客户姓名位置';continue}
    try{await target.click({position:point,timeout:2200})}
    catch{why='客户姓名被其他控件挡住';continue}
   }
   if(attempt)b.log((b.label||'当前客户')+' · 正在重新核对聊天区')
   const startAt=Date.now()
   let end=startAt+(attempt?4500:Math.max(4200,b.delay+2300))
   let prevSig=null,stable=0,reported=false
   await pause(attempt?250:Math.min(b.delay,700))
   panel=await currentChat(b,target)
   for(let poll=0;Date.now()<end;poll++){
    await b.gate()
    if(!panel||poll>0&&(poll===1||poll%3===0))panel=await currentChat(b,target)
    if(!await verify())return {error:'客户行已变化，未读取'}
    last=await snapshot(panel,target,old,b)
    // Never treat wheel-induced movement alone as proof of a customer switch.
    if(!probed&&b.scope?.date&&(!last||!last.busy&&!last.ready)&&Date.now()-startAt>950){
     probed=true
     await rolling.measure(b,target).catch(()=>{})
     await b.gate()
     panel=await currentChat(b,target)
     if(!await verify())return {error:'试滚时客户已更换，已排除本次内容'}
     prevSig=null;stable=0
     continue
    }
    if(!last||last.busy||!last.ready)end=Math.min(startAt+18000,Math.max(end,Date.now()+1800))
    if(b.scope&&last?.identified&&!last.conflict&&last.ready&&!proven(last,before,ctx.last,ctx)&&
       (last.sig===before?.sig||last.sig===ctx.last?.sig||last.sig===ctx.last?.initial)){
     // Old messages can remain visible for seconds while the new name is painted.
     if(!attempt)end=Math.max(end,startAt+12000)
     if(!reported&&!attempt&&Date.now()-startAt>2100){
      reported=true
      const status=await describeChat(panel,b.scope)
      b.log((b.label||'当前客户')+' · 名字已切换，正在等消息更新'+(status?'。'+status.info:''))
     }
    }
    if(!last){panel=null;why=b.panelIssue||'找不到可见的聊天区'}
    else if(last.conflict)why=last.ambiguous?'客户名称相同或截断后无法区分，请展开客户栏':last.elsewhere?'中间客户行没有选中':'右侧聊天标题与客户不符'
    else if(!last.ready)why='右侧聊天仍在加载或内容为空'
    else if(last.sig===before?.sig||last.sig===ctx.last?.sig||last.sig===ctx.last?.initial){
     why=last.identified?'客户名已核对，消息内容仍未更新':'聊天正文未变化，未验证客户身份'
    }else if(!last.identified&&!last.selected)why='正文变化了，但未能核对客户名或选中行'
    else if(before?.hasTitle&&!last.identified)why='切换后暂时找不到聊天标题'
    else why='聊天还在更新，未能连续两次读到相同内容'
    if(proven(last,before,ctx.last,ctx)&&Date.now()-startAt>=(attempt?180:Math.min(b.delay,850))){
     if(prevSig===last.sig)stable++
     else{prevSig=last.sig;stable=0}
     if(stable>=1){confirmed=last;break}
    }else{stable=0;prevSig=null}
    await pause(230)
   }
  }
  if(!confirmed){
   const check=last?.identified&&!last.conflict&&await describeChat(panel,b.scope)
   if(b.positionInfo)b.log('页面位置核对 · '+b.positionInfo)
   return {error:why+(check?'。'+check.info+'，为避免串单未读附件':'')}
  }
  if(confirmed.uncertain)b.log((b.label||'当前客户')+' · 已用聊天标题和正文复核客户')
  if(!await verify())return {error:'读取前客户行已更换'}
  // A refreshed list with a detached original node must not redirect a read.
  if(!await target.evaluate(t=>t.isConnected))return {error:'客户列表已重新加载'}
  panel=await currentChat(b,target)
  const locked=await snapshot(panel,target,old,b)
  if(!locked?.ready||locked.conflict||locked.sig!==confirmed.sig||confirmed.identified&&!locked.identified||confirmed.selected&&!locked.selected)return {error:'读取前消息再次变化，未取附件'}
  const refresh=async()=>{
   await b.gate()
   if(!await verify())return null
   const q=await currentChat(b,target)
   const now=await snapshot(q,target,old,b)
   if(!now?.ready||now.conflict||confirmed.identified&&!now.identified||confirmed.selected&&!now.selected)return null
   if(ctx.last&&now.sig===ctx.last.sig&&(!now.identified||!now.replaced||now.media))return null
   return q
  }
  const rec=ctx.preview&&!b.scope?{files:[],text:'',warnings:[]}:await b.read(panel,refresh,!!ctx.preview)
  await b.gate()
  if(!await verify())return {error:'客户行已更换，本次内容未保存'}
  const after=await snapshot(await currentChat(b,target),target,old,b)
  if(!after?.ready||after.conflict||confirmed.identified&&!after.identified||confirmed.selected&&!after.selected||
    !await verify()||ctx.last&&after.sig===ctx.last.sig&&(!after.identified||!after.replaced||after.media)){
   return {error:'读取后未能再次确认客户，已丢弃本次内容'}
  }
  ctx.last={sig:after.sig,initial:confirmed.sig}
  return {rec}
 }catch(e){
  await b.gate()
  if(!b.p||b.p.isClosed())throw Error('芝麻窗口已关闭，请重新打开芝麻')
  if(e.historyFailure)return {error:e.message}
  if(e.message.includes('会话已隐藏'))return {error:'聊天区已隐藏，本次内容已丢弃'}
  if(!/Timeout|detached|not attached|strict mode|Execution context|closed|locator|ElementHandle/i.test(e.message))throw e
  return {error:'页面刷新导致客户或消息区定位失效'}
 }finally{
  for(const x of handles)await x.dispose().catch(()=>{})
 }
}

// Read just the customer's currently open conversation, with no list navigation,
// date filter, cloud write, or guess based on a previous selection.
async function readCurrent(b){
 const rows=b.loc('rows')
 rolling.reset(b)
 let motion=false,origin=null
 const start=Date.now()
 let why='未找到当前行，请在中间点开一位有消息的客户'
 for(;;){
  await b.gate()
  const n=await rows.count()
  if(n>0){
   const all=await rows.evaluateAll(els=>els.map((el,i)=>({
    i,active:el.matches('[aria-selected=true],[data-selected=true],[aria-current=true]')||/(?:^|[\s_-])(?:active|current|selected|checked|chosen|on)(?:[\s_-]|$)/i.test(String(el.className)),
    visible:el.getClientRects().length>0&&el.getBoundingClientRect().bottom>0&&el.getBoundingClientRect().top<innerHeight
   })).filter(x=>x.visible).sort((x,y)=>Number(y.active)-Number(x.active)).slice(0,36))
   const candidates=all
   const matches=[]
   const first=candidates[0]
   if(first){
    if(!motion&&b.scope?.date){
     motion=true
     const row=rows.nth(first.i)
     if(first.active)origin=await row.evaluate(rowIdentity,b.s).catch(()=>null)
     await rolling.measure(b,row).catch(()=>{})
     await b.gate()
    }
    const panel=await currentChat(b,rows.nth(first.i))
    if(!panel&&b.geometry?.内页?.[3]===13)throw Error(require('./embedded.js').problem(b))
    for(const o of candidates){
     const row=rows.nth(o.i)
     const s=await snapshot(panel,row,null,b)
     if(s?.ready&&!s.conflict&&s.identified)matches.push(o.i)
     else if(!s&&b.panelIssue)why=b.panelIssue
     else if(s?.busy)why='聊天还没加载完，请稍候再试'
     else if(s?.ambiguous)why='客户名称相同或截断后无法区分，请展开客户栏'
     else if(s&&!s.identified&&!why.includes('无法区分'))why='未匹配到右侧标题，请先在芝麻中间点开一位客户'
    }
   }
   if(matches.length===1){
    const row=rows.nth(matches[0])
    const [id,strong,slot,skip]=await row.evaluate(rowIdentity,b.s)
    if(!id||skip)throw Error('当前选中的不是可用客户')
    if(origin?.[0]&&(origin[0]!==id||!strong&&origin[2]!==slot))throw Error('上翻期间选中的客户发生变化，请保持同一会话打开')
    const check=async()=>{
     await b.gate()
     const pair=await row.evaluate(rowIdentity,b.s,{timeout:1200}).catch(()=>null)
     if(!pair||pair[0]!==id||!strong&&slot!==pair[2])return null
     const chat=await currentChat(b,row)
     const s=await snapshot(chat,row,null,b)
     return s?.ready&&s.identified&&!s.conflict?chat:null
    }
    await pause(650)
    const chat=await check()
    if(chat){
     const rec=await b.read(chat,check).catch(e=>{if(b.positionInfo)b.log('页面位置核对 · '+b.positionInfo);throw e})
     if(!await check())throw Error('试读期间客户已变化，已丢弃本次内容')
     return {id,position:1,...rec}
    }
   }else if(matches.length>1)why='多位客户同名，无法核实当前聊天'
  }
  if(Date.now()-start>13000){
   if(b.positionInfo)b.log('页面位置核对 · '+b.positionInfo)
   if(b.geometry&&b.onGeometry&&/窄侧栏|消息区定位|重新指定|指认聊天|重新识别三栏|多个内嵌/.test(why))
    throw Error('未能确认右侧聊天区，未读取附件。请点下方“复制定位信息”')
   throw Error(why+(b.positionInfo&&!b.onGeometry?'。'+b.positionInfo:''))
  }
  await pause(380)
 }
}
module.exports={switchAndRead,rowIdentity,proven,readCurrent,describeChat}
