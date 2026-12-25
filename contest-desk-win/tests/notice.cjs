'use strict'
// Synthetic OCR transcripts only. No private files or AI/Feishu requests.
const assert=require('node:assert/strict')
const {readNotice,LocalAnalyzer}=require('../local.js')
const Analyzer=require('../analyzer.js')
const title='关 于 举 办 ２ ０ ２ ８ 年 云 松 教 学 技 能\n主 题 展 示 交\n流 活 动 的 通 知'
const content='一、展 示 对 象\n全 市 中 小 学 教 师\n二、材 料 要 求：\n请 提 交 教 学 设 计 和 说 课 课 件。\n材 料 提 交 截 止 时 间：２０２８ 年 ３ 月 ７ 日。'
const body=title+'\n'+content
const fixture='关于举办2027年新苗教学设计大赛的通知\n参赛对象：中小学教师\n作品要求：参赛者须提交演讲稿和PPT课件\n作品提交截止时间：2027年4月9日。'
async function run(){
 const r=readNotice(body,3)
 assert.ok(r)
 assert.equal(r.比赛名称,'2028年云松教学技能主题展示交流活动')
 assert.equal(r.比赛年份,'2028')
 assert.match(r.参赛对象,/全市中小学教师/)
 assert.match(r.需要制作的内容,/教学设计和说课课件/)
 assert.equal(r.作品提交截止时间,'2028-03-07')
 assert.deepEqual(r.fileIndexes,[3])
 assert.match(r.fileEvidence[0].requirement,/教师|提交/)
 assert.equal(readNotice(fixture,1).作品提交截止时间,'2027-04-09')
 assert.ok(readNotice('关于举办2027年新苗教学设计大赛的通知\n参赛要求：参赛者须提交教学设计和演示课件。',0))
 assert.ok(readNotice('关于举办云杉教师展示交流活动的通知\n请每位教师上传一份教学设计和视频。',0))
 for(const x of [title,content,title+'\n活动要求：待定',title+'\n活动要求：详见附件',body+'\n试制版 １３ 元／页',body+'\n文稿代写',body+'\n报 价 单',body+'\n付款成功',body+'\n客户：请参考比赛通知完成', '麻烦安排一下比赛课件','关于举办日常茶话会的通知\n活动对象：全校教师'])assert.equal(readNotice(x,0),null,x)
 const old=Analyzer.readFile
 try{
  Analyzer.readFile=async(name,b)=>({text:b.toString(),images:[],warnings:[]})
  const ai=new LocalAnalyzer({},()=>{})
  const rec={text:fixture+'\n请参考比赛通知完成。',files:[]}
  assert.equal((await ai.analyze(rec)).records.length,0)
  const add=text=>rec.files.push({name:'合成材料.txt',buffer:Buffer.from(text)})
  add(title);add(content)
  const split=await ai.analyze(rec)
  assert.equal(split.records.length,0,'never borrow missing details from another file or chat')
  assert.match(split.warnings.join(''),/待核实/)
  add(body);add(fixture)
  assert.deepEqual((await ai.analyze(rec)).records.map(x=>x.fileIndexes),[[2],[3]])
 }finally{Analyzer.readFile=old}
 console.log('PASS wrapped Chinese notice, OCR whitespace, proof per file, no cross-file/chat inference, price and privacy exclusions')
}
run().catch(e=>{console.error(e);process.exitCode=1})
