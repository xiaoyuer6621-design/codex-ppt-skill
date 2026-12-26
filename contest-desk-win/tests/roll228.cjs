'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
async function run(){
 const br=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await br.newPage({viewport:{width:1650,height:940},offline:true,acceptDownloads:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent(`<!doctype html><meta charset="utf-8">
   <style>
    body{margin:0;font:15px sans-serif;display:grid;grid-template-columns:231px 302px 1fr;padding-top:129px}
    header,#bar{height:45px} #feed{overflow:auto;height:611px;overscroll-behavior:contain}
    .row{height:76px}.active{background:#e6efff}#clients{height:701px;overflow-y:auto}
    article{height:114px}article time{color:#e21414}article.reply{text-align:right}
    .file-card{display:inline-block;width:232px;height:43px;background:#eee}
   </style>
   <aside>示例员工</aside><section id="clients">客户(2)
    <div class="row" data-customer-id="c1">在线样例甲 @微信</div>
    <div class="row active" data-customer-id="c2">在线样例乙 @微信</div>
    <div style="height:760px">${'<iframe srcdoc="工具" width="46" height="46"></iframe>'.repeat(7)}</div>
   </section>
   <main class="customer-list">
    <header>示例员工 与 在线样例乙 @微信 的聊天</header>
    <div id="bar"><input placeholder="请输入关键词"><span>消息</span> <span>文件</span> <span>图片</span></div>
    <div id="feed"><textarea hidden></textarea><div style="height:2000px"></div></div>
   </main>`)
  await p.evaluate(()=>{
   const feed=document.querySelector('#feed')
   feed.scrollTop=feed.scrollHeight
   window.s={up:0,other:0,download:0,unsafe:0}
   document.addEventListener('wheel',e=>{if(!feed.contains(e.target))s.other++})
   document.querySelectorAll('.row').forEach(n=>n.onclick=()=>s.unsafe++)
   feed.addEventListener('wheel',e=>{
    if(!e.isTrusted||e.deltaY>=0||++s.up>1)return
    feed.setAttribute('aria-busy','true')
    setTimeout(()=>{
     const block=(i)=>{
      const day=i<4?'08':'09',reply=i%2===1
      const card=i===4||i===5||i===2
      const name=i===4?'目标资料.pdf':i===5?'回复文件.pdf':'早期文件.pdf'
      return '<article class="'+(reply?'reply':'query')+'"><time style="color:'+(i<4?'gray':'red')+'">29-09-'+day+' 10:'+String(i).padStart(2,'0')+'</time><div>'+(reply?'员工示例内容':i<4?'早期内容':'客户示例内容')+i+'</div>'+
       (card?'<div class="file-card" data-filename="'+name+'"><button id="doc'+i+'">下载</button></div>':'')+'</article>'
     }
     feed.innerHTML='<textarea hidden></textarea>'+Array.from({length:21},(_,i)=>block(i)).join('')
     feed.querySelector('#doc2').onclick=feed.querySelector('#doc5').onclick=()=>window.s.unsafe++
     feed.querySelector('#doc4').onclick=()=>{
      window.s.download++
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob(['%PDF-1.5 sample'],{type:'application/octet-stream'}))
      a.download='目标资料.pdf';a.click()
     }
     feed.scrollTop=feed.scrollHeight
     feed.removeAttribute('aria-busy')
    },1060)
   })
  })
  const logs=[]
  const b=new Collector({simple:true,historyWait:5,delay:450,selectors:{rows:'.row',chat:'#clients',pin_chat:'1'}},s=>logs.push(s),async()=>{})
  b.p=p;b.live=b.showWindow=true;b.scope={date:'2029-09-09',today:'2029-09-10',customerOnly:true}
  const out=[]
  try{for await(const rec of b.trial())out.push(rec)}catch(e){console.log(logs);throw e}
  const state=await p.evaluate(()=>window.s)
  assert.equal(out.length,1)
  assert.equal(state.other,0)
  assert.equal(state.unsafe,0)
  assert.ok(state.up>2,JSON.stringify({state,logs}))
  assert.equal(state.download,1,JSON.stringify({state,logs,warnings:out[0].warnings}))
  assert.deepEqual(out[0].files.map(x=>x.buffer.toString()),['%PDF-1.5 sample'])
  assert.doesNotMatch(out[0].text,/员工示例内容|早期内容/)
  assert.match(out[0].text,/客户示例内容20/)
  assert.ok(logs.every(x=>!/在线样例|员工示例内容|客户示例内容|目标资料/.test(x)))
  assert.equal(await p.locator('#clients').evaluate(n=>n.scrollTop),0)
  await p.locator('#feed').evaluate(n=>{n.innerHTML='<article class="reply"><time>29-09-08 12:55</time>较早</article><article class="reply"><time>29-09-09 09:01</time>示例回复<div class="file-card" data-filename="忽略.pdf"><button>下载</button></div></article>';n.querySelector('button').onclick=()=>s.unsafe++})
  for await(const rec of b.trial()){
   assert.equal(rec.text,'');assert.equal(rec.files.length,0)
   assert.ok(rec.dayStats.staff&&!rec.dayStats.customer)
   assert.ok(!rec.warnings.some(w=>w.includes('聊天内容为空')))
  }
  assert.equal(await p.evaluate(()=>window.s.unsafe),0)
  // An unusual semantic scroll container is only revealed by a real scroll event.
  await p.evaluate(()=>{
   const old=document.querySelector('#feed')
   const n=document.createElement('article')
   n.id='feed'
   old.replaceWith(n)
   n.innerHTML='<div style="height:2400px"></div>'
   n.scrollTop=n.scrollHeight
  })
  const roll=require('../rolling.js'),row=p.locator('.row').nth(1)
  roll.reset(b)
  assert.ok(!(await roll.route(b,row)).panel)
  await roll.measure(b,row)
  assert.ok(roll.tracked(b),JSON.stringify(logs.slice(-4)))
  assert.equal(await (await roll.route(b,row)).panel.getAttribute('id'),'feed')
  assert.equal(await p.locator('#clients').evaluate(n=>n.scrollTop),0)
  console.log('PASS fallback identifies an unclassified viewport by the scroll event on the right')
  console.log('PASS wheel before clocks exist, lazy replacement, left-only selected date PDF, no outgoing or old attachment clicks, no employee-only false error')
 }finally{await br.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
