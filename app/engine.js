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
class Engine{
 constructor(config,db,remote,log){
   this.c=config;this.db=db;this.f=remote;this.log=log;this.scope=hash((config.cloud===false?'disk|'+config.archiveDir:config.feishuUrl.split('?')[0])+'|'+config.mainSheet).slice(0,14)
 }
 get(k,d){return this.db.get(this.scope+k,d)}
 put(k,v){this.db.set(this.scope+k,v)}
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
   const urls=[]
   for(const f of docs){
     const ext=path.extname(f.name).toLowerCase()
     if(!/^\.(docx?|pdf|txt|xlsx?|pptx?|png|jpe?g|webp|zip|bmp|gif|rtf)$/.test(ext))continue
     const short=r.比赛名称.replace(/[\x00-\x1f\\\/:*?"<>|]/g,'').slice(0,36).trim()
     const file=(short?short+'-':'')+id+'-'+f.h.slice(0,12)+ext
     if(this.c.keepFiles&&(fresh.includes(f)||!p)){
       const dir=path.join(this.c.archiveDir,date);fs.mkdirSync(dir,{recursive:true})
       if(!fs.existsSync(path.join(dir,file)))fs.writeFileSync(path.join(dir,file),f.buffer,{flag:'wx'})
     }
     if(this.c.upload&&(fresh.includes(f)||!p?.比赛文件及附件?.includes('https://'))){
       const key='upload|'+hash(this.c.folderToken)+'|'+f.h
       let url=this.get(key,'')
       if(!url){url=await this.f.upload(f.buffer,file);this.put(key,url)}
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
     this.put('last|'+id,{...latest,...delta})
   }
   this.put('request|'+id+'|'+date+'|'+customer,{date,id,need:r.客户实际委托内容,due:r.客户交稿时间})
   return !p?'added':material?'updated':'duplicate'
 }
}
module.exports={MAIN,DUE,HOT,Q,headers,cols,today,offset,bj,isDate,match,views,hash,Engine,nextDates}
