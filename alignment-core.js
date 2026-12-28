import {comparisonMetrics} from './analysis-core.js';
import {validateProject} from './data-core.js';
const ok=Number.isFinite;
const same=(a,b)=>a===b||Math.abs(a-b)<=Math.max(Number.MIN_VALUE,8*Number.EPSILON*Math.max(Math.abs(a),Math.abs(b)));
const option=x=>x===''||x===null||x===undefined?null:x;

function channel(source){
  const {dataset:ds,x=0,y=1,offset=0}=source;
  if(!ds?.columns||!ds?.rows||!Number.isInteger(x)||!Number.isInteger(y)||!ds.columns[x]||!ds.columns[y]||x===y)throw Error('请分别选择时间列和信号列。');
  if(!ok(offset))throw Error('时间偏移必须是有效数字。');
  const name=String(source.name||ds.columns[y]).trim().slice(0,100)||'数据';
  const points=[],diffs=[];
  let split=false,previous=null;
  for(const row of ds.rows){
    if(!ok(row[x])){split=true;continue;}
    const at=row[x]+offset;
    if(!ok(at)||previous!==null&&at<=previous)throw Error('「'+name+'」的时间列须严格递增且无重复。');
    if(previous!==null&&!split)diffs.push(at-previous);
    points.push({at,value:ok(row[y])?row[y]:null,split});
    previous=at;split=false;
  }
  if(points.length<2)throw Error('「'+name+'」缺少有效时间点。');
  diffs.sort((a,b)=>a-b);
  const k=diffs.length>>1;
  const typical=diffs.length?(diffs.length%2?diffs[k]:(diffs[k-1]+diffs[k])/2):0;
  return {points,name,typical,offset};
}

// A single forward cursor per channel. Invalid timestamps and blank cells
// split runs even when the two surviving coordinates happen to be close.
function alignOne(source,grid,mode,maxGap){
  const {points,typical}=source;
  let index=0;
  const gap=maxGap??typical*3;
  const values=[],exact=[];
  for(const t of grid){
    if(!ok(t)){values.push(null);exact.push(false);continue;}
    while(index<points.length&&points[index].at<t&&!same(points[index].at,t))index++;
    const b=points[index],a=points[index-1];
    if(b&&same(b.at,t)){values.push(b.value);exact.push(ok(b.value));continue;}
    exact.push(false);
    if(!a||!b||b.split||mode==='exact'||!ok(a.value)||!ok(b.value)||b.at-a.at>gap&&!same(b.at-a.at,gap)){
      values.push(null);continue;
    }
    const pos=(t-a.at)/(b.at-a.at);
    const v=mode==='nearest'?(pos<=.5?a.value:b.value):mode==='previous'?a.value:(1-pos)*a.value+pos*b.value;
    values.push(ok(v)?v:null);
  }
  return {values,exact,gap};
}

export function alignExperiments(reference,models,settings={}){
  if(!Array.isArray(models)||!models.length||models.length>8)throw Error('请添加 1–8 条对比信号。');
  const ref=channel(reference),series=models.map(channel);
  const {mode='linear',common=true}=settings;
  const from=option(settings.from),to=option(settings.to),maxGap=option(settings.maxGap);
  if(!['linear','nearest','exact','previous'].includes(mode))throw Error('对齐方法无效。');
  if((from!==null&&!ok(from))||(to!==null&&!ok(to))||from!==null&&to!==null&&from>=to)throw Error('请核对选取的时间区间。');
  if(maxGap!==null&&(!ok(maxGap)||maxGap<=0))throw Error('跨点间隔上限必须大于 0 或留空。');
  const grid=[],observed=[];
  for(const point of ref.points){
    if(from!==null&&point.at<from||to!==null&&point.at>to)continue;
    if(point.split&&grid.length){grid.push(null);observed.push(null);}
    grid.push(point.at);observed.push(point.value);
  }
  if(grid.length<2||!observed.some(ok))throw Error('当前区间没有足够的实测值，请检查时间范围。');
  const aligned=series.map(s=>alignOne(s,grid,mode,maxGap));
  const shared=grid.map((v,i)=>ok(v)&&ok(observed[i])&&aligned.every(a=>ok(a.values[i])));
  const mask=aligned.map(a=>grid.map((v,i)=>common?shared[i]:ok(v)&&ok(observed[i])&&ok(a.values[i])));
  const columns=[],addName=v=>{
    let name=v,k=1;
    while(columns.includes(name))name=v+' ('+(++k)+')';
    columns.push(name);return name;
  };
  addName(reference.dataset.columns[reference.x??0]);addName(ref.name);
  const reports=[];
  const rows=grid.map((t,i)=>[t,observed[i]]);
  for(let j=0;j<series.length;j++){
    const track=series[j],alignedJ=aligned[j],a=[],b=[];
    const name=addName(track.name);
    addName(name+' · 残差');addName(name+' · 绝对误差');
    let exact=0,maxError=0;
    for(let i=0;i<rows.length;i++){
      const prediction=alignedJ.values[i],residual=mask[j][i]?prediction-observed[i]:null;
      rows[i].push(prediction,residual,ok(residual)?Math.abs(residual):null);
      if(!mask[j][i])continue;
      a.push(observed[i]);b.push(prediction);if(alignedJ.exact[i])exact++;
      maxError=Math.max(maxError,Math.abs(residual));
    }
    if(!a.length)throw Error(common?'没有所有信号都有效的共同时间点，请检查时间偏移或改为逐组配对。':'「'+name+'」没有有效配对，请核对时间列或偏移。');
    reports.push({name,...comparisonMetrics(a,b),maxError,exact,estimated:a.length-exact,offset:track.offset,gap:alignedJ.gap});
  }
  const synthetic=[reference,...models].some(s=>s.dataset.synthetic||/^\d+_模拟_/.test(s.dataset.name));
  return {dataset:{name:'时间对齐 · '+reference.dataset.name.slice(0,160),...(synthetic?{synthetic:true}:{}),...((reference.x??0)===0&&reference.dataset.timeOrigin?{timeOrigin:reference.dataset.timeOrigin}:{}),columns,rows},reports,
    shared:shared.filter(Boolean).length,valid:observed.filter(ok).length,mode,common,from,to};
}

export function comparisonProject(comparison,view='stacked'){
  const {dataset,reports}=comparison,colors=['#c43531','#1672b8','#009273','#8862ae','#c67105','#508790','#993d6c','#5e751d'];
  const plot=[],dual=view==='stacked',showSignal=dual||view==='signals',absolute=view==='absolute';
  const curve=(name,c,color,panel,dash='solid',rank=0)=>({id:'compare-'+c,name,xColumn:0,yColumn:c,panel,color,marker:'none',dash,width:2.2,legendRank:rank});
  if(showSignal)plot.push(curve(dataset.columns[1],1,'#171a1b',0,'solid',1));
  reports.forEach((s,j)=>{
    const dash=['dashed','dashdot','solid','dotted'][j%4];
    if(showSignal)plot.push(curve(s.name,2+j*3,colors[j],0,dash,j+2));
    if(view!=='signals')plot.push(curve(s.name+(dual?' 残差':''),(absolute?4:3)+j*3,colors[j],dual?1:0,j===0?'solid':dash,dual?0:j+1));
  });
  const yLabel=showSignal?'信号值':absolute?'绝对误差':'预测残差';
  const layers=dual?[{height:63,gap:4,label:'信号值'},{height:33,label:'预测残差'}]:[{height:100,label:yLabel}];
  const name=view==='stacked'?'实测与预测 · 残差对比':view==='signals'?'实测与预测':yLabel;
  return validateProject({schemaVersion:1,projectName:name,chartType:'line-scatter',template:'custom',palette:'accessible',dataset,series:plot,
    paper:{id:'aligned',label:name,kind:'comparison',layers,layerLabels:dual,left:16,right:5,top:5,bottom:13,yTitleX:3.15,xTitleY:96,legendColumns:Math.min(3,1+reports.length),legendSample:42,legendShadow:5,minorGrid:true},
    legend:{position:'top-right',border:true,fontSize:22,textColor:'#202427',borderColor:'#000000'},
    axes:{fontFamily:'Times New Roman, SimSun, 宋体, serif',xLabel:dataset.columns[0],yLabel,fontSize:23,labelSize:26,axisColor:'#17191a',axisWidth:1.8,tickColor:'#17191a',gridWidth:1.1,gridColor:'#a4acac',minorWidth:.93,minorColor:'#c0c7c7',minorDash:2.4,minorGap:3.5},
    figure:{widthMM:112,heightMM:dual?91:75,dpi:600}});
}
