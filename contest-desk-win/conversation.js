'use strict'
// Use only the visible conversation page. Never infer ownership from a changed highlight alone.
const detect=require('./layout.js')
const pause=ms=>new Promise(done=>setTimeout(done,ms))
const ttl={timeout:1600}
function rowIdentity(e,s){
 const t=e.innerText.trim(),id=[s.idAttr,'data-customer-id','data-user-id','data-id','data-row-key'].filter(Boolean).map(k=>e.getAttribute(k)).find(Boolean)
 const first=t.split(/\n/).find(l=>l&&!/^(\d{1,2}:\d\d|昨天|\d{4}-\d+-\d+)$/.test(l))||''
 return [id||(s.name&&e.querySelector(s.name)?.innerText.trim())||first.replace(/\s+\d\d?:\d\d$/,''),!!id]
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
  if(!n.textContent.trim()||n.parentElement.closest(avoid)||/^(?:\d+分钟前|\d+小时前|\d+:\d+|@微信|昨天)$/.test(n.textContent.trim()))continue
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
// Evaluated in the same frame. Keep the transcript in memory only. No names or message text enter the logs.
function observe(el,{row,old}){
 if(!row||!row.isConnected||!el.isConnected||el.matches('body,html')||el.contains(row)||row.contains(el))return null
 const box=el.getBoundingClientRect()
 if(box.width<70||box.height<40||!el.getClientRects().length)return null
 const normal=t=>String(t||'').normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff]/g,'').replace(/[@＠](微信|企业微信|微信用户|外部联系人).*$/,'').replace(/\.{2,}$/,'').toLowerCase()
 const line=(row.innerText||'').trim().split('\n').map(s=>s.trim()).filter(Boolean)
 let name=normal(line.find(s=>!/^(\d\d?:\d\d|昨天|刚刚|\d+[分小][钟时]前)$/.test(s))||'')
 const keys=['data-customer-id','data-client-id','data-contact-id','data-external-userid']
 let sameId=false,wrongId=false
 for(const k of keys){
  const a=row.getAttribute(k),b=el.getAttribute(k)
  if(a&&b){if(a===b)sameId=true;else wrongId=true}
 }
 const active=a=>a&&(/(?:^|[\s_-])(?:active|selected|current|checked|chosen|on)(?:[\s_-]|$)/i.test(a.className||'')||a.matches('[aria-selected=true],[aria-current=true],[data-selected=true]'))
 const selected=active(row)
 const elsewhere=!selected&&Array.from(row.parentElement?.children||[]).some(a=>a.localName===row.localName&&active(a))
 let label=''
 // The conversation heading belongs to the right-hand panel only. Do not treat a message as a heading.
 for(let node=el,i=0;node&&i<9&&!label;node=node.parentElement,i++){
  if(node.contains(row))break
  for(let p=node.previousElementSibling,j=0;p&&j<6&&!label;p=p.previousElementSibling,j++){
   const b=p.getBoundingClientRect()
   if(p.contains(row)||b.width<20||b.height<3||b.bottom>box.top+15||b.bottom<box.top-195||b.right<box.left+40||b.height>220)continue
   const h=(p.innerText||'').replace(/\s+/g,'')
   const m=h.match(/与(.{1,100}?)的聊天(?:记录)?/)
   if(m)label=normal(m[1])
  }
 }
 const matched=!!(label&&name&&(label===name||Math.min(label.length,name.length)>=5&&(label.startsWith(name)||name.startsWith(label))&&(/…|\.{2,}/.test(line[0])||name.endsWith('@')||name.includes('@'))))
 const conflict=wrongId||!!(label&&name&&!matched&&!sameId)||elsewhere
 const text=(el.innerText||'').replace(/\r/g,'').trim()
 const media=[...el.querySelectorAll('img[src],img[data-src],a[href],video[src]')].filter(n=>!n.closest('[class*="avatar" i],[class*="emoji" i],[aria-hidden=true]')&&(n.tagName!=='IMG'||n.width>52||n.height>52))
 const files=media.map(n=>(n.currentSrc||n.src||n.href||n.getAttribute('data-src')||'').split(/[?#]/)[0])
 const busy=el.matches('[aria-busy=true]')||[...el.querySelectorAll('[aria-busy=true],.ant-spin-spinning,.el-loading-mask,.loading-mask')].some(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden')
 const ready=!busy&&!!(files.length||text&&!/^(?:加载中|正在加载|请稍候|消息|导出聊天|下载中心|请选择客户|请选择会话)[\.…。 ]*$/.test(text))
 const replaced=!!old&&(el!==old.el||!!(old.first&&!el.contains(old.first)&&old.last&&!el.contains(old.last))||!!(old.child&&!el.contains(old.child)))
 const ids=[...el.querySelectorAll('[data-message-id],[data-msg-id]')].map(n=>n.getAttribute('data-message-id')||n.getAttribute('data-msg-id'))
 return {sig:JSON.stringify([text,files,ids]),selected,elsewhere,conflict,identified:matched||sameId,
  hasTitle:!!label,ready,replaced,media:files.length>0,content:!!(files.length||ids.length||/\d{1,2}:\d{2}/.test(text)),busy}
}
async function currentChat(b){
 let key=b.s.chat
 if(b.c.simple&&!b.s.pin_chat){
  const fresh=await detect.panel(b.root()).catch(()=>'')
  if(fresh){key=fresh;b.s.chat=fresh}
 }
 if(!key)return null
 const loc=b.root().locator(key)
 return (await loc.count()===1&&await loc.isVisible())?loc:null
}
async function snapshot(chat,target,old){
 if(!chat)return null
 return chat.evaluate(observe,{row:target,old},ttl).catch(()=>null)
}
function proven(s,before,prior,context){
 if(!s?.ready||s.conflict)return false
 const trusted=s.identified||s.selected
 const unchanged=s.sig===before?.sig||s.sig===prior?.sig||s.sig===prior?.initial
 // The first customer may already be open. On a later row a new title alone is insufficient.
 const open=before?.ready&&before.sig===s.sig&&!before.conflict&&(before.identified||before.selected)
 const already=open&&s.identified&&s.selected&&prior?.sig!==s.sig&&prior?.initial!==s.sig&&!context.unresolved
 if(unchanged){
  if(already||(!prior&&context.first&&open&&trusted))return true
  return !!(s.identified&&s.selected&&s.replaced&&!s.media&&s.content)
 }
 if((context.unresolved||!before&&prior)&&!trusted)return false
 if(before?.hasTitle&&!s.identified)return false
 return !!(trusted||s.content||!s.hasTitle&&before)
}
async function switchAndRead(b,row,id,ctx){
 let why='未确认聊天切换'
 const handles=[]
 try{
  await b.gate()
  await row.scrollIntoViewIfNeeded({timeout:3500})
  let target=await row.elementHandle(ttl)
  if(!target)return {error:'客户列表已刷新'}
  handles.push(target)
  const verify=async()=>{
   if(await target.evaluate(t=>t.isConnected).catch(()=>false)){
    return target.evaluate(rowIdentity,b.s).then(x=>x[0]===id).catch(()=>false)
   }
   const fresh=await row.elementHandle(ttl).catch(()=>null)
   if(!fresh)return false
   handles.push(fresh)
   const [name,strong]=await fresh.evaluate(rowIdentity,b.s)
   if(name!==id||!strong&&!await fresh.evaluate(el=>/active|selected|current/i.test(el.className)||el.matches('[aria-selected=true]')))return false
   target=fresh
   return true
  }
  if(!await verify())return {error:'客户列表位置已变化'}
  const start=await currentChat(b)
  const before=await snapshot(start,target,null)
  const old=start&&await start.evaluateHandle(remember,undefined,ttl).catch(()=>null)
  if(old)handles.push(old)
  let panel=start,last=null,confirmed=null
  for(let attempt=0;attempt<2&&!confirmed;attempt++){
   await b.gate()
   if(!await verify())return {error:'客户列表顺序已变化'}
   if(!attempt||!last?.selected&&!last?.identified){
    const point=await target.evaluate(clickPoint,attempt)
    if(!point){why='没有找到安全的客户姓名位置';continue}
    try{await target.click({position:point,timeout:2200})}
    catch{why='客户姓名被其他控件挡住';continue}
   }
   if(attempt)b.log('正在重新核对第 '+ctx.index+' 位客户的聊天区')
   const startAt=Date.now()
   const end=startAt+(attempt?2700:Math.max(3000,b.delay+1250))
   let prevSig=null,stable=0
   await pause(attempt?250:Math.min(b.delay,700))
   panel=await currentChat(b)
   for(let poll=0;Date.now()<end;poll++){
    await b.gate()
    if(!panel||poll===4)panel=await currentChat(b)
    if(!await verify())return {error:'客户行已变化，未读取'}
    last=await snapshot(panel,target,old)
    if(!last){panel=null;why='右侧消息区已变化'}
    else if(last.conflict)why=last.elsewhere?'中间客户行没有选中':'右侧聊天标题与客户不符'
    else if(!last.ready)why='右侧聊天仍在加载或内容为空'
    else why='未确认新消息已替换上一位的聊天'
    if(proven(last,before,ctx.last,ctx)&&Date.now()-startAt>=(attempt?180:Math.min(b.delay,850))){
     if(prevSig===last.sig)stable++
     else{prevSig=last.sig;stable=0}
     if(stable>=1){confirmed=last;break}
    }else{stable=0;prevSig=null}
    await pause(230)
   }
  }
  if(!confirmed)return {error:why}
  if(!await verify())return {error:'读取前客户行已更换'}
  // A refreshed list with a detached original node must not redirect a read.
  if(!await target.evaluate(t=>t.isConnected))return {error:'客户列表已重新加载'}
  const rec=ctx.preview?{files:[],text:'',warnings:[]}:await b.read(panel)
  await b.gate()
  if(!await verify())return {error:'客户行已更换，本次内容未保存'}
  const after=await snapshot(panel,target,old)
  if(!after?.ready||after.conflict||confirmed.identified&&!after.identified||confirmed.selected&&!after.selected||
    !await verify()||ctx.last&&after.sig===ctx.last.sig&&(!after.identified||!after.replaced||after.media)){
   return {error:'读取后未能再次确认客户，已丢弃本次内容'}
  }
  ctx.last={sig:after.sig,initial:confirmed.sig}
  return {rec}
 }catch(e){
  await b.gate()
  if(!b.p||b.p.isClosed())throw Error('芝麻窗口已关闭，请重新打开芝麻')
  if(!/Timeout|detached|not attached|strict mode|Execution context|closed|locator|ElementHandle/i.test(e.message))throw e
  return {error:'页面刷新导致客户或消息区定位失效'}
 }finally{
  for(const x of handles)await x.dispose().catch(()=>{})
 }
}
module.exports={switchAndRead,rowIdentity,proven}
