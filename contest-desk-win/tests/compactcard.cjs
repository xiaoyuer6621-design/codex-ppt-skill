'use strict'
const {chromium}=require('playwright-core')
const {crc32}=require('node:zlib')
const {readCards,expand}=require('../materials.js')
const assert=require('node:assert/strict')
function zip(entries){
 const files=[],central=[]
 let offset=0
 for(const [name,content] of Object.entries(entries)){
  const label=Buffer.from(name),data=Buffer.from(content),h=Buffer.alloc(30),c=Buffer.alloc(46)
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6)
  h.writeUInt32LE(crc32(data),14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22)
  h.writeUInt16LE(label.length,26)
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4,30);c.writeUInt32LE(offset,42)
  files.push(h,label,data);central.push(c,label);offset+=h.length+label.length+data.length
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22)
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10)
 end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16)
 return Buffer.concat([...files,cd,end])
}
async function test(){
 const br=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await br.newPage({acceptDownloads:true,offline:true,viewport:{width:1300,height:960}})
  const requests=[]
  await page.route('**/*',r=>{requests.push(1);return r.abort()})
  await page.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;font:14px sans-serif}#chat{margin-left:420px;width:780px;height:900px;overflow:auto}article{height:77px}.file-card{height:48px;width:246px;background:#f4f5f8;position:relative}.pdf-icon,.word-icon,.zip-icon{display:inline-block;width:16px;height:22px;background:red}.click{cursor:pointer}button{position:absolute;right:4px;top:8px}</style><div id="chat"></div>')
  const doc=zip({'[Content_Types].xml':'<Types/>','word/document.xml':'<w:p>示例</w:p>'}),pack=zip({'说明.txt':'项目规范'})
  const chat=page.locator('#chat')
  await chat.evaluate((root,{doc,pack})=>{
   const add=(id,kind,prefix,opts={})=>{
    const row=document.createElement('article')
    row.className='msg-item '+(opts.sent?'outgoing':'incoming')
    row.setAttribute('data-message-id',id)
    row.innerHTML='<time>'+(opts.old?'29-04-19':'29-04-20')+' 13:15</time><div id="'+id+'" class="file-card"><i class="'+kind+'-icon"></i><span>'+prefix+'...</span><div>8.4 KB</div></div>'
    root.appendChild(row);return row.querySelector('.file-card')
   }
   window.clicks=[];window.unsafe=0
   function fire(id,name,data){
    window.clicks.push(id)
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([typeof data==='string'?data:Uint8Array.from(data)],{type:'application/octet-stream'}))
    a.download=name;document.body.appendChild(a);a.click();a.remove()
   }
   add('one','pdf','项目竞赛').onclick=()=>fire('one','项目竞赛说明.pdf','%PDF-1.5 synthetic')
   const two=add('two','word','课程示例')
   two.addEventListener('mouseenter',()=>{
    const btn=document.createElement('button');btn.innerText='下载'
    btn.onclick=()=>fire('two','课程示例原文.docx',doc);two.append(btn)
   },{once:true})
   const three=add('three','zip','教学设计')
   three.classList.add('click');three.addEventListener('click',()=>fire('three','教学设计资料.zip',pack))
   add('wrong','pdf','阅读比赛').onclick=()=>fire('wrong','名称不符.pdf','%PDF-1.5 invalid')
   add('bad','pdf','美术创作').onclick=()=>fire('bad','美术创作通知.pdf','<html>wrong bytes</html>')
   add('old','pdf','旧日附件',{old:true}).onclick=()=>window.unsafe++
   add('sent','pdf','回复文件',{sent:true}).onclick=()=>window.unsafe++
   add('pay','word','支付收款').onclick=()=>window.unsafe++
   const link=add('link','pdf','外站附件')
   link.innerHTML+='<a href="https://example.invalid/" download>下载</a>'
   link.onclick=e=>{window.unsafe++;e.preventDefault()}
   add('nothing','pdf','按钮缺失')
  },{doc:[...doc],pack:[...pack]})
  const logs=[],b={scope:{date:'2029-04-20',today:'2029-04-21'},p:page,gate:async()=>{},log:t=>logs.push(t)}
  const files=[],warnings=[],seen=new Set()
  await readCards(b,chat,files,warnings,seen,async()=>chat)
  assert.equal(files.length,3,JSON.stringify({warnings,logs,clicks:await page.evaluate(()=>window.clicks)}))
  assert.equal(files[0].buffer.toString(),'%PDF-1.5 synthetic')
  assert.ok(files.some(f=>f.name.endsWith('.docx')&&f.buffer.equals(doc)))
  assert.ok(files.some(f=>f.name.endsWith('.zip')&&f.buffer.equals(pack)))
  const expanded=await expand({files,warnings})
  assert.ok(expanded.files.some(f=>f.fromZip&&f.buffer.toString()==='项目规范'))
  assert.ok(warnings.some(x=>x.includes('下载入口')))
  assert.equal(warnings.filter(x=>x.includes('下载失败')).length,2)
  const prior=await page.evaluate(()=>window.clicks.join(','))
  await readCards(b,chat,files,warnings,seen,async()=>chat)
  assert.equal(await page.evaluate(()=>window.clicks.join(',')),prior)
  assert.equal(await page.evaluate(()=>window.unsafe),0)
  assert.deepEqual(requests,[])
  assert.ok(!/项目竞赛|课程示例|教学设计|阅读比赛|美术创作/.test([...logs,...warnings].join('')))
  let checks=0
  const dropped=[]
  await assert.rejects(readCards(b,chat,dropped,[],new Set(),async()=>++checks===3?null:chat),e=>e.historyFailure)
  assert.equal(dropped.length,0)
  console.log('PASS clipped PDF, hover-only Word, direct ZIP, requested day only, old, private and unsafe cards excluded, stale customer and wrong filename/bytes rejected')
 }finally{await br.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
