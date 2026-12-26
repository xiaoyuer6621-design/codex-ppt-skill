'use strict'
// In the real layout the toolbar may make the outer pane scroll by a few
// pixels. Confirm movement of the list only, plus the three date diagnostics.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {walk}=require('../history.js')
async function run(){
 const browser=await chromium.launch(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH,headless:true}:{channel:'msedge',headless:true})
 try{
  const p=await browser.newPage({viewport:{width:1300,height:850},offline:true})
  await p.route('**/*',r=>r.abort())
  await p.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0}#shell{margin-left:480px;width:682px;height:340px;overflow-y:auto}header{height:44px}#list{height:300px;overflow-y:auto;overscroll-behavior:contain}.msg-item{height:92px}p{margin:0}.time{color:red}</style>'+
   '<section id="shell"><header>导出聊天 下载中心</header><div><div id="list"></div></div></section>')
  const shell=p.locator('#shell'),list=p.locator('#list')
  await list.evaluate(n=>{
   n.innerHTML=Array.from({length:10},(_,i)=>'<div class="msg-item"><span class="time">28-06-'+(i<3?'17':'18')+' 10:0'+i+'</span><p>敏感正文'+i+'</p></div>').join('')
   window.events=0
   n.addEventListener('wheel',e=>{if(e.deltaY<0&&e.isTrusted)window.events++})
  })
  assert.equal(await shell.evaluate(e=>e.scrollHeight-e.clientHeight),4)
  const logs=[],windows=[]
  const b={p,scope:{date:'2028-06-18',today:'2028-06-18'},c:{historyWait:5},gate:async()=>{},log:m=>logs.push(m)}
  await walk(b,shell,async()=>shell,async(q,s)=>{
   assert.equal(await q.getAttribute('id'),'list')
   windows.push(s.top)
   assert.ok(s.day.lines.includes('敏感正文3')&&!s.day.lines.includes('敏感正文2'))
  })
  assert.ok(windows.length>1&&windows.at(-1)>windows[0])
  assert.equal(await shell.evaluate(e=>e.scrollTop),0)
  assert.ok(await p.evaluate(()=>window.events>0))
  assert.ok(logs.some(m=>m.includes('右栏显示 2028-06-17 至 2028-06-18')&&m.includes('可滚动 620 像素')))
  for(const [time,why] of [['','未读到消息时间'],['09:15','只有时分'],['28-06-19 09:15','右栏显示 2028-06-19']]){
   await list.evaluate((n,time)=>n.innerHTML='<div>没有更多消息了</div><div class="msg-item"><span class="time">'+time+'</span><p>敏感正文</p></div>',time)
   await assert.rejects(walk(b,list,async()=>list,async()=>assert.fail('wrong-day capture')),e=>e.historyFailure&&e.message.includes('无法核实')&&e.message.includes(why)&&!e.message.includes('定位聊天')&&e.message.includes('未读取其他日期')&&!e.message.includes('敏感正文'))
  }
  assert.ok(logs.every(m=>!m.includes('敏感正文')))
  console.log('PASS nested chat under 4px scroll wrapper, real wheel, diagnostics and no off-day capture')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
