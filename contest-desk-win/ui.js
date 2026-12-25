'use strict'
const $=id=>document.getElementById(id)
const key=location.hash.slice(1)||sessionStorage.getItem('desk')
if(key){sessionStorage.setItem('desk',key);history.replaceState(null,'','/')}
let cfg={},heads=[],timer,active='home',state={},choosing=false
const base={staff:'员工列表中的一行',yesterday:'昨天',customers:'客户标签',rows:'客户列表中的一行',chat:'右侧聊天滚动区'}
const extra={empty:'空客户列表提示',more:'查看更多历史消息',next:'客户列表下一页',dateOpen:'打开日期选择器',start:'开始日期输入框',end:'结束日期输入框',query:'查询按钮'}
const pointKeys=[...Object.keys(base),...Object.keys(extra),'frame','name','idAttr']
const metrics={seen:'已读会话',finished:'已处理',added:'新增比赛',updated:'补充更新',duplicate:'同场合并',skipped:'断点跳过',review:'待核实',failed:'失败'}
function toast(text,bad=false,ms=5800){
 clearTimeout(timer);$('toast').textContent=text;$('toast').style.background=bad?'#973e2f':'#153451'
 timer=setTimeout(()=>$('toast').textContent='',ms)
}
async function api(op,args={}){
 const result=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Desk':key},body:JSON.stringify({op,...args})})
 const data=await result.json()
 if(!result.ok||data.error)throw Error(data.error||'本地连接中断')
 return data.value
}
function elem(tag,txt=''){let e=document.createElement(tag);e.textContent=txt;return e}
function table(id,fields,records){
 const parent=$(id);parent.replaceChildren()
 if(!records?.length){parent.append(elem('p','还没有记录'));return}
 const t=elem('table'),tr=elem('tr')
 for(let v of Object.values(fields))tr.append(elem('th',v))
 t.append(tr)
 for(const row of records){const tr=elem('tr');for(const k in fields)tr.append(elem('td',String(row[k]??'')));t.append(tr)}
 parent.append(t)
}
function navigate(tab){
 active=tab
 for(const panel of document.querySelectorAll('.panel'))panel.hidden=panel.id!==tab
 for(const b of document.querySelectorAll('aside button')){b.classList.toggle('active',b.dataset.tab===tab);if(b.dataset.tab===tab)$('heading').textContent=b.textContent}
 $('saveBar').hidden=!['setup','connect','timer'].includes(tab)
 if(tab==='needs')api('needs').then(r=>table('needTable',{date:'咨询日',id:'资料编号',need:'客户实际委托',due:'交稿时间'},r)).catch(e=>toast(e.message,true))
 window.scrollTo(0,0)
}
function generatePoints(items,where){
 for(const [k,label] of Object.entries(items)){
   const group=elem('div');group.className='picker'
   const i=elem('input');i.id=k;i.placeholder='点击右侧按钮标定';i.autocomplete='off'
   const b=elem('button','选取');b.dataset.point=k
   group.append(elem('span',label),i,b);$(where).append(group)
 }
}
function display(c){
 cfg=c
 for(const [k,v] of Object.entries(c))if($(k)&&typeof v!=='object'){
  if($(k).type==='checkbox')$(k).checked=v
  else $(k).value=v
 }
 for(const k of pointKeys)$(k).value=c.selectors[k]||''
 for(const [j,h] of heads.entries())$('map'+j).value=c.mapping[h]||''
 $('apiKey').placeholder=c.hasKey?'已保存，留空保持不变':'填写模型服务密钥'
 $('appSecret').placeholder=c.hasSecret?'已保存，留空保持不变':'填写飞书应用密钥'
 $('apiKey').value=$('appSecret').value=''
 $('clearKey').checked=$('clearSecret').checked=false
 $('intro').hidden=!!(c.auto&&c.url)
}
async function save(){
 const data={selectors:{},mapping:{}}
 for(const k of [...Object.keys(cfg),'apiKey','appSecret','clearKey','clearSecret']){
   if(!$(k)||['mapping','selectors'].includes(k))continue
   data[k]=$(k).type==='checkbox'?$(k).checked:$(k).value
 }
 for(const k of pointKeys)if($(k).value.trim())data.selectors[k]=$(k).value.trim()
 for(const [i,h] of heads.entries())if($('map'+i).value.trim())data.mapping[h]=$('map'+i).value.trim()
 display(await api('save',{data}))
}
function draw(v){
 state=v
 const r=v.run
 $('phase').textContent=r.paused?'已暂停':r.phase
 $('next').textContent=v.auto?'下次计划　'+v.next:v.next
 $('date').textContent=(r.date?'咨询日期　'+r.date:'昨日咨询　'+v.yesterday)
 $('queue').textContent=v.pending.length?'任务队列　'+v.pending.map(x=>x.date+(x.attempt?'（重试 '+x.attempt+'）':'')).join('、'):''
 $('logs').textContent=[...v.logs].reverse().join('\n')
 for(const k in metrics)$('metric'+k).textContent=r[k]
 $('previewCard').hidden=!v.preview
 if(v.preview){
  $('preview').textContent=[v.preview.summary,...v.preview.warnings,...v.preview.records.map(o=>Object.entries(o).filter(([k])=>!['fileIndexes','correction'].includes(k)).map(([k,v])=>k+'　'+v).join('\n'))].join('\n\n')
 }
 table('reportTable',{stamp:'执行时间',date:'咨询日期',phase:'状态',seen:'读取',added:'新增',updated:'更新',duplicate:'合并',review:'待核实',failed:'失败'},v.reports)
}
async function refresh(){draw(await api('status'))}
async function runButton(button){
 if(button.dataset.tab)return navigate(button.dataset.tab)
 if(choosing)return toast('请先完成网页标定，或等待选取超时')
 button.disabled=true
 try{
   if(button.id==='save'){await save();toast('设置已保存');return}
   if(button.dataset.point){
    const k=button.dataset.point
    choosing=true;await save()
    toast('切到专用窗口，按住 Alt 单击要选取的位置',false,90000)
    $(k).value=await api('pick',{key:k});toast('已保存定位，可继续下一项');return
   }
   let op=button.dataset.op,params={}
   if(button.id==='range'){
     op='all';params.from=$('from').value;params.to=$('to').value
     if(!params.from||!params.to)throw Error('请选择补采日期范围')
   }
   if(!op)return
   if(op==='stop'&&!confirm('停止当前采集并清空待运行队列？已写入的记录会保留。'))return
   if(op==='init'&&!confirm('将在指定飞书文件中新建缺少的工作表，并给首行补齐字段。继续吗？'))return
   if(op==='single'&&!confirm('允许将首位客户匹配的比赛写入所选飞书表格吗？'))return
   if(['setup','timer','connect'].includes(active)&&!['close'].includes(op))await save()
   const result=await api(op,params)
   if(['single','preview','scan','all','retry'].includes(op))navigate('home')
   toast(result)
 }catch(e){toast(e.message,true,10000)}
 finally{choosing=false;button.disabled=false;refresh().catch(()=>{})}
}
async function boot(){
 generatePoints(base,'points');generatePoints(extra,'extra')
 for(const [k,v] of Object.entries(metrics)){let d=elem('div',v);d.className='tile';let n=elem('b','0');n.id='metric'+k;d.append(n);$('stats').append(d)}
 const {cfg:c,headers}=await api('settings')
 heads=headers
 for(const [i,h] of heads.entries()){
   let l=elem('label',h),input=elem('input');input.id='map'+i;input.placeholder=h;l.append(input);$('mapping').append(l)
 }
 display(c);await refresh()
 $('from').max=$('to').max=state.yesterday
 $('from').value=$('to').value=state.yesterday
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(b)runButton(b)})
 setInterval(()=>refresh().catch(()=>{$('phase').textContent='服务已停止，请重新双击程序'}),1800)
}
boot().catch(e=>toast(e.message,true,60000))
