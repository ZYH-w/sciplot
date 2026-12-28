import test from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {readFile} from 'node:fs/promises';
import {inspectSpreadsheet,parseSpreadsheet} from './excel-import.js';
import {parseArrays} from './array-import.js';
import {readTables} from './batch-ui.js';
import {createZip} from './batch-core.js';
import {matchFigures} from './paper-templates.js';

const example=async name=>new File([await readFile(new URL('./examples/'+name,import.meta.url))],name);
function npy(descr,shape,bytes,fortran=false,version=1){
  const header=`{'descr': '${descr}', 'fortran_order': ${fortran?'True':'False'}, 'shape': (${shape.join(', ')},), }`;
  const count=version===1?10:12;
  const h=Buffer.from(header.padEnd(Math.ceil((header.length+count+1)/64)*64-count-1)+'\n');
  const base=Buffer.alloc(count);base[0]=147;base.write('NUMPY',1);base[6]=version;
  if(version===1)base.writeUInt16LE(h.length,8);else base.writeUInt32LE(h.length,8);
  return Buffer.concat([base,h,Buffer.from(bytes)]);
}
function arrayFile(...args){return new File([npy(...args)],'test.npy');}
test('MAT Level 5 compressed nested structures retain labels, shape and missing coordinates',async()=>{
  const f=await example('10_模拟_工作表.mat');
  const {sheets}=await inspectSpreadsheet(f);
  assert.deepEqual(sheets,['trial.run01 · 正弦响应','trial.run02 · 余弦响应']);
  const p=await parseSpreadsheet(f);
  assert.deepEqual(p.dataset.columns,['时间 (s)','实测 (V)','模型 (V)']);
  assert.deepEqual(p.dataset.rows[0],[0,0,0]);
  assert.equal(p.dataset.rows[17][1],null);
  assert.equal(p.dataset.synthetic,true);
  assert.equal(p.dataset.rows.length,51);
  const second=await parseSpreadsheet(f,{sheetName:sheets[1]});
  assert.deepEqual(second.dataset.rows[0],[0,1]);
  assert.equal((await readTables(f,true)).length,2);
});
test('NPZ compressed samples split tensors and use a shared time vector without mixing trials',async()=>{
  const f=await example('09_模拟_多通道.npz'),{sheets}=await inspectSpreadsheet(f);
  assert.equal(sheets.length,4);
  for(let i=0;i<3;i++){
    const {dataset,warnings}=await parseArrays(f,{sheetName:sheets[i]});
    assert.deepEqual(dataset.columns,['time','model[1]','model[2]','observed[1]','observed[2]']);
    assert.equal(dataset.rows[50][0],5);
    assert.equal(dataset.rows[1][3],.29552021*(i+1));
    assert.equal(dataset.rows[1][1],dataset.rows[1][3]+.05);
    assert.ok(warnings.some(s=>s.includes('共用')));
  }
  const plain=(await parseArrays(f,{sheetName:sheets[3]})).dataset;
  assert.deepEqual(plain.columns,['time','response']);
  assert.equal((await readTables(f,false)).length,1);
});
test('NPY versions, big-endian data and Fortran indexing are respected',async()=>{
  const bytes=Buffer.alloc(12);[1,2,3,8,9,10].forEach((v,i)=>bytes.writeInt16BE(v,i*2));
  for(const major of [1,2,3]){
    const {dataset}=await parseArrays(arrayFile('>i2',[3,2],bytes,true,major));
    assert.deepEqual(dataset.rows,[[1,8],[2,9],[3,10]]);
  }
  const data=new Float32Array([1,2,3,4,5,6,7,8]);
  const f=arrayFile('<f4',[2,2,2],data.buffer,true),{sheets}=await inspectSpreadsheet(f);
  const p=await parseArrays(f,{sheetName:sheets[1]});
  assert.deepEqual(p.dataset.rows,[[1,2,6],[2,4,8]]);
});
test('half floats preserve finite values, NaNs are gaps and row vectors get an index',async()=>{
  const {dataset}=await parseArrays(arrayFile('<f2',[1,4],new Uint16Array([0x3c00,0xc000,0x7e00,0x0001]).buffer));
  assert.deepEqual(dataset.rows,[[1,1],[2,-2],[3,null],[4,2**-24]]);
});
test('stored NPZ detects corrupt payloads without unpacking any files',async()=>{
  const bytes=await createZip([{name:'time.npy',data:npy('|u1',[2],[0,1])},{name:'测量.npy',data:npy('|u1',[2],[10,20])}]).arrayBuffer();
  const good=await parseArrays(new File([bytes],'a.npz'));
  assert.deepEqual(good.dataset.rows,[[0,10],[1,20]]);
  new Uint8Array(bytes)[68]^=1;
  await assert.rejects(parseArrays(new File([bytes],'a.npz')),/校验/);
});
test('unsupported object, complex, high-precision integer, truncated and v7.3 inputs fail clearly',async()=>{
  await assert.rejects(parseArrays(arrayFile('|O',[2],[0,1])),/pickle/);
  await assert.rejects(parseArrays(arrayFile('<c8',[2],new Uint8Array(16))),/非实数/);
  await assert.rejects(parseArrays(arrayFile('<u8',[2],new BigUint64Array([1n,2n**55n]).buffer)),/安全整数/);
  await assert.rejects(parseArrays(arrayFile('<f8',[4],[0,1])),/长度/);
  await assert.rejects(parseArrays(new File(['MATLAB 7.3 MAT-file'],'a.mat')),/HDF5/);
  await assert.rejects(parseArrays(new File(['unknown'],'a.mat')),/Level 5/);
});
test('a workbook identifier disambiguates two templates with identical labels and basenames',()=>{
  const dataset={columns:['t','measurement'],name:'trace.csv',tableKey:'trialB.channel'};
  const catalog=['trialA','trialB'].map(k=>({tableKey:k+'.channel',columns:dataset.columns,filename:'trace.csv',axes:{xLabel:'t'},series:[{yColumn:1}]}));
  assert.deepEqual(matchFigures(dataset,catalog),[catalog[1]]);
});
