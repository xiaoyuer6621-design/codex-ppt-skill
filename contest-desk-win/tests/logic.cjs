'use strict'
const assert=require('node:assert/strict')
const {Engine,headers,MAIN,Q,DUE,HOT,offset,match,views,nextDates}=require('../engine.js')
const state=new Map()
const db={get:(k,v)=>structuredClone(state.has(k)?state.get(k):v),set:(k,v)=>state.set(k,structuredClone(v))}
let t={},lost=true,uploads=0
const f={init:async h=>{for(let k in h)t[k]=[]},read:async k=>structuredClone(t[k]),write:async(k,obj,old)=>{
  if(old)Object.assign(t[k][old._row-2],obj)
  else t[k].push({...obj,_row:t[k].length+2})
  if(lost){lost=false;throw Error('timeout after commit')}
},upload:async()=>{uploads++;return 'https://example.invalid/example'},replaceView:async(k,v)=>t[k]=v}
async function run(){
 let e=new Engine({feishuUrl:'https://example.invalid/test',mainSheet:'',folderToken:'',upload:true},db,f,()=>{})
 await e.init()
 assert.equal(Object.keys(t).length,4)
 const r={比赛名称:'2025年度 春雨教学设计大赛',比赛年份:'2025',主办单位:'模拟组委会',城市:'甲市',作品提交截止时间:'2025-05-02',fileIndexes:[0]}
 const files=[{name:'abc.pdf',buffer:Buffer.from('synthetic')}]
 const push=(person,obj=r)=>e.sync(obj,files,'2025-05-01',person,'x')
 assert.equal(await push('A'),'added')
 assert.equal(await push('A'),'duplicate')
 assert.equal(await push('B',{...r,比赛名称:'春雨教学设计大赛'}),'duplicate')
 assert.equal(uploads,1)
 assert.equal(t[MAIN].length,1)
 assert.equal(t[MAIN][0].累计咨询人数,'2')
 assert.equal(await push('A',{...r,比赛年份:'2026',比赛名称:'2026年度春雨教学设计大赛'}),'added')
 assert.equal(await push('A',{...r,城市:'乙市'}),'review')
 assert.equal(await push('A',{...r,城市:'乙市',fileIndexes:[]}),'added')
 assert.equal(t[MAIN].length,3)
 assert.equal(await push('A',{比赛名称:'某赛事'}),'review')
 assert.equal(t[Q].length,2)
 assert.equal(await push('A',{...r,作品提交截止时间:'2025-05-03',correction:true}),'updated')
 assert.equal(t[MAIN][0].作品提交截止时间,'2025-05-03')
 t[MAIN][0].作品提交截止时间='2025-05-12'
 await push('B',{...r,作品提交截止时间:'2025-05-14',correction:true})
 assert.equal(t[MAIN][0].作品提交截止时间,'2025-05-12')
 const v=views(t[MAIN],'2025-05-02')
 assert.equal(v[HOT][0].累计咨询人数,'2')
 assert.equal(v[DUE].at(-1).提醒范围,'8–15天')
 assert.equal(offset('2027-01-01',-1),'2026-12-31')
 assert.deepEqual(nextDates('2026-12-30','2027-01-02','01:00','00:59'),['2026-12-30','2026-12-31'])
 assert.ok(match({...r,比赛名称:'春雨教学设计大赛通知修正'},t[MAIN],t[MAIN][0].附件指纹.split('\n')).why)
 await e.refresh()
 console.log('PASS engine - four sheets, two customers, retry after lost response, old reports, cross-year, city, updates and manual edits')
}
run().catch(err=>{console.error(err);process.exitCode=1})
