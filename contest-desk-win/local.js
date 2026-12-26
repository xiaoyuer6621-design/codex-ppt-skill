'use strict'
const path=require('node:path'),fs=require('node:fs')
const Analyzer=require('./analyzer.js')
const {MAIN,DUE,HOT,Q,hash,isDate}=require('./engine.js')
let worker
async function recognize(buffer,mode='6'){
 const {createWorker}=require('tesseract.js')
 const langPath=path.join(__dirname,'node_modules','@tesseract.js-data','chi_sim','4.0.0_best_int')
 if(!fs.existsSync(path.join(langPath,'chi_sim.traineddata.gz')))throw Error('中文识别组件缺失，请重新完整解压')
 if(!worker)worker=await createWorker('chi_sim',1,{langPath,cacheMethod:'none',gzip:true,logger:()=>{},errorHandler:()=>{}})
 let t
 try{
   const {data}=await Promise.race([worker.recognize(buffer,{tessedit_pageseg_mode:mode}),new Promise((_,no)=>{t=setTimeout(()=>no(Error('图片识别超时')),60000)})])
   return {text:cleanText(data.text),confidence:Number(data.confidence)||0}
 }catch(e){await terminate();throw e}finally{clearTimeout(t)}
}
const cleanText=text=>String(text||'').normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/gu,'').replace(/[^\S\n\r]+/gu,'').replace(/\r\n?/g,'\n')
async function ocr(buffer){return (await recognize(buffer)).text}
// Try an alternate page layout for narrow screenshots. Never combine the text
// from two OCR passes or let a price warning disappear on the second pass.
async function pictureText(img,i){
 const first=await recognize(img)
 if(privateFile.test(first.text.replace(/\s/g,'')))return first
 if(first.confidence>=50&&readNotice(first.text,i))return first
 let retry=img
 try{
  const {loadImage,createCanvas}=require('@napi-rs/canvas')
  const source=await loadImage(img)
  const scale=Math.min(2.4,2500/Math.max(source.width,source.height))
  const w=Math.ceil(scale*source.width),h=Math.ceil(scale*source.height)
  const canvas=createCanvas(w+48,h+48),ctx=canvas.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,w+48,h+48)
  ctx.drawImage(source,24,24,w,h)
  retry=canvas.toBuffer('image/png')
 }catch{}
 const second=await recognize(retry,'3')
 if(privateFile.test(second.text.replace(/\s/g,'')))return second
 if(second.confidence>=50&&readNotice(second.text,i))return second
 return second.confidence>first.confidence?second:first
}
async function terminate(){const w=worker;worker=null;if(w)await w.terminate().catch(()=>{})}
const strip=s=>String(s||'').replace(/\b1[3-9]\d{9}\b|[\w.+-]+@[\w.-]+\.\w+|https?:\/\/\S+|\d{14,}/g,'[已隐藏]').replace(/(?:姓名|地址|身份证|手机号|电话|微信|QQ|联系人)[：:].*$/gm,'').trim().slice(0,1500)
const topic=/大赛|比赛|竞赛|征文|评选|评比|展评|征集|评优|教学比武|技能比武|遴选|技能赛|征稿|选拔赛|说课赛|展示(?:与|暨)?交流(?:活动|会)|教学(?:技能|成果|能力)展示活动|优秀.{0,15}遴选/
const privateFile=/收款码|付款码|转账成功|微信支付|付款成功|电子发票|银行账号|身份证号码|交易单号|支付宝账单|报价单|聊天截图|校验码|个人简历|价目表|报价表|价格表|单价[:：]|优惠价|低至\d|[¥￥]\d|\d+(?:\.\d+)?元(?:起|[每/一]?(?:份|套|篇|张|页|千字|分钟))|代做|代写|接单|定金|尾款|包获奖|客户[:：]|客服[:：]|麻烦帮我|客服咨询/
const heading=/^(?:(?:[一二三四五六七八九十\d]+[.、]|\([一二三四五六七八九十\d]+\)))?(?:(?:参赛|参评|参加|展示|活动|参与|参展|征集|评选|遴选)(?:对象|范围|资格|条件|人员)|(?:活动|比赛|展示|参赛|参评|参展|参选|遴选|投稿|参评材料|材料|报送|作品|评选|征集|评比|征文|征稿|提交|报名)(?:内容|形式|时间|方式|要求|材料|标准)|(?:评分|评审)标准|赛项设置|征文主题|材料报送|作品提交|作品报送|截止时间|提交材料)[:：]?/
const action=/(?:提交|提供|报送|上传|寄送|交纳|递交|上交|录制|撰写|制作|选送|报送|参加|报名|投稿|交齐|限时|限报|时长|每人限|需交|须交|必交|不得超过|不少于|不超过|参赛者须|作品须|作品应)/
const material=/教学设计|教学案例|课例|教案|作业设计|现场展示|说课|课件|文稿|讲稿|征文|论文|材料|附件|视频|作品|稿件|案例|演示文稿|PPT|报名表|申报表|推荐表|课堂实录|现场授课|课堂教学/i
const when=/(?:\d{1,2}月\d{1,2}日|20\d\d[./-]\d\d?[./-]\d\d?)/
const target=/学生|教师|老师|学校|教育工作者|教研员|辅导员|班主任|校长|幼儿园|中小学|青少年|社会公众|全体师生|参赛者|选手/
// Bind each deadline to one clause. A registration deadline, a round
// date and a delivery deadline may all occur in a single sentence.
function milestones(lines){
 const values={signup:new Set(),delivery:new Set(),event:new Set()},notes=[]
 for(const line of lines){
  for(const part of line.split(/[,，](?=(?:[^,，]{0,12})(?:报名|提交|作品|材料|交稿|报送|上传|比赛时间|决赛时间|初赛时间|现场比赛))/)){
   if(!when.test(part))continue
   const cutoff=/截止|截至|最迟|之前|以前|报送时间|提交时间|投稿时间|[日点分\d]前|限于/.test(part)
   const signup=/报名/.test(part)
   const delivery=/作品|投稿|交稿|提交|报送|上报|上传|上交|递交|材料/.test(part.replace(/报名(?:表|材料|信息)/g,''))
   const event=/(?:比赛|决赛|初赛|复赛|竞赛|现场展示)(?:时间|日期)/.test(part)
   if(!event&&!cutoff||!signup&&!delivery&&!event)continue
   const role=event?'event':signup?'signup':'delivery'
   const matches=[...part.matchAll(/(20\d\d)[年./-](\d\d?)[月./-](\d\d?)(?:日)?(?:[T\s]?(?:上午|下午|晚上)?(\d\d?)(?:(?:[:：时点])(\d\d)分?|(?:时|点)))?/g)]
   // Keep partial, ambiguous and multi-stage dates as evidence only.
   if(matches.length!==1||signup&&delivery&&!/报名(?:信息|表|材料)/.test(part)||event&&(delivery||signup)||
      /(?:至|到|—|~|-)\d{1,2}[月日]/.test(part)){
    notes.push(part);continue
   }
   const m=matches[0],date=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')
   let h=Number(m[4]),min=Number(m[5]||0)
   if(h<12&&/下午|晚上/.test(m[0]))h+=12
   if(!isDate(date)||h>23||min>59){notes.push(part);continue}
   const stamp=date+(m[4]?' '+String(h).padStart(2,'0')+':'+String(min).padStart(2,'0'):'')
   values[role].add(stamp)
  }
 }
 const value=role=>{
  const all=[...values[role]]
  if(all.length<=1)return all[0]||''
  notes.push(({signup:'报名',delivery:'作品提交',event:'比赛'})[role]+'有多个日期 '+all.join('、'))
  return '待核实'
 }
 return {报名截止时间:value('signup'),作品提交截止时间:value('delivery'),比赛时间:value('event'),notes:strip(notes.slice(0,6).join('；'))}
}
const workType=/教学设计|教学活动设计|活动设计|教学案例|教学反思|课堂实录|课堂录像|教案|课例|作业设计|设计稿|说课|说题|教学视频|视频|微课|课件|文稿|讲稿|发言稿|逐字稿|征文|论文|脚本|海报|演示文稿|PPT|报名表|申报表|推荐表|汇总表|承诺书|作品说明|教学方案/i
const choice=/任选|任意选|选择其一|择一|选其一|[一二三四五六七八九十\d]选[一二三四五六七八九十\d]|必交|必选|均须|均需|全部提交|同时提交|一并提交|一并报送|可选|必须|选报|另交|选交|二者选|可不交|无需提交/
const listTitle=/^(?:[一二三四五六七八九十\d]+[、.]|\([一二三四五六七八九十\d]+\))?(?:提交材料|参赛材料|参评材料|作品要求|报送材料|需提交的?材料|必交(?:材料|项目|内容)?|选交(?:材料|项目|内容)?|可选(?:材料|项目|内容)?|任选[一二三四五其\d]+[个项份]?|[二三四五六\d]选[一二三四五\d])[:：]?$/
const question=/[?？]|请问|是否(?:只|必须|需要|提交|包含)|还是只有|[吗么呢]$/
function deliverables(lines,titleLine){
 const work=[],relations=[]
 let list=false,listRule=false
 for(const x of lines){
  if(x===titleLine||question.test(x)||/^关于.{3,}的通知$/.test(x)||/^(?:word|ppt|xl)\//i.test(x))continue
  if(listTitle.test(x)||choice.test(x)&&/(?:如下|以下|下列|[:：]$)/.test(x)){
   list=true;listRule=choice.test(x);work.push(x)
   if(listRule)relations.push(x)
   continue
  }
  if(/^(?:[一二三四五六七八九十\d]+[、.])?(?:评审|评分|奖项|报名截止|报送时间|活动时间|比赛时间|组织单位|注意事项|参赛对象|作品提交截止|联系人|联系方式)/.test(x)){
   list=false;listRule=false;continue
  }
  const artifact=workType.test(x)
  const linked=list&&artifact
  const rule=choice.test(x)||artifact&&/(?:须|需)(?:同时|一并|分别)?(?:提交|上交|提供|报送|上传|交齐|制作|撰写|录制)/.test(x)
  if(artifact||/提交|报送|需交|必交|作品要求|参赛材料/.test(x)&&!when.test(x))work.push(x)
  if(rule&&(artifact||material.test(x)||list||/任选|选[一二三四五六\d]|择一|选报/.test(x))||linked&&listRule)relations.push(x)
 }
 const excerpt=arr=>strip(arr.slice(0,16).join('\n'))
 return {需要制作的内容:excerpt(work),必做及选做关系:excerpt(relations)}
}
function specific(line){
 const tag=line.match(heading)?.[0]||''
 const payload=line.slice(tag.length)
 if(payload.length<2||/^(?:另行通知|详见附件|待定|见附件|另行安排|如下|未定|略|待补充)$/.test(payload))return false
 if((/截止|截至|报名|投稿|报送|提交|上交|交稿|日期|时间|送达|最迟/.test(line)&&when.test(line)))return true
 if((tag||/参赛|参评|展示|报名|征文|作品|材料|报送/.test(line))&&/(?:[0-9一二三四五六七八九十百千]+)(?:字|页|分钟|秒|人[以内]|件[以内])/.test(payload))return true
 if((/对象|人员|范围|资格|条件|面向/.test(tag)||/^(?:本次活动)?面向/.test(line))&&target.test(payload))return true
 if((action.test(line)||tag)&&material.test(payload))return true
 return !!tag&&payload.length>=5&&/必须|应当|严禁|只限|原创|不得|须为|纸质版|电子版|均可|每人|每校|参赛者|任选|必交/.test(payload)
}
function noticeLines(text){
 // Preserve hard sentence boundaries. Rebuild a wrapped, formally marked title
 // and short heading/value pairs only within the same attached document.
 const raw=cleanText(String(text||'').replace(/(20\d\d[-./]\d\d?[-./]\d\d?)[ \t]+(?=\d\d?:\d\d)/g,'$1T'))
 const compactHead=raw.slice(0,700).replace(/\n/g,'')
 const title=compactHead.match(/关于(?:举办|开展|组织|举行|印发|转发|做好)[^，,。:；;]{4,94}?的通知/)?.[0]
 const src=raw.replace(/(的通知|活动方案|竞赛规程|征稿启事|实施方案)(?=[^，。、\n])/g,'$1\n').split(/[\n。；;]+/).flatMap(t=>t.trim().match(/.{1,400}/gu)||[]).filter(Boolean)
 const lines=[]
 if(title&&topic.test(title)&&!src.includes(title))lines.push(title)
 for(let i=0;i<src.length;i++){
  let s=src[i]
  if(s.length<=75&&!specific(s)&&!listTitle.test(s)){
   for(let n=0;n<2&&i+1<src.length;n++){
    const next=src[i+1],both=s+next
    if(!next||next.length>160||heading.test(next)||listTitle.test(next)||/^[一二三四五六七八九十\d]+[.、]/.test(next))break
    if(!heading.test(both)&&!/(?:提交|报送|参赛|报名|上传|作品|活动对象|活动要求|截止|截至)/.test(both))break
    if(!heading.test(both)&&!action.test(s)&&!/(?:截止|截至|参赛|作品|报名)/.test(s))break
    s=both;i++
    if(specific(s))break
   }
  }
  lines.push(s)
 }
 return lines
}
function readNotice(text,i){
 const lines=noticeLines(text)
 const all=lines.join('\n')
 if(privateFile.test(all.replace(/\s/g,''))||!topic.test(all))return null
 const proof=lines.filter(x=>!question.test(x)&&!listTitle.test(x)&&(specific(x)||choice.test(x)&&workType.test(x)))
 // A section heading alone is not a requirement. Its first item, in the
 // same document, can supply the evidence for an enumerated materials list.
 for(let k=0;k+1<lines.length;k++){
  const item=lines[k+1]
  if(listTitle.test(lines[k])&&workType.test(item)&&!question.test(item)&&!/详见|另行通知|待定/.test(item)&&!proof.includes(item))proof.push(lines[k]+' '+item)
 }
 if(!proof.length)return null
 const candidates=lines.slice(0,18).filter(x=>x.length>=5&&x.length<=104&&topic.test(x)&&!/客户|总价|¥|￥|咨询|询价|怎么做|需要做|可以做|多少钱|客户要求|稿费|接单|这次比赛|本次比赛|比赛时间[：:]|比赛要求[：:]/.test(x))
 const line=candidates.find(x=>/^关于.{3,}的通知$/.test(x))||candidates.find(x=>/关于|举办|通知|方案|20\d\d|第.{1,6}届/.test(x))||candidates[0]
 if(!line||!/通知|方案|主办|举办|组委会|主办单位|征稿启事|征文启事|征集启事|大赛章程|参赛指南/.test(all)&&proof.length<2)return null
 if(!proof.some(x=>x!==line))return null
 if(/展示(?:与|暨)?交流(?:活动|会)|教学(?:技能|成果|能力)展示活动/.test(line)&&!/(?:的通知|活动方案|实施方案|参赛指南|组委会|主办单位)/.test(all))return null
 const title=strip(line.replace(/^(关于)?(举办|开展|组织开展|组织)?/,'').replace(/(活动方案|实施方案|的通知|通知|参赛指南)$/,'').trim())
 if(!title||title.length<5||!topic.test(title))return null
 const year=line.match(/20\d\d/)?.[0]||''
 const take=re=>strip(lines.filter(x=>re.test(x)).slice(0,6).join('\n'))
 const dates=milestones(lines.filter(x=>!question.test(x)))
 // Remove edition markers only, preserving any geographic prefix before them.
 const area=title.replace(/20\d\d年度?|第[一二三四五六七八九十百零〇两0-9]+届/g,'').replace(/^[《“「]+/,'')
 const region=area.match(/^([\u4e00-\u9fff]{2,7}?(?:省|自治区))?([\u4e00-\u9fff]{2,6}?市)?([\u4e00-\u9fff]{2,6}?(?:区|县))?/)
 return {比赛名称:title,比赛年份:year,省份:region?.[1],城市:region?.[2],区县:region?.[3],
  主办单位:take(/^主办(单位)?[:：]/).replace(/^主办(单位)?[:：]/,''),参赛对象:take(/参赛对象|参评对象|参赛范围|活动对象|展示对象|参加对象|参与对象|参加人员|展示人员/),
  比赛主题:take(/比赛主题|征文主题|活动主题/),...deliverables(lines,line),
  '字数、页数及时长要求':take(/字数|\d+字|\d+页|页数|分钟|时长|秒以内/),文件格式及排版要求:take(/格式|字号|排版|命名|模板|(?:PDF|DOCX?|PPTX|MP4|ZIP)(?![A-Z])/i),
  评分标准:take(/评分|评审标准/),报名截止时间:dates.报名截止时间,作品提交截止时间:dates.作品提交截止时间,比赛时间:dates.比赛时间,
  资料完整性:'本机摘录，请对照原件',备注:'本机识别，未推断聊天中的委托。'+strip(proof.slice(0,3).join(' '))+(dates.notes?'。日期待核实 '+dates.notes:''),
  fileIndexes:[i],fileEvidence:[{fileIndex:i,source:'local',title,requirement:strip(proof[0])}],correction:/延期通知|补充通知|更正通知/.test(line)}
}
class LocalAnalyzer{
 constructor(c,log,gate){this.c=c;this.log=log;this.gate=gate}
 async analyze(rec,onText){
  const warnings=[...(rec.warnings||[])],records=[]
  for(const [i,f] of rec.files.entries()){
   if(!/\.(docx?|xlsx|pptx|pdf|txt|png|webp|jpe?g)$/i.test(f.name)){warnings.push('此格式无法解析，需复核');continue}
   await this.gate?.()
   const prefix='第'+(i+1)+'份材料'
   let unsafe=false
   try{
    this.log('正在本机识别'+prefix)
    let batch=0,scanned=0
    const inserts=[],blurred=[]
    const onBatch=async images=>{
     batch++
     for(const picture of images){
      await this.gate?.()
      this.log(prefix+' · 第'+batch+'批 · 正在本机识别'+picture.label)
      const img=Buffer.from(picture.data.split(',')[1]||'','base64')
      if(!img.length)throw Error('识别副本异常')
      const scan=await pictureText(img,i)
      if(privateFile.test(scan.text.replace(/\s/g,''))){
       unsafe=true
       throw Error('私人资料')
      }
      if(scan.confidence<50||scan.text.trim().length<12){
       blurred.push({label:picture.label,topic:topic.test(scan.text)})
       continue
      }
      if((scanned+=scan.text.length)>240000)throw Error('识别文字过长')
      inserts.push({offset:picture.offset,text:scan.text})
     }
    }
    const parts=await Analyzer.readFile(f.name,f.buffer,true,true,{local:true,onBatch})
    for(const warning of parts.warnings)warnings.push(prefix+' · '+warning)
    // Never publish a partial extraction after a decode or size failure.
    if(parts.warnings.some(s=>/无法解析|超限|结构异常|图片头无法读取/.test(s)))continue
    const uncertain=blurred.filter(x=>!parts.text||x.topic)
    if(uncertain.length){
     const labels=uncertain.slice(0,3).map(x=>x.label).join('、')
     warnings.push(prefix+' · '+labels+(uncertain.length>3?'等'+uncertain.length+'处':'')+'模糊或文字不足，待核实，未采用该图的文字')
    }
    const text=parts.text||''
    const fragments=[]
    let pos=0
    for(const {offset, text:scan} of inserts){
     const at=Number.isInteger(offset)?Math.min(text.length,Math.max(pos,offset)):text.length
     if(at>pos)fragments.push(text.slice(pos,at))
     fragments.push(scan)
     pos=at
    }
    fragments.push(text.slice(pos))
    const body=fragments.join('\n')
    if(onText&&body.trim()&&!privateFile.test(body.replace(/\s/g,'')))onText(i,body)
    const r=readNotice(body,i)
    if(r){if(f.rendered)r.备注+=' 图片为页面副本。';if(f.fromZip)r.备注+=' 来自压缩包内已核对的材料。';records.push(r)}
    else if(topic.test(body.replace(/\s/g,''))||parts.imageCount&&body.trim())warnings.push(prefix+'未同时识别到明确通知标题和要求，待核实，请查看原件，暂未上传')
   }catch(e){
    await this.gate?.()
    if(unsafe)warnings.push(prefix+'可能包含私人资料，已跳过，未上传')
    else warnings.push(prefix+(e.message==='识别文字过长'?'识别文字超限，超过 24 万字，待核实，未上传':'附件解析未完成，未上传该附件'))
   }
  }
  return {records,warnings:[...new Set(warnings)]}
 }
}
class LocalBook{
 constructor(c,db){this.c=c;this.db=db;this.key='disk|'+hash(c.archiveDir)+'|'}
 async init(headers){this.h=headers}
 async read(tab){return this.db.get(this.key+tab,[])}
 async write(tab,row,existing){
  const a=await this.read(tab)
  if(existing)Object.assign(a[existing._row-2],row)
  else a.push({...row,_row:a.length+2})
  this.db.set(this.key+tab,a);this.export(tab,a)
 }
 async replaceView(tab,items){
  if(![DUE,HOT].includes(tab))throw Error('非统计表')
  this.db.set(this.key+tab,items);this.export(tab,items)
 }
 export(tab,rows){
  const quote=s=>'"'+String(s??'').replace(/^(\s*[=+\-@])/,"'$1").replaceAll('"','""')+'"'
  const cols=this.h[tab]
  const out=[cols,...rows.map(o=>cols.map(c=>o[c]))].map(line=>line.map(quote).join(',')).join('\r\n')
  const dir=path.join(this.c.archiveDir,'助手生成的表格')
  fs.mkdirSync(dir,{recursive:true})
  const file=path.join(dir,tab+'.csv')
  fs.writeFileSync(file+'.tmp','\ufeff'+out,'utf8');fs.renameSync(file+'.tmp',file)
 }
}
module.exports={LocalAnalyzer,LocalBook,readNotice,ocr,terminate}
