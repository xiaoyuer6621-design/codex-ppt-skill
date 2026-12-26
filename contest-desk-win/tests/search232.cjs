'use strict'
const assert=require('node:assert/strict')
const {crc32}=require('node:zlib')
const {PublicSearch,resolvePictures,mergePublic,safeUrl,public4,parseResults,extractLinks,searchPage}=require('../public-search.js')
const {queryFor}=require('../public-title.js')
const {terminate}=require('../local.js')
const {chromium}=require('playwright-core')
const title='关于举办2030年全国教师教学设计大赛的通知'
const body=title+'\n参赛对象：中小学教师。\n作品要求：必须提交教学设计和课件。\n作品提交截止时间：2030年5月11日。'
const extracted='屏幕文字\n'+title+'\n仅供测试内容\n提交材料另见附件'
const raw={text:'测试对话，不得被搜索',files:[{name:'long.png',buffer:Buffer.from('mock screenshot')}],warnings:[],imageStats:{cue:true}}
function pack(files){
 const locals=[],entries=[]
 let offset=0
 for(const [name,text] of Object.entries(files)){
  const data=Buffer.from(text),n=Buffer.from(name)
  const h=Buffer.alloc(30)
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6)
  h.writeUInt32LE(crc32(data),14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(n.length,26)
  const c=Buffer.alloc(46)
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4);c.writeUInt32LE(offset,42)
  entries.push(c,n);locals.push(h,n,data);offset+=h.length+n.length+data.length
 }
 const tail=Buffer.alloc(22),central=Buffer.concat(entries)
 tail.writeUInt32LE(0x06054b50);tail.writeUInt16LE(entries.length/2,8);tail.writeUInt16LE(entries.length/2,10)
 tail.writeUInt32LE(central.length,12);tail.writeUInt32LE(offset,16)
 return Buffer.concat([...locals,central,tail])
}
function doc(contents){
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+contents.split('\n').map(t=>'<w:p><w:r><w:t>'+t+'</w:t></w:r></w:p>').join('')+'</w:body></w:document>'
 return pack({'[Content_Types].xml':'<Types/>','word/document.xml':xml})
}
const origin='https://fixture.edu.cn'
const right=doc(body),wrong=doc(body.replaceAll('2030','2029'))
const html='<html><body><a href="related.docx">通知附件</a><a href="/main.zip">方案附件</a><a href="unrelated.docx">报名表</a></body></html>'
const mockRead={async analyze(rec,onText){
 assert.equal(rec.text,undefined)
 assert.equal(rec.files.length,1)
 onText(0,extracted)
 return {records:[],warnings:[]}
}}
async function main(){
 const item=queryFor(extracted)
 assert.ok(item)
 assert.equal(item.query,'全国 2030年 教师教学设计大赛 通知')
 for(const link of ['file:///tmp/local.pdf','http://127.0.0.1','https://test.edu.cn.evil.invalid/','https://x.gov.cn:8000','https://u:p@a.gov.cn','https://a.edu.cn/a?token=abc','https://a.edu.cn/foo.exe','https://private.invalid/','https://www.baidu.com/'])assert.equal(safeUrl(link),null)
 for(const ip of ['127.0.0.1','0.0.0.0','169.254.169.254','10.2.3.4','172.20.4.3','192.168.0.5','100.100.1.1','::1'])assert.equal(public4(ip),false)
 assert.equal(public4('8.8.8.8'),true)
 let logs=[],attempts=[],queries=[]
 const io={
  async search(q){queries.push(q);return {items:[{urls:['https://private.invalid/']},{urls:['https://www.baidu.com/link?url=opaque']}]}},
  async get(url,cap){
   attempts.push(url.href)
   if(url.host==='www.baidu.com')return {location:origin+'/news/post.htm'}
   if(url.pathname.endsWith('.htm'))return {buffer:Buffer.from(html),type:'text/html'}
   if(url.pathname.endsWith('.docx'))return {buffer:wrong}
   if(url.pathname==='/main.zip')return {buffer:pack({'notice.docx':right,'another.exe':'SKIP'})}
   throw Error('unexpected link')
  },
  async links(page){assert.equal(page,html);return ['http://127.0.0.1/x.pdf','related.docx','/main.zip']}
 }
 const finder=new PublicSearch({},s=>logs.push(s),async()=>{},io)
 const bundle=await resolvePictures(raw,finder,mockRead)
 assert.equal(bundle.hits.length,1,JSON.stringify([attempts,bundle.notes,logs]))
 assert.equal(bundle.rec.files.length,0)
 assert.deepEqual(queries,[item.query])
 assert.deepEqual(attempts,['https://www.baidu.com/link?url=opaque',origin+'/news/post.htm',origin+'/news/related.docx',origin+'/main.zip'])
 const {rec,answer}=mergePublic(bundle,{records:[],warnings:[]})
 assert.deepEqual(rec.files[0].buffer,right)
 assert.equal(rec.files[0].publicSource,origin+'/main.zip')
 assert.equal(answer.records[0].作品提交截止时间,'2030-05-11')
 assert.deepEqual(answer.records[0].fileIndexes,[0])
 assert.ok(!JSON.stringify([logs,queries]).includes('测试对话'))
 const mixed=await resolvePictures({...raw,files:[{name:'direct.pdf',buffer:Buffer.from('direct')},...raw.files]},finder,mockRead)
 const merged=mergePublic(mixed,{records:[],warnings:[]})
 assert.equal(queries.length,1)
 assert.equal(merged.rec.files.length,2)
 assert.equal(merged.answer.records[0].fileEvidence[0].fileIndex,1)
 for(const provider of [
  {search:async()=>({items:[],empty:true})},
  {search:async()=>({blocked:true})},
  {...io,links:async()=>['related.docx']},
  {...io,get:async()=>({location:'http://127.0.0.1/a.pdf'})},
  {...io,get:async()=>({buffer:Buffer.from('<html>声称同名</html>'),type:'text/html'}),links:async()=>[]}
 ]){
  const f=new PublicSearch({},()=>{},async()=>{},provider)
  const out=await resolvePictures(raw,f,mockRead)
  assert.equal(out.hits.length,0)
  assert.equal(out.rec.files.length,0)
  assert.equal(out.misses,1)
 }
 const none=await resolvePictures(raw,finder,{async analyze(r,onText){onText(0,'这是文件要求');return {warnings:[]}}})
 assert.equal(none.queries,0);assert.equal(none.hits.length,0);assert.equal(none.rec.files.length,0)
 assert.equal((await resolvePictures(raw,new PublicSearch({baidu:false}),mockRead)).queries,0)
 await finder.close()
 console.log('PASS keyword-only queries, no upload on misses or challenge, strict source, checked actual Word in ZIP, dedup and direct file indexes')
 if(process.env.CONTEST_TEST==='1'){
  // Run the real DOM and search-page code with no outbound requests.
  const browser=await chromium.launch({channel:'msedge',headless:true})
  try{
   const mock={newContext:async opts=>{
    const ctx=await browser.newContext(opts)
    const install=ctx.route.bind(ctx)
    ctx.route=async()=>{
     await install('**/*',async route=>{
      assert.equal(new URL(route.request().url()).searchParams.get('wd'),item.query)
      await route.fulfill({contentType:'text/html; charset=utf-8',body:'<div id="content_left"><div class="result" mu="'+origin+'/test"><h3><a href="/link?url=AAAA">比赛通知</a></h3></div></div>'})
     })
    }
    return ctx
   }}
   const result=await searchPage(mock,item.query)
   assert.equal(result.items[0].urls[0],origin+'/test')
   const reader=new PublicSearch({})
   reader.session=browser
   assert.deepEqual(await reader.links(html),['related.docx','/main.zip'])
   const p=await browser.newPage()
   await p.setContent('<title>百度安全验证</title>')
   assert.equal((await p.evaluate(parseResults)).blocked,true)
   console.log('PASS Edge isolated search, no live network, inert link parser and challenge detection')
  }finally{await browser.close()}
 }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(terminate)
