'use strict'
const assert=require('node:assert/strict')
const {queryFor,verifyNotice}=require('../public-title.js')
const title='关于举办云桥市明林区第九届2029年幼儿园教学设计大赛的通知'
const body='参赛对象：全区幼儿园教师。\n作品要求：每位教师须提交教学设计和PPT课件。\n作品报送截止时间为2029年5月12日。'
const q=queryFor('“'+title.replace('教学','教  学\n')+'”\n主办单位：云桥市明林区教育局\n'+body)
assert.ok(q)
assert.equal(q.area,'云桥市明林区')
assert.equal(q.year,'2029')
assert.equal(q.edition,'9')
assert.equal(q.query,'2029年 第九届 幼儿园教学设计大赛 通知')
assert.ok(verifyNotice(q,title+'\n'+body))
assert.ok(verifyNotice(q,title.replace('第九届','第9届').replace('2029','２０２９').replace('设计','设\n计')+'\n'+body))
assert.ok(verifyNotice(q,'教育机构\n'+title+'\n提交材料：教学设计一份，课件一份。'))
assert.ok(verifyNotice(q,'云桥市明林区教育局'+title+'\n'+body))
assert.ok(verifyNotice(q,title.replace('2029年','').replace('举办','举办2029年')+'\n'+body))
assert.ok(verifyNotice(q,title+'\n作品要求：不少于800字的原创征文。'))
for(const t of [
 title,title+'\n必交材料',title+'\n作品要求：详见附件',title+'\n参赛对象：全区幼儿园教师。',title+'\n作品提交截止时间为2029年5月12日。',
 title+'\n请提交作品，详细要求另行通知。',title+'\n作品要求：是否必须提供PPT？',title+'\n作品评选已结束。',title+'\n获奖名单公示\n'+body,
 title.replace('九','八')+'\n'+body,title.replace('九','十')+'\n'+body,title.replace('第九届','')+'\n'+body,
 title.replace('明林区','云河区')+'\n'+body,title.replace('明林区','')+'\n'+body,title.replace('幼儿园','小学')+'\n'+body,
 title.replace('2029','2028')+'\n'+body,title.replace('2029年','')+'\n'+body,
 title+'\n'+title.replace('2029','2028')+'\n'+body,title+'\n'+title.replace('设计','技能')+'\n'+body
])assert.equal(verifyNotice(q,t),false,t)
assert.ok(verifyNotice(queryFor(title.replace('2029年','')),title+'\n'+body))
assert.ok(queryFor('广东省广州市2029年中小学语文教师说课大赛实施方案').query.includes('广东省广州市'))
assert.ok(queryFor('全国第十一届青年教师教学技能比赛'))
assert.ok(queryFor('附件1：'+q.title+'报名表'))
assert.ok(queryFor('会议通知\n竞赛名称：'+q.title+'\n附件：作品样表'))
for(const t of [
 title+'\n个人简历',title+'\n付款成功',title+'\n身份证号码',title+'\n客户：匿名',title+'\n订单编号：1234',
 title+'\n姓名：某某',title+'\n联系人：某某',title+'\n邮箱：demo@example.invalid',title+'\n电话号码：12345678901',
 title.replace('明林区','某某老师'),title.replace('第九届2029年',''),title+'\n'+title.replace('九','八'),
 '比赛要求：提交课件和教学设计','关于开展2029年比赛的通知','只有一张截图','这一张是比赛要求','http://example.invalid/2029年教学大赛'
])assert.equal(queryFor(t),null,t)
const other=queryFor(title.replace('明林区','明林区「雪霁杯」')+'\n附件：https://invalid.test/path?token=secret\n指导者：匿名学校')
assert.equal(other.query,q.query)
assert.equal(verifyNotice(other,title+'\n'+body),false)
const a='青松市教育局\n关于举办第十一届2030年中小学课件设计大赛的通知'
const b=a.replace('青松市','竹海市')
assert.equal(verifyNotice(queryFor(a),b+'\n'+body),false)
assert.ok(verifyNotice(queryFor(a),a+'\n'+body))
const national='2030年全国教师教学设计大赛'
assert.equal(queryFor(national).query,'全国 2030年 教师教学设计大赛 通知')
assert.ok(verifyNotice(queryFor(national),'关于举办'+national+'的通知\n作品要求：须提交教学设计和课件。'))
console.log('PASS local public competition title minimization, edition, area, conflict and material checks')
