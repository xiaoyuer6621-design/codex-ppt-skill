'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {readCards}=require('../materials.js')
async function run(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const page=await browser.newPage({acceptDownloads:true,offline:true,viewport:{width:1400,height:1000}})
  const requests=[]
  await page.route('**/*',r=>{requests.push(1);return r.abort()})
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    body {margin:0;font:14px sans-serif}
    #room {margin-left:355px;width:965px;height:940px;overflow-y:auto}
    article {height:84px}
    article>div {cursor:pointer;display:flex;gap:9px;align-items:center;
     width:213px;height:56px;padding:0 8px;background:#f4f5f7}
    article>div>div:first-child {width:27px;height:33px;background-color:#c13;
     mask-image:linear-gradient(to right,black 90%,transparent)}
    article>div>div:last-child {width:160px;font-size:13px;line-height:20px}
    article>div>div:last-child>span {display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
   </style><section id="room"></section>`)
  const chat=page.locator('#room')
  await chat.evaluate(root=>{
   window.hits=[]
   const add=(id,title,name,kind='incoming')=>{
    const row=document.createElement('article')
    row.setAttribute('data-message-id',id)
    row.className=kind==='old'?'incoming':kind
    row.innerHTML='<time>'+(kind==='old'?'29-07-01':'29-07-02')+' 08:37</time><div><div></div><div><span>'+title+'</span><span>3.1 MB</span></div></div>'
    root.append(row)
    const card=row.querySelector('div')
    card.addEventListener('click',()=>{
     window.hits.push(id)
     if(!name)return
     const link=document.createElement('a')
     link.href=URL.createObjectURL(new Blob(['%PDF-1.4 simulated '+id],{type:'application/octet-stream'}))
     link.download=name;document.body.appendChild(link);link.click();link.remove()
    })
    return card
   }
   add('mask','关于组织春季作品评选…','关于组织春季作品评选的通知.pdf')
   const css=add('full','合成示例写作大赛参赛作品报送通知.pdf','合成示例写作大赛参赛作品报送通知.pdf')
   css.querySelector('span:last-child').innerHTML='<b>3.1</b> MB'
   add('old','关于组织早期评选…',null,'old')
   add('sent','关于组织未来评选…',null,'outgoing')
   add('payment','关于评选活动支付…',null)
   add('misleading','立即观看示例视频…',null)
   add('control','关于组织暑期评选…',null).setAttribute('role','link')
   add('noIcon','关于组织冬季评选…',null).firstElementChild.style.maskImage='none'
   add('form','关于组织秋季评选…',null).innerHTML+='<button>提交</button>'
   add('wrong','关于组织阅读评选…','其他材料.pdf')
  })
  const notes=[],files=[],warnings=[],seen=new Set()
  const b={scope:{date:'2029-07-02',today:'2029-07-03'},p:page,log:s=>notes.push(s),gate:async()=>{}}
  await readCards(b,chat,files,warnings,seen,async()=>chat)
  assert.deepEqual(await page.evaluate(()=>window.hits),['mask','full','wrong'],JSON.stringify({warnings,notes}))
  assert.equal(files.length,2)
  assert.ok(files.every(x=>x.name.endsWith('.pdf')&&x.buffer.toString().startsWith('%PDF-')))
  assert.ok(warnings.some(x=>x.includes('文件名或后缀')))
  assert.doesNotMatch([...notes,...warnings].join(''),/关于组织|合成示例|其他材料/)
  await readCards(b,chat,files,warnings,seen,async()=>chat)
  assert.deepEqual(await page.evaluate(()=>window.hits),['mask','full','wrong'])
  assert.deepEqual(requests,[])
  console.log('PASS masked tile, clipped and CSS-ellipsized title, split size label; no stale date, payment, unrelated action, wrong file, or repeated import')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
