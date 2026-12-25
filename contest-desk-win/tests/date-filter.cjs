'use strict'
// All HTML below is synthetic. Run with Node on a machine with Edge and playwright-core.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const applyDate=require('../date-filter.js')
const yesterday=new Date(Date.now()-16*3600000).toISOString().slice(0,10)
const pre='<!doctype html><meta charset="utf-8"><style>.blue{color:#1c65e0;background:#def0ff;border-color:#5792ff}button{min-width:20px;min-height:20px}</style>'+
 '<header>会话时间：<input type=date value="2001-01-01"><input type=date value="2002-01-01"><button onclick="document.body.dataset.wrong=1">昨天</button></header>'
const bar='<section id="bar"><span>时间选择：</span><button id=t class=blue>今天</button><button id=y>昨天</button><button>今年</button>'+
 '<button id=icon title=日历>▣</button><output id=status></output><span>添加时间：新客户 老客户 全部</span></section>'
const dup='<section><strong>客户(14) 员工(85) 群聊(5)</strong><span onclick="document.body.dataset.wrong=1">昨天</span></section>'
const picker=range=>pre+bar+dup+
 '<div class="'+(range?'el-date-range-picker':'el-date-picker')+'" hidden></div><script>'+
 'const p=document.querySelector("div"),d=document.querySelector("#status");let month=4,first="";'+
 'function render(){p.innerHTML="<button title=上个月>‹</button><h3>2022年"+month+"月</h3>";'+
 'p.querySelector("button").onclick=()=>{month--;render()};'+
 'for(let i=1;i<29;i++){const b=document.createElement("button");b.textContent=i;'+
 'b.onclick=()=>{let s="2022-0"+month+"-"+String(i).padStart(2,"0");'+
 (range?'if(!first){first=s;return}d.textContent=first+" 至 "+s;':'d.textContent=s;')+
 'p.hidden=true;document.querySelector("#t").className=""};p.append(b)}}'+
 'document.querySelector("#icon").onclick=()=>{p.hidden=false;render()};</script>'
async function run(){
 const browser=await chromium.launch({channel:process.env.EDGE_CHANNEL||'msedge',headless:true})
 try{
  const page=await browser.newPage({timezoneId:'Asia/Shanghai'})
  page.setDefaultTimeout(3000)
  const open=async html=>{await page.goto('about:blank');await page.setContent(html)}
  const apply=(date,s={})=>applyDate(page,date,s,70,async()=>{})
  const untouched=async()=>{
   assert.equal(await page.locator('body').getAttribute('data-wrong'),null)
   assert.deepEqual(await page.locator('header input').evaluateAll(xs=>xs.map(x=>x.value)),['2001-01-01','2002-01-01'])
  }
  await open(pre+bar+dup+'<script>document.querySelector("#y").onclick=()=>{document.querySelector("#t").className="";document.querySelector("#y").className="blue"}</script>')
  await apply(yesterday)
  await untouched()
  assert.equal(await page.locator('#y').getAttribute('class'),'blue')
  await open(pre+bar)
  await assert.rejects(()=>apply(yesterday),/日期筛选失败/)
  await open(pre+'<section><span>时间选择：</span><input type=date><input type=date></section>')
  await apply('2020-02-29')
  assert.deepEqual(await page.locator('section input').evaluateAll(xs=>xs.map(x=>x.value)),['2020-02-29','2020-02-29'])
  await untouched()
  await open('<button id=y>昨天</button><button id=c>客户(1)</button><input id=from type=date><input id=to type=date>')
  let gates=0
  await applyDate(page,yesterday,{yesterday:'#y'},65,async()=>{gates++})
  assert.ok(gates>0)
  await apply('2022-03-01',{start:'#from',end:'#to'})
  assert.equal(await page.locator('#to').inputValue(),'2022-03-01')
  await assert.rejects(()=>apply('2025-02-29'),/日期无效/)
  for(const range of [false,true]){
   await open(picker(range))
   await apply('2022-02-03')
   assert.equal(await page.locator('output').textContent(),range?'2022-02-03 至 2022-02-03':'2022-02-03')
   await untouched()
  }
  await open(pre+bar+'<button id=unsafe onclick="document.body.dataset.wrong=1">发送</button>')
  await assert.rejects(()=>apply('2022-03-01',{dateOpen:'#unsafe'}),/不安全/)
  await untouched()
  await open('<iframe></iframe>')
  await page.frames()[1].setContent(pre+bar+'<script>document.querySelector("#y").onclick=()=>{document.querySelector("#t").className="";document.querySelector("#y").setAttribute("aria-pressed","true")}</script>')
  await applyDate(page.frameLocator('iframe'),yesterday,{},70)
  assert.equal(await page.frameLocator('iframe').locator('#y').getAttribute('aria-pressed'),'true')
  console.log('PASS synthetic date selection, wrong-filter guard, historical fields, calendar, range, iframe')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
