'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const Collector=require('../collector.js')
const {LocalAnalyzer,terminate}=require('../local.js')
const {enrich}=require('../needs.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1280,height:800},acceptDownloads:true})
  await p.route('**/*',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<!doctype html><style>body{display:grid;grid-template-columns:210px 260px auto}.item{height:70px}#chat{height:285px;overflow:auto}p{height:60px}header{height:38px}</style><aside id="staff" class="active">测试老师</aside><div id="rows"><div class="item" data-customer-id="one">甲方 @微信</div><div class="item active" data-customer-id="two">乙方 @微信</div></div><section><header>测试老师 与 乙方 @微信 的聊天</header><div><span>消息</span> <span>文件</span> <span>图片</span></div><div id="chat"><div>没有更多消息了</div><div data-message-id="1" data-sender="customer">请帮我写一份演讲稿</div><div class="file-card"><a download="模拟资料.txt">下载文件</a></div><p>12:13 确认</p><p>12:15 继续</p><p>12:16 好</p><p>12:20 末尾</p></div></section>'}))
  await p.goto('https://fixture.invalid/')
  await p.evaluate(()=>{
   const chat=document.querySelector('#chat')
   const text='关于举办2027年新苗教学设计大赛的通知\n参赛对象：中小学教师\n作品要求：参赛者须提交演讲稿和PPT课件\n作品提交截止时间：2027年4月9日。'
   chat.querySelector('a').href=URL.createObjectURL(new Blob([text],{type:'text/plain'}))
   chat.scrollTop=chat.scrollHeight
   window.moved=0;document.querySelector('#rows').onclick=()=>window.moved++
  })
  const b=new Collector({simple:true,url:'https://fixture.invalid/',selectors:{staff:'#staff',rows:'.item',chat:'#chat'}},()=>{},async()=>{})
  b.p=p
  const rows=[]
  for await(const rec of b.trial())rows.push(rec)
  assert.equal(rows.length,1)
  const [rec]=rows
  assert.equal(rec.id,'two')
  assert.equal(await p.evaluate(()=>window.moved),0)
  assert.match(rec.text,/演讲稿[\s\S]*末尾/)
  assert.equal(rec.files.length,1)
  const a=await new LocalAnalyzer({},()=>{}).analyze(rec)
  assert.equal(a.records.length,1)
  enrich(a.records,rec)
  assert.equal(a.records[0].客户实际委托内容,'演讲稿')
  assert.equal(a.records[0].作品提交截止时间,'2027-04-09')
  console.log('PASS current customer from bottom, previous requirement, verified file download, local contest analysis, deadline and separate request')
 }finally{await terminate();await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
