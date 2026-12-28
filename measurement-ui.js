import {datasetToCSV,validateProject} from './data-core.js';
import {renderPlot} from './plot-engine.js';
import {downloadBlob} from './export-utils.js';
import {extentFor,measureSeries,findExtrema,stepResponse,rangeProject} from './measurement-core.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(7)):'—';
const field=(k,label,v='',hint='')=>`<label><span>${label}</span><input type="number" step="any" aria-label="${label}" class="form-control" data-ms="${k}" value="${v}" placeholder="${hint}"></label>`;
const tabs=[['stats','区间统计'],['peaks','寻峰与谷'],['step','阶跃响应']];
const statNames={count:'有效点数',missing:'缺失 Y',mean:'均值',std:'样本标准差',rms:'均方根 RMS',peakToPeak:'峰峰值',min:'最小值',max:'最大值',minX:'最小值处 X',maxX:'最大值处 X',area:'梯形积分',duration:'累计有效 ΔX',median:'中位数',segments:'连续段数'};
const stepNames={initial:'初值',target:'目标值',rise:'10%–90% 响应时间',settling:'调节时间',overshoot:'超调量 (%)',peak:'方向峰值',peakTime:'至峰时间',steadyError:'目标值 − 末值',t10:'到达 10% 用时',t90:'到达 90% 用时',tolerance:'稳态带宽 (%)',settledSamples:'末段带内点数'};
const metrics=(names,report)=>`<div class="ms-values">${Object.entries(names).map(([k,n])=>`<div><span>${n}</span><b title="${report[k]??''}">${fmt(report[k])}</b></div>`).join('')}</div>`;
const number=(el,empty='')=>el.validity.badInput?NaN:el.value===''?empty:el.valueAsNumber;
const download=(dataset,name)=>downloadBlob(new Blob([datasetToCSV(dataset)],{type:'text/csv;charset=utf-8'}),name.replace(/[<>:"/\\|?*]/g,'_').slice(0,120)+'.csv');

export function openMeasurement(api){
 const p=api.getState(),ds=p.dataset;
 const choices=p.series.filter(s=>{
   if(!s.visible)return false;
   try{extentFor(ds,s);return true;}catch{return false;}
 });
 if(!choices.length){api.notify('请至少显示一条包含两个不同 X 位置的曲线。',true);return;}
 let series=choices.find(s=>s.id===api.selected?.id)||choices[0];
 let mode='stats',selection,report,peaks,step,sampleXs,limits,svg,area,drag,timer;
 const nav=tabs.map(([k,n])=>`<button data-ms-tab="${k}" aria-pressed="${mode===k}">${n}</button>`).join('');
 api.openModal(`<section class="measure-layout">
 <header class="modal-header"><div><h2>区间测量</h2><p>横向拖选一段曲线，或输入精确范围。使用原始采样点，包含断轴隐藏的数据。</p></div><button class="icon-button" aria-label="关闭" data-action="close-modal">✕</button></header>
 <div class="ms-body"><section class="ms-main">
   <div class="ms-toolbar"><label><span>测量曲线</span><select class="form-control" data-ms="series" aria-label="测量曲线">${choices.map(s=>`<option value="${s.id}" ${series===s?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>
   ${field('from','X 起点')}${field('to','X 终点')}<button class="button soft" data-ms-op="reset">全段</button></div>
   <div class="ms-canvas"></div>
   <div class="ms-band"><span data-ms-status></span><button class="text-button" data-ms-op="samples">导出片段 CSV</button></div>
   <div data-ms-inputs></div>
   <p class="ms-explain"></p>
 </section><aside class="ms-results"><nav>${nav}</nav><div data-ms-report></div></aside></div>
 <footer class="modal-footer"><div class="ms-alert" role="status"></div><div><button class="button ghost" data-ms-op="export">导出测量结果</button>
 <button class="button soft" data-ms-op="inset">添加局部放大</button><button class="button primary" data-ms-op="zoom">仅显示此段</button></div></footer>
 </section>`,{wide:true});
 const root=document.querySelector('.measure-layout'),q=selector=>root.querySelector(selector);
 root.closest('dialog').className='modal-measure';
 const control=k=>q('[data-ms="'+k+'"]'),read=(k,d)=>number(control(k),d);
 const message=s=>q('.ms-alert').textContent=s;
 const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
 const xpos=x=>area.x+(x-area.xMin)/(area.xMax-area.xMin)*area.w;
 const ypos=y=>area.y+area.h-(y-area.yMin)/(area.yMax-area.yMin)*area.h;
 function preview(){
   limits=extentFor(ds,series);sampleXs=[];
   for(const r of ds.rows)if(Number.isFinite(r[series.xColumn])&&Number.isFinite(r[series.yColumn]))sampleXs.push(r[series.xColumn]);
   sampleXs.sort((a,b)=>a-b);
   const project=validateProject({schemaVersion:1,dataset:ds,chartType:p.chartType==='scatter'?'scatter':'line',series:[{id:'measuring',name:series.name,xColumn:series.xColumn,yColumn:series.yColumn,color:series.color,marker:'circle',width:2.1,markerSize:5}],legend:{show:false},axes:{xLabel:ds.columns[series.xColumn],yLabel:ds.columns[series.yColumn],fontSize:17,labelSize:18}});
   const box=q('.ms-canvas');
   box.innerHTML=renderPlot(project,{width:900,height:420,interactive:true,clean:true});
   svg=box.firstElementChild;
   const hit=svg.querySelector('[id^="plot-hit-area"]'),d=hit.dataset;
   area={x:+d.x,y:+d.y,w:+d.width,h:+d.height,xMin:+d.xMin,xMax:+d.xMax,yMin:+d.yMin,yMax:+d.yMax};
   hit.remove();for(const el of svg.querySelectorAll('[data-edit]'))el.removeAttribute('data-edit');
   svg.insertAdjacentHTML('beforeend','<g class="ms-marks" pointer-events="none"></g>');
   setRange(limits.from,limits.to);update();
 }
 function setRange(from,to){control('from').value=from;control('to').value=to;}
 function marks(from,to,dots=[],line){
   const x0=clamp(xpos(from),area.x,area.x+area.w),x1=clamp(xpos(to),area.x,area.x+area.w);
   const y0=area.y,h=area.h;
   let body=`<rect x="${x0}" y="${y0}" width="${Math.max(0,x1-x0)}" height="${h}" fill="#30876d" fill-opacity=".075"/>`;
   for(const x of [x0,x1])body+=`<path d="M${x},${y0}v${h}" stroke="#0d8669" stroke-width="2" stroke-dasharray="6 4"/><rect x="${x-4}" y="${y0+h/2-15}" width="8" height="30" rx="3" fill="#0d8669"/>`;
   if(Number.isFinite(line)&&line>=area.yMin&&line<=area.yMax)body+=`<path d="M${x0},${ypos(line)}H${x1}" stroke="#984e17" stroke-dasharray="7 4" stroke-width="1.9"/>`;
   for(const pt of dots.slice(0,100))if(pt)body+=`<circle cx="${xpos(pt.x)}" cy="${ypos(pt.y)}" r="5.6" stroke="#fff" stroke-width="2" fill="#be501c"/>`;
   q('.ms-marks').innerHTML=body;
 }
 function form(){
   for(const b of root.querySelectorAll('[data-ms-tab]'))b.setAttribute('aria-pressed',String(b.dataset.msTab===mode));
   q('[data-ms-inputs]').innerHTML=mode==='stats'?'':mode==='peaks'?`<div class="ms-options">
    <label><span>识别方向</span><select class="form-control" data-ms="kind" aria-label="识别方向"><option value="max">局部峰值</option><option value="min">局部谷值</option></select></label>
    ${field('prominence','最小突出度',0)}${field('distance','最小 X 间隔',0)}${field('threshold','幅值阈值','','不限')}</div>`:
    `<div class="ms-options">${field('initial','初始值','','首点')}${field('target','目标值','','尾部 10% 中位数')}${field('tolerance','稳态带宽 (%)',2)}</div>`;
   q('.ms-explain').textContent=mode==='stats'?'橙点标出最大和最小值，虚线为均值。均值、标准差和 RMS 按样本计算。梯形积分按实际 X 间距计算，缺失处断开。只改变显示范围，工作表保持完整。':mode==='peaks'?'突出度按峰顶到两侧基底中较高一侧计算，谷值取反计算。平台取中间点，偶数取靠前的点。按幅值和突出度筛选，再在每个连续段内优先保留较高峰或较低谷。橙点最多预览 100 个。':'请将起点对准阶跃开始时刻。时间按首个入选 X 的相对值计算，10% 和 90% 的穿越时刻用线性插值。调节时间取进入稳态带且到片段结束始终在带内的首个样本。虚线为目标值，推荐填写已知目标。';
 }
 function update(){
   clearTimeout(timer);report=peaks=step=selection=null;message('');
   const results=q('[data-ms-report]'),status=q('[data-ms-status]');
   status.textContent='';q('.ms-marks').innerHTML='';
   const from=read('from'),to=read('to');
   try{
     const m=measureSeries(ds,series,from,to);
     if(!m.count)throw Error('所选区间没有有效点，请调整范围。');
     selection=m;
     status.textContent=`${m.count.toLocaleString()} 个采样点 · ${m.segments} 段 · 首末 X 为 ${fmt(m.points[0].x)} 和 ${fmt(m.points.at(-1).x)}`;
     marks(from,to);
     if(mode==='stats'){
       report={...m,minX:m.minPoint.x,maxX:m.maxPoint.x};
       results.innerHTML=metrics(statNames,report);
       marks(from,to,[m.minPoint,m.maxPoint],m.mean);
       if(!m.sorted)message('横坐标不严格递增，已停用积分和有效时长。');
       else if(m.count<2)message('区间内只有一个点，部分指标无定义。');
     }else if(mode==='peaks'){
       const params={kind:control('kind').value,prominence:read('prominence',0),distance:read('distance',0),threshold:read('threshold')};
       peaks=findExtrema(m,params);
       report=params;
       marks(from,to,peaks,params.threshold);
       results.innerHTML=`<div class="ms-peak-count">${peaks.length} 处${params.kind==='max'?'峰值':'谷值'}${peaks.length>100?' · 导出含全部结果':''}</div><table class="data-table"><thead><tr><th>行号</th><th>X</th><th>Y</th><th>突出度</th></tr></thead><tbody>${peaks.slice(0,100).map(t=>`<tr><td>${t.row}</td><td>${fmt(t.x)}</td><td>${fmt(t.y)}</td><td>${fmt(t.prominence)}</td></tr>`).join('')}</tbody></table>`;
       if(!peaks.length)message('未找到满足条件的峰谷，端点不参与识别。');
     }else{
       step=stepResponse(m,{initial:read('initial'),target:read('target'),tolerance:read('tolerance',2)});
       report=step;
       results.innerHTML=metrics(stepNames,step);
       marks(from,to,[],step.target);
       if(step.settledSamples<3)message('末段稳态带内少于 3 个点，请延长片段或确认目标值。');
       else if(step.tailSize)message('目标值由最后 '+step.tailSize+' 个采样点估计，请核对。');
     }
   }catch(err){results.innerHTML='<p class="pb-empty">'+esc(err.message)+'</p>';message('请调整选段或参数。');}
   for(const b of root.querySelectorAll('[data-ms-op]')){
     const op=b.dataset.msOp;
     b.disabled=op==='reset'?false:op==='export'?!report||mode==='peaks'&&!peaks?.length:!selection;
   }
 }
 function exportResult(){
   const {from,to}=selection,head=['曲线','横坐标','选取起点','选取终点'],prefix=[series.name,ds.columns[series.xColumn],from,to];
   if(mode==='peaks'){
     download({columns:[...head,'峰谷','幅值阈值','最小突出度','最小间距','原表行号','X','Y','突出度'],rows:peaks.map(pt=>[...prefix,report.kind==='max'?'峰':'谷',report.threshold,report.prominence,report.distance,pt.row,pt.x,pt.y,pt.prominence])},series.name+'_峰谷');return;
   }
   const fields=mode==='stats'?statNames:stepNames;
   const extra=mode==='step'?['目标估计的末段点数','参考时刻 X']:[];
   download({columns:[...head,...Object.values(fields),...extra],rows:[[...prefix,...Object.keys(fields).map(k=>report[k]),...(extra.length?[step.tailSize,selection.points[0].x]:[])]]},series.name+'_'+tabs.find(t=>t[0]===mode)[1]);
 }
 const box=q('.ms-canvas');
 function xValue(e){
    const loc=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const value=area.xMin+(loc.x-area.x)/area.w*(area.xMax-area.xMin);
    let lo=0,hi=sampleXs.length-1;
    while(lo<hi){const k=(lo+hi)>>1;if(sampleXs[k]<value)lo=k+1;else hi=k;}
    return lo&&value-sampleXs[lo-1]<sampleXs[lo]-value?sampleXs[lo-1]:sampleXs[lo];
 }
 box.onpointerdown=e=>{
   if(e.button!==0||drag)return;
   const x=xValue(e),a=read('from'),b=read('to'),dx=(area.xMax-area.xMin)*15/area.w;
   const anchor=Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-x)<=dx?b:Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(b-x)<=dx?a:x;
   drag={anchor,id:e.pointerId};box.setPointerCapture(e.pointerId);e.preventDefault();
 };
 box.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return;
   const x=xValue(e),a=drag.anchor;if(x===a)return;
   const from=Math.min(x,a),to=Math.max(x,a);
   setRange(from,to);marks(from,to);clearTimeout(timer);timer=setTimeout(update,65);
 };
 box.onpointerup=box.onpointercancel=e=>{if(drag?.id===e.pointerId){drag=null;update();}};
 root.addEventListener('input',e=>{
   if(!e.target.dataset.ms)return;
   if(e.target===control('series')){series=choices.find(s=>s.id===e.target.value);form();preview();return;}
   clearTimeout(timer);timer=setTimeout(update,120);
 });
 root.addEventListener('change',e=>{if(e.target.dataset.ms&&e.target!==control('series'))update();});
 root.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b||b.disabled)return;
   if(b.dataset.msTab){mode=b.dataset.msTab;form();update();return;}
   const op=b.dataset.msOp;
   if(!op)return;
   try{
    if(op==='reset'){setRange(limits.from,limits.to);update();return;}
    update();if(!selection||b.disabled)return;
    if(op==='export')exportResult();
    else if(op==='samples'){
      const rows=[];
      for(const run of selection.runs){
        if(rows.length)rows.push([null,null]);
        for(const pt of run)rows.push([pt.x,pt.y]);
      }
      download({columns:[ds.columns[series.xColumn],ds.columns[series.yColumn]],rows},series.name+'_选取样本');
    }else{
      const next=rangeProject(p,series,selection.from,selection.to,op);
      api.apply(next);api.closeModal();api.notify(op==='zoom'?'已显示所选区间，原始数据保留。可撤销恢复。':'已在画布中添加局部放大。');
    }
   }catch(err){message(err.message);}
 });
 form();preview();
}
