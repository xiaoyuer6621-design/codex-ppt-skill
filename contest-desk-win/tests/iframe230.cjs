'use strict'
// Reproduce an empty, lazily populated conversation document in the only large frame.
// The middle list and the header belong to its parent document.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
const rolling=require('../rolling.js')
const surface=require('../surface.js')

async function test(){
 const br=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH,headless:true}:{channel:'msedge',headless:true})
 try{
  const p=await br.newPage({viewport:{width:2125,height:1200},offline:true,acceptDownloads:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent(`<!doctype html><meta charset="utf-8">
   <style>
    body{margin:0;padding-top:225px;font:15px sans-serif;display:grid;grid-template-columns:540px 319px minmax(0,1fr)}
    #clients{height:975px;overflow:auto;scrollbar-width:none}#clients::-webkit-scrollbar{display:none}
    .row{height:76px}.active{background:#e6efff}
    header{height:35px}#bar,#bar span{height:30px}#bar span{display:inline-block;vertical-align:top}
    #large{display:block;border:0;width:1244px;height:884px}
   </style>
   <aside>模拟员工</aside>
   <section id="clients">客户(2)
    <div class="row" data-customer-id="c1">模拟客户甲 @微信</div>
    <div class="row active" data-customer-id="c2">模拟客户乙 @微信</div>
    <div style="height:1600px">${'<iframe srcdoc="组件" width="36" height="36"></iframe>'.repeat(28)}</div>
   </section>
   <main>
    <header>模拟员工 与 模拟客户乙 @微信 的聊天</header>
    <div id="bar"><input placeholder="请输入关键词"><span>消息</span> <span>文件</span> <span>图片</span></div>
    <iframe id="large" srcdoc="<!doctype html><meta charset='utf-8'><style>
     body{margin:0;font:15px sans-serif}section{overflow-y:auto;height:100vh;overscroll-behavior:contain}
     article{height:114px}article.reply{text-align:right}
     .file-card{display:inline-block;width:232px;height:43px;background:#eee}
     </style><section><div style='height:2600px'></div></section>"></iframe>
   </main>`)
  await p.evaluate(()=>{
   window.other=0
   for(const type of ['wheel','click'])document.addEventListener(type,()=>window.other++,true)
   document.querySelector('#clients').addEventListener('scroll',()=>window.other++)
  })
  const lane=p.frameLocator('#large').locator('section')
  await lane.evaluate(async n=>{
   n.scrollTop=n.scrollHeight
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
   const counts=window.report={wheels:0,loads:0,up:0,distance:0,first:0,clicks:[]}
   let prev=n.scrollTop
   const load=()=>{
    if(counts.loads)return
    counts.loads++
    n.setAttribute('aria-busy','true')
    setTimeout(()=>{
     const block=i=>{
      const old=i<4,right=i%2===1
      const name=i===4?'示例附件.pdf':i===5?'回复材料.pdf':i===2?'早期材料.pdf':''
      return '<article class="'+(right?'reply':'query')+'"><time style="color:'+(old?'gray':'red')+'">29-09-'+(old?'08':'09')+' 09:'+String(i).padStart(2,'0')+'</time><div>'+
        (right?'员工示例内容':old?'早期内容':'客户示例内容')+i+'</div>'+
        (name?'<div class="file-card" data-filename="'+name+'"><button id="doc'+i+'">下载</button></div>':'')+'</article>'
     }
     n.innerHTML=Array.from({length:31},(_,i)=>block(i)).join('')
     n.querySelector('#doc4').onclick=()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob(['%PDF-1.5 embedded sample'],{type:'application/octet-stream'}))
      a.download='示例附件.pdf'
      a.click()
     }
     n.scrollTop=n.scrollHeight
     prev=n.scrollTop
     n.removeAttribute('aria-busy')
    },1050)
   }
   document.addEventListener('click',e=>{if(e.isTrusted)counts.clicks.push(e.target.id)})
   n.addEventListener('wheel',e=>{if(e.isTrusted&&e.deltaY<0){counts.wheels++;load()}})
   n.addEventListener('scroll',()=>{
    if(n.scrollTop<prev){
     if(!n.querySelector('time'))counts.first+=prev-n.scrollTop
     counts.up++
     counts.distance+=prev-n.scrollTop
     load()
    }
    prev=n.scrollTop
   })
  })
  const logs=[],b=new Collector({simple:true,historyWait:5,delay:450,selectors:{rows:'.row',chat:'#clients',pin_chat:'1'}},s=>logs.push(s),async()=>{})
  b.p=p;b.live=b.showWindow=true;b.scope={date:'2029-09-09',today:'2029-09-10',customerOnly:true}
  const row=p.locator('.row').nth(1)
  const initial=await rolling.route(b,row)
  assert.ok(initial&&!initial.panel)
  const g=initial.hit.diag
  assert.deepEqual([g.W,g.H,g.left,g.right,g.head,g.bar,g.n,g.frames],[2125,1200,540,859,225,290,0,29])
  await surface.discover(b,row,g)
  assert.deepEqual(b.geometry.命中,[2,2,2])
  assert.deepEqual(b.geometry.大框,[1,1244,884])
  assert.equal(await lane.evaluate(()=>window.report.loads),0)
  const out=[]
  try{for await(const rec of b.trial())out.push(rec)}
  catch(e){console.log(logs,b.geometry,await lane.evaluate(()=>window.report));throw e}
  const state=await lane.evaluate(()=>window.report)
  assert.equal(out.length,1)
  const diag=JSON.stringify({state,logs,warnings:out[0].warnings,geometry:b.geometry})
  assert.equal(state.loads,1,diag)
  assert.ok(state.first>0&&state.wheels>0&&state.up>2&&state.distance>1500,diag)
  assert.deepEqual(state.clicks,['doc4'],diag)
  assert.equal(await p.evaluate(()=>window.other),0)
  assert.equal(await p.locator('#clients').evaluate(n=>n.scrollTop),0)
  assert.deepEqual(out[0].files.map(x=>x.buffer.toString()),['%PDF-1.5 embedded sample'],diag)
  assert.match(out[0].text,/客户示例内容4/)
  assert.match(out[0].text,/客户示例内容30/)
  assert.doesNotMatch(out[0].text,/员工示例内容|早期内容/)
  assert.ok(logs.every(x=>!/模拟客户|客户示例内容|员工示例内容|示例附件/.test(x)))
  console.log('PASS one large frame among 29, actual upward wheel before clocks, delayed loading, correct date and sender, verified PDF bytes, no list movement')
 }finally{await br.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
