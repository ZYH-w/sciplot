import {describeColumn} from './data-processing.js';
import {validateProject} from './data-core.js';
const finite=Number.isFinite;
const safe=x=>finite(x)?x:null;
const blank=x=>x===null||x===undefined||x==='';
function checkRange(from,to){
 if(!finite(from)||!finite(to)||from>=to)throw Error('请输入从小到大的两个 X 边界。');
}
export function extentFor(dataset,series){
 let lo=Infinity,hi=-Infinity;
 for(const r of dataset.rows)if(finite(r[series.xColumn])&&finite(r[series.yColumn])){
   lo=Math.min(lo,r[series.xColumn]);hi=Math.max(hi,r[series.xColumn]);
 }
 if(!(lo<hi))throw Error('该曲线缺少不同横坐标的有效点，请换一条曲线。');
 return {from:lo,to:hi};
}

// Work with the original records and their original ordering, never screen
// coordinates or a decimated preview. Endpoints are included if sampled.
export function measureSeries(dataset,series,from,to){
 checkRange(from,to);
 const runs=[],points=[],selected=[];
 let run=null,prev=null,sorted=true,links=0,area=0,correction=0,duration=0,missing=0;
 let maxPoint=null,minPoint=null;
 for(const [i,row] of dataset.rows.entries()){
   const x=row[series.xColumn],y=row[series.yColumn];
   if(!finite(x)||x<from||x>to){run=null;continue;}
   if(!finite(y)){missing++;run=null;continue;}
   const pt={x,y,row:i+1};
   if(prev!==null&&x<=prev)sorted=false;
   prev=x;
   if(!run){run=[];runs.push(run);}
   else{
     const a=run.at(-1),dt=x-a.x;
     const increment=dt*(a.y*.5+y*.5)-correction;
     const next=area+increment;
     correction=(next-area)-increment;
     area=next;links++;duration+=dt;
   }
   if(!maxPoint||y>maxPoint.y)maxPoint=pt;
   if(!minPoint||y<minPoint.y)minPoint=pt;
   run.push(pt);points.push(pt);selected.push(row);
 }
 const stats=describeColumn({columns:dataset.columns,rows:selected},series.yColumn);
 return {name:series.name,from,to,...stats,runs,points,sorted,missing,minPoint,maxPoint,segments:runs.length,
   peakToPeak:points.length?safe(maxPoint.y-minPoint.y):null,
   area:sorted&&links?safe(area):null,duration:sorted&&links?safe(duration):null};
}

// For each sample the stack keeps the lowest intervening valley on the
// path to the first strictly higher neighbor (or the end of this run).
function valley(values,reverse){
 const dir=reverse?-1:1,edge=reverse?-1:values.length;
 const out=new Float64Array(values.length),stack=[];
 for(let i=reverse?values.length-1:0;i!==edge;i+=dir){
   let v=values[i];
   while(stack.length&&values[stack.at(-1)]<=values[i])v=Math.min(v,out[stack.pop()]);
   stack.push(i);out[i]=v;
 }
 return out;
}
export function findExtrema(measurement,{kind='max',prominence=0,distance=0,threshold=''}={}){
 if(!['max','min'].includes(kind))throw Error('请选择峰或谷。');
 if(!finite(prominence)||prominence<0||!finite(distance)||distance<0)throw Error('突出度和 X 间距必须为非负数。');
 if(!blank(threshold)&&!finite(threshold))throw Error('幅值阈值必须是有限数值。');
 if(distance&&!measurement.sorted)throw Error('按横坐标筛选间距需要 X 严格递增。');
 const dir=kind==='max'?1:-1,out=[];
 for(const run of measurement.runs){
   const h=run.map(v=>v.y*dir),left=valley(h,false),right=valley(h,true),peaks=[];
   for(let i=1;i<h.length-1;i++){
     if(h[i]<=h[i-1])continue;
     let last=i;
     while(last+1<h.length&&h[last+1]===h[i])last++;
     const mid=Math.floor((i+last)/2),prom=h[i]-Math.max(left[mid],right[mid]);
     if(last+1<h.length&&h[last+1]<h[i]&&(blank(threshold)||h[i]>=threshold*dir)&&prom>=prominence)
       peaks.push({i:mid,...run[mid],prominence:safe(prom)});
     i=last;
   }
   if(!distance){out.push(...peaks);continue;}
   const taken=new Uint8Array(run.length);
   for(const pt of peaks.sort((a,b)=>h[b.i]-h[a.i]||a.i-b.i)){
     if(taken[pt.i])continue;
     out.push(pt);
     for(let j=pt.i;j>=0&&pt.x-run[j].x<distance;j--)taken[j]=1;
     for(let j=pt.i+1;j<run.length&&run[j].x-pt.x<distance;j++)taken[j]=1;
   }
 }
 return out.sort((a,b)=>a.row-b.row).map(({i,...rest})=>rest);
}

export function stepResponse(m,{initial='',target='',tolerance=2}={}){
 if(m.runs.length!==1||m.missing||m.points.length<3||!m.sorted)
   throw Error('阶跃响应需要至少 3 个连续、X 严格递增的有效点。请选择无断点的区间。');
 const pts=m.points,first=pts[0],tailSize=Math.ceil(pts.length*.1);
 const a=blank(initial)?first.y:initial;
 const b=blank(target)?describeColumn({columns:['Y'],rows:pts.slice(-tailSize).map(pt=>[pt.y])},0).median:target;
 const delta=b-a;
 if(!finite(a)||!finite(b)||!finite(delta)||delta===0)throw Error('初值和目标值需为不同的有效数字。');
 if(!finite(tolerance)||tolerance<=0||tolerance>=100)throw Error('稳态带宽百分比应在 0 和 100 之间。');
 const norm=pts.map(p=>(p.y-a)/delta);
 if(!norm.every(finite))throw Error('数据量级超出计算范围，请调整单位后重试。');
 const cross=level=>{
   if(norm[0]===level)return 0;
   if(norm[0]>level)return null;
   for(let i=1;i<pts.length;i++)if(norm[i]>=level){
     const f=(level-norm[i-1])/(norm[i]-norm[i-1]);
     return safe(pts[i-1].x-first.x+f*(pts[i].x-pts[i-1].x));
   }
   return null;
 };
 const t10=cross(.1),t90=cross(.9);
 let settle=0,peak=0;
 for(let i=0;i<pts.length;i++){
   if(norm[i]>norm[peak])peak=i;
   if(Math.abs(norm[i]-1)>tolerance*.01+8*Number.EPSILON)settle=i+1;
 }
 return {initial:a,target:b,tolerance,t10,t90,rise:finite(t10)&&finite(t90)?safe(t90-t10):null,
    settling:settle<pts.length?safe(pts[settle].x-first.x):null,settledSamples:pts.length-settle,
    peak:pts[peak].y,peakTime:safe(pts[peak].x-first.x),overshoot:safe(Math.max(0,norm[peak]-1)*100),
    steadyError:safe(b-pts.at(-1).y),tailSize:blank(target)?tailSize:0};
}

export function rangeProject(project,series,from,to,mode='zoom'){
 checkRange(from,to);
 const s=validateProject(project);
 if(!s.series.some(v=>v.visible&&v.xColumn===series.xColumn))throw Error('选中的横坐标没有可见曲线。');
 if(s.series.some(v=>v.visible&&v.xColumn!==series.xColumn))throw Error('工作台有不同的横坐标列。为避免裁错其他曲线，请先统一 X 列。');
 if(s.axes.xScale==='log'&&from<=0)throw Error('对数轴范围必须为正。');
 const valid=s.dataset.rows.some(r=>finite(r[series.xColumn])&&r[series.xColumn]>=from&&r[series.xColumn]<=to&&finite(r[series.yColumn]));
 if(!valid)throw Error('该范围内没有有效数据点。');
 if(mode==='inset'){
   if(s.layout.mode!=='single'||s.paper?.layers?.length>1||s.axisBreak.enabled||s.axes.xScale==='log'||s.axes.yScale==='log'||s.axes.xReverse||s.axes.yReverse||s.series.some(v=>v.visible&&v.axis==='right'))
     throw Error('局部小窗适用于单层、单纵轴、正向线性坐标且不含断轴的图。');
   if(finite(s.axes.xMin)&&from<s.axes.xMin||finite(s.axes.xMax)&&to>s.axes.xMax)throw Error('区间超出了当前横轴范围。请先还原坐标。');
   Object.assign(s.inset,{enabled:true,xMin:from,xMax:to,yMin:'',yMax:''});
 }else if(mode==='zoom'){
   Object.assign(s.axes,{xMin:from,xMax:to,xStep:''});
   s.inset.enabled=false;
   if(s.axisBreak.enabled&&!(s.axisBreak.from>from&&s.axisBreak.to<to))s.axisBreak.enabled=false;
 }else throw Error('未知的区间显示方式。');
 return validateProject(s);
}
