'use strict'
const path=require('node:path'),fs=require('node:fs')
const Analyzer=require('./analyzer.js')
const {MAIN,DUE,HOT,Q,hash}=require('./engine.js')
let worker
async function ocr(buffer){
 const {createWorker}=require('tesseract.js')
 const langPath=path.join(__dirname,'node_modules','@tesseract.js-data','chi_sim','4.0.0_best_int')
 if(!fs.existsSync(path.join(langPath,'chi_sim.traineddata.gz')))throw Error('中文识别组件缺失，请重新完整解压')
 if(!worker)worker=await createWorker('chi_sim',1,{langPath,cacheMethod:'none',gzip:true,logger:()=>{},errorHandler:()=>{}})
 let t
 try{
   const {data}=await Promise.race([worker.recognize(buffer),new Promise((_,no)=>{t=setTimeout(()=>no(Error('图片识别超时')),60000)})])
   return String(data.text||'').replace(/[ \t]+/g,'')
 }catch(e){await terminate();throw e}finally{clearTimeout(t)}
}
async function terminate(){const w=worker;worker=null;if(w)await w.terminate().catch(()=>{})}
const strip=s=>String(s||'').replace(/\b1[3-9]\d{9}\b|[\w.+-]+@[\w.-]+\.\w+|https?:\/\/\S+|\d{14,}/g,'[已隐藏]').replace(/(?:姓名|地址|身份证|手机号|电话|微信|QQ|联系人)[：:].*$/gm,'').trim().slice(0,1500)
const topic=/大赛|比赛|竞赛|征文|评选|评比|展评|征集|评优|教学比武|技能比武|遴选|技能赛|征稿|选拔赛|说课赛|展示交流活动|优秀.{0,15}遴选/
const legal=/大学生|中小学|参赛|展评|遴选|报名|投稿|主办|评审|作品|报送|征集|评选|征文|赛道|征稿|参评/
const privateFile=/收款码|付款码|转账成功|微信支付|付款成功|电子发票|银行账号|身份证号码|交易单号|支付宝账单|报价单|聊天截图|校验码|个人简历/
function readNotice(text,i){
 const lines=text.normalize('NFKC').replace(/[ \t]+/g,'').replace(/(的通知|活动方案|竞赛规程|征稿启事|实施方案)(?=[^，。、\n])/g,'$1\n').split(/[\r\n。；;]+/).flatMap(t=>t.trim().match(/.{1,400}/gu)||[]).filter(Boolean)
 const all=lines.join('\n')
 if(privateFile.test(all)||!topic.test(all)||!legal.test(all))return null
 const proof=lines.filter(x=>/参赛(?:者|选手|教师|人员|单位|团队)?(?:须|应|需|请)|作品(?:须|应|需|限)|提交.{0,25}(?:教学设计|视频|说课|课件|文稿|材料|作品)|参赛对象|参赛要求|报名时间|作品要求|投稿要求|材料要求|报送要求|征文要求|评选范围|评选对象|参赛作品|比赛内容|参赛材料|提交材料|截[止至]|报送时间|参评对象|报送方式|征文主题|活动对象|参赛条件|参赛范围|参赛资格|征集对象|作品报送|比赛时间|报名方式|报送内容|遴选要求|参评要求|参评材料|材料报送|作品提交|评比要求|赛项设置|评审标准|比赛形式|评选条件|征稿要求|比赛要求|评分标准|作品形式/.test(x))
 if(!proof.length||!/(参赛|作品|投稿|报送|报名|征文|评选|评审|参评)/.test(all))return null
 if(!proof.some(x=>x.length>=7&&/[:：].{2}|须|应|需|请|要求.{2}|提交.{2}|\d.{0,5}[月日点时分]/.test(x))&&!lines.some((x,i)=>proof.includes(x)&&/提交|报送|字数|参赛|作品|教学设计|材料|报名|20\d\d年/.test(lines[i+1]||'')))return null
 const candidates=lines.slice(0,18).filter(x=>x.length>=5&&x.length<=104&&topic.test(x)&&!/客户|总价|¥|￥|咨询|询价|怎么做|需要做|可以做|多少钱|客户要求|稿费|接单|这次比赛|本次比赛|比赛时间[：:]|比赛要求[：:]/.test(x))
 const line=candidates.find(x=>/关于|举办|通知|方案|20\d\d|第.{1,6}届/.test(x))||candidates[0]
 if(!line||!/通知|方案|主办|举办|组委会|主办单位|征稿启事|征文启事|征集启事|大赛章程|参赛指南/.test(all)&&proof.length<2)return null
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
  主办单位:take(/^主办(单位)?[:：]/).replace(/^主办(单位)?[:：]/,''),参赛对象:take(/参赛对象|参评对象|参赛范围/),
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
  const warnings=[...rec.warnings],records=[]
  for(const [i,f] of rec.files.entries()){
   if(!/\.(docx?|xlsx|pptx|pdf|txt|png|webp|jpe?g)$/i.test(f.name)){warnings.push('此格式无法解析，需复核');continue}
   try{
    this.log('正在本机识别第 '+(i+1)+' 份材料')
    const parts=await Analyzer.readFile(f.name,f.buffer,true,true)
    warnings.push(...parts.warnings)
    let body=parts.text||''
    for(const picture of parts.images){
      const img=Buffer.from(picture.data.split(',')[1]||'','base64')
      if(img.length)body+='\n'+await ocr(img)
    }
    const r=readNotice(body,i)
    if(r){if(f.rendered)r.备注+=' 图片为页面副本。';if(f.fromZip)r.备注+=' 来自压缩包内已核对的材料。';records.push(r)}
    else if(topic.test(body))warnings.push('有比赛字样但未找到明确通知和要求，仅本机提示')
    else if(parts.images.length&&body.trim().length<12)warnings.push('图片文字太少，未上传')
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
