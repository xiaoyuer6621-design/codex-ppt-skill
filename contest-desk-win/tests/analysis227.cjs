'use strict'
// Offline synthetic fixtures. No customer files, cloud access or browser.
const assert=require('node:assert/strict')
const {crc32}=require('node:zlib')
const {readNotice,LocalAnalyzer,terminate}=require('../local.js')
const {enrich}=require('../needs.js')
const {expand}=require('../materials.js')
const Analyzer=require('../analyzer.js')
const title='关于举办云岭省竹溪市晴柳区第九届2029年幼儿园教学设计大赛的通知'
const list='必交材料\n1.说课稿\n2.教学设计\n任选其一\n1.微视频\n2.PPT课件'
const body=[title,'参赛对象：全区幼儿园教师',list,'课件须为PPTX格式，页数不超过20页','报名截止时间为2029年5月11日，作品提交截止时间为2029年5月15日17时30分','比赛时间：2029年5月19日','评分标准：满分100分'].join('\n')
function verify(r){
 assert.ok(r)
 assert.deepEqual([r.省份,r.城市,r.区县],['云岭省','竹溪市','晴柳区'])
 assert.equal(r.比赛年份,'2029')
 assert.equal(r.报名截止时间,'2029-05-11')
 assert.equal(r.作品提交截止时间,'2029-05-15 17:30')
 assert.equal(r.比赛时间,'2029-05-19')
 assert.match(r.需要制作的内容,/说课稿[\s\S]+教学设计[\s\S]+微视频[\s\S]+PPT课件/)
 assert.match(r.必做及选做关系,/必交材料[\s\S]+说课稿[\s\S]+任选其一[\s\S]+微视频[\s\S]+PPT课件/)
 assert.match(r['字数、页数及时长要求'],/20页/)
 assert.match(r.文件格式及排版要求,/PPTX/)
}
// Tiny uncompressed ZIP with UTF-8 names. Also used for the OOXML fixture.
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
function scannedPDF(jpeg){
 const stream=(attrs,data)=>'<< '+attrs+' /Length '+data.length+' >>\nstream\n'+data+'\nendstream'
 const pages=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 800 300] /Resources << /Font << /F1 4 0 R >> /XObject << /Pic 5 0 R >> >> /Contents 6 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  stream('/Type /XObject /Subtype /Image /Width 1600 /Height 600 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',jpeg.toString('latin1')),
  stream('','q 800 0 0 300 0 0 cm /Pic Do Q\nBT /F1 8 Tf 10 10 Td (Scan from offline test suite. Watermark example 01.) Tj ET')
 ]
 let data='%PDF-1.5\n',table='xref\n0 7\n0000000000 65535 f \n'
 pages.forEach((s,i)=>{table+=String(data.length).padStart(10,'0')+' 00000 n \n';data+=(i+1)+' 0 obj\n'+s+'\nendobj\n'})
 return Buffer.from(data+table+'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n'+data.length+'\n%%EOF\n','latin1')
}
async function run(){
 verify(readNotice(body,0))
 assert.ok(readNotice(title+'\n'+list,0))
 for(const s of [title+'\n必交材料',title+'\n作品要求：详见附件',title+'\n是否必须提交课件？',body+'\n报价单',body+'\n付款成功'])assert.equal(readNotice(s,0),null)
 const date=s=>readNotice(title+'\n参赛人员：教师\n'+s,0)
 assert.equal(date('作品提交截止：2029年2月29日').作品提交截止时间,'')
 assert.equal(date('作品提交截止：5月14日').作品提交截止时间,'')
 assert.match(date('作品提交截止：5月14日').备注,/日期待核实/)
 assert.equal(date('初赛作品报送截止：2029年3月2日\n复赛作品报送截止：2029年4月25日').作品提交截止时间,'待核实')
 assert.equal(date('作品提交截止：2029年5月11日下午3时30分').作品提交截止时间,'2029-05-11 15:30')
 const a=new LocalAnalyzer({},()=>{})
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body.split('\n').map(t=>'<w:p><w:r><w:t>'+t+'</w:t></w:r></w:p>').join('')+'</w:body></w:document>'
 const docx=pack({'[Content_Types].xml':'<Types/>','word/document.xml':xml})
 const zip=pack({'通知.docx':docx,'付款信息.txt':body,'不明资料.txt':'只有课件吗？'})
 const chat=await expand({customerText:'里面东西都包含还是只有课件\n是否只包含课件？',files:[{name:'资料.zip',buffer:zip}]})
 assert.equal(chat.files.length,2)
 const answer=await a.analyze(chat)
 assert.equal(answer.records.length,1)
 const row=answer.records[0]
 verify(row);assert.deepEqual(row.fileIndexes,[0]);assert.match(row.备注,/来自压缩包/)
 enrich(answer.records,chat)
 assert.ok(!row.客户实际委托内容)
 enrich(answer.records,{...chat,customerText:'我只要课件'})
 assert.equal(row.客户实际委托内容,'课件')
 const c=require('@napi-rs/canvas').createCanvas(1600,600),g=c.getContext('2d')
 g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.fillStyle='black';g.font='54px "Noto Sans CJK SC","Microsoft YaHei",sans-serif'
 ;['关于举办2029年云松教师教学技能大赛的通知','参赛对象：中小学教师','作品要求：每人须提交教学设计和课件','作品提交截止时间：2029年5月7日'].forEach((s,k)=>g.fillText(s,60,90+k*125))
 const pdf=scannedPDF(c.toBuffer('image/jpeg',95))
 const parts=await Analyzer.readFile('资料.pdf',pdf,true,true)
 assert.match(parts.text,/Watermark/);assert.equal(parts.images.length,1)
 if(process.env.CONTEST_OCR_TEST==='1'){
  for(const f of [{name:'资料.pdf',buffer:pdf},{name:'资料.png',buffer:c.toBuffer('image/png')}]){
   const data=await a.analyze({files:[f]})
   assert.equal(data.records.length,1,data.warnings.join(' / '))
   assert.match(data.records[0].需要制作的内容,/教学设计/)
   console.log('PASS local OCR '+f.name)
  }
 }
 console.log('PASS local notice fields, deadlines, separate chat intent, ZIP/Word extraction and scanned PDF rendering')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(terminate)
