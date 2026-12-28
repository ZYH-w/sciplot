import test from 'node:test';
import assert from 'node:assert/strict';
import {validateProject,parseDelimited} from './data-core.js';
import {renderPlot} from './plot-engine.js';
import {newBoard,renderBoard} from './board-core.js';
import {generalFigures,makeFigureDemo,applyFigure} from './paper-templates.js';
import {applyStoredTemplate,validStoredTemplate,styleFromProject} from './styles-core.js';
import {minorTickValues,gridPaths,legendPlacement,legendBackdrop,legendTextWidth,applyReferenceDetails,enableShadow} from './grid-legend.js';

const project=()=>validateProject({schemaVersion:1,dataset:parseDelimited('t,y\n0,1\n1,-1\n2,0\n3,1\n4,2').dataset,
  series:[{id:'s1',name:'实测',xColumn:0,yColumn:1}],axes:{xMin:0,xMax:4,xStep:1,yMin:-2,yMax:2,yStep:1}});
const journal=spec=>applyFigure(spec,makeFigureDemo(spec),{fixed:true});
const clean=p=>renderPlot(p,{interactive:false,clean:true});
const element=(svg,name)=>svg.match(new RegExp('<(?:path|rect) class="'+name+'"[^>]*>'))?.[0]||'';
function referenceStyle(svg,legend=true){
  assert.ok(element(svg,'major-grid'));
  assert.doesNotMatch(element(svg,'major-grid'),/stroke-dasharray/);
  assert.match(element(svg,'minor-grid'),/stroke-dasharray="[\d.]+ [\d.]+"/);
  if(legend){
    assert.match(element(svg,'legend-shadow'),/fill="#000000" fill-opacity="1"/);
    assert.ok(svg.indexOf('legend-shadow')<svg.indexOf('legend-frame'));
  }else assert.equal(element(svg,'legend-shadow'),'');
}

test('regular chart, preview, clean vectors and inset share the two grid styles',()=>{
  const p=project();
  p.inset={...p.inset,enabled:true,xMin:1,xMax:3};
  for(const svg of [renderPlot(p,{interactive:true}),clean(p)]){
    referenceStyle(svg);
    assert.equal((svg.match(/class="minor-grid"/g)||[]).length,2);
    assert.equal((svg.match(/class="major-grid"/g)||[]).length,2);
    assert.equal((svg.match(/class="legend-shadow"/g)||[]).length,1);
  }
});
test('published paper templates and their joint export retain the grid and legend design',()=>{
  for(const spec of generalFigures){
    const p=journal(spec);
    referenceStyle(clean(p),p.legend.show);
  }
  const svg=renderBoard(newBoard(generalFigures.slice(-2).map(journal)));
  referenceStyle(svg);
  assert.equal((svg.match(/class="legend-shadow"/g)||[]).length,2);
  assert.equal((svg.match(/class="minor-grid"/g)||[]).length,2);
});
test('minor positions honor partial intervals, subdivisions and log decades',()=>{
  assert.deepEqual(minorTickValues([0,2,4],-.6,5.8,2,'linear',3),[-.5,.5,1,1.5,2.5,3,3.5,4.5,5,5.5]);
  assert.deepEqual(minorTickValues([1,10,100],1,100,0,'log'),[2,3,4,5,6,7,8,9,20,30,40,50,60,70,80,90]);
  assert.deepEqual(minorTickValues([5],3,7,0,'log'),[4,6]);
  assert.deepEqual(minorTickValues([2,4],1,5,'','linear'),[3]);
  assert.deepEqual(minorTickValues([],1,1,0,'linear'),[]);
});
test('broken scales omit the hidden minor grid lines without shifting neighboring ticks',()=>{
  const p=project();
  p.axisBreak={enabled:true,from:1,to:3};
  const count=(svg,name)=>(element(svg,name).match(/M[\d.]+,[\d.]+V/g)||[]).length;
  assert.equal(count(clean(p),'major-grid'),4);
  assert.equal(count(clean(p),'minor-grid'),2);
});
test('minor marks and lines can be controlled independently, with an optional zero line',()=>{
  const p=project();
  Object.assign(p.axes,{minorTicks:false,minorWidth:2,minorDash:2.5,minorGap:4,minorColor:'#aec3ba',emphasizeZero:true});
  let svg=clean(p);
  assert.match(element(svg,'minor-grid'),/stroke="#aec3ba".*stroke-dasharray="5 8"/);
  assert.ok(element(svg,'zero-grid'));
  p.axes.majorGrid=false;svg=clean(p);
  assert.ok(element(svg,'minor-grid'));assert.equal(element(svg,'major-grid')+element(svg,'zero-grid'),'');
  Object.assign(p.axes,{minorTicks:true,minorGrid:false,majorGrid:true});
  assert.equal(element(clean(p),'minor-grid'),'');
  p.axes.grid=false;assert.doesNotMatch(clean(p),/class="(zero|major|minor)-grid"/);
});
test('a transparent legend casts only an exposed right and bottom vector shadow',()=>{
  const svg=legendBackdrop({border:false,shadowSize:6,opacity:0,shadowOpacity:.75,shadowColor:'#113366'},80,35);
  assert.match(element(svg,'legend-shadow'),/d="M6,35H80V6H86V41H6Z" fill="#113366" fill-opacity="0.75"/);
  assert.match(element(svg,'legend-frame'),/fill-opacity="0" stroke="none"/);
  assert.doesNotMatch(legendBackdrop({shadow:false},20,20),/legend-shadow/);
  assert.doesNotMatch(legendBackdrop({shadowOpacity:0},20,20),/legend-shadow/);
  assert.doesNotMatch(legendBackdrop({shadowSize:0},20,20),/legend-shadow/);
});
test('a legend dragged to the lower right reserves space even for a large offset',()=>{
  const r={x:110,y:22,w:350,h:180};
  for(const [w,h] of [[180,90],[640,90],[65,500]]){
    const {x,y,fit}=legendPlacement({x:100,y:100,shadowSize:9},r,w,h,'custom',12);
    assert.ok(x>=r.x&&y>=r.y&&fit>0&&fit<=1);
    assert.ok(x+(w+9)*fit<=r.x+r.w+1e-6&&y+(h+9)*fit<=r.y+r.h+1e-6);
  }
});
test('legacy projects retain their chosen shadow and sub-grid values',()=>{
  const p=journal(generalFigures[0]);
  for(const key of ['minorWidth','minorColor','minorGrid'])delete p.axes[key];
  delete p.legend.shadow;delete p.legend.shadowSize;
  Object.assign(p.paper,{minorWidth:1.85,minorColor:'#a0b0c0',minorGrid:false,legendShadow:0});
  const migrated=validateProject(p);
  assert.equal(migrated.axes.minorWidth,1.85);assert.equal(migrated.axes.minorGrid,false);
  assert.equal(migrated.axes.minorColor,'#a0b0c0');
  assert.equal(migrated.legend.shadow,false);assert.equal(migrated.legend.shadowSize,0);
  assert.deepEqual(validateProject(migrated),migrated);
  enableShadow(migrated);assert.ok(element(clean(migrated),'legend-shadow'));
  p.paper.legendShadow=9;assert.equal(validateProject(p).legend.shadowSize,9);
});
test('the quick style command leaves user data, labels, axes and legend position intact',()=>{
  for(const p of [project(),journal(generalFigures.at(-1))]){
    Object.assign(p.legend,{border:false,shadow:false,x:59,y:32,position:'custom'});
    Object.assign(p.axes,{minorGrid:false,grid:false,majorGrid:false,gridStyle:'dotted'});
    const before=structuredClone(p);
    applyReferenceDetails(p,generalFigures.find(s=>s.id===p.paper?.id));
    referenceStyle(clean(validateProject(p)));
    for(const key of ['title','series','dataset','axisBreak','paper','chartType','annotations'])assert.deepEqual(p[key],before[key]);
    for(const key of ['xLabel','yLabel','xMin','xMax','yMin','yMax'])assert.equal(p.axes[key],before.axes[key]);
    for(const key of ['show','position','x','y'])assert.equal(p.legend[key],before.legend[key]);
  }
});
test('grid and shadow edits survive project and saved style round trips',()=>{
  const p=journal(generalFigures.at(-2));
  Object.assign(p.legend,{shadowSize:10,shadowOpacity:.38,borderWidth:2.9,shadowColor:'#4f5179'});
  Object.assign(p.axes,{gridStyle:'dashdot',minorGridStyle:'dotted',minorWidth:1.7,minorCount:3,emphasizeZero:true});
  const style=validStoredTemplate({name:'黑白',style:styleFromProject(p,true)});
  const out=applyStoredTemplate(journal(generalFigures.at(-2)),style);
  const svg=clean(validateProject(JSON.parse(JSON.stringify(out))));
  assert.match(element(svg,'legend-shadow'),/fill="#4f5179" fill-opacity="0.38"/);
  assert.match(element(svg,'major-grid'),/stroke-dasharray="[\d.]+ [\d.]+ [\d.]+ [\d.]+"/);
  assert.match(element(svg,'minor-grid'),/stroke-dasharray="1.7 5.1"/);
  assert.equal(out.axes.minorCount,3);
});
test('project validation rejects unsafe style values, markup and non-finite dimensions',()=>{
  const p=project();
  assert.throws(()=>validateProject({...p,axes:{...p.axes,minorCount:12}}));
  assert.throws(()=>validateProject({...p,legend:{...p.legend,shadowSize:Infinity}}));
  assert.throws(()=>validateProject({...p,axes:{...p.axes,minorGridStyle:'<path>'}}));
  const unsafe='#000" onclick="x';
  assert.doesNotMatch(gridPaths({gridColor:unsafe,minorColor:unsafe},'M0,0','M0,0')+legendBackdrop({shadowColor:unsafe},90,51),/onclick/);
});
test('mixed Latin/CJK model names and wide capitals fit in the reference legend',()=>{
  const p=journal(generalFigures.at(-1)),svg=clean(p);
  const w=+element(svg,'legend-frame').match(/width="([\d.]+)"/)[1];
  const font=p.legend.fontSize;
  assert.ok(legendTextWidth('MW级放大器',font)>5.7*font);
  for(const row of p.series)assert.ok(w>=p.paper.legendSample+legendTextWidth(row.name,font)+.45*font);
  assert.ok(legendTextWidth('WWW',font)>legendTextWidth('iii',font));
});

test('continuous horizontal grids do not reconnect data across a broken axis',()=>{
  const p=journal(generalFigures.at(-1));
  const first=p.series[0];
  const dataD=svg=>svg.match(new RegExp('data-series-id="'+first.id+'" d="([^"]+)"'))[1];
  const a=clean(p);
  assert.ok(p.paper.bridgeGrid);
  assert.equal((dataD(a).match(/M/g)||[]).length,2);
  p.paper.bridgeGrid=false;
  const b=clean(p);
  assert.equal(dataD(a),dataD(b));
  assert.ok(element(b,'major-grid').length>element(a,'major-grid').length);
});

test('paper marker spacing can restart independently on each side of a gap',()=>{
  const p=journal(generalFigures.at(-1));
  p.dataset.rows=[0,.6,1.2,1.8,2.4,3,null,9,9.6,10.2,10.8,11.4,12].map(x=>[x,x,x,x]);
  p.series=p.series.slice(0,1);
  Object.assign(p.series[0],{markerEvery:3,markerOffset:0,marker:'square'});
  Object.assign(p.paper,{restartMarkers:true,markerInset:4});
  const marks=()=>clean(p).match(/data-series-markers="[^"]+"><path d="([^"]+)"/)[1];
  const count=()=>marks().split('M').length-1;
  assert.equal(count(),2);
  const full=marks();
  p.paper.restartMarkers=false;assert.notEqual(marks(),full);
  p.paper.markerInset=0;p.paper.restartMarkers=true;assert.equal(count(),4);
});
