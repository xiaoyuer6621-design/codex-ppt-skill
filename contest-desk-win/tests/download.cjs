'use strict'
const {chromium}=require('playwright-core')
const {readCards}=require('../materials.js')
const assert=require('node:assert/strict')
const http=require('node:http')

async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 const server=http.createServer((req,res)=>{
  if(req.url==='/')return res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end('<div aria-hidden="true"><section id="chat" style="height:500px;overflow:auto"></section></div>')
  if(req.url==='/local.pdf')return res.writeHead(200,{'content-type':'application/octet-stream','content-disposition':'attachment; filename="local.pdf"'}).end('%PDF-SAMPLE')
  res.writeHead(404).end()
 })
 try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const p=await browser.newPage({acceptDownloads:true})
  await p.goto('http://127.0.0.1:'+server.address().port+'/')
  const chat=p.locator('#chat'),b={p,gate:async()=>{}}
  const urls=await chat.evaluate(root=>{
   root.innerHTML='<div><a id="doc" download="通知.docx">下载附件</a></div>'+
    '<div><a href="/local.pdf" download="" title="local.pdf" id="pdf">下载</a></div>'+
    '<div class="file-card" id="zip" data-filename="资料包.zip" style="width:240px;height:48px">资料包...</div>'+
    '<div><a class="bad" download="外部.pdf" href="https://example.invalid/file">下载</a></div>'+
    '<div><a class="bad" href="/local.pdf">下载</a></div>'+
    '<div class="file-card" data-file-name="付款回单.pdf"><button class="bad">下载附件</button></div>'+
    '<div class="file-card" data-filename="错误.pdf"><button id="mismatch">下载文件</button></div>'+
    '<div class="file-card"><span title="样品.doc">样...</span><button id="word" aria-label="下载原件">↓</button></div>'
   const obj=x=>URL.createObjectURL(new Blob([x],{type:'application/octet-stream'}))
   window.unsafe=0
   for(const n of root.querySelectorAll('.bad'))n.onclick=e=>{e.preventDefault();window.unsafe++}
   root.querySelector('#doc').href=obj('PK-DOCX')
   function save(name,bytes){
    const a=document.createElement('a')
    a.download=name;a.href=obj(bytes);document.body.appendChild(a)
    a.click();a.remove()
   }
   root.querySelector('#word').onclick=()=>save('样品.doc','WORD')
   root.querySelector('#mismatch').onclick=()=>save('不是卡片上的名字.pdf','SKIP')
   const zip=root.querySelector('#zip')
   zip.addEventListener('mouseenter',()=>{
    const x=document.createElement('button');x.textContent='下载';zip.append(x)
    x.onclick=()=>save('资料包.zip','PK-ZIP')
   },{once:true})
   return [root.querySelector('#doc').href,root.querySelector('#pdf').href]
  })
  const files=[],warnings=[],seen=new Set()
  let n=0
  await readCards(b,chat,files,warnings,seen,async()=>{n++;return chat})
  assert.deepEqual(files.map(f=>f.buffer.toString()).sort(),['%PDF-SAMPLE','PK-DOCX','PK-ZIP','WORD'])
  assert.deepEqual([...seen.urls].sort(),urls.sort())
  assert.ok(warnings.some(w=>w.includes('文件名')))
  assert.equal(await p.evaluate(()=>window.unsafe),0)
  assert.ok(n>=8)
  const begin=n
  await readCards(b,chat,files,warnings,seen,async()=>{n++;return chat})
  assert.equal(n,begin)
  const failure=Object.assign(Error('identity change'),{historyFailure:true})
  let calls=0,discarded=[]
  await assert.rejects(()=>readCards(b,chat,discarded,[],new Set(),async()=>{if(++calls===2)throw failure;return chat}),err=>err===failure)
  assert.equal(discarded.length,0)
  console.log('PASS download card: blob and same-origin, hover, title, no unsafe links, exact file name, post-click customer guard')
 }finally{
  await browser.close()
  server.closeAllConnections()
  server.close()
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})
