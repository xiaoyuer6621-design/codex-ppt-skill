'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {employeeName}=require('../staff.js')
async function run(){
 const b=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await b.newPage({offline:true})
  const cases=[
   ['<span class="nickname" title="示例老师甲">示例老...</span><i>(11)</i>','示例老师甲'],
   ['<span style="display:none">隐藏姓名</span><span>周老师 （ 10 ） 11:12</span>','周老师'],
   ['<div class="badge">20</div>陈老师 3分钟前','陈老师'],
   ['<span class="customer-name" title="其他人">其他人</span><b>杜老师(5)</b>','杜老师'],
   ['<span class="customer-name" title="其他人">其他人</span>',''],
   ['<b>员工 1</b>',''],['第2位员工',''],['https://example.invalid/private',''],['测试 139 0000 0000',''],
   ['<i data-employee-name="显示名称"></i>','显示名称']
  ]
  for(const [html,want] of cases){
   await p.setContent('<div id="staff">'+html+'</div><aside>无关内容</aside>')
   assert.equal(await p.locator('#staff').evaluate(employeeName),want)
  }
  console.log('PASS employee display names, row isolation, private identifiers and placeholders excluded')
 }finally{await b.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
