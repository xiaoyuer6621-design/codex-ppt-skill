'use strict'
// Exercise the real desktop API + Feishu client, with disposable configuration.
// Only the authenticated loopback dashboard is live. Device and cloud replies
// are synthetic. No browser, account, chat, customer file or external network.
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const root=fs.mkdtempSync(path.join(os.tmpdir(),'desk-identity-'))
process.chdir(path.resolve(__dirname,'..'))
process.env.CONTEST_DATA=root
process.env.CONTEST_EXE=path.resolve('dist','ContestDesk','ContestDesk.exe')
require('node:child_process').spawnSync=(_,args,opt)=>{
 assert.ok(['--seal','--unseal'].includes(args[0]))
 return {status:0,stdout:opt.input}
}
const inject=(file,exports)=>{
 const id=require.resolve('../'+file+'.js')
 require.cache[id]={id,filename:id,exports,loaded:true}
}
let opened=0
inject('collector',class {
 async open(){opened++;this.ctx={};this.p={isClosed:()=>false}}
 async close(){}
})
inject('public-search',{})
inject('materials',{})
const folder='DemoFolder_233',appId='FixtureDesk',appSecret='fixture-app-secret'
const folderToken='https://fixture.feishu.cn/drive/folder/'+folder+'?from=test'
const feishuUrl='https://fixture.feishu.cn/sheets/DemoSheet'
const access='personal-test-access',device='local-secret-device',tenant='fixture-tenant-access'
const verifyUrl='https://accounts.feishu.cn/oauth/v1/device/verify?user_code=DEMO'
let polls=0
inject('drive-auth',{
 async begin(c,remember){
  assert.equal(c.appId,appId);assert.equal(c.appSecret,appSecret);assert.equal(remember,false)
  return {url:verifyUrl,code:'DEMO',device,expires:Date.now()+200000,interval:0}
 },
 async poll(c,d){
  assert.equal(d,device);polls++
  return {access,refresh:'',expires:Date.now()+3600000,refreshExpires:0}
 }
})
const originalFetch=global.fetch,requests=[],uploads=[],violations=[]
let origin,deny=true
const reply=(code,body)=>new Response(JSON.stringify({code,msg:'fixture raw response',...body}),{status:code?403:200})
global.fetch=async (input,o={})=>{
 const url=new URL(input)
 if(origin&&url.origin===origin&&url.pathname==='/api')return originalFetch(input,{...o,redirect:'error'})
 try{
  assert.equal(url.origin,'https://open.feishu.cn')
  assert.equal(o.redirect,'error')
  const auth=new Headers(o.headers).get('authorization')
  const route=url.pathname.replace(/^\/open-apis/,'')
  requests.push(route)
  if(route==='/auth/v3/tenant_access_token/internal'){
   assert.deepEqual(JSON.parse(o.body),{app_id:appId,app_secret:appSecret})
   return reply(0,{tenant_access_token:tenant,expire:7200})
  }
  if(route==='/sheets/v3/spreadsheets/DemoSheet/sheets/query'){
   assert.equal(auth,'Bearer '+tenant)
   return reply(0,{data:{sheets:[]}})
  }
  if(route==='/bot/v3/info'){
   assert.equal(auth,'Bearer '+tenant)
   return reply(0,{bot:{app_name:'演示应用'}})
  }
  if(route==='/drive/explorer/v2/folder/'+folder+'/meta'){
   return auth==='Bearer '+tenant?reply(91204):reply(0,{data:{name:'测试目录',token:folder}})
  }
  assert.equal(route,'/drive/v1/files/upload_all')
  assert.equal(o.method,'POST')
  const f=o.body,file=f.get('file')
  assert.equal(f.get('parent_type'),'explorer')
  assert.equal(f.get('parent_node'),folder)
  assert.equal(f.get('file_name'),file.name)
  assert.match(file.name,/\.txt$/i)
  assert.equal(Number(f.get('size')),file.size)
  assert.equal(await file.text(),auth==='Bearer '+access?
   '比赛文件助手本人上传测试，不含客户信息，可以删除。\r\n':
   '比赛文件助手上传测试。此文件不含客户资料，可以删除。\r\n')
  uploads.push(auth)
  return deny||auth==='Bearer '+tenant?reply(1061004):reply(0,{data:{file_token:'fixture-file-id'}})
 }catch(e){
  // The production client can swallow fetch errors on optional lookups.
  violations.push(e);throw e
 }
}
const plain=console.log
const checkSafe=text=>{
 for(const value of [appSecret,access,device,tenant,'fixture raw response','fixture-file-id'])
  assert.ok(!text.includes(value),'sensitive value in dashboard reply or log')
}
console.log=async s=>{
 if(!s.startsWith('READY ')){checkSafe(s);return}
 try{
  const u=new URL(s.slice(6));origin=u.origin
  assert.equal(u.hostname,'127.0.0.1')
  const api=async (op,fields={},allowFailure=false)=>{
   const r=await fetch(origin+'/api',{method:'POST',headers:{origin,'x-desk':u.hash.slice(1)},body:JSON.stringify({op,...fields})})
   const text=await r.text()
   checkSafe(text)
   if(violations.length)throw violations[0]
   const body=JSON.parse(text)
   if(allowFailure&&r.status===400)return {ok:false,message:body.error}
   assert.equal(r.status,200,op+': '+body.error)
   return body.value
  }
  const enabled=async expected=>{
   const state=await api('status')
   assert.equal(state.personal.enabled,expected)
   if(expected)assert.equal(state.personal.renew,false)
   assert.ok(Array.isArray(state.reports))
   const {cfg}=await api('settings')
   assert.equal(cfg.hasSecret,true)
   assert.equal(cfg.appSecret,undefined)
  }
  const attempt=async expected=>{
   const n=uploads.length,before=polls
   const {nonce,url,code}=await api('userDriveStart',{remember:false})
   assert.ok(nonce);assert.equal(url,verifyUrl);assert.equal(code,'DEMO')
   assert.equal(uploads.length,n)
   await enabled(false)
   const result=await api('userDrivePoll',{nonce})
   if(!expected)assert.equal(result.code,1061004)
   assert.equal(result.ok,expected,result.message)
   assert.ok(result.message)
   assert.equal(polls,before+1)
   assert.deepEqual(uploads.slice(n),['Bearer '+access])
   await enabled(expected)
  }
  await api('save',{data:{cloud:true,feishuUrl,folderToken,appId,appSecret,url:'https://example.invalid/',archiveDir:root}})
  await api('open')
  await enabled(false)
  assert.equal(requests.length,0)
  const check=()=>api('checkDrive',{data:{appId,folderToken,feishuUrl,appSecret:''}})
  assert.equal((await check()).code,1061004)
  const cancelled=await api('userDriveStart',{remember:false})
  await api('userDriveCancel',{nonce:cancelled.nonce})
  assert.equal((await api('userDrivePoll',{nonce:cancelled.nonce},true)).ok,false)
  assert.equal(polls,0)
  await attempt(false)
  deny=false
  await attempt(true)
  const edited={appId,folderToken:folderToken.replace(folder,'OtherFolder')}
  const mismatch=await api('checkDrive',{data:edited},true)
  assert.equal(mismatch.ok,false)
  assert.equal((await check()).ok,true)
  assert.deepEqual(uploads,[tenant,access,access,access].map(x=>'Bearer '+x))
  assert.ok(!requests.some(x=>/^\/(sheets|wiki)\//.test(x)))
  // Sheet operations keep the app identity, even while originals use the user.
  await api('probe')
  assert.equal(requests.filter(x=>x.startsWith('/sheets/')).length,1)
  await api('userDriveOff')
  await enabled(false)
  assert.equal((await check()).code,1061004)
  assert.equal(uploads.at(-1),'Bearer '+tenant)
  assert.equal(uploads.length,5)
  await attempt(true)
  await api('save',{data:{folderToken:'https://fixture.feishu.cn/drive/folder/OtherFolder'}})
  await enabled(false)
  assert.equal(uploads.length,6)
  assert.equal(requests.filter(x=>/^\/(sheets|wiki)\//.test(x)).length,1)
  assert.equal(opened,1)
  plain('PASS opt-in user TXT proof, denied proof stays off, exact saved folder, tenant-only Sheets, masked state, disable and folder change')
  process.stdin.end()
 }catch(e){console.error(e);process.exit(1)}
}
Object.defineProperty(process,'stdin',{value:new (require('node:stream').PassThrough)()})
process.on('exit',()=>{try{fs.rmSync(root,{recursive:true,force:true})}catch{}})
require('../server.js')
