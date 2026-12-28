import { describeColumn, processColumn } from './data-processing.js';
import { renderPlot } from './plot-engine.js';
import { downloadBlob } from './export-utils.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = q => document.querySelector(q);
const numeric = value => value === null || value === undefined || !Number.isFinite(value) ? '—' : Number(value.toPrecision(6)).toLocaleString('en-US',{maximumSignificantDigits:6});
const statsLabels = [['count','有效数据'],['missing','缺失值'],['mean','均值'],['median','中位数'],['std','样本标准差'],['variance','样本方差'],['min','最小值'],['max','最大值'],['q1','下四分位数'],['q3','上四分位数'],['sem','均值标准误'],['rms','均方根']];
const categories = [
 ['stats','统计概览','Σ','先认识你的数据'],['calculate','简单计算','ƒ','计算、归一化'],['filter','平滑与滤波','∿','10 种可选方法'],['outliers','异常值处理','◇','识别与修正'],['calculus','求导与积分','∫','变化率与累积量'],['missing','缺失值补全','⋯','按 X 线性插值']
];
const methods = {
 calculate:[['scalar','标量计算 · y 与常数'],['column-math','列间计算 · 两列运算'],['normalize','数据归一化 / 标准化'],['detrend','线性去趋势 · Detrend']],
 filter:[['moving-average','滑动平均 · Moving average'],['median-filter','中值滤波 · Median'],['gaussian-filter','高斯平滑 · Gaussian'],['savitzky-golay','Savitzky–Golay 多项式平滑'],['lowpass','一阶指数低通 · EMA'],['butterworth-low','Butterworth 低通'],['butterworth-high','Butterworth 高通'],['notch','指定频率陷波 · IIR Notch'],['fir','低通 / 高通 / 带通 / 带阻 · FIR'],['rolling-rms','滑动均方根 · RMS']],
 outliers:[['outliers','全局阈值 · IQR / Z-score'],['hampel','局部中位数 · Hampel']],calculus:[['derivative','一阶数值导数 · dY / dX'],['integral','累积梯形积分 · ∫Y dX']],missing:[['fill-missing','内部缺失值 · 线性插值']]
};
const descriptions = {
 'moving-average':'以当前点为中心，对窗口内有效数值求均值。适合减小随机波动，尖峰会变平；边缘使用可用邻域，原始缺失点仍保留。',
 'median-filter':'用窗口内的中位数替代当前值。适合抑制孤立尖峰或脉冲噪声；中心缺失值保持为空。',
 'gaussian-filter':'按高斯权重对邻域加权平均。σ 越大，平滑越强；σ 以采样点为单位，边缘权重会重新归一化。',
 'savitzky-golay':'在滑动窗口内拟合局部多项式，并在当前点求值。可保留峰形与局部趋势；多项式阶数必须小于窗口长度。',
 'lowpass':'按 yₙ = αxₙ + (1−α)yₙ₋₁ 递推。α 越小，平滑越强。此方法为单向因果滤波，会引入滞后；缺失处重新起算。',
 'butterworth-low':'选择 2–8 阶 Butterworth 低通，保留慢变信号。离线处理可选择双向零相位，实时仿真选择单程。',
 'butterworth-high':'选择 2–8 阶 Butterworth 高通，抑制缓慢趋势。双向处理会改变幅度响应。',
 notch:'窄带陷波适合去除稳定的工频干扰。确认采样率高于目标频率两倍，Q 越大陷波越窄。',
 fir:'窗函数设计的对称有限冲激响应滤波器。增加抽头数能缩窄过渡带，也需要更长的数据段。',
 'rolling-rms':'在每个连续段内计算滑动均方根，用于观察振动有效值和幅值变化。',
 hampel:'对突发尖峰进行局部稳健识别，用局部中位数替换异常点。建议先比较原曲线再决定是否采用。',
 detrend:'逐段拟合并移除最小二乘直线，保留相对趋势的偏差。',
 scalar:'将源列的每个有效值与常数进行运算。除零、无穷或溢出结果会保留为缺失值，并在处理说明中标出。',
 'column-math':'按行对齐两列进行加、减、乘、除。任何一列缺失时，结果保持缺失；不会重新排序或改变行数。',
 normalize:'Min–max 将数值缩放到 [0, 1]；Z-score 使用样本标准差标准化。常量列输出 0。处理后量纲会改变。',
 outliers:'IQR 使用四分位距确定上下界；Z-score 根据均值和样本标准差识别异常值。只处理被识别的点，已有缺失值保留。',
 derivative:'根据实际 X 间距计算一阶导数，内部使用三点公式，分段端点使用单边差分。X 必须严格递增；缺失处断开。结果单位为 Y / X。',
 integral:'以实际 X 间距进行累积梯形积分。X 必须严格递增，每个连续有效段从 0 起算，不跨越缺失区间。结果单位为 Y × X。',
 'fill-missing':'利用两侧有效值按 X 坐标线性插值。只补全内部缺口，不外推首尾，不为缺失 X 的点造值；有效 X 必须严格递增。'
};
let context = null, config = null, result = null, processingError = '', category = 'stats';

function sampleRate(dataset,xColumn){let step=null;for(let i=1;i<dataset.rows.length;i++){const a=dataset.rows[i-1][xColumn],b=dataset.rows[i][xColumn];if(Number.isFinite(a)&&Number.isFinite(b)&&b>a){step=b-a;break;}}return step?Number((1/step).toPrecision(8)):100;}
export function openProcessing(callbacks){context=callbacks;const state=context.getState(),source=context.getSelectedSeries?.()||state.series.find(s=>s.visible!==false)||state.series[0];category='stats';result=null;processingError='';config={column:source?.yColumn??1,xColumn:source?.xColumn??0,method:'moving-average',window:7,degree:2,sigma:1.5,alpha:.25,operator:'multiply',value:1,otherColumn:state.dataset.columns.length>2?2:0,normalize:'minmax',outlierRule:'iqr',threshold:1.5,action:'remove',sampleRate:sampleRate(state.dataset,source?.xColumn??0),cutoff:0,cutoffHigh:0,order:2,phase:'causal',quality:30,taps:51,taper:'hamming',firType:'bandpass',filterType:'lowpass',name:'',addToPlot:true};config.cutoff=Number((config.sampleRate*.1).toPrecision(6));config.cutoffHigh=Number((config.sampleRate*.25).toPrecision(6));render();}
function select(label,key,choices,value=config[key]){return `<label class="control-label">${label}</label><select class="form-control" data-process-option="${key}" aria-label="${label}">${choices.map(([v,n])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(n)}</option>`).join('')}</select>`;}
function input(label,key,extra=''){return `<label class="control-label">${label}</label><input class="form-control" type="number" data-process-option="${key}" aria-label="${label}" value="${esc(config[key])}" ${extra}>`;}
function dimensionChanged(){return ['derivative','integral','normalize'].includes(config.method);}
function calculate(){result=null;processingError='';if(category==='stats')return;try{const opts={...config,method:config.method.startsWith('butterworth')?'butterworth':config.method,filterType:config.method==='butterworth-high'?'highpass':'lowpass'};result=processColumn(context.getState().dataset,opts);if(result.statistics.count===0)processingError='当前参数未产生有效结果，请调整方法或参数后再应用。';}catch(e){processingError=e.message;}}
function parameters(){const m=config.method,ds=context.getState().dataset,cols=ds.columns.map((n,i)=>[i,n]);let body='';
 if(['moving-average','median-filter','gaussian-filter','savitzky-golay','rolling-rms','hampel'].includes(m))body+=`<div>${input('窗口长度（奇数）','window',['rolling-rms','hampel','savitzky-golay'].includes(m)?'min="3" max="101" step="2"':'min="1" max="101" step="2"')}</div>`;
 if(m==='gaussian-filter')body+=`<div>${input('高斯 σ（采样点）','sigma','min="0.1" step="0.1"')}</div>`;
 if(m==='savitzky-golay')body+=`<div>${select('多项式阶数','degree',[[2,'二阶 · 2'],[3,'三阶 · 3'],[4,'四阶 · 4'],[5,'五阶 · 5']])}</div>`;
 if(m==='lowpass')body+=`<div>${input('平滑系数 α','alpha','min="0.001" max="1" step="0.05"')}</div>`;
 if(m.startsWith('butterworth')||m==='notch'||m==='fir'){
   const band=m==='fir'&&config.firType.startsWith('band');
   if(m==='fir')body+=`<div>${select('通带类型','firType',[['lowpass','低通'],['highpass','高通'],['bandpass','带通'],['bandstop','带阻']])}</div><div>${select('窗函数','taper',[['hamming','Hamming'],['hann','Hann'],['blackman','Blackman']])}</div>`;
   body+=`<div>${input('采样频率 fs（Hz）','sampleRate','min="0.0001" step="any"')}</div><div>${input(m==='notch'?'陷波中心（Hz）':band?'下限频率（Hz）':'截止频率 fc（Hz）','cutoff','min="0.0001" step="any"')}</div>`;
   if(band)body+=`<div>${input('上限频率（Hz）','cutoffHigh','min="0.0001" step="any"')}</div>`;
   if(m.startsWith('butterworth'))body+=`<div>${select('单程阶数','order',[2,4,6,8].map(n=>[n,n+' 阶']))}</div>`;
   if(m==='notch')body+=`<div>${input('品质因数 Q','quality','min="0.01" step="any"')}</div>`;
   if(m==='fir')body+=`<div>${input('抽头数 (奇数)','taps','min="5" max="501" step="2"')}</div>`;
   else body+=`<div>${select('滤波方向','phase',[['causal','单程 · 因果'],['zero','双向 · 零相位']])}</div>`;
   body+='<p class="parameter-note">所有频率需低于 fs / 2。采样率按 X 的单位为秒估算，请核对单位和采样间隔。</p>';
 }
 if(m==='hampel')body+=`<div>${input('局部偏差阈值','threshold','step="0.1" min="0.1"')}</div>`;
 if(m==='scalar'||m==='column-math'){body+=`<div>${select('计算方式','operator',[['add','加 · y + 参数'],['subtract','减 · y − 参数'],['multiply','乘 · y × 参数'],['divide','除 · y ÷ 参数']])}</div>`;body+=m==='scalar'?`<div>${input('计算常数','value','step="any"')}</div>`:`<div>${select('参与计算的第二列','otherColumn',cols)}</div>`;}
 if(m==='normalize')body+=`<div class="span-two">${select('归一化方法','normalize',[['minmax','Min–max · 缩放到 [0, 1]'],['zscore','Z-score · 均值 0，标准差 1']])}</div>`;
 if(m==='outliers')body+=`<div>${select('异常值判别方法','outlierRule',[['iqr','IQR · 四分位距'],['zscore','Z-score · 标准分数']])}</div><div>${input(config.outlierRule==='iqr'?'IQR 倍数 k':'Z-score 阈值','threshold','min="0.1" step="0.1"')}</div><div class="span-two">${select('异常值处理方式','action',[['remove','置为缺失 · 图中断开'],['clip','截到阈值边界 · Winsorize'],['interpolate','先移除，再按 X 线性插值']])}</div>`;
 return body?`<div class="processing-parameters">${body}</div>`:'';
}
function preview(){const state=context.getState(),ds=result?.dataset||state.dataset,showRaw=!result||!dimensionChanged(),raw={id:'raw',name:result?'原始数据':ds.columns[config.column],xColumn:config.xColumn,yColumn:config.column,color:result?'#b0b9b3':'#347c9c',width:1.4,dash:'solid',marker:'none',markerSize:4,visible:true};const series=showRaw?[raw]:[];if(result)series.push({...raw,id:'processed',name:'处理结果',yColumn:result.columnIndex,color:'#16715f',width:2.2,marker:'circle',markerSize:3});const ylabel=result&&dimensionChanged()?({derivative:'dY / dX',integral:'∫Y dX',normalize:config.normalize==='zscore'?'Z-score':'归一化值'}[config.method]):state.dataset.columns[config.column];return renderPlot({dataset:ds,series,chartType:'line-scatter',axes:{xLabel:ds.columns[config.xColumn],yLabel:ylabel,fontFamily:'Arial',fontSize:14,grid:true,minorTicks:false,frame:false},legend:{show:true,position:'top-left',border:false},inset:{enabled:false},axisBreak:{enabled:false},title:''},{width:760,height:310});}
function render(){if(!context)return;calculate();const ds=context.getState().dataset,before=describeColumn(ds,config.column),after=result?.statistics,cols=ds.columns.map((n,i)=>[i,n]);const selected=categories.find(c=>c[0]===category);const topStats=[['count','有效数据'],['mean','均值'],['std','标准差'],['min','最小值'],['max','最大值'],['median','中位数']];context.openModal(`<div class="modal-header"><div><h2>数据处理 <span class="processing-beta">ANALYSIS LAB</span></h2><p>选择处理方法，比较处理结果，再决定是否应用。</p></div><button class="icon-button" data-action="close-modal" aria-label="关闭">✕</button></div><div class="processing-layout"><nav class="processing-nav">${categories.map(([id,name,symbol,note])=>`<button data-process-category="${id}" class="${category===id?'active':''}"><span class="processing-symbol">${symbol}</span><span><strong>${name}</strong><small>${note}</small></span></button>`).join('')}<div class="processing-safety">原始数据始终保留<br>处理结果另存为新列</div></nav><div class="processing-main"><div class="processing-source"><div>${select('处理的数据列 Y','column',cols)}</div><div>${select('对应的 X 数据列','xColumn',cols)}</div></div>${category!=='stats'?`<div class="processing-method">${select('处理方法','method',methods[category])}</div>${parameters()}<p class="algorithm-description">${descriptions[config.method]}</p>`:'<div class="processing-intro"><strong>描述统计</strong><span>统计使用全部有限数值，缺失值不参与计算。</span></div>'}<div class="stat-cards">${topStats.map(([key,label])=>`<div><span>${label}${after?' · 处理后':''}</span><strong>${numeric((after||before)[key])}</strong>${after?`<small>原始 ${numeric(before[key])}</small>`:''}</div>`).join('')}</div>${processingError?`<div class="inline-error">${esc(processingError)}</div>`:''}<div class="processing-preview"><div class="processing-preview-heading"><strong>${result?'处理预览':'原始数据'}</strong><span>${result?(dimensionChanged()?'量纲已改变，单独显示处理结果':'灰色：原始数据 · 绿色：处理结果'):'切换左侧方法，可预览计算结果'}</span></div>${preview()}</div>${category==='stats'?`<div class="stats-table-wrap"><table class="stats-table"><tbody>${[['variance','样本方差'],['sem','均值标准误'],['q1','下四分位数 Q1'],['q3','上四分位数 Q3'],['rms','均方根 RMS'],['missing','缺失值']].map(([key,label])=>`<tr><th>${label}</th><td>${numeric(before[key])}</td></tr>`).join('')}</tbody></table><p>标准差与方差使用 n − 1；四分位数采用线性插值（R7）。仅 1 个有效值时不计算样本标准差。</p></div>`:result?`<div class="processing-report"><strong>${esc(result.report.label)} · ${result.report.changedCount.toLocaleString()} 行发生变化</strong>${(Array.isArray(result.report.details)?result.report.details:[result.report.details]).filter(Boolean).map(t=>`<p>${esc(t)}</p>`).join('')}</div>`:''}${category!=='stats'?`<div class="processing-result"><div><label class="control-label">结果列名称</label><input class="form-control" data-process-name aria-label="结果列名称" maxlength="80" value="${esc(config.name)}" placeholder="${esc(result?.dataset.columns[result.columnIndex]||'自动按处理方法命名')}"></div><label class="processing-plot-choice"><input type="checkbox" data-process-plot ${config.addToPlot?'checked':''}>${dimensionChanged()?'切换到结果曲线（原曲线保留）':'将结果作为新曲线叠加到图中'}</label></div>`:''}</div></div><div class="modal-footer"><small>${ds.rows.length.toLocaleString()} 行原始数据 · 所有计算在本地执行</small><div><button class="button ghost" data-process-export>导出统计</button>${category!=='stats'?'<button class="button soft" data-process-preview>更新预览</button>':''}<button class="button primary" data-process-apply ${category==='stats'||!result||processingError?'disabled':''}>生成结果列${config.addToPlot?'并绘图':''}</button></div></div>`,{wide:true});$('#modal').classList.add('modal-processing');}

document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!context)return;if(b.dataset.processCategory){category=b.dataset.processCategory;config.name='';if(category!=='stats')config.method=methods[category][0][0];render();return;}if(b.hasAttribute('data-process-preview')){render();return;}if(b.hasAttribute('data-process-export')){const ds=context.getState().dataset,a=describeColumn(ds,config.column),bstat=result?.statistics;const csv='\ufeff指标,原始数据'+(bstat?',处理结果':'')+'\r\n'+statsLabels.map(([key,label])=>`${label},${a[key]??''}${bstat?','+(bstat[key]??''):''}`).join('\r\n');downloadBlob(new Blob([csv],{type:'text/csv;charset=utf-8'}),'数据统计.csv');context.notify('统计结果已导出为 CSV');return;}if(b.hasAttribute('data-process-apply')){calculate();if(!result||processingError){context.notify(processingError||'请选择处理方法',true);render();return;}try{context.onApply(result,{recipe:{...config},addToPlot:config.addToPlot,replaceView:dimensionChanged(),xColumn:config.xColumn,method:config.method,yLabel:config.method==='derivative'?'dY / dX':config.method==='integral'?'∫Y dX':config.normalize==='zscore'?'Z-score':'归一化值'});context.closeModal();context.notify(`已生成「${result.dataset.columns[result.columnIndex]}」，原始数据已保留`);context=null;}catch(err){context.notify(err.message,true);}}});
document.addEventListener('change',e=>{const el=e.target;if(!context)return;if(el.hasAttribute('data-process-plot')){config.addToPlot=el.checked;const button=$('[data-process-apply]');if(button)button.textContent='生成结果列'+(config.addToPlot?'并绘图':'');return;}const key=el.dataset.processOption;if(!key)return;config[key]=['column','xColumn','window','sigma','alpha','degree','value','otherColumn','threshold','sampleRate','cutoff','cutoffHigh','quality','order','taps'].includes(key)?Number(el.value):el.value;if(key==='column'||key==='method')config.name='';if(key==='xColumn'){config.sampleRate=sampleRate(context.getState().dataset,config.xColumn);config.cutoff=Number((config.sampleRate*.1).toPrecision(6));config.cutoffHigh=Number((config.sampleRate*.25).toPrecision(6));}if(key==='method'&&config.method==='hampel')config.threshold=3;if(key==='outlierRule')config.threshold=config.outlierRule==='iqr'?1.5:3;render();});
document.addEventListener('input',e=>{
 const el=e.target;if(!context)return;
 if(el.hasAttribute('data-process-name'))config.name=el.value;
 if(el.type==='number'&&el.dataset.processOption){
  config[el.dataset.processOption]=el.value===''?NaN:Number(el.value);result=null;
  const apply=$('[data-process-apply]');if(apply)apply.disabled=true;
  const hint=$('.processing-preview-heading span');if(hint)hint.textContent='参数已修改，点击「更新预览」查看结果';
 }
});
