import {mapTemplateToDataset,matchTemplateColumns} from './batch-core.js';
import {checkFigure} from './figure-review.js';
import {stepCaption} from './pipeline.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function openReplacement(api,project,data){
 const {indices,mapping,matched}=matchTemplateColumns(project,data);
 const steps=project.steps||[];
 if(!indices.length){api.notify('请先在图上显示要保留的曲线。',true);return;}
 api.openModal(`<div class="modal-header"><div><h2>替换数据，沿用当前图</h2><p>保留可见曲线的样式、图例、标题和标注。隐藏曲线不参与换表。</p></div><button class="icon-button" aria-label="关闭" data-action="close-modal">✕</button></div>
 <div class="modal-body swap-grid"><div class="swap-settings"><b>${esc(data.name)}</b><small>${data.rows.length.toLocaleString()} 行 · 表头匹配 ${matched} / ${indices.length} 列</small>
 <label><input type="checkbox" data-fit checked> 自动适应坐标，关闭断轴和小窗</label>
 ${steps.length?`<label><input type="checkbox" data-replay ${matched<indices.length?'checked':''}> 按原表头重算 ${steps.length} 步处理</label><details><summary>查看处理步骤</summary>${steps.map(t=>`<p>${esc(t.source)} → ${esc(t.output)}<br>${esc(stepCaption(t))}</p>`).join('')}</details>`:''}
 <div data-select-fields>${indices.map(i=>`<label><span>${esc(project.dataset.columns[i])}</span>
 <select class="form-control" data-swap-field="${i}" aria-label="对应原列 ${esc(project.dataset.columns[i])}"><option value="">请选择新列</option>${data.columns.map((v,j)=>`<option value="${j}" ${mapping[i]===j?'selected':''}>${j+1}. ${esc(v)}</option>`).join('')}</select></label>`).join('')}
 <button class="text-button" data-swap="order">按原表列序填写</button></div>
 <small>请在右侧预览中核对量纲、方向和位置。带有数值的标注会沿用旧值。</small>
 </div><div class="swap-visual"><div data-swap-view></div><div class="swap-message" role="status"></div></div></div>
 <div class="modal-footer"><button class="button ghost" data-swap="back">返回导入</button><button class="button primary" data-swap="apply" disabled>确认替换</button></div>`,{wide:true});
 const root=document.querySelector('#modal-content'),q=s=>root.querySelector(s);
 root.closest('dialog').classList.add('modal-swap');
 let live;
 function preview(){
  const btn=q('[data-swap=apply]'),view=q('[data-swap-view]'),msg=q('.swap-message'),recalculate=!!q('[data-replay]')?.checked;
  live=null;btn.disabled=true;view.innerHTML='';q('[data-select-fields]').hidden=recalculate;
  for(const select of root.querySelectorAll('[data-swap-field]'))mapping[Number(select.dataset.swapField)]=select.value===''?null:Number(select.value);
  try{
   const next=mapTemplateToDataset(project,data,{mapping:recalculate?null:mapping,recalculate,autoRange:q('[data-fit]').checked});
   const check=checkFigure(next);
   view.innerHTML=check.svg;
   msg.textContent=check.warnings.join(' ')||'图框内 '+check.valid.toLocaleString()+' 个点，确认后仍可撤销。';
   live=next;btn.disabled=false;
  }catch(err){msg.textContent=err.message;}
 }
 root.onchange=preview;
 root.onclick=e=>{
  const op=e.target.closest('button')?.dataset.swap;
  if(op==='back'){api.back();return;}
  if(op==='order'){
    for(const select of root.querySelectorAll('[data-swap-field]'))select.value=select.dataset.swapField;
    preview();
  }
  if(op==='apply'&&live){api.apply(live);api.closeModal();api.notify('数据已替换，保留了当前图形样式');}
 };
 preview();
}
