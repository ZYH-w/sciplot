import {expansionBudget} from './array-numeric.js';
import {numpyArrays} from './numpy-import.js';
import {matlabArrays} from './mat-import.js';

const cache=new WeakMap();
export function isArrayFile(file){return /\.(npy|npz|mat)$/i.test(file?.name||'');}
const clockKey=name=>/^(?:t|time|times|timestamp|[a-z]+_time|时间|时刻|时间戳)(?:[\s_]*(?:s|秒|\(s\)))?$/i.test(name);
const indexKey=name=>/^x$/i.test(name);
const unique=(names,value)=>{
  const base=(value||'数据').slice(0,110);
  let name=base,k=1;while(names.has(name))name=base+' ('+(++k)+')';
  return name;
};
function groupArrays(arrays,notes){
  const groups=new Map(),sheets=new Map();
  for(const a of arrays){
    if(a.rows<2||a.rows>50000||a.cols<1||a.cols>100||a.slices>256){
      notes.push(a.name+' 超出单表 2–50,000 行、100 列或 256 个样本的范围，已跳过。');continue;
    }
    const key=JSON.stringify([a.group,a.rows,a.slices,a.labels?a.name:null]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(a);
  }
  for(const values of groups.values()){
    const first=values[0];
    const variables=values.map(a=>a.name);
    const name=first.labels?[first.group,first.name!==first.group?first.name:''].filter(Boolean).join(' · '):
      (first.group?first.group+' · ':'')+variables.slice(0,3).join(' + ')+(values.length>3?' 等 '+values.length+' 组':'');
    const candidates=first.tensor?arrays.filter(a=>!a.tensor&&a.group===first.group&&a.rows===first.rows&&a.cols===1&&clockKey(a.name)):[];
    const time=values.find(a=>a.cols===1&&clockKey(a.name))||values.find(a=>a.cols===1&&indexKey(a.name))||(candidates.length===1?candidates[0]:null);
    const sharedTime=time&&!values.includes(time);
    const parts=time?[time,...values.filter(a=>a!==time)]:values;
    const width=parts.reduce((n,a)=>n+a.cols,0);
    const extra=width===1||(!time&&values.some(a=>a.tensor));
    if(width+Number(extra)>100){notes.push(name+' 合并后超过 100 列，请先拆分。');continue;}
    const columns=new Set();
    if(extra)columns.add('采样序号');
    for(const a of parts)for(let j=0;j<a.cols;j++){
      const label=a.labels?.[j]||a.name+(a.cols>1?'['+(j+1)+']':'');
      columns.add(unique(columns,label));
    }
    for(let k=0;k<first.slices;k++){
      if(sheets.size>=256)throw Error('最多展开 256 张数据表，请拆分文件。');
      const label=(first.slices>1?'样本 '+(k+1)+'/'+first.slices+' · ':'')+name;
      const title=unique(sheets,label);
      sheets.set(title,{parts,extra,sharedTime,columns:[...columns],k,rows:first.rows,source:first.source});
    }
  }
  if(!sheets.size)throw Error('没有可用的二维数值数据。'+(notes[0]||'支持实数向量、矩阵或按第一维分样本的三维数组。'));
  return sheets;
}
async function load(file){
  if(!file||!isArrayFile(file)||typeof file.arrayBuffer!=='function')throw Error('请选择 MAT、NPY 或 NPZ 文件。');
  if(file.size>25*1024*1024)throw Error('文件超过 25 MB，请拆分后导入。');
  if(cache.has(file))return cache.get(file);
  const pending=(async()=>{
    const bytes=new Uint8Array(await file.arrayBuffer()),budget=expansionBudget(),arrays=[],notes=[];
    if(/\.mat$/i.test(file.name))await matlabArrays(bytes,budget,arrays,notes);
    else await numpyArrays(bytes,file.name,budget,arrays,notes);
    const parts=groupArrays(arrays,notes);
    return {parts,sheets:[...parts.keys()],notes:notes.slice(0,3)};
  })();
  cache.set(file,pending);pending.catch(()=>cache.delete(file));return pending;
}
export async function inspectArrays(file){
  const {sheets,parts}=await load(file);
  return {name:file.name,sheets:sheets.slice(),sheetName:sheets[0],tableKeys:sheets.map(t=>parts.get(t).parts[0].group)};
}
export async function parseArrays(file,options={}){
  const {sheets,parts,notes}=await load(file);
  const sheetName=options.sheetName||sheets[0],table=parts.get(sheetName);
  if(!table)throw Error('未找到所选数组或样本。');
  const {columns,rows:count,extra,k}=table;
  const warnings=notes.slice();
  if(table.sharedTime)warnings.push('各样本共用文件中的同长度时间向量，请核对时间单位。');
  if(table.parts.some(a=>a.omitted))warnings.push('混合元胞表只载入数值列，已跳过文字或对象列。');
  if(table.parts.some(a=>a.transpose))warnings.push('宽矩阵已转置，以较长的维度为采样方向。');
  if(table.parts.some(a=>a.tensor))warnings.push('三维数组按第一维分样本，后两维对应行和列。');
  if(table.parts.length>1)warnings.push('等长数组已按行合并，请核对采样顺序、时间列和单位。');
  if(extra)warnings.push('已添加从 1 开始的采样序号。请按实际采样率设置时间单位。');
  let missing=0;
  const rows=Array.from({length:count},(_,i)=>{
    const row=extra?[i+1]:[];
    for(const a of table.parts)for(let j=0;j<a.cols;j++){
      const n=a.at(a.slices===1?0:k,i,j);if(n===null)missing++;
      row.push(n);
    }
    return row;
  });
  if(missing)warnings.push(missing.toLocaleString()+' 个非有限值已作为空缺保留。');
  const name=table.source||[file.name,sheetName].join(' · ').slice(0,240);
  return {dataset:{name,...(/^\d+_模拟_/.test(file.name)?{synthetic:true}:{}),...(table.source?{tableKey:table.parts[0].group.slice(0,180)}:{}),columns:columns.slice(),rows},warnings,sheets:sheets.slice(),sheetName};
}
