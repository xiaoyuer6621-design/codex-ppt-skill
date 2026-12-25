'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
const {switchAndRead}=require('../conversation.js')
const {LocalAnalyzer,terminate}=require('../local.js')
async function test(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1250,height:850},acceptDownloads:true})
  const network=[]
  const doc='关于举办2028年山谷教学设计大赛的通知\n参赛对象：中小学教师\n作品要求：须提交课件和教案\n作品提交截止时间：2028年9月20日。'
  await p.route('**/*',r=>{
   if(r.request().url().endsWith('/old.txt')){network.push('old');return r.abort()}
   if(r.request().url().endsWith('/new.txt')){network.push('new');return r.fulfill({contentType:'text/plain',body:doc})}
   return r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><style>body{display:grid;grid-template-columns:185px 280px auto;margin:0}.row{height:60px}header{height:40px}.msg-item{min-height:68px}#chat{height:405px;overflow-y:auto}</style><aside>测试员工</aside><div id="list"><div class="row active" data-customer-id="a">演示甲 @微信</div><div class="row" data-customer-id="b">演示乙 @微信</div></div><section><header>模拟员工 与 演示甲 @微信 的聊天</header><div><span>消息</span> <span>图片</span></div><div id="chat"><p>10:10 初始客户</p></div></section>'})
  })
  await p.goto('https://test.invalid/')
  await p.evaluate(()=>{
   const chat=document.querySelector('#chat'),rows=document.querySelectorAll('.row')
   window.events={old:0,new:0,up:0}
   chat.addEventListener('wheel',e=>{if(e.isTrusted&&e.deltaY<0)window.events.up++})
   rows[1].onclick=()=>{
    rows[0].classList.remove('active');rows[1].classList.add('active')
    document.querySelector('header').innerText='模拟员工 与 演示乙 @微信 的聊天'
    setTimeout(()=>{
     const msg=(time,html)=>'<div class="msg-item incoming"><span class="time">'+time+'</span><div>'+html+'</div></div>'
     const older=Array.from({length:10},(_,i)=>msg('28-08-16 11:1'+i,'历史内容')).join('')
     chat.innerHTML=older+msg('28-08-16 22:30','<a href="/old.txt">旧资料.txt</a><div class="file-card" data-filename="旧档.pdf"><button id="prior">下载</button></div><canvas width="150" height="85" class="preview-image"></canvas>')+
       msg('28-08-17 08:20','请参考这份要求<div class="file-card" data-filename="资料.pdf"><button id="current">下载</button></div><a href="/new.txt">当日比赛通知.txt</a><canvas width="175" height="91"></canvas>')+
       Array.from({length:7},(_,i)=>msg('今天 10:0'+i,'目标消息'+i)).join('')+msg('今天 16:30','截止时间 2028-08-19 12:30')
     document.querySelector('#prior').onclick=()=>window.events.old++
     document.querySelector('canvas').addEventListener('click',()=>window.events.old++)
     document.querySelector('#current').onclick=()=>{
       window.events.new++
       const a=document.createElement('a')
       a.href=URL.createObjectURL(new Blob(['%PDF-DAY']))
       a.download='资料.pdf';document.body.append(a);a.click();a.remove()
     }
     chat.scrollTop=chat.scrollHeight
    },750)
   }
  })
  const logs=[],b=new Collector({url:'https://test.invalid/',simple:true,selectors:{rows:'.row',chat:'#chat'}},m=>logs.push(m),async()=>{})
  b.p=p;b.scope={today:'2028-08-17',date:'2028-08-17'};b.delay=460
  const trial=await switchAndRead(b,p.locator('.row').nth(1),'b',{first:false,last:null,preview:true})
  assert.ok(trial.rec,trial.error||logs.join('|'))
  assert.equal(trial.rec.files.length,0)
  assert.ok(trial.rec.dayStats.screens>1)
  assert.equal(trial.rec.dayStats.first,'08:20')
  assert.equal(trial.rec.dayStats.last,'16:30')
  assert.ok(await p.evaluate(()=>window.events.up>0&&window.events.old===0&&window.events.new===0))
  assert.deepEqual(network,[])
  const rec=await b.read(p.locator('#chat'),async()=>p.locator('#chat'))
  assert.match(rec.text,/目标消息6/)
  assert.match(rec.text,/截止时间/)
  assert.doesNotMatch(rec.text,/历史内容|旧资料|旧档/)
  assert.equal(rec.imageStats.found,1)
  assert.equal(rec.imageStats.obtained,1,JSON.stringify(rec.imageStats))
  assert.deepEqual(network,['new'])
  assert.ok(await p.evaluate(()=>window.events.old===0&&window.events.new===1))
  assert.equal(rec.files.length,3,rec.warnings.join(','))
  const txt=rec.files.find(x=>x.name.endsWith('.txt'))
  assert.equal(txt.buffer.toString(),doc)
  const result=await new LocalAnalyzer({},()=>{}).analyze({files:[txt],warnings:[]})
  assert.equal(result.records[0].作品提交截止时间,'2028-09-20')
  console.log('PASS actual customer change and trusted wheel in read-only check, one date for messages, images, buttons and links, separate future deadline')
 }finally{await terminate();await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
