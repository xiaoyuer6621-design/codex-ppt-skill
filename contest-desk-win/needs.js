'use strict'
// Chat can supplement a verified event only. Emit fixed vocabulary, never raw messages.
const kinds=/说课课件|教学设计|作业设计|说课稿|说题稿|演讲稿|发言稿|逐字稿|答辩稿|解说词|主持稿|讲稿|文稿|征文|文章|教案|论文|课件|PPT|海报|视频脚本|视频|案例分析/g
const normalize=s=>String(s||'').normalize('NFKC').toUpperCase().replace(/\s+/g,'')
const plain=s=>normalize(s).replace(/[《》“”「」]/g,'')
function enrich(records,rec){
 if(!Array.isArray(records)||!records.length||!rec?.files?.length)return
 const titles=[...new Set(records.map(r=>plain(r.比赛名称)).filter(Boolean))]
 const names=new Map()
 const only=typeof rec.customerText==='string'
 const source=only?rec.customerText:String(rec.text||'')
 let role='',linked=0
 for(const raw of source.split(/[\r\n]+/)){
  linked=Math.max(0,linked-1)
  if(raw.length>240)continue
  let line=plain(raw).replace(/^(?:\d{2,4}[-/.]\d\d?[-/.]\d\d?)?\d\d?:\d\d(?::\d\d)?/,'')
  const actor=line.match(/^(客户|顾客|员工|客服|销售|我)[:：]/)
  if(actor){role=/客户|顾客/.test(actor[1])?'customer':'staff';line=line.slice(actor[0].length)}
  if(!only&&role==='staff')continue
  const customer=only||role==='customer'
  const hits=titles.filter(n=>line.includes(n))
  if(hits.length>1||!hits.length&&titles.length!==1)continue
  const title=hits[0]||titles[0]
  if(!title)continue
  const exact=hits.length===1
  if(exact)line=line.replace(title,'').replace(/^[:，,]/,'')
  const near=/(?:这次|本次|这个|参加|参赛|按这个)?(?:比赛|大赛|参赛|征文活动|竞赛|参评|评选|文件要求|这个通知)/.test(line)
  if(/另外一个|另一个|另一场|下一个|上一个|上次|别的比赛/.test(line)){linked=0;continue}
  if(exact||near)linked=12
  if(!customer&&!linked)continue
  if(/[?？]|[吗么呢]|报价|多少钱|报名|通知要求|必须|应当|提交|报送|参赛者|参赛作品|作品要求|文件规定|附件[一二三\d]|https?:|\.PDF|\.DOC|\.PPT|价格|建议|为您|帮您|给您|我们|如果|假如|考虑/.test(line))continue
  line=line.replace(/^(?:老师|你好|您好|这次比赛|这个比赛|本次比赛|按这个通知|按这个文件要求|参加比赛|参赛)[,，]?/,'')
  if(/^(?:我|这次)?(?:先)?(?:不做了|取消了?|不用做了|不需要了)[。!！]?$/.test(line)){
   names.delete(title);linked=0;continue
  }
  if(customer&&/不要了|取消订单|不用了|不需要了|先不做|不做了|不用做|改成别的|自己做/.test(line)){names.delete(title);continue}
  const demand=line.match(/^(?:麻烦(?:你|您)?|请(?:你|您)?)?(帮我|给我|我想要|我需要|我想|我要|我只要|我只需|我还要|我还需要|我另外还要|我改成|我改为|我决定|只要|只做|改成|改为|还要|再加|再做|追加|需要)/)
  if(!demand||(!customer&&!/我/.test(demand[1])))continue
  const body=line.slice(demand[0].length)
  if(/不要|不做|不用|无需|没有|不需要|取消|自己|已有|发我|发给|看一下|确认|参考/.test(body)){
   if(names.has(title))names.delete(title)
   continue
  }
  const parts=[...new Set(body.match(kinds)||[])]
  if(!parts.length||parts.length>5)continue
  // Reject qualifying prose or third-party labels that cannot be interpreted reliably.
  const rest=body.replace(kinds,'').replace(/帮我|给我|设计|制作|修改|撰写|写|做|定制|另外|再加|一[份篇个张套]|和|及|加上|都要|全做|都做|一起|任选其一|任选一[个项]|二选一|三选一|即可|就行|只做|只要|只需|了|[、，,+。!！]/g,'')
  if(rest)continue
  const choice=parts.length>1&&/任选其一|任选一[个项]|二选一|三选一/.test(body)
  const add=/还要|还需要|再加|再做|追加/.test(demand[1])||/^(?:另外|再加)/.test(body)
  if(add&&names.has(title)){
   const prior=names.get(title)
   if(choice||prior.includes('任选')){names.delete(title);continue}
   names.set(title,[...new Set([...prior.split('、'),...parts])].join('、'))
  }else names.set(title,parts.join('、')+(choice?'（任选一项）':''))
  linked=12
 }
 for(const r of records){
  const need=names.get(plain(r.比赛名称))
  if(!need||!/^(?:未注明|未明确|不详|待核实)?$/.test(String(r.客户实际委托内容||'').trim()))continue
  if(!r.fileIndexes?.length||!r.fileIndexes.every(i=>Number.isInteger(i)&&rec.files[i]?.buffer?.length&&r.fileEvidence?.some(e=>e.fileIndex===i&&e.title&&e.requirement)))continue
  r.客户实际委托内容=need
  if(typeof r.备注==='string')r.备注=r.备注.replace('本机识别，未推断聊天中的委托。','本机识别，委托按对话中的明确请求摘录。')
 }
}
module.exports={enrich}
