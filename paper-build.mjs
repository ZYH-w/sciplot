import {readFile} from 'node:fs/promises';
import {applyFigure,makeFigureDemo} from './paper-templates.js';

// Personal templates require a separate explicit build. The public build
// never reads this file, even if it exists on the developer's machine.
export async function withLocalFigures(moduleText){
  const path=new URL('./artifacts/paper-personal.json',import.meta.url);
  const recipes=JSON.parse(await readFile(path,'utf8'));
  if(!Array.isArray(recipes)||!recipes.length||recipes.length>500)throw Error('本机模板目录不完整');
  const seen=new Set();
  for(const r of recipes){
    if(seen.has(r.id)||!/^[0-9a-z_-]+$/i.test(r.id)||r.dataset||r.rows||r.file||r.path||r.filename?.match(/[\\/]/))throw Error('模板不应包含数据表或路径');
    if(r.alternateLabel)r.alternate=true;
    applyFigure(r,makeFigureDemo(r),{fixed:true});seen.add(r.id);
  }
  const old='export const personalFigures = [];';
  if(!moduleText.includes(old))throw Error('找不到模板目录入口。');
  return moduleText.replace(old,()=>'export const personalFigures = '+JSON.stringify(recipes)+';');
}
