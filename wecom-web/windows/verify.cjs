'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const base=path.join(process.env.LOCALAPPDATA,'GroupDeskWB'),test=path.join(base,'Verification'),exe=path.resolve(process.argv[2]),log=path.join(base,'verify.log');
async function until(fn,timeout=50000){
 const end=Date.now()+timeout;
 while(Date.now()<end){const result=await fn();if(result)return result;await sleep(400)}
 throw Error('Windows startup verification timed out');
}
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const launch=()=>cp.spawn(exe,['--verify'],{windowsHide:true,stdio:'ignore'});
async function testExe(){
 const file=path.join(test,'GroupDeskWeb3','running-workbuddy.json');
 assert(!fs.existsSync(file));
 const app=launch();
 try{
  const session=await until(()=>{
   if(app.exitCode!=null)throw Error('Windows app exited early '+app.exitCode);
   if(fs.existsSync(file)&&fs.statSync(file).size>0)return read(file)
  });
  const url='http://127.0.0.1:'+session.port;
  const api=async(action,extra={})=>{
   const r=await fetch(url+'/api',{method:'POST',headers:{Origin:url,'X-Desk-Key':session.key,'Content-Type':'application/json'},body:JSON.stringify({action,...extra}),signal:AbortSignal.timeout(10000)});
   assert.equal(r.status,200,action);return r.json()
  };
  const page=await (await fetch(url)).text();assert(page.includes('WorkBuddy')&&page.includes('id="connect"'));
  const denied=await fetch(url+'/api',{method:'POST',headers:{Origin:url},body:'{}'});assert.equal(denied.status,403);
  const state=await api('state');assert.equal(state.settings.clock,'01:00');assert.equal(state.settings.auto,false);assert.equal(state.profile.ready,false);
  assert((await fetch(url+'/desk.js')).ok);
  console.log('PASS web server, UI assets, access key, 01:00 schedule, auto-upload off');
  const count=()=>fs.existsSync(log)?(fs.readFileSync(log,'utf8').match(/VERIFY_OPEN/g)||[]).length:0;
  await until(()=>count()>=1);
  const n=count(),app2=launch();
  await until(()=>app2.exitCode!==null);assert.equal(app2.exitCode,0);
  await until(()=>count()>n);assert.equal(read(file).pid,session.pid);
  console.log('PASS launch twice, reuse desktop service and signal to reopen');
  const pair=await api('pair',{clock:'01:00',enabled:true});assert(pair.command.includes('01:00')&&!pair.command.includes('node next.cjs'));
  const root=path.join(test,'GroupDeskBuddy');
  const active=await until(()=>{const q=read(path.join(root,'queue.json'));return q.state==='read'&&q});
  const folder=path.join(root,active.name),task=read(path.join(folder,'task.json'));
  const year=task.instruction.match(/(20\d\d) 年样例/)[1];
  const day=+task.instruction.match(/6 月 (\d+) 日/)[1];
  fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify({id:task.id,result:{year,day,both:false}}));
  await until(async()=>{const t=await api('state');return !t.busy&&t.profile.ready});
  assert(!fs.existsSync(folder));console.log('PASS simulated WorkBuddy file reply and task cleanup');
  const status=await api('state');
  console.log('WeCom preflight on test runner: '+status.shellStatus.slice(0,30));
  assert(!status.shellStatus.startsWith('W00'),'PowerShell bridge failed to start');
  await api('quit');await until(()=>app.exitCode!==null,15000);assert.equal(app.exitCode,0);
  assert(!fs.existsSync(file));console.log('PASS clean shutdown');
 }finally{if(app.exitCode==null)app.kill()}
}
testExe().catch(e=>{console.error(e.message);if(fs.existsSync(log))console.error(fs.readFileSync(log,'utf8').slice(-500));process.exitCode=1});
