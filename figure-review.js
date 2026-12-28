import { renderPlot } from './plot-engine.js';

const finite=Number.isFinite;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/** Report possible presentation issues without changing values, axis limits or styles. */
export function checkFigure(project){
  const a=project.axes,p=project.paper,fig=project.figure,visible=project.series.filter(s=>s.visible!==false);
  const warnings=[],notes=[],engine=[];
  const svg=renderPlot(project,{clean:true,warnings:engine});
  warnings.push(...engine);
  if(!visible.length)warnings.push('当前没有可见曲线。');
  const bounds=(v,min,max)=>!(finite(min)&&v<min||finite(max)&&v>max);
  let outside=0,skipped=0,gaps=0,valid=0;
  const hidden=[];
  for(const s of visible){
    if(['lower','upper'].includes(s.paperRole)&&p?.bandShow)continue;
    let count=0;
    const layer=p?.layers?.length>1&&project.layout.mode==='single'?p.layers[s.panel]:null;
    if(p?.layers.length>1&&project.layout.mode==='single'&&!layer){warnings.push('「'+s.name+'」的图层不存在。');continue;}
    const right=s.axis==='right',logY=(right?a.y2Scale:a.yScale)==='log';
    const min=right?a.y2Min:s.panel&&layer?layer.yMin:a.yMin,max=right?a.y2Max:s.panel&&layer?layer.yMax:a.yMax;
    for(const row of project.dataset.rows){
      const x=row[s.xColumn],y=row[s.yColumn];
      if(!finite(x)||!finite(y)){gaps++;continue;}
      if(!bounds(x,a.xMin,a.xMax)||!bounds(y,min,max)||a.xScale==='log'&&x<=0||logY&&y<=0){outside++;continue;}
      const br=project.axisBreak;
      if(br.enabled&&a.xScale!=='log'&&!a.xReverse&&project.layout.mode==='single'&&x>br.from&&x<br.to){skipped++;continue;}
      count++;valid++;
    }
    if(!count||s.opacity===0||project.chartType==='scatter'&&s.markerSize===0)hidden.push(s.name);
  }
  if(hidden.length)warnings.push('以下曲线不可见，请检查范围、透明度或数据列。'+hidden.join('、'));
  if(outside)warnings.push('有 '+outside.toLocaleString()+' 个点在坐标范围外，确认是否有意裁切。');
  if(skipped)notes.push('横轴断口内省略 '+skipped.toLocaleString()+' 个点。');
  if(gaps)notes.push('有 '+gaps.toLocaleString()+' 处 XY 缺失，按断点处理。');
  if(!a.xLabel.trim()||!a.yLabel.trim())warnings.push('轴标题有空白，建议标注变量及单位。');
  if(visible.length>1&&!project.legend.show&&p?.kind!=='node')warnings.push('有多条曲线且未开启图例，请确认读者可以识别。');
  const factor=fig.widthMM*72/(900*25.4);
  const sizes=[a.labelSize,...(p?.showTicks===false?[]:[a.fontSize]),...(project.legend.show?[project.legend.fontSize]:[])];
  const smallest=Math.min(...sizes)*factor;
  if(smallest<4.99)warnings.push('坐标或图例字号低至 '+smallest.toFixed(1)+' pt，缩印时请核对可读性。');
  const styles=new Set();let repeats=false;
  for(const s of visible){
    const k=[s.panel,project.chartType==='scatter'?'':s.dash,project.chartType==='line'?'':s.marker,s.color.toLowerCase()].join('/');
    if(styles.has(k))repeats=true;
    styles.add(k);
  }
  if(repeats)notes.push('有相同线型、颜色及标记的曲线，确认能通过图例或位置区分。');
  if(project.dataset.synthetic||project.dataset.name.startsWith('模拟数据')||project.projectName.startsWith('模拟 · ')||/^\d+_模拟_/.test(project.dataset.name))warnings.push('当前为模拟预览数据，请用真实数据替换后再用于论文。');
  return {svg,warnings,notes,valid,outside,skipped,gaps,smallest};
}

export function reviewMarkup(project){
  const result=checkFigure(project);
  return `<details class="figure-check ${result.warnings.length?'attention':''}" ${result.warnings.length?'open':''}>
    <summary>导出前检查 · ${result.warnings.length?'有 '+result.warnings.length+' 项需要核对':'未发现常见问题'}</summary>
    <div class="check-body"><div class="check-preview">${result.svg}</div>
      <div class="check-details"><strong>图框内 ${result.valid.toLocaleString()} 个点 · 最小设定字号 ${result.smallest.toFixed(1)} pt</strong>
      ${result.warnings.map(s=>`<p class="check-warning">${esc(s)}</p>`).join('')}
      ${result.notes.map(s=>`<p>${esc(s)}</p>`).join('')}<p>请按目标期刊再次检查单位、字号和图例位置。</p></div>
    </div></details>`;
}
