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
const drive=new (require('./drive-session.js'))(db,secret)
const cloudClient=c=>drive.attach(c,new Feishu(c,log))
const defaults={cloud:false,baidu:true,edition:2,url:'',browser:'msedge',allowedHosts:'',selectors:{},delay:900,historyWait:8,feishuUrl:'',appId:'',appSecret:'',folderToken:'',mainSheet:'',mapping:{},model:'',aiUrl:'https://api.openai.com/v1',apiKey:'',time:'01:00',scheduleToday:false,startup:false,auto:false,sendImages:false,aiConsent:false,upload:false,keepFiles:true,archiveDir:path.join(home,'资料'),days:90,retries:2}
const settings=db.get('settings','')
let cfg={...defaults,...(settings?JSON.parse(secret(settings,false)):{})}
if(settings){const old=JSON.parse(secret(settings,false));if(!old.edition){cfg.cloud=!!(old.upload&&old.folderToken&&old.appId&&old.appSecret&&old.feishuUrl);cfg.auto=false;db.set('queue',db.get('queue',[]).map(q=>({...q,manual:false})));db.set('settings',secret(JSON.stringify(cfg),true))}}
let salt=db.get('salt',null);if(!salt){salt=crypto.randomBytes(32).toString('hex');db.set('salt',salt)}
function protectID(id){return crypto.createHmac('sha256',salt).update(id).digest('hex')}
function config(){return {...cfg,upload:cfg.cloud,keepFiles:true,filesOnly:true,simple:true,profileDir:path.join(home,'browser-'+cfg.browser)}}
function mask(c){const {appSecret,apiKey,...other}=c;return {...other,hasSecret:!!appSecret,hasKey:!!apiKey}}
function autostart(enabled){
 const key='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
 const reg=path.join(env.SystemRoot,'System32','reg.exe')
 const args=enabled?['add',key,'/v','ContestDesk','/t','REG_SZ','/d','"'+exe+'" --auto','/f']:['delete',key,'/v','ContestDesk','/f']
 const r=cp.spawnSync(reg,args,{windowsHide:true});if(r.status!==0&&enabled)fail('当前用户不允许设置开机启动')
}
const {expand}=require('./materials.js')
const {enrich}=require('./needs.js')
const {LocalAnalyzer,LocalBook,terminate}=require('./local.js')
const {PublicSearch,resolvePictures,mergePublic,isImage}=require('./public-search.js')
const startUrl='https://zmwk.cn/index/login'
function verifyConfig(c){
 if(!c.url||!/^https:\/\//.test(c.url))fail('先点“打开芝麻”，进入会话记录后再点开始')
 if(c.cloud&&(!c.feishuUrl||!c.appId||!c.appSecret||!c.folderToken))fail('飞书还差表格链接、文件夹链接或应用凭据，请在“连接飞书”中补齐')
 if(c.aiConsent&&(!c.model||!c.aiUrl))fail('请填写模型名称和地址，或取消在线分析以使用本机识别')
}
async function identify(soft=false,focused=false){
 if(!browser||!browser.ctx)return false
 const info=await browser.connect(soft)
 if(soft&&info.missing?.length){
  if(focused){
   // An open conversation requires a customer row. Its content and ownership
   // are rechecked by readCurrent; the batch-only controls need not be ready.
   if(!info.selectors?.rows||info.missing.includes('中间客户'))fail('没有找到客户行，请在芝麻的“按员工”页面点开一位客户')
   browser.c={...config(),url:info.url,selectors:info.selectors}
   browser.s=info.selectors
   browser.live=true
   log('已找到客户列表，正在从当前打开的对话查找消息')
  }
  return info
 }
 persist({selectors:info.selectors,url:info.url})
 browser.c=config();browser.s=info.selectors
 browser.live=true
 log('已识别员工、客户和右侧聊天记录')
 return info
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
 for(const [k,min,max] of [['days',1,3650],['delay',450,12000],['historyWait',5,30],['retries',0,5]])if(!Number.isInteger(c[k])||c[k]<min||c[k]>max)fail('检查保留天数、等待时间或重试次数')
 c.keepFiles=true;c.upload=c.cloud
 if(c.keepFiles&&(!path.isAbsolute(c.archiveDir)||c.archiveDir.startsWith('\\\\')))fail('归档目录应为本机绝对路径')
 if(c.auto)verifyConfig(c)
 if(c.startup!==cfg.startup||c.startup)autostart(c.startup)
 if(c.auto&&(!cfg.auto||c.feishuUrl!==cfg.feishuUrl||c.scheduleToday!==cfg.scheduleToday)){
   db.set('start',c.scheduleToday?today():offset(today(),-1))
   if(c.scheduleToday!==cfg.scheduleToday)db.set('queue',db.get('queue',[]).filter(t=>t.manual))
 }
 drive.resetIfChanged(cfg,c)
 db.set('settings',secret(JSON.stringify(c),true));cfg=c
 return mask(cfg)
}
const emptyStats=()=>({lastError:'',progress:[],baiduQueries:0,baiduFiles:0,misses:0,deferred:0,pictures:0,large:0,staff:0,tried:0,materials:0,accepted:0,uploaded:0,pendingFiles:0,gaps:0,unconfirmed:0,noFile:0,seen:0,finished:0,added:0,updated:0,duplicate:0,review:0,failed:0,skipped:0})
let run={active:false,phase:'等待任务',paused:false,stop:false,date:'',...emptyStats()},logs=[],preview=null,browser,lock=false,current=null
function clean(m){
 let s=String(m?.message||m||'错误').split('\n')[0]
 if(/locator|page\.|browserType|Timeout|Target page|strict mode/i.test(s))return '无法定位页面或登录已过期，请打开芝麻，进入按员工视图，点开一位客户再试'
 for(const k of [cfg.appSecret,cfg.apiKey,cfg.appId])if(k)s=s.replaceAll(k,'***')
 return s.replace(/https?:\/\/[^\s]+/gi,'[地址]').replace(/1[3-9]\d{9}/g,'[号码]').slice(0,180)
}
function log(v){logs.push(bj().slice(11)+'  '+clean(v));logs=logs.slice(-140)}
function note(label,details){
 const line=clean(label+' · '+details)
 run.progress=[line,...run.progress].slice(0,100)
}
function issue(v){run.lastError=clean(v);log(run.lastError)}
function notify(v){log(v);console.log('NOTICE '+clean(v))}
const gate=async()=>{while(run.paused&&!run.stop)await sleep(250);if(run.stop)fail('任务已手动停止');if(run.active&&run.startedDay&&today()!==run.startedDay)fail('已跨过北京时间零点，请重新运行选定日期，避免相对时间发生变化')}
async function close(){if(browser){await browser.close();browser=null}}
function session(){if(!browser)browser=new Collector(config(),log,gate);return browser}
const until=d=>new Date(d+'T'+cfg.time+':00+08:00').getTime()
// Preserve old queued work. It may not take over the foreground window
// after a single read, even if the read failed. A new scheduled occurrence
// releases the window, as does explicitly running a batch or closing it.
let focusedSince=0,frameOffer=null
// Pair a visible, user-confirmed conversation host only with this workstation's
// selected HTTPS site and its containing document. Store only hashed bindings.
const grantKey=pair=>'pane-ok|'+protectID(JSON.stringify([pair.main,pair.owner,pair.child]))
function frameStatus(){
 if(!frameOffer||frameOffer.run!==run||run.active||!run.failed||frameOffer.expiry<Date.now()||
   !browser?.p||browser.p.isClosed()||frameOffer.p!==browser.p)return null
 try{
  if(new URL(browser.p.url()).origin!==frameOffer.pair.main)return null
  if(!browser.p.frames().some(f=>{try{return new URL(f.url()).origin===frameOffer.pair.child}catch{return false}}))return null
  return {host:new URL(frameOffer.pair.child).host,nonce:frameOffer.nonce}
 }catch{return null}
}
function holdBatch(){
 if(!focusedSince||!browser?.p||browser.p.isClosed())return false
 if(!cfg.auto)return true
 const last=until(today())<=Date.now()?until(today()):until(offset(today(),-1))
 return last<=focusedSince
}
function status(){
 const next=until(today())>Date.now()?today():offset(today(),1)
 const pendingFiles=cfg.cloud?new Engine(config(),db,null,log).pendingCount():0
 return {run,logs,preview,personal:drive.state(cfg),baidu:cfg.baidu,pendingFiles,frameOffer:frameStatus(),holdBatch:holdBatch(),open:!!browser?.p&&!browser.p.isClosed(),today:today(),cloud:cfg.cloud,reports:db.get('reports',[]).slice(0,40),auto:cfg.auto,time:cfg.time,next:cfg.auto?next+' '+cfg.time:'定时未开启',yesterday:offset(today(),-1),pending:db.get('queue',[]),busy:lock}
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
 const v={...run,progress:undefined,employee:undefined,geometry:undefined,active:false,paused:false,phase:outcome,stamp:bj().replace('T',' ')}
 db.set('reports',[v,...db.get('reports',[])].slice(0,365))
}
// Optional copy action. Rebuild from bounded integers only; no logs, arbitrary
// labels, selectors, timestamps, URLs or message fragments are passed through.
function geometryText(source){
 if(!source||typeof source!=='object'||Array.isArray(source))return ''
 const shape={窗口:2,客户栏:2,标题:0,消息栏:0,滚动候选:0,内嵌:0,命中:3,大框:3,滚动区:5,时间:2,滚动距离:0,缩放:0,路径:0,遮挡:0,页面:2,内页:4,内区:5}
 const summary=[]
 for(const [field,count] of Object.entries(shape)){
  if(!Object.hasOwn(source,field))continue
  const parts=count?source[field]:[source[field]]
  if(!Array.isArray(parts)||parts.length!==(count||1))continue
  const values=[]
  for(let i=0;i<parts.length;i++){
   const v=parts[i]
   if(!Number.isSafeInteger(v)||Math.abs(v)>99999999)break
   values.push(String(v))
  }
  if(values.length===parts.length)summary.push(field+' '+values.join(field==='窗口'||field==='页面'?'×':','))
 }
 return summary.length?'助手 2.3.3 · '+summary.join(' · '):''
}
const scheduledKey=d=>'done2|'+cfg.cloud+'|'+hash(cfg.feishuUrl.split('?')[0]+'|'+cfg.mainSheet+'|'+cfg.url.split('?')[0])+d
function verifiedFiles(answer,rec){
 return answer.records.filter(r=>r.比赛名称&&Array.isArray(r.fileIndexes)&&r.fileIndexes.length&&r.fileIndexes.every(i=>Number.isInteger(i)&&rec.files[i]?.buffer?.length&&!isImage(rec.files[i])&&/\.(docx?|xlsx|pptx|pdf|txt)$/i.test(rec.files[i].name)&&Array.isArray(r.fileEvidence)&&r.fileEvidence.some(v=>v.fileIndex===i&&v.title&&v.requirement)))
}
function showRequirements(verified){
 const fields=['比赛名称','比赛年份','省份','城市','区县','参赛对象','比赛主题','需要制作的内容','必做及选做关系','客户实际委托内容','字数、页数及时长要求','文件格式及排版要求','报名截止时间','作品提交截止时间','比赛时间','客户交稿时间','评分标准']
 return verified.slice(0,12).map(r=>fields.map(k=>{
  if(!r[k]||/^(未注明|待核实|不详|未明确|未知)$/.test(r[k]))return ['必做及选做关系','作品提交截止时间'].includes(k)?k+'　待核实':''
  return k+'　'+clean(String(r[k]).replace(/\s*\n+\s*/g,'　'))
 }).filter(Boolean).join('\n'))
}
async function execute(date,kind,manual=true){
 const selected=kind==='selected'
 const trial=kind==='preview',quick=kind==='switchCheck',dry=quick||kind==='scan'||kind==='preview',small=dry||selected||kind==='single'
 const focused=selected||trial
 const mode=selected?'仅当前客户':trial?'试读当前客户':quick?'试翻 3 位':small?'首位客户':manual?'全部客户':'定时收集全部客户'
 frameOffer=null
 if(focused)focusedSince=Date.now()
 logs=[]
 run={active:true,paused:false,stop:false,date,mode,startedDay:today(),phase:quick?'试翻中':dry?'试读中':'正在查看会话',...emptyStats()}
 preview=null
 const c=config(),f=c.cloud?cloudClient(c):new LocalBook(c,db)
 run.quick=quick;run.trial=trial;run.selected=selected
 run.destination=trial?'试读':c.cloud?'飞书':'本机'
 if(c.cloud&&!dry){
  const upload=f.upload.bind(f)
  f.upload=async(bytes,name)=>{
   log('正在上传比赛文件到飞书原件文件夹')
   const url=await upload(bytes,name)
   run.uploaded++
   log('飞书原件文件夹已接收第 '+run.uploaded+' 份材料，正在核对表格记录')
   return url
  }
 }
 const ai=c.aiConsent?new Analyzer(c,log):new LocalAnalyzer(c,log,gate),engine=new Engine(c,db,f,log)
 const finder=new PublicSearch(c,log,gate)
 const result=c.cloud?'飞书':'本机'
 let outcome='未完成',ok=false,initialized=false
 try{
   log(mode+' · '+date)
   if(focused){
    run.tried=1
    const info=await identify(true,true)
    await gate()
    if(!info)fail('请先打开芝麻并点开一位客户')
    c.url=info.url
   }
   if(!dry)verifyConfig(c)
   log('只收集 '+date+' 客户发来的消息和附件，跳过员工发送的内容 · '+(trial?'试读当前客户，不上传':dry?'只翻看，不下载或上传':result))
   if(!manual&&browser?.afterTrial)await close()
   const b=session(),unique=new Set()
   const owner=run
   b.frameAccess=pair=>{
    if(owner!==run||!run.active||run.stop)return false
    if(db.get(grantKey(pair),false)===true)return true
    if(focused&&manual&&(!frameOffer||grantKey(frameOffer.pair)!==grantKey(pair))){
     frameOffer={pair,run:owner,p:b.p,nonce:crypto.randomBytes(16).toString('hex'),expiry:Date.now()+15*60000}
    }
    return false
   }
   b.onGeometry=source=>{
    if(owner!==run||!owner.active)return
    const text=geometryText(source)
    if(text)owner.geometry=text
   }
   b.afterTrial=false
   b.scope={date,today:run.startedDay,customerOnly:true}
   b.showWindow=manual
   if(manual&&b.p&&!b.p.isClosed())await b.p.bringToFront().catch(()=>{})
   b.onStaff=(name,n)=>{run.employee=name;run.staff=n}
   if(selected)log('只处理当前打开的客户，不切换员工和客户')
   for await(let rec of (trial||selected?b.trial():b.scan(date,quick?3:small?1:0,quick))){
    await gate()
    if(rec.staffGap){run.gaps++;run.failed++;issue(rec.reason);continue}
    const customerLabel=(run.employee||'当前员工')+(selected?' · 当前客户':' · 第 '+rec.position+' 位客户')
    if(!selected&&!trial)run.tried++
    if(rec.unconfirmed){
     run.unconfirmed++;run.failed++;issue(rec.reason);note(customerLabel,rec.reason.replace(customerLabel,'').replace(/^[ ·，]+/,''))
     run.phase=quick?'试翻中':'继续查看下一位'
     continue
    }
    const readTime=rec.dayStats?.summary||''
    if(quick){run.seen++;run.finished++;note(customerLabel,readTime||'请核对详细记录');continue}
    if(rec.files.some(f=>/\.zip$/i.test(f.name)))rec=await expand(rec,log)
    const customer=protectID(rec.id),ref=protectID(customer+'|'+date+'|'+hash(rec.text)+'|'+rec.files.map(x=>hash(x.buffer)).join(','))
    const doneKey='verified232|'+hash([ref,c.baidu,c.appId,c.aiConsent,c.model,c.sendImages,c.cloud,c.folderToken,c.archiveDir].join('|'))
    if(unique.has(ref))continue
    unique.add(ref);run.seen++
    run.materials+=rec.files.length
    const stats=rec.imageStats||{}
    run.pictures+=stats.found||0;run.large+=stats.opened||0
    const hint=stats.found?'发现图片 '+stats.found+' 处，取得 '+stats.obtained+' 处，其中大图 '+stats.opened+' 处。':stats.cue?'看到客户提到要求。':''
    const pending=warnings=>warnings.some(x=>/解析|模糊|文字不足|图片文字太少|超限|无法|明确通知|复核|待核实|加密|未授权|特殊链接|下载失败/.test(x))
    const summary=details=>note(trial?'当前客户':customerLabel,(readTime?readTime+'。':'')+hint+details)

    if(!small&&engine.get(doneKey,false)){run.skipped++;run.finished++;summary('已处理过相同材料，未重复上传');log('该客户的本次材料此前已处理，跳过重复上传');continue}
    const images=rec.files.filter(isImage).length
    const materialCount=rec.files.length
    let bundle
    if(images&&(trial||!dry)){
     try{
      run.phase=c.baidu?'正在识别截图并查找原文件':'正在核对图片'
      log('图片只作检索线索，不上传客户截图')
      bundle=await resolvePictures(rec,finder)
      await gate()
      run.baiduQueries+=bundle.queries;run.baiduFiles+=bundle.hits.length;run.misses+=bundle.misses
      for(const n of bundle.notes)log(n)
      rec=bundle.rec
     }catch(e){
      await gate()
      run.failed++;summary('截图识别或检索未完成，已保留重试');issue('截图识别或检索未完成，未上传');continue
     }
    }
    if((trial||selected)&&rec.dayStats?.imageDateHint)run.dayHint=rec.dayStats.imageDateHint
    if(trial){
      run.phase='正在本机分析'
      let answer=await new LocalAnalyzer(c,log,gate).analyze(rec)
      if(bundle)({rec,answer}=mergePublic(bundle,answer))
      await gate()
      const verified=verifiedFiles(answer,rec)
      enrich(verified,rec)
      run.accepted=new Set(verified.flatMap(r=>r.fileIndexes)).size
      const warnings=answer.warnings.filter(x=>!/未找到客户ID/.test(x))
      if(run.accepted&&pending(warnings))run.pendingFiles++
      if(!run.accepted){
       if(warnings.length||rec.files.length||images||run.dayHint||stats.cue||stats.found)run.pendingFiles++
       else run.noFile++
      }
      const records=showRequirements(verified)
      preview={summary:(readTime?readTime+'。':'')+hint+'取得 '+run.materials+' 份材料，核实比赛文件 '+run.accepted+' 份。本次未上传。',warnings,records}
      log(preview.summary);run.finished++;continue
    }
    if(dry){
      preview={summary:'首位客户已读取，发现 '+rec.files.length+' 个文件或图片。没有上传。',warnings:rec.warnings,records:[]}
      run.finished++;continue
    }
    if(selected)preview={summary:readTime+'。'+hint+'取得 '+materialCount+' 份材料。',warnings:[...(bundle?.notes||[]),...rec.warnings].slice(0,6).map(clean),records:[]}
    if(bundle&&!rec.files.length&&!bundle.hits.length){
      run.pendingFiles++
      summary(bundle.notes[0]||'未核实公开原件，未上传')
      run.finished++;continue
    }
    if(!rec.files.length&&!bundle?.hits.length){
      const problems=rec.warnings.filter(x=>!/未找到客户ID/.test(x))
      if(problems.length){run.pendingFiles++;summary(problems.join('、'));issue(customerLabel+'，'+problems.join('、')+'。未上传');run.failed++}
      else if(stats.cue||stats.found||stats.near||rec.dayStats?.imageDateHint){
       run.pendingFiles++;run.finished++
       const m=rec.dayStats?.imageDateHint?'所选日期未取得附件':'客户提到要求或有图片，但没取到可读原图，未上传'
       summary(m);log(customerLabel+' · '+m)
       if(selected)preview.warnings.unshift(m)
      }else{run.noFile++;run.finished++;summary('所选日期未取得附件');log(customerLabel+' · 所选日期未取得附件，跳过')}
      continue
    }
    try{
     run.phase='核对比赛文件'
     log(customerLabel+'，正在核对 '+(rec.files.length+(bundle?.hits.length||0))+' 份文件')
     const cacheKey='ai|v232|'+hash([ref,c.aiUrl,c.model,c.sendImages,c.aiConsent].join('|'))
     let answer=rec.files.length?engine.get(cacheKey,null):{records:[],warnings:rec.warnings.slice()}
     if(!answer){
      answer=await retry(()=>ai.analyze(rec),'分析材料')
      if(c.aiConsent&&rec.files.some(f=>/\.(doc|png|jpeg|jpg|webp|pdf)$/i.test(f.name))){
       const local=await new LocalAnalyzer(c,log,gate).analyze(rec)
       const accepted=new Set(answer.records.flatMap(r=>r.fileIndexes))
       answer.records.push(...local.records.filter(r=>!accepted.has(r.fileIndexes[0])))
       answer.warnings=[...new Set([...answer.warnings.filter(x=>!/未开启视觉识别|扫描页识别未开启/.test(x)).map(x=>{
         const index=x.match(/^附件(\d+) /)
         if(index&&/在线识图/.test(x)&&local.records.some(v=>v.fileIndexes.includes(Number(index[1])-1)))
          return '第'+index[1]+'份材料已改用本机分批识别并核实比赛信息'
         return x
       }),...local.warnings.filter(w=>{const m=w.match(/^第(\d+)份/);return !m||!accepted.has(Number(m[1])-1)})])]
      }
      if(answer.records.length&&!pending(answer.warnings))engine.put(cacheKey,answer)
     }
     if(bundle)({rec,answer}=mergePublic(bundle,answer))
     const verified=verifiedFiles(answer,rec)
     if(selected)preview.warnings=answer.warnings.filter(x=>!/未找到客户ID/.test(x)).slice(0,5).map(clean)
     if(verified.length){
      enrich(verified,rec)
      if(verified.some(r=>r.客户实际委托内容&&!/^(未注明|待核实|不详)$/.test(r.客户实际委托内容)))log(customerLabel+' · 已结合上下文核实客户委托')
      const accepted=new Set(verified.flatMap(r=>r.fileIndexes)).size
      run.accepted+=accepted
      if(selected){
       preview.records=showRequirements(verified)
       preview.summary+='已核实 '+accepted+' 份比赛材料。'
      }
      log(customerLabel+'确认比赛文件 '+accepted+' 份，正在查询已有记录')
      const outcomes=[]
      if(!initialized){await engine.init();initialized=true}
      for(const r of verified){
       await gate()
       run.phase=c.cloud?'同步飞书':'保存在本机'
       const before=engine.deferred
       const type=await engine.sync(r,rec.files,date,customer,ref)
       run.deferred=engine.deferred
       if(engine.deferred>before){
        outcomes.push('已登记，原件待补传')
        if(selected)preview.warnings.unshift((engine.reauth?'本人授权需要更新。':'飞书拒绝写入原件文件夹（1061004）。')+'比赛已登记，原件已存本机，授权后请点“补传原件”。')
       }
       run[type]++
       outcomes.push(({added:'已新增',updated:'已更新',duplicate:'比赛已登记',review:'年份或同名待核实'})[type]||'已处理')
       log(({added:'新比赛已保存到'+result,updated:'已补充原有比赛',duplicate:'比赛已登记，无需重复上传',review:'材料已收，年份或同名比赛待核实'})[type])
      }
      await engine.refresh()
      const left=pending(answer.warnings)||bundle?.misses
      if(left)run.pendingFiles++
      summary('核实 '+accepted+' 份，'+[...new Set(outcomes)].join('、')+(left?'，另有材料待核实':''))
     }else if(pending(answer.warnings)||stats.near||stats.cue){
       run.pendingFiles++
       const reason=answer.warnings.find(w=>pending([w]))||'要求附近有资料，尚未核实比赛名称和要求'
       summary(reason+'，未上传');log(customerLabel+' · '+reason+'，未上传')
     }else{run.noFile++;summary('已读取，未核实到比赛通知或要求');log(customerLabel+' · 已读取，未核实到比赛通知或要求，未上传')}
     const warnings=answer.warnings.filter(s=>!/未找到客户ID/.test(s)||verified.length)
     if(warnings.length)log('本机提示 · '+warnings.join('，'))
     if(warnings.some(x=>/下载失败|无法解析|未确认|非链接|图片未读全|聊天内容为空|未授权域名|超时|解析未完成|超限|加密|需另存|ZIP 无法|结构异常/.test(x))){run.failed++;issue('个别附件未读完整，可重试')}
     else {if(verified.length&&!pending(warnings)&&!bundle?.misses&&!engine.deferred)engine.put(doneKey,true);run.finished++}
     run.phase='正在查看会话'
    }catch(e){
     if(run.stop)throw e
     run.failed++;summary('处理未完成。'+clean(e));issue(customerLabel+' · 处理未完成。'+clean(e))
     // Keep later customers and employees independent from a per-record upload failure.
    }
   }
   if(!run.seen&&!run.failed&&small)fail('没有读到客户，请检查日期和登录状态')
   await gate()
   ok=run.failed===0;outcome=quick?(ok?'试翻结束':'部分聊天未核实'):ok?(selected?(run.pendingFiles?'有材料待核实':'当前客户已处理'):small?'试读结束':'已完成'):'部分未完成'
   if(quick)log('试翻已核对 '+run.seen+' 位，未确认 '+run.unconfirmed+' 位，未下载或上传附件')
   if(!dry)log('本次已取得材料 '+run.materials+' 份，核实 '+run.accepted+' 份'+(c.cloud?'，飞书实际接收 '+run.uploaded+' 份':'，仅存本机'))
   if(!ok&&run.unconfirmed&&run.failed===run.unconfirmed){
     run.lastError='有 '+run.unconfirmed+' 位客户未完成聊天及时间核对，已跳过。'+run.lastError+'。请查看详细记录或重新识别三栏。'
   }
   if(ok&&!small&&run.pendingFiles)outcome='已遍历，部分材料待核实'
   if(ok&&engine.deferred&&!dry)outcome='已登记，原件待补传'
   if(ok&&!small&&date<today())db.set(scheduledKey(date),true)
  }catch(e){outcome=run.stop?'已停止':'未完成';if(!run.stop){run.failed++;issue(e)}else log('已手动停止')}
 finally{
   await finder.close()
   await require('./red-clock.js').stopClock()
   await terminate()
   if(!quick&&!trial&&!selected||run.stop)await close()
   else if(browser){browser.live=true;browser.afterTrial=true}
   run.phase=outcome;run.active=false;run.paused=false
   if(!dry)saveReport(outcome)
   if(quick)log('本次只翻看聊天和核对时间，收集需点蓝色开始按钮')
   else if(trial)log('试读结束。正式收集时请选好日期并点蓝色按钮')
   else notify(mode+' · '+date+' '+outcome+'，查看 '+run.seen+' 位客户，新增 '+run.added+' 场，跳过 '+(run.noFile+run.skipped)+' 条')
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
 if(test||shuttingDown||lock||current||run.active||drive.waiting())return
 if(browser?.p?.isClosed()&&!browser?.ctx?.pages().length)browser=null
 if(browser&&!browser.live||holdBatch())return
 try{
 if(cfg.auto){
   const d=today(),start=db.get('start',offset(d,-1))
   const now=bj().slice(11)
   let dates=cfg.scheduleToday?(now>=cfg.time&&start<=d?[d]:[]):nextDates(start,d,cfg.time,now)
   addDates(dates.filter(x=>!db.get(scheduledKey(x),false)))
   if(dates.length)db.set('start',offset(dates.at(-1),1))
 }
 const list=db.get('queue',[])
 const task=list.find(q=>q.after<=Date.now()&&q.attempt<=cfg.retries&&(q.manual||cfg.auto))
 if(!task)return
 focusedSince=0
 current=execute(task.date,'all',!!task.manual).then(ok=>{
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
 if(op==='userDriveCancel'){drive.cancel(p.nonce);return true}
 if(op==='settings')return {cfg:mask(cfg),headers:headers[MAIN]}
 if(op==='pause'||op==='resume'||op==='stop'){
   if(op==='stop'){run.stop=true;if(!run.trial&&!run.quick&&!run.selected)db.set('queue',[]);if(browser&&run.active)await close()}
   run.paused=op==='pause';return '指令已接收'
 }
 if(lock||run.active||current)fail('已有任务运行，请等待完成或先停止')
 if(drive.waiting()&&!['userDrivePoll','userDriveStart','userDriveOff'].includes(op))fail('请先完成或取消飞书本人授权')
 lock=true
 try{
   run.stop=false;run.paused=false
   switch(op){
    case 'confirmFrame':{
     const request=frameStatus()
     if(!request||request.nonce!==p.nonce)fail('会话页面已改变，请重新试读当前客户')
     const date=run.date
     if(!isDate(date)||date>today())fail('请选择有效的聊天日期')
     db.set(grantKey(frameOffer.pair),true)
     frameOffer=null
     current=execute(date,'preview').finally(()=>current=null)
     return '已在本机确认这个聊天来源。正在重新试读，不上传。'
    }
    case 'forgetFrames':{
     sql.prepare("DELETE FROM kv WHERE k LIKE 'pane-ok|%'").run()
     frameOffer=null
     return '已清除本机手动确认的内页来源。'
    }
    case 'save':
     if(browser&&(p.data.url!=null&&p.data.url!==cfg.url||p.data.browser&&p.data.browser!==cfg.browser))await close()
     const result=persist(p.data)
     if(browser){browser.c=config();browser.s=cfg.selectors}
     return result
    case 'open':{
     if(browser?.p&&!browser.p.isClosed()){await browser.p.bringToFront();return '请进入会话记录，选择按员工'}
     await close()
     const b=session()
     b.c={...config(),url:cfg.url||startUrl}
     await b.open();return '在新窗口登录，进入会话记录，点开一位客户，再回到这里开始'
    }
    case 'folder':{
     fs.mkdirSync(cfg.archiveDir,{recursive:true})
     cp.spawn(path.join(env.SystemRoot,'explorer.exe'),[cfg.archiveDir],{windowsHide:true,stdio:'ignore'}).unref()
     return '已打开本机归档'
    }
    case 'detect':{
     if(!browser)fail('请先点击“打开芝麻”')
     const info=await identify(true)
     if(info.missing.length)fail('请点开一位客户，再点开始。未识别到'+info.missing.join('、'))
     return '三栏已识别'
    }
    case 'close':await close();return '芝麻窗口已关闭'
    case 'pick':{
     if(!browser)fail('请先打开专用浏览器')
     if(!['staff','customers','yesterday','rows','chat','empty','start','end','more','next','query','dateOpen','calendar'].includes(p.key))fail('未知标定项')
     const info=await browser.connect(true)
     const selector=await browser.pick(p.key)
     const selectors={...info.selectors,[p.key]:selector,['pin_'+p.key]:'1'}
     if(p.key==='chat')delete selectors.time_pin
     persist({selectors,url:info.url});browser.c=config();browser.s=selectors
     return selector
    }
    case 'userDriveStart':{
     return await drive.start(config(),p.remember===true)
    }
    case 'userDrivePoll':return await drive.poll(config(),p.nonce)
    case 'userDriveOff':drive.off();return '已清除本机保存的本人授权，恢复应用上传。'
    case 'retryFiles':{
     if(!cfg.cloud)fail('请先连接飞书')
     const c=config(),eng=new Engine(c,db,cloudClient(c),log)
     if(!eng.pendingCount())fail('当前表格没有待补传的原件')
     await eng.init()
     const r=await eng.retryFiles()
     if(!r.remaining&&run.deferred){
      run.deferred=0
      if(run.phase==='已登记，原件待补传')run.phase='原件已补传'
      if(preview)preview.warnings=preview.warnings.filter(x=>!x.includes('1061004')&&!x.includes('本人授权需要更新'))
     }
     const msg='已补传 '+r.sent+' 份，剩余 '+r.remaining+' 份。'+(r.remaining?'请查看详细记录。':'')
     log(msg)
     return msg
    }
    case 'checkDrive':{
     const appId=String(p.data?.appId||'').trim(),folderToken=String(p.data?.folderToken||'').trim()
     const supplied=String(p.data?.appSecret||'').trim()
     if(!appId||!folderToken)fail('请填写应用 ID 和存放原件的飞书文件夹链接')
     const appSecret=supplied||(appId===cfg.appId?cfg.appSecret:'')
     if(!appSecret)fail('请为这个应用填写配套的密钥')
     if(drive.state(cfg).enabled){
      if(appId!==cfg.appId||appSecret!==cfg.appSecret||folderToken!==cfg.folderToken)fail('已更改目录或应用。请先保存新设置，再为新目录单独授权。')
      return await drive.test(cloudClient(config()))
     }
     const response=await new Feishu({appId,appSecret,folderToken}).checkDrive()
     return {...response,changed:!cfg.cloud||appId!==cfg.appId||appSecret!==cfg.appSecret||folderToken!==cfg.folderToken}
    }
    case 'bind':{
     const values={cloud:true}
     for(const k of ['appId','appSecret','folderToken','feishuUrl','mainSheet','mapping'])if(p.data[k]!=null)values[k]=p.data[k]
     if(!values.appSecret)values.appSecret=values.appId===cfg.appId?cfg.appSecret:''
     if(!values.appId||!values.appSecret||!values.feishuUrl||!values.folderToken)fail('请填写表格链接、文件夹链接、应用 ID 和应用密钥')
     if(!/^(?:https:\/\/(?:[\w-]+\.)*feishu\.cn\/drive\/folder\/)?[\w-]+\/?(?:\?.*)?$/.test(values.folderToken))fail('文件夹链接应当包含 /drive/folder/')
     const remote=new Feishu({...config(),...values},log)
     await remote.init(headers)
     persist(values);return '四张工作表已准备，首次写入时验证上传权限'
    }
    case 'probe':return await new Feishu(config(),log).probe()
    case 'init':await new Feishu(config(),log).init(headers);return '四张工作表及首行字段已准备好，原有其他工作表保留'
    case 'model':return await new Analyzer(config(),log).probe()
    case 'switchCheck':case 'scan':case 'preview':case 'selected':case 'single':
      if((op==='preview'||op==='selected')&&!browser?.ctx)fail('请先打开芝麻并点开一位客户')
      if(op==='selected'&&(!isDate(p.from)||p.from>today()))fail('请先选择当前客户的聊天日期')
      if(op!=='preview'&&op!=='selected'){
       if(browser?.ctx)await identify()
       if(!cfg.url)fail('请先打开芝麻并登录')
      }
      current=execute(isDate(p.from)&&p.from<=today()?p.from:today(),op).finally(()=>current=null)
      return op==='selected'?'正在收集并分析当前客户。请等待结束后再切换客户':op==='preview'?'正在试读当前客户，期间请勿操作芝麻。这次不会上传':op==='switchCheck'?'正在试翻前 3 位，不下载、不上传':'已开始单客任务'
    case 'refresh':{
       const eng=new Engine(config(),db,new Feishu(config(),log),log)
       await eng.init();await eng.refresh();return '已重新计算截止日期及咨询排名'
    }
    case 'all':case 'retry':{
      if(browser?.ctx)await identify()
      verifyConfig(cfg)
      let dates=[]
      if(op==='retry'){
        dates=db.get('queue',[]).map(o=>o.date)
        if(!dates.length)dates=[...new Set(db.get('reports',[]).filter(r=>!r.selected&&!r.trial&&!r.quick&&r.failed>0&&!db.get(scheduledKey(r.date),false)).map(r=>r.date))].slice(0,31)
        if(!dates.length)fail('没有待重试的任务')
      }else{
        let a=p.from||today(),b=p.to||a
        if(!isDate(a)||!isDate(b)||a>b||b>today()||offset(a,30)<b)fail('请选今天或更早的日期，每批最多 31 天')
        for(let d=a;d<=b;d=offset(d,1))dates.push(d)
      }
      db.set('queue',[...dates.map(date=>({date,attempt:0,after:0,manual:true})),...db.get('queue',[]).filter(t=>!dates.includes(t.date))])
      focusedSince=0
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
   assert.equal(await p.locator('#from').inputValue(),today())
   assert.match(await p.locator('#switchCheck').innerText(),/试翻/)
   assert.match(await p.locator('#selected').innerText(),/当前客户/)
   assert.ok((await api({op:'selected',from:today()})).error)
   await p.locator('[data-date=today]').click()
   const tod=today()
   assert.equal(await p.locator('#from').inputValue(),tod)
   await p.locator('[data-date=custom]').click()
   await p.locator('#from').fill('2025-03-17');await p.locator('#from').dispatchEvent('change')
   assert.equal(await p.locator('#to').inputValue(),'2025-03-17')
   await p.locator('[data-date=yesterday]').click()
   assert.equal(await p.locator('#from').inputValue(),offset(tod,-1))
   await p.locator('#setupCloud').click()
   await p.locator('#cloudPanel[open] #bind').waitFor({state:'visible',timeout:6000})
   assert.equal(await p.locator('#bind').isVisible(),true)
   assert.equal(await p.locator('#checkDrive').isVisible(),true)
   assert.equal(await p.locator('#userDriveStart').isVisible(),true)
   assert.equal(await p.locator('#driveRemember').isChecked(),false)
   assert.ok((await api({op:'userDriveStart'})).error?.includes('请先保存'))
   assert.equal((await api({op:'status'})).value.personal.enabled,false)
   // Exercise opening, cancellation and successful UI transitions without a real account.
   const actions=await p.evaluate(async()=>{
    const realApi=api,open=window.open,settings=cfg,ops=[]
    try{
     cfg={...settings,cloud:true,hasSecret:true}
     window.open=()=>null
     api=async(op,data)=>{
      if(op==='status')return realApi(op,data)
      ops.push(op)
      if(op==='userDriveStart')return {code:'DEMO',nonce:'fixture',url:'https://accounts.feishu.cn/oauth/v1/device/verify?user_code=DEMO',wait:60000}
      if(op==='userDrivePoll')return {ok:true,personal:true,message:'本人上传测试通过'}
      if(op==='userDriveCancel')return true
      throw Error('Unexpected action')
     }
     await beginPersonal()
     if($('grantPanel').hidden||$('grantCode').textContent!=='DEMO'||!$('checkDrive').disabled)throw Error('Grant not shown')
     clearDriveReport()
     if(!$('grantPanel').hidden||$('grantLink').hasAttribute('href')||$('grantCode').textContent)throw Error('Grant not cleared')
     await beginPersonal()
     await pollPersonal(accountFlow)
     if(!$('grantPanel').hidden||$('driveReport').hidden||!$('driveReport').textContent.includes('通过')||$('checkDrive').disabled)throw Error('Grant did not finish')
     return ops
    }finally{clearDriveReport();cfg=settings;window.open=open;api=realApi}
   })
   assert.deepEqual(actions,['userDriveStart','userDriveCancel','userDriveStart','userDrivePoll'])
   await p.locator('#checkDrive').click()
   await p.waitForFunction(()=>document.getElementById('driveReport').textContent.includes('请填写'),undefined,{timeout:5000})
   await p.locator('#folderToken').fill('demo')
   assert.equal(await p.locator('#driveReport').isVisible(),false)
   await p.locator('#folderToken').fill('')
   await p.locator('#bind').click()
   await p.waitForFunction(()=>document.querySelector('#cloudPanel .result').textContent.includes('请填写'),undefined,{timeout:5000})
   await p.keyboard.press('Escape');await p.locator('#cloudPanel').waitFor({state:'hidden'})
   await p.locator('#nav-setup').click();await p.locator('#url').fill('https://example.invalid/')
   await p.locator('#save').click();await p.waitForTimeout(300)
   await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('保存'),undefined,{timeout:7000})
   assert.equal((await api({op:'settings'})).value.cfg.url,'https://example.invalid/')
   const shown=await p.evaluate(()=>{
    const mock={...state,logs:['飞书接口错误 91403，请检查权限','聊天窗口没有切换'],run:{...state.run,failed:1,active:false,lastError:'第 2 位客户未确认切换'}}
    draw(mock)
    return document.getElementById('error').textContent
   })
   assert.match(shown,/未确认切换/);assert.doesNotMatch(shown,/91403/)
   assert.ok(await p.locator('#switchCheck').isVisible())
   assert.ok(await p.locator('#tryCurrent').isVisible())
   assert.equal(await p.locator('#customerStatus').count(),1)
   const measurements=geometryText({窗口:[1440,880],客户栏:[410,612],内嵌:4,命中:[2,7,3],滚动区:[612,110,795,680,920],时间:[5,4],标题:'示例联系人',页面:[1,'https://example.invalid/'],滚动距离:12345678901,日志:'合成正文'})
   assert.equal(measurements,'助手 2.3.3 · 窗口 1440×880 · 客户栏 410,612 · 内嵌 4 · 命中 2,7,3 · 滚动区 612,110,795,680,920 · 时间 5,4')
   assert.equal(geometryText('包含潜在敏感内容的原始日志'),'')
   const copied=await p.evaluate(async geometry=>{
    let value=''
    const before=state
    const mock={...before,logs:['合成正文'],run:{...before.run,geometry,employee:'测试人员',active:false,failed:0}}
    draw(mock)
    const hidden=document.getElementById('geometryBox').hidden
    draw({...mock,run:{...mock.run,selected:true,failed:1,lastError:'演示失败'}})
    const shown=!document.getElementById('geometryBox').hidden
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{value=text}}})
    try{await go(document.getElementById('copyGeometry'))}
    finally{delete navigator.clipboard;draw(before)}
    return {hidden,shown,value}
   },measurements)
   assert.deepEqual(copied,{hidden:true,shown:true,value:measurements})
   assert.equal((await api({op:'confirmFrame',nonce:'not-a-valid-confirmation'})).error?.includes('页面已改变'),true)
   assert.equal(await p.locator('#trustPane').isVisible(),false)
   assert.ok(geometryText({内页:[1,1,2,0],内区:[2,3,1,4,110],网址:'private'}).endsWith('内页 1,1,2,0 · 内区 2,3,1,4,110'))
   assert.equal((await api({op:'settings'})).value.cfg.historyWait,8)
   assert.equal((await api({op:'settings'})).value.cfg.baidu,true)
   assert.equal(await p.locator('#pendingBox').isVisible(),false)
   assert.equal(await p.locator('#baidu').isChecked(),true)
   assert.ok((await api({op:'retryFiles'})).error)
   assert.deepEqual(err,[])
   await ctx.close()
   console.log('PASS desktop, encrypted settings, authenticated loopback, Edge UI, current date, history, cloud and save')
   process.exit(0)
  }catch(e){console.error(e.stack);process.exit(2)}
 }
 log('本机工作台已启动，关闭工作台窗口后仍可在托盘运行')
 console.log('READY '+origin+'/#'+key)
 sql.prepare("DELETE FROM kv WHERE ts < ? AND (k LIKE '%ai|%' OR k LIKE '%request|%' OR k LIKE '%ok|%' OR k LIKE '%verified2%|%')").run(Date.now()-864e5*cfg.days)
 setInterval(tick,30000);setTimeout(tick,1600)
})
if(!test){
 process.stdin.resume()
 process.stdin.on('end',async()=>{shuttingDown=true;run.stop=true;await close();sql.close();process.exit(0)})
}
