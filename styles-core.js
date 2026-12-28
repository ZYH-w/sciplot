import {validateProject} from './data-core.js';
const copy=o=>structuredClone(o);
const refs=['xColumn','yColumn','xErrorColumn','yErrorColumn','yErrorMinusColumn','yErrorPlusColumn'];
const stripKeys=(obj,keys)=>Object.fromEntries(Object.entries(obj).filter(([k])=>!keys.includes(k)));

export function styleFromProject(input,fixed=false){
 const p=validateProject(input),axes=copy(p.axes);
 const style={fixed:!!fixed,chartType:p.chartType,axes,legend:p.legend,figure:p.figure,
    layout:p.layout,annotations:p.annotations,palette:p.palette,title:p.title,
    series:p.series.map(s=>stripKeys(s,['id',...refs,...(p.paper?[]:['name','visible'])]))};
 if(p.paper)style.paper=copy(p.paper);
 if(fixed){style.inset=p.inset;style.axisBreak=p.axisBreak;}
 else{
   for(const k of ['xMin','xMax','yMin','yMax','y2Min','y2Max','xStep','yStep','y2Step'])axes[k]='';
   if(p.paper)for(const l of style.paper.layers)Object.assign(l,{yMin:'',yMax:'',yStep:'',first:''});
 }
 return style;
}

export function validStoredTemplate(v){
 if(typeof v?.name!=='string'||!v.name.trim()||!v.style||!Array.isArray(v.style.series))return null;
 try{
   const input={...v.style,schemaVersion:1,dataset:{name:'样式',columns:['X','Y'],rows:[[1,1],[2,2]]},
    series:v.style.series.map((s,i)=>({...s,id:'template-'+i,xColumn:0,yColumn:1}))};
   const checked=styleFromProject(input,v.style.fixed===true);
   return {name:v.name.trim().slice(0,80),style:checked};
 }catch{return null;}
}

export function applyStoredTemplate(project,stored){
 const saved=validStoredTemplate(stored);
 if(!saved)throw Error('模板格式无效。');
 const {series:styles,fixed,...fields}=saved.style;
 const source=validateProject(project);
 if(fields.paper&&source.series.length!==styles.length)throw Error('此论文模板需要 '+styles.length+' 条曲线，当前有 '+source.series.length+' 条。请先调整曲线数量和顺序。');
 const next={...source,...fields,template:'custom'};
 if(!fields.paper)delete next.paper;
 else next.paper.label=saved.name;
 if(!fixed){next.axisBreak={enabled:false};next.inset={enabled:false};}
 next.series=source.series.map((s,i)=>({...s,...styles[i%styles.length]}));
 return validateProject(next);
}
