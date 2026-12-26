'use strict'
const $=id=>document.getElementById(id)
const key=location.hash.slice(1)||sessionStorage.getItem('desk')
if(key){sessionStorage.setItem('desk',key);history.replaceState(null,'','/')}
let state={},cfg={},headers=[],choice='today',timer,working=false
const options=['baidu','browser','url','archiveDir','aiConsent','sendImages','aiUrl','apiKey','model','clearKey','delay','historyWait','allowedHosts','retries','days']
const cloud=['feishuUrl','folderToken','appId','appSecret','mainSheet']
const pickNames={staff:'左边员工行',customers:'“客户”标签',rows:'中间客户行',chat:'右边聊天区',yesterday:'昨天'}
function message(s,err=false){
 clearTimeout(timer)
 const d=document.querySelector('dialog[open]')
 const target=d?d.querySelector('.result'):$('toast')
 target.textContent=s
 if(d)target.style.color=err?'#9f442b':'#176342'
 else{target.style.background=err?'#9e452e':'#163963';timer=setTimeout(()=>target.textContent='',err?13000:5000)}
}
async function api(op,args={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Desk':key},body:JSON.stringify({op,...args})})
 const data=await r.json()
 if(!r.ok||data.error)throw Error(data.error||'本机服务中断')
 return data.value
}
function fields(ids){return Object.fromEntries(ids.map(k=>[k,$(k).type==='checkbox'?$(k).checked:$(k).value.trim()]))}
let driveRevision=0,accountFlow=null
function identityStatus(v){
 const s=v.personal||{}
 $('driveMode').textContent=s.enabled?(s.expired?'本人授权已过期，请重新授权':s.renew?'本人上传已启用 · 已在本机加密记住':'本人上传已启用 · 仅在本次运行的授权有效期内生效'):'当前由应用上传原件'
 $('userDriveOff').hidden=!s.enabled
 $('pendingTip').textContent=s.enabled&&!s.expired?'本人授权已启用，点下方按钮补传，无需重读聊天。':'应用无法上传时，可在飞书设置里点“用我的飞书账号上传”。测试通过后回到这里补传，无需重读聊天。'
}
function endGrant(cancel=true){
 const a=accountFlow
 accountFlow=null
 clearTimeout(a?.timer)
 $('grantPanel').hidden=true
 $('grantOptions').hidden=false
 $('grantLink').removeAttribute('href')
 $('grantCode').textContent=''
 for(const k of ['bind','localOnly','checkDrive'])$(k).disabled=false
 if(cancel&&a)api('userDriveCancel',{nonce:a.nonce}).catch(()=>{})
}
function grantMessage(msg,ok=false){
 const area=$('driveReport')
 area.className=ok?'hint':'note';area.hidden=false
 area.textContent=msg
 area.scrollIntoView({block:'nearest'})
}
async function pollPersonal(a){
 if(a!==accountFlow)return
 try{
  const r=await api('userDrivePoll',{nonce:a.nonce})
  if(a!==accountFlow)return
  if(r.pending){a.timer=setTimeout(()=>pollPersonal(a),r.wait+120);return}
  endGrant(false)
  $('driveRemember').checked=false
  grantMessage([r.message,r.code&&'错误码 '+r.code,r.logId&&'飞书日志号　'+r.logId].filter(Boolean).join('\n'),r.ok)
  refresh().catch(()=>{})
 }catch(e){
  if(a!==accountFlow)return
  endGrant()
  grantMessage(e.message)
 }
}
async function beginPersonal(){
 clearDriveReport()
 const revision=driveRevision,panel=$('cloudPanel')
 panel.querySelector('.result').textContent=''
 if(!cfg.cloud||!cfg.hasSecret)return grantMessage('请先填写飞书设置并点“连接并启用上传”。')
 if(cloud.some(k=>$(k).value.trim()!==String(cfg[k]??'')))return grantMessage('设置尚未保存。请先连接并保存，或关闭设置重新打开，用原来的目录授权。')
 let popup=null,flow=null
 try{popup=window.open('about:blank','_blank');if(popup)popup.opener=null}catch{}
 grantMessage('正在连接飞书授权页…',true)
 try{
  flow=await api('userDriveStart',{remember:$('driveRemember').checked})
  if(revision!==driveRevision||!panel.open){
   popup?.close();await api('userDriveCancel',{nonce:flow.nonce});return
  }
  const u=new URL(flow.url)
  if(u.origin!=='https://accounts.feishu.cn'||u.username||u.password||u.pathname!=='/oauth/v1/device/verify')throw Error('未通过飞书地址检查，请重新授权。')
  const a=accountFlow={nonce:flow.nonce}
  $('driveReport').hidden=true
  $('grantCode').textContent=flow.code
  $('grantLink').href=u.href
  $('grantPanel').hidden=false
  $('grantOptions').hidden=true
  for(const k of ['bind','localOnly','checkDrive'])$(k).disabled=true
  $('grantPanel').scrollIntoView({block:'nearest'})
  a.timer=setTimeout(()=>pollPersonal(a),flow.wait+120)
  try{if(popup&&!popup.closed)popup.location.replace(u.href)}catch{}
 }catch(e){
  try{popup?.close()}catch{}
  if(flow)api('userDriveCancel',{nonce:flow.nonce}).catch(()=>{})
  if(revision===driveRevision&&panel.open){endGrant();grantMessage(e.message)}
 }
}
function clearDriveReport(){
 if(accountFlow)endGrant()
 driveRevision++
 const area=$('driveReport')
 area.textContent=''
 area.hidden=true
}
async function checkDrive(){
 const revision=++driveRevision,area=$('driveReport'),panel=$('cloudPanel')
 const data=fields(['appId','appSecret','folderToken'])
 panel.querySelector('.result').textContent=''
 area.className='hint'
 area.textContent='正在测试飞书文件夹的上传权限…'
 area.hidden=false
 let r
 try{r=await api('checkDrive',{data})}
 catch(e){r={ok:false,message:e.message}}
 if(revision!==driveRevision||!panel.open)return
 if(Object.keys(data).some(k=>$(k).value.trim()!==data[k])){clearDriveReport();return}
 area.className=r.ok?'hint':'note'
 area.textContent=[
  r.ok?'测试文件已上传':(r.code?'上传测试未通过（错误码 '+r.code+'）':'上传测试未完成'),
  [r.personal&&'本人授权',r.bot&&'应用　'+r.bot,r.folder&&'文件夹　'+r.folder].filter(Boolean).join('　·　'),
  r.message,r.logId&&'飞书日志号　'+r.logId,
  r.ok&&r.changed&&'请点“连接并启用上传”保存改动。'
 ].filter(Boolean).join('\n')
}
async function loadSettings(){
 clearDriveReport()
 $('driveRemember').checked=false
 const ret=await api('settings')
 cfg=ret.cfg;headers=ret.headers
 for(const k of [...options,...cloud,'time','startup','auto','scheduleToday']){
    if($(k).type==='checkbox')$(k).checked=!!cfg[k]
    else $(k).value=cfg[k]??''
 }
 $('appSecret').placeholder=cfg.hasSecret?'已保存，留空不变':'只填写在本机'
 $('apiKey').placeholder=cfg.hasKey?'已保存，留空不变':'使用在线模型时填写'
 $('mapping').replaceChildren()
 for(const [i,h] of headers.entries()){
  const l=document.createElement('label'),v=document.createElement('input')
  v.id='col'+i;v.placeholder=h;v.value=cfg.mapping[h]||''
  l.textContent=h;l.append(v);$('mapping').append(l)
 }
}
function select(which){
 choice=which
 for(const b of document.querySelectorAll('[data-date]')){b.classList.toggle('sel',b.dataset.date===choice);b.setAttribute('aria-pressed',b.dataset.date===choice)}
 $('dates').hidden=choice!=='custom'
 if(which!=='custom')$('from').value=$('to').value=state[which]
 const a=$('from').value,b=$('to').value
 $('selectedDate').textContent=(a===b?a:a+' 至 '+b)+'　·　只看所选日期客户发来的消息和附件，按北京时间计算'
}
function draw(v){
 const changed=v.today!==state.today
 state=v
 identityStatus(v)
 const r=v.run
 if(changed){$('from').max=$('to').max=v.today;select(choice)}
 $('scheduleText').textContent=v.auto?'每日 '+v.time:'每日定时'
 $('destination').textContent=v.cloud?(v.pendingFiles?'表格已连接 · 有原件待补传':'已连接飞书表格 · 原件上传结果见进度'):'仅存本机 · 连接飞书后才能上传'
 $('searchRule').textContent=v.baidu?'截图只作线索。试读和收集都会用比赛关键词搜百度，找到并核实官方原件才登记。':'百度检索已关闭，只收文件，跳过图片。可在设置中开启。'
 $('pendingBox').hidden=!v.pendingFiles
 $('pendingText').textContent='有 '+(v.pendingFiles||0)+' 份原件待补传，已保存在本机。'
 $('retryFiles').disabled=r.active||v.busy||working
 $('dayHint').hidden=!r.dayHint
 $('dayHint').textContent=r.dayHint||''
 $('setupCloud').textContent=v.cloud?'飞书设置':'连接飞书'
 $('state').textContent=(r.mode?r.mode+' · ':'')+(r.paused?'已暂停':r.phase)
 $('seen').textContent=r.seen;$('added').textContent=r.added;$('nothing').textContent=r.noFile
 $('same').textContent=r.duplicate+r.skipped
 $('materialInfo').hidden=!!r.quick||!r.date
 $('materialInfo').textContent=(r.employee||(r.active?'正在识别员工':'未确认员工'))+'　·　'+(r.selected||r.trial?'只看当前对话，不切换客户':'已尝试 '+(r.tried||0)+' 位客户')+'　·　发现图片 '+(r.pictures||0)+' 处　·　取得附件 '+(r.materials||0)+' 份　·　核实比赛材料 '+(r.accepted||0)+' 份　·　'+(r.trial?'试读，未上传':r.destination==='飞书'?'飞书接收 '+(r.uploaded||0)+' 份':'仅存本机')+(r.baiduQueries?'　·　百度检索 '+r.baiduQueries+' 次，核实原件 '+r.baiduFiles+' 份':'')+(r.pendingFiles?'　·　材料待核实 '+r.pendingFiles+' 位':'')+(r.unconfirmed?'　·　聊天未核实 '+r.unconfirmed+' 位':'')
 $('customerStatus').hidden=r.trial||!r.progress?.length
 $('customerStatus').textContent=(r.progress||[]).join('\n')
 for(const el of document.querySelectorAll('[data-date],#from,#to'))el.disabled=r.active
 $('tryCurrent').disabled=$('switchCheck').disabled=r.active
 $('tryResult').hidden=!r.trial&&!(r.selected&&v.preview)
 $('selected').hidden=r.active
 $('selected').textContent=v.cloud?'收集当前客户并上传':'收集当前客户到本机'
 $('tryResult').textContent=r.selected&&v.preview?[v.preview.summary,...v.preview.records,...v.preview.warnings].filter(Boolean).join('\n\n'):!r.trial?'':r.active?'试读当前客户在 '+r.date+' 的聊天，等待消息和附件加载。请勿操作芝麻，本次不上传。':v.preview?[v.preview.summary,...v.preview.records,...v.preview.warnings.slice(0,5),v.preview.records.length?'要保存本次材料，请保持该客户打开，点“收集当前客户”。':''].filter(Boolean).join('\n'):'本次试读还没读到所选日期的消息或附件，请看下方原因。'

 $('switchReport').hidden=!r.quick
 $('switchReport').textContent=r.quick?(r.active?(r.employee?r.employee+' · ':'')+'正在上翻并核对 '+r.date+' 的消息，不下载附件…':(r.employee?r.employee+' · ':'')+r.date+' 试翻已确认 '+r.seen+' 位，未确认 '+r.unconfirmed+' 位。没有下载或上传文件。'+(r.failed?'请看下方跳过原因。':r.seen?'点“收集全部客户”开始批量任务。':'没有可核对的客户。')):''
 $('start').hidden=$('open').disabled=r.active
 $('pause').hidden=$('stop').hidden=!r.active
 $('pause').textContent=r.paused?'继续':'暂停'
 $('open').textContent=v.open&&!r.active?'回到芝麻':'打开芝麻'
 $('start').textContent=v.cloud?'收集全部客户并上传':'收集全部客户到本机'
 $('info').textContent=r.trial?(r.active?v.logs.at(-1)||'正在试读':'') :r.active?(r.date+'　'+(v.logs.at(-1)||'')):r.date?(r.date+'　补充 '+r.updated+' 场，待核实 '+r.review+' 场，材料待核实 '+(r.pendingFiles||0)+' 位，未完成 '+r.failed+' 条'):(v.open?'在芝麻点开一个客户，再点“收集当前客户”。':'首次使用请先点“打开芝麻”。')
 if(!r.active&&v.holdBatch&&v.pending.length)$('info').textContent+='　·　另有 '+v.pending.length+' 天批量任务暂缓，点“收集全部客户”可开始批量处理。'
 $('retry').hidden=r.active||r.quick||r.trial||r.selected||!(r.failed||v.pending.length)
 $('frameBox').hidden=!v.frameOffer||r.active
 $('frameSite').textContent=v.frameOffer?.host||''
 $('fix').hidden=r.active||!r.failed||!!v.frameOffer||/1061004|飞书/.test(r.lastError||'')
 const geometry=r.geometry&&(r.failed||r.unconfirmed||r.pendingFiles)?r.geometry:''
 $('geometryBox').hidden=!geometry
 if($('geometryValue').value!==geometry){
  $('geometryValue').hidden=true
  $('geometryValue').value=geometry
 }
 $('logs').textContent=v.logs.slice().reverse().join('\n')
 $('history').textContent=v.reports.slice(0,14).map(x=>x.stamp+'　'+(x.mode||(x.selected?'仅当前客户':'历史任务'))+'　聊天日 '+x.date+'　'+x.phase+'　已读 '+x.seen+'　新增 '+x.added+'　失败 '+x.failed).join('\n')||'暂无历史记录'
 if(r.failed&&!r.active){
  $('error').hidden=false
  $('error').textContent=r.lastError||'部分记录没有读全，请查看详细记录。'
 }else $('error').hidden=true
}
const refresh=async()=>draw(await api('status'))
function repair(){
 $('repair').hidden=false;$('repair').scrollIntoView({block:'center'})
}
async function go(b){
 if(working&&!['stop','pause'].includes(b.id))return
 if(b.dataset.dialog){
  const d=$(b.dataset.dialog);d.querySelector('.result').textContent='';d.showModal();return
 }
 if(b.hasAttribute('data-close')){b.closest('dialog').close();await loadSettings();return}
 if(b.dataset.date){select(b.dataset.date);return}
 b.disabled=true;working=true
 try{
  if(b.dataset.pick){
    $('correction').textContent='在芝麻页面单击'+pickNames[b.dataset.pick]+'，按 Esc 可取消。'
    await api('pick',{key:b.dataset.pick})
    $('correction').textContent='已记住'+pickNames[b.dataset.pick]+'，可重新开始收集。';return
  }
  switch(b.id){
   case 'trustPane':{
    const offer=state.frameOffer
    if(!offer||$('frameBox').hidden)break
    message(await api('confirmFrame',{nonce:offer.nonce}))
    break
   }
   case 'forgetFrames':message(await api('forgetFrames'));break
   case 'copyGeometry':{
    if($('geometryBox').hidden||!state.run?.geometry)break
    const text=state.run.geometry
    try{
     await navigator.clipboard.writeText(text)
     message('定位信息已复制。可粘贴给协助排查的人。')
    }catch{
     const el=$('geometryValue')
     if(text!==el.value)break
     el.hidden=false;el.focus();el.select()
     message('已选中定位信息。按 Ctrl+C 即可复制。')
    }
    break
   }
   case 'open':$('error').hidden=true;message('正在打开芝麻，请稍候…');message(await api('open'));break
   case 'selected':{
    if(!state.open)throw Error('先点“打开芝麻”，在中间选中要收集的客户')
    const from=$('from').value
    if(!from||from>state.today||from!==$('to').value)throw Error('收集当前客户时请选择一个聊天日期')
    $('error').hidden=true
    message(await api('selected',{from}));break
   }
   case 'tryCurrent':{
    if(!state.open)throw Error('请先点“打开芝麻”，在中间点开一位有比赛文件的客户')
    $('error').hidden=true
    const from=$('from').value
    if(!from||from>state.today)throw Error('请先选择要试读的日期')
    message(await api('preview',{from}));break
   }
   case 'switchCheck':{
    if(!state.open)throw Error('请先点击“打开芝麻”，点开一名有聊天的客户，再回来试翻')
    const from=$('from').value
    if(!from||from>state.today)throw Error('请先选好咨询日期')
    $('error').hidden=true
    message(await api('switchCheck',{from}));break
   }
   case 'start':{
    const from=$('from').value,to=$('to').value
    if(!from||!to||from>to||to>state.today||Date.parse(to)-Date.parse(from)>30*864e5)throw Error('请选择今天或更早的日期，每次最多 31 天')
    $('error').hidden=true
    message('正在识别员工、客户及聊天记录…')
    const done=await api('all',{from,to});$('repair').hidden=true;message(done);break
   }
   case 'pause':message(await api(state.run.paused?'resume':'pause'));break
   case 'stop':if(confirm('停止本次任务？已收集的文件会保留。'))message(await api('stop'));break
   case 'folder':message(await api('folder'));break
   case 'retry':message(await api('retry'));break
   case 'fix':case 'manualRepair':$('options').close();repair();break
   case 'save':case 'modelTest':{
     const data=fields(options)
     if(data.url!==cfg.url)data.selectors={}
     await api('save',{data})
     if(b.id==='modelTest'){message(await api('model'));break}
     $('options').close();message('设置已保存');break
   }
   case 'savePlan':await api('save',{data:fields(['auto','time','startup','scheduleToday'])});$('plan').close();message('定时设置已保存');break
   case 'retryFiles':{
    if(!state.pendingFiles)break
    if(!confirm('将已登记的待补传原件上传到飞书设置中当前保存的文件夹，并补上表格链接。继续吗？'))break
    message('正在核实记录和补传原件…')
    message(await api('retryFiles'))
    break
   }
   case 'userDriveStart':await beginPersonal();break
   case 'userDriveCancel':clearDriveReport();grantMessage('本次授权已取消。',true);break
   case 'userDriveOff':{
    if(!confirm('清除这台电脑上的本人上传授权并恢复应用上传？不会删除资料或更改飞书协作权限。'))break
    clearDriveReport()
    $('driveRemember').checked=false
    grantMessage(await api('userDriveOff'),true);break
   }
   case 'checkDrive':await checkDrive();break
   case 'bind':{
    const data=fields(cloud)
    data.mapping=Object.fromEntries(headers.map((h,i)=>[h,$('col'+i).value.trim()]).filter(x=>x[1]))
    message('正在连接飞书和准备四张工作表…')
    message(await api('bind',{data}));$('cloudPanel').close();message('飞书已连接，开始后只上传比赛文件');break
   }
   case 'localOnly':await api('save',{data:{cloud:false}});$('cloudPanel').close();message('已改为只保存在本机');break
   case 'clearPoints':await api('save',{data:{selectors:{}}});message('已清除，下次会重新识别');break
   case 'closeLogin':message(await api('close'));break
   case 'needs':{
     const arr=await api('needs')
     $('needList').textContent=arr.map(o=>[o.date,o.id,o.need,o.due].join(' · ')).join('\n')||'暂无委托摘要';break
   }
  }
 }catch(e){
   message(e.message,true)
   if(!document.querySelector('dialog[open]')){
    $('error').hidden=false;$('error').textContent=e.message
    if(/未识别到|无法定位|未找到员工|找不到员工/.test(e.message))repair()
   }
 }finally{b.disabled=false;working=false;if(!document.querySelector('dialog[open]')&&['save','savePlan','start','bind','localOnly','clearPoints'].includes(b.id))await loadSettings();refresh().catch(()=>{})}
}
async function boot(){
 $('cloudPanel').addEventListener('input',clearDriveReport)
 $('cloudPanel').addEventListener('close',clearDriveReport)
 for(const [k,v] of Object.entries(pickNames)){const b=document.createElement('button');b.dataset.pick=k;b.textContent=v;$('repairBtns').append(b)}
 await loadSettings();await refresh()
 $('from').onchange=()=>{$('to').value=$('from').value;select('custom')}
 $('to').onchange=()=>select('custom')
 for(const d of document.querySelectorAll('dialog'))d.addEventListener('cancel',()=>loadSettings().catch(()=>{}))
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(b)go(b).catch(e=>message(e.message,true))})
 setInterval(()=>refresh().catch(()=>{$('state').textContent='程序已停止，请重新打开'}),1600)
}
boot().catch(e=>message(e.message,true))
