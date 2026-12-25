'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const Collector=require('../collector.js')
const {enrich}=require('../needs.js')
const {LocalAnalyzer}=require('../local.js')
const {switchAndRead}=require('../conversation.js')
const {joinHistory}=require('../history.js')
async function run(){
 assert.equal(joinHistory([['甲','乙','乙'],['乙','乙','丙']]),'甲\n乙\n乙\n丙')
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1270,height:850}})
  let old=0,served=0
  const doc='关于举办2027年新苗教学设计大赛的通知\n参赛要求：参赛者须提交教学设计和演示课件。'
  await page.route('https://example.invalid/**',rt=>{
   const u=new URL(rt.request().url())
   if(u.pathname==='/')return rt.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html><body></body></html>'})
   if(u.pathname==='/notice.txt'){served++;return rt.fulfill({contentType:'text/plain;charset=utf-8',body:doc})}
   if(u.pathname==='/old.txt')old++
   return rt.abort()
  })
  await page.goto('https://example.invalid/')
  await page.evaluate(()=>{
   document.body.innerHTML='<style>body{display:grid;grid-template-columns:260px auto}header{height:40px}article{height:80px}#chat{height:250px;overflow:auto}p{height:50px;margin:0}</style>'+
    '<div><article class="active" data-customer-id="sample">测试对象 @微信</article></div><section><header>老师 与 测试对象 @微信 的聊天</header>'+
    '<div><span>消息</span><span>图片</span><span>文件</span></div><div id="chat"></div></section>'
   const body=document.querySelector('#chat')
   body.innerHTML='<p>12:00 中段</p><p>12:10 继续</p><p>12:11 继续</p><p>12:20 继续</p><p>12:30 继续</p><p>12:40 继续</p><p>12:50 继续</p><p class="msg-item incoming">我还要做PPT</p><p>13:00 末尾</p>'
   body.scrollTop=body.scrollHeight
   let used=false
   body.onscroll=()=>{
    if(body.scrollTop>1||used)return
    used=true
    const past=body.innerHTML
    body.innerHTML='<div class="loading">正在加载聊天记录</div>'
    body.setAttribute('aria-busy','true')
    setTimeout(()=>{
     const next=body.cloneNode(false)
     next.removeAttribute('aria-busy')
     next.innerHTML='<button>查看更多消息</button><p>11:10 中间页</p>'+past
     body.replaceWith(next)
     next.querySelector('button').onclick=()=>{
      next.querySelector('button').remove()
      setTimeout(()=>{
       next.insertAdjacentHTML('afterbegin','<p>没有更多消息了</p><p>10:01 最早</p><p class="msg-item incoming">我需要写演讲稿</p><p><a href="/notice.txt">比赛文件.txt</a></p><div style="opacity:0"><a href="/old.txt">隐藏资料.txt</a></div>')
      },1900)
     }
    },1950)
   }
  })
  const logs=[]
  const b=new Collector({simple:true,url:'https://example.invalid/',selectors:{chat:'#chat'}},m=>logs.push(m),async()=>{})
  b.p=page;b.live=true;b.delay=450
  const result=await switchAndRead(b,page.locator('article'),'sample',{index:1,first:true,last:null})
  assert.ok(result.rec,JSON.stringify([result.error,logs]))
  const r=result.rec
  assert.ok(r.text.indexOf('最早')>=0&&r.text.indexOf('最早')<r.text.indexOf('中间页')&&r.text.indexOf('中间页')<r.text.indexOf('末尾'))
  assert.equal(old,0);assert.equal(served,1);assert.equal(r.files.length,1)
  assert.ok(!r.text.includes('隐藏资料'))
  assert.equal(r.files[0].buffer.toString(),doc)
  const ans=await new LocalAnalyzer({},()=>{}).analyze(r)
  enrich(ans.records,r)
  assert.equal(ans.records[0].客户实际委托内容,'演讲稿、PPT')
  assert.ok(logs.join('').includes('等待页面恢复'))
  console.log('PASS delayed refresh, remounted panel, delayed load-more, chronological original request and follow-up, real attachment read and hidden file excluded')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
