'use strict'
const assert=require('node:assert/strict')
const {enrich}=require('../needs.js')
const title='2027年新苗教学设计大赛'
const record=(name=title)=>({比赛名称:name,需要制作的内容:'PPT和文稿',必做及选做关系:'两项均须提交',fileIndexes:[0],fileEvidence:[{fileIndex:0,title:name,requirement:'两项均须提交'}]})
const rec={files:[{buffer:Buffer.from('synthetic')}]}
function get(text,customerText){
 const r=record()
 enrich([r],{...rec,text,customerText})
 assert.equal(r.需要制作的内容,'PPT和文稿')
 assert.equal(r.必做及选做关系,'两项均须提交')
 assert.equal(r.客户交稿时间,undefined)
 return r.客户实际委托内容
}
assert.equal(get('客户：请帮我写一份演讲稿\n员工：您还想做海报吗？\n客户：我还要做PPT'),'演讲稿、PPT')
assert.equal(get('客户：我要做课件\n员工：没有问题\n客户：改为教学设计'),'教学设计')
assert.equal(get('这次比赛，请帮我做一份ppt和演讲稿'), 'PPT、演讲稿')
assert.equal(get('你好，有一场比赛\n模拟通知.pdf\n我需要做课件'),'课件')
assert.equal(get('客户：帮我做课件\n客户：课件先不做了'),undefined)
assert.equal(get('客服：我要PPT','我需要演讲稿和课件二选一'),'演讲稿、课件（任选一项）')
assert.equal(get('参赛者需要做文稿及PPT\n报价表\n员工：我需要做课件\n客户：PPT多少钱？'),undefined)
assert.equal(get('客户：需要写演讲稿\n客户：不用做了'),undefined)
assert.equal(get('客户：我需要一份文稿，先不做PPT'),undefined)
const a=record(),b=record('2027年模拟摄影比赛')
enrich([a,b],{...rec,text:'客户：请帮我做课件'})
assert.ok(!a.客户实际委托内容&&!b.客户实际委托内容)
enrich([a,b],{...rec,text:'客户：'+title+'，我需要PPT'})
assert.ok(a.客户实际委托内容==='PPT'&&!b.客户实际委托内容)
const missing=record()
missing.fileEvidence=[]
enrich([missing],{...rec,text:'客户：我要做PPT'})
assert.ok(!missing.客户实际委托内容)
console.log('PASS local explicit request, add and correction, uncertainty, separate events, unchanged requirements, no chat-only evidence')
