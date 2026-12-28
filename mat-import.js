import {numericArray,expandArrayMember} from './array-numeric.js';

// MATLAB Level 5 tag reader. No execution of MATLAB functions or opaque
// objects. Numeric payloads are retained as views in column-major order.
const kindByType={1:'i1',2:'u1',3:'i2',4:'u2',5:'i4',6:'u4',7:'f4',9:'f8',12:'i8',13:'u8'};
const clean=x=>String(x??'').replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,120);
const invalid=()=>Error('MAT 数据区长度或结构不正确，请检查文件或另存为 MATLAB v7。');
const dv=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const decode=(bytes,enc='utf-8')=>new TextDecoder(enc).decode(bytes);
function elements(bytes,le,at=0){
  const view=dv(bytes);
  return {
    has(){return at<bytes.length;},
    next(){
      if(at+8>bytes.length)throw invalid();
      let type=view.getUint32(at,le),len,base;
      if(type>65535){
        len=type>>>16;type=type&65535;
        if(len>4)throw invalid();
        base=at+4;at+=8;
      }else{
        len=view.getUint32(at+4,le);
        base=at+8;
        at=base+(type===15?len:Math.ceil(len/8)*8);
      }
      if(type===0||base+len>bytes.length||at>bytes.length)throw invalid();
      return {type,bytes:bytes.subarray(base,base+len)};
    }
  };
}
function textValue(block,le){
  const {type,bytes}=block;
  if(bytes.length>65536)return '';
  if([3,4,17].includes(type))return clean(decode(bytes,le?'utf-16le':'utf-16be'));
  if([5,6,18].includes(type)){
    const view=dv(bytes);let out='';
    for(let i=0;i+4<=bytes.length&&i<480;i+=4){
      const cp=view.getUint32(i,le);if(cp<=0x10ffff)out+=String.fromCodePoint(cp);
    }
    return clean(out);
  }
  return clean(decode(bytes));
}
function matrix(element,le,budget,notes,depth=0){
  if(element.type!==14||depth>14||--budget.nodes<0)throw invalid();
  if(!element.bytes.length)return {};
  const fields=elements(element.bytes,le),flags=fields.next(),size=fields.next(),key=fields.next();
  if(flags.bytes.length<8||size.bytes.length%4||size.bytes.length>128)throw invalid();
  const mask=dv(flags.bytes).getUint32(0,le),cls=mask&255;
  const shape=Array.from({length:size.bytes.length/4},(_,i)=>dv(size.bytes).getInt32(i*4,le));
  const count=shape.reduce((a,b)=>a*b,1),name=clean(decode(key.bytes));
  if(!Number.isSafeInteger(count)||shape.some(x=>x<0))throw invalid();
  if(!count)return {name};
  if((mask&2048)||![1,2,4,6,7,8,9,10,11,12,13,14,15].includes(cls)){
    notes.push((name||'子项')+' 为复数、稀疏矩阵或不支持的对象，已跳过。');return {name};
  }
  const child=()=>matrix(fields.next(),le,budget,notes,depth+1);
  if(cls===4)return {name,text:textValue(fields.next(),le)};
  if(cls===1){
    if(count>2048){notes.push('较大的 MATLAB 元胞数组已跳过。');return {name};}
    return {name,shape,children:Array.from({length:count},child)};
  }
  if(cls===2){
    const width=fields.next(),names=fields.next().bytes;
    if(width.bytes.length!==4)throw invalid();
    const n=dv(width.bytes).getInt32(0,le);
    if(n<=0||n>512||names.length%n)throw invalid();
    const length=names.length/n;
    if(count>128||length>512||count*length>budget.nodes){notes.push('较大的 MATLAB 结构数组已跳过。');return {name};}
    const labels=Array.from({length},(_,i)=>clean(decode(names.subarray(i*n,(i+1)*n)).split('\0')[0]));
    const items=Array.from({length:count},()=>({fields:new Map(labels.map(label=>[label,child()]))}));
    return count===1?{name,...items[0]}:{name,children:items};
  }
  const real=fields.next(),kind=kindByType[real.type];
  if(!kind)throw invalid();
  if(shape.length>3)return {name};
  if(count===1)return {name,scalar:numericArray(real.bytes,kind,[1],le,true,budget).at(0,0,0)};
  return {name,array:numericArray(real.bytes,kind,shape,le,true,budget)};
}
function collect(node,path,arrays){
  if(node.array){
    const parts=path.split('.');
    arrays.push({...node.array,name:parts.pop()||'数据',group:parts.join('.')});
  }else if(node.fields){
    const get=k=>node.fields.get(k),cells=get('values');
    let values=cells?.array,columns=get('columns')?.children?.map(c=>c.text);
    if(!values&&cells?.children&&cells.shape?.length===2&&columns?.length===cells.shape[1]){
      const rows=cells.shape[0],indexes=columns.map((_,i)=>i).filter(i=>{
        const group=cells.children.slice(i*rows,(i+1)*rows);
        return group.some(v=>Number.isFinite(v.scalar))&&group.every(v=>v.scalar!==undefined||!v.array&&!v.children&&!v.fields&&!v.text);
      });
      const omitted=columns.length-indexes.length;
      if(indexes.length){
        columns=indexes.map(i=>columns[i]);
        values={rows,cols:indexes.length,slices:1,omitted,at:(_,r,c)=>cells.children[rows*indexes[c]+r].scalar??null};
      }
    }
    const labeled=values&&columns?.length===values.cols&&columns.every(Boolean);
    if(labeled){
      const title=get('label')?.text||'';
      const csv=(get('csvFile')?.text||'').split(/[\\/]/).at(-1);
      const source=/^[^\\/:*?"<>|]+\.csv$/i.test(csv)?csv:'';
      arrays.push({...values,group:path,name:title||path,labels:columns,source});
    }
    for(const [k,v] of node.fields){
      if(labeled&&['values','columns'].includes(k))continue;
      if(v.fields||v.children||v.array)collect(v,path+'.'+k,arrays);
    }
  }else if(node.children){
    node.children.forEach((v,i)=>{if(v.fields||v.children||v.array)collect(v,path+'['+(i+1)+']',arrays);});
  }
}

export async function matlabArrays(bytes,budget,arrays,notes){
  const version=decode(bytes.subarray(0,100));
  if(version.includes('MATLAB 7.3')||bytes[0]===137&&decode(bytes.subarray(1,4))==='HDF')throw Error('MATLAB v7.3 / HDF5 暂不支持。请用 save 的 -v7 选项另存。');
  if(bytes.length<128||!['IM','MI'].includes(decode(bytes.subarray(126,128))))throw Error('请选择 MATLAB Level 5 格式的 MAT 文件（v6、v7 或 v7.2）。');
  const le=bytes[126]===73,blocks=elements(bytes,le,128);
  while(blocks.has()){
    let item=blocks.next();
    if(item.type===15){
      const unpacked=await expandArrayMember(item.bytes,'deflate',budget);
      const nested=elements(unpacked,le);
      item=nested.next();if(nested.has())throw invalid();
    }
    const obj=matrix(item,le,budget,notes);
    collect(obj,obj.name||'变量'+(arrays.length+1),arrays);
    if(arrays.length>1024)throw Error('MAT 文件中的数值数组过多，请先分组保存。');
  }
}
