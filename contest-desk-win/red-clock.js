'use strict'
// A second path for time labels drawn as graphics. Inspect only narrow message
// headers in the verified pane. These transient buffers never enter rec.files.
const fs=require('node:fs'),path=require('node:path')
let worker
async function stopClock(){
 const old=worker;worker=null
 if(old)await old.terminate().catch(()=>{})
}
async function digits(buf){
 const dir=path.join(__dirname,'node_modules','@tesseract.js-data','eng','4.0.0_best_int')
 if(!fs.existsSync(path.join(dir,'eng.traineddata.gz')))throw Error('本机时间识别组件缺失')
 if(!worker){
  worker=await require('tesseract.js').createWorker('eng',1,{langPath:dir,cacheMethod:'none',gzip:true,logger:()=>{},errorHandler:()=>{}})
  await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789-:',user_defined_dpi:'300'})
 }
 let t
 try{
  const q=await Promise.race([worker.recognize(buf),new Promise((_,r)=>{t=setTimeout(()=>r(Error('无法读取时间')),9000)})])
  return q.data.text
 }finally{clearTimeout(t)}
}
function dateAndTime(text){
 const m=String(text||'').normalize('NFKC').replace(/\s+/g,'').match(/^((?:20)?[0-9]{2})-(\d\d)-(\d\d)(\d\d):(\d\d)(?::\d\d)?$/)
 if(!m||+m[4]>23||+m[5]>59)return null
 const day=(m[1].length===2?'20':'')+m[1]+'-'+m[2]+'-'+m[3]
 const ms=Date.parse(day+'T00:00:00Z')
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day)return null
 return {day,time:m[4]+':'+m[5]}
}
async function redStrip(bytes,zoom=0){
 const {loadImage,createCanvas}=require('@napi-rs/canvas')
 const im=await loadImage(bytes),w=im.width,h=im.height
 if(w<40||w>650||h<6||h>64)return null
 const c=createCanvas(w,h),ctx=c.getContext('2d')
 ctx.drawImage(im,0,0)
 const pix=ctx.getImageData(0,0,w,h),d=pix.data
 const cols=new Uint16Array(w)
 for(let i=0;i<d.length;i+=4){
  const r=d[i],g=d[i+1],b=d[i+2]
  const ink=r>g+17&&r>b+15&&d[i+3]>150?255-(g+b)/2:0
  if(ink>63&&r>g+36&&r>b+35)cols[(i/4)%w]++
  d[i]=d[i+1]=d[i+2]=Math.max(0,255-ink*1.15)
  d[i+3]=255
 }
 // Separate avatar borders and notification dots from a single time label.
 const groups=[]
 let group=null
 for(let x=0;x<w;x++){
  if(!cols[x])continue
  if(!group||x-group.right>Math.max(6,Math.min(14,h*.5)))groups.push(group={left:x,right:x,n:0})
  group.right=x;group.n+=cols[x]
 }
 const spans=[]
 for(const block of groups){
  const {left,right,n}=block,width=right-left+1
  if(width<43||width>234)continue
  let top=h,bottom=0
  for(let y=0;y<h;y++)for(let x=left;x<=right;x++){
   if(d[(y*w+x)*4]<160){top=Math.min(top,y);bottom=Math.max(bottom,y)}
  }
  const height=bottom-top+1
  if(height<6||height>29||width/height<4.8||width/height>14||n>width*height*.75||n<width*height*.10)continue
  spans.push({left:Math.max(left-2,0),right:Math.min(w,right+3),top:Math.max(top-3,0),bottom:Math.min(h,bottom+4)})
 }
 if(spans.length!==1)return null
 ctx.putImageData(pix,0,0)
 const {left,right,top,bottom}=spans[0],sw=right-left,sh=bottom-top
 const scale=zoom||Math.min(4,Math.max(3,Math.round(60/sh)))
 const out=createCanvas(sw*scale+48,sh*scale+48),dest=out.getContext('2d')
 dest.fillStyle='white';dest.fillRect(0,0,out.width,out.height)
 dest.imageSmoothingQuality='high'
 dest.drawImage(c,left,top,sw,sh,24,24,sw*scale,sh*scale)
 return out.toBuffer('image/png')
}
// Tiny punctuation can be lost at one scale. Require a complete calendar
// date and clock on one pass; never fill in missing digits from the filter.
async function readDigits(raw,strip){
 let value=dateAndTime(await digits(strip))
 if(value)return value
 for(const zoom of [3,5]){
  const next=await redStrip(raw,zoom)
  if(!next||next.equals(strip))continue
  value=dateAndTime(await digits(next))
  if(value)return value
 }
 return null
}
// Serialized into the same frame as the confirmed message list.
function probeHeaders(root){
 // Playwright serializes this function. Every enclosing host must be unobstructed.
 function hitAt(n,x,y){
  const tree=n.getRootNode()
  if(tree===n.ownerDocument)return tree.elementFromPoint(x,y)
  if(tree.mode!=='open'||!tree.host||!tree.elementFromPoint||hitAt(tree.host,x,y)!==tree.host)return null
  return tree.elementFromPoint(x,y)
 }
 const doc=root.ownerDocument,win=doc.defaultView,area=root.getBoundingClientRect(),slots=[]
 const ignore='button,nav,footer,form,input,a,textarea,[contenteditable=true],[hidden],[inert],[aria-hidden=true],[role=dialog],.bubble,.msg-text,.chat-text,.message-text,.file-card,.attachment,blockquote,.quote,[class*="quote" i],[class*="bubble" i],[class*="avatar" i],[class*="emoji" i],[data-filename],[data-file-name],.forward-message'
 const typed='[data-message-id],[data-msg-id],[data-msgid],[data-message-time],.msg-item,.message-item,.chat-item,.message-row,.msg-row,article,[role=listitem],.incoming,.outgoing,.received,.message-left,.message-right'
 const seen=new Set()
 for(const n of root.querySelectorAll('canvas,svg,img,span,i,b,time,em,small,font,div,p,label,header,strong')){
  if(n.childElementCount>3||n.closest(ignore)||n.querySelector('img,button,input,video,a,canvas,iframe,svg')||n.parentElement?.closest('svg'))continue
  const q=n.getBoundingClientRect()
  if(q.width<42||q.width>565||q.height<7||q.height>38||q.left<Math.max(0,area.left)-1||q.right>Math.min(win.innerWidth,area.right)+1||
     q.top<Math.max(area.top,0)-1||q.bottom>Math.min(area.bottom,win.innerHeight)+1)continue
  if(n.checkVisibility&&!n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))continue
  const text=(n.textContent||'').trim()
  if(text.length>115||/截止|截至|报送|交稿|报价|金额|[¥￥]|参赛|通知|报名|支付|付款|文件|下载|提交|要求|导出/.test(text))continue
  const color=win.getComputedStyle(n).color.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  const red=color&&+color[1]>=140&&color[1]-color[2]>55&&color[1]-color[3]>50
  if(n.matches('img')&&!/time|stamp|date/i.test(String(n.className||'')))continue
  if(!red&&!n.matches('canvas,svg,img,time')&&!/time|stamp|date|sender|nickname|msg-head/i.test(String(n.className||''))&&!/[:：]\d\d/.test(text))continue
  const header=n.closest('header,.head,.meta,.sender,[class*="header" i],[class*="msg-head" i],[class*="sender" i],[class*="nickname" i],[class*="msg-info" i]')
  let row=n.closest(typed)
  if(!row&&header&&root.contains(header)&&header.parentElement!==root)row=header.parentElement
  if(!row)for(let a=n.parentElement;a&&a!==root;a=a.parentElement){
   const rect=a.getBoundingClientRect()
   if(rect.height>Math.max(600,area.height))break
   if(rect.height>q.height+12&&a.childElementCount>=2&&a.parentElement.childElementCount>=2&&a.querySelector('img,.bubble,canvas,.msg-text,.message-text')){row=a;break}
  }
  if(n.matches('img')&&(!header||!row?.contains(header)))continue
  if(!row||row===root||!root.contains(row)||row===n||seen.has(row))continue
  const r=row.getBoundingClientRect()
  if(q.top-r.top>46||q.top<r.top-2||r.bottom<q.bottom+4||row.querySelectorAll(typed).length>1)continue
  const front=hitAt(n,q.left+q.width*.5,q.top+q.height*.5)
  if(!front||!n.contains(front)&&!(front.contains(n)&&row.contains(front)))continue
  if(!(header&&row.contains(header))&&!/time|stamp|date/i.test(String(n.className||''))&&
     !n.matches('time')&&!(n.parentElement!==row&&n.parentElement.getBoundingClientRect().height<45&&n.parentElement.childElementCount>=2))continue
  if(!red&&!n.matches('canvas,svg,img,time')&&text&&!/[:：]\d\d/.test(text))continue
  seen.add(row)
  slots.push({node:n,row,x:q.left-area.left,y:q.top-area.top,w:q.width,h:q.height,body:row.innerText,top:r.top})
  if(slots.length>=18)break
 }
 const start=root.scrollTop,span=root.scrollHeight
 return {root,slots,valid(){
  const at=root.getBoundingClientRect()
  return root.isConnected&&Math.abs(root.scrollTop-start)<1&&root.scrollHeight===span&&Math.abs(at.top-area.top)<1&&Math.abs(at.left-area.left)<1&&
   slots.every(s=>{
    const q=s.node.getBoundingClientRect()
    return root.contains(s.row)&&s.row.contains(s.node)&&s.row.innerText===s.body&&Math.abs(s.row.getBoundingClientRect().top-s.top)<1&&
     Math.abs(q.x-area.x-s.x)<1&&Math.abs(q.y-area.y-s.y)<1&&Math.abs(q.width-s.w)<1&&Math.abs(q.height-s.h)<1
   })
 }}
}
async function scanClock(chat,page,cache=new Map(),gate=async()=>{}){
 const result={candidates:0,red:0,read:0,screen:null}
 if(!page?.screenshot||!chat?.evaluateHandle)return result
 const ticket=await chat.evaluateHandle(probeHeaders,undefined,{timeout:2000})
 try{
  const coords=await ticket.evaluate(t=>t.slots.map(({x,y,w,h})=>({x,y,w,h})))
  result.candidates=coords.length
  if(!coords.length)return result
  const origin=await chat.boundingBox({timeout:1200}),view=page.viewportSize()
  if(!origin||!view)return result
  const inner=await ticket.evaluate(t=>t.root.ownerDocument.defaultView!==t.root.ownerDocument.defaultView.top)
  const parsed=[]
  for(const [index,r] of coords.entries()){
   await gate()
   const x=Math.max(0,Math.floor(origin.x+r.x)-1),y=Math.max(0,Math.floor(origin.y+r.y)-1)
   const width=Math.min(view.width,Math.ceil(origin.x+r.x+r.w)+1)-x,height=Math.min(view.height,Math.ceil(origin.y+r.y+r.h)+1)-y
   let raw
   if(inner){
    // A frame can be zoomed. Capture only the visible clock header node
    // identified above. Reject a capture if the list has shifted.
    const handle=await ticket.evaluateHandle((t,i)=>t.valid()?t.slots[i].node:null,index)
    try{
     const node=handle.asElement()
     if(!node)continue
     raw=await node.screenshot({scale:'css',timeout:1700}).catch(()=>null)
     if(!raw||!await ticket.evaluate(t=>t.valid()))continue
    }finally{await handle.dispose().catch(()=>{})}
   }else{
    if(width<40||height<6||width>590||height>46)continue
    raw=await page.screenshot({clip:{x,y,width,height},scale:'css',timeout:2300})
   }
   const strip=await redStrip(raw)
   if(!strip)continue
   result.red++
   const key=require('node:crypto').createHash('sha256').update(strip).digest('hex')
   if(!cache.has(key)){
    if(cache.size>100)cache.clear()
    cache.set(key,await readDigits(raw,strip))
   }
   const stamp=cache.get(key)
   if(stamp){
    result.read++
    parsed.push({index,...stamp})
   }
  }
  if(!parsed.length)return result
  result.screen=await ticket.evaluateHandle((t,a)=>({
   root:t.root,valid:t.valid,marks:t.valid()?a.map(v=>({node:t.slots[v.index].node,day:v.day,time:v.time})):[]
  }),parsed)
  return result
 }finally{await ticket.dispose().catch(()=>{})}
}
module.exports={scanClock,redStrip,dateAndTime,stopClock}
