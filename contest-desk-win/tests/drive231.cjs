'use strict'
const assert=require('node:assert/strict')
const Feishu=require('../feishu.js')
const id='LocalFixture',secret='demo',origin='https://open.feishu.cn/open-apis',folder='folder_Demo'
const folderToken=['https://example.feishu.cn','drive','folder',folder].join('/')+'?test=1'
const make=()=>new Feishu({appId:id,appSecret:secret,folderToken})
async function run(){
 const saved=global.fetch
 let upload=0,read=0,auth=0,posted=0,params=[],botInfo=true
 const res=(code,data,log='DEMOLOGONLY00001')=>new Response(JSON.stringify({code,msg:'unused raw reply',...data}),{status:code===1061004?403:200,headers:{'x-tt-logid':log}})
 global.fetch=async(url,o)=>{
  assert.ok(url.startsWith(origin+'/'))
  assert.equal(o.redirect,'error')
  const path=url.slice(origin.length)
  params.push(path)
  if(path==='/auth/v3/tenant_access_token/internal'){
   assert.deepEqual(JSON.parse(o.body),{app_id:id,app_secret:secret})
   return res(auth,{tenant_access_token:'temporary',expire:7200})
  }
  assert.equal(o.headers.Authorization,'Bearer temporary')
  if(path==='/bot/v3/info')return res(botInfo?0:99991672,{bot:{app_name:'演示应用',open_id:'not-in-output'}})
  if(path==='/drive/explorer/v2/folder/'+folder+'/meta'){
   assert.equal(o.headers['Content-Type'],'application/json; charset=utf-8')
   if(read===null)throw Error('unreachable')
   return res(read,{data:{name:'测试目录',token:folder}},'DEMOLOGREAD00002')
  }
  assert.equal(path,'/drive/v1/files/upload_all')
  assert.equal(o.method,'POST')
  const form=o.body,file=form.get('file')
  assert.deepEqual([...form.keys()],['file_name','parent_type','parent_node','size','file'])
  assert.equal(form.get('parent_type'),'explorer')
  assert.equal(form.get('parent_node'),folder)
  assert.equal(Number(form.get('size')),file.size)
  assert.ok(file.size>0&&file.size<240)
  if(file.name!=='sample.pdf'){
   assert.match(file.name,/^比赛文件助手-上传测试-\d{14}\.txt$/)
   assert.equal(await file.text(),'比赛文件助手上传测试。此文件不含客户资料，可以删除。\r\n')
  }
  posted++
  return res(upload,{data:{file_token:'unused_file_token'}})
 }
 try{
  await assert.rejects(new Feishu({appId:id,appSecret:secret,folderToken:'https://example.invalid/drive/folder/x'}).checkDrive(),/文件夹/)
  assert.equal(params.length,0)
  const cases=[
    [0,0,true,/已接收/],[0,1061004,false,/能读取/],[1061004,1061004,false,/同时拒绝/],
    [99991672,0,true,/已接收/],[0,99991672,false,/接口权限/],[1061003,1061003,false,/重新|复制/],
    [91204,1061004,false,/同时拒绝/],[91203,1061004,false,/未找到/],
    [91205,1061004,false,/已删除/],[99991672,1061004,false,/缺少读取文件夹信息的接口权限/],
    [91201,1061004,false,/未能核实/],[null,1061004,false,/未收到有效回复/]
  ]
  for(const [a,b,ok,msg] of cases){
   const start=params.length
   read=a;upload=b
   const r=await make().checkDrive()
   assert.equal(r.ok,ok)
   assert.equal(r.code,upload)
   assert.equal(r.bot,'演示应用')
   assert.equal(r.folder,read===0?'测试目录':'')
   assert.equal(r.logId,ok?'':'DEMOLOGONLY00001')
   assert.match(r.message,msg)
   assert.doesNotMatch(JSON.stringify(r),/unused|not-in-output|folder_demo|temporary|https:|LocalFixture|DEMOLOGREAD/i)
   assert.equal(params.length-start,4)
   if(upload===1061004){
    if(read)assert.ok(r.message.includes('目录查询码 '+read))
    else assert.doesNotMatch(r.message,/目录查询码/)
    assert.match(r.message,/飞书客服/)
    assert.match(r.message,[91203,91205].includes(read)?/替换第二栏/:/可用范围包含该文件夹所有者/)
   }
  }
  assert.equal(posted,cases.length)
  botInfo=false;read=0;upload=0
  assert.ok((await make().checkDrive()).ok)
  assert.equal(posted,cases.length+1)
  auth=10003
  const e=await make().checkDrive()
  assert.equal(e.code,10003)
  assert.equal(posted,cases.length+1)
  auth=0;upload=1061004
  const real=make();real.host='https://example.feishu.cn'
  await assert.rejects(real.upload(Buffer.from('sample'),'sample.pdf'),/1061004.*上传测试文件/)
  assert.ok(params.every(x=>!x.includes('sheets')&&!x.includes('wiki')&&!x.includes('delete')))
  console.log('PASS explicit TXT probe, identical upload target, denied write/metadata/scope/credential paths, no sheets or live network')
 }finally{global.fetch=saved}
}
run().catch(e=>{console.error(e);process.exitCode=1})
