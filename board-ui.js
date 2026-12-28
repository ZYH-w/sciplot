import {newBoard,validateBoard,renderBoard} from './board-core.js';
import {exportFigure,downloadBlob,createFigureBlob} from './export-utils.js';
import {createZip} from './batch-core.js';
import {openFigureEditor} from './figure-editor.js';
import {validateProject} from './data-core.js';

const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
let board,previous,active=0,format='svg';
export function openBoard(api,projects){
  const remember=next=>{previous=board;board=next;active=0;};
  if(Array.isArray(projects))remember(newBoard(projects));
  else if(projects?.boardVersion)remember(validateBoard(projects));
  else if(!board)remember(newBoard([api.getState()]));
  const options=(arr,value)=>arr.map(([k,v])=>`<option value="${k}" ${String(value)===String(k)?'selected':''}>${v}</option>`).join('');
  const input=(key,title,min,max,step='any')=>`<label class="editor-field"><span>${title}</span><input class="form-control" type="number" value="${board[key]}" aria-label="${title}" data-board-field="${key}" min="${min}" max="${max}" step="${step}"></label>`;
  const choice=(key,title,pairs)=>`<label class="editor-field"><span>${title}</span><select class="form-control" aria-label="${title}" data-board-field="${key}">${options(pairs,board[key])}</select></label>`;
  let root,q,previewTimer;
  function report(msg,bad=false){
    const el=q('.pb-status');el.textContent=msg;el.classList.toggle('error',bad);
  }
  function preview(){
    clearTimeout(previewTimer);
    if(!root?.isConnected)return;
    try{
      board=validateBoard(board);
      const svg=renderBoard(board);
      q('.board-preview').innerHTML=svg;
      q('[data-board-size]').textContent=`${board.items.length} 张子图 · ${board.widthMM} × ${+board.figure.heightMM.toFixed(2)} mm · ${board.dpi} DPI`;
      for(const b of root.querySelectorAll('[data-needs-board]'))b.disabled=false;
      report(board.items.some(v=>v.project.dataset.synthetic||v.project.projectName.startsWith('模拟 · '))?'拼图中含模拟数据，请在正式投稿前替换。':'拼图项目包含各图的数据和样式，关闭应用前请保存项目。');
    }catch(error){
      report(error.message,true);
      for(const b of root.querySelectorAll('[data-needs-board]'))b.disabled=true;
    }
  }
  function show(){
    active=Math.min(Math.max(0,active),board.items.length-1);
    const el=board.items[active];
    api.openModal(`<section class="paper-browser board-editor">
      <div class="modal-header"><div><h2>论文拼图</h2><p>将独立图表组合到一张画布，按毫米排版与导出。</p></div>
        <div class="pb-head"><input type="file" data-board-input accept=".json" multiple hidden>
        ${previous?'<button class="text-button" data-bop="previous">切回上一组</button>':''}
        <button class="button ghost" data-bop="read">打开项目文件</button>
        <button class="button soft" data-bop="add">＋ 加入当前图</button>
        <button class="icon-button" data-action="close-modal" aria-label="关闭">✕</button></div>
      </div>
      <div class="pb-main">
        <aside class="pb-catalog">
          <div class="pb-filter"><strong>子图顺序　${board.items.length} / 12</strong></div>
          <div class="pb-list">${board.items.map((item,i)=>`<button class="pb-item" data-board-index="${i}" aria-selected="${active===i}"><span>${String(i+1).padStart(2,'0')}</span><b>${esc(item.project.projectName)}</b></button>`).join('')}</div>
          <div class="board-selection">
            <label class="editor-field"><span>当前子图题注</span><input aria-label="当前子图题注" class="form-control" data-board-caption maxlength="120" value="${esc(el.caption)}"></label>
            <div class="board-ops"><button data-bop="up" ${active?'':'disabled'}>上移</button><button data-bop="down" ${active===board.items.length-1?'disabled':''}>下移</button><button data-bop="remove" ${board.items.length===1?'disabled':''}>移出</button></div>
            <button class="button soft" data-bop="edit">编辑这张子图</button>
            <button class="text-button" data-bop="open">转到工作台处理数据 →</button>
            <button class="text-button" data-bop="replace">用工作台当前图替换</button>
          </div>
        </aside>
        <section class="pb-preview"><div class="pb-intro"><h3>整图预览</h3><span data-board-size></span></div><div class="pb-chart board-preview"></div><div class="pb-caption">点选预览中的子图可调整顺序或编辑内容</div></section>
        <aside class="pb-settings">
          <label class="editor-field"><span>拼图名称</span><input aria-label="拼图名称" class="form-control" data-board-field="projectName" maxlength="120" value="${esc(board.projectName)}"></label>
          <h3>画布与排列</h3>
          <div class="editor-grid">${choice('columns','每行列数',[[1,'1 列'],[2,'2 列'],[3,'3 列'],[4,'4 列']])}
          ${input('widthMM','总宽 (mm)',20,500)}${input('gapMM','间距 (mm)',0,50)}${input('paddingMM','边距 (mm)',0,50)}
          ${choice('numbering','子图编号',[['lower','(a) (b)'],['upper','(A) (B)'],['number','1. 2.'],['none','无']])}
          ${input('captionPt','题注 (pt)',4,30,.25)}
          ${input('dpi','分辨率 (DPI)',72,1200,1)}
          <label class="editor-field"><span>页面底色</span><input type="color" class="form-control" aria-label="页面底色" data-board-field="background" value="${board.background}"></label></div>
          <div class="pb-toggles"><label><input type="checkbox" data-board-field="showTitles" ${board.showTitles?'checked':''}>显示题注文字</label>
            <label><input type="checkbox" data-board-field="shareX" ${board.shareX?'checked':''}>统一 X 范围</label></div>
          <p class="editor-note">先选择列数和总宽，图高由各子图比例自动计算。统一横轴只影响拼图，保留各子图的独立设置。</p>
          <h3>导出格式</h3><select class="form-control" data-board-format aria-label="拼图导出格式">${options([['svg','SVG · 可编辑矢量'],['png','PNG · 位图'],['tiff','TIFF · 无压缩'],['pdf','PDF · 系统打印']],format)}</select>
        </aside>
      </div>
      <div class="modal-footer"><div class="pb-status" role="status"></div><div>
        <button class="button ghost" data-needs-board data-bop="save">保存拼图项目</button>
        <button class="button ghost" data-needs-board data-bop="zip">分图打包</button>
        <button class="button primary" data-needs-board data-bop="export">导出整图</button>
      </div></div>
    </section>`,{wide:true});
    document.querySelector('#modal').classList.add('modal-paper');
    root=document.querySelector('.board-editor');q=s=>root.querySelector(s);
    root.addEventListener('input',e=>{
      const f=e.target,key=f.dataset.boardField;
      if(f.hasAttribute('data-board-caption')){board.items[active].caption=f.value;board.showTitles=true;q('[data-board-field=showTitles]').checked=true;}
      else if(key)board[key]=f.type==='checkbox'?f.checked:f.type==='number'||key==='columns'?Number(f.value):f.value;
      else return;
      clearTimeout(previewTimer);previewTimer=setTimeout(preview,140);
    });
    root.addEventListener('change',async e=>{
      const f=e.target;if(f.hasAttribute('data-board-format')){format=f.value;return;}
      if(!f.hasAttribute('data-board-input')||!f.files.length)return;
      try{
        const files=Array.from(f.files);
        if(files.length>12||files.reduce((v,f)=>v+f.size,0)>120*1024*1024)throw Error('一次最多 12 个文件，合计不超过 120 MB。');
        const list=[];
        for(const file of files){
          const value=JSON.parse(await file.text());
          if(!root.isConnected)return;
          if(value.boardVersion&&files.length===1){remember(validateBoard(value));show();return;}
          list.push(validateProject(value));
        }
        remember(newBoard(list));show();
      }catch(error){report('无法打开拼图。'+error.message,true);}
    });
    root.addEventListener('click',async e=>{
      const b=e.target.closest('[data-bop],[data-board-index],.board-item');if(!b)return;
      const index=b.dataset.boardIndex??b.dataset.item;
      if(index!==undefined){active=Number(index);show();return;}
      clearTimeout(previewTimer);
      const items=board.items,op=b.dataset.bop;
      try{
        if(op==='previous'){[previous,board]=[board,previous];active=0;}
        else if(op==='add'||op==='replace'){
          const item=newBoard([api.getState()]).items[0];
          if(op==='replace'){items[active]=item;}
          else {if(items.length>=12)throw Error('当前拼图已包含 12 张子图。');items.push(item);active=items.length-1;
            if(items.length===2&&board.columns===1){board.columns=2;board.widthMM=156;}}
        }else if(op==='up'||op==='down'){const j=active+(op==='up'?-1:1);if(j<0||j>=items.length)return;[items[active],items[j]]=[items[j],items[active]];active=j;}
        else if(op==='remove'){if(items.length===1)return;items.splice(active,1);}
        else if(op==='read'){const inp=q('[data-board-input]');inp.value='';inp.click();return;}
        else if(op==='open'){api.apply(items[active].project);api.closeModal();api.notify('已打开该子图，改完可回到「论文拼图」替换原位置。');return;}
        else if(op==='edit'){
          const idx=active;
          openFigureEditor({...api,getState:()=>items[idx].project,onApply:next=>{items[idx].project=next;queueMicrotask(show);}});return;
        }else if(['save','export','zip'].includes(op)){
          const safe=validateBoard(board);
          b.disabled=true;
          try{
            if(op==='save'){
              const blob=new Blob([JSON.stringify(safe)],{type:'application/json'});
              if(blob.size>120*1024*1024)throw Error('拼图项目超过 120 MB，请减少子图后保存。');
              downloadBlob(blob,safe.projectName+'.sciplot-board.json');
            }else if(op==='export')await exportFigure(safe,{format,filename:safe.projectName});
            else{
              const entries=[];
              for(const [i,item] of safe.items.entries()){
                if(!root.isConnected)return;
                const n=String(i+1).padStart(2,'0');
                report('正在生成子图 '+(i+1)+' / '+safe.items.length);
                const part=await createFigureBlob(item.project,{format:format==='pdf'?'svg':format,dpi:safe.dpi});
                entries.push({name:n+'.'+part.extension,data:new Uint8Array(await part.blob.arrayBuffer())},{name:n+'.sciplot.json',data:JSON.stringify(item.project)});
                if(entries.reduce((a,e)=>a+(e.data.length||0),0)>150*1024*1024)throw Error('子图合计超过 150 MB，请降低分辨率或选用 SVG。');
              }
              if(root.isConnected)downloadBlob(createZip(entries),safe.projectName+'-分图.zip');
            }
            report(op==='zip'&&format==='pdf'?'已按矢量 SVG 打包子图和项目。':'已交给系统保存，请核对目标文件。');
          }finally{b.disabled=false;}
          return;
        }
        show();
      }catch(error){report(error.message,true);}
    });
    preview();q('.pb-item[aria-selected=true]')?.scrollIntoView({block:'nearest'});
  }
  show();
}
