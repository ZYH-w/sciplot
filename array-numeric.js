// Array files are read in memory. No expression evaluation, object
// deserialization, temporary paths, external references or disk extraction.
const limits={expanded:96*1024*1024,elements:10_000_000};
export function expansionBudget(){return {bytes:limits.expanded,elements:limits.elements,nodes:16000};}

export async function expandArrayMember(bytes,format,budget,expected=null){
  if(!globalThis.DecompressionStream)throw Error('当前运行环境不支持解压，请使用新版浏览器或桌面版。');
  if(expected!==null&&expected>budget.bytes)throw Error('数据解压后超过 96 MB，请先拆分文件。');
  let reader;
  try{
    const stream=new DecompressionStream(format);
    reader=new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const chunks=[];
    let size=0;
    while(true){
      const {value,done}=await reader.read();if(done)break;
      budget.bytes-=value.length;size+=value.length;
      if(budget.bytes<0||expected!==null&&size>expected)throw Error('数据解压长度超限。');
      chunks.push(value);
    }
    if(expected!==null&&size!==expected)throw Error('数组的解压长度与记录不符。');
    const full=new Uint8Array(size);
    let at=0;
    for(const c of chunks){full.set(c,at);at+=c.length;}
    return full;
  }catch(e){
    if(reader)try{await reader.cancel();}catch{}
    throw Error('压缩数组读取失败，请核对文件完整性和解压大小。'+(e.message.includes('长度')?e.message:''));
  }
}

const getters={b1:'getUint8',u1:'getUint8',i1:'getInt8',i2:'getInt16',u2:'getUint16',i4:'getInt32',u4:'getUint32',
  u8:'getBigUint64',i8:'getBigInt64',f2:'getUint16',f4:'getFloat32',f8:'getFloat64'};
function half(bits){
  const sign=bits&0x8000?-1:1,exp=(bits>>10)&31,frac=bits&1023;
  if(exp===31)return NaN;
  return sign*(exp?2**(exp-15)*(1+frac/1024):2**(-24)*frac);
}

// A lazy view lets a workbook containing many matrices materialize one
// selected table at a time. Read offsets follow the original array order.
export function numericArray(bytes,kind,dims,little,fortran,budget){
  const size=Number(kind[1]),getter=getters[kind];
  if(!getter||!Object.hasOwn(getters,kind))throw Error('只支持实数、整数和逻辑数组。');
  const count=dims.reduce((n,d)=>n*d,1);
  if(!Number.isSafeInteger(count)||dims.some(d=>!Number.isSafeInteger(d)||d<0)||count*size!==bytes.length)throw Error('数组形状和数据区长度不一致。');
  if((budget.elements-=count)<0)throw Error('数组总计超过 1000 万个元素，请先拆分。');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const doubleInt=kind==='i8'||kind==='u8';
  function read(index){
    let v=view[getter](index*size,little);
    if(doubleInt){
      v=Number(v);
      if(!Number.isSafeInteger(v))throw Error('数组含超过安全整数范围的 64 位数值，请减去时间原点或另存为小数。');
    }
    if(kind==='f2')v=half(v);
    return Number.isFinite(v)?v:null;
  }
  if(dims.length===1||dims.length===2&&dims.includes(1)){
    return {rows:count,cols:1,slices:1,at:(k,r,c)=>read(r)};
  }
  if(![2,3].includes(dims.length))return null;
  const [slices,height,width]=dims.length===3?dims:[1,...dims];
  const transpose=width>100&&height<=100&&dims.length===2;
  return {rows:transpose?width:height,cols:transpose?height:width,slices,transpose,tensor:dims.length===3,
    at(k,r,c){
      if(transpose)[r,c]=[c,r];
      return read(fortran?k+slices*(r+height*c):(k*height+r)*width+c);
    }};
}
