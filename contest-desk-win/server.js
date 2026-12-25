'use strict'
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process')
const crypto=require('node:crypto'),{DatabaseSync}=require('node:sqlite')
const Collector=require('./collector.js'),Feishu=require('./feishu.js'),Analyzer=require('./analyzer.js')
const {headers,MAIN,today,offset,bj,isDate,hash,Engine,nextDates}=require('./engine.js')
const env=process.env,home=env.CONTEST_DATA,exe=env.CONTEST_EXE,test=process.argv.includes('--test')
fs.mkdirSync(home,{recursive:true})
const sql=new DatabaseSync(path.join(home,'desk.sqlite'))
sql.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT NOT NULL,ts INTEGER)')
const read=sql.prepare('SELECT v FROM kv WHERE k=?'),save=sql.prepare('INSERT OR REPLACE INTO kv(k,v,ts) VALUES(?,?,?)')
const db={get:(k,d)=>{let r=read.get(k);return r?JSON.parse(r.v):d},set:(k,v)=>save.run(k,JSON.stringify(v),Date.now())}
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),fail=m=>{throw Error(m)}
function secret(encoded,seal){
 const p=cp.spawnSync(exe,[seal?'--seal':'--unseal'],{input:seal?Buffer.from(encoded).toString('base64'):encoded,encoding:'utf8',windowsHide:true})
 if(p.status!==0||!p.stdout.trim())fail('Windows 无法读取本机设置，请切换回原 Windows 用户')
 return seal?p.stdout.trim():Buffer.from(p.stdout.trim(),'base64').toString()
}
const defaults={url:'',browser:'msedge',allowedHosts:'',selectors:{},delay:900,feishuUrl:'',appId:'',appSecret:'',folderToken:'',mainSheet:'',mapping:{},model:'',aiUrl:'https://api.openai.com/v1',apiKey:'',time:'01:00',startup:false,auto:false,sendImages:false,aiConsent:false,upload:false,keepFiles:true,archiveDir:path.join(home,'资料'),days:90,retries:2}
const settings=db.get('settings','')
let cfg={...defaults,...(settings?JSON.parse(secret(settings,false)):{})}
let salt=db.get('salt',null);if(!salt){salt=crypto.randomBytes(32).toString('hex');db.set('salt',salt)}
function protectID(id){return crypto.createHmac('sha256',salt).update(id).digest('hex')}
function config(){return {...cfg,profileDir:path.join(home,'browser-'+cfg.browser)}}
function mask(c){const {appSecret,apiKey,...other}=c;return {...other,hasSecret:!!appSecret,hasKey:!!apiKey}}
function autostart(enabled){
 const key='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
 const reg=path.join(env.SystemRoot,'System32','reg.exe')
 const args=enabled?['add',key,'/v','ContestDesk','/t','REG_SZ','/d','"'+exe+'" --auto','/f']:['delete',key,'/v','ContestDesk','/f']
 const r=cp.spawnSync(reg,args,{windowsHide:true});if(r.status!==0&&enabled)fail('当前用户不允许设置开机启动')
}
function verifyConfig(c){
 if(!c.url||!/^https:\/\//.test(c.url))fail('请粘贴芝麻私域助手会话记录页的 HTTPS 网址')
 for(const k of ['yesterday','staff','customers','rows','chat'])if(!c.selectors[k])fail('请先在芝麻页面标定员工、昨天、客户标签、客户行和聊天区')
 if(!c.feishuUrl||!c.appId||!c.appSecret)fail('请先填写飞书电子表格和应用凭据')
 if(!c.aiConsent||!c.model||!c.aiUrl)fail('请先填写模型信息并确认可处理的资料范围')
 if(c.upload&&!c.folderToken)fail('请填写飞书原件保存目录链接')
}
function persist(p){
 const c={...cfg}
 for(const k of Object.keys(defaults)){
  if(!Object.hasOwn(p,k))continue
  let v=p[k]
  if(typeof defaults[k]==='boolean')v=v===true
  if(typeof defaults[k]==='string')v=String(v).trim()
  if(typeof defaults[k]==='number')v=Number(v)
  if((k==='mapping'||k==='selectors')&&(!v||Array.isArray(v)||typeof v!=='object'||Object.values(v).some(x=>typeof x!=='string')))fail('列名或页面定位设置格式错误')
  if((k==='appSecret'||k==='apiKey')&&!v)continue
  c[k]=v
 }
 if(p.clearKey)c.apiKey=''
 if(p.clearSecret)c.appSecret=''
 if(c.aiUrl!==cfg.aiUrl&&!p.apiKey&&cfg.apiKey)fail('更换服务地址时请重新填写密钥，或勾选清除旧密钥')
 if(c.appId!==cfg.appId&&cfg.appSecret&&!p.appSecret)fail('更换飞书应用时请重新输入对应的密钥')
 if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(c.time))fail('请选择运行时间')
 if(!['msedge','chrome'].includes(c.browser))fail('请选择 Edge 或 Chrome')
 for(const [k,min,max] of [['days',1,3650],['delay',450,12000],['retries',0,5]])if(!Number.isInteger(c[k])||c[k]<min||c[k]>max)fail('检查保留天数、等待时间或重试次数')
 if(c.keepFiles&&(!path.isAbsolute(c.archiveDir)||c.archiveDir.startsWith('\\\\')))fail('归档目录应为本机绝对路径')
 if(c.auto)verifyConfig(c)
 if(c.startup!==cfg.startup||c.startup)autostart(c.startup)
 if(c.auto&&(!cfg.auto||c.feishuUrl!==cfg.feishuUrl))db.set('start',offset(today(),-1))
 db.set('settings',secret(JSON.stringify(c),true));cfg=c
 return mask(cfg)
}
const emptyStats=()=>({seen:0,finished:0,added:0,updated:0,duplicate:0,review:0,failed:0,skipped:0})
let run={active:false,phase:'等待任务',paused:false,stop:false,date:'',...emptyStats()},logs=[],preview=null,browser,lock=false,current=null
function clean(m){
 let s=String(m?.message||m||'错误').split('\n')[0]
 if(/locator|page\.|browserType|Timeout|Target page|strict mode/i.test(s))return '无法定位页面或登录已过期，请重新登录并检查标定、延迟和空列表提示'
 for(const k of [cfg.appSecret,cfg.apiKey,cfg.appId])if(k)s=s.replaceAll(k,'***')
 return s.replace(/https?:\/\/[^\s]+/gi,'[地址]').replace(/1[3-9]\d{9}/g,'[号码]').slice(0,180)
}
function log(v){logs.push(bj().slice(11)+'  '+clean(v));logs=logs.slice(-140)}
function notify(v){log(v);console.log('NOTICE '+clean(v))}
const gate=async()=>{while(run.paused&&!run.stop)await sleep(250);if(run.stop)fail('任务已手动停止')}
async function close(){if(browser){await browser.close();browser=null}}
function session(){if(!browser)browser=new Collector(config(),log,gate);return browser}
const until=d=>new Date(d+'T'+cfg.time+':00+08:00').getTime()
function status(){
 const next=until(today())>Date.now()?today():offset(today(),1)
 return {run,logs,preview,reports:db.get('reports',[]).slice(0,40),auto:cfg.auto,time:cfg.time,next:cfg.auto?next+' '+cfg.time:'定时未开启',yesterday:offset(today(),-1),pending:db.get('queue',[]),busy:lock}
}
async function retry(fn,label){
 for(let i=0;;i++){
  await gate()
  try{return await fn()}catch(e){
   if(i>=cfg.retries||run.stop||!/网络|超时|频率|HTTP (429|5\d\d)|请求未完成|失败或超时/.test(String(e.message)))throw e
   log(label+'等待重试 '+(i+1));await sleep(1500*2**i)
  }
 }
}
function saveReport(outcome){
 const v={...run,active:false,paused:false,phase:outcome,stamp:bj().replace('T',' ')}
 db.set('reports',[v,...db.get('reports',[])].slice(0,365))
}
const scheduledKey=d=>'done|'+hash(cfg.feishuUrl.split('?')[0]+'|'+cfg.mainSheet+'|'+cfg.url.split('?')[0])+d
async function execute(date,kind){
 const previewOnly=kind==='preview',dry=kind==='scan',small=previewOnly||dry||kind==='single'
 run={active:true,paused:false,stop:false,date,phase:dry?'只读检查':previewOnly?'分析预览':small?'单客写入':'采集中',...emptyStats()}
 preview=null
 const c=config(),f=new Feishu(c,log),ai=new Analyzer(c,log),engine=new Engine(c,db,f,log)
 const write=!dry&&!previewOnly
 let outcome='未完成',ok=false
 try{
   log('目标咨询日 '+date)
   if(write){verifyConfig(c);await engine.init()}
   if(previewOnly&&!c.aiConsent)fail('请先确认 AI 处理授权')
   await close()
   const b=session()
   log('正使用专用浏览器加载记录')
   const unique=new Set()
   for await(const rec of b.scan(date,small?1:0)){
    await gate()
    const customer=protectID(rec.id),ref=protectID(customer+'|'+date+'|'+hash(rec.text)+'|'+rec.files.map(x=>hash(x.buffer)).join(','))
    const doneKey='ok|'+hash([ref,c.sendImages,c.upload,c.folderToken,c.keepFiles,c.archiveDir].join('|'))
    if(unique.has(ref))continue
    unique.add(ref)
    run.seen++
    log('第 '+run.seen+' 条会话，文字 '+rec.text.length+' 字，附件 '+rec.files.length+' 个')
    if(dry){
      preview={summary:'只读检测成功。首条会话 '+rec.text.length+' 字，识别附件 '+rec.files.length+' 个。未发送给 AI 或飞书。',warnings:rec.warnings,records:[]}
      run.finished++;continue
    }
    if(!small&&engine.get(doneKey,false)){run.skipped++;run.finished++;continue}
    try{
     const cacheKey='ai|'+hash([ref,c.aiUrl,c.model,c.sendImages].join('|'))
     let answer=engine.get(cacheKey,null)
     if(!answer){answer=await retry(()=>ai.analyze(rec),'模型分析');if(!answer.warnings.some(x=>!/未找到客户ID/.test(x)))engine.put(cacheKey,answer)}
     if(previewOnly){preview={summary:'预览共提取 '+answer.records.length+' 场比赛，尚未写入。',...answer};run.finished++;continue}
     for(const r of answer.records){
       await gate()
       const type=await engine.sync(r,rec.files,date,customer,ref)
       run[type]++;log(({added:'已新增并回读',updated:'已补充原记录',duplicate:'同场比赛已合并',review:'信息不确定，已登记待核实'})[type])
     }
     const warnings=answer.warnings.filter(s=>!/未找到客户ID/.test(s)||answer.records.length)
     if(warnings.length){
      log(warnings.join('，'))
      if(await engine.review(date,ref,warnings.join('，'),answer.records[0]))run.review++
     }
     if(answer.records.length)await engine.refresh()
     if(warnings.some(x=>/下载失败|无法解析|未确认|非链接|聊天内容为空|未授权域名|超时/.test(x))){run.failed++;log('资料未读完整，保留重试任务')}
     else {engine.put(doneKey,true);run.finished++}
    }catch(e){
      if(run.stop)throw e
      run.failed++;log('此条失败，进度已保留。'+clean(e))
      if(run.failed>=3&&!run.finished)fail('连续三条未处理成功，请检查连接与权限')
    }
   }
   if(!run.seen&&small)fail('没有读到客户，请检查日期和页面定位')
   if(write)await engine.refresh()
   await gate()
   ok=run.failed===0;outcome=ok?(small?'单客检查完成':'已完成'):'部分失败'
   if(ok&&!small)db.set(scheduledKey(date),true)
 }catch(e){outcome=run.stop?'已停止':'未完成';log(clean(e));if(!run.stop)run.failed++}
 finally{
   await close()
   run.phase=outcome;run.active=false;run.paused=false
   if(write)saveReport(outcome)
   notify(date+' '+outcome+'，读取 '+run.seen+' 条，新增 '+run.added+' 场，失败 '+run.failed+' 条')
 }
 return ok
}

let shuttingDown=false
function addDates(dates){
 const items=db.get('queue',[])
 for(let date of dates)if(!items.some(t=>t.date===date))items.push({date,attempt:0,after:0})
 db.set('queue',items)
}
function tick(){
 if(test||shuttingDown||lock||current||run.active)return
 if(browser?.p?.isClosed())browser=null
 if(browser)return
 try{
 if(cfg.auto){
   const d=today(),start=db.get('start',offset(d,-1))
   let dates=nextDates(start,d,cfg.time,bj().slice(11))
   addDates(dates.filter(x=>!db.get(scheduledKey(x),false)))
   if(dates.length)db.set('start',offset(dates.at(-1),1))
 }
 const list=db.get('queue',[])
 const task=list.find(q=>q.after<=Date.now()&&q.attempt<=cfg.retries&&(q.manual||cfg.auto))
 if(!task)return
 current=execute(task.date,'all').then(ok=>{
    const q=db.get('queue',[]).filter(t=>t.date!==task.date)
    if(!ok&&!run.stop){
      task.attempt++;task.after=Date.now()+Math.min(60,5*2**task.attempt)*60000
      q.push(task)
      if(task.attempt>cfg.retries)log('已到重试上限，修复后请点重试失败日期')
    }
    db.set('queue',q)
 }).catch(e=>log(clean(e))).finally(()=>{current=null;setTimeout(tick,900)})
 }catch(e){log(clean(e))}
}
async function command(p){
 const op=p.op
 if(op==='status')return status()
 if(op==='settings')return {cfg:mask(cfg),headers:headers[MAIN]}
 if(op==='pause'||op==='resume'||op==='stop'){
   if(op==='stop'){run.stop=true;db.set('queue',[]);if(browser&&run.active)await close()}
   run.paused=op==='pause';return '指令已接收'
 }
 if(lock||run.active||current)fail('已有任务运行，请等待完成或先停止')
 lock=true
 try{
   run.stop=false;run.paused=false
   switch(op){
    case 'save':
     if(browser&&(p.data.url!==cfg.url||p.data.browser!==cfg.browser))await close()
     const result=persist(p.data)
     if(browser){browser.c=config();browser.s=cfg.selectors}
     return result
    case 'open':
     if(!cfg.url)fail('请先粘贴芝麻会话记录页网址')
     await session().open();return '请在专用窗口登录，切换到会话记录的按员工视图'
    case 'close':await close();return '标定窗口已关闭，可运行后台任务'
    case 'pick':{
     if(!browser)fail('请先打开专用浏览器')
     if(!['staff','customers','yesterday','rows','chat','empty','start','end','more','next','query','dateOpen','calendar'].includes(p.key))fail('未知标定项')
     const selector=await browser.pick(p.key)
     const selectors={...cfg.selectors,[p.key]:selector}
     persist({selectors});browser.s=selectors
     return selector
    }
    case 'probe':return await new Feishu(config(),log).probe()
    case 'init':await new Feishu(config(),log).init(headers);return '四张工作表及首行字段已准备好，原有其他工作表保留'
    case 'model':return await new Analyzer(config(),log).probe()
    case 'scan':case 'preview':case 'single':
      if(op==='single')verifyConfig(cfg)
      current=execute(offset(today(),-1),op).finally(()=>current=null)
      return '已开始单客任务'
    case 'refresh':{
       const eng=new Engine(config(),db,new Feishu(config(),log),log)
       await eng.init();await eng.refresh();return '已重新计算截止日期及咨询排名'
    }
    case 'all':case 'retry':{
      verifyConfig(cfg);await close()
      let dates=[]
      if(op==='retry'){
        dates=db.get('queue',[]).map(o=>o.date)
        if(!dates.length)dates=[...new Set(db.get('reports',[]).filter(r=>r.failed>0&&!db.get(scheduledKey(r.date),false)).map(r=>r.date))].slice(0,31)
        if(!dates.length)fail('没有待重试的任务')
      }else{
        let a=p.from||offset(today(),-1),b=p.to||a
        if(!isDate(a)||!isDate(b)||a>b||b>=today()||offset(a,30)<b)fail('请选昨天或更早的日期，每批最多 31 天')
        for(let d=a;d<=b;d=offset(d,1))dates.push(d)
      }
      db.set('queue',[...dates.map(date=>({date,attempt:0,after:0,manual:true})),...db.get('queue',[]).filter(t=>!dates.includes(t.date))])
      setTimeout(tick,30);return '已排入 '+dates.length+' 天的任务'
    }
    case 'needs':return sql.prepare("SELECT v FROM kv WHERE k LIKE ? ORDER BY ts DESC LIMIT 200").all(new Engine(config(),db,null,log).scope+'request|%').map(r=>JSON.parse(r.v))
    default:fail('未知操作')
   }
 }finally{lock=false}
}
const key=crypto.randomBytes(32).toString('hex')
let host
const server=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
 const send=(code,obj)=>{res.writeHead(code,{'content-type':'application/json;charset=utf-8'});res.end(JSON.stringify(obj))}
 if(req.headers.host!==host)return send(403,{error:'无权访问'})
 if(req.method==='GET'&&['/','/ui.js'].includes(req.url)){
  const js=req.url!=='/'
  res.writeHead(200,{'content-type':js?'text/javascript;charset=utf-8':'text/html;charset=utf-8'})
  return res.end(fs.readFileSync(js?'ui.js':'index.html'))
 }
 if(req.url!=='/api'||req.method!=='POST'||req.headers['x-desk']!==key||req.headers.origin!=='http://'+host)return send(403,{error:'请从桌面图标重新打开工作台'})
 try{
   let raw='';req.setEncoding('utf8')
   for await(const chunk of req){raw+=chunk;if(raw.length>120000)fail('请求过长')}
   send(200,{value:await command(JSON.parse(raw))})
 }catch(e){log(clean(e));send(400,{error:clean(e)})}
})
server.on('error',e=>{console.error(clean(e));process.exit(2)})
server.listen(0,'127.0.0.1',async()=>{
 host='127.0.0.1:'+server.address().port
 const origin='http://'+host
 if(test){
  try{
   const assert=require('node:assert/strict')
   assert.equal(secret(secret('本地凭据测试',true),false),'本地凭据测试')
   assert.equal((await fetch(origin+'/api',{method:'POST'})).status,403)
   const api=async p=>(await (await fetch(origin+'/api',{method:'POST',headers:{origin,'x-desk':key},body:JSON.stringify(p)})).json())
   assert.equal((await api({op:'settings'})).value.cfg.time,'01:00')
   assert.equal((await api({op:'status'})).value.run.active,false)
   const ui=await (await fetch(origin)).text()
   assert.ok(ui.includes('比赛文件智能采集助手'))
   const {chromium}=require('playwright-core')
   const ctx=await chromium.launch({channel:'msedge',headless:true})
   const p=await ctx.newPage(),err=[]
   p.on('pageerror',e=>err.push(e.message))
   await p.goto(origin+'/#'+key)
   await p.waitForFunction(()=>document.getElementById('time')?.value==='01:00',undefined,{timeout:12000})
   await p.locator('#nav-setup').click();await p.locator('#url').fill('https://example.invalid/')
   await p.locator('#save').click()
   await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('保存'),undefined,{timeout:7000})
   assert.equal((await api({op:'settings'})).value.cfg.url,'https://example.invalid/')
   assert.deepEqual(err,[])
   await ctx.close()
   console.log('PASS desktop, encrypted settings, authenticated loopback, Edge UI and save')
   process.exit(0)
  }catch(e){console.error(e.stack);process.exit(2)}
 }
 log('本机工作台已启动，关闭工作台窗口后仍可在托盘运行')
 console.log('READY '+origin+'/#'+key)
 sql.prepare("DELETE FROM kv WHERE ts < ? AND (k LIKE '%ai|%' OR k LIKE '%request|%' OR k LIKE '%ok|%')").run(Date.now()-864e5*cfg.days)
 setInterval(tick,30000);setTimeout(tick,1600)
})
if(!test){
 process.stdin.resume()
 process.stdin.on('end',async()=>{shuttingDown=true;run.stop=true;await close();sql.close();process.exit(0)})
}
