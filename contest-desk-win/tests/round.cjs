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
  await page.setContent('<iframe width="1400" height="780"></iframe>')
  const frame=page.frames()[1]
  await frame.setContent(markup)
  await frame.evaluate(()=>{
   const get=x=>document.querySelector(x)
   const other=get('.staff-item').cloneNode(true)
   other.dataset.userId='staff-2'
   other.textContent='模拟第二位 (2)'
   get('.staff').appendChild(other)
   const template=get('.client').cloneNode(true)
   window.reads=[]
   function rows(staff,total){
    get('#c').innerText='客户('+total+')'
    const list=get('.clients')
    list.replaceChildren()
    list.scrollTop=0
    function helper(t){
     const row=document.createElement('article')
     row.className='client'
     row.innerText=t
     row.onclick=()=>window.reads.push('invalid')
     list.appendChild(row)
    }
    helper('加载更多')
    for(let i=1;i<=total;i++){
     if(i===2)helper('没有更多了')
     const a=template.cloneNode(true)
     a.removeAttribute('data-customer-id')
     if(i>6)a.dataset.customerId=staff+'-'+i
     const name=i<3?'模拟同名':'模拟客户'+i
     a.querySelector('span').textContent=name+' @微信'
     a.querySelector('.tag').textContent='1分钟前'
     a.onclick=()=>{
      window.reads.push(staff+'-'+i)
      for(const el of list.children)el.classList.toggle('active',el===a)
      a.querySelector('.tag').textContent='刚刚'
      get('#who').innerText='模拟员工 与 '+name+' @微信 的聊天'
      const prev=get('#chat'),body=prev.cloneNode(false)
      body.innerHTML='<p class=msg>10:16 模拟消息 '+staff+'-'+i+'</p>'
      prev.replaceWith(body)
     }
     list.appendChild(a)
    }
   }
   get('.staff-item').onclick=()=>rows(1,14)
   rows(1,14)
   other.onclick=()=>{
    get('#c').innerText='客户(0)'
    get('.clients').replaceChildren()
    setTimeout(()=>rows(2,2),1450)
   }
  })
  const logs=[]
  const sel=await require('../layout.js')(page)
  assert.ok(sel.rows&&sel.staff&&sel.frame,JSON.stringify(sel))
  assert.equal(await frame.locator(sel.rows).count(),16)
  const b=new Collector({simple:true,delay:450,selectors:{...sel,chat:'.stale-pin',pin_chat:'1'}},m=>logs.push(m),async()=>{})
  b.p=page;b.live=true
  b.read=async p=>({files:[],text:await p.innerText(),warnings:[]})
  const all=[]
  for await(const item of b.scan(today()))all.push(item)
  const expected=[...Array.from({length:14},(_,i)=>'1-'+(i+1)),'2-1','2-2']
  assert.deepEqual(all.map(x=>x.reason||x.staff+'-'+x.position),expected)
  assert.equal(new Set(all.map(a=>a.id)).size,16)
  assert.deepEqual(await frame.evaluate(()=>window.reads),expected)
  for(const [i,id] of expected.entries())assert.ok(all[i].text.endsWith(' '+id))
  assert.ok(logs.some(t=>t.includes('14/14')&&t.includes('确认 14 位')))
  assert.ok(logs.some(t=>t.includes('2/2')&&t.includes('确认 2 位')))
  console.log('PASS embedded browser 16 DOM rows, 14 customers, 2 placeholders, auto-detect, stale pin, changed timestamps and identical names, delayed next employee 2/2')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
