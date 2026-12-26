'use strict'
// Feishu device grant. Credentials stay with the caller, never in logs,
// query strings or exceptions. No redirects, silent retries or scope expansion.
const accounts='https://accounts.feishu.cn'
const grant=accounts+'/oauth/v1/device_authorization'
const token=accounts+'/oauth/v3/token'
const upload='drive:file:upload'
const bad='飞书授权结果不完整，请重新发起本人授权。'
const scopeError='未取得用户身份上传权限。请在应用的权限管理中检查用户身份权限 drive:file:upload，发布后重新授权。'
const fail=message=>{throw Error(message)}
const valid=s=>typeof s==='string'&&s.length>0&&s.length<=16384&&!/[\s\x00-\x1f\x7f]/.test(s)
function seconds(value,fallback){
 if(value===undefined&&fallback)return fallback
 if(typeof value==='string'&&/^\d{1,10}$/.test(value))value=Number(value)
 if(!Number.isSafeInteger(value)||value<=0||value>315360000)fail(bad)
 return value
}
async function send(c,fields,remember,polling=false){
 if(!valid(c?.appId)||!valid(c?.appSecret)||c.appId.includes(':'))fail('请先保存配套的飞书应用 ID 和密钥。')
 const isGrant=!fields.grant_type
 const headers={'Content-Type':'application/x-www-form-urlencoded'}
 const form=new URLSearchParams({client_id:c.appId,...fields})
 if(isGrant)headers.Authorization='Basic '+Buffer.from(c.appId+':'+c.appSecret,'utf8').toString('base64')
 else form.set('client_secret',c.appSecret)
 let response,d
 try{
  response=await fetch(isGrant?grant:token,{method:'POST',headers,body:form,redirect:'error',signal:AbortSignal.timeout(16000)})
  d=await response.json()
 }catch{
  fail('飞书授权服务未正常响应，请检查网络后重新授权。')
 }
 if(!d||typeof d!=='object'||Array.isArray(d))fail(bad)
 if(d.dpop_required||d.proof_required||d.client_assertion_required)
  fail('飞书要求额外的身份验证，已停止授权。请联系组织管理员。')
 if(!response.ok||d.error!=null||d.code!=null&&d.code!==0&&d.code!=='0'){
  const kind=d.error
  if(polling&&[200,400,429].includes(response.status)&&['authorization_pending','slow_down'].includes(kind))
   return {pending:true,slow:kind==='slow_down'}
  if(kind==='invalid_scope'||kind==='insufficient_scope'||d.code===99991672||d.code==='99991672')
   fail(scopeError+(remember?' 若不需要自动续期，请取消记住授权再试。若需续期，请检查 offline_access 和刷新用户凭证设置。':''))
  if(kind==='invalid_client')fail('应用身份验证失败，请核对并保存同一飞书应用的 ID 和密钥。')
  if(kind==='invalid_grant'||kind==='expired_token')fail('本次授权已失效，请重新发起本人授权。')
  if(kind==='access_denied')fail('飞书未允许此次本人授权。请确认你可以使用此应用并已同意授权。')
  if(kind==='unsupported_grant_type'||kind==='unauthorized_client')fail('当前应用不支持这种授权方式，请联系应用管理员核对授权配置。')
  if(typeof kind==='string'&&/dpop|proof|assertion|policy/i.test(kind))fail('飞书要求额外的身份验证，已停止授权。请联系组织管理员。')
  fail('飞书未批准本次授权。请检查用户身份上传权限、应用可用范围及组织安全策略。')
 }
 return d
}
async function begin(c,remember=false){
 const d=await send(c,{scope:remember?upload+' offline_access':upload},remember)
 const url=d.verification_uri_complete||d.verification_uri
 const code=d.user_code,device=d.device_code
 if(typeof code!=='string'||!/^[A-Za-z0-9_-]{4,32}$/.test(code)||!valid(device)||device===code||code===c.appSecret)fail(bad)
 if(!valid(url)||!/^https:\/\/accounts\.feishu\.cn\/oauth\/v1\/device\/verify(?:\?[^#\\]*)?$/.test(url))fail('飞书授权地址未通过核对，已取消打开。')
 let u
 try{u=new URL(url)}catch{fail(bad)}
 const seen=new Set()
 for(const [k,v] of u.searchParams){
  if(!['flow_id','user_code'].includes(k)||seen.has(k)||!valid(v)||v===device||v===c.appSecret||
    k==='user_code'&&v!==code||k==='flow_id'&&!/^[A-Za-z0-9_=-]{1,1024}$/.test(v))fail(bad)
  seen.add(k)
 }
 const ttl=seconds(d.expires_in,240),wait=seconds(d.interval,5)
 if(wait>ttl||wait>3600)fail(bad)
 return {url,code,device,expires:Date.now()+Math.min(ttl,900)*1000,interval:wait*1000}
}
function receipt(d,remember,previous=''){
 if(!valid(d.access_token))fail(bad)
 if(typeof d.token_type!=='string'||d.token_type.toLowerCase()!=='bearer'||d.cnf||d.dpop_jkt)
  fail('此凭证需要其他验证方式，助手未启用本人上传。请联系组织管理员。')
 if(d.scope!=null&&typeof d.scope!=='string')fail(bad)
 const scopes=d.scope==null?null:new Set(d.scope.trim().split(/\s+/))
 if(scopes&&!scopes.has(upload))fail(scopeError)
 const now=Date.now(),expires=now+seconds(d.expires_in)*1000
 // A valid short-lived access grant may arrive without offline access.
 // Never retain an unsolicited refresh token, or reuse a previous one.
 const canRenew=remember&&(!scopes||scopes.has('offline_access'))&&valid(d.refresh_token)&&
  d.refresh_token!==d.access_token&&d.refresh_token!==previous&&d.refresh_token_expires_in!=null
 const refresh=canRenew?d.refresh_token:''
 return {access:d.access_token,refresh,expires,refreshExpires:refresh?now+seconds(d.refresh_token_expires_in)*1000:0}
}
async function poll(c,device,remember=false){
 if(!valid(device))fail(bad)
 const d=await send(c,{grant_type:'urn:ietf:params:oauth:grant-type:device_code',device_code:device},remember,true)
 if(d.pending===true&&typeof d.slow==='boolean'&&!d.access_token)return {pending:true,slow:d.slow}
 return receipt(d,remember)
}
async function renew(c,refresh){
 if(!valid(refresh))fail('本人授权不可续期，请重新发起授权。')
 const d=await send(c,{grant_type:'refresh_token',refresh_token:refresh},true)
 return receipt(d,true,refresh)
}
module.exports={begin,poll,renew}
