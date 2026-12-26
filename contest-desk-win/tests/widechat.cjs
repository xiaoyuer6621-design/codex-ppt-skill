'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
const {messageViewport,parentPane}=require('../viewport.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1600,height:930},offline:true})
  await p.route('**/*',r=>r.abort())
  const feed=Array.from({length:16},(_,i)=>'<div class="msg-item incoming" style="height:115px" data-message-id="m'+i+'"><span class="time" style="color:'+(i<3?'grey':'red')+'">29-08-'+(i<3?'16':'17')+' 09:'+String(i).padStart(2,'0')+'</span><p>'+(i<3?'上一日文字':'当天的内容')+i+'</p></div>').join('')
  await p.setContent(`<!doctype html><meta charset="utf-8">
  <style>body{margin:0;display:grid;grid-template-columns:210px 260px auto}.row{height:68px}header,#tabs{height:38px}
  #live{height:538px;overflow-y:auto}p{margin:0}#drawer{position:fixed;right:0;top:10px;width:310px;height:882px;overflow:auto;background:white}
  iframe{border:0}</style><aside>样例员工</aside><section>客户(2)
  <div class="row" data-customer-id="u1">样例甲@微信</div>
  <div class="row active" data-customer-id="u2">样例乙@微信</div></section>
  <main class="customer-list"><header>样例员工 与 样例乙 @微信 的聊天</header>
  <div id="tabs"><span>消息</span> <span>文件</span> <span>图片</span> <span>语音</span></div>
  <div id="live">${feed}</div></main>
  <aside id="drawer"><div style="height:1030px">${'<iframe width="50" height="60" srcdoc="小工具"></iframe>'.repeat(6)}</div></aside>`)
  const logs=[]
  const b=new Collector({simple:true,historyWait:5,delay:450,selectors:{rows:'.row',chat:'#drawer',pin_chat:'1'}},s=>logs.push(s),async()=>{})
  b.p=p;b.scope={today:'2029-08-18',date:'2029-08-17'};b.live=true;b.showWindow=true
  const target=p.locator('.row').nth(1)
  await p.locator('#live').evaluate(n=>{
   window.ups=0;window.switched=0
   n.scrollTop=980
   n.addEventListener('wheel',e=>{if(e.deltaY<0&&e.isTrusted)window.ups++})
   document.querySelectorAll('.row').forEach(r=>r.onclick=()=>window.switched++)
  })
  const match=await messageViewport(b,target)
  assert.ok(match)
  assert.equal(await match.panel.getAttribute('id'),'live')
  const found=[]
  for await(const rec of b.trial())found.push(rec)
  assert.equal(found.length,1)
  assert.ok(found[0].dayStats.matched)
  assert.match(found[0].text,/当天的内容3/)
  assert.match(found[0].text,/当天的内容15/)
  assert.doesNotMatch(found[0].text,/上一日文字/)
  assert.ok(await p.evaluate(()=>window.ups>0))
  assert.equal(await p.evaluate(()=>window.switched),0)
  assert.equal(await p.locator('#drawer').evaluate(n=>n.scrollTop),0)
  assert.ok(logs.some(m=>m.includes('从当前画面向上翻')))
  assert.ok(logs.every(m=>!/样例乙|上一日文字|当天的内容/.test(m)))
  await p.evaluate(html=>{
   document.querySelector('#drawer').remove()
   const iframe=document.createElement('iframe')
   iframe.id='embedded';iframe.style.cssText='width:100%;height:560px;display:block'
   iframe.srcdoc='<!doctype html><style>body,p{margin:0}</style><div id="feed" style="height:524px;overflow-y:auto">'+html+'</div>'
   document.querySelector('#live').replaceWith(iframe)
  },feed)
  await p.frameLocator('#embedded').locator('#feed').waitFor({timeout:5000})
  const match2=await messageViewport(b,target)
  assert.ok(match2)
  assert.equal(await match2.panel.getAttribute('id'),'feed')
  assert.equal(await (await parentPane(match2.panel)).getAttribute('id'),'embedded')
  let calls=0
  b.read=async (chat,refresh)=>{
   calls++
   assert.equal(await chat.getAttribute('id'),'feed')
   assert.equal(await (await refresh()).getAttribute('id'),'feed')
   return {files:[],text:'',warnings:[]}
  }
  for await(const rec of b.trial())assert.equal(rec.files.length,0)
  assert.equal(calls,1)
  assert.equal(await p.evaluate(()=>window.switched),0)
  console.log('PASS full-size conversation over misleading drawer, active customer, trusted wheel, day bounds and embedded heading')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
