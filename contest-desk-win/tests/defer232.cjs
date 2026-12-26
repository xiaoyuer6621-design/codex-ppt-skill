'use strict'
// Synthetic rows, disposable local folders, no real credentials or network.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {Engine,MAIN,hash}=require('../engine.js')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-defer-'))
const day='2031-01-05',source='https://example.org/notice.pdf'
const first={name:'notice.pdf',buffer:Buffer.from('verified fixture bytes'),publicSource:source}
const second={name:'details.docx',buffer:Buffer.from('another synthetic file')}
const record={比赛名称:'松林市教学设计大赛',比赛年份:'2031'}
function setup(key){
 const archiveDir=path.join(root,key)
 const config={cloud:true,upload:true,keepFiles:true,archiveDir,appId:'DemoApp',appSecret:'DemoSecret',feishuUrl:'https://example.invalid/sheets/One',mainSheet:'',folderToken:'FolderA'}
 const store=new Map(),db={get:(k,d)=>store.has(k)?structuredClone(store.get(k)):d,set:(k,v)=>store.set(k,structuredClone(v))}
 const s={archiveDir,rows:[],writes:0,uploads:[],denied:1061004,logs:[],store}
 s.make=(extra={})=>{
   const c={...config,...extra}
   const f={
    init:async()=>{},
    read:async(tab)=>{assert.equal(tab,MAIN);return structuredClone(s.rows)},
    write:async(tab,value,old)=>{
     assert.equal(tab,MAIN)
     if(s.writeFailure)throw Error('write rejected')
     if(old){
       const row=s.rows.find(x=>x.资料编号===old.资料编号)
       assert.deepEqual(row,old)
       Object.assign(row,value)
     }else s.rows.push(structuredClone(value))
     s.writes++
    },
    upload:async(bytes,name)=>{
      assert.deepEqual(fs.readFileSync(path.join(archiveDir,day,name)),bytes)
      s.uploads.push([c.folderToken,hash(bytes)])
      if(s.denied)throw Object.assign(Error('denied'),{code:s.denied})
      s.onSend?.()
      return 'https://example.invalid/file/'+hash(bytes)
    }
   }
   return new Engine(c,db,f,msg=>s.logs.push(msg))
 }
 return s
}
const sync=(e,files=[first],r=record)=>e.sync({...r,fileIndexes:files.map((_,i)=>i)},files,day,'demo-customer','demo-ref')
const marker=f=>'原件待补传 ['+hash(f.buffer).slice(0,16)+']'
async function check(){
 const a=setup('basic'),start=a.make()
 assert.equal(start.pendingCount(),0)
 await start.init()
 assert.equal(await sync(start,[first,second,first]),'added')
 assert.equal(start.deferred,2)
 assert.equal(a.rows.length,1)
 assert.equal(start.pendingCount(),2)
 assert.equal(a.writes,1)
 assert.equal(a.uploads.length,2)
 assert.deepEqual(a.rows[0].比赛文件及附件.split('\n'),[source,marker(first),marker(second)])
 assert.equal(await sync(start,[first,second]),'duplicate')
 assert.equal(start.deferred,2)
 assert.equal(a.uploads.length,2)
 const stored=JSON.stringify(a.store.get(start.scope+start.pendingKey()))
 assert.doesNotMatch(stored,/DemoSecret|DemoApp|demo-customer|FolderA|https:|demo-ref|verified fixture/)
 for(const change of [{appId:'Other'},{feishuUrl:'https://example.invalid/sheets/Two'},{mainSheet:'Other'},{archiveDir:root}]){
   const other=a.make(change)
   assert.equal(other.pendingCount(),0)
   await other.init()
   assert.deepEqual(await other.retryFiles(),{sent:0,remaining:0})
 }
 assert.equal(a.uploads.length,2)
 const b=a.make({folderToken:'FolderB'})
 assert.equal(b.pendingCount(),2)
 assert.equal(b.deferred,0)
 await b.init()
 assert.equal(await sync(b,[first,second]),'duplicate')
 assert.equal(a.uploads.length,2)
 assert.deepEqual(await b.retryFiles(),{sent:0,remaining:2})
 assert.equal(a.uploads.length,3)
 a.denied=0
 a.rows[0].备注='人工备注'
 a.onSend=()=>{a.rows[0].比赛文件及附件+='\n人工补充';a.onSend=null}
 assert.deepEqual(await b.retryFiles(),{sent:2,remaining:0})
 assert.ok(a.uploads.slice(2).every(x=>x[0]==='FolderB'))
 assert.equal(a.rows[0].备注,'人工备注')
 assert.deepEqual(a.rows[0].比赛文件及附件.split('\n'),[source,'人工补充',...[first,second].map(f=>'https://example.invalid/file/'+hash(f.buffer))])
 assert.equal(a.make().pendingCount(),0)
 assert.deepEqual(await b.retryFiles(),{sent:0,remaining:0})
 assert.equal(await sync(b,[first,second]),'duplicate')
 assert.equal(a.uploads.length,5)
 assert.equal(a.rows.length,1)
 const d=setup('blocked'),c=d.make()
 await c.init();await sync(c)
 d.denied=0
 const row=structuredClone(d.rows[0])
 for(const patch of [{资料编号:'edited'},{比赛年份:'2030'},{比赛名称:'改名'},{附件指纹:'other'},{比赛文件及附件:'manual'}]){
   d.rows=[{...row,...patch}]
   assert.deepEqual(await c.retryFiles(),{sent:0,remaining:1})
 }
 d.rows=[row,row]
 assert.deepEqual(await c.retryFiles(),{sent:0,remaining:1})
 d.rows=[row]
 const k=c.scope+c.pendingKey(),copy=d.store.get(k)[0]
 for(const patch of [{date:'../other'},{file:'../notice.pdf'},{file:'..\\notice.pdf'}]){
   d.store.set(k,[{...copy,...patch}])
   assert.deepEqual(await c.retryFiles(),{sent:0,remaining:1})
 }
 d.store.set(k,[copy])
 const original=path.join(d.archiveDir,day,copy.file)
 fs.unlinkSync(original)
 assert.deepEqual(await c.retryFiles(),{sent:0,remaining:1})
 fs.writeFileSync(original,Buffer.alloc(first.buffer.length))
 assert.deepEqual(await c.retryFiles(),{sent:0,remaining:1})
 assert.equal(d.uploads.length,1)
 fs.writeFileSync(original,first.buffer)
 d.onSend=()=>{d.rows[0].比赛年份='2040'}
 assert.deepEqual(await c.retryFiles(),{sent:0,remaining:1})
 assert.equal(d.uploads.length,2)
 assert.equal(d.rows[0].比赛年份,'2040')
 d.rows[0].比赛年份='2031'
 assert.deepEqual(await c.retryFiles(),{sent:1,remaining:0})
 assert.equal(d.uploads.length,2,'a verified upload retained in the existing cache should not be resent')
 const x=setup('write'),ex=x.make()
 await ex.init()
 x.writeFailure=true
 await assert.rejects(sync(ex),/write rejected/)
 assert.equal(ex.pendingCount(),0)
 assert.equal(ex.deferred,0)
 x.writeFailure=false;x.denied=99991672
 await assert.rejects(sync(ex),/denied/)
 assert.equal(ex.pendingCount(),0)
 x.denied=0
 assert.equal(await sync(ex),'added')
 assert.ok(x.rows[0].比赛文件及附件.includes(source))
 assert.equal(ex.pendingCount(),0)
 x.denied=1061004
 assert.equal(await sync(ex,[second]),'updated')
 assert.ok(x.rows[0].比赛文件及附件.includes(marker(second)))
 assert.ok(x.rows[0].比赛文件及附件.includes(source))
 assert.equal(x.rows.length,1)
 assert.equal(ex.pendingCount(),1)
 console.log('PASS deferred Drive: verified sheet writes, restart, scope, archive integrity, changed rows, explicit retry, cached upload and source links')
}
check().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(root,{recursive:true,force:true}))
