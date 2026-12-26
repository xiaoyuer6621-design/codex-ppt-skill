'use strict'
// In-process test with a private, temporary store. Only the loopback interface
// is used. Simulate a previous batch retry becoming due after a single read.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const assert=require('node:assert/strict')
const {today,offset}=require('../engine.js')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'desk-focus-'))
const dbPath=path.join(temp,'desk.sqlite')
process.chdir(path.resolve(__dirname,'..'))
process.env.CONTEST_DATA=temp
process.env.CONTEST_EXE=path.resolve('dist','ContestDesk','ContestDesk.exe')
let now=Date.parse('2029-08-08T00:57:00+08:00')
Date.now=()=>now
let tick
const setDelay=global.setTimeout,every=global.setInterval
global.setInterval=(fn,...args)=>fn.name==='tick'?(tick=fn):every(fn,...args)
global.setTimeout=(fn,...args)=>fn.name==='tick'?(tick=fn):setDelay(fn,...args)
const batches=[],reads=[]
let state='no-row'
const inject=(file,exp)=>{const id=require.resolve('../'+file+'.js');require.cache[id]={id,filename:id,exports:exp,loaded:true}}
inject('collector',class {
 async open(){this.ctx={};this.p={isClosed:()=>false,bringToFront:async()=>{}}}
 async connect(soft){
  const complete=state==='full'
  if(!complete)assert.ok(soft)
  const selectors=complete?{staff:'a',rows:'b',customers:'c',chat:'d'}:{rows:'b'}
  const missing=complete?[]:state==='no-row'?['中间客户']:['左边员工','右边聊天记录']
  return {url:'https://example.invalid/',selectors,missing}
 }
 async *trial(){
  assert.equal(this.scope.customerOnly,true)
  assert.equal(this.s.rows,'b')
  reads.push(this.scope.date)
  yield {id:'sample',position:1,text:'合成对话',files:[],warnings:[]}
 }
 async *scan(day){
  assert.equal(this.scope.customerOnly,true)
  batches.push(day)
  yield {id:'example',position:1,text:'合成对话',files:[],warnings:[]}
 }
 async close(){this.ctx=null;this.p=null}
})
inject('materials',{expand:async()=>assert.fail('no attachments')})
inject('feishu',class {constructor(){assert.fail('offline test')}})
const original=console.log
console.log=async msg=>{
 if(!msg.startsWith('READY '))return
 try{
  const u=new URL(msg.slice(6))
  assert.equal(u.hostname,'127.0.0.1')
  const api=async(op,p={},expected=200)=>{
   const res=await fetch(u.origin+'/api',{method:'POST',headers:{origin:u.origin,'x-desk':u.hash.slice(1)},body:JSON.stringify({op,...p})})
   const d=await res.json()
   assert.equal(res.status,expected,d.error)
   return expected===200?d.value:d.error
  }
  const idle=async()=>{
   for(let j=0;j<120;j++){
    const s=await api('status')
    if(!s.run.active&&!s.busy)return s
    await new Promise(resolve=>setDelay(resolve,25))
   }
   throw Error('Test run did not finish')
  }
  const from=offset(today(),-1)
  await api('open')
  await api('selected',{from})
  let view=await idle()
  assert.equal(view.run.selected,true)
  assert.equal(view.run.failed,1)
  assert.equal(reads.length,0)
  state='full'
  assert.match(await api('retry',{},400),/没有待重试/)
  const db=new DatabaseSync(dbPath)
  db.prepare('INSERT OR REPLACE INTO kv(k,v,ts) VALUES(?,?,?)').run('queue',JSON.stringify([{date:from,attempt:1,after:now,manual:true}]),now)
  db.close()
  state='partial'
  for(const op of ['preview','selected']){
   await api(op,{from})
   await idle()
   tick()
   view=await idle()
   assert.ok(view.open&&view.holdBatch)
   assert.equal(view.run.failed,0,view.logs.join(' '))
   assert.equal(view.run.seen,1)
   assert.equal(view.run.mode,op==='preview'?'试读当前客户':'仅当前客户')
   assert.doesNotMatch(view.logs.join(' '),/第 \d+ 位客户|没有待重试/)
   assert.equal(view.pending.length,1)
   assert.deepEqual(batches,[])
  }
  assert.deepEqual(reads,[from,from])
  state='full'
  await api('all',{from,to:from})
  tick()
  view=await idle()
  assert.equal(view.run.mode,'全部客户')
  assert.equal(view.pending.length,0)
  assert.deepEqual(batches,[from])
  now+=86400000
  const yesterday=offset(today(),-1)
  await api('save',{data:{auto:true,time:'01:00'}})
  await api('open')
  await api('selected',{from:yesterday})
  await idle()
  tick()
  assert.equal((await idle()).holdBatch,true)
  now+=4*60000
  tick()
  view=await idle()
  assert.deepEqual(batches,[from,yesterday])
  assert.equal(view.run.mode,'定时收集全部客户')
  assert.equal(view.run.failed,0)
  original('PASS current-only and preview tolerate missing batch controls, no date-wide retry, queued work held, explicit batch and next 01:00 schedule released')
  process.exit(0)
 }catch(e){console.error(e);process.exit(1)}
}
Object.defineProperty(process,'stdin',{value:new (require('node:stream').PassThrough)()})
require('../server.js')
