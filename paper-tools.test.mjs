import test from 'node:test';
import assert from 'node:assert/strict';
import {validateProject,parseDelimited} from './data-core.js';
import {renderPlot} from './plot-engine.js';
import {intervalStats} from './paper-plot.js';
import {applyFigure,generalFigures as catalog,makeFigureDemo,matchFigures,searchFigures,suggestMapping} from './paper-templates.js';
import {checkFigure,reviewMarkup} from './figure-review.js';
import {newBoard,boardGeometry,validateBoard,renderBoard} from './board-core.js';
import {styleFromProject,applyStoredTemplate,validStoredTemplate} from './styles-core.js';

const fromDemo=i=>applyFigure(catalog[i],makeFigureDemo(catalog[i]),{fixed:true});
const table=content=>parseDelimited(content).dataset;

for(const [i,spec] of catalog.entries())test('paper template '+spec.id+' produces editable, finite vectors',()=>{
  const original=JSON.stringify(spec);
  for(const fixed of [true,false]){
    const ds=makeFigureDemo(spec);
    const project=applyFigure(spec,ds,{fixed});
    assert.equal(project.figure.dpi,600);
    assert.deepEqual(project,validateProject(JSON.parse(JSON.stringify(project))));
    const svg=renderPlot(project,{interactive:false,clean:true});
    assert.match(svg,/^<svg/);assert.match(svg,/<text\b/);
    assert.doesNotMatch(svg,/NaN|Infinity|undefined|<script|<image|data-edit=/);
    assert.equal(svg.match(/<svg\b/g).length,svg.match(/<\/svg>/g).length);
    assert.ok(checkFigure(project).warnings.some(s=>s.includes('模拟')));
    const style=styleFromProject(project,fixed);
    assert.equal('dataset' in style,false);
    assert.equal('id' in style.series[0],false);
    const saved=validStoredTemplate({name:'my '+i,style});
    assert.ok(saved);assert.deepEqual(saved.style,style);
    const copy=applyStoredTemplate(project,saved);
    assert.deepEqual(copy.dataset,ds);
    assert.deepEqual(copy.paper.layers,project.paper.layers);
    assert.equal(copy.series[0].yColumn,project.series[0].yColumn);
    assert.equal(copy.paper.label,'my '+i);
  }
  assert.equal(JSON.stringify(spec),original);
});

test('matching and search keep ambiguous results for a manual choice',()=>{
  const data=makeFigureDemo(catalog[2]);data.name='trial.csv';
  const specs=['1.1','1.2'].map(fig=>({...catalog[2],generic:false,filename:'trial.csv',fig,panel:1}));
  assert.equal(matchFigures(data,specs).length,2);
  data.name='图1.2_试验/trial.csv';
  assert.equal(matchFigures(data,specs)[0].fig,'1.2');
  assert.deepEqual(searchFigures(specs,'图1.1（a） 通道 A'),[specs[0]]);
  assert.equal(matchFigures({...data,columns:['bad','headers']},specs).length,0);
});

test('header assignments are reserved before guessing any other columns',()=>{
  const spec=catalog[2],ds=table('通道 A,myTime,segment,通道 C,y\n1,0,1,2,3\n4,1,1,5,6');
  const {mapping,exact}=suggestMapping(spec,ds);
  assert.equal(exact,false);assert.deepEqual(mapping,{0:1,1:0,2:4,3:3});
  assert.deepEqual(applyFigure(spec,ds,{columnNames:true}).series.map(s=>s.name),['通道 A','y','通道 C']);
  assert.throws(()=>applyFigure(spec,ds,{mapping:{...mapping,3:0}}),/不同/);
  assert.throws(()=>applyFigure(catalog[4],table('t,loss\n0,0\n1,-2')),/正值/);
});

test('coverage uses valid, paired samples, with inclusive endpoints and no fabricated measurements',()=>{
 const spec=catalog.find(s=>s.paper.kind==='interval');
 const ds=table('actual,t(s),upper,lower\n0,0,1,0\n1,1,1,0\n2,2,1,0\n0,3,1,2\n,4,1,0\n0,5,1,');
 const p=applyFigure(spec,ds);
 const stats=intervalStats(p);
 assert.equal(stats.count,3);assert.equal(stats.inside,2);assert.deepEqual(stats.outside,[2]);assert.equal(stats.invalid,1);
 assert.equal(stats.coverage,200/3);
 const without=applyFigure(spec,table('other,lower,t(s),upper\n6,0,1,1\n7,0,2,1'));
 assert.equal(without.series.length,2);assert.equal(without.paper.coverage,false);
 assert.equal(intervalStats(without).coverage,null);
 assert.throws(()=>applyFigure(spec,table('t(s),lower,upper\n1,2,1\n2,2,1')),/上下界/);
});

test('manual limits and hidden curves generate UI warnings outside clean SVG',()=>{
 const p=fromDemo(2);
 p.axes.xMax=10;p.series[0].opacity=0;p.series[1].visible=false;p.series[2].name='<script>alert(1)</script>';
 const r=checkFigure(p);
 assert.ok(r.outside>0);assert.ok(r.warnings.some(w=>w.includes('不可见')));
 assert.doesNotMatch(r.svg,/导出前检查|<script|不可见|模拟预览/);
 assert.doesNotMatch(reviewMarkup(p),/<script/);
 const br=fromDemo(3);br.dataset.rows.push([20,2,3]);br.dataset.rows.push([20,0,1]);
 assert.equal(checkFigure(br).skipped,2);
});

test('portable templates strip column indices, preserve data and reject incompatible layouts',()=>{
 const p=fromDemo(3),s={name:'dual',style:styleFromProject(p,true)};
 const text=JSON.stringify(s);
 assert.doesNotMatch(text,/xColumn|yColumn|ErrorColumn|dataset|模拟数据/);
 assert.equal(applyStoredTemplate(p,s).axisBreak.enabled,true);
 assert.equal(applyStoredTemplate(p,{name:'free',style:styleFromProject(p)}).axisBreak.enabled,false);
 assert.throws(()=>applyStoredTemplate(fromDemo(0),s),/曲线/);
 assert.equal(validStoredTemplate({name:'x',style:{series:[]}}),null);
 assert.equal(validStoredTemplate({name:'x',style:{series:[{width:-2}]}}),null);
 assert.equal(validStoredTemplate({name:'x',style:{series:[{color:'url(unsafe)'}]}}),null);
});

test('board preserves projects, physical size and caption escaping with distinct clip ids',()=>{
 const p=fromDemo(2);
 const b=newBoard([p,p,p,p,p]);b.showTitles=true;b.items[2].caption='<img src=x onerror=run()>';
 const copy=validateBoard(JSON.parse(JSON.stringify(b))),svg=renderBoard(copy);
 const {panels,heightMM}=boardGeometry(copy);
 assert.equal(panels[0].w,76);assert.equal(panels[4].x,40);
 assert.equal(heightMM,copy.figure.heightMM);
 assert.match(svg,/width="156mm"/);assert.equal(svg.match(/class="board-item"/g).length,5);
 assert.doesNotMatch(svg,/<img|<script/);assert.match(svg,/&lt;img/);
 const ids=Array.from(svg.matchAll(/<clipPath id="([^"]+)"/g),m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);assert.ok(ids.length>=5);
 for(const m of svg.matchAll(/url\(#([^)]+)\)/g))assert.ok(ids.includes(m[1]));
 assert.deepEqual(copy,b);
});

test('shared X changes the render only and detects incompatible axes',()=>{
 const p=fromDemo(0),q=fromDemo(1);p.axes.xMax=2;
 const b=newBoard([p,q]);b.shareX=true;
 const before=JSON.stringify(b);
 assert.match(renderBoard(b),/<svg/);assert.equal(JSON.stringify(b),before);
 b.items[1].project.axes.xLabel='other';
 assert.throws(()=>renderBoard(b),/统一/);
 assert.throws(()=>newBoard([]),/1–12/);
 assert.throws(()=>newBoard(Array(13).fill(p)),/1–12/);
 assert.throws(()=>validateBoard({...b,widthMM:0}),Error);
 assert.throws(()=>validateBoard({...b,items:[{project:{},caption:'bad'}]}),Error);
});
