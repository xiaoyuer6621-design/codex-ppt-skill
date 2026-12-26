'use strict'
const {chromium}=require('playwright-core')
const {findEmbedded,getParent}=require('../embedded.js')
const assert=require('node:assert/strict')
async function main(){
 const br=await chromium.launch({channel:'msedge',headless:true})
 try{
  const p=await br.newPage({viewport:{width:2050,height:1130},offline:true})
  const b={root:()=>p},row=p.locator('#row'),outer=p.locator('#main')
  const page='<!doctype html><meta charset="utf-8"><style>body{margin:0;display:grid;grid-template-columns:525px 320px 1fr;padding-top:215px}#row{height:70px}header,nav{height:38px}iframe{border:0;display:block}#main{width:99%;height:785px}.decoy{width:32px;height:24px;float:left}</style>'+
    '<aside>演示员工</aside><section><div id="row">示例客户</div>'+('<iframe class="decoy" srcdoc="小组件"></iframe>'.repeat(28))+'</section>'+
    '<main><header>演示员工 与 示例客户 的聊天</header><div id="bar"><span>消息</span> <span>文件</span> <span>图片</span></div><iframe id="main"></iframe></main>'
  const base='<!doctype html><meta charset="utf-8"><style>body,p{margin:0}iframe{width:100%;height:730px;border:0;display:block}article{height:89px}time{color:red}</style>'
  const stream=base+'<section id="feed" style="height:660px;overflow-y:auto">'+
   '<article class="incoming"><time>29-02-17 11:21</time><p>示例消息</p></article>'.repeat(18)+'</section>'
  const hits=[]
  await p.route('**/*',r=>{
    const url=r.request().url()
    hits.push(url)
    return r.fulfill({status:200,contentType:'text/html;charset=utf-8',body:url==='https://board.invalid/'?page:url==='https://unrelated.invalid/'?stream.replace('id="feed"','id="otherfeed"'):stream})
  })
  await p.goto('https://board.invalid/')
  const top=p.frameLocator('#main')
  const nested=top.frameLocator('#next').frameLocator('#last')
  await outer.evaluate((n,base)=>{n.srcdoc=base+'<iframe id="next"></iframe>'},base)
  await top.locator('#next').evaluate((n,base)=>{n.srcdoc=base+'<iframe id="last"></iframe>'},base)
  await top.frameLocator('#next').locator('#last').evaluate((n,s)=>{n.srcdoc=s},stream)
  await nested.locator('#feed').waitFor({timeout:5000})
  assert.equal(await p.locator('iframe').count(),29)
  const match=await findEmbedded(b,row)
  assert.ok(match)
  assert.equal(await p.locator(match.selector).getAttribute('id'),'main')
  assert.equal(await (await getParent(match.panel)).getAttribute('id'),'main')
  assert.equal(await match.panel.getAttribute('id'),'feed')
  const loc=await match.panel.boundingBox()
  await p.mouse.move(loc.x+loc.width*.91,loc.y+loc.height*.54)
  await p.mouse.wheel(0,250)
  await p.waitForTimeout(470)
  assert.ok(await match.panel.evaluate(n=>n.scrollTop>0))
  await top.frameLocator('#next').locator('#last').evaluate((n,s)=>{n.srcdoc=s.replace('11:21','11:22')},stream)
  await nested.locator('time').first().filter({hasText:'11:22'}).waitFor({timeout:5000})
  await assert.rejects(getParent(match.panel))
  const swap=async url=>{
    await outer.evaluate((n,url)=>{n.removeAttribute('srcdoc');n.src=url},url)
    await top.locator(url==='https://unrelated.invalid/'?'#otherfeed':'#feed').waitFor({timeout:5000})
  }
  await swap('https://chat.board.invalid/')
  const sibling=await findEmbedded(b,row)
  assert.ok(sibling)
  assert.equal(await sibling.panel.getAttribute('id'),'feed')
  await outer.evaluate(n=>n.style.display='none')
  assert.equal(await findEmbedded(b,row),null)
  await assert.rejects(getParent(sibling.panel))
  await outer.evaluate(n=>n.style.display='block')
  await swap('https://unrelated.invalid/')
  await assert.rejects(getParent(sibling.panel))
  assert.equal(await findEmbedded(b,row),null)
  await outer.evaluate((n,s)=>{n.src=URL.createObjectURL(new Blob([s.replace('id="feed"','id="blobfeed"')],{type:'text/html'}))},stream)
  await top.locator('#blobfeed').waitFor({timeout:5000})
  assert.ok(await findEmbedded(b,row))
  await outer.evaluate((n,s)=>{
   const m=n.cloneNode(false);m.removeAttribute('src');n.replaceWith(m)
   m.contentDocument.open();m.contentDocument.write(s);m.contentDocument.close()
  },stream.replace('id="feed"','id="blankfeed"'))
  await top.locator('#blankfeed').waitFor({timeout:5000})
  assert.ok(await findEmbedded(b,row))
  await p.locator('#bar').evaluate(n=>n.remove())
  assert.equal(await findEmbedded(b,row),null)
  assert.ok(hits.every(s=>s==='https://board.invalid/'||s==='https://chat.board.invalid/'||s==='https://unrelated.invalid/'||s.startsWith('blob:')))
  console.log('PASS nested visible conversation, decoys excluded, wheel, blank, blob, related frame, stale navigation, unrelated document and missing toolbar')
 }finally{await br.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
