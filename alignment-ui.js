import {alignExperiments,comparisonProject} from './alignment-core.js';
import {datasetToCSV,compareTimeOrigins} from './data-core.js';
import {inspectSpreadsheet,parseSpreadsheet} from './excel-import.js';
import {readTables} from './batch-ui.js';
import {renderPlot} from './plot-engine.js';
import {createZip} from './batch-core.js';
import {createFigureBlob,downloadBlob} from './export-utils.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const metrics=[['name','信号'],['count','n'],['exact','同刻配对'],['estimated','插值配对'],['mae','MAE'],['rmse','RMSE'],['maxError','最大绝对误差'],['bias','偏差'],['r2','R²'],['pearson','Pearson r'],['offset','X 偏移'],['gap','间隔上限']];
const methodNames={linear:'线性插值',nearest:'最近观测',previous:'前值保持',exact:'仅相同时间'};
const number=n=>Number.isFinite(n)?String(+n.toPrecision(6)):'—';
export function openAlignment(api){
  const state=api.getState(),ds=state.dataset;
  const initial=state.series.find(s=>/实际|实测|试验|观测|实验/.test(s.name))||state.series[0];
  const tables=[ds],ref={table:0,x:initial.xColumn,y:initial.yColumn,name:initial.name},models=[];
  const matches=state.series.filter(s=>s.visible!==false&&s.id!==initial.id&&s.yColumn!==ref.y&&s.panel===initial.panel);
  const paired=matches.find(s=>s.name===initial.name.replace('实测','预测'));
  for(const s of (paired?[paired]:matches).slice(0,4))models.push({table:0,x:s.xColumn,y:s.yColumn,offset:0,name:s.name});
  if(!models.length&&ds.columns.length>2){
    const y=ds.columns.findIndex((_,i)=>i!==ref.x&&i!==ref.y);
    models.push({table:0,x:ref.x,y,offset:0,name:ds.columns[y]});
  }
  const config={from:'',to:'',maxGap:'',common:true,view:'stacked',mode:'linear'};
  const opts=(list,v)=>list.map(([k,label])=>`<option value="${esc(k)}" ${v===k?'selected':''}>${esc(label)}</option>`).join('');
  let result,project,previewTimer;
  api.openModal(`<section class="paper-browser align-dialog">
    <div class="modal-header"><div><h2>时间对齐与模型对比</h2><p>以实测时间为基准，最多对比 8 条信号。支持同表不同时间列，以及多个文件或工作表。</p></div><button class="icon-button" data-action="close-modal" aria-label="关闭">✕</button></div>
    <div class="align-body">
      <aside class="align-setup">
        <div class="pb-pick"><strong>实测基准</strong><button class="text-button" data-align="attach">＋ 载入对比文件</button></div>
        <input type="file" data-attach multiple accept=".csv,.txt,.dat,.xlsx,.xls,.xlsm,.ods,.mat,.npy,.npz,.tsv,.json" hidden>
        <div class="align-pick-sheet" hidden></div>
        <div class="align-reference"></div>
        <div class="pb-pick"><strong>对比信号</strong><button class="text-button" data-align="add">＋ 添加一条</button></div>
        <div class="align-models"></div>
        <p class="editor-note">对齐时间 = 原时间 + 偏移。偏移与 X 同单位。输入 0 表示不移动。</p>
        <h3>配对条件</h3>
        <div class="editor-grid"><label class="editor-field"><span>对齐方式</span><select class="form-control" data-align-opt="mode">${opts(Object.entries(methodNames),'linear')}</select></label>
        <label class="editor-field"><span>最大跨点间隔</span><input class="form-control" type="number" step="any" data-align-opt="maxGap" placeholder="中位步长 × 3"></label>
        <label class="editor-field"><span>起始 X</span><input type="number" step="any" class="form-control" data-align-opt="from" placeholder="全部"></label>
        <label class="editor-field"><span>结束 X</span><input type="number" step="any" class="form-control" data-align-opt="to" placeholder="全部"></label></div>
        <label class="editor-check"><input type="checkbox" data-align-opt="common" checked>所有模型只比较共同有效的时间点</label>
        <p class="editor-note">时间偏移加到对比信号的 X 上。不跨空行或缺失段，不超出源时间范围。请先核对时间原点、时间单位与观测量单位。</p>
      </aside>
      <section class="align-result"><div class="pb-intro"><strong>对齐预览</strong><select class="form-control" data-align-opt="view" aria-label="对齐预览图类型">${opts([['stacked','实测、预测与残差'],['signals','实测与预测'],['residual','预测残差'],['absolute','绝对误差']],'stacked')}</select></div>
        <div class="pb-chart align-plot"></div>
        <div class="align-report"></div>
        <div class="pb-caption">残差 = 预测 − 实测。n 为当前口径下有效配对数。指标按原值计算，图中保留各信号可用部分。</div>
      </section>
    </div>
    <div class="modal-footer"><div class="pb-status" role="status"></div><div><button class="button ghost" data-align="download">导出对比包</button><button class="button primary" data-align="apply">用对齐结果绘图</button></div></div>
  </section>`,{wide:true});
  const root=document.querySelector('.align-dialog'),q=s=>root.querySelector(s);
  document.querySelector('#modal').classList.add('modal-paper');
  const status=(s,bad=false)=>{q('.pb-status').textContent=s;q('.pb-status').classList.toggle('error',bad);};
  const origin=m=>m.x===0?tables[m.table]?.timeOrigin:null;
  const clockInfo=(m,i)=>{
    const label=origin(m);
    if(!label)return '';
    const diff=i>=0?compareTimeOrigins(origin(ref),label):null;
    const action=Number.isFinite(diff?.offset)?`<button class="text-button" data-clock="${i}">采用起点差 ${diff.offset>0?'+':''}${diff.offset} s</button>`:'';
    return `<div class="align-clock"><span>零点 ${esc(label)}</span>${action}${diff?`<small>${esc(diff.note)}</small>`:''}</div>`;
  };
  const row=(m,i)=>{
    const list=tables[m.table].columns.map((s,j)=>[j,s]);
    return `<div class="align-channel" data-group="${i}">
      <div class="pb-pick">${i>=0?`<input class="form-control" data-channel="name" aria-label="信号 ${i+1} 名称" value="${esc(m.name)}" maxlength="80"><button data-remove="${i}" aria-label="移除对比信号 ${i+1}">✕</button>`:''}</div>
      <label class="editor-field"><span>数据表</span><select class="form-control" data-channel="table" aria-label="数据表 ${i+1}">${opts(tables.map((t,j)=>[j,t.name]),m.table)}</select></label>
      <div class="editor-grid"><label class="editor-field"><span>时间 X</span><select class="form-control" data-channel="x" aria-label="时间列 ${i+1}">${opts(list,m.x)}</select></label>
      <label class="editor-field"><span>信号 Y</span><select class="form-control" data-channel="y" aria-label="信号列 ${i+1}">${opts(list,m.y)}</select></label></div>
      ${clockInfo(m,i)}
      ${i>=0?`<label class="align-offset"><span>时间偏移</span><input type="number" class="form-control" aria-label="时间偏移 ${i+1}" data-channel="offset" step="any" value="${m.offset}"></label>`:''}
    </div>`;
  };
  function setEnabled(yes){for(const b of root.querySelectorAll('[data-align=apply],[data-align=download]'))b.disabled=!yes;}
  function update(){
    clearTimeout(previewTimer);
    if(!root.isConnected)return;
    setEnabled(false);
    const attach=m=>({...m,dataset:tables[m.table]});
    try{
      for(const m of models)if(m.table===ref.table&&m.y===ref.y&&m.x===ref.x)throw Error('请让对比信号和基准使用不同的数据列。');
      result=alignExperiments(attach(ref),models.map(attach),config);
      project=comparisonProject(result,config.view);
      q('.align-plot').innerHTML=renderPlot(project);
      q('.align-report').innerHTML=`<table class="data-table"><thead><tr>${metrics.map(([,name])=>`<th>${name}</th>`).join('')}</tr></thead><tbody>${result.reports.map(v=>`<tr>${metrics.map(([k])=>`<td>${k==='name'?esc(v.name):number(v[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      status(`${methodNames[result.mode]} · 有效实测 ${result.valid} · 共同配对 ${result.shared} · ${config.common?'共同样本':'逐组配对'}`);
      setEnabled(true);
    }catch(error){
      project=result=null;q('.align-report').textContent='';
      q('.align-plot').innerHTML='<div class="pb-empty">指定实测列与对比信号后，这里会显示对齐结果。</div>';
      status(error.message,true);
    }
  }
  function rebuild(){
    q('.align-reference').innerHTML=row(ref,-1);q('.align-models').innerHTML=models.map(row).join('');
    update();
  }
  function add(table){
    if(models.length>=8)throw Error('最多添加 8 条对比信号。');
    const ds=tables[table],x=table===ref.table?ref.x:0;
    const candidates=ds.columns.map((_,i)=>i).filter(i=>i!==x&&!(table===ref.table&&i===ref.y));
    const y=candidates.find(i=>!models.some(m=>m.table===table&&m.y===i))??candidates[0]??1;
    models.push({table,x,y,name:ds.columns[y],offset:0});
  }
  root.oninput=e=>{
    const el=e.target,k=el.dataset.alignOpt,f=el.dataset.channel;
    const v=el.type==='number'&&el.value!==''?Number(el.value):el.type==='checkbox'?el.checked:el.value;
    if(k)config[k]=v;
    else if(f){
      const i=+el.closest('[data-group]').dataset.group,m=i<0?ref:models[i];
      m[f]=f==='name'?v:Number(v);
      if(f==='table'){m.x=0;m.y=1;}
      if(f==='offset')delete m.byClock;
      if(f==='table'||f==='y')m.name=tables[m.table].columns[m.y];
      if(f==='table'||f==='x'){
        for(const c of i<0?models:[m])if(c.byClock){c.offset=0;delete c.byClock;}
      }
      if(['table','x','y'].includes(f)){rebuild();return;}
    }else return;
    setEnabled(false);clearTimeout(previewTimer);previewTimer=setTimeout(update,180);
  };
  const picker=q('.align-pick-sheet');
  let choices=[];
  function clearPicker(){
    choices=[];picker.hidden=true;picker.innerHTML='';
  }
  async function appendTables(items){
    const problems=[];
    setEnabled(false);
    for(const {file,sheetName} of items){
      if(tables.length>=17){problems.push('已达到 16 张附加表上限');break;}
      try{
        const part=sheetName?await parseSpreadsheet(file,{sheetName}):(await readTables(file,false,'auto'))[0];
        if(!root.isConnected)return;
        if(part.error)throw Error(part.error);
        tables.push(part.dataset);
        if(models.length<8)add(tables.length-1);
        else problems.push('新增表可在已有对比信号的「数据表」中选择。');
      }catch(error){problems.push((sheetName||file.name)+' · '+error.message);}
    }
    clearPicker();rebuild();
    if(problems.length)status([...new Set(problems)].join('。'),true);
  }
  q('[data-attach]').onchange=async e=>{
    const files=Array.from(e.target.files);e.target.value='';
    if(!files.length)return;
    if(files.length>8||files.reduce((n,f)=>n+f.size,0)>80*1024*1024){status('一次最多选择 8 个文件，合计不超过 80 MB。',true);return;}
    clearPicker();
    const open=q('[data-align=attach]');
    open.disabled=true;
    try{
      status('正在读取文件目录…');setEnabled(false);
      let multi=false;
      for(const file of files){
        const book=/\.(?:xlsx|xls|xlsm|ods|mat|npz|npy)$/i.test(file.name);
        const names=book?(await inspectSpreadsheet(file)).sheets:[null];
        if(!root.isConnected)return;
        if(names.length>1)multi=true;
        for(const sheetName of names)choices.push({file,sheetName});
      }
      if(!multi){await appendTables(choices);return;}
      picker.hidden=false;
      picker.innerHTML=`<label class="editor-field"><span>选择工作表或样本 · 可多选</span>
        <select class="form-control" data-sheet-list multiple size="5" aria-label="选择对比工作表">${choices.map((c,i)=>`<option value="${i}" ${!i?'selected':''}>${esc((files.length>1?c.file.name+' · ':'')+(c.sheetName||c.file.name))}</option>`).join('')}</select></label>
        <div class="pb-pick"><button class="button soft" data-align="confirm-sheets">载入所选表</button><button class="text-button" data-align="cancel-sheets">取消</button></div>`;
      status('请选择要对比的工作表，按 Ctrl 可多选。');
      q('.align-setup').scrollTop=0;
    }catch(err){clearPicker();update();status(err.message,true);}
    finally{open.disabled=false;}
  };
  root.onclick=async e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    try{
      if(b.dataset.clock!==undefined){
        const m=models[+b.dataset.clock],diff=compareTimeOrigins(origin(ref),origin(m));
        if(!Number.isFinite(diff?.offset))throw Error('未识别到可比较的时间原点。');
        m.offset=diff.offset;m.byClock=true;rebuild();return;
      }
      if(b.dataset.remove!==undefined){models.splice(+b.dataset.remove,1);rebuild();return;}
      switch(b.dataset.align){
        case 'attach':q('[data-attach]').click();break;
        case 'cancel-sheets':clearPicker();update();break;
        case 'confirm-sheets':{
          const picked=Array.from(q('[data-sheet-list]').selectedOptions,o=>choices[Number(o.value)]);
          if(!picked.length||tables.length+picked.length>17)throw Error('请选择一张或多张表，最多再添加 '+(17-tables.length)+' 张。');
          b.disabled=true;
          try{await appendTables(picked);}finally{b.disabled=false;}
          break;
        }
        case 'add':add(tables.length-1);rebuild();break;
        case 'apply':if(project){api.apply(project);api.closeModal();api.notify('已生成对齐数据和残差列，可撤销回原工作表。');}break;
        case 'download':{
          const snapshot=project;
          if(!snapshot)return;
          const rows=result.reports.map(r=>metrics.map(([k])=>r[k]));
          const settings={...config,ref,models,sources:tables.map(t=>t.name),timeOrigins:tables.map(t=>t.timeOrigin||null),metric:'残差 = 预测 - 实测'};
          const entries=[{name:'指标.csv',data:datasetToCSV({columns:metrics.map(([,n])=>n),rows})},
            {name:'配对参数.json',data:JSON.stringify(settings,null,2)},
            {name:'对齐结果.csv',data:datasetToCSV(snapshot.dataset)},
            {name:'对比图.sciplot.json',data:JSON.stringify(snapshot)}];
          const image=await createFigureBlob(snapshot,{format:'svg'});
          entries.push({name:'对比图.svg',data:new Uint8Array(await image.blob.arrayBuffer())});
          if(root.isConnected)downloadBlob(createZip(entries),'时间对齐与模型对比.zip');
        }
      }
    }catch(err){status(err.message,true);}
  };
  rebuild();
}
