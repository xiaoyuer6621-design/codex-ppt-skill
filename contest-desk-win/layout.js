'use strict'
// Read-only DOM recognition for the three panels of 会话质检 / 按员工.
// This function is passed directly to Playwright; it must be self-contained.
function inspect(root, opt = {}) {
 const rect = el => el.getBoundingClientRect()
 const visible = el => {
  const r=rect(el)
  return r.width>1 && r.height>1 && getComputedStyle(el).visibility!=='hidden'
 }
 const txt=el=>(el.textContent||'').replace(/\s+/g,'').replace(/（/g,'(').replace(/）/g,')')
 const scrolling=el=>/auto|scroll|overlay/.test(getComputedStyle(el).overflowY)
 const unsafe=el=>!el || /^(发送|删除|清空|批量操作|导出|下载|撤回|提交|转账|支付|添加好友|移除|保存|确认|踢出|解散|转发|立即|拨打)/.test(txt(el)) ||
   !!el.closest('form button:not([type=button]),a[download],input,textarea,select,[contenteditable=true],[role=textbox]')
 const stable=el=>[...el.classList].filter(s=>/^[a-zA-Z_][\w-]{0,52}$/.test(s)
  && !/(active|current|selected|checked|hover|focus|disabled|status|highlight|online|offline|unread|open|hidden|^is-|^has-|^css-|\d{4})/i.test(s))
 // Do not store text, data attributes, IDs, or URLs in selectors.
 const tag=el=>el.localName
 function path(el) {
  if(!el || el===document.documentElement)return ''
  let parts=[]
  for(let x=el;x&&x!==document.documentElement;x=x.parentElement){
   const base=tag(x)+stable(x).map(s=>'.'+s).join('')
   const peers=[...x.parentElement.children]
   const pos=peers.filter(a=>a.matches(base)).length>1?
     ':nth-of-type('+(peers.filter(a=>tag(a)===tag(x)).indexOf(x)+1)+')':''
   parts.unshift(base+pos)
   const s=parts.join(' > ')
   // Always scope a positional selector to a stable parent.
   if(!pos&&document.querySelectorAll(s).length===1&&document.querySelector(s)===el)return s
  }
  return ''
 }
 if(opt.frame)return visible(root)&&rect(root).width>320&&rect(root).height>160?path(root):''
 const customer=/^客户(?:\(\d+\+?\))?$/
 const employee=/^员工(?:\(\d+\+?\))?$/
 const group=/^群聊(?:\(\d+\+?\))?$/
 const heading=/^(?:按员工|会话管理中|历史员工|员工|组织架构|分组|在职员工|会话存档中)(?:\(\d+\+?\))?$/
 const media=/^(?:消息|文件|图片|语音|视频|音视频通话|导出聊天|下载中心)$/
 const count=/\(\d+\+?\)/
 const avatar=el=>!!el.querySelector('img,[class*="avatar" i],[class*="head-img" i],[class*="portrait" i]')
 const canScroll=(el,minHeight=90)=>el&&el!==document.body&&el!==document.documentElement&&
   scrolling(el)&&rect(el).height>=minHeight&&rect(el).width>145
 const isRow=(el,k,manual=false)=>{
  if(!visible(el)||unsafe(el)||el.matches('nav,header,footer,[role=tab],button,iframe,form'))return false
  const r=rect(el), t=txt(el)
  if(!t || t.length>540 || heading.test(t)||customer.test(t)||group.test(t)||/^(?:未流失|已流失|全部|今天|昨天|今年|选择时间|组织架构|会话管理中|历史员工|客户\(\d+\)员工|暂无|加载更多|没有更多|搜索)/.test(t))return false
  if(r.width<75||r.height<20||r.height>(k==='staff'?91:162))return false
  if(manual&&r.height>=(k==='rows'?42:24)&&!el.querySelector('button,a[href],input,textarea,[contenteditable=true]'))return true
  return k==='staff'?count.test(t)||avatar(el)||el.hasAttribute('data-user-id'):
   r.height>=36&&(avatar(el)||/\d{1,2}:\d\d/.test(t)||el.hasAttribute('data-customer-id')||/\n/.test(el.innerText.trim()))
 }
 function groupFor(parent,k,clicked) {
  if(!parent||parent===document.body||!parent.children.length)return
  const children=[...parent.children]
  const samples=children.filter(el=>isRow(el,k,!!clicked)&&(!clicked||el.contains(clicked)))
  if(!samples.length)return
  const seed=samples[0], r=rect(seed)
  const members=children.filter(el=>tag(el)===tag(seed)&&isRow(el,k,!!clicked)&&
    Math.abs(rect(el).x-r.x)<Math.max(18,r.width*.17)&&Math.abs(rect(el).width-r.width)<Math.max(30,r.width*.25))
  if(!members.length||members.length===1&&!clicked&&!avatar(seed)&&!seed.hasAttribute('data-customer-id'))return
  if(members.length>1&&Math.abs(rect(members[1]).top-r.top)<10)return
  if(!clicked&&k==='staff'&&!members.some(x=>count.test(txt(x))||x.hasAttribute('data-user-id')))return
  if(!clicked&&k==='rows'&&members.every(x=>count.test(txt(x))&&!/\d:\d\d/.test(txt(x))&&rect(x).height<48))return
  const common=stable(seed).filter(c=>members.every(el=>el.classList.contains(c)))
  const suffix=tag(seed)+common.map(c=>'.'+c).join('')
  const actual=children.filter(x=>x.matches(suffix)&&visible(x))
  // Do not include a header, footer, dangerous action or a different class of rows.
  const filler=el=>/^(?:加载中|正在加载|加载更多|暂无(?:更多)?(?:数据|客户)|没有更多(?:了|数据)?|已经到底了|返回顶部)[.。…]*$/.test(txt(el))&&!el.querySelector('a,button,input')
  if(actual.length!==members.length&&(k!=='rows'||actual.some(x=>!members.includes(x)&&!filler(x))))return
  const base=path(parent)
  if(!base)return
  const q=base+' > '+suffix
  if(document.querySelectorAll(q).length!==actual.length)return
  return {q,seed,box:r,n:members.length,score:(members.length>1?4:0)+Math.min(6,members.length)*2+
   (avatar(seed)?3:0)+(k==='staff'&&count.test(txt(seed))?5:0)+
   (k==='rows'&&(r.height>51||/\d:\d\d/.test(txt(seed)))?5:0)+(scrolling(parent)?3:0)}
 }
 if(opt.pick){
  const k=opt.pick
  if(!['staff','rows','chat','timestamp','yesterday','customers','more','empty','next','back','query','dateOpen'].includes(k))throw Error('不支持的选取项')
  return new Promise((resolve,reject)=>{
   if(document.querySelector('[data-contest-picker]'))return reject(Error('请先完成上次选取或按 Esc'))
   const cover=document.createElement('div')
   cover.dataset.contestPicker='1'
   cover.style.cssText='position:fixed;inset:0;z-index:2147483647;cursor:crosshair;background:rgba(12,110,255,.035);pointer-events:auto'
   const hint=document.createElement('div')
   hint.textContent=k==='timestamp'?'请点右侧一条聊天消息旁的日期和时间（通常为红色），按 Esc 取消':'单击选取'+({staff:'员工行',rows:'客户行',chat:'聊天消息区',customers:'客户标签',yesterday:'昨天按钮'}[k]||'控件')+'，按 Esc 取消'
   hint.style.cssText='pointer-events:none;position:fixed;top:6px;left:50%;transform:translateX(-50%);background:#153c63;color:white;padding:9px 20px;border-radius:8px;font:14px sans-serif'
   cover.append(hint)
   document.documentElement.append(cover)
   const types=['pointerdown','pointerup','mousedown','mouseup','click','dblclick','contextmenu','keydown']
   function finish(s,error){
    clearTimeout(timer);cover.remove()
    for(const type of types)window.removeEventListener(type,capture,true)
    if(s)resolve(s);else reject(Error(error||'无法安全识别该区域，请换一个位置选取'))
   }
   function capture(ev){
    ev.preventDefault();ev.stopImmediatePropagation()
    if(ev.key==='Escape')return finish('','已取消选取')
    if(ev.type!=='click'||ev.button!==0)return
    const hit=document.elementsFromPoint(ev.clientX,ev.clientY).find(x=>!cover.contains(x))
    if(!hit||hit.closest('button[type=submit],a[download],textarea,[contenteditable=true],input[type=password]')||
     unsafe(hit.closest('button,a,[role=button]')||hit)&&k!=='chat')return finish()
    try{
     if(k==='timestamp'){
      // Consume the click on the cover; the web application's links never receive it.
      const bad='nav,aside,form,button,a,textarea,input,select,[contenteditable=true],[role=dialog],[role=menu],.file-card,.quote,blockquote,.bubble,.msg-text,.message-text'
      if(hit.closest(bad))return finish('','请点右侧消息旁边的日期和时间')
      let stamp=false,alternate=null,normal=null
      for(let x=hit;x&&x!==document.body;x=x.parentElement){
       const b=rect(x)
       if(!stamp){
        const t=(x.innerText||'').normalize('NFKC')
        if(b.height>92||t.length>170)break
        if(/截止|交稿|提交时间|报价|导出聊天|下载中心/.test(t))break
        if(!/\d{1,2}:\d{2}/.test(t))continue
        stamp=true
       }
       if(b.left<innerWidth*.18||x.querySelector('input,textarea,[contenteditable=true]'))break
       if(b.width<190||b.height<108||b.top<0||b.bottom>innerHeight+45)continue
       if(x.matches('article,li,[role=listitem],[data-message-id],[data-msg-id],.message-item,.msg-item,.chat-item'))continue
       const range=x.scrollHeight-x.clientHeight
       if(canScroll(x)&&range>7)return finish(path(x))
       if(canScroll(x)&&!normal)normal=x
       if(!alternate&&b.width>innerWidth*.27&&b.height>innerHeight*.29)alternate=x
      }
      const area=normal||alternate
      if(!stamp||!area)return finish('','未定位到消息列表，请点右侧消息旁边的日期和时间')
      return finish(path(area))
     }
     let found=[]
     for(let x=hit;x&&x!==document.body;x=x.parentElement){
      if(k==='staff'||k==='rows'){
       const g=groupFor(x.parentElement,k,hit)
       if(g)found.push(g)
      }else if(k==='chat'){
       if(canScroll(x)&&!x.querySelector('textarea,[contenteditable=true],input[type=password]'))return finish(path(x))
      }else if(!unsafe(x)&&(k==='customers'?customer.test(txt(x)):k==='yesterday'?txt(x)==='昨天':k==='more'?/^(查看|加载|显示)(更多|历史)/.test(txt(x)):true))return finish(path(x))
     }
     finish(found.sort((a,b)=>b.score-a.score)[0]?.q)
    }catch{finish()}
   }
   for(const type of types)window.addEventListener(type,capture,true)
   const timer=setTimeout(()=>finish('','选取超时，请重新开始'),75000)
  })
 }
 if(!document.body)return {}
 const elements=[...document.body.querySelectorAll('*')].filter(el=>el instanceof HTMLElement&&!el.matches('script,style,template,noscript,svg,canvas'))
 const test=el=>{const t=txt(el);return t.length<=20&&(customer.test(t)||employee.test(t)||group.test(t)||heading.test(t)||media.test(t)||t==='今天'||t==='昨天'||t==='今年')}
 const anchors=elements.filter(el=>el.childElementCount<8&&test(el)&&visible(el))
 const matches=re=>anchors.filter(el=>re.test(txt(el))&&(!el.parentElement||!re.test(txt(el.parentElement))||!anchors.includes(el.parentElement)))
 const aligned=(a,b,dy=36)=>Math.abs(rect(a).top-rect(b).top)<dy
 const near=(a,b,max=460)=>aligned(a,b)&&Math.abs(rect(a).x-rect(b).x)<max
 const customers=matches(customer).filter(el=>matches(group).some(other=>near(el,other))&&matches(employee).some(other=>near(el,other))&&!unsafe(el))
 if(customers.length!==1)return {}
 const client=customers[0], c=rect(client)
 const nearby=matches(group).filter(el=>near(client,el))
 const rightTab=Math.max(...nearby.map(el=>rect(el).right),c.right)
 const y=matches(/^昨天$/).filter(e=>!unsafe(e)&&rect(e).top<c.top+6&&matches(/^今天$/).some(other=>near(e,other)))
 const out={customers:path(client)}
 if(y.length===1)out.yesterday=path(y[0])
 const headers=matches(heading).filter(el=>rect(el).right<=c.x+8&&rect(el).top<c.bottom+140)
 const tools=matches(media).filter(el=>rect(el).x>=rightTab-12)
 const rank=(arr)=>arr.sort((a,b)=>b.score-a.score)
 const best=arr=>{
  const [first,second]=rank(arr)
  if(!first || second&&first.score-second.score<2&&first.q!==second.q)return null
  return first
 }
 if(!opt.panel)for(const k of ['staff','rows']){
  if(k==='staff'&&!headers.length)continue
  const list=[]
  for(const parent of elements){
   if(!parent.childElementCount||!visible(parent)||parent.matches('nav,form,header,footer,button'))continue
   const r=rect(parent)
   if(r.width<85||r.top>innerHeight||r.bottom<0||r.width>innerWidth*.59)continue
   if(k==='staff'?r.right>c.x+30||!headers.some(h=>rect(h).left>=r.left-35&&rect(h).left<r.right+25):
    r.left>c.right+16||r.right<rightTab-60||r.top<c.top-6)continue
   const g=groupFor(parent,k)
   if(!g)continue
   if(k==='staff'&&!headers.some(h=>rect(h).top<=g.box.top+6&&rect(h).x>=g.box.left-30&&rect(h).x<g.box.right+24))continue
   if(k==='rows'&&g.box.top<c.bottom-8)continue
   list.push(g)
  }
  const winner=best(list)
  if(winner)out[k]=winner.q
 }
 // Some chat views have several nested panes, including a static panel
 // and an inner scroll box that is replaced when the customer changes.
 const chats=[]
 const bar=tools.filter(t=>media.test(txt(t))&&tools.some(u=>u!==t&&txt(u)!==txt(t)&&aligned(t,u,16)&&txt(u)==='消息'||u!==t&&txt(t)==='消息'&&aligned(t,u,16)))
 if(new Set(tools.map(txt)).size>=2)for(const el of elements){
  if(!visible(el)||el.matches('header,aside,nav,form,textarea,button,input,a,footer,table,img,svg'))continue
  const r=rect(el)
  if(r.left<rightTab-24||r.top>=innerHeight-55||r.width<innerWidth*.18||r.height<112||r.bottom<130)continue
  const above=(bar.length>=2?bar:tools).filter(t=>!el.contains(t)&&rect(t).left>=r.left-56&&rect(t).left<=r.right+12&&rect(t).top<=r.top+8)
  if(above.length<2||el.querySelector('input[type=password],textarea,[contenteditable=true]'))continue
  if(tools.filter(t=>el.contains(t)).length>=2)continue
  const scrolls=canScroll(el)
  const clipped=getComputedStyle(el).overflowY==='hidden'&&el.scrollHeight>el.clientHeight+2
  const semantic=/(chat|msg|message|record|talk|scroll|conversation|history|dialogue)/i.test(el.className)
  const content=(el.innerText||'').trim()
  const times=(content.match(/\d{1,2}:\d\d/g)||[]).length
  const mediaNode=Array.from(el.querySelectorAll('a[download],a[href],img')).some(x=>!x.closest('[class*="avatar" i],[class*="emoji" i]')&&(x.tagName!=='IMG'||rect(x).width>55))
  if(!scrolls&&!clipped&&!(semantic&&(times||mediaNode)&&r.bottom<=innerHeight+8))continue
  const q=path(el)
  if(!q)continue
  const score=(scrolls?4:0)+(scrolls&&el.scrollHeight>el.clientHeight+2?5:0)+(clipped?2:0)
    +(times?10+Math.min(times,6):0)+(mediaNode?5:0)+(semantic?3:0)+Math.min(4,above.length)
    +Math.min(4,r.height/140)+Math.min(4,r.width/200)
    -Math.min(9,Math.max(0,r.top-Math.max(...above.map(t=>rect(t).bottom)))/25)
    -(content||mediaNode?0:8)
  chats.push({q,score,el})
 }
 // Prefer the real scrolling child to its outer wrapper if both show the same messages.
 for(const parent of chats){
  if(chats.some(c=>c!==parent&&parent.el.contains(c.el)&&rect(c.el).width>=rect(parent.el).width*.76
    &&rect(c.el).height>=rect(parent.el).height*.65&&canScroll(c.el)&&c.el.scrollHeight>c.el.clientHeight+2))parent.score-=12
 }
 const chat=rank(chats)[0]
 if(chat)out.chat=chat.q
 return Object.fromEntries(Object.entries(out).filter(([,v])=>!!v))
}
async function detect(page){
 if(!page||page.isClosed())throw Error('请打开专用客服页面')
 const frames=page.frames?.()||[page.mainFrame(),...page.mainFrame().childFrames()]
 const attempts=await Promise.all(frames.map(async frame=>{
  try{
   let selector=''
   if(frame!==frames[0]){
    const chain=[]
    for(let f=frame;f&&f!==frames[0];f=f.parentFrame()){
     if(chain.length>=5)return null
     const element=await f.frameElement()
     let part=''
     try{part=await element.evaluate(inspect,{frame:true})}finally{await element.dispose()}
     if(!part)return null
     chain.unshift(part)
    }
    selector=chain.join(' >>>FRAME>>> ')
    if(!selector)return null
   }
   const result=await frame.evaluate(inspect)
   if(!result.customers)return null
   const score=Object.keys(result).length
   if(selector)result.frame=selector
   return {result,score}
  }catch{return null}
 }))
 const [a,b]=attempts.filter(Boolean).sort((x,y)=>y.score-x.score)
 return a&&(!b||a.score>b.score)?a.result:{}
}
detect.pick=async(page,key,frame)=>{
 if(!page||page.isClosed())throw Error('请先打开客服页面')
 await page.bringToFront()
 const area=detect.root(page,frame)
 return area.locator('body').evaluate(inspect,{pick:key})
}
detect.root=(page,frame)=>!frame?page:frame.split(' >>>FRAME>>> ').reduce((root,part)=>root.frameLocator(part),page)
detect.panel=async root=>(await root.locator('body').evaluate(inspect,{panel:true},{timeout:1600})).chat
module.exports=detect
