'use strict'
// Bind controls to the actual elements carrying the chosen date in this render.
// Never re-use a numeric row index after a lazy-load or virtual-list refresh.
const {inspectDay}=require('./day.js')
async function withDay(chat,scope,fn){
 if(!scope)return fn(null)
 const day=await chat.evaluateHandle(inspectDay,{...scope,keepNodes:true},{timeout:4000})
 try{return await fn(day)}finally{await day.dispose().catch(()=>{})}
}
async function visibleControls(chat,scope,list,max){
 if(!scope)return Array.from({length:Math.min(max,await list.count())},(_,i)=>i)
 return withDay(chat,scope,day=>list.evaluateAll((els,{day,max})=>{
  const owned=new Set(day.nodes),out=[],b=day.root.getBoundingClientRect()
  for(let i=0;i<els.length&&out.length<max;i++){
   const n=els[i]
   if(!owned.has(n)||!day.root.contains(n))continue
   const r=n.getBoundingClientRect()
   if(r.bottom>b.top&&r.top<b.bottom&&r.width&&r.height)out.push(i)
  }
  return out
 },{day,max}))
}
module.exports={withDay,visibleControls}
