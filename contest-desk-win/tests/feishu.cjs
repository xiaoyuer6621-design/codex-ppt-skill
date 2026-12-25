'use strict';
// Offline contract checks. No remote requests, no login and no customer data.
const Feishu=require('../feishu.js');
const ok=(x,m)=>{if(!x)throw Error(m)};
const rejects=async(f,m)=>{try{await f()}catch{return}throw Error(m)};
const main='比赛资料总库',hot='高频咨询比赛',soon='近期截止比赛',queue='待核实资料';
const views=['名称','生成标记'];
const headers={[main]:['比赛名称','年份','备注'],[hot]:views,[soon]:views,[queue]:['名称']};
const sheets=[{title:'旧总表',sheet_id:'s1',grid_properties:{row_count:450,column_count:3}}];
const data={s1:[['标题','人工列','年份'],['甲','保留','2026']]};
data.s1[449]=['远端记录','保留','2025'];
const original=global.fetch;
let inserts=0,offline=false;
async function fake(url,r){
 const body=r.body instanceof FormData?r.body:r.body?JSON.parse(r.body):{};
 const reply=(data)=>({ok:true,json:async()=>({code:0,data})});
 if(url.includes('/auth/'))return {ok:true,json:async()=>({code:0,tenant_access_token:'mock'})};
 if(url.includes('/wiki/'))return reply({node:{obj_type:'sheet',obj_token:'stub'}});
 if(url.endsWith('/sheets/query'))return reply({sheets});
 if(url.endsWith('/sheets_batch_update')){
  const id='s'+(sheets.length+1);
  sheets.push({title:body.requests[0].addSheet.properties.title,sheet_id:id,grid_properties:{row_count:10,column_count:4}});
  data[id]=[];return reply({});
 }
 if(url.endsWith('/dimension_range')){
  const d=body.dimension,s=sheets.find(t=>t.sheet_id===d.sheetId);
  s.grid_properties[d.majorDimension==='ROWS'?'row_count':'column_count']+=d.length;
  return reply({});
 }
 const decode=s=>s.match(/(s\d+)!([A-Z])(\d+):[A-Z](\d+)/);
 if(url.includes('/values/')){
  const [,id,,a,b]=decode(url);return reply({valueRange:{values:data[id].slice(a-1,+b)}});
 }
 if(url.includes('/upload_all'))return reply({file_token:'dummy'});
 if(url.includes('/values_append')){
  inserts++;if(offline)throw Error('simulated timeout');
 }
 for(const {range,values} of body.valueRanges||[body.valueRange]){
  const [,id,c,a]=decode(range);
  values.forEach((row,i)=>row.forEach((v,j)=>{(data[id][a-1+i]??=[])[c.charCodeAt(0)-65+j]=v}));
 }
 return reply({});
}
async function run(){
 global.fetch=fake;
 const c={feishuUrl:'https://example.feishu.cn/wiki/Example',folderToken:'demo',appId:'example',appSecret:'example',mapping:{比赛名称:'标题'},mainSheet:'旧总表'};
 const f=new Feishu(c);
 await f.probe();ok(sheets.length===1,'read-only probe');
 await f.init(headers);ok(sheets.length===4,'sheet count');
 const [first,last]=await f.read(main);ok(first.比赛名称==='甲'&&last._row===450,'mapping and pagination');
 await f.write(main,{备注:'=example'},first);
 ok(data.s1[1][1]==='保留'&&data.s1[1][3]==="'=example",'partial update and formula safety');
 await rejects(()=>f.write(main,{年份:'2027'},first),'stale row');
 await f.write(main,{比赛名称:'新记录'});ok(data.s1[450][0]==='新记录','append');
 const marked=名称=>({名称,生成标记:'ContestDesk/1'});
 await f.replaceView(hot,[marked('A'),marked('B')]);
 await f.replaceView(hot,[marked('C')]);ok((await f.read(hot)).length===1,'view shrink');
 data.s2[2]=['人工行'];await rejects(()=>f.replaceView(hot,[]),'protect foreign rows');
 await rejects(()=>f.replaceView(main,[]),'protect main');
 ok((await f.upload(new Uint8Array([1]),'sample.txt')).endsWith('/file/dummy'),'upload');
 offline=true;await rejects(()=>f.write(main,{比赛名称:'测试'}),'write timeout');
 ok(inserts===2,'never blindly retry');
 await new Feishu({...c,feishuUrl:'https://example.feishu.cn/sheets/Test'}).probe();
 await rejects(()=>new Feishu({...c,feishuUrl:'https://example.invalid/sheets/Test'}).probe(),'reject foreign hosts');
 console.log('Feishu mock contract checks passed');
}
run().finally(()=>global.fetch=original).catch(e=>{console.error(e);process.exitCode=1});
