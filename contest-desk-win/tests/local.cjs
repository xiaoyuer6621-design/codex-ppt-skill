'use strict'
const assert=require('node:assert/strict')
const {ocr,terminate,readNotice,LocalAnalyzer}=require('../local.js')
const {createCanvas}=require('@napi-rs/canvas')
const title='关于举办2027年春芽教师教学设计大赛的通知'
const body=title+'\n参赛对象：在职教师\n作品要求：提交一份教学设计和课件\n报送时间：2027年3月12日'
async function run(){
 assert.equal(readNotice('客户要参加比赛，没有文件',0),null)
 assert.equal(readNotice('付款成功\n'+body,0),null)
 const a=readNotice(body,0);assert.equal(a.比赛年份,'2027');assert.equal(a.作品提交截止时间,'2027-03-12')
 const c=createCanvas(1300,410),g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,1300,410);g.fillStyle='black';g.font='54px Arial';g.fillText('2027   881199',40,110)
 const raw=await ocr(c.toBuffer('image/png'))
 assert.match(raw,/2027|881199/)
 const analyzer=new LocalAnalyzer({},()=>{})
 const v=await analyzer.analyze({text:'只进行模拟',files:[{name:'notice.txt',buffer:Buffer.from(body)},{name:'quote.txt',buffer:Buffer.from('支付价格 200')}],warnings:[]})
 assert.equal(v.records.length,1);assert.equal(v.records[0].fileIndexes[0],0)
 console.log('PASS offline OCR, valid contest attachment, unrelated attachment excluded')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(terminate)
