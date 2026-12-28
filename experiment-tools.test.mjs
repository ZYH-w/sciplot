import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDelimited,parseMatrix,validateProject,compareTimeOrigins} from './data-core.js';
import {alignExperiments,comparisonProject} from './alignment-core.js';
import {processColumn} from './data-processing.js';
import {designSOS,designFIR,filterSections} from './signal-filters.js';
import {recordStep,replaySteps,validateSteps} from './pipeline.js';
import {renderPlot} from './plot-engine.js';
const data=(rows,columns=['t','y'])=>({name:'signal',columns,rows});
const channel=(rows,name,offset=0)=>({dataset:data(rows),name,offset});
const near=(a,b,tol=1e-10)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,`${a} vs ${b}`);
const sample=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const filtered=(arr,params={})=>filterSections(arr,[[0,arr.length]],{sampleRate:200,cutoff:25,method:'butterworth',...params}).result;
const signal=(f,n=1600)=>sample(n,i=>Math.sin(2*Math.PI*f*i/200));
const rms=v=>Math.hypot(...v)/Math.sqrt(v.length);
const result=(ds,cfg)=>processColumn(ds,cfg).dataset.rows.map(row=>row.at(-1));

test('instrument preamble and units are recognized, including a midnight wrap and blank split',()=>{
  const raw='instrument ABC\nsample run\nclock,angle,force\ns,°,N\n23:59:59.995,0,1\n00:00:00.005,1,2\n\n00:00:00.015,2,3';
  const {dataset,warnings}=parseDelimited(raw);
  assert.deepEqual(dataset.columns,['相对时间 (s)','angle (°)','force (N)']);
  assert.deepEqual(dataset.rows,[[0,0,1],[.01,1,2],[null,null,null],[.02,2,3]]);
  assert.ok(warnings.some(s=>s.includes('午夜')));assert.ok(warnings.some(s=>s.includes('2 条')));
  assert.equal(parseDelimited(raw,'log',{preserveGaps:false,skipRows:2}).dataset.rows.length,3);
  assert.throws(()=>parseDelimited(raw,'log',{skipRows:-1}),/行数/);
});

test('preserves absolute time origin, suggests signed offset across dates and restores projects',()=>{
 const a=parseDelimited('clock,X\n2025-12-31 23:59:59.900,0\n2026-01-01 00:00:00.000,1\n2026-01-01 00:00:00.100,2\n2026-01-01 00:00:00.200,3','A').dataset;
 const b=parseDelimited('clock,Y\n2026-01-01 00:00:00.000,1\n2026-01-01 00:00:00.100,2\n2026-01-01 00:00:00.200,3','B').dataset;
 assert.equal(a.timeOrigin,'2025-12-31 23:59:59.900');
 const offset=compareTimeOrigins(a.timeOrigin,b.timeOrigin).offset;
 assert.equal(offset,.1);assert.equal(compareTimeOrigins(b.timeOrigin,a.timeOrigin).offset,-.1);
 const raw=alignExperiments({dataset:a},[{dataset:b}],{mode:'exact'});
 const sync=alignExperiments({dataset:a},[{dataset:b,offset}],{mode:'exact'});
 assert.equal(raw.reports[0].rmse,1);assert.equal(sync.reports[0].rmse,0);
 assert.equal(sync.reports[0].exact,3);
 const p=validateProject(JSON.parse(JSON.stringify(comparisonProject(sync))));
 assert.equal(p.dataset.timeOrigin,a.timeOrigin);
 p.dataset.timeOrigin='<span>injected</span>';
 assert.equal(validateProject(p).dataset.timeOrigin,undefined);
});
test('clock-only comparisons offer nearest-day shift but reject ambiguous timelines',()=>{
 assert.equal(compareTimeOrigins('23:59:59.95','00:00:00.050').offset,.1);
 assert.equal(compareTimeOrigins('00:00:00.050','23:59:59.95').offset,-.1);
 assert.equal(compareTimeOrigins('12:00:00','00:00:00').offset,null);
 assert.equal(compareTimeOrigins('12:00:00','2024-05-06 00:00:00').offset,null);
 assert.equal(compareTimeOrigins('2025-06-02T00:00:00Z','2025-06-02T00:00:00').offset,null);
 assert.equal(compareTimeOrigins('2025-02-30 00:00:00','00:00:00'),null);
 assert.throws(()=>parseDelimited('T,a\n2025-01-05 00:00:00Z,1\n2025-01-05 00:00:01,2'),/时区/);
});
test('elapsed calendar timestamps, headerless clock samples and invalid dates',()=>{
 const a=parseDelimited('2024-02-28 23:59:59.750 1\n2024-02-29 00:00:00.125 2\n2024-03-01 00:00:00.125 3');
 assert.equal(a.dataset.columns[0],'相对时间 (s)');assert.deepEqual(a.dataset.rows,[[0,1],[.375,2],[86400.375,3]]);
 const b=parseDelimited('12:00:01,7\n12:00:02,6','log',{headerMode:'no'});
 assert.deepEqual(b.dataset.rows,[[0,7],[1,6]]);
 assert.throws(()=>parseDelimited('2025-02-29 12:00:00,1\nbad,2','sample',{timeMode:'elapsed'}),/时间/);
 assert.throws(()=>parseDelimited('12:00:00,1\n2025-03-02 12:00:00,2'),/混用/);
 const ds=parseMatrix([['t','reading'],['2026-01-01T00:00:00Z',1],['?',2],['2026-01-01T00:00:01Z',3]],'ds',{timeMode:'elapsed'}).dataset;
 assert.deepEqual(ds.rows,[[0,1],[null,2],[1,3]]);
});
test('partial headers and comma decimal scientific notation remain unambiguous',()=>{
 assert.deepEqual(parseDelimited(',pressure\n1,2\n2,3').dataset.columns,['X','pressure']);
 assert.deepEqual(parseDelimited('clock,\n1,2\n2,3').dataset.columns,['clock','Y1']);
 assert.deepEqual(parseDelimited('t;P\n0,0;-1,25e-1\n0,1;3,5','data',{decimal:','}).dataset.rows,[[0,-.125],[.1,3.5]]);
});
test('smoothing never mixes fully separated experiments',()=>{
 const ds=data([[0,5],[1,5],[2,5],[null,null],[5,1000],[6,1000],[7,1000]]);
 for(const method of ['moving-average','gaussian-filter','median-filter','savitzky-golay','rolling-rms']){
   const ys=result(ds,{method,window:7});assert.equal(ys[3],null);
   near(ys[2],5);near(ys[4],1000);
 }
});
test('common time grid supports all alignment modes and never extrapolates',()=>{
 const r=channel(sample(6,i=>[i,i]),'measured'),m=channel([[0,2],[2,8],[3,10]],'estimate',1);
 for(const [mode,expected] of Object.entries({linear:[null,2,5,8,10,null],nearest:[null,2,2,8,10,null],previous:[null,2,2,8,10,null],exact:[null,2,null,8,10,null]})){
  const result=alignExperiments(r,[m],{mode});
  assert.deepEqual(result.dataset.rows.map(v=>v[2]),expected);
  assert.equal(result.reports[0].exact,3);
  assert.equal(result.reports[0].estimated,mode==='exact'?0:1);
 }
 const out=alignExperiments(r,[m],{from:1,to:3,maxGap:1});
 assert.deepEqual(out.dataset.rows,[[1,1,2,1,1],[2,2,null,null,null],[3,3,8,5,5]]);
 const stats=out.reports[0];assert.equal(stats.count,2);near(stats.bias,3);near(stats.mae,3);near(stats.rmse,Math.sqrt(13));near(stats.pearson,1);near(stats.r2,-12);
});
test('common paired and per-model masks give explicit residual populations',()=>{
 const r=channel([[0,0],[1,1],[2,2],[3,3]],'Truth');
 const models=[channel([[0,0],[1,1],[2,2]],'prediction'),channel([[1,2],[2,3],[3,4]],'prediction')];
 const shared=alignExperiments(r,models),ind=alignExperiments(r,models,{common:false});
 assert.equal(shared.shared,2);assert.equal(ind.shared,2);
 assert.deepEqual(shared.reports.map(v=>v.count),[2,2]);assert.deepEqual(ind.reports.map(v=>v.count),[3,3]);
 assert.equal(shared.dataset.rows[0][2],0);assert.equal(shared.dataset.rows[0][3],null);
 assert.equal(ind.dataset.rows[0][3],0);
 assert.equal(new Set(ind.dataset.columns).size,ind.dataset.columns.length);
 for(const mode of ['stacked','signals','residuals','absolute']){
   const p=comparisonProject(shared,mode);
   assert.equal(p.paper.layers.length,mode==='stacked'?2:1);
   assert.deepEqual(validateProject(p),p);
   assert.doesNotMatch(renderPlot(p),/NaN|Infinity|undefined/);
 }
});
test('alignment rejects interpolation across missing cells, missing rows and long pauses',()=>{
 const r=channel(sample(21,i=>[i,i]));
 const m=channel([[0,0],[1,1],[2,2],[null,null],[4,4],[5,null],[7,7],[8,8],[19,19],[20,20]]);
 const rows=alignExperiments(r,[m]).dataset.rows;
 for(const i of [3,5,6,9,10,13,18])assert.equal(rows[i][2],null);
 assert.equal(rows[19][2],19);
 assert.throws(()=>alignExperiments(r,[channel([[0,1],[0,2]])]),/递增/);
 assert.throws(()=>alignExperiments(r,[channel([[50,1],[51,2]])]),/共同/);
 assert.throws(()=>alignExperiments(r,[m],{maxGap:0}),/大于/);
});
test('decimal timestamp comparisons tolerate rounding while strict spacing remains enforced',()=>{
 const r=channel([[.1,1],[.2,2],[.3,3]]),m=channel([[0,1],[.1,2],[.2,3]],'test',.1);
 assert.equal(alignExperiments(r,[m],{mode:'exact'}).reports[0].exact,3);
});
test('Butterworth SOS preserves DC, unity steady state and single/dual pass gains',()=>{
 for(const order of [2,4,6,8])for(const filterType of ['lowpass','highpass'])for(const phase of ['causal','zero']){
   const params={order,filterType,phase};
   const dc=filtered(Array(250).fill(31),params);
   dc.forEach(v=>near(v,filterType==='lowpass'?31:0,1e-9));
   const y=filtered(signal(25),params).slice(400,1200);
   near(rms(y)*Math.SQRT2,phase==='zero'?.5:Math.SQRT1_2,1e-8);
 }
});
test('notch removes a power-line component without erasing a slow signal',()=>{
 const opts={method:'notch',cutoff:50,quality:24,phase:'zero'};
 assert.ok(rms(filtered(signal(50),opts).slice(400,1200))<1e-5);
 assert.ok(rms(filtered(signal(2),opts).slice(400,1200))>.7);
 assert.throws(()=>designSOS({...opts,quality:0,sampleRate:200}),/必须/);
});
test('all FIR windows and pass types are symmetric with working pass and stop bands',()=>{
 for(const taper of ['hann','hamming','blackman'])for(const firType of ['lowpass','highpass','bandpass','bandstop']){
  const config={method:'fir',sampleRate:200,cutoff:20,cutoffHigh:50,firType,taper,taps:101};
  const k=designFIR(config);
  assert.equal(k.length,101);k.forEach((v,i)=>near(v,k.at(-i-1)));
  const [pass,stop]=({lowpass:[5,80],highpass:[80,5],bandpass:[35,5],bandstop:[5,35]})[firType];
  near(rms(filtered(signal(pass),config).slice(100,-100))*Math.SQRT2,1,.003);
  assert.ok(rms(filtered(signal(stop),config).slice(100,-100))<.002);
 }
 assert.throws(()=>designFIR({taps:44}),Error);
 assert.throws(()=>designFIR({firType:'bandstop',cutoff:10,cutoffHigh:9}),Error);
 assert.throws(()=>filtered([1,2,3],{phase:'zero'}),/至少/);
});
test('Hampel and rolling RMS respect gaps, detrend removes a linear ramp per run',()=>{
 const ds=data([[0,2],[1,2],[2,100],[3,2],[4,2],[5,null],[6,9],[7,12]]);
 assert.deepEqual(result(ds,{method:'hampel',window:5}),[2,2,2,2,2,null,9,12]);
 const y=result(ds,{method:'rolling-rms',window:5});near(y[6],Math.sqrt(112.5));assert.equal(y[5],null);
 assert.deepEqual(result(data([[0,2],[1,4],[2,6],[3,null],[4,10],[5,8]]),{method:'detrend'}),[0,0,0,null,0,0]);
});
test('batch operations are by source name and stop on missing, ambiguous or incompatible inputs',()=>{
 const input=data(sample(60,i=>[i/200,i,2*i]),['time','A','B']);
 const steps=[],options=[{method:'column-math',column:1,operator:'subtract',otherColumn:2,name:'error'},
   {method:'butterworth',column:3,sampleRate:200,cutoff:15,order:4,phase:'zero',name:'adjusted'}];
 let working=input;
 for(const config of options){
   const out=processColumn(working,config);
   steps.push(recordStep(working,config,out));working=out.dataset;
 }
 assert.deepEqual(validateSteps(JSON.parse(JSON.stringify(steps))),steps);
 const reorder=data(input.rows.map(([x,a,b])=>[b,a,x]),['B','A','time']);
 const out=replaySteps(reorder,steps);assert.deepEqual(out.rows.map(a=>a.slice(3)),working.rows.map(a=>a.slice(3)));
 assert.throws(()=>replaySteps(working,steps),/同名/);
 assert.throws(()=>replaySteps({...reorder,columns:['B','B','time']},steps),/缺少|重复/);
 assert.throws(()=>replaySteps({...reorder,columns:['B','B','A']},steps),/缺少/);
 assert.throws(()=>replaySteps({...input,rows:input.rows.map(([x,a,b])=>[x*2,a,b])},steps),/采样间隔/);
 assert.throws(()=>validateSteps([{method:'__proto__'}]),/方法/);
});
