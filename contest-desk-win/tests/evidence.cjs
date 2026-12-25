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

const title='2028年蓝帆征文比赛', requirement='参赛作品须为八百字以内原创短文';
const docText=title+'通知\n'+requirement+'。';
const client='虚构委托哨兵，我想制作演讲稿。';
const event=(index,source,changes={})=>({
  比赛名称:'蓝帆征文比赛',比赛年份:'2028',fileIndexes:[index],
  客户实际委托内容:'不得采纳',客户交稿时间:'2028-02-01',
  fileEvidence:[{fileIndex:index,source,kind:'notice',title,requirement,...changes}]
});
async function test(){
  const file=asFile('notice.txt',docText);
  const noChat=asFile('请看比赛要求.txt','你好，白色小鸟在树枝休息。');
  const archive=asFile('素材.zip',zip({'legit.txt':docText,'unrelated.exe':'ignored'}));
  const doc=asFile('guide.docx',zip({'[Content_Types].xml':'<Types/>','word/document.xml':'<w:p><w:t>'+docText+'</w:t></w:p>'}));
  const photoCanvas=createCanvas(650,180);
  const ctx=photoCanvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,650,180);
  const other=asFile('unrelated.png',photoCanvas.toBuffer('image/png'));
  ctx.fillStyle='black';ctx.font='25px sans-serif';
  ctx.fillText(title,20,40);ctx.fillText(requirement,20,90);
  const picture=asFile('notice.png',photoCanvas.toBuffer('image/png'));
  const ai=new Analyzer({filesOnly:true,sendImages:true});
  assert.equal(typeof Analyzer.readFile,'function');
  let hits=0;
  ai.request=async()=>{hits++;throw Error('No outbound request expected')};
  for(const files of [[],[noChat],[archive],[asFile('素材.docx',archive.buffer)],[asFile('竞赛.doc','unreadable')],[asFile('价格表.txt',docText)],[asFile('汇总.txt',docText+'\n聊天记录\n单价：5元/页')]]){
    const r=await ai.analyze({text:client+docText,files});
    assert.deepEqual(r.records,[]);
    if(files.includes(archive)) assert.ok(r.warnings.length);
  }
  assert.equal(hits,0);
  const locked=new Analyzer({filesOnly:true,sendImages:false});locked.request=ai.request;
  assert.equal((await locked.analyze({files:[picture],text:client})).records.length,0);
  assert.equal(hits,0);
  let reply;
  ai.request=async messages=>{
    hits++;
    const c=messages[1].content;
    if(typeof c==='string' && c.includes('虚构委托哨兵')){
      assert.ok(JSON.parse(c).verified[0].name==='蓝帆征文比赛');
      return JSON.stringify({requests:[{index:0,task:'演讲稿',due:'2028-01-10',比赛名称:'绝不能改写原赛事'}],
        records:[event(99,'text')]});
    }
    assert.doesNotMatch(JSON.stringify(c),/虚构委托哨兵|白色小鸟|unrelated\.png|客户口述赛事/);
    if(Array.isArray(c)) {
      assert.ok(c.some(x=>x.type==='image_url' && x.image_url.url.startsWith('data:image/jpeg;base64,')));
      assert.equal(JSON.parse(c[0].text).text,'');
    }
    return JSON.stringify({records:reply});
  };
  reply=[event(0,'image',{title:'普通图片',requirement:'无法辨认'}),event(0,'text'),{比赛名称:'客户口述赛事',fileIndexes:[0]}];
  assert.equal((await ai.analyze({files:[other],text:client+docText})).records.length,0);
  assert.equal(hits,1,'No client pass without verified attachments');
  reply=[event(0,'text',{requirement:'参赛作品不得超过四万字'}),event(1,'text'),event(0,'image'),
     {...event(0,'text'),比赛名称:'另一场比赛'},{...event(0,'text'),fileIndexes:[0,5]}];
  const forged=await ai.analyze({files:[file],text:client});
  assert.equal(forged.records.length,0);assert.ok(forged.warnings.length);
  reply=[event(1,'text')];
  const ok=await ai.analyze({text:client,files:[noChat,doc,archive]});
  assert.equal(ok.records.length,1);
  const row=ok.records[0];assert.deepEqual(row.fileIndexes,[1]);assert.equal(row.fileEvidence[0].requirement,requirement);
  assert.equal(row.比赛名称,'蓝帆征文比赛');assert.equal(row.客户实际委托内容,'演讲稿');assert.equal(row.客户交稿时间,'2028-01-10');
  reply=[event(0,'image')];
  const pic=await ai.analyze({files:[picture]});
  assert.equal(pic.records.length,1);assert.equal(pic.records[0].fileEvidence[0].source,'image');
  assert.equal(pic.records[0].客户实际委托内容,'未注明');
  console.log('PASS filesOnly: isolated evidence, local verification, opt-in mocked image proof, no chat-only record, no archives.');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
