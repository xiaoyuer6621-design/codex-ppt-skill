'use strict'
// Test-only process. Replace only the three external boundaries with in-memory fakes.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),http=require('node:http')
const assert=require('node:assert/strict'),{today,offset,bj}=require('../engine.js')
const data={},count={loaded:0,ai:0,uploads:0},root=fs.mkdtempSync(path.join(os.tmpdir(),'scheduled-demo-'))
const inject=(file,exp)=>{const id=require.resolve('../'+file+'.js');require.cache[id]={id,filename:id,exports:exp,loaded:true}}
inject('collector',class {
 async *scan(day){assert.equal(day,offset(today(),-1));count.loaded++
 yield {id:'text-only',text:'想参加2027年作文比赛',files:[],warnings:[]}
 yield {id:'normal',text:'征文',files:[{name:'other.txt',buffer:Buffer.from('价格表')}],warnings:[]}
 for(const id of ['example-a','example-b'])yield {id,text:'合成比赛咨询',files:[{name:'a.txt',buffer:Buffer.from('测试比赛通知')}],warnings:[]}}
 async close(){}
})
inject('analyzer',class {
 async analyze(rec){assert.ok(rec.files.length);if(rec.id==='normal')return {records:[],warnings:['未找到通知']};count.ai++;return {records:[{fileIndexes:[0],fileEvidence:[{fileIndex:0,title:'虚构征文',requirement:'提交一篇征文'}],比赛年份:'2027',比赛名称:'虚构自动化测试征文',作品提交截止时间:offset(today(),3),需要制作的内容:'只提交征文'}],warnings:[]}}
})
inject('feishu',class {
 async upload(buf){assert.equal(buf.toString(),'测试比赛通知');count.uploads++;return 'https://example.invalid/mock'}
 async init(h){for(const key of Object.keys(h))data[key]??=[]}
 async read(key){return structuredClone(data[key])}
 async write(k,obj,old){if(old)Object.assign(data[k][old._row-2],obj);else data[k].push({...obj,_row:data[k].length+2})}
 async replaceView(k,items){data[k]=structuredClone(items)}
})
process.env.CONTEST_DATA=root
process.env.CONTEST_EXE=path.resolve('dist','ContestDesk','ContestDesk.exe')
const orig=console.log
console.log=async s=>{
 if(!s.startsWith('READY '))return
 try{
   const u=new URL(s.slice(6))
   const api=async(op,p={})=>{
    const r=await fetch(u.origin+'/api',{method:'POST',headers:{origin:u.origin,'x-desk':u.hash.slice(1)},body:JSON.stringify({op,...p})})
    const d=await r.json();assert.equal(r.status,200,d.error);return d.value
   }
   await api('save',{data:{time:'00:00',auto:true,cloud:true,aiConsent:true,archiveDir:root,folderToken:'mockFolder',url:'https://example.invalid/',appId:'fixture',appSecret:'mock',feishuUrl:'https://example.invalid/sheets/fiction',model:'mock',aiConsent:true,selectors:{staff:'a',customers:'b',rows:'c',chat:'d',yesterday:'e'}}})
   async function waitFor(n){
    for(let i=0;i<100;i++){let v=await api('status');if(v.reports.length===n&&!v.run.active){assert.equal(v.run.failed,0,JSON.stringify(v.logs));return v.run}
     await new Promise(r=>setTimeout(r,100))}
    throw Error('Schedule did not start')
   }
   const one=await waitFor(1)
   assert.deepEqual([one.seen,one.added,one.duplicate],[4,1,1])
   assert.equal(data['高频咨询比赛'][0].累计咨询人数,'2')
   assert.equal(data['近期截止比赛'][0].距离截止天数,'3')
   assert.equal(data['比赛资料总库'].length,1)
   assert.equal(data['待核实资料'].length,0);assert.equal(count.uploads,1);assert.equal(one.noFile,2)
   await api('all',{from:offset(today(),-1)})
   const two=await waitFor(2)
   assert.equal(two.skipped,2);assert.equal(count.ai,2);assert.equal(count.loaded,2)
   orig('PASS scheduled catch-up, four tables, one row per competition, resume after completed date')
   process.exit(0)
 }catch(e){console.error(e);process.exit(1)}
}
process.chdir(path.resolve(__dirname,'..'))
Object.defineProperty(process,'stdin',{value:new (require('node:stream').PassThrough)()})
require('../server.js')
