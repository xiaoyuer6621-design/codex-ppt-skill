'use strict'
// Offline browser UI. No customer records, cloud calls, or credentials.
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
const {today}=require('../engine.js')
const {proven}=require('../conversation.js')
const markup='<!doctype html><meta charset=utf-8><style>'+
'body{margin:0;font:14px sans-serif}main{display:grid;grid-template-columns:14% 15% 22% 49%;margin-top:50px}section{padding:5px}.list{height:430px;overflow:auto}.staff-item,.client{position:relative;height:31px}.client{height:68px;padding-left:26px;box-sizing:border-box}.client.active{background:#ddf}.tag{position:absolute;left:21%;top:32%;width:58%;height:45%}.avatar{position:absolute;left:0;height:20px;width:20px;background:#ddd}header{height:45px}.content{height:410px;overflow-y:auto}.chat-list{height:420px;overflow:auto} .msg{height:70px}</style>'+
'<main><aside>会话记录</aside><section>按员工<div>会话管理中 (1)</div><div>员工</div><div class="staff list"><div class="staff-item" data-user-id="staff"><i class="avatar"></i>模拟员工 (14)</div></div></section>'+
'<section><div>时间选择：<button class="active">今天</button><button>昨天</button><button>今年</button></div><div><button id=c>客户(14)</button><button>员工(0)</button><button>群聊(0)</button></div>'+
'<div class="clients list">'+Array.from({length:14},(_,i)=>'<article class="client" data-customer-id="demo'+(i+1)+'"><i class="avatar"></i><span>模拟客户'+(i+1)+' @微信</span><div class=tag>标签</div></article>').join('')+'</div></section>'+
'<section><div id=who>模拟员工 与 模拟客户1 @微信 的聊天</div><header><span>消息</span> <span>文件</span> <span>图片</span> <span>语音</span></header>'+
'<section style="position:relative"><div class=chat-list style="position:absolute;pointer-events:none;top:0;right:0;width:90%">固定面板</div>'+
'<div class="content" id=chat><p class=msg>10:11 模拟首条</p></div></section><button id=unsafe>发送</button></section></main>'
async function main(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1500,height:850}})
  await page.setContent(markup)
  await page.evaluate(()=>{
   window.forbidden=0;window.stuck=false
   document.querySelectorAll('.tag,#unsafe').forEach(a=>a.onclick=e=>{e.stopPropagation();window.forbidden++})
   const list=[...document.querySelectorAll('.client')]
   list.forEach((a,i)=>a.onclick=()=>{
    const n=i+1;list.forEach(el=>el.classList.toggle('active',el===a))
    document.querySelector('#who').textContent='模拟员工 与 模拟客户'+n+' @微信 的聊天'
    if(window.stuck&&n===2)return
    const change=()=>{
     const prev=document.querySelector('#chat'),body=prev.cloneNode(false)
     body.innerHTML='<p class=msg>10:12 '+(n===4||n===5?'同样的问候':'测试会话'+n)+'</p>'
     if(n===1||n===7)body.innerHTML+='<a href="/sample.txt">参赛要求.txt</a>'
     prev.replaceWith(body)
    }
    if(n===2)setTimeout(change,3200);else change()
   })
  })
  const logs=[],b=new Collector({simple:true,delay:450,selectors:{staff:'.staff-item',customers:'#c',rows:'.client',chat:'.chat-list'}},t=>logs.push(t),async()=>{})
  b.p=page;b.live=true
  const saved=[]
  b.read=async q=>{const text=await q.innerText();saved.push(text);return {text,files:[],warnings:[]}}
  const all=[]
  for await(const item of b.scan(today()))all.push(item)
  assert.equal(all.length,14)
  assert.equal(all.filter(a=>a.unconfirmed).length,0,JSON.stringify(all.map(r=>r.reason||'-')))
  assert.equal(saved.length,14)
  assert.match(all[1].text,/测试会话2/);assert.ok(!all[1].text.includes('参赛要求'))
  assert.equal(saved[3],saved[4])
  assert.equal(await page.evaluate(()=>window.forbidden),0)
  assert.ok(!logs.join('').includes('模拟客户'))
  console.log('PASS 14 rows, static decoy panel, remounted chat, late second reply, same greetings and inert tag overlays')
  await page.evaluate(()=>window.stuck=true)
  const again=[]
  for await(const record of b.scan(today(),3))again.push(record)
  assert.equal(again[0].id,'demo1')
  assert.equal(again[1].unconfirmed,true)
  assert.ok(!again[1].files&&!again[1].text)
  assert.equal(again[2].id,'demo3');assert.match(again[2].text,/测试会话3/);assert.equal(saved.length,16)
  console.log('PASS mismatched right panel not read, no stale attachment, third customer processed')
  await page.evaluate(()=>window.stuck=false)
  const check=[]
  for await(const record of b.scan(today(),3,true))check.push(record)
  assert.deepEqual(check.map(c=>c.id),['demo1','demo2','demo3'])
  assert.equal(saved.length,16);assert.equal(await page.evaluate(()=>window.forbidden),0)
  console.log('PASS 3-row trial made no attachment reads')
  const stale={ready:true,sig:'A',identified:true,selected:true,media:true,replaced:true}
  assert.equal(proven(stale,{sig:'A'},{sig:'A'},{}),false)
  assert.equal(proven({...stale,conflict:true},{sig:'B'},{sig:'B'},{}),false)
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
