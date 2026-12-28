import {applyReferenceDetails,enableShadow} from './grid-legend.js';
import {isArrayFile} from './array-import.js';
import {attachDragEditing} from './drag-edit.js';
import {openReplacement} from './replacement-ui.js';
import {createAutoSave,recoverProject,openArchive} from './project-storage.js';
import {openMeasurement} from './measurement-ui.js';
import {styleFromProject,validStoredTemplate,applyStoredTemplate} from './styles-core.js';
import {reviewMarkup} from './figure-review.js';
import {openAlignment} from './alignment-ui.js';
import {recordStep,stepCaption} from './pipeline.js';
import { openBoard } from './board-ui.js';
import { paperFigures,figureName,matchFigures } from './paper-templates.js';
import { openPaperLibrary } from './paper-ui.js';
import { parseDelimited, parseMatrix, makeDemoDataset, datasetToCSV, validateProject } from './data-core.js';
import { renderPlot, getPlotBounds } from './plot-engine.js';
import { inspectSpreadsheet, parseSpreadsheet } from './excel-import.js';
import { downloadBlob, exportFigure,createFigureBlob } from './export-utils.js';
import { openProcessing } from './processing-ui.js';
import { openFigureEditor } from './figure-editor.js';
import { openAnalysis } from './analysis-ui.js';
import { openWorksheet } from './worksheet-ui.js';
import { openBatch } from './batch-ui.js';

const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => [...root.querySelectorAll(q)];
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone = value => structuredClone(value);
// Datasets are immutable after import; history only copies editable configuration.
const snapshot = value => {const {dataset,...config}=value;return {...clone(config),dataset};};
const icons = {
 upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>', folder:'<path d="M3 7h7l2 2h9v11H3zM3 7V4h7l2 3h7v2"/>',save:'<path d="M4 3h14l3 3v15H3V3zM7 3v6h10V3M7 21v-8h10v8"/>',download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6zM8 12l3 3 5-6"/>', chart:'<path d="M4 3v17h17M7 15l4-6 4 3 5-7"/>',table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16"/>', undo:'<path d="m9 5-5 5 5 5M4 10h9c8 0 9 10 2 10"/>', redo:'<path d="m15 5 5 5-5 5m5-5h-9c-8 0-9 10-2 10"/>',crop:'<path d="M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4"/><rect x="8" y="8" width="8" height="8" rx="1"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',plus:'<path d="M12 5v14M5 12h14"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',eyeOff:'<path d="m3 3 18 18M9 5c6-2 13 7 13 7l-3 3M6 6c-3 2-4 6-4 6s4 7 10 7c2 0 4-1 5-2"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',line:'<path d="m3 18 6-9 6 4 6-9"/>',scatter:'<circle cx="5" cy="17" r="1.8"/><circle cx="10" cy="10" r="1.8"/><circle cx="15" cy="13" r="1.8"/><circle cx="20" cy="5" r="1.8"/>', 'line-scatter':'<path d="m4 18 6-9 5 4 6-9"/><circle cx="4" cy="18" r="1.6" fill="white"/><circle cx="10" cy="9" r="1.6" fill="white"/><circle cx="15" cy="13" r="1.6" fill="white"/><circle cx="21" cy="4" r="1.6" fill="white"/>',bar:'<path d="M3 21h19M5 21V11h3v10m3 0V4h3v17m3 0v-8h3v8"/>',file:'<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h8"/>',chevron:'<path d="m9 5 7 7-7 7"/>',check:'<path d="m5 12 5 5 9-11"/>',palette:'<path d="M12 3a9 9 0 1 0 0 18c4 0 1-4 3-5s6 0 6-5a9 9 0 0 0-9-8"/><circle cx="8" cy="8" r="1"/><circle cx="14" cy="7" r="1"/><circle cx="6" cy="13" r="1"/><circle cx="18" cy="11" r="1"/>',trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.chart}</svg>`;
const palettes = [
 {id:'journal',name:'经典期刊',tag:'推荐',colors:['#347c9c','#d97559','#579b87','#a492b3','#d7b56d','#596a79'],note:'沉稳、清晰，适合多曲线对比与日常科研。'},
 {id:'nature',name:'自然科学',tag:'柔和',colors:['#4b8b83','#df8e78','#789bb8','#c8b16c','#9b8cad','#6f7969'],note:'低饱和度的冷暖搭配，适合简洁的论文版面。'},
 {id:'accessible',name:'色觉友好',tag:'Okabe–Ito',colors:['#0072b2','#d55e00','#009e73','#cc79a7','#e69f00','#56b4e9'],note:'建议搭配不同标记与线型，让曲线更易辨认。'},
 {id:'reference',name:'明晰三原色',tag:'高对比',colors:['#1674b8','#e24a45','#12a477','#984ea3','#db9e20','#4d4d4d'],note:'参考经典科研曲线，适合多通道数据和实验对比。'},
 {id:'mono',name:'黑白印刷',tag:'灰度',colors:['#242424','#626262','#969696','#424242','#b2b2b2','#777777'],note:'自动搭配线型与标记，兼顾黑白打印与复印。'},
 {id:'vivid',name:'清晰对照',tag:'明亮',colors:['#617bb6','#d88f53','#63a388','#ba7e98','#a5a25a','#7d98a3'],note:'色彩区分均衡，适合多组实验数据。'}
];
const templateDefs = [
 {id:'classic',name:'经典期刊',note:'四边框 · 内向刻度 · 折线散点',type:'line-scatter',palette:'journal',grid:true,frame:true},
 {id:'minimal',name:'简洁论文',note:'开放坐标 · 轻量网格 · 清晰线条',type:'line',palette:'nature',grid:false,frame:false},
 {id:'contrast',name:'实验对比',note:'高对比配色 · 空心标记',type:'line-scatter',palette:'reference',grid:true,frame:true},
 {id:'scatter',name:'离散观测',note:'独立散点 · 展示原始数据',type:'scatter',palette:'accessible',grid:true,frame:false},
 {id:'mono',name:'黑白印刷',note:'灰阶线型 · 区分不同曲线',type:'line-scatter',palette:'mono',grid:false,frame:true},
 {id:'bar',name:'分组柱状',note:'并列对照 · 比较各组数据',type:'bar',palette:'journal',grid:true,frame:false}
];
const TEMPLATE_STORAGE = 'sciplot.templates.v1';
const defaults = () => ({schemaVersion:1,projectName:'模拟 · 电路响应',dataset:makeDemoDataset(),series:[],axes:{xLabel:'时间 (s)',yLabel:'电压 (V)',xMin:0,xMax:30,yMin:0,yMax:5,grid:true,minorTicks:true,frame:true,fontFamily:'Times New Roman, SimSun, 宋体, serif',fontSize:20,labelSize:23,axisWidth:1.35},legend:{show:true,fontSize:20,position:'top-left',border:true,shadow:true},chartType:'line-scatter',inset:{enabled:false,xMin:10,xMax:15,yMin:'',yMax:'',position:'top-right'},axisBreak:{enabled:false,from:12,to:18},title:'',template:'classic',palette:'journal'});
const markers = ['circle','square','triangle','diamond'];
function makeSeries(dataset, x = 0, ys = dataset.columns.map((_,i)=>i).filter(i=>i!==x), colors=palettes[0].colors) {return ys.map((y,i)=>({id:`s-${Date.now()}-${i}`,name:dataset.columns[y],xColumn:x,yColumn:y,color:colors[i%colors.length],width:2.5,dash:'solid',marker:markers[i%markers.length],markerSize:7,visible:true}));}
let state = defaults(); state.series = makeSeries(state.dataset);
let storageWarning=false,restoring=null;
try{
 const saved=recoverProject();
 if(saved?.then)restoring=saved;
 else if(saved){state=saved;$('#saved-status').textContent='已自动保存';}
}catch{storageWarning=true;}
state=validateProject(state);
let customTemplates=[];try {const t=JSON.parse(localStorage.getItem(TEMPLATE_STORAGE)||'[]');if(Array.isArray(t))customTemplates=t.slice(0,20).map(validStoredTemplate).filter(Boolean);}catch{}
let ui={left:'data',right:'style',selectedSeries:state.series[0]?.id,tableOpen:!window.matchMedia('(min-width:901px) and (max-height:930px)').matches,selecting:false,zoom:1};
let history=[],future=[],toastTimer,importContext=null,exportSettings={format:'png',width:2400,filename:state.projectName},parseVersion=0;
function notify(message,error=false){const el=$('#toast');el.textContent=message;el.className=`show${error?' error':''}`;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='',4000);}
const autoSave=createAutoSave(()=>state,(msg,error)=>{
 $('#saved-status').textContent=msg;
 $('#saved-status').classList.toggle('unsaved',!!error);
 if(error)notify('本机存储不可用或空间不足，请用「保存项目」保留数据。',true);
});
function persist(){autoSave.schedule();}
window.addEventListener('pagehide',autoSave.flush);
document.addEventListener('visibilitychange',()=>{if(document.hidden)autoSave.flush();});
function commit(fn,{render=true}={}){const before=snapshot(state),oldFuture=future;history.push(before);future=[];try{fn();state=validateProject(state);if(render)renderAll();if(history.length>24)history.shift();persist();}catch(error){state=before;history.pop();future=oldFuture;if(render)renderAll();persist();throw error;}}
function selectedSeries(){return state.series.find(s=>s.id===ui.selectedSeries)||state.series[0];}

$('#paper-count').textContent=paperFigures.length;
function replaceProject(project){
  commit(()=>{state=validateProject(project);ui.selectedSeries=state.series[0].id;ui.selecting=false;ui.left='data';ui.right='style';});
}
function setScale(zoom){
 ui.zoom=Math.min(3,Math.max(.6,Math.round(zoom*10)/10));
 $('#paper').style.setProperty('--plot-ratio',String(state.figure.widthMM/state.figure.heightMM));
 $('#paper').style.setProperty('--zoom',String(ui.zoom));
 $('#zoom-percent').textContent=Math.round(ui.zoom*100)+'%';
 $('[data-action="zoom-out"]').disabled=ui.zoom<=.6;
 $('[data-action="zoom-in"]').disabled=ui.zoom>=3;
 $('#data-cursor').hidden=true;
}
function showTable(){
 $('#data-preview').classList.toggle('collapsed',!ui.tableOpen);
 $('[data-action="toggle-table"]').setAttribute('aria-expanded',String(ui.tableOpen));
}
function editBoard(projects){
 try{openBoard({getState:()=>state,openModal,closeModal,notify,apply:replaceProject},projects);}
 catch(e){notify(e.message,true);}
}
function stepsInfo(){
 const steps=state.steps||[];
 if(!steps.length)return '';
 return `<details class="step-log"><summary>处理记录 · ${steps.length} 步</summary><ol>${steps.map(s=>`<li>${esc(s.source)} → ${esc(s.output)}<p>${esc(stepCaption(s))}</p></li>`).join('')}</ol><p>可在「批量套图」中按列名重算。</p></details>`;
}
function paperLibrary(options={}){
  importContext=null;parseVersion++;
  openPaperLibrary({getState:()=>state,notify,openModal,closeModal,apply:replaceProject,group:editBoard,importData:id=>openImport(false,id)},options);
}
function clearPaper(target=state){
  if(!target.paper)return;
  delete target.paper;
  const base=validateProject({...defaults(),series:makeSeries(defaults().dataset)});
  target.axes={...base.axes,xLabel:target.axes.xLabel,yLabel:target.axes.yLabel,xMin:'',xMax:'',yMin:'',yMax:''};
  target.legend=base.legend;target.layout=base.layout;target.title='';
  target.inset=base.inset;target.axisBreak=base.axisBreak;
  target.series.forEach(s=>{delete s.paperRole;delete s.markerStroke;delete s.markerOffset;delete s.legendRank;s.panel=0;s.markerEvery=0;});
}
function paperLink(){
  if(state.paper)return `<button class="paper-entry live" data-action="paper-settings"><strong>${esc(state.paper.label)}</strong><small>编辑论文版式、图层与图例 →</small></button>`;
  const matches=matchFigures(state.dataset);
  return `<button class="paper-entry" data-action="paper-library"><strong>${matches.length===1?'套用 '+esc(figureName(matches[0])):'论文模板库'}</strong><small>${matches.length?'已匹配 '+matches.length+' 个模板 · 核对并套用':'按图号或样式查找 · '+paperFigures.length+' 种'}</small></button>`;
}
function importSuggestion(c,ds){
  const wanted=paperFigures.find(v=>v.id===c.paperId);
  const matches=ds?matchFigures(ds):[];
  if(!wanted&&!matches.length)return '';
  const title=wanted?figureName(wanted):matches.length===1?figureName(matches[0]):'表头匹配 '+matches.length+' 个模板，请核对图号';
  return `<div class="paper-import"><div><strong>${esc(title)}</strong><small>${ds?'按模板指定各列，辅助列保留在工作表中。':'导入数据后继续指定曲线与坐标列。'}</small></div>${ds?'<button class="button soft" data-action="import-paper">预览套图</button>':''}</div>`;
}
function editFigure(target={}){openFigureEditor({getState:()=>state,notify,openModal,closeModal,onApply:next=>commit(()=>{state=next;state.template='custom';})},target);}
function editWorksheet(){openWorksheet({getState:()=>state,notify,openModal,closeModal,onApply:result=>{const next=validateProject({...state,...result});commit(()=>{state=next;ui.selectedSeries=state.series[0].id;});}});}
function analyzeData(){openAnalysis({getState:()=>state,getSelectedSeries:()=>selectedSeries(),notify,openModal,closeModal,onApply:result=>{
 const curves=(result.series||[]).map((s,i)=>({id:'analysis-'+Date.now()+'-'+i,color:['#cf6249','#427fa4','#548d6e'][i%3],width:2,marker:'none',markerSize:5,dash:'solid',visible:true,...s}));
 const next={...state,dataset:state.dataset.synthetic?{...result.dataset,synthetic:true}:result.dataset,series:result.replaceDataset?curves:[...state.series,...curves],axes:{...state.axes,...result.axes},inset:{...state.inset,enabled:false},axisBreak:{...state.axisBreak,enabled:false}};
 if(result.replaceDataset||result.replaceView){const axes=result.axes;clearPaper(next);Object.assign(next.axes,axes);}
 if(result.replaceDataset){delete next.steps;next.layout={mode:'single',shareX:false,panelLabels:true};next.annotations=[];Object.assign(next.axes,{xMin:'',xMax:'',yMin:'',yMax:'',y2Min:'',y2Max:'',xScale:'linear',yScale:'linear',xReverse:false,yReverse:false});}
 if(result.replaceView&&!result.replaceDataset){next.series=next.series.map(s=>curves.some(c=>c.id===s.id)?{...s,axis:'left',panel:0}:{...s,visible:false});Object.assign(next.axes,{yMin:'',yMax:'',yScale:'linear',yReverse:false});next.layout={mode:'single',shareX:false,panelLabels:true};next.annotations=[];}
 const checked=validateProject(next);commit(()=>{state=checked;ui.selectedSeries=curves[0]?.id||state.series[0].id;});
 }});}
function processData(){
 openProcessing({getState:()=>state,getSelectedSeries:()=>selectedSeries(),notify,openModal,closeModal,onApply:(result,settings)=>{
  if(settings.addToPlot&&state.series.length>=30)throw new Error('图中已有 30 条曲线。请取消勾选绘图，仅生成结果列，或先移除部分曲线。');
  commit(()=>{
   const step=recordStep(state.dataset,settings.recipe,result);
   state.steps=[...(state.steps||[]),step];
   state.dataset=result.dataset;
   if(settings.addToPlot){
    if(settings.replaceView){clearPaper();state.series.forEach(s=>s.visible=false);state.axes.yLabel=settings.yLabel;}
    const curve=makeSeries(state.dataset,settings.xColumn,[result.columnIndex],['#16715f'])[0];curve.width=2.6;curve.marker='none';
    if(state.paper){curve.panel=selectedSeries()?.panel||0;curve.legendRank=state.series.length+1;curve.markerStroke=1.6;}
    state.series.push(curve);ui.selectedSeries=curve.id;Object.assign(state.axes,{yMin:'',yMax:''});state.inset.enabled=false;
   }
   ui.left='data';ui.right='style';
  });
 }});
}
function options(list,value){return list.map(item=>{const [v,label]=Array.isArray(item)?item:[item,item];return `<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(label)}</option>`;}).join('');}
function selectControl(label,path,list,value){return `<label class="control-label">${label}</label><select class="form-control" data-bind="${path}" aria-label="${label}">${options(list,value)}</select>`;}
function textControl(label,path,value,extra=''){return `<label class="control-label">${label}</label><input class="form-control" data-bind="${path}" aria-label="${label}" value="${esc(value)}" ${extra}>`;}
function toggle(label,path,value){return `<label class="form-row"><span>${label}</span><span class="toggle"><input type="checkbox" data-bind="${path}" aria-label="${label}" ${value?'checked':''}><span></span></span></label>`;}
function rangeControl(label,path,value,min,max,step,unit){const factor=state.figure.widthMM/900*72/25.4;const v=+(value*factor).toFixed(2);return `<label class="control-label">${label}</label><div class="range-wrap"><input type="range" data-bind="${path}" data-physical-points="true" aria-label="${label}" min="${(min*factor).toFixed(2)}" max="${(max*factor).toFixed(2)}" step="0.01" value="${v}"><output>${v} pt</output></div>`;}
function dataTable(dataset,limit=6,xColumns=state.series.map(s=>s.xColumn)){const xs=new Set(xColumns);return `<table class="data-table"><thead><tr><th>#</th>${dataset.columns.map((c,i)=>`<th>${esc(c)}<span class="role-tag">${xs.has(i)?'X':'Y'}</span></th>`).join('')}</tr></thead><tbody>${dataset.rows.slice(0,limit).map((row,i)=>`<tr><td>${i+1}</td>${dataset.columns.map((_,j)=>`<td>${row[j]===null||row[j]===undefined?'—':esc(Number(row[j].toPrecision(7)))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;}
function miniPlot(type='line-scatter',colors=palettes[0].colors){return `<div class="mini-plot"><svg viewBox="0 0 180 70" fill="none"><path d="M20 5v54h148M20 33h148M67 5v54m49-54v54" stroke="#e1e8e3" stroke-width=".7"/><path d="M20 5v54h148" stroke="#97a99d" stroke-width=".8"/>${type==='bar'?colors.slice(0,3).map((c,i)=>`<path d="M${38+i*10} 58V${33-i*7}h7v${25+i*7}M${88+i*10} 58V${23+i*6}h7v${35-i*6}M${138+i*10} 58V${22-i*5}h7v${36+i*5}" fill="${c}"/>`).join(''):colors.slice(0,3).map((c,i)=>`<path d="M21 ${48-i*5} 38 ${45-i*9} 56 ${48-i*6} 74 ${35-i*7} 92 ${41-i*7} 110 ${28-i*8} 128 ${33-i*9} 147 ${23-i*4} 167 ${16-i*6}" stroke="${c}" stroke-width="1.5" ${type==='scatter'?'stroke-dasharray="1 8" stroke-linecap="round"':''}/>${type==='line-scatter'?`<circle cx="74" cy="${35-i*7}" r="2" fill="white" stroke="${c}"/><circle cx="128" cy="${33-i*9}" r="2" fill="white" stroke="${c}"/>`:''}`).join('')}</svg></div>`;}
function renderLeft(){
 $$('.panel-tabs button').forEach(b=>{b.classList.toggle('active',b.dataset.left===ui.left);b.setAttribute('aria-selected',b.dataset.left===ui.left);});
 const el=$('#left-content');
 if(ui.left==='templates'){el.innerHTML=`${paperLink()}<div class="section-label">绘图模板<small>一键套用</small></div>${templateDefs.map(t=>`<button class="template-card ${state.template===t.id?'active':''}" data-template="${t.id}">${miniPlot(t.type,palettes.find(p=>p.id===t.palette).colors)}${state.template===t.id?'<span class="template-check">✓</span>':''}<strong>${t.name}</strong><small>${t.note}</small></button>`).join('')}<div class="section-label" style="margin-top:24px">我的模板<small>${customTemplates.length}/20</small></div>${customTemplates.length?customTemplates.map((t,i)=>`<button class="template-card" data-custom-template="${i}"><strong>${esc(t.name)}</strong><small>${t.style.paper?'论文版式 · '+t.style.series.length+' 条曲线':'自定义图形与曲线样式'}</small></button><div class="style-actions"><button class="text-button" data-get-style="${i}">导出模板</button><button class="text-button" data-drop-style="${i}">移除</button></div>`).join(''):'<div class="empty-note">调好一组喜欢的样式后，点击右下角「保存为模板」。</div>'}<button class="button soft wide" data-action="save-template">${icon('plus')}保存当前样式</button><button class="button ghost wide" data-action="import-style">从文件载入模板</button>`;return;}
 if(ui.left==='palettes'){el.innerHTML=`<div class="section-label">科研配色<small>精心搭配</small></div>${palettes.map(p=>`<button class="palette-card ${state.palette===p.id?'active':''}" data-palette="${p.id}"><strong>${p.name}<small>${p.tag}</small></strong><div class="palette-swatches">${p.colors.map(c=>`<span style="background:${c}"></span>`).join('')}</div><p>${p.note}</p></button>`).join('')}<div class="left-tip">${icon('info')}<span>配色之外，也建议用线型和标记区分数据，兼顾屏幕阅读与黑白打印。</span></div>`;return;}
 const xCols=new Set(state.series.map(s=>s.xColumn));
 el.innerHTML=`${paperLink()}${stepsInfo()}<div class="section-label">数据源<small>DATA SOURCE</small></div><button class="import-zone" data-action="import"><span class="import-icon">${icon('upload')}</span><strong>导入你的数据</strong><small>CSV · Excel · TXT · MAT · NPZ</small></button><div class="import-links"><button class="text-button" data-action="paste">粘贴表格数据</button><button class="text-button" data-action="demo">使用示例数据</button></div><div class="dataset-card"><div class="dataset-card-header">${icon('table')}<div class="dataset-info"><strong title="${esc(state.dataset.name)}">${esc(state.dataset.name)}</strong><small>${state.dataset.rows.length.toLocaleString()} 行 · ${state.dataset.columns.length} 列</small></div><span class="dataset-check">✓</span></div>${state.dataset.columns.slice(0,7).map((c,i)=>`<div class="column-item"><span class="column-role ${xCols.has(i)?'':'y'}">${xCols.has(i)?'X':'Y'}</span><span class="column-name" title="${esc(c)}">${esc(c)}</span><span class="column-type">123</span></div>`).join('')}${state.dataset.columns.length>7?`<div class="column-item">另有 ${state.dataset.columns.length-7} 列，可在曲线设置中选择</div>`:''}</div><div class="left-tip">${icon('info')}<span>已识别数值列。你可以在曲线设置中更改 X / Y 列。</span></div><div class="section-label curve-list-title">图中曲线<small>${state.series.length} SERIES</small></div><div class="curve-list">${state.series.map(s=>`<div class="curve-row ${ui.selectedSeries===s.id?'selected':''} ${s.visible?'':'off'}" data-series="${esc(s.id)}" role="button" tabindex="0" aria-label="编辑 ${esc(s.name)}"><span class="series-line" style="--series:${esc(s.color)}"></span><span>${esc(s.name)}</span><button class="icon-button" data-visible="${esc(s.id)}" aria-label="${s.visible?'隐藏':'显示'} ${esc(s.name)}">${icon(s.visible?'eye':'eyeOff')}</button></div>`).join('')}<button class="add-series" data-action="add-series">${icon('plus')}添加曲线</button></div>`;
}
function renderInspector(){
 $$('.inspector-tabs button').forEach(b=>{b.classList.toggle('active',b.dataset.right===ui.right);b.setAttribute('aria-selected',b.dataset.right===ui.right);});
 const el=$('#inspector-content'),s=selectedSeries(),a=state.axes,p=palettes.find(p=>p.id===state.palette)||palettes[0];
 if(ui.right==='style')el.innerHTML=`<section class="control-section"><h3 class="control-heading">图表类型</h3><div class="chart-type-grid">${[['line','折线'],['line-scatter','折线散点'],['scatter','散点'],['bar','柱状']].map(([type,name])=>`<button class="type-button ${state.chartType===type?'active':''}" data-chart-type="${type}" aria-label="${name}图">${icon(type)}<span>${name}</span></button>`).join('')}</div></section><section class="control-section"><h3 class="control-heading">曲线样式 <small>独立设置</small></h3><div class="select-series"><i style="background:${esc(s?.color)}"></i><select class="form-control" id="series-picker" aria-label="选择曲线">${options(state.series.map(s=>[s.id,s.name]),s?.id)}</select></div>${s?`<div class="form-field">${textControl('图例名称','series.name',s.name,'maxlength="80"')}</div><div class="form-grid" style="margin-top:14px"><div>${selectControl('X 数据列','series.xColumn',state.dataset.columns.map((n,i)=>[i,n]),s.xColumn)}</div><div>${selectControl('Y 数据列','series.yColumn',state.dataset.columns.map((n,i)=>[i,n]),s.yColumn)}</div></div><div class="form-grid" style="margin-top:15px"><div><label class="control-label">线条颜色</label><div class="color-field"><input type="color" value="${esc(s.color)}" data-bind="series.color" aria-label="线条颜色"><span>${esc(s.color.toUpperCase())}</span></div></div><div>${selectControl('线型','series.dash',[['solid','实线 ───'],['dashed','虚线 ┄┄┄'],['dotted','点线 ·····'],['dashdot','点划线 ─·─']],s.dash)}</div></div><div class="form-field">${rangeControl('线条粗细','series.width',s.width,.5,5,.1,'pt')}</div><div class="form-grid" style="margin-top:17px"><div>${selectControl('数据标记','series.marker',[['circle','○ 圆形'],['square','□ 方形'],['triangle','△ 三角形'],['diamond','◇ 菱形'],['none','无标记']],s.marker)}</div><div>${selectControl('标记大小','series.markerSize',[...new Set([0,3,4,5,6,7,8,10,12,14,16,18,20,24,30,s.markerSize])].sort((a,b)=>a-b).map(v=>[v,(v*state.figure.widthMM/900*72/25.4).toFixed(2)+' pt']),s.markerSize)}</div></div>${toggle('显示这条曲线','series.visible',s.visible)}${state.series.length>1?`<button class="remove-series" data-action="remove-series">移除此曲线</button>`:''}`:''}</section><section class="control-section"><h3 class="control-heading">快捷配色 <button class="text-button" data-action="palettes">全部配色</button></h3><div class="palette-swatches">${p.colors.map(c=>`<span style="background:${c}"></span>`).join('')}</div><div class="palette-caption">${p.name} · ${p.tag}</div></section>`;
 if(ui.right==='axes')el.innerHTML=`<section class="control-section"><h3 class="control-heading">坐标标题</h3>${textControl('X 轴标题','axes.xLabel',a.xLabel,'maxlength="120"')}<div class="form-field">${textControl('Y 轴标题','axes.yLabel',a.yLabel,'maxlength="120"')}</div></section><section class="control-section"><h3 class="control-heading">坐标范围 <button class="text-button" data-action="auto-range">自动</button></h3><div class="form-grid">${['xMin','xMax','yMin','yMax'].map((k,i)=>`<div>${textControl(['X 最小值','X 最大值','Y 最小值','Y 最大值'][i],`axes.${k}`,a[k],'type="number" step="any" placeholder="自动"')}</div>`).join('')}</div><p class="subtle-note">留空时根据数据自动计算范围。</p></section><section class="control-section"><h3 class="control-heading">字体与坐标线</h3>${selectControl('图表字体','axes.fontFamily',[['Times New Roman, SimSun, 宋体, serif','Times + 宋体'],['Times New Roman','Times New Roman'],['Arial','Arial'],['Microsoft YaHei','微软雅黑'],['Georgia','Georgia']],a.fontFamily)}<div class="form-field">${rangeControl('字号','axes.fontSize',a.fontSize,8,65,1,'px')}</div></section><section class="control-section"><h3 class="control-heading">网格线 <button class="text-button" data-action="edit-grid">线型与颜色</button></h3>${toggle('显示网格线','axes.grid',a.grid)}${toggle('主网格','axes.majorGrid',a.majorGrid)}${toggle('副网格','axes.minorGrid',a.minorGrid)}<button type="button" class="reference-details" data-action="journal-details">主实线 · 副虚线 · 图例阴影</button>${toggle('次刻度','axes.minorTicks',a.minorTicks)}${toggle('完整四边框','axes.frame',a.frame)}</section>`;
 if(ui.right==='details')el.innerHTML=`<section class="control-section"><h3 class="control-heading">标题与图例</h3>${textControl('图表标题','title',state.title,'placeholder="可选，留空更适合论文" maxlength="100"')}${toggle('显示图例','legend.show',state.legend.show)}<div class="form-field">${selectControl('图例位置','legend.position',[['top-left','左上角'],['top-right','右上角'],['bottom-left','左下角'],['bottom-right','右下角'],['custom','自定义位置']],state.legend.position)}</div>${toggle('图例边框','legend.border',state.legend.border)}${toggle('图例阴影','legend.shadow',state.legend.shadow)}<button class="text-button" data-action="edit-legend">图例与阴影设置 →</button></section><section class="control-section"><h3 class="control-heading">局部放大 <small>INSET</small></h3>${toggle('显示局部放大图','inset.enabled',state.inset.enabled)}${state.inset.enabled?`<div class="form-grid" style="margin-top:14px">${['xMin','xMax','yMin','yMax'].map((k,i)=>`<div>${textControl(['X 起点','X 终点','Y 起点','Y 终点'][i],`inset.${k}`,state.inset[k],'type="number" step="any" placeholder="自动"')}</div>`).join('')}</div><div class="form-field">${selectControl('放大图位置','inset.position',[['top-right','右上角'],['bottom-right','右下角'],['top-left','左上角'],['bottom-left','左下角']],state.inset.position)}</div>`:''}<button class="button soft wide" style="margin-top:13px" data-action="select-region">${icon('crop')}在图上框选范围</button><p class="subtle-note">保留完整曲线，同时展示选中片段的细节。</p></section><section class="control-section"><h3 class="control-heading">X 轴断轴</h3>${toggle('省略一段 X 轴区间','axisBreak.enabled',state.axisBreak.enabled)}${state.axisBreak.enabled?`<div class="form-grid" style="margin-top:13px"><div>${textControl('省略起点','axisBreak.from',state.axisBreak.from,'type="number" step="any"')}</div><div>${textControl('省略终点','axisBreak.to',state.axisBreak.to,'type="number" step="any"')}</div></div>`:''}<div class="settings-note">断轴用于省略中间区间，原始数据不会被修改。断轴位置会显示双斜线。</div></section>`;
}
function renderChart(){
 setScale(ui.zoom);
 $('#plot-container').innerHTML=renderPlot(state,{interactive:true});
 const t=templateDefs.find(t=>t.id===state.template);$('#template-caption').textContent=`${state.paper?.label||t?.name || '自定义样式'} · ${{'line':'折线','line-scatter':'折线 + 散点','scatter':'散点','bar':'分组柱状'}[state.chartType]}`;
 const visible=state.series.filter(s=>s.visible!==false);$('#chart-meta').textContent=`${state.dataset.synthetic?'模拟数据 · ':''}${visible.length} 条曲线 · ${state.dataset.rows.length.toLocaleString()} 行`;
 $('#footer-points').textContent=`${(state.dataset.rows.length*visible.length).toLocaleString()} 个数据点`;
 $('#paper').classList.toggle('selecting',ui.selecting);$('#region-button').classList.toggle('selected',ui.selecting);
 $('#canvas-hint').innerHTML=ui.selecting?'按住鼠标拖动，框选需要放大的区间 · Esc 取消':state.dataset.rows.length>3000&&['line','line-scatter'].includes(state.chartType)?'密集曲线按像素保留峰值显示，原始数据不变':'单击图形元素可编辑 · 拖动图例、标注和放大窗可调整位置 · Ctrl+V 粘贴表格';
 $('[data-action="undo"]').disabled=!history.length;$('[data-action="redo"]').disabled=!future.length;
}
function renderAll(){showTable();renderLeft();renderInspector();renderChart();$('#project-name').value=state.projectName||'未命名项目';$('#preview-table').innerHTML=dataTable(state.dataset);$('#row-count').textContent=`${state.dataset.rows.length} 行`;$('#data-preview-footer').textContent=`点击表格编辑 · 展示前 ${Math.min(6,state.dataset.rows.length)} 行 · ${state.dataset.rows.length.toLocaleString()} 行原始数据已保留 · 缺失值显示为 —`;}
function setPalette(id){const p=palettes.find(p=>p.id===id);if(!p)return;state.palette=id;state.series.forEach((s,i)=>{s.color=p.colors[i%p.colors.length];if(id==='mono'){s.dash=['solid','dashed','dotted','dashdot'][i%4];s.marker=markers[i%4];}});}
function applyTemplate(id){const t=templateDefs.find(t=>t.id===id);if(!t)return;commit(()=>{clearPaper();state.template=id;state.chartType=t.type;state.axes.grid=t.grid;state.axes.frame=t.frame;state.axes.fontFamily='Times New Roman';state.axes.fontSize=18;state.legend={show:true,position:'top-left',border:t.id!=='minimal',shadow:t.id!=='minimal'};if(t.grid)applyReferenceDetails(state);state.series.forEach((s,i)=>Object.assign(s,{width:2.2,dash:'solid',marker:markers[i%4],markerSize:6}));setPalette(t.palette);});notify(`已应用「${t.name}」模板`);}
function closeModal(){$('#modal').close();$('#modal-content').innerHTML='';importContext=null;parseVersion++;}
function openModal(content,{small=false,wide=false}={}){const d=$('#modal'),root=$('#modal-content');root.onclick=root.oninput=root.onchange=null;d.className=small?'modal-small':wide?'modal-wide':'';$('#modal-content').innerHTML=content;if(!d.open)d.showModal();}
const modalHeader=(title,note)=>`<div class="modal-header"><div><h2>${title}</h2><p>${note}</p></div><button class="icon-button" data-action="close-modal" aria-label="关闭">${icon('close')}</button></div>`;
function openImport(paste=false,paperId=''){importContext={paperId,file:null,text:'',name:'粘贴数据',headerMode:'auto',delimiter:'auto',encoding:'auto',sheetName:'',sheets:[],parsed:null,error:'',xColumn:0,yColumns:[]};renderImport();if(paste)$('#paste-input')?.focus();}
function importOptions(c){
 return {skipRows:c.skipRows??'',decimal:c.decimal||'.',timeMode:c.timeMode||'auto',units:c.units||'auto',preserveGaps:c.gaps==='ignore'?false:c.gaps==='all'?true:undefined};
}
function advancedImport(c){
 return `<details class="import-extra" ${c.advanced?'open':''}><summary>仪器数据选项 · 跳过说明行、时间戳、单位和空行</summary>
 <div class="extra-grid"><label>跳过开头记录<input type="number" class="form-control" placeholder="自动" value="${esc(c.skipRows??'')}" aria-label="跳过开头记录" min="0" max="50000" data-import-extra="skipRows"></label>
 <label>时间列<select class="form-control" aria-label="时间列" data-import-extra="timeMode">${options([['auto','自动识别首列时间'],['numeric','原始数值'],['elapsed','时间转相对秒']],c.timeMode||'auto')}</select></label>
 <label>单位行<select class="form-control" aria-label="单位行" data-import-extra="units">${options([['auto','自动识别'],['none','无单位行'],['second','第二行是单位']],c.units||'auto')}</select></label>
 <label>小数点符号<select class="form-control" aria-label="小数点符号" data-import-extra="decimal">${options([['.','句点 1.23'],[',','逗号 1,23（分号或制表符分隔）']],c.decimal||'.')}</select></label>
 <label>空行处理<select class="form-control" aria-label="空行处理" data-import-extra="gaps">${options([['auto','保留空行作为断点'],['ignore','忽略空行']],c.gaps||'auto')}</select></label></div>
 <p>支持首列时间 12:03:04.250 或 2026-01-01 12:03:04，转为相对起点的秒数。时钟回退超过 12 小时按跨日处理。填 0 可关闭自动跳行。</p></details>`;
}
function renderImport(){if(!importContext)return;const c=importContext,ds=c.parsed?.dataset;openModal(`${modalHeader('导入数据','从文件或表格开始，让数据成为一张好图。')}<div class="modal-body">${importSuggestion(c,ds)}<button class="modal-drop" data-action="choose-file">${icon('upload')}<span><strong>${c.file?esc(c.file.name):'选择文件，或将文件拖入窗口'}</strong><small>Excel · ODS · CSV · TSV · TXT · DAT · JSON · MAT · NPY · NPZ · 最大 25 MB</small></span></button>${!c.file?`<div class="modal-divider">或者，从 Excel 直接复制粘贴</div><textarea id="paste-input" class="paste-area" aria-label="粘贴数据" placeholder="时间\t实验组 A\t实验组 B&#10;0\t12.5\t13.2&#10;1\t14.8\t15.6">${esc(c.text)}</textarea><div style="text-align:right;margin-top:7px"><button class="text-button" data-action="parse-paste">预览粘贴数据</button></div>`:`<div style="text-align:right;margin-top:6px"><button class="text-button" data-action="paste">改用粘贴数据</button></div>`}${c.loading?'<div class="settings-note" role="status">正在读取本机文件与工作表目录…</div>':'<div class="import-controls">'}${c.loading?'':`<div ${isArrayFile(c.file)?'hidden':''}><label class="control-label">首行表头</label><select id="import-header" class="form-control" aria-label="首行表头">${options([['auto','自动识别'],['yes','首行是表头'],['no','没有表头']],c.headerMode)}</select></div>${c.sheets.length?`${c.sheets.length>6?'<label class="sheet-query"><span class="control-label">查找工作表</span><input id="import-sheet-query" class="form-control" type="search" placeholder="编号或关键词，回车选择" aria-label="查找工作表"></label>':''}<div class="${isArrayFile(c.file)||c.sheets.length>6?'array-choice':''}"><label class="control-label">${isArrayFile(c.file)?'数值表或样本 · '+c.sheets.length+' 项':'工作表'}</label><select id="import-sheet" class="form-control" aria-label="工作表">${options(c.sheets,c.sheetName)}</select></div>`:`<div><label class="control-label">分隔符</label><select id="import-delimiter" class="form-control" aria-label="分隔符">${options([['auto','自动识别'],[',','逗号 ,'],['\t','制表符 Tab'],[';','分号 ;'],['whitespace','空格']],c.delimiter)}</select></div><div><label class="control-label">文本编码</label><select id="import-encoding" class="form-control" aria-label="文本编码">${options([['auto','自动 / UTF-8'],['gb18030','GBK / 中文 Windows'],['utf-16le','UTF-16 LE']],c.encoding)}</select></div>`}</div>${isArrayFile(c.file)?'':advancedImport(c)}`}${c.error?`<div class="inline-error">${esc(c.error)}</div>`:''}${ds?`<div class="import-preview"><div class="import-preview-title">识别结果<span>${ds.rows.length.toLocaleString()} 行 · ${ds.columns.length} 列</span></div><div class="table-scroll">${dataTable(ds,5,[c.xColumn])}</div></div><div class="import-mapping"><div><label class="control-label">横坐标 X</label><select class="form-control" id="import-x" aria-label="横坐标 X">${options(ds.columns.map((n,i)=>[i,n]),c.xColumn)}</select></div><div><label class="control-label">绘制的 Y 列</label><div class="y-choices">${ds.columns.map((n,i)=>`<label class="y-choice"><input type="checkbox" data-import-y="${i}" ${c.yColumns.includes(i)?'checked':''}>${esc(n)}</label>`).join('')}</div></div></div>${c.parsed.warnings.length?`<div class="inline-warning" style="margin-top:14px">${c.parsed.warnings.map(esc).join('<br>')}</div>`:''}`:'<div class="settings-note">表头会用于坐标标题和图例。支持数值、科学计数法与缺失值；识别结果可在此处调整。</div>'}</div><div class="modal-footer"><small>本地解析 · 文件不会上传</small><div><button class="button ghost" data-action="close-modal">取消</button>${ds&&!c.paperId?'<button class="button soft" data-action="replace-current">沿用当前图</button>':''}<button class="button primary" data-action="confirm-import" ${!ds||!c.yColumns.length?'disabled':''}>${c.paperId?'继续套用模板':'导入并绘图'}</button></div></div>`,{wide:true});}
async function readTextFile(file,encoding='auto'){const bytes=await file.arrayBuffer();if(encoding!=='auto')return new TextDecoder(encoding).decode(bytes);const a=new Uint8Array(bytes);if(a[0]===255&&a[1]===254)return new TextDecoder('utf-16le').decode(bytes);if(a[0]===254&&a[1]===255)return new TextDecoder('utf-16be').decode(bytes);try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return new TextDecoder('gb18030').decode(bytes);}}
async function loadFile(file){if(!file)return;if(file.size>25*1024*1024){notify('文件超过 25 MB，请拆分数据后再导入。',true);return;}if(!importContext)openImport();const c=importContext;c.file=file;c.name=file.name;c.sheets=[];c.sheetName='';c.parsed=null;c.error='';c.text='';c.loading=true;const version=++parseVersion;renderImport();try{if(/\.(xlsx|xls|xlsm|ods|mat|npy|npz)$/i.test(file.name)){const info=await inspectSpreadsheet(file);if(version!==parseVersion||importContext!==c)return;c.sheets=info.sheets;const target=paperFigures.find(s=>s.id===c.paperId)?.tableKey;const chosen=target?info.tableKeys?.indexOf(target):-1;c.sheetName=chosen>=0?info.sheets[chosen]:info.sheetName;}else{const text=await readTextFile(file,c.encoding);if(version!==parseVersion||importContext!==c)return;c.text=text;}if(version!==parseVersion||importContext!==c)return;c.loading=false;await parseImport();}catch(e){if(importContext!==c||version!==parseVersion)return;c.loading=false;c.error=e.message;renderImport();}}
function invalidateImportPreview(c,message='内容已更改，请点击「预览粘贴数据」更新识别结果。'){
 c.parsed=null;c.yColumns=[];const confirm=$('[data-action="confirm-import"]');if(confirm)confirm.disabled=true;
 const preview=$('.import-preview');if(preview)preview.innerHTML=`<div class="inline-warning">${esc(message)}</div>`;
 const mapping=$('.import-mapping');if(mapping)mapping.hidden=true;
 const replace=$('[data-action="replace-current"]');if(replace)replace.disabled=true;
}
async function parseImport(){
 const c=importContext;if(!c)return;const version=++parseVersion;c.error='';invalidateImportPreview(c,'正在更新数据预览…');
 try{
  let parsed;
  if(c.sheets.length)parsed=await parseSpreadsheet(c.file,{...importOptions(c),sheetName:c.sheetName,headerMode:c.headerMode});
  else if(/\.json$/i.test(c.name)){
   const value=JSON.parse(c.text);
   if(value?.schemaVersion===1){const safe=validateProject(value);parsed={dataset:safe.dataset,warnings:['该文件包含绘图项目。当前仅导入数据；使用「打开项目」可恢复全部样式。']};}
   else{
    let matrix,explicitHeader=false;
    if(Array.isArray(value)&&Array.isArray(value[0]))matrix=value;
    else if(Array.isArray(value)&&value[0]&&typeof value[0]==='object'){const keys=[...new Set(value.flatMap(Object.keys))];matrix=[keys,...value.map(v=>keys.map(k=>v[k]))];explicitHeader=true;}
    else if(value&&Array.isArray(value.columns)&&Array.isArray(value.rows)){matrix=[value.columns,...value.rows];explicitHeader=true;}
    else throw new Error('JSON 请使用对象数组、二维数组，或 {columns, rows} 数据结构。');
    parsed=parseMatrix(matrix,c.name,{...importOptions(c),headerMode:explicitHeader&&c.headerMode==='auto'?'yes':c.headerMode});
   }
  }else parsed=parseDelimited(c.text,c.name,{...importOptions(c),headerMode:c.headerMode,delimiter:c.delimiter});
  if(version!==parseVersion||importContext!==c)return;
  c.parsed=parsed;const numericColumns=parsed.dataset.columns.map((_,i)=>i).filter(i=>parsed.dataset.rows.some(r=>Number.isFinite(r[i])));
  c.xColumn=numericColumns[0]??0;c.yColumns=numericColumns.filter(i=>i!==c.xColumn).slice(0,12);
  if(numericColumns.length>13)parsed.warnings.push('已默认选择前 12 个 Y 数值列，可手动调整；单图最多 30 条曲线。');
  renderImport();
 }catch(e){if(version!==parseVersion||importContext!==c)return;c.error=e.message;c.parsed=null;renderImport();}
}
function confirmImport(){
 const c=importContext;if(!c?.parsed||!c.yColumns.length)return;
 if(c.paperId){paperLibrary({id:c.paperId,dataset:c.parsed.dataset});return;}
 if(c.yColumns.length>30){notify('单图最多 30 条曲线，请减少选择的 Y 列或分组绘图。',true);return;}
 const ds=c.parsed.dataset;
 const ys=c.yColumns.filter(i=>i!==c.xColumn&&ds.rows.some(r=>Number.isFinite(r[c.xColumn])&&Number.isFinite(r[i])));
 const excluded=c.yColumns.filter(i=>!ys.includes(i));
 if(!ys.length){notify('选中的 X / Y 列没有成对的有效数值，请调整数据列。',true);return;}
 commit(()=>{clearPaper();delete state.steps;state.dataset=ds;state.layout={mode:'single',shareX:false,panelLabels:true};state.annotations=[];Object.assign(state.axes,{xScale:'linear',yScale:'linear',y2Scale:'linear',xStep:'',yStep:'',y2Step:'',xReverse:false,yReverse:false,y2Reverse:false,xFormat:'auto',yFormat:'auto'});state.title='';state.series=makeSeries(ds,c.xColumn,ys,(palettes.find(p=>p.id===state.palette)||palettes[0]).colors);state.axes.xLabel=ds.columns[c.xColumn];state.axes.yLabel=ys.length===1?ds.columns[ys[0]]:'数值';state.axes.xMin='';state.axes.xMax='';state.axes.yMin='';state.axes.yMax='';state.inset.enabled=false;state.axisBreak.enabled=false;state.projectName=ds.name.replace(/\.(?:csv|txt|dat|xlsx?|xlsm|ods|json|tsv|npy|npz|mat)(?= · |$)/i,'').slice(0,100);ui.selectedSeries=state.series[0].id;ui.left='data';setPalette(state.palette);});
 closeModal();notify(`已导入 ${ds.rows.length.toLocaleString()} 行数据，生成 ${ys.length} 条曲线${excluded.length?`；已跳过 ${excluded.map(i=>ds.columns[i]).join('、')}（无有效 X / Y 配对或与 X 相同）`:''}`);
}
function openExport(){const format=exportSettings.format,f=state.figure;const w=Math.round(f.widthMM/25.4*f.dpi),h=Math.round(f.heightMM/25.4*f.dpi);openModal(`${modalHeader('导出你的图表','按实际论文尺寸输出，保留清晰文字与线条。')}<div class="modal-body"><div class="export-formats">${[['png','PNG','通用位图'],['svg','SVG','可编辑矢量'],['tiff','TIFF','无压缩投稿'],['pdf','PDF','打印 / 矢量保存']].map(([id,note,desc])=>`<button class="export-format ${format===id?'active':''}" data-export-format="${id}"><strong>${note}</strong><small>${desc}</small></button>`).join('')}</div><label class="editor-field"><span>文件名称</span><input class="form-control" id="export-filename" aria-label="导出文件名称" value="${esc(exportSettings.filename||'科研绘图')}" maxlength="120"></label><div class="settings-note">${f.widthMM} × ${f.heightMM} mm · ${f.dpi} DPI · 位图 ${w} × ${h} px</div><button class="button soft" data-action="figure-size">修改画布尺寸和分辨率</button>${reviewMarkup(state)}<p class="editor-note">${format==='svg'?'SVG 保留可编辑文字与图形，使用毫米标记实际尺寸。':format==='pdf'?'系统打印中选择“另存为 PDF”，缩放设为 100%，关闭页眉页脚。':format==='tiff'?'TIFF 为无压缩 RGB，写入实际 DPI；体积比 PNG 大。':'PNG 写入真实 DPI 元数据；字体、线宽和图形比例与预览一致。'}</p></div><div class="modal-footer"><small>图表单独导出，数据保留在项目中</small><div><button class="button ghost" data-action="copy-png">复制图片</button><button class="button primary" data-action="do-export">${format==='pdf'?'打印 / 保存 PDF':'导出 '+format.toUpperCase()}</button></div></div>`);}
async function doExport(){const b=$('[data-action="do-export"]');b.disabled=true;try{const filename=$('#export-filename').value||state.projectName;await exportFigure(state,{format:exportSettings.format,filename});if(exportSettings.format!=='pdf'){closeModal();notify('已生成图表，请在保存窗口或下载列表中确认');}}catch(e){notify(e.message||'导出失败，请重试',true);}finally{if(b.isConnected)b.disabled=false;}}
function saveProject(){downloadBlob(new Blob([JSON.stringify(state)],{type:'application/json'}),`${state.projectName||'科研绘图'}.sciplot.json`);notify('已生成项目文件，含原始数据和图形样式，请确认保存位置');}
async function openProject(file){if(!file)return;try{if(file.size>120*1024*1024)throw new Error('项目文件超过 120 MB。');const source=JSON.parse(await file.text());if(source.boardVersion===1){editBoard(source);return;}const data=validateProject(source);commit(()=>{const d=defaults();state={...d,...data,axes:{...d.axes,...data.axes},legend:{...d.legend,...data.legend},inset:{...d.inset,...data.inset},axisBreak:{...d.axisBreak,...data.axisBreak}};ui.selectedSeries=state.series[0].id;});notify('项目已打开，数据与样式已恢复');}catch(e){notify(`无法打开项目：${e.message}`,true);}}
function saveTemplate(){openModal(`${modalHeader('保存为绘图模板','下次导入新数据，直接套用这组样式。')}<div class="modal-body template-save-form"><label for="template-name">模板名称</label><input class="form-control" id="template-name" maxlength="40" placeholder="例如：论文双曲线对比" value="我的科研模板 ${customTemplates.length+1}"><p class="subtle-note">保存图形类型、坐标字体、图例与曲线样式。不保存工作表数值。多层论文样式按当前曲线顺序复用。</p><label class="editor-check"><input type="checkbox" id="fixed-template" ${state.paper?'checked':''}>同时保留坐标范围、断轴和放大图</label></div><div class="modal-footer"><small>保存在当前浏览器</small><button class="button primary" data-action="confirm-template">保存模板</button></div>`,{small:true});$('#template-name').select();}
function confirmTemplate(){const name=$('#template-name').value.trim();if(!name){notify('请填写模板名称',true);return;}if(customTemplates.length>=20&&!customTemplates.some(t=>t.name===name)){notify('最多保存 20 个模板，请使用已有名称覆盖。',true);return;}const style=styleFromProject(state,$('#fixed-template').checked);const next=customTemplates.filter(t=>t.name!==name).concat({name,style});try{localStorage.setItem(TEMPLATE_STORAGE,JSON.stringify(next));customTemplates=next;closeModal();ui.left='templates';renderLeft();notify(`模板「${name}」已保存`);}catch{notify('模板未保存成功，浏览器存储空间不足。',true);}}
function startSelection(){if(state.paper?.layers.length>1){notify('多层图可在「论文版式」修改各层坐标。');editFigure({section:'paper'});return;}if((state.layout?.mode&&state.layout.mode!=='single')||state.axes.xScale==='log'||state.axes.yScale==='log'||state.axes.xReverse||state.axes.yReverse){notify('此布局请在图形编辑器中精确填写局部范围。');editFigure({section:'inset'});return;}if(state.axisBreak.enabled){notify('框选前请在「细节」中关闭断轴；也可直接填写放大范围。',true);ui.right='details';renderInspector();return;}ui.selecting=!ui.selecting;renderChart();if(ui.selecting)notify('在主图中按住鼠标拖动，选择需要放大的区域');}
function help(){
 const cards=[
 ['从表格开始','直接粘贴多列，或拖入 Excel、ODS、CSV、TSV、TXT、DAT、JSON、MAT、NPY 和 NPZ。预览中可选工作表，调整表头、时间戳、空行和单位。','paste','粘贴数据'],
 ['套用论文样式','按图号或用途查找模板。确认数据来源与列映射，再选择固定或自动范围。再次导入时可用「沿用当前图」替换数据。','paper-library','选论文模板'],
 ['调整图形元素','单击曲线、坐标或图例进入编辑。拖动图例、放大窗和文字可移动位置。打印前按实际毫米宽度检查字号。','figure-editor','图形编辑'],
 ['测量或放大一段','横向拖选或输入起止 X，查看均值、RMS、积分、峰谷和阶跃响应。可以仅显示此段或添加局部放大。','measure','区间测量'],
 ['清理实验信号','先查看统计量和缺失情况，再选择平滑、滤波、异常值修正等。处理结果保存在新列中。','process','数据处理'],
 ['比较实测与模型','以实测时刻为基准，设置采样方式和时间偏移。先看有效配对数，再看残差、RMSE、MAE 和 R²。','align','时间对齐'],
 ['组合多张图','用当前图或已有项目拼图，可编辑每张子图、行列、题注和总宽度。关闭应用前单独保存拼图项目。','board','论文拼图'],
 ['保存与复用','本机存档保留当前单图的版本。「保存项目」导出数据和完整样式。撤销只在当前窗口有效，重要版本请另存。','archive','本机存档']
 ];
 openModal(`${modalHeader('简图 SciPlot 3.0 · 使用指南','选择当前要完成的操作')}<div class="modal-body"><div class="help-grid">${cards.map(([title,desc,id,label])=>`<div><h3>${title}</h3><p>${desc}</p><button class="text-button" data-action="${id}">${label} →</button></div>`).join('')}</div>
 <div class="help-shortcuts"><kbd>Ctrl + V</kbd> 粘贴表格　<kbd>Ctrl + Z</kbd> 撤销　<kbd>Ctrl + Shift + Z</kbd> 重做　<kbd>Ctrl + S</kbd> 保存项目　<kbd>Esc</kbd> 取消操作<br>数据文件上限 25 MB，每张表最多 50,000 行、100 列，每图最多 30 条曲线。</div></div>
 <div class="modal-footer"><small>仅在本机处理数据 · 不需要账号</small><button class="button primary" data-action="close-modal">返回工作台</button></div>`);
}
function validateChange(path,value){const copy=snapshot(state);let obj=path.startsWith('series.')?copy.series.find(s=>s.id===selectedSeries()?.id):copy;const parts=path.startsWith('series.')?path.slice(7).split('.'):path.split('.');for(const k of parts.slice(0,-1))obj=obj[k];obj[parts.at(-1)]=value;
 if(path==='legend.shadow'&&value)enableShadow(copy);
 if(path==='inset.enabled'&&value){const b=getPlotBounds(copy),lo=copy.inset.xMin,hi=copy.inset.xMax;if(lo===''||hi===''||!Number.isFinite(Number(lo))||!Number.isFinite(Number(hi))||Number(lo)<b.xMin||Number(hi)>b.xMax||Number(lo)>=Number(hi)){const span=b.xMax-b.xMin;Object.assign(copy.inset,{xMin:b.xMin+.4*span,xMax:b.xMin+.6*span,yMin:'',yMax:''});}}
 if(path==='axisBreak.enabled'&&value){const b=getPlotBounds(copy);if(copy.axisBreak.from===''||copy.axisBreak.to===''||!(Number(copy.axisBreak.from)>b.xMin&&Number(copy.axisBreak.to)<b.xMax&&Number(copy.axisBreak.from)<Number(copy.axisBreak.to))){const span=b.xMax-b.xMin;copy.axisBreak.from=b.xMin+.4*span;copy.axisBreak.to=b.xMin+.6*span;}}
 for(const section of ['axes','inset']){for(const axis of ['x','y']){const lo=copy[section][axis+'Min'],hi=copy[section][axis+'Max'];if(lo!==''&&hi!==''&&lo!==undefined&&hi!==undefined&&Number(lo)>=Number(hi))throw new Error(`${section==='inset'?'放大图':'坐标'}${axis.toUpperCase()} 起点必须小于终点。`);}}
 if(copy.axisBreak.enabled){const b=getPlotBounds(copy);if(!(Number(copy.axisBreak.from)>b.xMin&&Number(copy.axisBreak.to)<b.xMax&&Number(copy.axisBreak.from)<Number(copy.axisBreak.to)))throw new Error('断轴区间必须位于 X 轴范围内部，且起点小于终点。');}return copy;}

document.addEventListener('click',async e=>{
 const b=e.target.closest('button,[data-series]');if(!b)return;
 if(b.dataset.left){ui.left=b.dataset.left;renderLeft();return;}if(b.dataset.right){ui.right=b.dataset.right;renderInspector();return;}
 if(b.dataset.visible){commit(()=>{const s=state.series.find(s=>s.id===b.dataset.visible);s.visible=!s.visible;});return;}
 if(b.dataset.series){ui.selectedSeries=b.dataset.series;ui.right='style';renderLeft();renderInspector();return;}
 if(b.dataset.template){applyTemplate(b.dataset.template);return;}
 if(b.dataset.palette){commit(()=>setPalette(b.dataset.palette));notify('已更新所有曲线的配色');return;}
 if(b.dataset.customTemplate!==undefined){
   const t=customTemplates[Number(b.dataset.customTemplate)];
   try{replaceProject(applyStoredTemplate(state,t));notify('已应用「'+t.name+'」');}catch(err){notify(err.message,true);}return;
 }
 if(b.dataset.getStyle!==undefined){
   const item=customTemplates[Number(b.dataset.getStyle)];
   downloadBlob(new Blob([JSON.stringify(item,null,2)],{type:'application/json'}),item.name+'.sciplot-style.json');return;
 }
 if(b.dataset.dropStyle!==undefined){
   const i=Number(b.dataset.dropStyle);
   openModal(`${modalHeader('移除本机模板','移除后不会影响已保存的项目。')}<div class="modal-body">确认移除「${esc(customTemplates[i].name)}」？</div><div class="modal-footer"><button class="button ghost" data-action="close-modal">取消</button><button class="button primary" data-confirm-drop="${i}">移除模板</button></div>`,{small:true});return;
 }
 if(b.dataset.confirmDrop!==undefined){
   const next=customTemplates.filter((_,i)=>i!==+b.dataset.confirmDrop);
   try{localStorage.setItem(TEMPLATE_STORAGE,JSON.stringify(next));customTemplates=next;closeModal();renderLeft();}catch{notify('本机存储不可用，模板未删除。',true);}return;
 }
 if(b.dataset.chartType){commit(()=>{state.chartType=b.dataset.chartType;state.template='custom';});return;}
 if(b.dataset.exportFormat){exportSettings.format=b.dataset.exportFormat;openExport();return;}
 switch(b.dataset.action){
 case'archive':openArchive({getState:()=>state,openModal,closeModal,apply:replaceProject,notify});break;
 case'measure':openMeasurement({getState:()=>state,selected:selectedSeries(),openModal,closeModal,notify,apply:replaceProject});break;
 case'align':openAlignment({getState:()=>state,openModal,closeModal,notify,apply:replaceProject});break;
 case'board':editBoard();break;
 case'replace-current':if(importContext?.parsed)openReplacement({apply:replaceProject,openModal,closeModal,notify,back:renderImport},state,importContext.parsed.dataset);break;
 case'import-style':$('#style-file').value='';$('#style-file').click();break;
 case'paper-library':paperLibrary();break;
 case'paper-settings':editFigure({section:'paper'});break;
 case'import-paper':if(importContext?.parsed)paperLibrary({dataset:importContext.parsed.dataset,id:importContext.paperId,matches:!importContext.paperId});break;
 case'import':openImport();break;case'paste':openImport(true,importContext?.paperId);break;case'choose-file':$('#data-file').value='';$('#data-file').click();break;
 case'parse-paste':importContext.text=$('#paste-input').value;await parseImport();break;case'confirm-import':confirmImport();break;
 case'copy-png':{
  b.disabled=true;
  try{
    if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('不支持剪贴板');
    const png=createFigureBlob(state,{format:'png'}).then(r=>r.blob);
    await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);closeModal();notify('图表已复制，可直接粘贴到 Word 或演示文稿。');
  }catch(error){b.textContent='未复制，请导出 PNG';notify('无法写入剪贴板，可改用导出 PNG。',true);}finally{b.disabled=false;}
  break;
 }
 case'close-modal':closeModal();break;case'export':exportSettings.filename=state.projectName||'科研绘图';openExport();break;case'do-export':await doExport();break;
 case'save-project':saveProject();break;case'open-project':$('#project-file').value='';$('#project-file').click();break;
 case'templates':ui.left='templates';renderLeft();break;case'palettes':ui.left='palettes';renderLeft();break;
 case'cursor':ui.cursor=!ui.cursor;e.target.closest('button').classList.toggle('selected',ui.cursor);$('#data-cursor').hidden=true;notify(ui.cursor?'移动到曲线上方，读取最近的原始观测值':'已关闭数据游标');break;case'figure-editor':editFigure();break;
 case'edit-grid':editFigure({section:'grid'});break;
 case'edit-legend':editFigure({section:'legend'});break;
 case'journal-details':commit(()=>{applyReferenceDetails(state,paperFigures.find(t=>t.id===state.paper?.id));if(state.paper)state.paper.showTicks=true;});notify('已恢复主实线、副虚线和图例右下阴影，可撤销');break;case'figure-size':editFigure({section:'canvas'});break;case'worksheet':editWorksheet();break;case'analysis':analyzeData();break;case'batch':openBatch({getState:()=>state,notify,openModal,closeModal});break;case'help':help();break;case'process':processData();break;case'save-template':saveTemplate();break;case'confirm-template':confirmTemplate();break;
 case'undo':if(history.length){future.push(snapshot(state));state=history.pop();ui.selectedSeries=state.series[0]?.id;persist();renderAll();}break;
 case'redo':if(future.length){history.push(snapshot(state));state=future.pop();ui.selectedSeries=state.series[0]?.id;persist();renderAll();}break;
 case'demo':commit(()=>{state=defaults();state.series=makeSeries(state.dataset);ui.selectedSeries=state.series[0].id;ui.left='data';ui.right='style';});notify('已载入示例数据，可通过撤销恢复之前的数据');break;
 case'auto-range':commit(()=>{if(state.paper){for(const l of state.paper.layers)Object.assign(l,{yMin:'',yMax:'',yStep:'',first:''});Object.assign(state.axes,{xStep:'',yStep:'',yFormat:'auto'});}
 Object.assign(state.axes,{xMin:'',xMax:'',yMin:'',yMax:''});state.axisBreak.enabled=false;});break;
 case'reset-style':commit(()=>{clearPaper();const d=defaults();state.axes={...d.axes,xLabel:state.axes.xLabel,yLabel:state.axes.yLabel,xMin:'',xMax:'',yMin:'',yMax:''};state.legend=d.legend;state.inset=d.inset;state.axisBreak=d.axisBreak;state.chartType=d.chartType;state.template='classic';state.series.forEach((s,i)=>Object.assign(s,{width:2.2,dash:'solid',marker:markers[i%4],markerSize:6,visible:true}));setPalette('journal');});notify('已恢复默认图形样式');break;
 case'add-series':{if(state.series.length>=30){notify('单图最多 30 条曲线，请分组绘图。',true);break;}const x=selectedSeries()?.xColumn??0,used=state.series.map(s=>s.yColumn),candidates=state.dataset.columns.map((_,i)=>i).filter(i=>i!==x&&state.dataset.rows.some(row=>Number.isFinite(row[x])&&Number.isFinite(row[i])));const y=candidates.find(i=>!used.includes(i))??candidates[0];if(y===undefined){notify('当前 X 列没有可配对的 Y 数值列，请先调整数据列。',true);break;}commit(()=>{const s=makeSeries(state.dataset,x,[y],[palettes.find(p=>p.id===state.palette)?.colors[state.series.length%6]||'#347c9c'])[0];if(state.paper){s.panel=selectedSeries()?.panel||0;s.legendRank=state.series.length+1;s.markerStroke=1.6;}state.series.push(s);ui.selectedSeries=s.id;});ui.right='style';renderInspector();break;}
 case'remove-series':if(state.series.length>1)commit(()=>{state.series=state.series.filter(s=>s.id!==selectedSeries().id);ui.selectedSeries=state.series[0].id;});break;
 case'toggle-table':ui.tableOpen=!ui.tableOpen;showTable();break;
 case'download-data':downloadBlob(new Blob([datasetToCSV(state.dataset)],{type:'text/csv;charset=utf-8'}),`${state.projectName||'绘图数据'}.csv`);notify('原始数据已导出为 CSV');break;
 case'select-region':startSelection();break;case'zoom-in':setScale(ui.zoom+.2);break;case'zoom-out':setScale(ui.zoom-.2);break;case'fit':ui.selecting=false;ui.zoom=1;renderChart();notify('画布已自适应窗口');break;
 case'fullscreen':try{if(document.fullscreenElement)await document.exitFullscreen();else await $('#paper').requestFullscreen();}catch{notify('当前环境不支持全屏，可调整窗口大小查看。');}break;
 }
});
document.addEventListener('change',async e=>{
 const el=e.target;
 if(el.id==='style-file'){
  const file=el.files[0];if(!file)return;
  try{
    if(file.size>1e6)throw Error('文件过大，请选择简图导出的样式 JSON。');
    const item=validStoredTemplate(JSON.parse(await file.text()));
    if(!item)throw Error('未识别此模板，请使用简图导出的模板文件。');
    if(customTemplates.length>=20)throw Error('已保存 20 个模板，请先移除不再需要的模板。');
    const base=item.name.slice(0,68);let i=2;
    while(customTemplates.some(t=>t.name===item.name))item.name=base+' ('+(i++)+')';
    const next=[...customTemplates,item];
    localStorage.setItem(TEMPLATE_STORAGE,JSON.stringify(next));customTemplates=next;renderLeft();notify('模板已载入，可在「我的模板」中套用。');
  }catch(err){notify(err.message,true);}return;
 }
 if(el.id==='data-file'){await loadFile(el.files[0]);return;}if(el.id==='project-file'){await openProject(el.files[0]);return;}
 if(el.id==='series-picker'){ui.selectedSeries=el.value;renderLeft();renderInspector();return;}
 if(el.id==='project-name'){commit(()=>state.projectName=el.value.trim()||'未命名项目');return;}
 if(el.id==='export-width'){exportSettings.width=Number(el.value);openExport();return;}
 if(el.dataset.importExtra&&importContext){const c=importContext;c[el.dataset.importExtra]=el.value;c.advanced=true;if(c.file||c.text)await parseImport();return;}
 if(el.id==='import-header'){importContext.headerMode=el.value;await parseImport();return;}
 if(el.id==='import-delimiter'){importContext.delimiter=el.value;await parseImport();return;}
 if(el.id==='import-sheet'){importContext.sheetName=el.value;await parseImport();return;}
 if(el.id==='import-encoding'){const c=importContext;if(!c)return;c.encoding=el.value;if(c.file){const version=++parseVersion,file=c.file,encoding=c.encoding;invalidateImportPreview(c,'正在按所选编码重新读取文件…');try{const text=await readTextFile(file,encoding);if(version!==parseVersion||importContext!==c||c.file!==file)return;c.text=text;await parseImport();}catch(err){if(version!==parseVersion||importContext!==c)return;c.error=err.message;renderImport();}}return;}
 if(el.id==='import-x'){if(!importContext?.parsed)return;importContext.xColumn=Number(el.value);importContext.yColumns=importContext.yColumns.filter(i=>i!==Number(el.value));renderImport();return;}
 if(el.dataset.importY!==undefined){if(!importContext?.parsed)return;const i=Number(el.dataset.importY);if(el.checked&&i===importContext.xColumn){el.checked=false;notify('横坐标列不能同时作为 Y 列，请选择其他数值列。',true);return;}if(el.checked&&importContext.yColumns.length>=30){el.checked=false;notify('单图最多 30 条曲线，请分组绘图。',true);return;}importContext.yColumns=el.checked?[...new Set([...importContext.yColumns,i])]:importContext.yColumns.filter(y=>y!==i);$('[data-action="confirm-import"]').disabled=!importContext.yColumns.length;return;}
 if(el.dataset.bind){const path=el.dataset.bind;let value=el.type==='checkbox'?el.checked:el.value;if(el.type==='number'||el.type==='range'||/series\.(xColumn|yColumn|markerSize)$/.test(path))value=value===''?'':Number(value);if(el.dataset.physicalPoints&&typeof value==='number')value=value*900/state.figure.widthMM*25.4/72;if(typeof value==='number'&&!Number.isFinite(value)){notify('请输入有效数值。',true);renderInspector();return;}if(path==='series.name'&&!value.trim())value='未命名曲线';try{const next=validateChange(path,value);commit(()=>state=next);}catch(err){notify(err.message,true);renderInspector();}}
});
document.addEventListener('input',e=>{
 if(e.target.id!=='import-sheet-query'||!importContext)return;
 const normalized=s=>s.toLowerCase().replace(/[\s._()-]/g,'');
 const term=normalized(e.target.value),c=importContext;
 const found=c.sheets.filter(s=>normalized(s).includes(term)||normalized(s.replace(/F0*(\d+)_0*(\d+)/i,'$1.$2')).includes(term));
 const combo=$('#import-sheet');
 combo.innerHTML=found.includes(c.sheetName)?options(found,c.sheetName):
   '<option disabled selected value="">'+(found.length?'请选择匹配项 · '+found.length:'未找到，请修改关键词')+'</option>'+options(found,'');
 combo.disabled=!found.length;
 const changed=!found.includes(c.sheetName);
 for(const el of document.querySelectorAll('.paper-import,.import-preview,.import-mapping'))el.hidden=changed;
 for(const btn of document.querySelectorAll('[data-action="replace-current"],[data-action="confirm-import"],[data-action="import-paper"]'))btn.disabled=changed||!c.parsed||btn.dataset.action==='confirm-import'&&!c.yColumns.length;
});
document.addEventListener('keydown',e=>{
 if(e.target.id!=='import-sheet-query'||e.key!=='Enter')return;
 e.preventDefault();
 const combo=$('#import-sheet'),choices=Array.from(combo.options).filter(x=>!x.disabled);
 if(choices.length===1){importContext.sheetName=choices[0].value;parseImport();}
 else if(choices.length)combo.focus();
});
document.addEventListener('input',e=>{const el=e.target;if(el.type==='range'&&el.dataset.bind){const out=el.parentElement.querySelector('output');if(out)out.textContent=`${el.value} pt`;}if(el.id==='export-filename')exportSettings.filename=el.value;if(el.id==='paste-input'&&importContext){importContext.text=el.value;parseVersion++;invalidateImportPreview(importContext);}});
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});
$('#modal').addEventListener('cancel',e=>{e.preventDefault();closeModal();});
document.addEventListener('paste',e=>{
 if($('#modal').open||e.target.closest('input,textarea,select,[contenteditable]'))return;
 const pasted=e.clipboardData?.getData('text/plain');
 if(!pasted||!/[\r\n]/.test(pasted)||!/[\t,; ]/.test(pasted))return;
 e.preventDefault();openImport(true);
 importContext.text=pasted;$('#paste-input').value=pasted;
 parseImport();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ui.selecting){ui.selecting=false;renderChart();}if(e.target.closest('[data-series]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.closest('[data-series]').click();}const editing=e.target.matches('input,textarea,select,[contenteditable]')||$('#modal').open;if((e.ctrlKey||e.metaKey)&&!editing){if(e.key.toLowerCase()==='s'){e.preventDefault();saveProject();}if(e.key.toLowerCase()==='z'){e.preventDefault();$(`[data-action="${e.shiftKey?'redo':'undo'}"]`).click();}}});
let dragDepth=0;document.addEventListener('dragenter',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();dragDepth++;$('#drop-overlay').hidden=false;}});document.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault();});document.addEventListener('dragleave',e=>{if([...e.dataTransfer.types].includes('Files')&&--dragDepth<=0){dragDepth=0;$('#drop-overlay').hidden=true;}});document.addEventListener('drop',async e=>{if(!e.dataTransfer.files.length)return;e.preventDefault();dragDepth=0;$('#drop-overlay').hidden=true;const files=[...e.dataTransfer.files];if(files.length===1&&/\.sciplot(?:-board)?\.json$/i.test(files[0].name)){closeModal();await openProject(files[0]);return;}if($('.paper-browser'))openImport(false,$('.pb-item[aria-selected=true]')?.dataset.templateId);await loadFile(files[0]);if(files.length>1)notify('当前预览第一个文件；可依次导入其他文件。');});
let selection=null;
attachDragEditing($('#plot-container'),{getState:()=>state,commit,busy:()=>ui.selecting||!!selection,
 suppressClick:()=>{ui.suppressClickUntil=Date.now()+320;$('#data-cursor').hidden=true;}});
function pointFromEvent(e){const svg=$('#plot-container svg');const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());}
$('#paper').addEventListener('pointerdown',e=>{if(!ui.selecting||e.button!==0)return;const hit=$('#plot-hit-area');if(!hit)return;const d=hit.dataset;const rect={x:Number(d.x),y:Number(d.y),w:Number(d.width),h:Number(d.height)};const p=pointFromEvent(e);if(p.x<rect.x||p.x>rect.x+rect.w||p.y<rect.y||p.y>rect.y+rect.h)return;e.preventDefault();selection={start:p,end:p,rect,bounds:{xMin:Number(d.xMin),xMax:Number(d.xMax),yMin:Number(d.yMin),yMax:Number(d.yMax)}};$('#paper').setPointerCapture(e.pointerId);$('#selection-box').hidden=false;});
$('#paper').addEventListener('pointermove',e=>{if(!selection)return;const p=pointFromEvent(e),r=selection.rect;selection.end={x:Math.max(r.x,Math.min(r.x+r.w,p.x)),y:Math.max(r.y,Math.min(r.y+r.h,p.y))};const s=selection.start,t=selection.end;const svg=$('#plot-container svg'),mat=svg.getScreenCTM();const pr=$('#paper').getBoundingClientRect();const box=$('#selection-box');box.style.left=(Math.min(s.x,t.x)*mat.a+mat.e-pr.left)+'px';box.style.top=(Math.min(s.y,t.y)*mat.d+mat.f-pr.top)+'px';box.style.width=Math.abs(t.x-s.x)*mat.a+'px';box.style.height=Math.abs(t.y-s.y)*mat.d+'px';});
$('#paper').addEventListener('pointerup',()=>{if(!selection)return;const {start:s,end:t,rect:r,bounds:b}=selection;selection=null;$('#selection-box').hidden=true;if(Math.abs(s.x-t.x)<8||Math.abs(s.y-t.y)<8)return;const x=v=>b.xMin+(v-r.x)/r.w*(b.xMax-b.xMin),y=v=>b.yMax-(v-r.y)/r.h*(b.yMax-b.yMin),n=v=>Number(v.toPrecision(5));ui.selecting=false;ui.suppressClickUntil=Date.now()+400;ui.right='details';commit(()=>Object.assign(state.inset,{enabled:true,xMin:n(x(Math.min(s.x,t.x))),xMax:n(x(Math.max(s.x,t.x))),yMin:n(y(Math.max(s.y,t.y))),yMax:n(y(Math.min(s.y,t.y)))}));notify('已创建局部放大图，可在右侧精确调整范围');});
$('#plot-container').addEventListener('click',e=>{if(ui.selecting||selection||Date.now()<(ui.suppressClickUntil||0))return;const target=e.target.closest('[data-edit]');if(!target)return;const sections={'paper':'paper','title':'canvas','x-label':'axes','y-label':'axes','y2-label':'axes','x-axis':'axes','y-axis':'axes','y2-axis':'axes','legend':'legend','inset':'inset','series':'series','annotation':'annotations','layout':'layout'};editFigure({section:sections[target.dataset.edit]||'canvas',seriesId:target.dataset.seriesId,annotationId:target.dataset.annotationId});});
$('#preview-table').addEventListener('click',()=>editWorksheet());
let cursorFrame=0;
$('#paper').addEventListener('pointermove',e=>{if(!ui.cursor||ui.selecting||selection)return;const cx=e.clientX,cy=e.clientY;cancelAnimationFrame(cursorFrame);cursorFrame=requestAnimationFrame(()=>{
 const tooltip=$('#data-cursor');let hit=null,point;
 for(const area of $$('[id^="plot-hit-area"]')){const svg=area.ownerSVGElement,ctm=svg.getScreenCTM();if(!ctm)continue;const p=new DOMPoint(cx,cy).matrixTransform(ctm.inverse()),d=area.dataset;if(p.x>=+d.x&&p.x<=+d.x+ +d.width&&p.y>=+d.y&&p.y<=+d.y+ +d.height){hit=area;point=p;break;}}
 if(!hit){tooltip.hidden=true;return;}
 const d=hit.dataset;let t=(point.x-Number(d.x))/Number(d.width);if(d.xReverse==='true')t=1-t;let x;
 if(d.breakFrom!==''){const lo=+d.xMin,hi=+d.xMax,from=+d.breakFrom,to=+d.breakTo,gap=+d.breakGap,available=+d.width-gap,left=available*(from-lo)/(hi-lo-(to-from)),pos=point.x-Number(d.x);if(pos>left&&pos<left+gap){tooltip.hidden=true;return;}x=pos<=left?lo+pos/available*(hi-lo-(to-from)):to+(pos-left-gap)/available*(hi-lo-(to-from));}
 else x=d.xScale==='log'?10**(Math.log10(+d.xMin)+t*(Math.log10(+d.xMax)-Math.log10(+d.xMin))):Number(d.xMin)+t*(Number(d.xMax)-Number(d.xMin));
 const series=state.series.filter(s=>s.visible!==false&&((state.layout?.mode||'single')==='single'&&!(state.paper?.layers.length>1)||(s.panel||0)===Number(d.panel)));const lines=[];
 for(const s of series){let best=null,dist=Infinity,index=0;state.dataset.rows.forEach((r,i)=>{if(!Number.isFinite(r[s.xColumn])||!Number.isFinite(r[s.yColumn]))return;const dx=Math.abs(r[s.xColumn]-x);if(dx<dist){dist=dx;best=r;index=i;}});if(best)lines.push(`${s.name} · 第 ${index+1} 行\nX = ${Number(best[s.xColumn].toPrecision(8))}   Y = ${Number(best[s.yColumn].toPrecision(8))}`);}
 tooltip.textContent=lines.join('\n');tooltip.hidden=!lines.length;const rect=$('#paper').getBoundingClientRect();tooltip.style.left=Math.max(8,Math.min(cx-rect.left+15,rect.width-245))+'px';tooltip.style.top=Math.max(8,cy-rect.top-10)+'px';
 });});
$('#paper').addEventListener('pointerleave',()=>{$('#data-cursor').hidden=true;});
$('#paper').addEventListener('pointercancel' ,()=>{selection=null;$('#selection-box').hidden=true;});

$('#open-project-button').innerHTML=icon('folder')+'打开项目';$('#save-project-button').innerHTML=icon('save')+'保存项目';$('#export-button').innerHTML=icon('download')+'导出图表';$('#privacy-icon').innerHTML=icon('shield');$('#chart-icon').innerHTML=icon('chart');$('#table-icon').innerHTML=icon('table');$('[data-action="undo"]').innerHTML=icon('undo');$('[data-action="redo"]').innerHTML=icon('redo');$('#region-button').innerHTML=icon('crop')+'框选放大';$('[data-action="fullscreen"]').innerHTML=icon('expand');
renderAll();
function recoveryError(){
 $('#saved-status').textContent='未恢复';
 $('#saved-status').classList.add('unsaved');
 notify('本机记录无法读取，已载入示例。可从「本机存档」或「打开项目」恢复备份。',true);
}
if(storageWarning)recoveryError();
if(restoring){
 $('#saved-status').textContent='正在恢复…';
 restoring.then(saved=>{
   if(autoSave.changed||$('#modal').open){history.unshift(snapshot(saved));renderChart();notify('已保留当前编辑，可用撤销找回上次项目。');return;}
   state=saved;ui.selectedSeries=state.series[0].id;
   renderAll();$('#saved-status').textContent='已自动保存';
 }).catch(()=>{if(!autoSave.changed)recoveryError();});
}
