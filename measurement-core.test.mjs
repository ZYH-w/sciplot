import test from 'node:test';
import assert from 'node:assert/strict';
import {measureSeries,extentFor,findExtrema,stepResponse,rangeProject} from './measurement-core.js';
import {validateProject} from './data-core.js';
const ds=rows=>({name:'test',columns:['t','s'],rows});
const curve={id:'measured',xColumn:0,yColumn:1,name:'response'};
const trace=ys=>measureSeries(ds(ys.map((y,x)=>[x,y])),curve,0,ys.length-1);
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-12,`${a} vs ${b}`);
test('sample statistics use inclusive endpoints, trapezoids never cross blank rows, and tied extrema use first time',()=>{
 const d=ds([[0,999],[1,1],[2,3],[4,3],[null,null],[6,0],[8,6],[9,null],[10,6],[11,-999]]);
 const m=measureSeries(d,curve,1,10);
 assert.equal(m.count,6);assert.equal(m.segments,3);assert.equal(m.missing,1);
 assert.equal(m.minPoint.x,6);assert.equal(m.maxPoint.x,8);assert.equal(m.maxPoint.row,7);
 assert.equal(m.peakToPeak,6);near(m.mean,19/6);near(m.rms,Math.sqrt(91/6));
 near(m.area,14);near(m.duration,5);
 assert.deepEqual(extentFor(d,curve),{from:0,to:11});
 assert.equal(measureSeries(d,curve,2.9,3.1).count,0);
 assert.throws(()=>measureSeries(d,curve,4,2),/边界/);
});
test('integrals are unavailable where X is unordered',()=>{
 const m=measureSeries(ds([[1,4],[2,-2],[1,2]]),curve,0,5);
 assert.equal(m.count,3);assert.equal(m.area,null);assert.equal(m.duration,null);
 assert.throws(()=>findExtrema(m,{distance:2}),/递增/);
});
test('peak prominence, threshold, plateaus and minimum X distance',()=>{
 const m=trace([0,8,7,8,2,3,3,1,6,0,2]);
 const peaks=findExtrema(m);
 assert.deepEqual(peaks.map(p=>[p.x,p.prominence]),[[1,8],[3,8],[5,1],[8,5]]);
 assert.deepEqual(findExtrema(m,{prominence:2,distance:3}).map(p=>p.x),[1,8]);
 assert.deepEqual(findExtrema(m,{threshold:7}).map(p=>p.x),[1,3]);
 assert.deepEqual(findExtrema(m,{kind:'min',threshold:1}).map(p=>p.x),[7,9]);
 assert.deepEqual(findExtrema(trace([0,3,null,2,4,1,null,8,7])).map(p=>p.x),[4]);
 assert.throws(()=>findExtrema(m,{prominence:-1}),/非负/);
});
test('prominence is identical to direct left and right basin search on deterministic noisy plateaus',()=>{
 let seed=972115;
 for(let i=0;i<50;i++){
   const ys=Array.from({length:160},()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>26)%9);
   for(const kind of ['max','min']){
    const hs=kind==='min'?ys.map(y=>-y):ys;
    for(const p of findExtrema(trace(ys),{kind})){
      let l=Infinity,r=Infinity;
      for(let j=p.x;j>=0&&hs[j]<=hs[p.x];j--)l=Math.min(l,hs[j]);
      for(let j=p.x;j<ys.length&&hs[j]<=hs[p.x];j++)r=Math.min(r,hs[j]);
      assert.equal(p.prominence,hs[p.x]-Math.max(l,r));
    }
   }
 }
});
test('time domain response works in both directions and at fractional thresholds',()=>{
 for(const d of [1,-1]){
  const m=trace([0,5,10,12,10.2,10,10].map(y=>12+y*d));
  const s=stepResponse(m,{target:12+10*d,tolerance:2});
  near(s.t10,.2);near(s.t90,1.8);near(s.rise,1.6);near(s.overshoot,20);near(s.peakTime,3);
  assert.equal(s.peak,12+12*d);assert.equal(s.settling,4);assert.equal(s.settledSamples,3);
 }
});
test('no invented rise or settling for truncated responses, discontinuities and constants rejected',()=>{
 const s=stepResponse(trace([2,4,8]),{initial:0,target:10});
 assert.equal(s.rise,null);assert.equal(s.settling,null);assert.equal(s.t10,null);assert.equal(s.t90,null);
 assert.throws(()=>stepResponse(trace([0,2,null,3])),/连续/);
 assert.throws(()=>stepResponse(trace([7,7,7,7])),/不同/);
 assert.throws(()=>stepResponse(trace([1,2,3]),{tolerance:100}),/带宽/);
});
test('show segment and add inset do not delete any data or change the original project',()=>{
 const p=validateProject({schemaVersion:1,dataset:ds([[0,4],[1,2],[2,1],[3,5]]),series:[curve]});
 const original=JSON.stringify(p);
 const zoom=rangeProject(p,curve,.5,2.5),inset=rangeProject(p,curve,1,2,'inset');
 assert.equal(JSON.stringify(p),original);assert.equal(zoom.dataset.rows,p.dataset.rows);assert.equal(zoom.axes.xMin,.5);
 assert.equal(zoom.axes.xMax,2.5);assert.equal(inset.inset.enabled,true);assert.equal(inset.axes.xMax,'');
 assert.throws(()=>rangeProject(p,curve,10,20),/数据/);
 p.axisBreak.enabled=true;p.axisBreak.from=1;p.axisBreak.to=2;
 assert.equal(rangeProject(p,curve,1.5,3).axisBreak.enabled,false);
 assert.throws(()=>rangeProject(p,curve,0,2,'inset'),/断轴/);
});
