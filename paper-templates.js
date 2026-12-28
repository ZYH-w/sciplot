import { validateProject } from './data-core.js';

// The personal edition substitutes only layout metadata at build time.
// Worksheet values, file paths, previews and previous results never go here.
export const personalFigures = [];

const red='#f30000',blue='#0067c6',green='#009761',black='#18191a';
const line=(name,color=red,marker='triangle',dash='solid',extra={})=>({
  name,color,marker,dash,width:2.9,markerSize:13.4,markerStroke:2.35,...extra
});
const trio=[line('通道 A'),line('通道 B',blue,'square'),line('通道 C',green,'circle')];
const solid=(name,color,dash='solid',extra)=>line(name,color,'none',dash,extra);
const stage=['通道 A','通道 B','通道 C','通道 D'].map((n,i)=>line(n,[red,blue,green,'#8641a3'][i],['triangle','square','circle','diamond'][i],'solid',{markerEvery:1,legendRank:[1,3,2,4][i]}));
function recipe(index,name,kind,series,options={}){
  const [xMin,xMax,xStep]=options.x||[0,30,5], [yMin,yMax,yStep]=options.y||[-1.5,1.5,.5];
  const yLabel=options.yLabel||'响应值',xLabel=options.xLabel||'t(s)';
  return {id:'style-'+String(index).padStart(2,'0'),name,group:'通用模板',generic:true,
    title:'',columns:[xLabel,...series.map(s=>s.name)],
    series:series.map((s,i)=>({yColumn:i+1,panel:0,legendRank:i+1,markerEvery:0,...s})),
    axes:{xLabel,yLabel,xMin,xMax,xStep,fontSize:35,labelSize:37,titleSize:39,axisWidth:2.35,grid:true,gridColor:'#a6a6a6',gridWidth:1.25,...options.axes},
    paper:{kind,legendSample:70,legendColumns:1,minorWidth:1,minorColor:'#b6b6b6',
      layers:[{yMin,yMax,yStep,label:yLabel,height:100,gap:0}],...options.paper},
    legend:{show:true,fontSize:35,position:'top-left',...options.legend},
    figure:{widthMM:76,heightMM:options.heightMM??62.537},axisBreak:options.axisBreak||{enabled:false}};
}

export const generalFigures = [
  recipe(1,'单曲线 · 空心三角','trace',[line('响应')]),
  recipe(2,'输入与输出','response',[solid('输入信号',black,'dashed'),line('输出信号')]),
  recipe(3,'多通道 · 线与符号','trace',trio),
  recipe(4,'两组数据 · 横轴分段','broken',trio.slice(0,2),{x:[0,40,4],axisBreak:{enabled:true,from:16,to:24},paper:{breakGap:51}}),
  recipe(5,'收敛曲线 · 对数轴','loss',[solid('目标函数',black)],{x:[0,1000,200],y:[.001,5,1],xLabel:'迭代次数',yLabel:'目标函数值',axes:{yScale:'log',yFormat:'scientific',digits:0},legend:{show:false},paper:{left:18}}),
  recipe(6,'多通道均方根误差','rmse',['A','B','C'].map((n,i)=>line(n,[red,blue,green][i],['square','diamond','triangle'][i],'solid',{markerEvery:10,markerOffset:[4,7,1][i]})),{x:[0,1,.2],y:[0,1,.2],yLabel:'RMSE'}),
  recipe(7,'多通道读数与估计','prediction',['A','B','C'].flatMap((n,i)=>[solid('读数 '+n,['#cb0505','#006bac','#008c5f'][i]),solid('估计 '+n,['#e96969','#339de2','#33c999'][i],'dashdot')]),{x:[0,1,.2],paper:{legendColumns:2,legendSample:60},legend:{position:'top-right',fontSize:32}}),
  recipe(8,'四通道分阶段对比','stage',stage,{x:[.5,6.5,1],y:[0,8e-3,.002],xLabel:'试验阶段',yLabel:'区间宽度',paper:{legendColumns:2,exponent:-3,top:8},legend:{position:'bottom-right'}}),
  recipe(9,'两路信号与求和','control',[solid('分量 A',green,'dashdot'),solid('分量 B',blue,'dashed'),solid('总量',red)],{yLabel:'幅值 (V)'}),
  recipe(10,'两组偏差对照','comparison',[line('方案 A',blue,'square','solid',{legendRank:2}),line('方案 B',red,'triangle','solid',{legendRank:1})],{yLabel:'测量偏差'}),
  recipe(11,'双曲线对比','trace',[line('试验一'),line('试验二',blue,'square')]),
  recipe(12,'分位区间填色','interval',[
    solid('下分位','#2f83ba','solid',{paperRole:'lower',legendRank:0,width:1.4}),
    solid('上分位','#2f83ba','solid',{paperRole:'upper',legendRank:0,width:1.4}),
    solid('实测值',black,'solid',{paperRole:'observed',legendRank:1,optional:true}),
    solid('中位线','#da1f23','dashed',{paperRole:'center',legendRank:3,optional:true})
  ],{paper:{legendColumns:2,legendSample:45,coverage:true},legend:{position:'top-left',fontSize:30},yLabel:'观测值'}),
  recipe(13,'多通道电压','trace',trio.map((s,i)=>({...s,markerEvery:10,markerOffset:i*3,width:3.45,markerSize:13.5,markerStroke:1.65})),{
    x:[0,12,2],y:[0,5,1],xLabel:'时间 (s)',yLabel:'电压 (V)',heightMM:61.08,
    axes:{gridColor:'#bfc2c5',fontSize:37.8,labelSize:40,gridWidth:1.2,minorWidth:1.04,minorColor:'#c9cbce',minorDash:2.4,minorGap:3.4},
    paper:{left:16.35,right:4.49,top:6.87,bottom:14,xTitleY:96.15,legendSample:91,legendWidth:32.8,legendHeight:27.2,yTitleX:6.5},
    legend:{fontSize:38.5,borderWidth:1.3,borderColor:'#696969',shadowSize:8.9,position:'custom',x:0,y:0}
  }),
  recipe(14,'分段采集 · 横轴断轴','broken',[
    line('基准','#131313','square','solid',{markerEvery:10,markerSize:12,markerStroke:1.6,width:3.6}),
    line('方案 A','#ed2227','circle','solid',{markerEvery:10,markerSize:13,markerStroke:1.55,width:3.6}),
    line('方案 B','#0068ba','triangle','solid',{markerEvery:10,markerSize:14,markerStroke:1.6,width:3.6})
  ],{x:[0,12,1],y:[0,12,2],xLabel:'时间 (s)',yLabel:'电流 (mA)',axisBreak:{enabled:true,from:3,to:9},
    heightMM:61.73,
    axes:{xFormat:'fixed',digits:0,gridColor:'#b7babc',fontSize:37,labelSize:40,gridWidth:1.25,minorWidth:1.08,minorColor:'#c9cbce',minorDash:2.3,minorGap:3.6},
    paper:{left:15.4,right:5.7,top:5.45,bottom:16.36,breakGap:52,bridgeGrid:true,legendSample:86,legendWidth:33.5,legendHeight:26.9,yTitleX:5.3,xTitleY:95.9},
    legend:{fontSize:39,borderWidth:1.3,borderColor:'#818181',shadowSize:8.6,position:'custom',x:8,y:8}
  })
];

export const paperFigures=[...personalFigures,...generalFigures.slice(-2),...generalFigures.slice(0,-2)];
export const kindNames={trace:'时间序列',broken:'横轴分段',loss:'对数损失',prediction:'实测与预测',rmse:'逐步误差',node:'预测节点',stage:'阶段统计',interval:'分位区间',deviation:'中位数偏差',response:'输入与输出',control:'分量与合计',comparison:'误差比较'};
export function figureCode(spec){
  if(!spec.fig)return '通用 '+spec.id.slice(-2);
  const groupCount=personalFigures.filter(v=>v.fig===spec.fig&&!v.alternate).length;
  return '图'+spec.fig+(groupCount===1?'':'('+String.fromCharCode(96+spec.panel)+')')+(spec.alternate?' '+(spec.alternateLabel||'备选'):'');
}
export const figureName=spec=>figureCode(spec)+' · '+spec.name;
const key=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s_()（）·-]+/g,'');
const base=s=>String(s||'').split(/[\\/]/).pop().replace(/\.[a-z\d]+$/i,'');
const valid=Number.isFinite;
export function searchFigures(specs,query){
  const words=String(query).trim().split(/\s+/).map(key).filter(Boolean);
  return specs.filter(s=>{
    const text=key([figureName(s),s.group,s.id,s.axes.yLabel,s.axes.xLabel,s.filename,kindNames[s.paper.kind],s.paper.layers.length>1?'分层 纵轴断轴':'',s.paper.kind==='broken'?'断轴':'',...s.columns,...s.series.map(q=>q.name)].join('|'));
    return words.every(w=>text.includes(w));
  });
}
export function requiredRoles(spec){
  return [{yColumn:0,name:spec.axes.xLabel,axis:'X'},...spec.series];
}

export function matchFigures(dataset,catalog=personalFigures){
  const names=dataset.columns.map(key), path=dataset.name||'',name=key(base(path));
  const matches=[];
  for(const spec of catalog){
    if(spec.generic)continue;
    const needed=requiredRoles(spec).filter(s=>!s.optional).map(s=>key(spec.columns[s.yColumn]));
    if(!needed.every(s=>names.includes(s)))continue;
    const exact=key(base(spec.filename))===name, group=path.includes('图'+spec.fig+'_');
    const table=spec.tableKey&&spec.tableKey===dataset.tableKey;
    matches.push({spec,score:(table?200:0)+(group?100:0)+(exact?30:0)+(names.length===spec.columns.length?10:0)+needed.length});
  }
  matches.sort((a,b)=>b.score-a.score);
  return matches.filter(m=>m.score===matches[0].score).map(m=>m.spec);
}

// Always assign unambiguous header matches first so positional fallbacks
// never take a column belonging to a different variable.
export function suggestMapping(spec,dataset){
  const roles=requiredRoles(spec),names=dataset.columns.map(key),used=new Set(),mapping={};
  for(const s of roles){
    const aliases=[spec.columns[s.yColumn],s.name].map(key);
    if(s.paperRole==='lower')aliases.push('q20','下界','lower','p20');
    if(s.paperRole==='upper')aliases.push('q80','上界','upper','p80');
    if(s.paperRole==='observed')aliases.push('实测','实测值','observed','actual');
    if(s.paperRole==='center')aliases.push('中位数','q50','median');
    const found=aliases.map(alias=>names.findIndex((n,i)=>!used.has(i)&&n===alias)).find(i=>i!==-1)??-1;
    if(found!==-1){mapping[s.yColumn]=found;used.add(found);}
  }
  const exact=roles.every(s=>s.optional||mapping[s.yColumn]!==undefined);
  for(const s of roles){
    if(mapping[s.yColumn]!==undefined)continue;
    const idx=names.findIndex((name,i)=>!used.has(i)&&!/(?:标志|段号|序号|flag|segment)/.test(name));
    if(idx!==-1&&!s.optional){mapping[s.yColumn]=idx;used.add(idx);}
    else mapping[s.yColumn]='';
  }
  return {mapping,exact};
}

function xLimits(rows,col){
  let min=Infinity,max=-Infinity;
  for(const row of rows)if(valid(row[col])){min=Math.min(min,row[col]);max=Math.max(max,row[col]);}
  return [min,max];
}

export function applyFigure(spec,dataset,options={}){
  const rec=structuredClone(spec),{axes,legend,figure,paper}=rec;
  const suggestion=suggestMapping(spec,dataset);
  const mapping=options.mapping||suggestion.mapping;
  const fixed=options.fixed??(!rec.generic&&suggestion.exact);
  const x=mapping[0],used=new Set([x]);
  if(!Number.isInteger(x)||x<0||x>=dataset.columns.length)throw new Error('请选择横坐标列。');
  const [xmin,xmax]=xLimits(dataset.rows,x);
  const series=[];
  for(const src of rec.series){
    const y=mapping[src.yColumn];
    if(src.optional&&(y===''||y===undefined||y===null))continue;
    if(!Number.isInteger(y)||y<0||y>=dataset.columns.length)throw new Error('请选择「'+src.name+'」对应的数据列。');
    if(used.has(y))throw new Error('每个变量请分配不同的数据列。');
    used.add(y);
    const s={...src,id:'plot-'+src.yColumn,xColumn:x,yColumn:y,visible:true};
    const ok=dataset.rows.some(row=>valid(row[x])&&valid(row[y])&&(axes.yScale!=='log'||row[y]>0));
    if(!ok)throw new Error('「'+dataset.columns[y]+'」缺少有效 XY 配对'+(axes.yScale==='log'?'，对数轴要求正值':'')+'。');
    if(options.columnNames)s.name=dataset.columns[y];
    if((!fixed||dataset.name.startsWith('模拟数据 · '))&&s.markerEvery>1){
      const count=paper.kind==='rmse'?10:paper.kind==='broken'?22:rec.id==='style-13'?36:24;
      const step=Math.max(1,Math.round(dataset.rows.length/count));
      s.markerOffset=Math.round(step*(s.markerOffset??0)/s.markerEvery);s.markerEvery=step;
    }
    series.push(s);
  }
  if(!series.length)throw new Error('模板需要至少一列可绘制的纵坐标。');
  const lower=series.find(s=>s.paperRole==='lower'),upper=series.find(s=>s.paperRole==='upper');
  if(lower&&upper&&!dataset.rows.some(row=>valid(row[x])&&valid(row[lower.yColumn])&&valid(row[upper.yColumn])&&row[lower.yColumn]<=row[upper.yColumn]))
    throw new Error('没有有效的上下界配对，请核对下界、上界及数据行。');
  if(rec.partialCoverage||!fixed&&paper.coverage)paper.coverageLabel='片段覆盖率';
  paper.id=rec.id;paper.label=figureName(spec);
  const axisBreak={...rec.axisBreak};
  if(!fixed){
    for(const k of ['xMin','xMax','xStep'])axes[k]='';
    for(const layer of paper.layers)for(const k of ['yMin','yMax','yStep','first'])layer[k]='';
    axes.xFormat='auto';
    if(axes.yScale!=='log')axes.yFormat='auto';
    if(paper.kind==='node')for(const n of paper.nodes)n.x=+(xmin+(xmax-xmin)*n.x).toPrecision(12);
    if(axisBreak.enabled&&!(xmin<axisBreak.from&&xmax>axisBreak.to))axisBreak.enabled=false;
  }
  for(const k of ['yMin','yMax','yStep'])axes[k]=paper.layers[0][k];
  if(rec.generic&&options.columnNames){
    axes.xLabel=dataset.columns[x];
    if(series.length===1&&paper.kind!=='loss')axes.yLabel=series[0].name;
  }
  if(!series.some(s=>s.paperRole==='observed'))paper.coverage=false;
  return validateProject({schemaVersion:1,projectName:options.projectName||figureName(spec),dataset,
    template:'custom',palette:'reference',title:rec.title,chartType:'line-scatter',series,axisBreak,figure:{...figure,dpi:600},paper,
    layout:{mode:'single',shareX:true,panelLabels:false},
    axes:{fontFamily:'Times New Roman, SimSun, 宋体, serif',axisColor:'#000000',tickColor:'#000000',titleColor:'#000000',labelColor:'#000000',...axes},
    legend:{border:true,borderColor:'#000000',textColor:'#000000',opacity:1,shadow:true,...legend}});
}

// Reproducible synthetic data for layout previews only. These values never
// stand in for the user's data when a template is applied.
export function makeFigureDemo(spec){
  const {paper:p,axes:a}=spec,kind=p.kind;
  // These standalone examples are mathematical signals. No measurements,
  // saved projects or user-supplied labels are read to produce the samples.
  if(spec.id==='style-13'||spec.id==='style-14'){
    const split=spec.id==='style-14',rows=[];
    const sigmoid=z=>1/(1+Math.exp(-z));
    const put=(x,y)=>rows.push([x,...y].map(v=>+v.toFixed(6)));
    if(!split){
      for(let i=0;i<=240;i++){
        const x=i/20;
        put(x,[0,1,2].map(j=>{
          const pulse=sigmoid(4*(x-4.65-.32*j))-.72*sigmoid(3.2*(x-8.8-.32*j));
          const ripple=.105*Math.sin(3*x+j*.8)+.04*Math.cos(8.5*x+j);
          return .48+.35*j+(1.62+.69*j)*pulse+ripple;
        }));
      }
    }else{
      for(const start of [0,9]){
        if(start)rows.push([null,null,null,null]);
        for(let i=0;i<=60;i++){
          const t=i/20;
          const baseline=start?6.7+2.3*(1-Math.exp(-1.6*t)):2.1+2.2*Math.exp(-1.1*t);
          put(start+t,[baseline+.12*Math.sin(6*t),baseline+.55+.49*Math.sin(1.8*t),baseline-.44+.27*Math.cos(2.4*t)]);
        }
      }
    }
    return {name:'模拟数据 · '+figureName(spec),synthetic:true,columns:[...spec.columns],rows};
  }
  const N=kind==='stage'?Math.max(3,Math.floor(a.xMax)):kind==='rmse'?100:kind==='prediction'?101:kind==='broken'?321:241;
  const rows=[];
  for(let i=0;i<N;i++){
    const t=i/(N-1),x=kind==='stage'?i+1:kind==='loss'?Math.max(1,a.xMax*t):a.xMin+(a.xMax-a.xMin)*t;
    if(spec.axisBreak.enabled&&x>spec.axisBreak.from&&x<spec.axisBreak.to)continue;
    const row=new Array(spec.columns.length).fill(null);row[0]=+x.toPrecision(9);
    for(let j=0;j<spec.series.length;j++){
      const s=spec.series[j],l=p.layers[s.panel||0],d=l.yMax-l.yMin;
      const wave=(t,offset=0)=>Math.sin(t*8+offset)*.225+Math.cos(t*16.8+offset)*.06+.02*Math.sin(t*54+offset);
      let pos=.5+wave(t,.37*j)+.135*(j-(spec.series.length-1)/2)+.014*Math.sin(121*t+2*j);
      if(kind==='prediction')pos=.5+wave(t,Math.floor(j/2)*2.6)+(j%2?t*.09*Math.sin(t*6.5+j):0);
      if(kind==='rmse')pos=.04+.7*(1-.23*j)*t**.76+.05*Math.sin((j+3)*3.4*t);
      if(kind==='response')pos=.5+wave(Math.max(0,t-(j%2)*.03),j>=2?2:0)+(j%2?.013*Math.sin(80*t):0);
      if(kind==='stage')pos=.49+.18*Math.sin(i*1.52+j*.8)+(j-1.5)*.1;
      if(kind==='node')pos=.46+.24*Math.cos(t*7+s.panel*3)+.09*Math.sin(t*15);
      if(kind==='control'){
        const first=.21*Math.sin(8*t),second=.11*Math.sin(13*t);
        pos=.5+[first,second,first+second][j];
      }
      let value=l.yMin+d*pos;
      if(kind==='loss')value=2.5*Math.exp(-t*11)+.0035+(Math.sin(t*75)+1.3)*.045*Math.exp(-t*3)+.008*(1+Math.sin(403*t))**3;
      if(s.paperRole==='nominal')value=60;
      if(kind==='interval'||kind==='deviation'){
        const center=kind==='interval'?l.yMin+d*(.39+.55*wave(t)):0,spread=d*(.075+.024*Math.sin(14*t));
        value=({lower:center-spread,upper:center+spread,center,observed:center+d*(.082*Math.sin(t*77)+.038*Math.cos(t*21)+.023*Math.sin(t*237))})[s.paperRole];
      }
      row[s.yColumn]=+value.toPrecision(9);
    }
    rows.push(row);
  }
  return {name:'模拟数据 · '+figureName(spec),synthetic:true,columns:[...spec.columns],rows};
}
