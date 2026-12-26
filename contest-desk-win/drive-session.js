'use strict'
const crypto=require('node:crypto')
const auth=require('./drive-auth.js')
const Feishu=require('./feishu.js')
// Only the Drive upload endpoints use this authorization. No credential is
// placed in the ordinary settings object, chat browser or public status.
const key='encrypted-personal-drive'
const binding=c=>crypto.createHash('sha256').update(JSON.stringify([c.appId,c.appSecret,c.folderToken,c.feishuUrl,c.mainSheet])).digest('hex')
const error=message=>{const e=new Error(message);e.personal=true;e.reauth=true;return e}
const expired=()=>error('本人上传授权需要更新，请在飞书设置中重新授权')
class DriveSession{
 constructor(db,secret){
  this.db=db;this.secret=secret;this.attempt=null;this.data=null
  const saved=db.get(key,'')
  if(saved){
   try{this.data=JSON.parse(secret(saved,false))}
   catch{this.data={locked:true}}
  }
 }
 off(){
  this.db.set(key,'');this.data=null;this.attempt=null
 }
 save(data){
  const encrypted=data.remember?this.secret(JSON.stringify(data),true):''
  this.db.set(key,encrypted);this.data=data
 }
 resetIfChanged(old,c){
  if(!c.cloud||binding(old)!==binding(c))this.off()
 }
 state(c){
  const s=this.data
  if(s?.locked)return {enabled:true,renew:false,expired:true}
  if(!c.cloud||!s||s.binding!==binding(c))return {enabled:false}
  return {enabled:true,renew:!!s.remember,expired:!!s.broken||
   (s.expires<=Date.now()+60000&&(!s.refresh||s.refreshExpires&&s.refreshExpires<=Date.now()+10000))}
 }
 async start(c,remember){
  this.attempt=null
  if(!c.cloud||!c.appId||!c.appSecret||!c.feishuUrl||!c.folderToken)throw Error('请先保存并连接飞书表格和原件文件夹')
  if(!/^(?:https:\/\/(?:[\w-]+\.)*feishu\.cn\/drive\/folder\/)?[\w-]+\/?(?:\?.*)?$/.test(c.folderToken))throw Error('请确认已保存的原件文件夹地址')
  const b=binding(c),flow=await auth.begin(c,remember)
  const nonce=crypto.randomBytes(20).toString('hex')
  this.attempt={binding:b,nonce,remember,device:flow.device,expires:flow.expires,interval:flow.interval,next:Date.now()+flow.interval}
  return {nonce,url:flow.url,code:flow.code,expires:flow.expires,wait:flow.interval}
 }
 waiting(){
  if(this.attempt&&this.attempt.expires<Date.now())this.attempt=null
  return !!this.attempt
 }
 cancel(nonce){
  if(this.attempt?.nonce===nonce)this.attempt=null
 }
 async poll(c,nonce){
  const a=this.attempt
  if(!this.waiting()||nonce!==a.nonce||!c.cloud||a.binding!==binding(c))throw Error('授权已取消、超时或设置已经变化，请重新发起')
  if(a.next>Date.now())return {pending:true,wait:a.next-Date.now()}
  let token
  try{token=await auth.poll(c,a.device,a.remember)}
  catch(e){this.cancel(nonce);throw e}
  if(this.attempt!==a||Date.now()>=a.expires){this.cancel(nonce);throw Error('授权已取消或超时，未切换上传身份')}
  if(token.pending){
   if(token.slow)a.interval+=5000
   a.next=Date.now()+a.interval
   return {pending:true,wait:a.interval}
  }
  if(!token.access||!(token.expires>Date.now()+60000)){this.cancel(nonce);throw expired()}
  const probe=new Feishu(c)
  probe.userFile=async()=>token.access
  const report=await this.test(probe)
  if(this.attempt!==a||a.binding!==binding(c))throw Error('本次授权已取消，未切换上传身份')
  this.attempt=null
  if(!report.ok)return report
  const remember=!!(a.remember&&token.refresh)
  this.save({binding:a.binding,access:token.access,expires:token.expires,refresh:remember?token.refresh:'',refreshExpires:remember?token.refreshExpires:0,remember})
  report.message='本人上传测试通过。'+(remember?'已在本机加密保存授权，供定时任务使用。':'本次运行使用该授权，过期后需重新授权。退出助手后恢复应用上传。')+'关闭设置，点“补传原件”即可。'
  return report
 }
 // Same multipart API and folder as the real job. Never touch the sheet
 // or query the bot using a user's access token.
 async test(remote){
  const filename='比赛文件助手-本人上传测试-'+new Date(Date.now()+28800000).toISOString().slice(0,19).replace(/[-:T]/g,'')+'.txt'
  try{
   await remote.sendOriginal(Buffer.from('比赛文件助手本人上传测试，不含客户信息，可以删除。\r\n'),filename)
   return {ok:true,personal:true,message:'本人账号的测试文件已上传。请在目标目录核对 '+filename+'。'}
  }catch(e){
   const code=Number(e.code)||0
   const message=code===99991672?'需要给该应用开通用户身份的 drive:file:upload 权限，发布后再授权。':e.reauth?'本人授权已失效，请重新授权。':code===1061004?'本人账号也无法向此目录写入（1061004）。请打开第二栏的文件夹，确认刚授权的账号能手动上传，并让飞书客服核对日志号。':
    '本人账号未通过上传测试。请检查网络、本人的目录权限或飞书应用的用户身份权限。'
   return {ok:false,personal:true,code,logId:e.logId||'',message}
  }
 }
 attach(c,remote){
  if(this.state(c).enabled)remote.userFile=()=>this.access(c)
  return remote
 }
 async access(c){
  const s=this.data
  if(!this.state(c).enabled||this.state(c).expired)throw expired()
  if(s.access&&s.expires>Date.now()+60000)return s.access
  if(!s.remember||!s.refresh)throw expired()
  if(this.renewing)return this.renewing
  this.renewing=(async()=>{
   try{
    const next=await auth.renew(c,s.refresh)
    if(this.data!==s||binding(c)!==s.binding||!next.access||!(next.expires>Date.now()+60000))throw expired()
    this.save({binding:s.binding,remember:!!next.refresh,access:next.access,expires:next.expires,refresh:next.refresh||'',refreshExpires:next.refreshExpires||0})
    return next.access
   }catch{
    if(this.data===s){
     // A rotated refresh token is single-use. Require a new consent instead
     // of repeatedly sending a value whose outcome is uncertain.
     this.data={binding:s.binding,broken:true,remember:true}
     this.db.set(key,this.secret(JSON.stringify(this.data),true))
    }
    throw expired()
   }finally{this.renewing=null}
  })()
  return this.renewing
 }
}
module.exports=DriveSession
