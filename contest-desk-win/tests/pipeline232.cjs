'use strict'
// Drive the actual desktop API using temporary storage, simulated official
// document and mocked services. Only localhost is used.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const {MAIN,offset,today}=require('../engine.js')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-lookup-'))
process.chdir(path.resolve(__dirname,'..'))
process.env.CONTEST_DATA=root
process.env.CONTEST_EXE=path.resolve('dist','ContestDesk','ContestDesk.exe')
if(process.platform!=='win32')require('node:child_process').spawnSync=(_,a,o)=>({status:0,stdout:o.input})
const inject=(file,exp)=>{const id=require.resolve('../'+file+'.js');require.cache[id]={id,filename:id,exports:exp,loaded:true}}
let blocked=true,hit=false,requests=0,sent=0,opened=0,reads=0
const data={}
const publicBody='关于举办2030年全国教师教学设计大赛的通知\n作品要求：提交教学设计和课件。\n报名截止时间：2030年2月1日。'
const file={name:'verified.pdf',buffer:Buffer.from('verified mock original'),publicSource:'https://fixture.edu.cn/sample.pdf'}
inject('collector',class{
 async open(){this.ctx={};this.p={isClosed:()=>false,bringToFront:async()=>{}};opened++}
 async connect(){return {url:'https://example.invalid/',selectors:{rows:'b'},missing:['左边员工']}}
 async *trial(){
  reads++
  assert.equal(this.scope.customerOnly,true)
  const other=this.scope.date!==today()
  yield {id:'sample',text:'这是文件要求',files:other?[]:[{name:'shot.jpg',buffer:Buffer.from('local only')}],warnings:[],
   imageStats:other?{}:{cue:true,found:1,obtained:1,opened:1},dayStats:other?{summary:'所选日期',imageDateHint:'另见客户在 '+today()+' 发的图片'}:{summary:'当日'}}
 }
 async close(){}
})
inject('feishu',class {
 async init(headers){for(const k in headers)data[k]??=[]}
 async read(k){return structuredClone(data[k])}
 async write(k,obj,old){if(old)Object.assign(data[k][old._row-2],obj);else data[k].push({...obj,_row:data[k].length+2})}
 async replaceView(k,items){data[k]=structuredClone(items)}
 async upload(b){
  assert.deepEqual(file.buffer,b)
  sent++
  if(blocked)throw Object.assign(Error('denied'),{code:1061004})
  return 'https://example.invalid/file/fixture'
 }
})
const local=require('../local.js')
local.LocalAnalyzer.prototype.analyze=async function(r,cb){
 if(r.files.length){assert.equal(r.files[0].name,'shot.jpg');assert.equal(r.text,undefined);cb(0,publicBody)}
 return {records:[],warnings:[]}
}
const {PublicSearch}=require('../public-search.js')
PublicSearch.prototype.lookup=async c=>{
 assert.equal(c.query,'全国 2030年 教师教学设计大赛 通知')
 requests++
 return hit?{file,record:local.readNotice(publicBody,0)}:{reason:'百度未找到原件，未上传'}
}
const original=console.log
console.log=async s=>{
 if(!s.startsWith('READY '))return
 try{
  const u=new URL(s.slice(6))
  const api=async(op,p={})=>{
   const r=await fetch(u.origin+'/api',{method:'POST',headers:{origin:u.origin,'x-desk':u.hash.slice(1)},body:JSON.stringify({op,...p})})
   const d=await r.json();assert.equal(r.status,200,d.error);return d.value
  }
  const run=async(op='selected',from=today())=>{
   await api(op,{from})
   for(let i=0;i<120;i++){
    const v=await api('status')
    if(!v.run.active&&!v.busy){assert.equal(v.run.failed,0,JSON.stringify(v.logs));return v}
    await new Promise(resolve=>setTimeout(resolve,20))
   }
   throw Error('timeout')
  }
  await api('save',{data:{cloud:true,feishuUrl:'https://example.invalid/sheets/mock',folderToken:'DemoFolder',appId:'LocalDemo',appSecret:'sample',url:'https://example.invalid/',archiveDir:root}})
  await api('open')
  const yesterday=await run('selected',offset(today(),-1))
  assert.match(yesterday.run.dayHint,/另见/)
  assert.equal(requests,0)
  const rejected=await run()
  assert.equal(requests,1);assert.equal(rejected.run.noFile,0)
  assert.equal(rejected.run.baiduFiles,0);assert.equal(rejected.run.added,0)
  assert.match(rejected.preview.warnings[0],/未找到/)
  assert.deepEqual(data,{});assert.equal(sent,0)
  hit=true
  const preview=await run('preview')
  assert.equal(preview.run.accepted,1);assert.equal(sent,0);assert.deepEqual(data,{})
  const deferred=await run()
  assert.equal(deferred.pendingFiles,1)
  assert.equal(deferred.run.added,1);assert.equal(deferred.run.uploaded,0)
  assert.equal(deferred.run.baiduFiles,1)
  assert.equal(data[MAIN].length,1);assert.ok(data[MAIN][0].比赛文件及附件.includes(file.publicSource))
  assert.match(data[MAIN][0].比赛文件及附件,/待补传/)
  assert.equal(sent,1)
  blocked=false
  await api('retryFiles')
  assert.equal((await api('status')).pendingFiles,0)
  assert.equal(opened,1);assert.equal(reads,4)
  assert.equal(sent,2);assert.doesNotMatch(data[MAIN][0].比赛文件及附件,/待补传/)
  const again=await run()
  assert.equal(again.run.duplicate,1);assert.equal(sent,2)
  assert.equal(data[MAIN].length,1)
  original('PASS desktop day hint, image-only failure, read-only preview, official document registration on 1061004, manual retry without new chat, dedup')
  process.exit(0)
 }catch(e){console.error(e);process.exit(1)}
}
Object.defineProperty(process,'stdin',{value:new (require('node:stream').PassThrough)()})
require('../server.js')
