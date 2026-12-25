'use strict'
// Evaluate only inside the selected staff row. Never use identifiers as a name.
function employeeName(el){
 const skip='[hidden],[inert],[aria-hidden="true"],[data-customer-id],[data-contact-id],[data-client-id],[data-external-userid],[class*="customer" i],[class*="client-" i],[class*="preview" i],[class*="message" i],[class*="avatar" i],[class*="badge" i],[class*="count" i],[class*="time-" i],[class*="tooltip" i],img,script,style,button,svg,textarea,input'
 if(!el?.isConnected||el.matches(skip))return ''
 function usable(n){
  for(let p=n;p;p=p.parentElement){
   const s=getComputedStyle(p)
   if(p.matches(skip)||s.display==='none'||s.visibility==='hidden'||s.opacity==='0')return false
   if(p===el)return true
  }
  return false
 }
 function clean(s){
  if(!s)return ''
  let t=s.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').trim()
   .replace(/^(?:员工姓名|姓名|员工|客服人员)\s*[:：]\s*/,'')
   .replace(/(?:\s*(?:[(（]\s*\d{1,5}\+?\s*(?:人|条)?\s*[)）]|(?:今天|昨天|前天)?\s*\d{1,2}[:：]\d\d(?::\d\d)?|\d+(?:分钟|小时|天)前|刚刚|[（(](?:在线|离线)[）)]))+$/,'')
   .replace(/\s+/g,' ').trim()
  if(!t||t.length>60||/https?:|www\.|@|[\/\\]|[\w-]+\.[a-z]{2,}\b|电话|手机号|微信号|wxid_|客户|查看详情|点击|未读|聊天|最后消息/i.test(t))return ''
  if(/\d{7}/.test(t.normalize('NFKC').replace(/[\s().-]/g,''))||!/\p{L}/u.test(t))return ''
  if(/^(?:第?\s*\d+\s*位)?(?:员工|客服|人员|用户|成员)\s*[-#第]?\s*[\d一二三四五六七八九十百]*$|^(在线|离线|未知|会话管理中|昨天|今天|员工列表|展开|暂无|分组|组织架构)$/.test(t))return ''
  return t
 }
 const nodes=[el,...el.querySelectorAll('*')].filter(usable)
 const named=nodes.filter(n=>n.matches('[data-staff-name],[data-employee-name],[data-nickname],[data-name],[class*="name" i]'))
 const options=[]
 for(const n of [...new Set([...named,el,...nodes])]){
  for(const key of ['data-staff-name','data-employee-name','data-nickname','data-name','title','aria-label']){
   const t=clean(n.getAttribute(key))
   if(t&&!/…|\.{2}/.test(t))options.push(t)
  }
 }
 const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
 for(let n=walker.nextNode();n;n=walker.nextNode()){
  if(!usable(n.parentElement))continue
  const raw=n.textContent.trim().split(/\r?\n/)[0]
  if(!raw||/^[\d()（）\s+]+$/.test(raw))continue
  const v=clean(raw)
  if(!v)break
  const short=v.replace(/(?:…+|\.{2,})$/,'').trim()
  return options.find(t=>t===v||short&&t.startsWith(short))||v
 }
 return options[0]||''
}
module.exports={employeeName}
