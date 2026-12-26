'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
const rolling=require('../rolling.js')
const surface=require('../surface.js')

async function run(){
 const br=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH,headless:true}:{channel:'msedge',headless:true})
 try{
  const p=await br.newPage({viewport:{width:2125,height:1200},offline:true,acceptDownloads:true})
  await p.route('**/*',r=>r.abort())
  const frames='<iframe srcdoc="工具" width="42" height="42"></iframe>'.repeat(29)
  await p.setContent(`<!doctype html><meta charset="utf-8">
   <style>
    body{margin:0;padding-top:225px;font:15px sans-serif;display:grid;grid-template-columns:540px 319px minmax(0,1fr)}
    #clients{height:975px;overflow:auto;scrollbar-width:none}#clients::-webkit-scrollbar{display:none}
    .row{height:76px}.active{background:#e6efff}
    main{position:relative}header{height:35px}#bar,#bar span{height:30px}#bar span{display:inline-block;vertical-align:top}
    #feed{overflow:auto;height:910px;overscroll-behavior:contain}
    #film{position:absolute;inset:65px 0 0;background:transparent;z-index:3}
    article{height:114px}article.reply{text-align:right}
    .file-card{display:inline-block;width:232px;height:43px;background:#eee}
   </style>
   <aside>示例员工</aside>
   <section id="clients">客户(2)
    <div class="row" data-customer-id="c1">在线样例甲 @微信</div>
    <div class="row active" data-customer-id="c2">在线样例乙 @微信</div>
    <div style="height:1600px">${frames}</div>
   </section>
   <main class="customer-list">
    <header>示例员工 与 在线样例乙 @微信 的聊天</header>
    <div id="bar"><input placeholder="请输入关键词"><span>消息</span> <span>文件</span> <span>图片</span></div>
    <div id="feed"></div><div id="film"></div>
   </main>`)
  await p.evaluate(async()=>{
   const feed=document.querySelector('#feed'),film=document.querySelector('#film')
   const block=i=>{
    const old=i<4,reply=i%2===1
    const file=i===4?'目标资料.pdf':i===5?'回复文件.pdf':i===2?'早期文件.pdf':''
    return '<article class="'+(reply?'reply':'query')+'"><time style="color:'+(old?'gray':'red')+'">29-09-'+(old?'08':'09')+' 10:'+String(i).padStart(2,'0')+'</time><div>'+
     (reply?'员工示例内容':old?'早期内容':'客户示例内容')+i+'</div>'+
     (file?'<div class="file-card" data-filename="'+file+'"><button id="doc'+i+'">下载</button></div>':'')+'</article>'
   }
   feed.innerHTML=Array.from({length:31},(_,i)=>block(i)).join('')
   feed.scrollTop=feed.scrollHeight
   // Finish the initial layout scroll before watching for the assistant.
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
   const s=window.s={up:0,unsafe:0,other:0,download:0,start:feed.scrollTop,first:0}
   let prev=s.start
   feed.addEventListener('scroll',()=>{
    if(feed.scrollTop<prev)s.up++
    prev=feed.scrollTop
    if(film.isConnected){s.first=s.start-prev;film.remove()}
   })
   document.querySelector('#clients').addEventListener('scroll',()=>s.other++)
   document.addEventListener('wheel',e=>{if(!feed.contains(e.target)&&e.target!==film)s.other++})
   document.addEventListener('click',e=>{if(e.isTrusted&&e.target.id!=='doc4')s.unsafe++})
   feed.querySelector('#doc4').onclick=()=>{
    s.download++
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob(['%PDF-1.5 sample'],{type:'application/octet-stream'}))
    a.download='目标资料.pdf';a.click()
   }
  })
  const logs=[],b=new Collector({simple:true,historyWait:5,delay:450,selectors:{rows:'.row',chat:'#clients',pin_chat:'1'}},x=>logs.push(x),async()=>{})
  b.p=p;b.live=b.showWindow=true;b.scope={date:'2029-09-09',today:'2029-09-10',customerOnly:true}
  const row=p.locator('.row').nth(1)
  const initial=await rolling.route(b,row)
  assert.ok(initial&&!initial.panel)
  const g=initial.hit.diag
  assert.deepEqual([g.W,g.H,g.left,g.right,g.head,g.bar,g.n,g.frames],[2125,1200,540,859,225,290,0,29])
  const candidate=await surface.discover(b,row,g)
  assert.equal(await candidate?.panel.getAttribute('id'),'feed',JSON.stringify(b.geometry))
  assert.equal(await p.locator('#film').count(),1)
  const out=[]
  try{for await(const rec of b.trial())out.push(rec)}catch(e){console.log(logs,b.geometry);throw e}
  const state=await p.evaluate(()=>window.s)
  assert.equal(out.length,1)
  assert.ok(state.first>0&&state.up>2,JSON.stringify({state,logs}))
  assert.equal(await p.locator('#film').count(),0)
  assert.equal(state.other,0)
  assert.equal(state.unsafe,0)
  assert.equal(state.download,1,JSON.stringify({state,logs,warnings:out[0].warnings}))
  assert.deepEqual(out[0].files.map(x=>x.buffer.toString()),['%PDF-1.5 sample'])
  assert.match(out[0].text,/客户示例内容4/)
  assert.doesNotMatch(out[0].text,/员工示例内容|早期内容/)
  assert.ok(logs.every(x=>!/在线样例|员工示例内容|客户示例内容|目标资料/.test(x)))
  assert.equal(await p.locator('#clients').evaluate(n=>n.scrollTop),0)
  // A second page shape keeps the same verified header and customer.
  await p.evaluate(()=>{
   const host=document.createElement('demo-chat')
   host.style.display='block'
   document.querySelector('#feed').replaceWith(host)
   const outer=host.attachShadow({mode:'open'})
   outer.innerHTML='<demo-pane style="display:block"></demo-pane>'
   const inner=outer.firstElementChild.attachShadow({mode:'open'})
   inner.innerHTML='<section style="height:910px;overflow:auto" id="deepFeed"><article style="height:3100px"><time style="color:red">29-09-09 13:10</time><div>模拟内容</div></article></section>'
  })
  const deep=await surface.discover(b,row,g)
  assert.equal(await deep?.panel.getAttribute('id'),'deepFeed',JSON.stringify(b.geometry))
  assert.equal(b.geometry.路径,3)
  console.log('PASS zero rolling candidates, transparent sibling, 29 small frames, real upward scrolling, guarded PDF and nested open roots')
 }finally{await br.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
