'use strict'
// Fake download card and in-memory Feishu responses. No real document or network access.
const {crc32}=require('node:zlib')
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {expand}=require('../materials.js')
const {LocalAnalyzer}=require('../local.js')
const {Engine,MAIN}=require('../engine.js')
const Collector=require('../collector.js')
const Feishu=require('../feishu.js')
function zip(entries) {
  const local=[],central=[];
  let offset=0;
  for(const [filename,body] of Object.entries(entries)){
    const file=Buffer.from(filename), bytes=Buffer.from(body);
    const head=Buffer.alloc(30), row=Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50,0);head.writeUInt16LE(20,4);
    head.writeUInt16LE(0x800,6);head.writeUInt32LE(crc32(bytes),14);
    head.writeUInt32LE(bytes.length,18); head.writeUInt32LE(bytes.length,22);
    head.writeUInt16LE(file.length,26);
    row.writeUInt32LE(0x02014b50,0);row.writeUInt16LE(20,4);
    head.copy(row,6,4,30);row.writeUInt32LE(offset,42);
    local.push(head,file,bytes);central.push(row,file);
    offset+=head.length+file.length+bytes.length;
  }
  const cd=Buffer.concat(central),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);
  end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,cd,end]);
}


async function run(){
 const doc=zip({'[Content_Types].xml':'<Types/>','word/document.xml':'<w:p><w:t>关于举办2027年新苗教学设计大赛的通知</w:t></w:p><w:p><w:t>作品要求：参赛者须提交一份教学设计和课件。</w:t></w:p>'})
 const archive=zip({'资料/通知.docx':doc,'笔记.txt':'咖啡店营业时间','付款.png':'private','other.exe':'skip','nest.zip':doc})
 const browser=await chromium.launch({channel:'msedge',headless:true})
 let rec
 try{
  const page=await browser.newPage({acceptDownloads:true})
  await page.setContent('<div id="chat" style="height:400px;overflow:auto"><div>模拟资料.zip<br><button id="one">下载文件</button></div><div>付款.png<br><button id="two">下载</button></div><button id="three">导出聊天</button></div>')
  await page.evaluate(data=>{
   window.bad=0
   document.querySelector('#two').onclick=document.querySelector('#three').onclick=()=>window.bad++
   document.querySelector('#one').onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([Uint8Array.from(data)],{type:'application/zip'}))
    a.download='模拟资料.zip'
    document.body.appendChild(a);a.click();a.remove()
   }
  },[...archive])
  const b=new Collector({url:'https://example.invalid/',selectors:{}},()=>{},async()=>{})
  b.p=page;b.delay=450
  const raw=await b.read(page.locator('#chat'))
  assert.equal(raw.files.length,1,JSON.stringify(raw.warnings))
  assert.equal(await page.evaluate(()=>window.bad),0)
  assert.ok(raw.files[0].buffer.equals(archive))
  rec=await expand(raw)
  assert.equal(rec.files.length,2,JSON.stringify(rec.warnings))
  assert.ok(rec.files[0].buffer.equals(doc))
  assert.ok(rec.files.every(x=>x.fromZip))
  assert.equal((await expand({files:[{name:'a.zip',buffer:Buffer.from('bad')}]})).files.length,0)
  console.log('PASS browser download card, ZIP to DOCX and TXT, private files excluded, no nested ZIP or executable')
 }finally{await browser.close()}
 const ans=await new LocalAnalyzer({},()=>{}).analyze(rec)
 assert.equal(ans.records.length,1,JSON.stringify(ans.warnings))
 const r=ans.records[0]
 assert.deepEqual(r.fileIndexes,[0])
 assert.equal(r.比赛年份,'2027')
 assert.match(r.需要制作的内容,/教学设计/)
 const cfg={cloud:true,filesOnly:true,upload:true,feishuUrl:'https://example.invalid/test',mainSheet:'',folderToken:'sample-folder'}
 const f=new Feishu(cfg)
 const t={},state=new Map(),db={get:(k,v)=>structuredClone(state.has(k)?state.get(k):v),set:(k,v)=>state.set(k,structuredClone(v))}
 f.host='https://example.invalid'
 f.token='dummy';f.exp=Date.now()+100000
 f.init=async h=>{for(const k in h)t[k]=[]}
 f.read=async k=>structuredClone(t[k])
 f.write=async(k,v,old)=>{if(old)Object.assign(t[k][old._row-2],v);else t[k].push({...v,_row:t[k].length+2})}
 const engine=new Engine(cfg,db,f,()=>{})
 await engine.init()
 const request=global.fetch
 let sent=0
 try{
  global.fetch=async(url,opts)=>{
   assert.ok(url.endsWith('/drive/v1/files/upload_all'))
   assert.equal(opts.body.get('parent_node'),'sample-folder')
   const file=opts.body.get('file')
   assert.ok(file.name.endsWith('.docx'))
   assert.ok(Buffer.from(await file.arrayBuffer()).equals(doc))
   sent++
   return {ok:sent>1,status:sent===1?403:200,json:async()=>sent===1?{code:91403}:{code:0,data:{file_token:'testfile'}}}
  }
  const push=()=>engine.sync(r,rec.files,'2027-01-01','demo','fixture')
  await assert.rejects(push(),/上传原件.*91403/)
  assert.equal(t[MAIN].length,0)
  assert.equal(await push(),'added')
  assert.equal(await push(),'duplicate')
  assert.equal(sent,2)
  assert.equal(t[MAIN].length,1)
  assert.equal(t[MAIN][0].比赛文件及附件,'https://example.invalid/file/testfile')
  console.log('PASS actual upload form sends only verified Word file, simulated 91403 leaves table untouched, retry and duplicate suppression')
 }finally{global.fetch=request}
}
run().catch(e=>{console.error(e);process.exitCode=1})
