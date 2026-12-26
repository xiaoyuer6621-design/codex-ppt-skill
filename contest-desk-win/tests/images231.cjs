'use strict'
// Synthetic, offline parser checks. Never contact a model, a cloud drive or a browser.
const assert=require('node:assert/strict')
const {crc32,deflateSync}=require('node:zlib')
const {createHash}=require('node:crypto')
const {createCanvas,loadImage}=require('@napi-rs/canvas')
const Analyzer=require('../analyzer.js')
const MB=1024*1024
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

// A real RGB PNG. Stored deflate blocks exercise the source-size boundary
// without making encoded JPEG size depend on platform-specific noise.
function bigPNG(){
 const width=1800,height=1500,stride=width*3+1
 const raw=Buffer.alloc(stride*height)
 for(let y=0;y<height;y++)raw.fill(55+y%180,y*stride+1,(y+1)*stride)
 const header=Buffer.alloc(13)
 header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=2
 const chunk=(key,body)=>{
  const part=Buffer.alloc(body.length+12)
  part.writeUInt32BE(body.length,0);part.write(key,4);body.copy(part,8)
  part.writeUInt32BE(crc32(part.subarray(4,-4)),part.length-4)
  return part
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
  chunk('IDAT',deflateSync(raw,{level:0})),chunk('IEND',Buffer.alloc(0))])
}

// Each page has a different shaded scan and a small selectable page number.
function scannedPDF(count){
 const stream=(attrs,data)=>'<< '+attrs+' /Length '+data.length+' >>\nstream\n'+data+'\nendstream'
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids ['+Array.from({length:count},(_,i)=>4+3*i+' 0 R').join(' ')+'] /Count '+count+' >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
 ]
 for(let i=0;i<count;i++){
  const base=objects.length+1
  const pixels=Buffer.alloc(120*90,32+i*24)
  objects.push(
   '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 270] /Resources << /Font << /F1 3 0 R >> /XObject << /Pic '+(base+1)+' 0 R >> >> /Contents '+(base+2)+' 0 R >>',
   stream('/Type /XObject /Subtype /Image /Width 120 /Height 90 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode',deflateSync(pixels).toString('latin1')),
   stream('','q 360 0 0 270 0 0 cm /Pic Do Q\nBT /F1 8 Tf 8 8 Td (p'+(i+1)+') Tj ET')
  )
 }
 const total=objects.length+1
 let s='%PDF-1.5\n',xref='xref\n0 '+total+'\n0000000000 65535 f \n'
 objects.forEach((item,i)=>{
  xref+=String(s.length).padStart(10,'0')+' 00000 n \n'
  s+=(i+1)+' 0 obj\n'+item+'\nendobj\n'
 })
 return Buffer.from(s+xref+'trailer\n<< /Size '+total+' /Root 1 0 R >>\nstartxref\n'+s.length+'\n%%EOF\n','latin1')
}
const decode=async item=>{
 assert.match(item.data,/^data:image\/jpeg;base64,/)
 const image=await loadImage(Buffer.from(item.data.split(',')[1],'base64'))
 assert.ok(image.width>0&&image.height>0)
 return image
}
async function read(name,bytes,options){
 const hash=digest(bytes)
 const parts=await Analyzer.readFile(name,bytes,true,true,options)
 assert.equal(digest(bytes),hash,'the original must remain unchanged')
 return parts
}
async function run(){
 const pdf=scannedPDF(8),labels=[],tones=[]
 let busy=false,batches=0
 const parts=await read('通知.pdf',pdf,{local:true,onBatch:async images=>{
  assert.equal(busy,false,'batch callbacks must be awaited in order')
  busy=true;batches++
  assert.ok(images.length>=1&&images.length<=4)
  for(const item of images){
   labels.push(item.label)
   const img=await decode(item),ctx=createCanvas(1,1).getContext('2d')
   ctx.drawImage(img,Math.floor(img.width/2),Math.floor(img.height/2),1,1,0,0,1,1)
   tones.push(ctx.getImageData(0,0,1,1).data[0])
  }
  busy=false
 }})
 assert.equal(parts.imageCount,8,JSON.stringify(parts.warnings))
 assert.deepEqual(parts.images,[])
 assert.deepEqual(parts.warnings,[])
 assert.ok(batches>=2&&!busy)
 assert.deepEqual(labels,Array.from({length:8},(_,i)=>'PDF第'+(i+1)+'页'))
 assert.match(parts.text,/p8/)
 assert.ok(tones.every((t,i)=>i===0||t>tones[i-1]),JSON.stringify(tones))
 const online=await read('通知.pdf',pdf)
 assert.equal(online.images.length,6)
 assert.ok(online.warnings.length)
 assert.ok(online.images.reduce((n,x)=>n+Buffer.byteLength(x.data.split(',')[1],'base64'),0)<=5*MB)
 const png=bigPNG()
 assert.ok(png.length>7*MB&&png.length<16*MB)
 const local=await read('通知.png',png,{local:true})
 assert.equal(local.images.length,1,JSON.stringify(local.warnings))
 assert.deepEqual(local.warnings,[])
 await decode(local.images[0])
 const rejected=await read('通知.png',png)
 assert.equal(rejected.images.length,0)
 assert.ok(rejected.warnings.length)
 const long=createCanvas(820,5900),g=long.getContext('2d')
 g.fillStyle='white';g.fillRect(0,0,long.width,long.height)
 g.fillStyle='#c02525';g.fillRect(0,0,long.width,190)
 g.fillStyle='#2248b8';g.fillRect(0,long.height-190,long.width,190)
 const tiles=await read('长图.png',long.toBuffer('image/png'),{local:true})
 assert.ok(tiles.images.length>1,JSON.stringify(tiles.warnings))
 assert.deepEqual(tiles.warnings,[])
 tiles.images.forEach((im,i)=>assert.ok(im.label.includes('第'+(i+1)+'段'),im.label))
 for(const end of [false,true]){
  const img=await decode(end?tiles.images.at(-1):tiles.images[0])
  const ctx=createCanvas(1,1).getContext('2d')
  ctx.drawImage(img,10,end?img.height-10:10,1,1,0,0,1,1)
  const [r,,b]=ctx.getImageData(0,0,1,1).data
  assert.ok(end?b>r:r>b,'the first and last stripes must survive splitting')
 }
 const small=createCanvas(450,320),ctx=small.getContext('2d')
 ctx.fillStyle='#eee';ctx.fillRect(0,0,450,320)
 const jpg=small.toBuffer('image/jpeg',90)
 for(const options of [{local:true},undefined]){
  const out=await read('通知.jpg',jpg,options)
  assert.equal(out.images.length,1,JSON.stringify(out.warnings))
  assert.deepEqual(out.warnings,[])
 }
 console.log('PASS 8 scanned pages in ordered local batches, large original PNG, tall image edges, small JPEG and bounded online previews')
}
run().catch(e=>{console.error(e);process.exitCode=1})
