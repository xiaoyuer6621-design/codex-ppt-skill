'use strict';
// Entirely synthetic. fetch is replaced before any API request.
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {createCanvas}=require('@napi-rs/canvas');
const Analyzer=require('../analyzer.js');
const asFile=(name,buffer)=>({name,buffer:Buffer.from(buffer)});
function zip(entries) {
  const local=[],central=[];
  let offset=0;
  for(const [filename,body] of Object.entries(entries)){
    const file=Buffer.from(filename), bytes=Buffer.from(body);
    const head=Buffer.alloc(30), row=Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50,0);head.writeUInt16LE(20,4);
    head.writeUInt32LE(crc32(bytes),14);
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
function pdf(){
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 120 120] /Resources << >> /Contents 4 0 R >>',
    '<< /Length 4 >>\nstream\nq Q\nendstream'];
  let src='%PDF-1.4\n', xref='xref\n0 5\n0000000000 65535 f \n';
  objs.forEach((s,i)=>{xref+=String(src.length).padStart(10,'0')+' 00000 n \n';src+=(i+1)+' 0 obj\n'+s+'\nendobj\n';});
  return Buffer.from(src+xref+'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+src.length+'\n%%EOF\n');
}
async function test(){
  let body, hits=0, responseBody={ok:true};
  const original=global.fetch;
  global.fetch=async(url,cfg)=>{
    hits++;body=JSON.parse(cfg.body);
    assert.equal(String(url),'https://example.invalid/v1/chat/completions');
    assert.equal(cfg.redirect,'error');
    assert.equal(body.response_format.type,'json_object');
    return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(responseBody)}}]})};
  };
  try{
    const cfg={aiUrl:'https://example.invalid/v1/',model:'fake-model'};
    const ai=new Analyzer(cfg);
    assert.match(await ai.probe(),/通过/);
    await assert.rejects(new Analyzer({...cfg,aiUrl:'http://example.invalid/v1'}).probe(),/HTTPS/);
    assert.equal(hits,1);
    const img=createCanvas(25,25).toBuffer('image/png');
    const none=await ai.analyze({text:'无关闲谈\n请看付款凭证',files:[asFile('一张图.png',img)]});
    assert.deepEqual(none.records,[]);assert.equal(hits,1);assert.ok(none.warnings.length);
    const doc=zip({'word/document.xml':'<w:p><w:t>雨滴实验</w:t><w:t>大赛</w:t></w:p>'});
    const slides=zip({'ppt/slides/slide1.xml':'<a:p><a:t>课件时长九分钟</a:t></a:p>'});
    const book=zip({'xl/sharedStrings.xml':'<sst><si><t>报名须知</t></si></sst>',
      'xl/worksheets/sheet1.xml':'<worksheet><row><c t="s"><v>0</v></c></row></worksheet>'});
    const bundle=zip({'note.txt':'征文稿件八百字','hidden.exe':'EXCLUDED_PRIVATE'});
    responseBody={records:[{'比赛名称':'雨滴实验大赛','比赛年份':'2028','作品提交截止时间':'2028-02-29 19:38',
      '报名截止时间':'2028-02-31','客户交稿时间':'2028-02-21',fileIndexes:[0,1,2,3,4,5,88],correction:true}]};
    const a=new Analyzer({...cfg,sendImages:true});
    const reply=await a.analyze({text:'EXCLUDED_PRIVATE\n比赛联系人：测试员，手机号 13000000000，地址 https://example.invalid/PRIVATE\n参赛选演讲。',
      files:[asFile('a.docx',doc),asFile('b.pptx',slides),asFile('c.xlsx',book),asFile('d.zip',bundle),asFile('e.png',img),asFile('f.pdf',pdf())]});
    assert.equal(hits,2);
    const content=body.messages[1].content;
    assert.ok(Array.isArray(content),String(reply.warnings));
    const txt=content[0].text;
    assert.doesNotMatch(txt,/EXCLUDED_PRIVATE|测试员|13000000000|PRIVATE/);
    for(const term of ['雨滴实验大赛','课件时长九分钟','报名须知','征文稿件八百字','参赛选演讲']) assert.ok(txt.includes(term),term+' '+reply.warnings.join(','));
    assert.equal(content.filter(p=>p.type==='image_url').length,2,reply.warnings.join(','));
    const item=reply.records[0];
    assert.deepEqual(item.fileIndexes,[0,1,2,3,4,5]);
    assert.equal(item.correction,true);assert.equal(item['报名截止时间'],'待核实');
    assert.equal(item['作品提交截止时间'],'2028-02-29 19:38');
    responseBody={wrong:true}; await assert.rejects(a.analyze({text:'征文比赛'}),/格式/);
    console.log('PASS analyzer: XML, ZIP, image opt-in, PDF rendering, privacy, mocked chat/completions, date and index validation');
  } finally {global.fetch=original;}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
