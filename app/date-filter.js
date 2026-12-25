'use strict'
// Only inspect the conversation-list date bar and visible calendar popovers.
// The main page's separate 会话时间 filter must never define the work date.
function inspect(body,{date,quick}){
 const compact=x=>String(x??'').replace(/\s+/g,'')
 const txt=x=>compact(x?.innerText??x?.textContent)
 const all=(x,q)=>x?[...x.querySelectorAll(q)]:[]
 const visible=x=>x&&x.getClientRects().length>0&&getComputedStyle(x).visibility!=='hidden'&&!x.closest('[hidden],[aria-hidden=true]')
 const cls=x=>x?.getAttribute('class')||''
 const attr=(x,k)=>x?.getAttribute(k)||''
 const blocked=x=>x.closest('textarea,[contenteditable=true],[disabled],[aria-disabled=true],.disabled,.is-disabled,[class*=cell-disabled],[class*=day-disabled],a[href]:not([href="#"])')
 function path(x){
  if(!x)return ''
  const seq=[]
  for(;x&&x!==body;x=x.parentElement){
   if(!x.parentElement)return ''
   seq.unshift(':nth-child('+([...x.parentElement.children].indexOf(x)+1)+')')
  }
  return 'body>'+seq.join('>')
 }
 const tokens=(x,n)=>{const a=[];for(;x&&x!==body&&n-->0;x=x.parentElement)a.push(x);return a}
 const stamp=(y,m,d)=>[String(y),String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-')
 const dates=s=>[...String(s||'').matchAll(/(?:^|[^\d])((?:19|20|21)\d\d)\s*[-./年]\s*(\d{1,2})\s*[-./月]\s*(\d{1,2})(?!\d)/g)].map(m=>stamp(+m[1],+m[2],+m[3]))
 const dateAttrs=x=>['data-date','datetime','date','aria-label','title','data-value','data-selected-date'].flatMap(k=>dates(attr(x,k)))
 const marks=x=>x.matches('[aria-selected=true],[aria-pressed=true],[aria-checked=true],[data-active=true],[data-state=checked],input:checked')||
  /(?:^|[\s_-])(active|checked|chosen|selected|current|isactive|selectedday|on)(?:$|[\s_-])/i.test(cls(x))
 const blue=x=>{
  const s=getComputedStyle(x)
  const c=v=>{const [,r,g,b,a]=v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/)||[];return a!=='0'&&+b>+r+18&&+b>+g+4}
  return c(s.color)&&(c(s.backgroundColor)||(parseFloat(s.borderTopWidth)>0&&c(s.borderTopColor)))
 }
 const hasTime=x=>/时间选择[：:]?/.test(txt(x))
 const badArea=x=>/会话时间|订单详情|删除|支付|转账|撤回|发送消息/.test(txt(x))
 function takeSmallest(arr){return arr.filter(x=>!arr.some(y=>y!==x&&x.contains(y)))}
 const labels=all(body,'div,span,label,b,strong,p,section,th,td,li,dt,button').filter(x=>[...x.childNodes].some(c=>c.nodeType===3&&/时间选择/.test(compact(c.nodeValue)))&&visible(x))
 const areas=[...new Set(labels.map(x=>tokens(x,6).find(a=>txt(a).length<320&&hasTime(a)&&!badArea(a)&&(/今天/.test(txt(a))&&/昨天/.test(txt(a))||a.querySelector('input[type=date],input[placeholder*="日期"],[class*=calendar i],[class*=picker i]')))).filter(Boolean))]
 const scope=areas.length===1?areas[0]:null
 const pool=all(scope,'*').filter(x=>visible(x)&&!blocked(x))
 function anchor(label){return takeSmallest(pool.filter(x=>txt(x)===label||x.matches('input[type=button]')&&x.value===label))}
 const quicks=anchor(quick)
 const activeLabels=['今天','昨天','今年'].filter(k=>anchor(k).some(e=>tokens(e,3).some(x=>txt(x)===k&&(marks(x)||blue(x)||!!x.querySelector('input:checked')))))
 const popupQuery='.el-picker-panel,.el-date-picker,.el-date-range-picker,.ant-picker-dropdown,.ant-calendar-picker-container,.ant-calendar,.ivu-date-picker-transfer,.ivu-picker-panel,.arco-picker-container,.semi-datepicker,.t-date-picker__panel,.layui-laydate,.flatpickr-calendar,.react-datepicker,.datepicker,.calendar,[class*="date-picker-panel" i],[class*="calendar-popup" i],[class*="calendar-panel" i],[role="dialog"],[data-calendar]'
 const cellQuery='td,[role=gridcell],button,[data-date],time[datetime],[data-day],[class*=day i],li[title],div[title],span[title]'
 const day=x=>/^(?:0?[1-9]|[12]\d|3[01])日?$/.test(txt(x))||dateAttrs(x).length===1&&txt(x).length<16
 const panels=all(body,popupQuery).filter(x=>visible(x)&&!badArea(x)&&all(x,cellQuery).filter(e=>visible(e)&&day(e)).length>=7)
 const popups=panels.filter(x=>!panels.some(y=>x!==y&&y.contains(x)))
 const pop=popups.length===1?popups[0]:null
 const near=scope&&tokens(scope.parentElement,2).find(a=>txt(a).length<340&&!badArea(a))
 const nearItems=all(near,'*').filter(x=>visible(x)&&!blocked(x)&&!x.closest(popupQuery)&&!x.closest('[class*=chat-record],[class*=message]'))
 const dateIcon=x=>/日历|日期选择|选择日期|自定义|calendar|date[-_]?picker|icon[-_]?date|date[-_]?icon|time[-_]?pick/i.test([cls(x),attr(x,'title'),attr(x,'aria-label'),attr(x,'data-icon'),attr(x,'alt'),attr(x,'placeholder'),txt(x).length<9?txt(x):''].join(' '))
 const iconIn=a=>takeSmallest(a.filter(x=>dateIcon(x)&&!x.closest(popupQuery)&&!x.matches('input:not([readonly])')&&!x.matches('[class*=clear i]')&&!/今天|昨天|今年|添加时间|客户|会话时间/.test(txt(x))))
 let icons=iconIn(pool)
 if(!icons.length)icons=iconIn(nearItems)
 const inputs=[...new Set([...pool,...nearItems,...all(pop,'input')])].filter(x=>{
  if(!x.matches('input')||!visible(x)||blocked(x)||!['date','datetime-local','text'].includes(x.type))return false
  if(tokens(x,3).some(a=>/会话时间/.test(txt(a))&&txt(a).length<260))return false
  return x.type!=='text'||/日期|开始时间|结束时间|起始时间|yyyy|date/i.test([x.placeholder,attr(x,'aria-label'),x.name].join(' '))||dates(x.value).length>0
 })
 const outside=inputs.filter(x=>!pop?.contains(x))
 const shown=outside.flatMap(x=>dates(x.value))
 if(scope){
  for(const x of pool)if(!pop?.contains(x)&&!x.matches('input')&&txt(x).length<52&&!/会话时间/.test(txt(x))&&(!x.children.length||x.childNodes.length===1))shown.push(...dates(txt(x)),...dateAttrs(x))
 }
 if(icons.length===1)shown.push(...dateAttrs(icons[0]))
 const result={scope:!!scope,quick:quicks.length===1?path(quicks[0]):'',active:activeLabels,
  icon:icons.length===1?path(icons[0]):'',inputs:inputs.map(x=>({path:path(x),ro:x.readOnly})),shown:[...new Set(shown)],popup:!!pop,ambiguous:popups.length>1}
 if(!pop)return result
 const target=Number(date.slice(0,4))*12+Number(date.slice(5,7)), months=new Set()
 function monthOf(s){
  const m=compact(s).match(/((?:19|20|21)\d\d)(?:年|[./-])?(0?[1-9]|1[0-2])月?(?!\d)/)
  return m?+m[1]*12+Number(m[2]):null
 }
 const headers=all(pop,'[class*=header i],[class*=month-label i],[class*=caption i],thead,caption,h2,h3,[aria-live],.layui-laydate-header')
  .filter(x=>visible(x)&&txt(x).length<=70&&monthOf(txt(x))).map(x=>[x,monthOf(txt(x))])
 for(const [,m]of headers)months.add(m)
 const candidates=takeSmallest(all(pop,cellQuery).filter(x=>visible(x)&&day(x)))
 const range=/range/i.test(cls(pop))||!!pop.querySelector('.ant-picker-panels,.ant-calendar-range,.el-date-range-picker,.ivu-date-picker-cells-range,.arco-picker-range-container,[data-range=true]')||pop.matches('[data-range=true]')||inputs.length===2||!!scope?.querySelector('[class*="range" i]')
 let selected=[],choices=[]
 for(const x of candidates){
  const parents=tokens(x,5).filter(a=>pop.contains(a))
  if(parents.some(a=>/(?:prev|next|other|outside)[-_ ]?month|month[-_ ]?(prev|next|other)|adjacent|not-in-view|outside[-_]day|out-of-month/i.test(cls(a))||a.classList.contains('ant-picker-cell')&&!a.classList.contains('ant-picker-cell-in-view')))continue
  let d=parents.filter(e=>e===x||e.matches('td,[role=gridcell]')||txt(e)===txt(x)).flatMap(dateAttrs)[0]
  if(!d&&/^\d{1,2}日?$/.test(txt(x))){
   let nearest
   for(const p of tokens(x,10)){
    const ms=new Set(headers.filter(([h])=>p.contains(h)).map(([,m])=>m))
    if(ms.size===1){nearest=[...ms][0];break}
    if(p===pop)break
   }
   if(nearest)d=stamp(Math.floor((nearest-1)/12),(nearest-1)%12+1,parseInt(txt(x)))
  }
  if(!d)continue
  months.add(monthOf(d))
  if(parents.some(a=>marks(a)||/(range-start|range-end|start-date|end-date)/.test(cls(a))))selected.push(d)
  if(d===date&&!blocked(x))choices.push(x)
 }
 const controls=all(pop,'button,[role=button],a,span,i,div[title],[aria-label],.laydate-prev-m,.laydate-next-m').filter(x=>visible(x)&&!blocked(x)&&txt(x).length<14)
 const direction=x=>[cls(x),attr(x,'title'),attr(x,'aria-label'),txt(x)].join(' ')
 const nav=(prev,year)=>{
  const found=controls.filter(x=>{
   const s=direction(x)
   if(/清除|删除|支付|转账|发送|关闭|提交|确定|取消/.test(s))return false
   if((/super|year|一年|上年|下年|laydate-(prev|next)-y|d-arrow|dbl-arrow|double/i.test(s))!==year)return false
   return (prev?/prev|上一?个?月|上年|上一年|arrow-left|arrowleft|‹|«|^\s*<$|向前/i:/next|下一?个?月|下年|下一年|arrow-right|arrowright|›|»|^\s*>$|向后/i).test(s)&&!/prev-month day|next-month day|other-month|day--|cell-(prev|next)|(?:^|\s)\d{1,2}\s*$/.test(s)
  })
  return takeSmallest(found)[0]
 }
 const sorted=[...months].filter(Boolean).sort((a,b)=>a-b)
 let diff=sorted.length?target-(target<sorted[0]?sorted[0]:sorted.at(-1)):0
 const navigation=diff&&((Math.abs(diff)>=12&&nav(diff<0,true))||nav(diff<0,false))
 const ok=takeSmallest(controls.filter(x=>/^(确定|确认|应用|完成|OK|Apply)$/i.test(txt(x))&&x.closest('button,[role=button],a,[class*=confirm i],[class*=ok i],.laydate-btns-confirm')))
 return {...result,range,choice:choices.length===1?path(choices[0]):'',selected:[...new Set(selected)],nav:navigation?path(navigation):'',month:sorted.join(','),confirm:ok.length===1?path(ok[0]):''}
}

module.exports=async function applyDate(root,date,selectors={},delay=450,gate=async()=>{}){
 const stop=m=>{throw Error('日期筛选失败。'+m+'，已停止本次采集，避免抓错日期。')}
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)stop('日期无效')
 const shift=d=>new Date(Date.now()+(8-24*d)*3600000).toISOString().slice(0,10)
 const quick=date===shift(1)?'昨天':date===shift(0)?'今天':''
 const wait=(n=delay)=>new Promise(r=>setTimeout(r,Math.max(60,Number(n)||100)))
 const body=root.locator('body'), scan=()=>body.evaluate(inspect,{date,quick:quick||'昨天'})
 const unique=async(q,label)=>{
  const l=root.locator(q)
  if(await l.count()!==1||!await l.isVisible())stop('找不到唯一可见的'+label+'，请在时间选择区域重新标定')
  return l
 }
 async function act(q,kind){
  await gate()
  const l=await unique(q,kind)
  const handle=await l.elementHandle({timeout:2000})
  const good=await handle.evaluate((x,k)=>{
   if(x.closest('textarea,[contenteditable=true],input[type=password],[disabled],[aria-disabled=true],a[href]:not([href="#"])'))return false
   if(k==='日历入口'||k==='昨天'||k==='今天'){
    for(let a=x;a&&a!==document.body;a=a.parentElement){
     const t=a.innerText||''
     if(t.includes('时间选择'))break
     if(t.includes('会话时间')&&t.length<260)return false
    }
   }
   const label=(x.innerText||x.textContent||x.value||'').replace(/\s+/g,'')
   const desc=[label,x.title,x.getAttribute('aria-label'),x.getAttribute('alt')].join(' ')
   if(/转账|支付|删除|发送|撤回|清除|清空|移除|解散|提交|导出|下载|取消|重置|会话时间|新客户|老客户/.test(desc)||label.length>60)return false
   if(k==='查询按钮')return /^(确定|应用|确认)$/.test(label)||/查询|搜索|检索|刷新|筛选|search|query/i.test(desc+' '+x.getAttribute('class'))
   if(k==='昨天'||k==='今天')return label===k||x.title===k||x.getAttribute('aria-label')===k
   if(k==='日期确认')return /^(确定|确认|应用|完成|OK|Apply)$/i.test(label)
   return true
  },kind)
  if(!good){await handle.dispose();stop('“'+kind+'”指向的控件不安全或名称不匹配')}
  try{await handle.click({timeout:3500})}catch{stop('“'+kind+'”未能点击，请确认登录状态、弹窗和日期设置')}
  finally{await handle.dispose()}
  await wait(kind==='切换月份'?Math.min(320,delay):delay)
 }
 const accepts=s=>s.shown.length===1&&s.shown[0]===date
 const chosen=s=>s.selected?.length===1&&s.selected[0]===date
 const query=async()=>{if(selectors.query)await act(selectors.query,'查询按钮')}
 let initial=await scan()
 if(quick&&(quick==='昨天'&&selectors.yesterday||initial.quick)){
  const manual=quick==='昨天'&&selectors.yesterday
  const q=manual||initial.quick
  await act(q,quick)
  await query()
  let post=await scan()
  for(let i=0;i<3&&!post.active.includes(quick)&&!accepts(post);i++){await wait(150);post=await scan()}
  if(post.active.some(x=>x!==quick))stop('仍有其他快捷日期处于选中状态')
  if(post.shown.some(d=>d!==date))stop('时间选择栏显示的日期与目标日不一致')
  if(post.active.includes(quick)||accepts(post))return
  // For explicitly mapped legacy pages a lone Yesterday button has no visible state.
  // Never silently accept an unmarked auto-detected button or a conflicting date.
  if(manual&&!post.scope&&!post.shown.length&&await root.locator(q).count()===1){
   const only=await root.locator(q).evaluate(e=>!(e.hasAttribute('aria-pressed')||e.hasAttribute('aria-selected')||e.hasAttribute('aria-checked'))&&
    ![...e.parentElement.children].some(x=>x!==e&&/^(今天|今年)$/.test(x.innerText?.trim())))
   if(only)return
  }
  stop('点击“'+quick+'”后未确认选中状态，请检查时间选择栏')
 }
 let opened=false
 const visible=async q=>q&&await root.locator(q).count()===1&&await root.locator(q).isVisible()
 const manual=selectors.start||selectors.end
 if(selectors.dateOpen&&!(await visible(selectors.start)&&await visible(selectors.end))){
  await act(selectors.dateOpen,'日历入口');opened=true;initial=await scan()
 }
 const inputPaths=manual?[...new Set([selectors.start,selectors.end].filter(Boolean))]:initial.inputs.map(x=>x.path)
 if(inputPaths.length>2)stop('检测到多个候选日期输入框，请指定正确的起止时间')
 const findDates=v=>[...String(v).matchAll(/(?:^|[^\d])(\d{4})[-./年](\d{1,2})[-./月](\d{1,2})(?!\d)/g)].map(m=>[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-'))
 const checkInputs=async paths=>{
  for(const q of paths){
   if(!await visible(q))return false
   const ds=findDates(await root.locator(q).inputValue())
   if(!ds.length||ds.some(v=>v!==date))return false
  }
  return !!paths.length
 }
 if(inputPaths.length&&await visible(inputPaths[0])&&(!inputPaths[1]||await visible(inputPaths[1]))){
  const meta=[]
  for(const q of inputPaths){
   const l=await unique(q,'日期输入框')
   const m=await l.evaluate(x=>{
    const forbidden=x.tagName!=='INPUT'||!['date','text','datetime-local'].includes(x.type)||x.disabled||x.closest('[contenteditable=true]')||
      [x.parentElement,x.parentElement?.parentElement].some(p=>p&&/会话时间/.test(p.innerText)&&!p.innerText.includes('时间选择'))
    return {forbidden:!!forbidden,type:x.type,ro:x.readOnly,value:x.value,placeholder:x.placeholder}
   })
   if(m.forbidden)stop('目标不是可用的时间选择输入框')
   meta.push(m)
  }
  if(meta.every(x=>!x.ro)){
   for(const [i,q] of inputPaths.entries()){
    await gate()
    const m=meta[i],l=root.locator(q),end=i===1
    let value=date
    if(m.type==='datetime-local')value+=end?'T23:59:59':'T00:00:00'
    else if(m.type==='text'){
     const fmt=m.value||m.placeholder||''
     if(/\d{4}\/|yyyy\//i.test(fmt))value=date.replaceAll('-','/')
     else if(/\d{4}年|yyyy年/i.test(fmt))value=date.replace('-','年').replace('-','月')+'日'
     else if(/\d{4}\.|yyyy\./i.test(fmt))value=date.replaceAll('-','.')
     const timed=/\d\d?:\d\d|HH:mm/i.test(fmt)
     if(inputPaths.length===1&&(findDates(m.value).length===2||/至|~|范围/.test(m.placeholder))){
      const join=fmt.includes('至')?' 至 ':fmt.includes('~')?' ~ ':' - '
      value=value+(timed?' 00:00:00':'')+join+value+(timed?' 23:59:59':'')
     }else if(timed)value+=end?' 23:59:59':' 00:00:00'
    }
    try{await l.fill(value,{timeout:3000});await l.press('Tab',{timeout:3000})}
    catch{stop('无法填写日期，请重新选取日期输入框或日历图标')}
   }
   await wait()
   if(!await checkInputs(inputPaths))stop('输入日期没有保留为 '+date)
   await query()
   if(!await checkInputs(inputPaths)&&!accepts(await scan()))stop('查询后日期发生变化')
   return
  }
 }
 if(!opened&&!initial.popup){
  const trigger=selectors.dateOpen||initial.icon||inputPaths[0]
  if(!trigger)stop('未找到“时间选择”的日历入口，请在设置中指定该栏的日历图标')
  await act(trigger,'日历入口')
 }
 let state=await scan()
 for(let i=0;i<5&&!state.popup&&!state.ambiguous;i++){await wait(150);state=await scan()}
 if(!state.popup)stop(state.ambiguous?'存在多个日历，请保留一个时间选择面板':'没有识别到日期面板，请检查日历图标或标定起止输入框')
 const seen=new Set()
 while(!state.choice){
  if(!state.nav||!state.month||seen.size>=150)stop('日历中未能定位 '+date+'，请检查日期可选范围')
  if(seen.has(state.month))stop('日历切换月份没有生效')
  seen.add(state.month)
  await act(state.nav,'切换月份')
  state=await scan()
  for(let i=0;i<4&&!state.choice&&(!state.month||seen.has(state.month));i++){await wait(140);state=await scan()}
 }
 const isRange=state.range
 await act(state.choice,'目标日期')
 state=await scan()
 if(isRange&&state.popup){
  if(!state.choice)stop('日期范围的结束日不可选')
  await act(state.choice,'目标日期')
  state=await scan()
 }
 if(state.popup&&state.confirm){
  await act(state.confirm,'日期确认')
  state=await scan()
 }
 if(state.popup&&!chosen(state)&&!accepts(state))stop('未能确认日历已选中 '+date)
 await query()
 state=await scan()
 for(let i=0;i<4&&!accepts(state)&&!chosen(state);i++){await wait(120);state=await scan()}
 if(state.active.some(k=>k!==quick))stop('日历操作后仍选中无关的快捷日期')
 if(accepts(state)||(!state.shown.length&&state.popup&&chosen(state)))return
 if(manual&&await checkInputs(inputPaths))return
 stop('无法从时间选择栏或输入框核对 '+date+'，请确认历史日期设置')
}
