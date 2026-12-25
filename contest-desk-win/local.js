'use strict'
const path=require('node:path'),fs=require('node:fs')
const Analyzer=require('./analyzer.js')
const {MAIN,DUE,HOT,Q,hash}=require('./engine.js')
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
 const raw=cleanText(text)
 const compactHead=raw.slice(0,700).replace(/\n/g,'')
 const title=compactHead.match(/关于(?:举办|开展|组织|举行|印发|转发|做好)[^，,。:；;]{4,94}?的通知/)?.[0]
 const src=raw.replace(/(的通知|活动方案|竞赛规程|征稿启事|实施方案)(?=[^，。、\n])/g,'$1\n').split(/[\n。；;]+/).flatMap(t=>t.trim().match(/.{1,400}/gu)||[]).filter(Boolean)
 const lines=[]
 if(title&&topic.test(title)&&!src.includes(title))lines.push(title)
 for(let i=0;i<src.length;i++){
  let s=src[i]
  if(s.length<=75&&!specific(s)){
   for(let n=0;n<2&&i+1<src.length;n++){
    const next=src[i+1],both=s+next
    if(!next||next.length>160||heading.test(next)||/^[一二三四五六七八九十\d]+[.、]/.test(next))break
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
 const proof=lines.filter(specific)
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
 const date=re=>{
  const s=lines.find(x=>re.test(x)&&/截止|截至|最迟|前提交|之前|报送时间|截止日期/.test(x))
  if(!s)return ''
  const values=[...s.matchAll(/(20\d\d)[年./-](\d\d?)[月./-](\d\d?)(?:日)?(?:[ T]?(\d\d?)[:：](\d\d))?/g)]
  const m=values.at(-1)
  return m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')+(m[4]?' '+m[4].padStart(2,'0')+':'+m[5]:''):''
 }
 const area=title.replace(/^.*?(?:20\d\d年度?|第[一二三四五六七八九十百0-9]+届)/,'').replace(/^[《“「]+/,'')
 const region=area.match(/^([\u4e00-\u9fff]{2,7}?(?:省|自治区))?([\u4e00-\u9fff]{2,6}?市)?([\u4e00-\u9fff]{2,6}?(?:区|县))?/)
 return {比赛名称:title,比赛年份:year,省份:region?.[1],城市:region?.[2],区县:region?.[3],
  主办单位:take(/^主办(单位)?[:：]/).replace(/^主办(单位)?[:：]/,''),参赛对象:take(/参赛对象|参评对象|参赛范围|活动对象|展示对象|参加对象|参与对象|参加人员|展示人员/),
  比赛主题:take(/比赛主题|征文主题|活动主题/),需要制作的内容:take(/提交|需交|报送|教案|设计稿|征文|课件|PPT|文稿|视频|演讲稿|作品要求|参赛材料/i),
  必做及选做关系:take(/任选|选[一二三四五六\d]|均须|均需|必交|可选|必须|选报/),
  '字数、页数及时长要求':take(/字数|\d+字|页数|分钟|时长|秒以内/),文件格式及排版要求:take(/格式|字号|排版|命名|模板/),
  评分标准:take(/评分|评审标准/),报名截止时间:date(/报名/),作品提交截止时间:date(/作品|投稿|材料|交稿|提交|报送/),
  资料完整性:'本机摘录，请对照原件',备注:'本机识别，未推断聊天中的委托。'+strip(proof.slice(0,3).join(' ')),
  fileIndexes:[i],fileEvidence:[{fileIndex:i,source:'local',title,requirement:strip(proof[0])}],correction:/延期通知|补充通知|更正通知/.test(line)}
}
class LocalAnalyzer{
 constructor(c,log){this.c=c;this.log=log}
 async analyze(rec){
  const warnings=[...(rec.warnings||[])],records=[]
  for(const [i,f] of rec.files.entries()){
   if(!/\.(docx?|xlsx|pptx|pdf|txt|png|webp|jpe?g)$/i.test(f.name)){warnings.push('此格式无法解析，需复核');continue}
   try{
    this.log('正在本机识别第 '+(i+1)+' 份材料')
    const parts=await Analyzer.readFile(f.name,f.buffer,true,true)
    warnings.push(...parts.warnings)
    let body=parts.text||''
    let unsafe=false
    for(const picture of parts.images){
      const img=Buffer.from(picture.data.split(',')[1]||'','base64')
      if(!img.length)continue
      const scan=await pictureText(img,i)
      if(privateFile.test(scan.text.replace(/\s/g,''))){unsafe=true;break}
      if(scan.confidence<50||scan.text.trim().length<12){
       if(!parts.text||topic.test(scan.text))warnings.push('第'+(i+1)+'份图片模糊或文字不足，待核实，未采用该图的文字')
       continue
      }
      body+='\n'+scan.text
    }
    if(unsafe)continue
    const r=readNotice(body,i)
    if(r){if(f.rendered)r.备注+=' 图片为页面副本。';if(f.fromZip)r.备注+=' 来自压缩包内已核对的材料。';records.push(r)}
    else if(topic.test(body.replace(/\s/g,''))||parts.images.length&&body.trim())warnings.push('第'+(i+1)+'份材料未同时识别到明确通知标题和要求，待核实，请查看原件，暂未上传')
   }catch{warnings.push('附件解析未完成，未上传该附件')}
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
