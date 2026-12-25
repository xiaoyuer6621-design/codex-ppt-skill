'use strict'
// Integration test only. All records are synthetic. No login, Feishu or model connection.
const assert=require('node:assert/strict')
const http=require('node:http')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const Collector=require('../collector.js')
const page='<!doctype html><meta charset=utf-8><style>section{height:120px;overflow:auto}article{height:70px}#chat{height:95px;overflow:auto}</style>'+
'<button id=y>昨天</button><button id=c>客户(1)</button><input id=from type=date><input id=to type=date>'+
'<section><article class=staff data-id=s1>测试员工甲</article><article class=staff data-id=s2>测试员工乙</article></section>'+
'<section id=rows></section><div id=chat></div><script>'+
'let staff=0,selected=false;const get=x=>document.querySelector(x);'+
'get("#y").onclick=()=>selected=true;'+
'document.querySelectorAll(".staff").forEach((s,i)=>s.onclick=()=>{staff=i+1;get("#rows").innerHTML=""});'+
'get("#c").onclick=()=>{if(location.hash==="#gap")get("#c").textContent="客户(2)";if(!staff||(!selected&&!(get("#from").value&&get("#from").value===get("#to").value)))return;'+
'const row=document.createElement("article");row.dataset.customerId="test"+staff;row.textContent="模拟客户"+staff;'+
'row.onclick=()=>{let chat=get("#chat");chat.innerHTML="<p>开始"+staff+"</p><p>模拟征文，文稿必交，课件和视频二选一</p><a href=/notice"+staff+".txt>附件.txt</a><p>结束"+staff+"</p>";chat.scrollTop=chat.scrollHeight};get("#rows").replaceChildren(row)};'+
'</script>'
async function run(){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'contest-browser-test-'))
 const server=http.createServer((req,res)=>{
  if(req.url==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');res.end(page)}
  else if(/^\/notice[12]\.txt$/.test(req.url)){res.setHeader('Content-Type','text/plain;charset=utf-8');res.end('TEST-'+req.url)}
  else{res.statusCode=404;res.end()}
 })
 await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok))
 const config={url:'http://127.0.0.1:'+server.address().port+'/',profileDir:dir,browser:process.env.EDGE_CHANNEL||'msedge',delay:450,selectors:{staff:'.staff',rows:'#rows article',chat:'#chat',customers:'#c',yesterday:'#y',start:'#from',end:'#to'}}
 const inst=new Collector(config,console.log,async()=>{})
 try{
  let all=[]
  for await(const rec of inst.scan(new Date(Date.now()-16*3600000).toISOString().slice(0,10)))all.push(rec)
  assert.deepEqual(all.map(r=>r.id),['test1','test2'])
  for(let i=0;i<all.length;i++){
   const rec=all[i]
   assert.ok(rec.text.includes('开始'+(i+1))&&rec.text.includes('结束'+(i+1)))
   assert.deepEqual(rec.warnings,[])
   assert.equal(rec.files.length,1)
   assert.equal(rec.files[0].buffer.toString(),'TEST-/notice'+(i+1)+'.txt')
  }
  const retry=[]
  for await(const rec of inst.scan('2001-02-03',1))retry.push(rec.id)
  assert.deepEqual(retry,['test1'])
  config.url+='#gap'
  // A fragment-only navigation leaves the previous customer's message on screen.
  // No title or selected state in this fixture. Refuse to attribute the stale attachment,
  // still finish both staff, then perform the clean restart that a real retry uses.
  const stale=[]
  for await(const item of inst.scan('2001-02-03'))stale.push(item)
  assert.equal(stale[0].unconfirmed,true)
  assert.ok(!stale[0].files&&!stale[0].text)
  assert.equal(stale.filter(r=>r.staffGap).length,2)
  assert.equal(stale.find(r=>r.staff===2&&!r.staffGap).id,'test2')
  await inst.close()
  const gap=[]
  for await(const rec of inst.scan('2001-02-03'))gap.push(rec)
  assert.deepEqual(gap.filter(x=>!x.staffGap).map(x=>x.id),['test1','test2'])
  assert.equal(gap.filter(x=>x.staffGap&&x.reason.includes('客户标签显示')).length,2)
  console.log('PASS stale first panel refused; next employee processed; fresh retry with 2 reported list gaps')
  console.log('PASS browser - synthetic records, staff traversal, attachment reads, date range, one-record limit')
 }finally{
  await inst.close()
  server.closeAllConnections();server.close()
  await fs.rm(dir,{force:true,recursive:true,maxRetries:6,retryDelay:300})
 }
}
run().catch(e=>{console.error(e);process.exitCode=1})