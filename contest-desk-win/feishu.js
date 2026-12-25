'use strict';
const sleep = ms=>new Promise(r=>setTimeout(r,ms));
const fail = s=>{throw Error(s)};
const col = i=>i<26?String.fromCharCode(i+65):col(Math.floor(i/26)-1)+col(i%26);
const cell = v=>v==null?'':Array.isArray(v)?v.map(cell).join(''):typeof v==='object'?String(v.text??v.link??v.name??''):String(v);
const safe = v=>cell(v).replace(/\0/g,'').replace(/^(\s*[=+\-@])/,"'$1");
const MAIN='比赛资料总库';
module.exports=class Feishu{
 constructor(config,log=()=>{}){this.c=config;this.log=log;this.tabs=new Map()}
 async api(path,body,method=body?'POST':'GET'){
  const auth=path.startsWith('/auth/'), multi=body instanceof FormData;
  if(!auth&&(!this.token||Date.now()>this.exp)){
   const {appId,appSecret}=this.c;
   if(!appId||!appSecret)fail('缺少飞书自建应用的 App ID 或 App Secret');
   const d=await this.api('/auth/v3/tenant_access_token/internal',{app_id:appId,app_secret:appSecret});
   this.token=d.tenant_access_token||fail('飞书授权失败');this.exp=Date.now()+((d.expire||3600)-120)*1000;
  }
  const headers=auth?{}:{Authorization:'Bearer '+this.token};
  if(body&&!multi)headers['Content-Type']='application/json; charset=utf-8';
  for(let i=0;;i++){
   let res,d;
   try{
    res=await fetch('https://open.feishu.cn/open-apis'+path,{method,headers,redirect:'error',body:multi?body:JSON.stringify(body),signal:AbortSignal.timeout(multi?120000:35000)});
    d=await res.json();
   }catch{
    if(i<2&&method==='GET'){await sleep(900*(i+1));continue}
    fail('飞书网络异常或超时，请回查表格或附件目录后再重试');
   }
   if(res.ok&&d?.code===0)return auth?d:d.data||{};
   if(i<2&&method==='GET'&&(res.status===429||res.status>=500||d?.code===99991400)){await sleep(1300*(i+1));continue}
   const step=auth?'验证应用':path.startsWith('/wiki/')?'读取知识库表格':path.startsWith('/drive/')?'上传原件':path.endsWith('/sheets_batch_update')?'新建工作表':path.endsWith('/dimension_range')?'扩充工作表':method==='GET'?'读取工作表':'写入工作表'
   if(d?.code===91403)fail('飞书 '+step+' 被拒绝（91403）。请检查应用对'+(path.startsWith('/drive/')?'原件文件夹':'目标表格')+'的编辑权限')
   if(d?.code===99991672)fail('飞书 '+step+' 缺少应用接口权限（99991672），请检查已发布版本的权限')
   const hint=auth?'检查应用凭据':path.startsWith('/wiki/')?'检查知识库节点及应用阅读权限':path.startsWith('/drive/')?'检查云空间目录及应用上传权限':'检查应用已发布、表格协作权限和列类型';
   fail('飞书接口错误 '+(Number(d?.code)||res.status)+'，请'+hint);
  }
 }
 async list(){
  const d=await this.api('/sheets/v3/spreadsheets/'+this.key+'/sheets/query');
  if(!d.sheets)fail('未能取得工作表');
  return d.sheets.map(t=>({name:t.title,id:t.sheet_id,h:t.grid_properties?.row_count,w:t.grid_properties?.column_count}));
 }
 async probe(){
  let u;
  try{u=new URL(this.c.feishuUrl)}catch{fail('请填写完整飞书表格网址')}
  const m=u.pathname.match(/^\/(wiki|sheets)\/([A-Za-z0-9_-]+)\/?$/);
  if(!m||u.protocol!=='https:'||!/(^|\.)feishu\.cn$/i.test(u.hostname))fail('请粘贴 feishu.cn 的 sheets 或 wiki 地址');
  let [,kind,key]=m;
  if(kind==='wiki'){
   const {node}=await this.api('/wiki/v2/spaces/get_node?token='+key);
   kind=node?.obj_type;key=node?.obj_token;
   if(kind!=='sheet'||!key)fail('请选择知识库中的普通电子表格节点');
  }
  this.key=key;
  this.path='/sheets/v2/spreadsheets/'+key;
  this.host='https://'+u.hostname;
  this.all=await this.list();
  return '普通电子表格'+'读取成功，共 '+this.all.length+' 张表。写入、附件权限需另行验证。';
 }
 async grid(t,a,b){
  const range=t.id+'!A'+a+':'+col(t.w-1)+b;
  const d=await this.api(this.path+'/values/'+range+'?valueRenderOption=ToString&dateTimeRenderOption=FormattedString');
  if(!d.valueRange)fail('飞书工作表返回异常');
  return d.valueRange.values||[];
 }
 async grow(t,majorDimension,length){
  await this.api(this.path+'/dimension_range',{dimension:{sheetId:t.id,majorDimension,length}});
  if(majorDimension==='ROWS')t.h+=length;else t.w+=length;
 }
 async init(headers){
  await this.probe();
  const main=(this.c.mainSheet||'').trim()||MAIN;
  if(main!==MAIN&&(!this.all.some(t=>t.name===main)||Object.hasOwn(headers,main)))fail('自定义主表名不存在或与统计表重名');
  for(const [tab,keys] of Object.entries(headers)){
   const name=tab===MAIN?main:tab;
   const labels=keys.map(k=>String(tab===MAIN&&this.c.mapping?.[k]||k).trim());
   if(new Set(labels).size!==keys.length||labels.some(s=>!s||safe(s)!==s))fail('表头映射存在重名、空名或特殊前缀');
   let t=this.all.find(a=>a.name===name);
   if(!t){
    await this.api(this.path+'/sheets_batch_update',{requests:[{addSheet:{properties:{title:name,index:this.all.length}}}]});
    this.all=await this.list();t=this.all.find(a=>a.name===name);
    if(!t)fail('新建工作表尚未可见，请稍后重新检测');
   }
   t.keys=keys;t.labels=labels;
    if(!t.w||!t.h)fail('请选择普通工作表');
    const names=((await this.grid(t,1,1))[0]||[]).map(v=>cell(v).trim());
    while(names.length&&!names.at(-1))names.pop();
    if(labels.some(s=>names.indexOf(s)!==names.lastIndexOf(s)))fail('第一行含重名列，请检查表头');
    const missing=labels.filter(s=>!names.includes(s));
    if(missing.length){
     // Unnamed columns holding other people's data must stay untouched.
     for(let a=2;a<=t.h&&names.length<t.w;a+=400){
      const rows=await this.grid(t,a,Math.min(a+399,t.h));
      for(const v of rows){
       if(v)for(let j=v.length-1;j>=names.length;j--){
        if(v[j]!=null&&v[j]!==''){names.length=j+1;break}
       }
      }
     }
     const n=names.length,end=n+missing.length;
     if(end>100)fail('目标列超过100列，请换用精简的工作表');
     if(end>t.w)await this.grow(t,'COLUMNS',end-t.w);
     await this.api(this.path+'/values',{valueRange:{range:t.id+'!'+col(n)+'1:'+col(end-1)+'1',values:[missing]}},'PUT');
     names.push(...missing);
    }
    t.idx=labels.map(s=>names.indexOf(s));
    if(Math.max(...t.idx)>=100)fail('请将使用的字段安排在前100列');
   this.tabs.set(tab,t);
  }
 }
 row(t,v,id){
  const o={_row:id};
  t.keys.forEach((k,i)=>o[k]=cell(v[t.idx[i]]));
  return o;
 }
 async check(t){
  const meta=(await this.list()).find(s=>s.id===t.id&&s.name===t.name);
  if(!meta)fail('工作表已移动或改名，请重新检测');
  t.h=meta.h;t.w=meta.w;
  const head=(await this.grid(t,1,1))[0]||[];
  if(t.idx.some((x,i)=>cell(head[x]).trim()!==t.labels[i]))fail('检测到表头变动，请重新加载');
 }
 async read(tab){
  const t=this.tabs.get(tab);
  await this.check(t);
  const out=[]; t.next=2;t.foreign=false;
  for(let a=2;a<=t.h;a+=400){
   const vs=await this.grid(t,a,Math.min(a+399,t.h));
   vs.forEach((v,i)=>{if(v?.some(x=>x!==null&&x!=='')){if(v.some((x,j)=>x!=null&&x!==""&&!t.idx.includes(j)))t.foreign=true;out.push(this.row(t,v,a+i));t.next=a+i+1}});
  }
  return out;
 }
 async write(tab,row,existing){
  const t=this.tabs.get(tab),id=existing?._row;
  if(id&&(!Number.isSafeInteger(id)||id<2))fail('行号异常');
  if(existing&&!id)fail('缺少原行标识，禁止覆盖');
  const ix=t.keys.map((k,i)=>Object.hasOwn(row,k)&&row[k]!=null?i:-1).filter(i=>i>=0);
  if(!ix.length)return;
  const value=i=>safe(row[t.keys[i]]);
  const verify=o=>{if(t.keys.some(k=>cell(existing[k])!==o[k]))fail('原记录已变动，请刷新后重试')};
  if(!id&&!t.next)await this.read(tab);else await this.check(t);
  if(id){
   const old=(await this.grid(t,id,id))[0]||[];
   verify(this.row(t,old,id));
   const valueRanges=ix.map(i=>{const p=col(t.idx[i])+id;return {range:t.id+'!'+p+':'+p,values:[[value(i)]]}});
   await this.api(this.path+'/values_batch_update',{valueRanges});
   return id;
  }
  if(t.next>t.h)await this.grow(t,'ROWS',100);
  const n=t.next; t.next=null;
  if((await this.grid(t,n,n))[0]?.some(x=>x!=null&&x!==''))fail('末行已被占用，请重新读取表格');
  const v=Array(Math.max(...t.idx)+1).fill('');
  ix.forEach(i=>v[t.idx[i]]=value(i));
  const r=await this.api(this.path+'/values_append?insertDataOption=INSERT_ROWS',{valueRange:{range:t.id+'!A'+n+':'+col(v.length-1)+n,values:[v]}});
  return Number(r.updates?.updatedRange?.match(/![A-Z]+(\d+)/)?.[1]||n);
 }
 // Derived views only. Reject foreign rows and write only managed columns.
 async replaceView(tab,rows){
  if(!['近期截止比赛','高频咨询比赛'].includes(tab))fail('该工作表不支持批量替换');
  const t=this.tabs.get(tab),mark='ContestDesk/1';
  const managed=o=>o['生成标记']===mark;
  const old=await this.read(tab);
  if(!t.keys.includes('生成标记')||!rows.every(managed)||!old.every(managed)||t.foreign)fail(tab+'中含有非程序记录，已保留原表，请将人工记录另存');
  const end=Math.max(t.next-2,rows.length);
  while(end+1>t.h)await this.grow(t,'ROWS',Math.min(5000,end+1-t.h));
  // Clear stale trailing rows together with their old marks.
  const prior=new Map(old.map(r=>[r._row,r]));
  for(let a=0;a<end;a+=200){
   const size=Math.min(end-a,200), start=a+2,last=start+size-1;
   const current=await this.grid(t,start,last);
   for(let j=0;j<size;j++){
    const v=current[j]||[],row=prior.get(start+j);
    if(v.some((x,i)=>x!=null&&x!==''&&!t.idx.includes(i))||t.keys.some((k,i)=>cell(v[t.idx[i]])!==(row?.[k]||'')))fail('统计表发生并发变化，已暂停写入');
   }
   const valueRanges=t.keys.map((k,i)=>{
    const c=col(t.idx[i]);
    return {range:t.id+'!'+c+start+':'+c+last,values:Array.from({length:size},(_,j)=>[safe(rows[a+j]?.[k])])};
   });
   await this.api(this.path+'/values_batch_update',{valueRanges});
  }
  t.next=null;
 }
 async upload(buffer,filename){
  if(!this.host)await this.probe();
  filename=String(filename).replace(/[\x00-\x1f\\\/:*?"<>|]/g,"_").slice(-180);
  const raw=String(this.c.folderToken||'').trim();
  const folder=raw.match(/^(?:https:\/\/(?:[\w-]+\.)*feishu\.cn\/drive\/folder\/)?([\w-]+)\/?(?:\?.*)?$/)?.[1];
  if(!folder)fail('请配置可写飞书文件夹链接或 folder token');
  const m={file_name:filename,parent_type:'explorer',parent_node:folder,size:buffer.length};
  const send=async(op,data,b)=>{
   const f=new FormData();
   for(const [k,v] of Object.entries(data))f.append(k,String(v));
   f.append('file',new Blob([b]),filename);
   return this.api('/drive/v1/files/upload_'+op,f);
  };
  let d;
  if(buffer.length<=20*1024*1024)d=await send('all',m,buffer);
  else{
   const {upload_id,block_num,block_size}=await this.api('/drive/v1/files/upload_prepare',m);
   if(!upload_id||Math.ceil(buffer.length/block_size)!==block_num)fail('飞书分块初始化失败');
   for(let seq=0;seq<block_num;seq++){
    const b=buffer.subarray(seq*block_size,(seq+1)*block_size);
    await send('part',{upload_id,seq,size:b.length},b);await sleep(250);
   }
   d=await this.api('/drive/v1/files/upload_finish',{upload_id,block_num});
  }
  if(!d.file_token)fail('未收到飞书文件标识，请核对云空间');
  return this.host+'/file/'+d.file_token;
 }
};
