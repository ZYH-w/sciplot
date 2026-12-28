import { parseDelimited, datasetToCSV, validateProject } from './data-core.js';
import { downloadBlob } from './export-utils.js';
import { renderPlot } from './plot-engine.js';
import { intervalStats } from './paper-plot.js';
import { paperFigures,personalFigures,generalFigures,figureCode,figureName,kindNames,requiredRoles,searchFigures,suggestMapping,matchFigures,applyFigure,makeFigureDemo } from './paper-templates.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const files=new Map(); // File handles live in memory only, until this tab closes.
const favorites=new Set();
try{for(const id of JSON.parse(localStorage.getItem('sciplot.favorites.v1')||'[]'))if(paperFigures.some(t=>t.id===id))favorites.add(id);}catch{}
let lastId='',requestId=0;
const inAlbum=spec=>Boolean(!spec.generic&&window.__sciPlotLocalAlbum&&window.chrome?.webview);
function readAlbum(spec){
  const host=window.chrome.webview,id=++requestId;
  const name=figureName(spec).replaceAll(' · ','_')+'.sciplot.json';
  return new Promise((resolve,reject)=>{
    const stop=()=>{clearTimeout(timer);host.removeEventListener('message',receive);};
    const timer=setTimeout(()=>{stop();reject(Error('读取本机图册超时，可改为导入数据。'));},15000);
    const prefix='album-result\n'+id+'\n';
    function receive(evt){
      if(typeof evt.data!=='string'||!evt.data.startsWith(prefix))return;
      stop();
      try{
        const raw=evt.data.slice(prefix.length);
        if(!raw)throw Error('本机图册缺少对应项目，可用「导入新数据」打开表格。');
        const p=validateProject(JSON.parse(raw));
        if(p.paper?.id!==spec.id||!suggestMapping(spec,p.dataset).exact)throw Error('本机项目与模板不符，请核对图号和列名。');
        resolve(p.dataset);
      }catch(err){reject(err);}
    }
    host.addEventListener('message',receive);
    try{host.postMessage('read-album\n'+id+'\n'+name);}catch(e){stop();reject(e);}
  });
}
const sourceData=(spec,source)=>source==='album'?readAlbum(spec):source==='demo'?makeFigureDemo(spec):readIndexedFigure(spec);
function listFiles(selection){
  const found=new Map(),duplicates=new Set();
  for(const f of selection){
    if(!/\.csv$/i.test(f.name)||f.size>25*1024*1024)continue;
    const options=personalFigures.filter(s=>s.filename===f.name);
    const exact=options.filter(s=>f.webkitRelativePath?.includes('图'+s.fig+'_'));
    const spec=exact.length===1?exact[0]:options.length===1?options[0]:null;
    if(!spec)continue;
    if(found.has(spec.id))duplicates.add(spec.id);
    found.set(spec.id,f);
  }
  for(const id of duplicates)found.delete(id);
  return found;
}
export async function readIndexedFigure(spec){
  const file=files.get(spec.id);
  if(!file)throw new Error(figureCode(spec)+' 没有对应的本地文件。');
  const {dataset}=parseDelimited(await file.text(),file.name);
  if(!suggestMapping(spec,dataset).exact)throw new Error('表头与模板不一致，请用「导入新数据」手动指定数据列。');
  return dataset;
}
function describe(spec){
  const p=spec.paper;
  const info=[kindNames[p.kind]];
  if(p.layers.length>1)info.push(p.layers.length+' 层共用 X');
  if(p.exponent)info.push('刻度 ×10⁻³');
  if(p.kind==='broken')info.push('省略 '+spec.axisBreak.from+' – '+spec.axisBreak.to+' s');
  if(p.kind==='node')info.push(p.nodes.length+' 个可编辑节点');
  if(p.legendColumns>1)info.push(p.legendColumns+' 列图例');
  return info.join(' · ');
}
export function openPaperLibrary(api,options={}){
  const current=options.dataset||api.getState().dataset;
  const candidates=matchFigures(current);
  let spec=paperFigures.find(v=>v.id===options.id)||candidates[0]||paperFigures.find(v=>v.id===(api.getState().paper?.id||lastId))||paperFigures[0];
  let sourceChoice=options.dataset?'current':null;
  let filter=options.matches&&candidates.length?'matches':'all';
  let source=options.dataset||candidates.includes(spec)?'current':files.has(spec.id)?'file':inAlbum(spec)?'album':'demo';
  let data,live,mapping={},fixed=false,byColumn=false,version=0,visible=[];
  const personal=personalFigures.length>0;
  const groupCount=new Set(personalFigures.filter(s=>!s.alternate).map(s=>s.fig)).size;
  api.openModal(`<section class="paper-browser">
    <div class="modal-header"><div><h2>论文模板库</h2><p>${personal?`${groupCount} 组论文图 · ${personalFigures.length} 个子图模板 · `:''}${generalFigures.length} 种通用样式</p></div>
    <div class="pb-head">${personal?'<input type="file" data-directory webkitdirectory multiple hidden><button class="button ghost" data-pb="dir" title="选择绘图数据总目录或某一图的文件夹，仅在本机读取匹配的 CSV">关联数据目录</button>':''}
    <button type="button" class="icon-button" data-action="close-modal" aria-label="关闭">✕</button></div></div>
    <div class="pb-main">
      <aside class="pb-catalog"><div class="pb-filter">
        <input type="search" class="form-control" aria-label="查找论文模板" placeholder="${personal?'图号、变量或图名，如 4.10':'输入图名或变量'}" data-find>
        <select class="form-control" data-filter aria-label="模板分类"></select>
      </div><div class="pb-list" role="listbox" aria-label="论文绘图模板"></div></aside>
      <section class="pb-preview"><div class="pb-intro"></div><div class="pb-chart"></div><div class="pb-caption"></div></section>
      <aside class="pb-settings">
        <div class="pb-pick"><strong>数据来源</strong><button class="text-button" data-pb="import">导入新数据</button></div>
        <div class="pb-sources"></div><div class="pb-data"></div><div class="pb-map"></div>
      </aside>
    </div>
    <div class="modal-footer"><div class="pb-status"></div><div>
      <button class="button ghost" data-pb="sample">下载示例 CSV</button>
      <button class="button soft" data-pb="group" hidden>整组拼图</button>
      <button class="button primary" data-pb="apply" disabled>应用模板</button>
    </div></div>
  </section>`,{wide:true});
  document.querySelector('#modal').classList.add('modal-paper');
  const root=document.querySelector('.paper-browser'),q=s=>root.querySelector(s);
  const note=(text,error=false)=>{q('.pb-status').textContent=text;q('.pb-status').classList.toggle('error',error);};
  function filters(){
    const nav=[['all','全部模板',paperFigures.length],['stars','收藏',favorites.size]];
    if(candidates.length)nav.push(['matches','表头匹配',candidates.length]);
    if(files.size)nav.push(['files','已关联数据',files.size]);
    if(personal){
      for(const chapter of new Set(personalFigures.map(v=>v.fig.split('.')[0])))nav.push([chapter,'第 '+chapter+' 章',personalFigures.filter(s=>!s.alternate&&s.fig.startsWith(chapter+'.')).length]);
      nav.push(['alternate',(personalFigures.find(s=>s.alternate)?.group||'备选方案'),personalFigures.filter(s=>s.alternate).length],['base','通用模板',generalFigures.length]);
    }
    q('[data-filter]').innerHTML=nav.map(([key,label,count])=>`<option value="${key}" ${key===filter?'selected':''}>${label}（${count}）</option>`).join('');
  }
  function catalog(scroll=false){
    const allow=s=>filter==='all'||(filter==='stars'&&favorites.has(s.id))||(filter==='matches'&&candidates.includes(s))||(filter==='files'&&files.has(s.id))||(filter==='base'&&s.generic)||(filter==='alternate'&&s.alternate)||(!s.alternate&&s.fig?.startsWith(filter+'.'));
    visible=searchFigures(paperFigures.filter(allow),q('[data-find]').value);
    let group='',out='';
    for(const s of visible){
      const heading=s.alternate?s.group:(s.fig?s.fig+'  ':'')+s.group;
      if(group!==heading){group=heading;out+=`<h4>${esc(group)}</h4>`;}
      out+=`<button class="pb-item" data-template-id="${s.id}" role="option" aria-selected="${spec===s}" title="${esc(figureName(s))}"><span>${esc(figureCode(s).replace('图',''))}</span><b>${esc(s.name)}</b>${favorites.has(s.id)?'<i>★</i>':files.has(s.id)?'<i title="已关联数据">●</i>':''}</button>`;
    }
    const el=q('.pb-list'),top=el.scrollTop;
    el.innerHTML=out||'<p class="pb-empty">没有符合条件的模板。<br>试试其他关键词或分类。</p>';
    el.scrollTop=top;
    if(scroll)q('.pb-item[aria-selected=true]')?.scrollIntoView({block:'nearest'});
  }
  function preview(){
    live=null;
    const apply=q('[data-pb="apply"]');apply.disabled=true;
    apply.textContent=source==='demo'?'用模拟数据打开':source==='album'?'编辑本机原图':'应用模板';
    try{
      const next=applyFigure(spec,data,{mapping,fixed,columnNames:byColumn,projectName:(source==='demo'?'模拟 · ':'')+figureName(spec)});
      const markup=renderPlot(next);
      q('.pb-chart').innerHTML=markup;
      const stats=intervalStats(next);
      const size=next.figure;
      q('.pb-caption').textContent=[source==='demo'?'模拟预览，未使用实验数据':source==='album'?'本机图册快照 · '+data.name:data.name,
        size.widthMM+' × '+Number(size.heightMM.toFixed(2))+' mm',stats.count?next.paper.coverageLabel+' '+stats.coverage.toFixed(2)+'%（'+stats.inside+'/'+stats.count+'）':''].filter(Boolean).join('  ·  ');
      let message=source==='demo'?'打开模拟数据会替换当前画布，可撤销。':'预览已按所选列更新，应用后可继续编辑。';
      let warn=false;
      if(fixed&&source!=='demo'){
        const none=next.series.some(s=>{
          const l=next.paper.layers[s.panel],a=next.axes,b=next.axisBreak;
          return !data.rows.some(r=>Number.isFinite(r[s.xColumn])&&Number.isFinite(r[s.yColumn])&&r[s.xColumn]>=a.xMin&&r[s.xColumn]<=a.xMax&&!(b.enabled&&r[s.xColumn]>b.from&&r[s.xColumn]<b.to)&&r[s.yColumn]>=l.yMin&&r[s.yColumn]<=l.yMax);
        });
        if(none){message='部分曲线落在图框外，建议切换到自适应范围。';warn=true;}
      }
      if(stats.invalid){message='有 '+stats.invalid+' 行下界高于上界，已跳过填色。';warn=true;}
      if(spec.paper.kind==='broken'&&!next.axisBreak.enabled){message='数据未覆盖原断点，已关闭断轴，可在编辑器重设。';warn=true;}
      if(spec.partialCoverage&&stats.count)message='覆盖率仅按当前表的有效观测计算，不代表全段。';
      note(message,warn);
      live=next;apply.disabled=false;
    }catch(error){
      q('.pb-chart').innerHTML='<div class="pb-empty">请先在右侧指定需要的数据列。</div>';q('.pb-caption').textContent='';
      note(error.message,true);
    }
  }
  function fields(){
    const suggested=suggestMapping(spec,data);
    mapping=suggested.mapping;
    fixed=source==='demo'||!spec.generic&&suggested.exact;
    byColumn=spec.generic&&source!=='demo'&&!['interval','stage','response','comparison','control','prediction','rmse'].includes(spec.paper.kind);
    q('.pb-data').innerHTML=`<strong>${esc(data.name)}</strong><small>${data.rows.length.toLocaleString()} 行 · ${data.columns.length} 列${source!=='demo'?(suggested.exact?' · 表头匹配':' · 请核对列顺序'):''}</small>`;
    const roles=requiredRoles(spec);
    q('.pb-map').innerHTML=`<div class="pb-pick"><strong>列映射</strong><button data-pb="remap" class="text-button">重新匹配</button></div>${roles.map((s,i)=>`<label class="pb-row"><span>${i?'Y'+i:'X'}　${esc(s.name)}${s.optional?'（可选）':''}</span>
      <select class="form-control" data-map="${s.yColumn}" aria-label="${esc(s.name)}"><option value="">${s.optional?'不绘制':'请选择数据列'}</option>
      ${data.columns.map((name,j)=>`<option value="${j}" ${mapping[s.yColumn]===j?'selected':''}>${j+1}. ${esc(name)}</option>`).join('')}</select></label>`).join('')}
      <div class="pb-toggles"><label><input type="checkbox" data-fixed ${fixed?'checked':''}>沿用模板坐标范围</label>
      <label><input type="checkbox" data-names ${byColumn?'checked':''}>图例使用数据列名</label></div>
      <p>${spec.paper.kind==='node'?'节点在曲线上按 X 定位，应用后可逐个调整。':spec.paper.kind==='interval'||spec.paper.kind==='deviation'?'上下界按原始数值填色，空缺行会断开。':spec.paper.layers.length>1?'可在「论文版式」里分别设置各层纵轴范围。':'取消坐标范围勾选，图框会自动适配当前数据。'}</p>`;
    preview();
  }
  async function select(next=spec,from){
    const token=++version;
    spec=next;lastId=spec.id;
    source=from||(sourceChoice==='current'||sourceChoice==='demo'?sourceChoice:sourceChoice==='album'&&inAlbum(spec)?'album':files.has(spec.id)?'file':candidates.includes(spec)?'current':inAlbum(spec)?'album':'demo');
    if(source==='file'&&!files.has(spec.id))source='demo';
    const list=q('.pb-list');list.querySelectorAll('.pb-item').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.templateId===spec.id)));
    q('.pb-intro').innerHTML=`<div><h3>${esc(figureName(spec))}</h3><p>${esc(describe(spec))}</p></div><button class="pb-star" data-pb="star" title="收藏模板" aria-label="收藏模板" aria-pressed="${favorites.has(spec.id)}">${favorites.has(spec.id)?'★':'☆'}</button>`;
    q('.pb-sources').innerHTML=[['current',options.dataset?'新数据':'当前表'],...(files.has(spec.id)?[['file','关联表']]:[]),...(inAlbum(spec)?[['album','本机原表']]:[]),['demo','模拟预览']].map(([k,v])=>`<button data-source="${k}" aria-pressed="${k===source}">${v}</button>`).join('');
    const group=personalFigures.filter(s=>!s.alternate&&s.fig===spec.fig);
    const groupButton=q('[data-pb="group"]');
    groupButton.hidden=!(api.group&&spec.fig&&!spec.alternate&&group.length>1&&(source==='demo'||source==='album'||source==='file'&&group.every(s=>files.has(s.id))));
    groupButton.textContent=source==='demo'?'模拟整组拼图':source==='album'?'打开本机组图':'整组拼图';
    live=null;data=null;q('[data-pb="apply"]').disabled=true;q('.pb-map').innerHTML='';q('.pb-data').textContent='正在读取数据…';
    try{
      const result=source==='current'?current:await sourceData(spec,source);
      if(!root.isConnected||token!==version)return;
      data=result;fields();
    }catch(e){if(token===version){q('.pb-chart').innerHTML='';q('.pb-caption').textContent='';q('.pb-data').textContent='无法打开文件';note(e.message,true);}}
  }
  q('[data-find]').oninput=()=>{catalog();q('.pb-list').scrollTop=0;if(visible.length&&!visible.includes(spec))select(visible[0]);};
  q('[data-find]').onkeydown=e=>{if(e.key==='Enter'&&visible.length)select(visible[0]);};
  q('[data-filter]').onchange=e=>{filter=e.target.value;catalog();q('.pb-list').scrollTop=0;if(visible.length)select(visible[0]);};
  root.addEventListener('change',e=>{
    const el=e.target;
    if(el.hasAttribute('data-directory')){
      const found=listFiles(el.files);el.value='';
      if(!found.size){note('没有匹配的 CSV。请选择包含按图号分组数据的目录。',true);return;}
      files.clear();for(const [k,file] of found)files.set(k,file);
      sourceChoice='file';filter='files';q('[data-find]').value='';filters();catalog();select(files.has(spec.id)?spec:visible[0],'file');return;
    }
    if(!data)return;
    if(el.dataset.map!==undefined)mapping[el.dataset.map]=el.value===''?'':Number(el.value);
    else if(el.hasAttribute('data-fixed'))fixed=el.checked;
    else if(el.hasAttribute('data-names'))byColumn=el.checked;
    else return;
    preview();
  });
  root.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.templateId){select(paperFigures.find(v=>v.id===b.dataset.templateId));return;}
    if(b.dataset.source){sourceChoice=b.dataset.source;select(spec,b.dataset.source);return;}
    try{
      switch(b.dataset.pb){
        case 'dir':q('[data-directory]').click();break;
        case 'remap':fields();break;
        case 'star':
          if(favorites.has(spec.id))favorites.delete(spec.id);else favorites.add(spec.id);
          try{localStorage.setItem('sciplot.favorites.v1',JSON.stringify([...favorites]));}catch{}
          b.textContent=favorites.has(spec.id)?'★':'☆';b.setAttribute('aria-pressed',String(favorites.has(spec.id)));filters();catalog();break;
        case 'import':api.importData(spec.id);break;
        case 'apply':if(live){api.apply(live);api.closeModal();api.notify(source==='demo'?'已打开模拟示例，导入自己的数据即可换图':'已套用 '+figureName(spec));}break;
        case 'group':{
          const set=personalFigures.filter(s=>!s.alternate&&s.fig===spec.fig);
          const projects=[],token=++version;b.disabled=true;
          try{for(const item of set){const ds=await sourceData(item,source);if(!root.isConnected||token!==version)return;projects.push(applyFigure(item,ds,{fixed:true,projectName:(source==='demo'?'模拟 · ':'')+figureName(item)}));}
            api.group(projects);
          }finally{b.disabled=false;}break;
        }
        case 'sample':downloadBlob(new Blob([datasetToCSV(makeFigureDemo(spec))],{type:'text/csv;charset=utf-8'}),'模拟示例_'+figureName(spec)+'.csv');break;
      }
    }catch(error){note(error.message,true);}
  });
  filters();catalog(true);select(spec,source);
}
