import {crc32} from './publication-utils.js';
import {numericArray,expandArrayMember} from './array-numeric.js';

const utf8=new TextDecoder('utf-8',{fatal:true});
const clean=x=>String(x).replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,120);
const invalid=()=>Error('NumPy 数组格式不完整，请检查 NPY 或 NPZ 文件。');

function readNpy(bytes,name,budget,arrays,notes){
  if(bytes.length<12||bytes[0]!==147||String.fromCharCode(...bytes.subarray(1,6))!=='NUMPY')throw invalid();
  const version=bytes[6],view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(![1,2,3].includes(version)||bytes[7]!==0)throw Error('仅支持 NPY 1.0 / 2.0 / 3.0 格式。');
  const base=version===1?10:12,size=version===1?view.getUint16(8,true):view.getUint32(8,true);
  if(size>65536||base+size>bytes.length||!size)throw invalid();
  const header=(version===3?utf8:new TextDecoder('iso-8859-1')).decode(bytes.subarray(base,base+size));
  const descr=header.match(/['"]descr['"]\s*:\s*['"]([<>=|]?)([a-zA-Z?]\d*)['"]/);
  const order=header.match(/['"]fortran_order['"]\s*:\s*(True|False)/);
  const shape=header.match(/['"]shape['"]\s*:\s*\(([\d,\s]*)\)/);
  if(!order||!shape)throw invalid();
  if(!descr||!/^(?:[ui][1248]|f[248]|b1|\?)$/.test(descr[2])){
    notes.push(name+' 为非实数或对象数组，已跳过，不读取 pickle。');return;
  }
  const dims=shape[1].split(',').map(v=>v.trim()).filter(Boolean).map(Number);
  if(dims.length===0||dims.length>3||dims.includes(0)){notes.push(name+' 为标量、空数组或高维数组，已跳过。');return;}
  const a=numericArray(bytes.subarray(base+size),descr[2]==='?'?'b1':descr[2],dims,descr[1]!=='>',order[1]==='True',budget);
  arrays.push({...a,name,group:'',labels:null});
}

export async function numpyArrays(bytes,filename,budget,arrays,notes){
  if(/\.npy$/i.test(filename)){
    readNpy(bytes,clean(filename.slice(0,-4))||'数据',budget,arrays,notes);return;
  }
  // Read the central directory even for ZIP writers using data descriptors
  // or a ZIP64 local-size placeholder. File names are display labels only.
  if(bytes.length<22)throw invalid();
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  let end=bytes.length-22;
  const limit=Math.max(0,end-65535);
  while(end>=limit&&(u32(end)!==0x06054b50||end+22+u16(end+20)!==bytes.length))end--;
  if(end<limit||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))throw invalid();
  const entries=u16(end+10);
  if(entries>512)throw Error('一个 NPZ 最多读取 512 个成员。');
  let p=u32(end+16);
  if(p+u32(end+12)!==end)throw invalid();
  for(let n=0;n<entries;n++){
    if(p+46>end||u32(p)!==0x02014b50)throw invalid();
    const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),packed=u32(p+20),size=u32(p+24);
    const len=u16(p+28),offset=u32(p+42);
    const next=p+46+len+u16(p+30)+u16(p+32);
    if(next>end||len>4096||offset+30>p||u32(offset)!==0x04034b50)throw invalid();
    const file=utf8.decode(bytes.subarray(p+46,p+46+len));p=next;
    if(!/\.npy$/i.test(file))continue;
    if(flags&1||![0,8].includes(method)||u16(offset+8)!==method)throw Error('仅支持未加密的存储或 Deflate 压缩 NPZ。');
    const start=offset+30+u16(offset+26)+u16(offset+28);
    if(start+packed>u32(end+16)||size>budget.bytes)throw invalid();
    let content=bytes.subarray(start,start+packed);
    if(method===8)content=await expandArrayMember(content,'deflate-raw',budget,size);
    else budget.bytes-=size;
    if(content.length!==size||crc32(content)!==crc)throw Error('NPZ 校验失败，文件可能不完整。');
    const name=clean(file.split(/[\\/]/).at(-1).slice(0,-4))||('数组'+(n+1));
    readNpy(content,name,budget,arrays,notes);
  }
  if(p!==end)throw invalid();
}
