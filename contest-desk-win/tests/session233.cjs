'use strict'
// Disposable state and synthetic replies only. The opaque handle store below
// checks when the session invokes sealing. It does not emulate Windows DPAPI.
const assert=require('node:assert/strict')
const DriveSession=require('../drive-session.js')
const auth=require('../drive-auth.js'),Feishu=require('../feishu.js')
const original={now:Date.now,fetch:global.fetch,auth:{...auth},send:Feishu.prototype.sendOriginal}
const cfg={cloud:true,appId:'DemoApplication',appSecret:'demo-secret',feishuUrl:'https://fixture.feishu.cn/sheets/Demo',mainSheet:'',folderToken:'SampleFolder'}
const saved=new Map(),vault=new Map()
const db={
 get:(k,d)=>saved.get(k)??d,
 set(k,v){assert.ok(v===''||vault.has(v),'only sealed data may reach disk');saved.set(k,v)}
}
function secret(value,seal){
 if(!seal){assert.ok(vault.has(value));return vault.get(value)}
 const id='sealed-'+vault.size
 vault.set(id,value)
 return id
}
const restart=()=>new DriveSession(db,secret)
const persisted=()=>[...saved.values()].some(Boolean)
const denied=e=>e.personal===true&&e.reauth===true
let clock=Date.now(),polls=0,sends=0,network=0,scopeError=false
const renewals=[]
const token=(index,remember)=>({
 access:'access-demo-'+index,expires:clock+180000,
 refresh:remember?'renew-demo-'+index:'',refreshExpires:remember?clock+1200000:0
})
const grant=async (s,remember)=>{
 const flow=await s.start(cfg,remember)
 assert.ok(flow.nonce)
 assert.ok(!JSON.stringify(flow).includes('private-demo'))
 return s.poll(cfg,flow.nonce)
}
async function run(){
 Date.now=()=>clock
 global.fetch=async()=>{network++;throw Error('external calls forbidden')}
 auth.begin=async()=>({code:'DEMO',url:'https://example.invalid/',device:'private-demo',expires:clock+300000,interval:0})
 auth.poll=async(c,id,remember)=>{
  assert.equal(id,'private-demo');polls++
  return token(1,remember)
 }
 auth.renew=async(c,refresh)=>{
  renewals.push(refresh)
  if(renewals.length===1)return token(2,true)
  if(renewals.length===2)return token(3,false)
  throw Error('simulated renewal failure')
 }
 Feishu.prototype.sendOriginal=async function(bytes,name){
  assert.match(name,/\.txt$/i)
  assert.equal(this.c.folderToken,cfg.folderToken)
  assert.equal(await this.userFile(),'access-demo-1')
  sends++
  if(scopeError)throw Object.assign(Error('test'),{code:99991672,reauth:true})
  return 'demo-file'
 }
 const session=restart()
 const a=await session.start(cfg,false)
 await assert.rejects(session.poll(cfg,'wrong-nonce'))
 session.cancel('wrong-nonce')
 assert.equal(session.waiting(),true)
 session.cancel(a.nonce)
 await assert.rejects(session.poll(cfg,a.nonce))
 assert.equal(polls,0)
 // Even if approval was in flight, cancelling before it resolves forbids a TXT.
 const b=await session.start(cfg,true)
 const pending=session.poll(cfg,b.nonce)
 session.cancel(b.nonce)
 await assert.rejects(pending)
 assert.equal(polls,1);assert.equal(sends,0)
 assert.equal(session.state(cfg).enabled,false)
 scopeError=true
 const deniedScope=await grant(session,true)
 assert.equal(deniedScope.ok,false)
 assert.equal(deniedScope.code,99991672)
 assert.match(deniedScope.message,/drive:file:upload/)
 assert.equal(session.state(cfg).enabled,false)
 assert.equal(persisted(),false)
 scopeError=false
 assert.equal((await grant(session,false)).ok,true)
 assert.equal(await session.access(cfg),'access-demo-1')
 assert.equal(session.state(cfg).renew,false)
 assert.equal(vault.size,0)
 assert.equal(persisted(),false)
 assert.equal(restart().state(cfg).enabled,false)
 assert.equal((await grant(session,true)).ok,true)
 assert.equal(persisted(),true)
 const resumed=restart()
 assert.equal(resumed.state(cfg).renew,true)
 assert.equal(await resumed.access(cfg),'access-demo-1')
 clock+=190000
 const remote=resumed.attach(cfg,new Feishu(cfg))
 assert.deepEqual(await Promise.all([remote.userFile(),remote.userFile(),resumed.access(cfg)]),Array(3).fill('access-demo-2'))
 assert.deepEqual(renewals,['renew-demo-1'])
 const rotated=restart()
 assert.equal(await rotated.access(cfg),'access-demo-2')
 clock+=190000
 // A valid response without the next refresh token is temporary only.
 assert.equal(await rotated.access(cfg),'access-demo-3')
 assert.deepEqual(renewals,['renew-demo-1','renew-demo-2'])
 assert.equal(rotated.state(cfg).renew,false)
 assert.equal(persisted(),false)
 assert.equal(restart().state(cfg).enabled,false)
 clock+=190000
 await assert.rejects(rotated.access(cfg),denied)
 assert.equal(renewals.length,2)
 assert.equal((await grant(rotated,true)).ok,true)
 clock+=190000
 // A failed renewal must never switch an upload to the tenant credential.
 const broken=rotated.attach(cfg,new Feishu(cfg))
 await assert.rejects(broken.userFile(),denied)
 await assert.rejects(broken.userFile(),denied)
 const recovered=restart()
 assert.equal(recovered.state(cfg).enabled,true)
 assert.equal(recovered.state(cfg).expired,true)
 await assert.rejects(recovered.attach(cfg,new Feishu(cfg)).userFile(),denied)
 assert.equal(renewals.length,3)
 recovered.off()
 assert.equal(restart().state(cfg).enabled,false)
 assert.equal(network,0)
 console.log('PASS personal upload nonce, cancellation, scope diagnosis, session-only and sealed state, single rotation, missing renewal and no silent fallback')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
 Date.now=original.now;global.fetch=original.fetch
 Object.assign(auth,original.auth);Feishu.prototype.sendOriginal=original.send
})
