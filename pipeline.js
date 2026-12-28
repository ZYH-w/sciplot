import {processColumn} from './data-processing.js';

const fields={
 'moving-average':['window'],'rolling-rms':['window'],'median-filter':['window'],
 'gaussian-filter':['window','sigma'],'savitzky-golay':['window','degree'],
 butterworth:['sampleRate','cutoff','order','filterType','phase'],
 notch:['sampleRate','cutoff','quality','phase'],
 fir:['sampleRate','firType','cutoff','cutoffHigh','taps','taper'],
 lowpass:['alpha'],hampel:['window','threshold'],detrend:[],
 scalar:['operator','value'],'column-math':['operator'],normalize:['normalize'],
 outliers:['outlierRule','threshold','action'],derivative:[],integral:[],'fill-missing':[]
};
const names={window:'窗口',sigma:'σ',degree:'阶数',sampleRate:'fs',cutoff:'频率',order:'阶数',filterType:'类型',
 phase:'方向',quality:'Q',firType:'通带',cutoffHigh:'上限',taps:'抽头数',taper:'窗函数',alpha:'α',threshold:'阈值',
 operator:'运算',value:'常数',normalize:'归一化',outlierRule:'判据',action:'处理'};
const labels={lowpass:'低通',highpass:'高通',bandpass:'带通',bandstop:'带阻',causal:'单程',zero:'双向零相位',
 add:'加',subtract:'减',multiply:'乘',divide:'除',minmax:'最小最大值',zscore:'Z-score',iqr:'四分位距',
 remove:'移除',clip:'截断',interpolate:'线性插值'};
const ensure=(x,label)=>{
 if(typeof x!=='string'||!x.trim()||x.length>500)throw Error('处理记录中'+label+'无效。');
 return x;
};
function stepSize(dataset,x){
 for(let i=1;i<dataset.rows.length;i++){
   const a=dataset.rows[i-1][x],b=dataset.rows[i][x];
   if(Number.isFinite(a)&&Number.isFinite(b))return b-a;
 }
 return null;
}
export function validateSteps(steps){
 if(!Array.isArray(steps)||steps.length>100)throw Error('数据处理记录格式无效。');
 return steps.map(s=>{
   if(!s||!Object.hasOwn(fields,s.method)||!s.settings||typeof s.settings!=='object')throw Error('处理记录包含未知方法。');
   const settings={};
   for(const k of fields[s.method]){
     const v=s.settings[k];if(v===undefined)continue;
     if(!Number.isFinite(v)&&!(typeof v==='string'&&v.length<=50))throw Error('处理记录中参数无效。');
     settings[k]=v;
   }
   const step={method:s.method,label:ensure(s.label,'方法'),x:ensure(s.x,'横轴列名'),
    source:ensure(s.source,'数据列名'),output:ensure(s.output,'输出列名'),settings};
   if(s.method==='column-math')step.other=ensure(s.other,'第二列');
   if(s.stepSize!==undefined&&s.stepSize!==null){
      if(!Number.isFinite(s.stepSize)||s.stepSize<=0)throw Error('处理记录中的采样步长无效。');
      step.stepSize=s.stepSize;
   }
   return step;
 });
}

export function recordStep(dataset,config,result){
 const settings={...config};
 if(config.method==='butterworth-low'||config.method==='butterworth-high'){
   settings.method='butterworth';
   settings.filterType=config.method==='butterworth-high'?'highpass':'lowpass';
 }
 const index=config.xColumn??0;
 const step={method:settings.method,label:result.report.label,source:dataset.columns[config.column??1],x:dataset.columns[index],
   output:result.dataset.columns[result.columnIndex],settings,other:dataset.columns[config.otherColumn]};
 if(['butterworth','notch','fir'].includes(settings.method))step.stepSize=stepSize(dataset,index);
 return validateSteps([step])[0];
}

export function stepCaption(step){
 const info=Object.entries(step.settings).map(([k,v])=>(names[k]||k)+' '+(Object.hasOwn(labels,v)?labels[v]:v));
 return [step.label,...info].join(' · ');
}

export function replaySteps(source,steps){
 const list=validateSteps(steps);
 let data=source;
 const find=name=>{
   const idx=data.columns.indexOf(name);
   if(idx<0)throw Error('缺少处理所需的列「'+name+'」。');
   if(data.columns.lastIndexOf(name)!==idx)throw Error('列名重复，无法确定处理来源「'+name+'」。');
   return idx;
 };
 for(const [i,s] of list.entries()){
   try{
    if(data.columns.includes(s.output))throw Error('已有同名结果列「'+s.output+'」，请使用原始表或关闭重算。');
    const xColumn=find(s.x);
    if(s.stepSize!==undefined){
      const dx=stepSize(data,xColumn);
      if(!dx||Math.abs(dx-s.stepSize)>s.stepSize*1e-4)throw Error('采样间隔与原图不同，请核对采样率后单独处理。');
    }
    const out=processColumn(data,{...s.settings,method:s.method,column:find(s.source),xColumn,
        otherColumn:s.other?find(s.other):undefined,name:s.output});
    if(out.statistics.count===0||out.dataset.columns[out.columnIndex]!==s.output)throw Error('无法生成有效的结果列「'+s.output+'」。');
    data=out.dataset;
   }catch(e){throw Error('第 '+(i+1)+' 步 '+s.label+'。'+e.message);}
 }
 return data;
}
