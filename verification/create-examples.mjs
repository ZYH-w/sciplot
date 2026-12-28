import vm from 'node:vm';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {datasetToCSV,validateProject,makeDemoDataset} from '../data-core.js';
import {generalFigures,applyFigure,makeFigureDemo} from '../paper-templates.js';
import {alignExperiments,comparisonProject} from '../alignment-core.js';
import {processColumn} from '../data-processing.js';
import {recordStep} from '../pipeline.js';
import {renderBoard,newBoard} from '../board-core.js';
const out=new URL('../examples/',import.meta.url);
mkdirSync(out,{recursive:true});
const write=(name,text)=>writeFileSync(new URL(name,out),text);
// Build both copies of the starter table from the exact same synthetic signals.
const starter=makeDemoDataset();
write('演示数据.csv',datasetToCSV(starter));
const ctx=vm.createContext({ArrayBuffer,Uint8Array,Uint16Array,Uint32Array,Int32Array,DataView,Date});
vm.runInContext(readFileSync(new URL('../assets/xlsx.full.min.js',import.meta.url),'utf8'),ctx);
const xlsx=ctx.XLSX,book=xlsx.utils.book_new();
const addSheet=(name,rows)=>xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet(rows),name);
addSheet('模拟电路响应',[starter.columns,...starter.rows]);
const small=[[0,12.5,12.3],[1,14.8,14.6],[2,13.9,14.1],[3,16.2,15.9],[4,17.1,17.4]];
addSheet('无表头数据',small);
write('演示数据.xlsx',new Uint8Array(xlsx.write(book,{type:'array',bookType:'xlsx'})));
const save=(file,p)=>write(file+'.sciplot.json',JSON.stringify(validateProject(p)));
const curve=i=>{
 const spec=generalFigures.find(s=>s.id==='style-'+i);
 return applyFigure(spec,makeFigureDemo(spec),{fixed:true,projectName:'模拟 · '+spec.name});
};
for(const [i,title] of [[13,'01_模拟_多通道电压'],[14,'02_模拟_分段采集']])save(title,curve(i));
const response=t=>1-Math.exp(-.8*t)*(Math.cos(2.7*t)+.32*Math.sin(2.7*t));
const rounded=x=>+x.toPrecision(9);
const actual={name:'03_模拟_试验100Hz.csv',columns:['t (s)','实测值 (V)'],rows:Array.from({length:601},(_,i)=>[i/100,rounded(response(i/100)+.006*Math.sin(i))])};
const model={name:'04_模拟_模型40Hz.csv',columns:['t (s)','模型 (V)'],rows:Array.from({length:241},(_,i)=>[+(i/40+.05).toFixed(4),rounded(.98*response(i/40)+.02*Math.sin(i/15))])};
for(const ds of [actual,model])write(ds.name,datasetToCSV(ds));
const aligned=alignExperiments({dataset:actual},[{dataset:model,offset:-.05}],{mode:'linear'});
const overlay=comparisonProject(aligned);
overlay.projectName='模拟 · 实测与模型残差';
overlay.axes.yLabel='电压 (V)';overlay.paper.layers[0].label='电压 (V)';overlay.paper.layers[1].label='残差 (V)';
save('05_模拟_对齐与残差',overlay);
const source={synthetic:true,name:'06_模拟_400Hz信号.csv',columns:['t (s)','测量电压 (V)'],
  rows:Array.from({length:1201},(_,i)=>[i/400,rounded(2+.7*Math.sin(2*Math.PI*3*i/400)+.15*Math.sin(2*Math.PI*50*i/400)+(i===187?2.8:i===719?-2.4:0))])};
write(source.name,datasetToCSV(source));
let ds=source;
const steps=[];
for(const opts of [{method:'hampel',threshold:3,window:11,column:1,name:'尖峰修正 (V)'},
  {method:'notch',column:2,sampleRate:400,cutoff:50,quality:10,phase:'zero',name:'滤波结果 (V)'}]){
 const config={...opts,xColumn:0};
 const result=processColumn(ds,config);
 steps.push(recordStep(ds,config,result));ds={...result.dataset,synthetic:true};
}
save('07_模拟_尖峰和工频处理',{schemaVersion:1,dataset:ds,projectName:'模拟 · 尖峰与工频处理',steps,chartType:'line',
 axes:{xLabel:'t (s)',yLabel:'电压 (V)',labelSize:23,fontSize:21},legend:{position:'top-right',fontSize:20},
 series:[{id:'original',name:'原始信号',axis:'left',xColumn:0,yColumn:1,opacity:.6,width:1.6,color:'#738493'},
         {id:'processed',name:'Hampel + 陷波',xColumn:0,yColumn:3,width:2.6,color:'#007960'}]});
const demoBoard=newBoard([curve(13),curve(14)]);
demoBoard.projectName='模拟 · 两种期刊图例';
write('08_模拟_组图.sciplot-board.json',JSON.stringify(demoBoard));
write('journal-examples.svg',renderBoard(demoBoard));
console.log('Demo paired samples',aligned.reports[0]);
