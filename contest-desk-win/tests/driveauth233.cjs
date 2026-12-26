'use strict'
// Protocol-only fixture. No external calls, personal data or real credentials.
const assert=require('node:assert/strict')
const {begin,poll,renew}=require('../drive-auth.js')
const c={appId:'DemoClient',appSecret:'MockCredentials!'}
const host='https://accounts.feishu.cn'
const verify=host+'/oauth/v1/device/verify'
const url=verify+'?flow_id=FlowFixture&user_code=TEST-TEST'
const token=host+'/oauth/v3/token'
const device='SampleDeviceNeverShow'
const info={verification_uri_complete:url,user_code:'TEST-TEST',device_code:device,expires_in:220,interval:4}
const result={code:0,token_type:'Bearer',access_token:'MockAccess',refresh_token:'MockRenew',expires_in:600,refresh_token_expires_in:7200,scope:'drive:file:upload offline_access'}
const now=Date.now(),date=Date.now,original=global.fetch
const calls=[]
const response=(obj,status=200)=>{
 global.fetch=async (endpoint,init)=>{
  calls.push({endpoint,...init,fields:Object.fromEntries(init.body)})
  if(obj instanceof Error)throw obj
  return new Response(JSON.stringify(obj),{status})
 }
}
function wire(endpoint,fields){
 const call=calls.at(-1)
 assert.equal(call.endpoint,endpoint)
 assert.equal(call.method,'POST')
 assert.equal(call.redirect,'error')
 assert.equal(call.headers['Content-Type'],'application/x-www-form-urlencoded')
 assert.deepEqual(call.fields,{client_id:c.appId,...fields})
 assert.equal(call.headers.Authorization,endpoint===token?undefined:'Basic '+Buffer.from(c.appId+':'+c.appSecret).toString('base64'))
}
const attempt=()=>poll(c,device,true)
const start=()=>begin(c,true)
async function rejected(action,pattern=/[\u4e00-\u9fff]/){
 const n=calls.length
 await assert.rejects(action,e=>{
  assert.match(e.message,pattern)
  assert.doesNotMatch(e.message,/Mock|SampleDevice|http:|https:|FlowFixture|TEST-TEST/)
  return true
 })
 assert.ok(calls.length<=n+1,'No fallback or replay on refusal')
}
async function check(){
 Date.now=()=>now
 response(info)
 assert.deepEqual(await begin(c),{url,code:info.user_code,device,expires:now+220000,interval:4000})
 wire(host+'/oauth/v1/device_authorization',{scope:'drive:file:upload'})
 response({...info,verification_uri_complete:undefined,verification_uri:verify,interval:undefined,expires_in:undefined})
 assert.deepEqual(await start(),{url:verify,device,code:info.user_code,expires:now+240000,interval:5000})
 wire(host+'/oauth/v1/device_authorization',{scope:result.scope})
 for(const u of [verify.replace('https:','http:'),verify.replace('.cn/','.cn.bad.invalid/'),verify.replace('.cn/','.cn@bad.invalid/'),verify+'/',verify+'#x',verify+'?next=https://bad.invalid',url+'&flow_id=b',verify+'?user_code=FAKE',verify+'?flow_id='+device,verify+'?flow_id=%00',verify+'?device_code=x']){
  response({...info,verification_uri_complete:u,verification_uri:verify})
  await rejected(start)
 }
 for(const delta of [{dpop_required:true},{client_assertion_required:true},{user_code:device},{user_code:'<invalid>'},{device_code:''},{expires_in:-1},{interval:0},{interval:300}]){
  response({...info,...delta})
  await rejected(start)
 }
 for(const [error,status] of [['authorization_pending',400],['slow_down',429],['authorization_pending',200]]){
  response({error},status)
  assert.deepEqual(await attempt(),{pending:true,slow:error==='slow_down'})
  wire(token,{grant_type:'urn:ietf:params:oauth:grant-type:device_code',device_code:device,client_secret:c.appSecret})
 }
 const one={access:result.access_token,refresh:'',expires:now+600000,refreshExpires:0}
 const saved={...one,refresh:result.refresh_token,refreshExpires:now+7200000}
 response(result)
 assert.deepEqual(await poll(c,device,false),one)
 assert.deepEqual(await attempt(),saved)
 response({...result,scope:'drive:file:upload'})
 assert.deepEqual(await attempt(),one)
 response({...result,scope:undefined,token_type:'bearer',refresh_token:undefined})
 assert.deepEqual(await attempt(),one)
 response({...result,refresh_token:'MockRotated'})
 assert.deepEqual(await renew(c,result.refresh_token),{...saved,refresh:'MockRotated'})
 wire(token,{grant_type:'refresh_token',refresh_token:result.refresh_token,client_secret:c.appSecret})
 response(result)
 assert.deepEqual(await renew(c,result.refresh_token),one,'Never re-use a spent refresh grant')
 for(const delta of [{token_type:'DPoP'},{token_type:undefined},{cnf:{jkt:'Mock'}},{dpop_jkt:'Mock'},{scope:'offline_access'},{scope:'drive:file:upload:readonly'},{scope:''},{scope:[]},{access_token:''},{expires_in:0},{refresh_token_expires_in:-9},{code:500}]){
  response({...result,...delta})
  await rejected(attempt)
 }
 for(const error of ['invalid_scope','insufficient_scope','invalid_client','invalid_grant','expired_token','access_denied','unauthorized_client','unsupported_grant_type','invalid_dpop_proof','MockUnknown']){
  response({error,error_description:url+device+c.appSecret},400)
  await rejected(attempt,error.endsWith('scope')?/drive:file:upload.*offline_access/:undefined)
 }
 response({error:'invalid_scope'},400)
 await rejected(()=>begin(c),/drive:file:upload(?!.*offline_access)/)
 response(new Error(url+device+c.appSecret))
 await rejected(attempt,/网络/)
 response({error:'invalid_grant'},400)
 await rejected(()=>renew(c,result.refresh_token),/重新/)
 const n=calls.length
 await rejected(()=>begin({...c,appSecret:''}))
 await rejected(()=>poll(c,''))
 await rejected(()=>renew(c,''))
 assert.equal(calls.length,n)
 console.log('drive-auth 2.3.3 mock protocol checks passed')
}
check().finally(()=>{global.fetch=original;Date.now=date}).catch(e=>{console.error(e);process.exitCode=1})
