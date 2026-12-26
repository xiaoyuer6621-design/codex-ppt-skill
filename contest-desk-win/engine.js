'use strict'
const {createHash}=require('node:crypto')
const fs=require('node:fs'),path=require('node:path')
const hash=x=>createHash('sha256').update(x).digest('hex')
const MAIN='比赛资料总库',DUE='近期截止比赛',HOT='高频咨询比赛',Q='待核实资料'
const cols='比赛年份|比赛名称|省份|城市|区县|比赛级别|主办单位|参赛对象|比赛类别|比赛主题|需要制作的内容|必做及选做关系|字数、页数及时长要求|文件格式及排版要求|评分标准|报名截止时间|作品提交截止时间|比赛时间|客户实际委托内容|客户交稿时间|资料完整性|备注'.split('|')
const headers={
 [MAIN]:['采集日期',...cols.slice(0,2),'比赛文件及附件',...cols.slice(2),'累计咨询人数','最近咨询日期','资料编号','附件指纹','补充通知'],
 [DUE]:['距离截止天数','提醒范围','截止事项','截止日期','比赛名称','比赛年份','省份','城市','需要制作的内容','资料编号','生成标记'],
 [HOT]:['排名','比赛名称','比赛年份','累计咨询人数','最近咨询日期','省份','城市','需要制作的内容','资料编号','生成标记'],
 [Q]:['采集日期','比赛名称','比赛年份','原因','待核实内容','处理状态','核实编号','本机索引','比赛文件及附件']
}
const bj=(t=Date.now())=>new Date(t+28800000).toISOString().slice(0,16)
const today=()=>bj().slice(0,10)
const offset=(d,n)=>new Date(Date.parse(d+'T00:00Z')+n*864e5).toISOString().slice(0,10)
const isDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&offset(d,0)===d
const str=v=>String(v??'').trim().replace(/\b1[3-9]\d{9}\b/g,'[已隐藏]').replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]+/g,'[已隐藏]').replace(/(?:微信号?|QQ|电话|手机|联系人|客户姓名)\s*[:：]\s*[^\n，, ]+/gi,'[已隐藏]').slice(0,4700)
const blank=x=>!x||/^(未知|待核实|未注明|无|不详|未提供|null|未明确|[-—])$/.test(String(x).trim())
const norm=s=>blank(s)?'':String(s).normalize('NFKC').toLowerCase().replace(/[\p{Z}\p{P}\p{S}\s]/gu,'')
const title=s=>norm(s).replace(/^(关于举办|关于开展|举办|关于)/,'').replace(/20\d\d年?度?/g,'').replace(/(比赛|竞赛|大赛|评选|活动)(的通知|通知|方案|文件|补充通知|延期通知)$/,'$1')
const year=o=>String(o.比赛年份||'').match(/20\d\d/)?.[0]||String(o.比赛名称||'').match(/20\d\d(?=年)/)?.[0]||''
function dice(a,b){
 const grams=s=>new Set(Array.from(s.slice(1),(_,i)=>s.slice(i,i+2)))
 const A=grams(a),B=grams(b)
 return 2*[...A].filter(x=>B.has(x)).length/Math.max(1,A.size+B.size)
}
function match(r,rows,digests=[]){
 const n=title(r.比赛名称),y=year(r)
 if(!n||!y)return {why:'缺少明确的比赛名称或年份'}
 const hits=[];let suspect=false
 for(const p of rows){
   const py=year(p),pn=title(p.比赛名称)
   if(py&&py!==y)continue
   const doc=digests.some(h=>String(p.附件指纹||'').split(/\s+/).includes(h))
   if(!pn||!py){if(doc||pn===n)suspect=true;continue}
   const diff=['省份','城市','区县','主办单位'].filter(k=>norm(p[k])&&norm(r[k])&&norm(p[k])!==norm(r[k]))
   if(diff.length){
    if(doc||n===pn&&diff.every(k=>k==='主办单位'||norm(p[k]).includes(norm(r[k]))||norm(r[k]).includes(norm(p[k]))))suspect=true
    continue
   }
   if(pn===n){hits.push(p);continue}
   if(doc||dice(n,pn)>=.78)suspect=true
 }
 if(hits.length>1||(!hits.length&&suspect))return {why:'发现相近标题、附件或多条候选，请人工确认'}
 return {existing:hits[0]}
}
function views(rows,day){
 const fields=['比赛名称','比赛年份','省份','城市','需要制作的内容','资料编号']
 const basic=o=>({...Object.fromEntries(fields.map(k=>[k,o[k]||''])),生成标记:'ContestDesk/1'})
 const due=[],hot=[]
 for(const r of rows.filter(x=>!blank(x.比赛名称))){
   const count=Number(r.累计咨询人数)||0
   if(count>0)hot.push({...basic(r),累计咨询人数:String(count),最近咨询日期:r.最近咨询日期})
   for(const k of ['报名截止时间','作品提交截止时间']){
    const s=String(r[k]||'').replace(/[年\/.月]/g,'-').replace(/日/g,'')
    const m=s.match(/^(\d{4})-(\d\d?)-(\d\d?)(?:\D|$)/)
    if(!m)continue
    const d=[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-')
    if(!isDate(d))continue
    const n=(Date.parse(d)-Date.parse(day))/864e5
    if(n>=0&&n<=30)due.push({...basic(r),截止事项:k,截止日期:r[k],距离截止天数:String(n),提醒范围:n===0?'今天':n<=7?'1–7天':n<=15?'8–15天':'16–30天'})
   }
 }
 due.sort((a,b)=>a.距离截止天数-b.距离截止天数)
 hot.sort((a,b)=>b.累计咨询人数-a.累计咨询人数||String(b.最近咨询日期).localeCompare(String(a.最近咨询日期)))
 hot.forEach((v,i)=>v.排名=String(i+1))
 return {[DUE]:due,[HOT]:hot}
}
function nextDates(start,day,time,now){
 const end=offset(day,now>=time?-1:-2),a=[]
 for(let d=start;d<=end&&a.length<31;d=offset(d,1))a.push(d)
 return a
}
const supported=/^\.(docx?|pdf|txt|xlsx?|pptx?|png|jpe?g|webp|zip|bmp|gif|rtf)$/
const mark=h=>'原件待补传 ['+h.slice(0,16)+']'
const links=r=>String(r?.比赛文件及附件||'').split(/\r?\n/)
const signature=r=>hash(JSON.stringify([String(r.比赛名称).trim(),String(r.比赛年份).trim()]))
function sourceLink(s){
 if(typeof s!=='string'||s.length>2048||/[\s\\\x00-\x1f]/.test(s)||!s.startsWith('https://'))return ''
 try{const u=new URL(s);return u.username||u.password||u.hash?'':s}catch{return ''}
}
// Only permit a single generated filename under one calendar-day folder.
// Neither a prior sheet ID nor an edited queue entry is trusted as a path.
function archivePath(base,date,file,create){
 if(typeof date!=='string'||!isDate(date)||typeof file!=='string'||!supported.test(path.extname(file))||
    /[\x00-\x1f\\\/:*?"<>|]/.test(file)||path.basename(file)!==file)throw Error('本机归档路径无效')
 const root=path.resolve(base),dir=path.join(root,date),dest=path.join(dir,file)
 if(create)fs.mkdirSync(root,{recursive:true})
 const real=fs.realpathSync(root)
 if(fs.lstatSync(root).isSymbolicLink())throw Error('归档目录是链接，已停止读取')
 if(create&&!fs.existsSync(dir))fs.mkdirSync(dir)
 const d=fs.lstatSync(dir)
 if(!d.isDirectory()||d.isSymbolicLink()||path.relative(real,fs.realpathSync(dir))!==date)
   throw Error('本机日期目录无效')
 if(!create||fs.existsSync(dest)){
   const stat=fs.lstatSync(dest)
   if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||path.relative(fs.realpathSync(dir),fs.realpathSync(dest))!==file)
     throw Error('本机归档文件无效')
 }
 return dest
}
function archived(base,item){
 const dest=archivePath(base,item.date,item.file,false)
 if(!Number.isSafeInteger(item.size)||item.size<=0||fs.statSync(dest).size!==item.size)
   throw Error('本机归档文件大小异常')
 const bytes=fs.readFileSync(dest)
 if(hash(bytes)!==item.h)throw Error('本机归档文件已改变')
 return bytes
}
function pendingRow(rows,item){
 const matches=rows.filter(r=>r.资料编号===item.id)
 if(matches.length!==1)return
 const row=matches[0]
 if(!/^[a-f0-9]{64}$/.test(item.h)||signature(row)!==item.sig||
    !String(row.附件指纹||'').split(/\s+/).includes(item.h))return
 return row
}
class Engine{
 constructor(config,db,remote,log){
   this.c=config;this.db=db;this.f=remote;this.log=log;this.scope=hash((config.cloud===false?'disk|'+config.archiveDir:config.feishuUrl.split('?')[0])+'|'+config.mainSheet).slice(0,14)
   this.deferred=0
 }
 get(k,d){return this.db.get(this.scope+k,d)}
 put(k,v){this.db.set(this.scope+k,v)}
 pendingKey(){
   const c=this.c
   if(!c.cloud||!c.upload||!c.keepFiles||!c.appId||!c.feishuUrl||!c.archiveDir||!path.isAbsolute(c.archiveDir))return ''
   // Deliberately omit the Drive folder. A user may save a different,
   // writable folder and then explicitly request a retry for this sheet.
   return 'pending-files|'+hash(JSON.stringify([c.appId,c.feishuUrl.split('?')[0],c.mainSheet,path.resolve(c.archiveDir)]))
 }
 pendingCount(){
   const key=this.pendingKey()
   return key?this.get(key,[]).length:0
 }
 async retryFiles(){
   const key=this.pendingKey(),folder=this.c.folderToken
   if(!key||!folder||!this.rows)throw Error('请先连接并启用飞书上传，确认原件文件夹后再补传')
   const queue=this.get(key,[])
   let sent=0
   for(const item of [...queue]){
     if(this.pendingKey()!==key||this.c.folderToken!==folder)break
     let current=pendingRow(await this.f.read(MAIN),item)
     const marker=mark(item.h),cache='upload|'+hash(folder)+'|'+item.h
     let url=this.get(cache,'')
     if(!current||!links(current).includes(marker)){
       // Recover a previously verified link if the app exited between
       // writing the sheet and trimming the queue. Never send without a marker.
       if(current&&url&&links(current).includes(url)){
         queue.splice(queue.indexOf(item),1);this.put(key,queue)
       }else this.log('补传暂停一份，原表记录或待补传标记已变，请核对总库')
       continue
     }
     let bytes
     try{bytes=archived(this.c.archiveDir,item)}
     catch{this.log('补传跳过一份，本机归档原件缺失或已改变，请检查归档文件夹');continue}
     if(this.pendingKey()!==key||this.c.folderToken!==folder)break
     try{
       if(!url){url=await this.f.upload(bytes,item.file);this.put(cache,url)}
     }catch(e){
       this.log(e.reauth?'本人授权失效，原件仍在本机。请先到飞书设置重新授权':Number(e.code)===1061004?'飞书仍拒绝写入（1061004），原件继续保留在本机，请先测试文件夹权限':'本次补传未收到上传确认，已保留未完成的原件')
       break
     }
     current=pendingRow(await this.f.read(MAIN),item)
     if(!current||!links(current).includes(marker)){
       this.log('补传遇到表格变化，已保留原记录，未覆盖任何内容');continue
     }
     const keep=links(current).filter(s=>s!==marker)
     if(!keep.includes(url))keep.push(url)
     await this.verify(MAIN,{资料编号:item.id,比赛文件及附件:keep.join('\n')},current,'资料编号')
     const after=pendingRow(this.rows,item)
     if(!after||!links(after).includes(url)||links(after).includes(marker))continue
     queue.splice(queue.indexOf(item),1);this.put(key,queue);sent++
   }
   return {sent,remaining:queue.length}
 }
 async init(){
   await this.f.init(headers)
   this.rows=await this.f.read(MAIN)
   this.log('已读入总库 '+this.rows.length+' 行，逐条写入前会复查')
 }
 async refresh(){
   this.rows=await this.f.read(MAIN)
   let data=views(this.rows,today())
   for(let t of [DUE,HOT]){
     const sig=hash(JSON.stringify(data[t]))
     if(sig!==this.last?.[t]){
       await this.f.replaceView(t,data[t]);(this.last??={})[t]=sig
     }
   }
 }
 async verify(tab,obj,old,idcol){
   let issue
   try{await this.f.write(tab,obj,old)}catch(e){issue=e}
   let back=await this.f.read(tab)
   let hits=back.filter(r=>r[idcol]===obj[idcol])
   const ok=hits.length===1&&Object.entries(obj).every(([k,v])=>String(hits[0][k]??'').replace(/^'(?=\s*[+=@-])/,'').trim()===String(v).trim())
   if(!ok)throw issue||Error('飞书写入结果不一致，已暂停该条并保留进度')
   if(issue)this.log('写入返回异常，已从飞书确认该条存在')
   if(tab===MAIN)this.rows=back
 }
 async review(date,ref,reason,r={},link=''){
   let uid=hash((link?[link,r.比赛名称,reason]:[date,ref,r.比赛名称,reason]).join('|')).slice(0,20)
   let rows=await this.f.read(Q)
   if(rows.some(o=>o.核实编号===uid))return false
   await this.verify(Q,{采集日期:date,比赛名称:str(r.比赛名称)||'待确认',比赛年份:year(r)||'未注明',原因:str(reason),待核实内容:str([r.需要制作的内容,r.必做及选做关系,r.作品提交截止时间,r.备注].filter(Boolean).join(' / ')),处理状态:'待核实',核实编号:uid,本机索引:ref.slice(0,12),比赛文件及附件:link},null,'核实编号')
   return true
 }
 async sync(record,files,date,customer,ref){
   const r=Object.fromEntries(cols.map(k=>[k,str(record[k])||'未注明']))
   const selected=[...new Set(Array.isArray(record.fileIndexes)?record.fileIndexes:[])].filter(i=>Number.isSafeInteger(i)&&i>=0&&i<files.length).map(i=>files[i])
   const docs=selected.map(f=>({...f,h:hash(f.buffer)}))
   const digests=docs.map(f=>f.h)
   this.rows=await this.f.read(MAIN)
   const {existing:p,why}=match(r,this.rows,digests)
   if(why&&(!docs.length||!this.c.filesOnly)){await this.review(date,ref,why,r);return 'review'}
   r.比赛年份=year(r)
   const id=p?.资料编号||'CD'+hash([r.比赛年份,title(r.比赛名称),...['省份','城市','区县','主办单位'].map(k=>norm((p||r)[k]))].join('|')).slice(0,20)
   const oldPrint=(p?.附件指纹||'').split(/\s+/).filter(Boolean)
   const fresh=docs.filter(f=>!oldPrint.includes(f.h))
   const urls=[],queueKey=this.pendingKey(),waiting=queueKey?this.get(queueKey,[]):[],staged=[]
   for(const f of docs){
     const ext=path.extname(f.name).toLowerCase()
     if(!supported.test(ext))continue
     const source=sourceLink(f.publicSource)
     if(source)urls.push(source)
     // Recollecting a day must not silently reroute a queued original,
     // including when the configured folder has since changed.
     if(links(p).includes(mark(f.h))||waiting.some(x=>x.h===f.h)||staged.some(x=>x.h===f.h)){
       if(!links(p).includes(mark(f.h))&&!staged.some(x=>x.h===f.h))throw Error('此原件正在等待补传，请核对原表标记并手动补传')
       continue
     }
     const short=r.比赛名称.replace(/[\x00-\x1f\\\/:*?"<>|]/g,'').slice(0,36).trim()
     const fileId=/^[a-zA-Z0-9_-]{1,64}$/.test(id)?id:'CD'+hash(String(id)).slice(0,20)
     const file=(f.rendered?'页面副本-':'')+(short?short+'-':'')+fileId+'-'+f.h.slice(0,12)+ext
     const shouldUpload=this.c.upload&&(fresh.includes(f)||!p?.比赛文件及附件?.includes('https://'))
     if(this.c.keepFiles&&(fresh.includes(f)||!p||shouldUpload)){
       const dest=archivePath(this.c.archiveDir,date,file,true)
       if(!fs.existsSync(dest))fs.writeFileSync(dest,f.buffer,{flag:'wx'})
     }
     if(shouldUpload){
       const key='upload|'+hash(this.c.folderToken)+'|'+f.h
       let url=this.get(key,'')
       if(!url){
         try{url=await this.f.upload(f.buffer,file)}
         catch(e){
           if(why||!queueKey||Number(e.code)!==1061004&&!e.reauth)throw e
           const item={id,h:f.h,date,file,size:f.buffer.length,sig:signature(p||r)}
           archived(this.c.archiveDir,item)
           if(e.reauth)this.reauth=true
           staged.push(item);urls.push(mark(f.h))
           continue
         }
         this.put(key,url)
       }
       urls.push(url)
     }
   }
   if(why){await this.review(date,ref,why,r,urls.join('\n')||'本机归档 '+id);return 'review'}
   const state=this.get('visits|'+id,{base:Number(p?.累计咨询人数)||0,people:{},requests:[]})
   state.people[customer]=[state.people[customer]||'',date].sort().at(-1)
   const num=Math.max(Number(p?.累计咨询人数)||0,state.base+Object.keys(state.people).length)
   this.put('visits|'+id,state)
   let delta={资料编号:id,累计咨询人数:String(num),最近咨询日期:[date,p?.最近咨询日期||''].sort().at(-1)}
   const add=(a,arr)=>[...new Set([...(a||'').split('\n'),...arr].filter(Boolean))].join('\n')
   const latest=this.get('last|'+id,{})
   const notice=[]
   if(!p)Object.assign(delta,{采集日期:date,...r})
   else{
     for(const k of cols){
       if(blank(r[k])||p[k]===r[k])continue
       if(['客户实际委托内容','客户交稿时间'].includes(k))continue
       if(blank(p[k])||(record.correction===true&&latest[k]===p[k]&&!['比赛名称','比赛年份','主办单位','省份','城市','区县'].includes(k)))delta[k]=r[k]
       else if(record.correction===true&&['报名截止时间','作品提交截止时间','比赛时间','必做及选做关系','需要制作的内容'].includes(k))notice.push(k+' '+r[k])
     }
   }
   if(notice.length){delta.补充通知=add(p?.补充通知,[date+' '+notice.join(' / ')]);await this.review(date,ref,'更正内容与原记录不同，已保护人工字段',r)}
   if(digests.length)delta.附件指纹=add(p?.附件指纹,digests)
   if(urls.length)delta.比赛文件及附件=add(p?.比赛文件及附件,urls)
   else if(!p)delta.比赛文件及附件=docs.length?(this.c.keepFiles?'本机归档 '+date+' / '+id:'未启用附件保存'):'未取得关联原件'
   const material=Object.keys(delta).some(k=>!['资料编号','最近咨询日期','累计咨询人数'].includes(k)&&p?.[k]!==delta[k])
   if(p)for(const k of Object.keys(delta))if(k!=='资料编号'&&delta[k]===p[k])delete delta[k]
   if(!p||Object.keys(delta).length>1||!p.资料编号){
     await this.verify(MAIN,delta,p,'资料编号')
     if(staged.length){
       if(!staged.every(x=>links(pendingRow(this.rows,x)).includes(mark(x.h))))
         throw Error('总库中待补传标记与原件不一致，请核对记录')
       this.put(queueKey,[...waiting,...staged])
       this.deferred+=staged.length
       this.log((this.reauth?'本人授权需要更新，':'飞书拒绝上传（1061004），')+'比赛已登记，'+staged.length+' 份原件已保存在本机，权限恢复后请点补传')
     }
     this.put('last|'+id,{...latest,...delta})
   }
   this.put('request|'+id+'|'+date+'|'+customer,{date,id,need:r.客户实际委托内容,due:r.客户交稿时间})
   return !p?'added':material?'updated':'duplicate'
 }
}
module.exports={MAIN,DUE,HOT,Q,headers,cols,today,offset,bj,isDate,match,views,hash,Engine,nextDates}
