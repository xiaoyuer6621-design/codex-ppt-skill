'use strict'
const {today}=require('../engine.js')
const Collector=require('../collector.js'),{LocalAnalyzer,LocalBook}=require('../local.js'),{Engine,MAIN}=require('../engine.js')
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),os=require('node:os')
const markup="<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}body{margin:0;font:15px sans-serif}button{font:inherit}main{display:grid;grid-template-columns:15% 17% 22% 46%;margin-top:45px}section{padding:5px}.list,.chat-list{height:430px;overflow-y:auto}.staff-item,.client{display:flex;align-items:center;gap:10px;height:32px}.client{height:70px}.avatar{width:24px;height:24px;border-radius:50%;background:#abc}.chat-list p{height:50px}</style><main><aside>会话质检</aside><section><div>按员工</div><div><span>会话管理中 (2)</span><span>历史员工 (1)</span></div><div><span>员工</span> <span>组织架构</span> <span>分组</span></div><div class=\"staff list\"><div class=\"staff-item active\"><i class=\"avatar\"></i><span>测试人员1 (1)</span></div><div class=\"staff-item \"><i class=\"avatar\"></i><span>测试人员2 (2)</span></div></div></section><section><div class=\"dates\">时间选择：<button>今天</button><button class=\"selected\">昨天</button><button>今年</button></div><div class=\"tabs\"><button class=\"active\">客户 <span>(2)</span></button><button>员工 (4)</button><button>群聊 (5)</button></div><div>全部　未流失　已流失</div><div class=\"clients list\"><article class=\"client\"><i class=\"avatar\"></i><div><span>测试客户1</span><br>11:21 测试消息</div></article><article class=\"client\"><i class=\"avatar\"></i><div><span>测试客户2</span><br>11:22 测试消息</div></article></div></section><section><header><span>消息</span> <span>图片</span> <span>文件</span> <span>语音</span> <span>视频</span> <span>导出聊天</span></header><div class=\"chat-list\"><p>昨天 10:00 仅供测试 0</p><p>昨天 10:00 仅供测试 1</p><p>昨天 10:00 仅供测试 2</p><p>昨天 10:00 仅供测试 3</p><p>昨天 10:00 仅供测试 4</p><p>昨天 10:00 仅供测试 5</p><p>昨天 10:00 仅供测试 6</p><p>昨天 10:00 仅供测试 7</p><p>昨天 10:00 仅供测试 8</p><p>昨天 10:00 仅供测试 9</p><p>昨天 10:00 仅供测试 10</p><p>昨天 10:00 仅供测试 11</p><p>昨天 10:00 仅供测试 12</p><p>昨天 10:00 仅供测试 13</p><p>昨天 10:00 仅供测试 14</p><p>昨天 10:00 仅供测试 15</p></div><button id=unsafe onclick=\"window.wrong=true\">发送</button></section></main>"+
'<script>let staff=0;const chat=document.querySelector(".chat-list");'+
'document.querySelectorAll(".dates button").forEach(b=>b.onclick=()=>{document.querySelectorAll(".dates button").forEach(o=>o.className="");b.className="active"});'+
'document.querySelectorAll(".staff-item").forEach((s,i)=>s.onclick=()=>{staff=i;document.querySelectorAll(".client").forEach((a,j)=>a.dataset.customerId="row"+staff+j)});'+
'document.querySelectorAll(".client").forEach((e,i)=>e.onclick=()=>{const n=staff*2+i;chat.onscroll=null;chat.innerHTML=Array.from({length:14},(_,k)=>"<p>回话 "+n+" 12:00 想参加比赛，咨询价格 "+k+"</p>").join("");chat.scrollTop=chat.scrollHeight;'+
'chat.onscroll=()=>{if(chat.scrollTop===0&&n%2===0&&!chat.querySelector("a")){const a=document.createElement("a");a.href="/notice.txt";a.textContent="参赛要求.txt";chat.prepend(a)}}});</script>'
const file='关于举办2027年新苗教学设计大赛的通知\n主办单位：示例组委会\n作品要求：提交教学设计一份\n参赛对象：中小学教师'
async function run(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'contest-qa-'))
 const server=http.createServer((req,res)=>{const isDoc=req.url==='/notice.txt';res.setHeader('content-type',isDoc?'text/plain':'text/html; charset=utf-8');res.end(isDoc?file:markup)})
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 const obj=new Map(),db={get:(k,d)=>structuredClone(obj.get(k)??d),set:(k,v)=>obj.set(k,structuredClone(v))}
 const c={url:'http://127.0.0.1:'+server.address().port+'/',browser:'msedge',profileDir:path.join(dir,'profile'),simple:true,delay:450,selectors:{},feishuUrl:'',mainSheet:'',archiveDir:path.join(dir,'data'),keepFiles:true,cloud:false,filesOnly:true}
 const b=new Collector(c,console.log,async()=>{}),f=new LocalBook(c,db),engine=new Engine(c,db,f,console.log)
 try{
  await b.open(true)
  const mapping=await b.connect();assert.equal(mapping.missing.length,0)
  b.live=true
  const results=[]
  for await(const item of b.scan(today())){
    if(!item.files.length){results.push('none');continue}
    const a=await new LocalAnalyzer(c,()=>{}).analyze(item)
    if(!engine.rows)await engine.init()
    assert.equal(a.records.length,1)
    results.push(await engine.sync(a.records[0],item.files,today(),item.id,item.id))
  }
  assert.deepEqual(results,['added','none','duplicate','none'])
  const all=await f.read(MAIN);assert.equal(all.length,1)
  assert.equal(all[0].累计咨询人数,'2')
  assert.equal(fs.readdirSync(path.join(c.archiveDir,today())).length,1)
  console.log('PASS integration - detect three panels, select today, walk two employees, scroll up for a lazy attachment, skip text-only, save one unique file')
 }finally{await b.close();server.closeAllConnections();server.close();await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:400})}
}
run().catch(e=>{console.error(e);process.exitCode=1})