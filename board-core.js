import { validateProject } from './data-core.js';
import { renderPlot } from './plot-engine.js';

const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[s]));
const round=v=>Math.round(v*10000)/10000;
function checked(n,min,max,label,integer=false){
  if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(`${label}应在 ${min}–${max} 之间。`);
  return n;
}
function text(s,len){
  if(typeof s!=='string'||s.length>len)throw Error('拼图文字格式不正确。');
  return s;
}
export function newBoard(projects){
  const cols=projects.length===1?1:projects.length===3?3:2;
  const first=projects[0];
  const group=first?.paper?.label?.match(/^图\d+\.\d+/)?.[0];
  return validateBoard({boardVersion:1,projectName:(first?.projectName.startsWith('模拟 · ')?'模拟 · ':'')+(group||'论文')+' 组合图',
    columns:cols,widthMM:projects.length===1?(first?.figure.widthMM||90):cols===3?180:156,
    gapMM:4,paddingMM:0,captionPt:9,numbering:'lower',showTitles:false,shareX:false,
    background:'#ffffff',dpi:600,
    items:projects.map(project=>({project,caption:(project.paper?.label||project.projectName).split(' · ').at(-1).slice(0,120)}))});
}
export function validateBoard(obj){
  if(!obj||obj.boardVersion!==1||!Array.isArray(obj.items)||!obj.items.length||obj.items.length>12)throw Error('一个拼图项目支持 1–12 张子图。');
  if(!['lower','upper','number','none'].includes(obj.numbering)||typeof obj.showTitles!=='boolean'||typeof obj.shareX!=='boolean')throw Error('拼图的标注或坐标设置无效。');
  if(!/^#[0-9a-f]{6}$/i.test(obj.background))throw Error('拼图背景颜色无效。');
  const board={boardVersion:1,projectName:text(obj.projectName,240),columns:checked(obj.columns,1,4,'列数',true),
    widthMM:checked(obj.widthMM,20,500,'画布宽度'),gapMM:checked(obj.gapMM,0,50,'间距'),
    paddingMM:checked(obj.paddingMM,0,50,'边距'),captionPt:checked(obj.captionPt,4,30,'图注字号'),
    numbering:obj.numbering,showTitles:obj.showTitles,shareX:obj.shareX,background:obj.background,
    dpi:checked(obj.dpi,72,1200,'分辨率',true),
    items:obj.items.map(v=>({caption:text(v?.caption,120),project:validateProject(v?.project)}))};
  const geo=boardGeometry(board);
  board.figure={widthMM:board.widthMM,heightMM:geo.heightMM,dpi:board.dpi,background:board.background};
  return board;
}

function label(b,index){
  if(b.numbering==='none')return '';
  if(b.numbering==='number')return String(index+1)+'.';
  return '('+String.fromCharCode((b.numbering==='upper'?65:97)+index)+')';
}
function lines(s,max){
  let width=0,run='',parts=[];
  for(const c of s){
    const w=c.charCodeAt(0)>255?1:.56;
    if(run&&width+w>max){parts.push(run.trim());run='';width=0;}
    run+=c;width+=w;
  }
  if(run)parts.push(run.trim());
  return parts;
}
export function boardGeometry(board){
  const cols=Math.min(board.columns,board.items.length),gap=board.gapMM,pad=board.paddingMM;
  const panelW=(board.widthMM-pad*2-gap*(cols-1))/cols;
  if(panelW<15)throw Error('子图可用宽度小于 15 mm，请增加画布宽度或减少列数。');
  const fs=board.captionPt*25.4/72,panels=[];
  let top=pad;
  for(let i=0;i<board.items.length;i+=cols){
    const row=board.items.slice(i,i+cols);
    const cells=row.map(({project,caption},j)=>{
      const fig=project.figure,h=panelW*fig.heightMM/fig.widthMM;
      const txt=[label(board,i+j),board.showTitles?caption:''].filter(Boolean).join(' ');
      const captions=lines(txt,(panelW-1)/fs);
      const x=pad+j*(panelW+gap)+(cols-row.length)*(panelW+gap)/2;
      return {x,w:panelW,h,captions};
    });
    const maxH=Math.max(...cells.map(c=>c.h));
    for(const cell of cells)panels.push({...cell,y:top+(maxH-cell.h)/2,captionY:top+maxH+fs});
    top+=maxH+Math.max(...cells.map(c=>c.captions.length))*fs*1.38+gap;
  }
  const heightMM=round(Math.max(20,top-gap+pad));
  if(heightMM>500)throw Error('整图高度超过 500 mm，请增加列数或减小宽度。');
  return {panels,heightMM,fs};
}

function commonX(board){
  const first=board.items[0].project;
  let lo=Infinity,hi=-Infinity;
  for(const {project:p} of board.items){
    if(p.axes.xScale!==first.axes.xScale||p.axes.xReverse!==first.axes.xReverse||p.axes.xLabel!==first.axes.xLabel||p.axisBreak.enabled)
      throw Error('统一 X 范围要求各图的横轴标题、方向和比例相同，且没有断轴。');
    for(const s of p.series)if(s.visible)for(const row of p.dataset.rows){
      const x=row[s.xColumn];
      if(Number.isFinite(x)&&Number.isFinite(row[s.yColumn])&&(x>0||p.axes.xScale!=='log')){lo=Math.min(lo,x);hi=Math.max(hi,x);}
    }
  }
  if(!(lo<hi))throw Error('未找到有效的公共 X 范围。');
  return {xMin:lo,xMax:hi,xStep:''};
}

/** Physical geometry is in mm. Nested SVG keeps labels editable and clip IDs unique. */
export function renderBoard(board){
  const {panels,heightMM,fs}=boardGeometry(board),bounds=board.shareX?commonX(board):null;
  let out=`<svg xmlns="http://www.w3.org/2000/svg" class="scientific-board" width="${board.widthMM}mm" height="${heightMM}mm" viewBox="0 0 ${board.widthMM} ${heightMM}" role="img" aria-label="${esc(board.projectName)}"><title>${esc(board.projectName)}</title><rect width="100%" height="100%" fill="${board.background}"/>`;
  board.items.forEach(({project},i)=>{
    const cell=panels[i],state=bounds?{...project,axes:{...project.axes,...bounds}}:project;
    const content=renderPlot(state,{width:900,interactive:false,clean:true});
    const svg=content.replace(/^<svg\b[^>]*>/,root=>root.replace(/ width="[^"]+" height="[^"]+"/,` x="${round(cell.x)}" y="${round(cell.y)}" width="${round(cell.w)}" height="${round(cell.h)}"`));
    out+=`<g class="board-item" data-item="${i}">${svg}`;
    cell.captions.forEach((word,j)=>{
      out+=`<text text-anchor="middle" x="${round(cell.x+cell.w/2)}" y="${round(cell.captionY+j*1.38*fs)}" font-size="${round(fs)}" fill="#151515" font-family="Times New Roman, SimSun, 宋体, serif">${esc(word)}</text>`;
    });
    out+='</g>';
  });
  return out+'</svg>';
}
