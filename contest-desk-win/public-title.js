'use strict'
// Input is OCR from one customer image, never the conversation. Only .query
// is suitable for a network request. Keep the exact title/identity on-device.
const restricted=/转账成功|付款成功|付款码|收款码|银行账号|身份证号|支付密码|校验码|验证码|订单编号|聊天记录|个人简历|报价单|价目表|代做|代写|接单|客户[:：]|客服[:：]|尾款|定金|麻烦帮我|(?:电话|手机|微信号?|QQ|联系人|客户姓名|姓名|账号|密码|住址)[:：][^\n，,。]{2,}|[¥￥]\d|\d{3,8}[- ]?\d{7,}|[\w.+-]{1,100}@[\w.-]{1,240}\.[a-z]+/i
const unsafeTitle=/老师|同学|先生|女士|好友|姓名|个人|签名|微信|电话|地址|联系|班级|咨询|报价|客户|客服|担任|收费|网址|扫码|账号|报名表|申报表|汇总表|登记表|获奖|结果|名单|公示|选手|参赛人|参加者|承诺书|代写|付费|活动链接|怎么|请问|帮我|转发给|文件要求|比赛要求|参赛要求|待定|详情|宣传稿|攻略|范文|样例|范例|通知模板|代办|(?:https?|www|wxid|qq|weixin)/i
const event=/大赛|比赛|比武|竞赛|技能赛|说课赛|联赛|选拔赛|征文|评选|评比|评优|展评|征集|遴选|征稿|展示(?:与|暨)?交流(?:活动|会)|教学(?:技能|成果|能力)展示活动/
const ending=/(?:大赛|比赛|比武|竞赛|技能赛|说课赛|联赛|选拔赛|征文|评选|评比|评优|展评|征集|遴选|征稿|展示|交流会|活动)(?:初赛|复赛|决赛)?$/
const suffix=/(?:的?通知|的?公告|的?实施方案|的?工作方案|的?方案|活动方案|启事|章程|规程|参赛指南)$/
const editionRE=/第([一二三四五六七八九十百零〇两0-9]{1,5})届/g
const location=/^([\u4e00-\u9fff]{2,7}?(?:省|自治区|特别行政区))?([\u4e00-\u9fff]{2,7}?(?:市|自治州|地区))?([\u4e00-\u9fff]{2,7}?(?:区|县|旗))?/
const places=('全国 全省 全市 全区 全县 中国 北京市 天津市 上海市 重庆市 河北省 山西省 内蒙古自治区 辽宁省 吉林省 黑龙江省 江苏省 浙江省 安徽省 福建省 江西省 山东省 河南省 湖北省 湖南省 广东省 广西壮族自治区 海南省 四川省 贵州省 云南省 西藏自治区 陕西省 甘肃省 青海省 宁夏回族自治区 新疆维吾尔自治区 香港特别行政区 澳门特别行政区 台湾省 石家庄市 太原市 呼和浩特市 沈阳市 长春市 哈尔滨市 南京市 杭州市 合肥市 福州市 南昌市 济南市 郑州市 武汉市 长沙市 广州市 南宁市 海口市 成都市 贵阳市 昆明市 拉萨市 西安市 兰州市 西宁市 银川市 乌鲁木齐市 深圳市 厦门市 宁波市 苏州市 青岛市 大连市').split(' ')
// Do not forward unrecognized spans, including arbitrary quoted text,
// identifiers, unverified names, addresses, personal information or URLs.
const terms=('幼儿园 学前教育 幼教 幼儿 义务教育 中小学 小学 初中 中学 高中 高校 大学 师范生 青少年 少年儿童 中职 高职 职业院校 职业教育 职业技能 本科 研究生 学生 教师 师生 青年 骨干 新秀 辅导员 班主任 校长 教研员 教研 师德师风 师德 班会 班级管理 德育 语文 数学 英语 科学 物理 化学 生物 历史 地理 音乐 美术 艺术 体育 信息技术 信息化 人工智能 数字化 数字 提升 教育数字化 数字教育 中华优秀传统文化 传统文化 爱国主义 法治 安全教育 家庭教育 特殊教育 基础教育 素质教育 心理健康 劳动教育 课程思政 思政 课程 课标 核心素养 创新 实践 应用 综合 素养 课堂 教学 教育 能力 技能 成果 主题 优质课 优秀 精品课 说课 说题 课件 微课 作业设计 单元设计 教案 设计 论文 案例 典型 课例 教具 实验 跨学科 项目化 业务 专业 知识 基本功 技巧 写作 作文 读书 阅读 征文 演讲 朗诵 诵读 讲故事 讲解 辩论 文学 诗歌 书法 绘画 摄影 视频 短视频 科普 文化 科技 创业 作品 海报 文创 创意 PPT AI 大赛 比赛 竞赛 技能赛 说课赛 比武 联赛 选拔赛 评选 评比 评优 展评 征集 遴选 征稿 展示 交流 活动 会').split(' ').sort((a,b)=>b.length-a.length)
const keywords=new RegExp(terms.join('|'),'g')
const unique=a=>[...new Set(a)]
function cleaned(text){
 if(typeof text!=='string'||text.length>260000)return ''
 return text.normalize('NFKC').toUpperCase().replace(/\r\n?/g,'\n').replace(/[^\S\n]|[\u200b-\u200f\u2060\ufeff《》“”‘’「」〈〉【】"']/gu,'')
}
function serial(s){
 if(/^\d{1,3}$/.test(s))return String(Number(s)||'')
 const d=x=>'零一二三四五六七八九'.indexOf(x)
 const m=s.replace(/两/g,'二').match(/^([一二三四五六七八九]?)(十?)([一二三四五六七八九]?)$/)
 if(!m||!m[2]&&m[1]&&m[3])return ''
 return String(m[2]?(d(m[1])||1)*10+d(m[3]):d(m[1]||m[3]))
}
function parse(title){
 title=title.replace(/^(?:关于)?(?:组织开展|组织举办|举办|开展|举行|组织|印发|转发|做好)/,'').replace(suffix,'').replace(/(?:活动方案|实施方案|工作方案|方案|章程|规程)$/,'')
 if(title.length<6||title.length>85||!/^[\p{Script=Han}A-Z0-9·+()—-]+$/u.test(title)||!event.test(title)||!ending.test(title)||unsafeTitle.test(title))return null
 const years=unique(title.match(/20\d\d/g)||[])
 const editions=unique([...title.matchAll(editionRE)].map(m=>serial(m[1])))
 if(years.length>1||editions.length>1||editions.includes('')||(!years.length&&!editions.length))return null
 const core=title.replace(/20\d\d(?:年度?|学年)?/g,'').replace(editionRE,'').replace(/[·()—-]/g,'')
 if(core.length<5||/\d|[A-Z]{5,}/.test(core))return null
 const area=core.match(location)?.[0]||''
 const year=years[0]||'',edition=editions[0]||''
 return {title,year,edition,area,core}
}
function extract(src,ocr=false){
 if(!src||!event.test(src.replace(/\n/g,'')))return null
 const seen=[]
 const add=title=>{const o=parse(title);if(o&&!seen.some(p=>p.core===o.core&&p.year===o.year&&p.edition===o.edition))seen.push(o)}
 // Rejoin wrapped formal headings only. Never join arbitrary body lines.
 const head=src.replace(/\n/g,'')
 for(const m of head.matchAll(/关于(?:组织开展|组织举办|举办|开展|举行|组织|印发|转发|做好)[^，,。;:!?、]{4,90}?的(?:通知|公告)/g)){
  add(m[0]);if(seen.length>1)return null
 }
 for(const line of src.split(/[\n。;]/)){
  if(line.length>100||!event.test(line))continue
  let name=line.replace(/^(?:活动名称|比赛名称|竞赛名称|赛事名称|文件标题|通知标题|附件\d*):/,'')
  if(ocr)name=name.replace(/(?:报名表|推荐表|申报表|参赛作品登记表)$/,'')
  if(name.includes('关于')&&seen.some(v=>name.includes(v.title)))continue
  if(seen.some(v=>v.title.includes(name)))continue
  add(name);if(seen.length>1)return null
 }
 const item=seen[0]
 if(!item)return null
 if(!item.area){
  const authority=src.slice(0,650).match(/(?:^|\n)(?:主办单位:|主办:)?([\u4e00-\u9fff]{2,16}?(?:省|市|县|区|旗))教育(?:厅|局|委员会)(?:关于|\n|$)/)
  if(authority)item.area=authority[1]
 }
 return item
}
function queryFor(text){
 const src=cleaned(text)
 if(!src||restricted.test(src))return null
 const o=extract(src,true)
 if(!o)return null
 let place='',rest=o.area||o.core
 // A geographic prefix not on the public-name list stays local. It is
 // still required to match when verifying a downloaded notice.
 for(let i=0;i<3;i++){
  const p=places.find(x=>rest.startsWith(x))
  if(!p)break
  place+=p;rest=rest.slice(p.length)
 }
 const topic=(o.core.replace(o.area,'').match(keywords)||[]).join('')
 if(!event.test(topic)||topic.length<4||topic.length>60||!topic.replace(/大赛|比赛|竞赛|联赛|活动|评选|评比|展评|征集|展示|交流|遴选|征稿|比武|选拔赛/g,''))return null
 const marker=o.title.match(editionRE)?.[0]||''
 const query=[place,o.year&&o.year+'年',marker,topic,'通知'].filter(Boolean).join(' ')
 return {...o,query}
}
function hasRequirements(text){
 const payload=/教学设计|作业设计|教案|微课|案例|说课|说题|论文|演讲稿|视频|课例|现场展示|课堂实录|征文|稿件|答题|演示文稿|PPT|照片|海报|设计图|报名表|推荐表|课件/
 const detail=/原创|每人|每校|必须|均需|一并|同时|任选|选交|必交|纸质版|电子版|(?:\d+|[一二三四五六七八九十百千]+)(?:字|页|分钟|秒|件|篇|份)|PPTX?|PDF|DOCX?|MP4/
 const action=/提交|制作|上传|录制|撰写|创作|交纳|邮寄|报送|选送|递交|上交|提供|寄送/
 const head=/作品要求|参赛要求|参评要求|参赛材料|报送材料|提交材料|必交材料|征文要求|参赛作品|稿件要求/
 return text.split(/[。;!]/).some(s=>{
  const t=s.replace(/\n/g,'').replace(/^.{1,100}?(?:的通知|的公告|实施方案|活动方案|竞赛规程)/,'')
  if(t.length>2500||/[?]|是否|详见附件|另行通知|另行公布|待定/.test(t))return false
  if(!(head.test(t)||action.test(t)))return false
  const work=t.replace(/必交材料|报送材料|提交材料|参赛材料|参赛作品|作品要求|征文要求|稿件要求/g,'')
  return payload.test(work)&&(action.test(t)||detail.test(t))||/作品|材料/.test(t)&&detail.test(work)
 })
}
function verifyNotice(candidate,text){
 if(!candidate||!candidate.title)return false
 const src=cleaned(text)
 if(!src||/转账成功|付款成功|收款码|报价单|代写|代做|获奖名单公示|获奖结果公示/.test(src))return false
 const doc=extract(src)
 if(!doc?.year||candidate.core!==doc.core||candidate.area&&candidate.area!==doc.area)return false
 if(candidate.year&&candidate.year!==doc.year||candidate.edition&&candidate.edition!==doc.edition)return false
 return hasRequirements(src)
}
module.exports={queryFor,verifyNotice}
