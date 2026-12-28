import test from 'node:test';
import assert from 'node:assert/strict';
import {placeBox,placeAnnotation} from './drag-edit.js';
import {renderPlot} from './plot-engine.js';
import {validateProject,makeDemoDataset} from './data-core.js';
import {applyFigure,makeFigureDemo,generalFigures} from './paper-templates.js';
import {matchTemplateColumns,mapTemplateToDataset} from './batch-core.js';

test('legend and inset placement is clamped within their own data frames',()=>{
 const box=[100,50,300,200,250,100];
 assert.deepEqual(placeBox(box,30,10),{dx:30,dy:10,fields:{position:'custom',x:60,y:30}});
 assert.deepEqual(placeBox(box,500,-500),{dx:150,dy:-50,fields:{position:'custom',x:100,y:0}});
 assert.equal(placeBox([1,2],0,1),null);
});
test('dragging an annotation translates both endpoints and preserves its size',()=>{
 const a={type:'arrow',x:10,y:25,x2:20,y2:80};
 assert.deepEqual(placeAnnotation(a,900,600,-300,300).fields,{x:0,y:45,x2:10,y2:100});
 assert.equal(placeAnnotation({...a,type:'vline'},900,600,2,3),null);
 assert.deepEqual(placeAnnotation({...a,type:'text'},900,600,0,450).fields,{x:10,y:100});
});
test('interactive drag metadata round trips and is absent in exports',()=>{
 const basic=validateProject({schemaVersion:1,dataset:makeDemoDataset(),series:[{xColumn:0,yColumn:1}]});
 const spec=generalFigures[2];
 for(const p of [basic,applyFigure(spec,makeFigureDemo(spec),{fixed:true})]){
   p.inset={...p.inset,enabled:true,position:'custom',xMin:1,xMax:3};
   const bounds=Array.from(renderPlot(p,{interactive:true}).matchAll(/data-place="([^"]+)"/g),v=>v[1].split(' ').map(Number));
   assert.equal(bounds.length,2);assert.ok(bounds.every(box=>placeBox(box,3,5)!==null));
   assert.doesNotMatch(renderPlot(p,{clean:true}),/data-place|data-edit/);
 }
});
test('reuse chart applies explicit assignments to errors, data and axes after reordering',()=>{
 const before=validateProject({schemaVersion:1,dataset:makeDemoDataset(),series:[{xColumn:0,yColumn:1,yErrorColumn:2,errorStyle:'bars',name:'measured'}]});
 const ds={name:'batch.csv',columns:['err','value','time'],rows:[[.2,7,0],[.3,9,1]]};
 assert.equal(matchTemplateColumns(before,ds).matched,0);
 const after=mapTemplateToDataset(before,ds,{mapping:{0:2,1:1,2:0}});
 assert.equal(after.series[0].xColumn,2);assert.equal(after.series[0].yErrorColumn,0);
 assert.equal(after.series[0].name,'measured');assert.equal(after.projectName,'batch');
 assert.throws(()=>mapTemplateToDataset(before,ds,{mapping:{0:0,1:0,2:1}}),/同一列/);
 assert.throws(()=>mapTemplateToDataset(before,ds,{mapping:{0:0,1:2}}),/指定/);
 assert.throws(()=>mapTemplateToDataset(before,ds,{mapping:{},recalculate:true}),/原表头/);
});
