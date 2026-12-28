import {minorTickValues,gridPaths,legendPlacement,legendBackdrop,legendTextWidth} from './grid-legend.js';
/** Geometry for compact journal graphs. Inputs are validated project fields.
 * Axis factors affect labels only. Every path, marker and band uses raw values.
 */
const finite=Number.isFinite;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const n=v=>Math.round(v*1000)/1000;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const dashAttr=s=>s?' stroke-dasharray="'+s+'"':'';
const rect=r=>`x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}"`;
const power=i=>String(i).split('').map(c=>c==='-'?'⁻':'⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('');
function rich(text,italic,axis=false){
  const name=String(text??'');
  if(!italic)return esc(name);
  if(axis)return /^[a-zA-Zα-ω](?=\s*[(（]|$)/u.test(name)?'<tspan font-style="italic">'+esc(name[0])+'</tspan>'+esc(name.slice(1)):esc(name);
  return name.split(/(?<=^|[（(])([a-zA-Zα-ω])(?=$|[（(）)])/gu).map((s,i)=>i%2?`<tspan font-style="italic">${esc(s)}</tspan>`:esc(s)).join('');
}

export function intervalStats(state){
  const pick=role=>state.series.find(s=>s.paperRole===role);
  const lower=pick('lower'),upper=pick('upper'),obs=pick('observed');
  const stats={count:0,inside:0,outside:[],invalid:0,coverage:null};
  if(!lower||!upper||lower.xColumn!==upper.xColumn)return stats;
  for(const [i,row] of state.dataset.rows.entries()){
    const x=row[lower.xColumn],lo=row[lower.yColumn],hi=row[upper.yColumn];
    if(![x,lo,hi].every(finite))continue;
    if(lo>hi){stats.invalid++;continue;}
    if(!obs||row[obs.xColumn]!==x||!finite(row[obs.yColumn]))continue;
    stats.count++;
    if(row[obs.yColumn]>=lo&&row[obs.yColumn]<=hi)stats.inside++;
    else stats.outside.push(i);
  }
  if(stats.count)stats.coverage=100*stats.inside/stats.count;
  return stats;
}

function bandPaths(state,m,r,clip,stats,h,warnings){
  const p=state.paper,find=role=>state.series.find(s=>s.paperRole===role&&s.visible!==false);
  const lo=find('lower'),hi=find('upper'),obs=find('observed');
  if(!lo||!hi||(!p.bandShow&&!p.outside))return ['',''];
  if(lo.xColumn!==hi.xColumn||lo.axis!==hi.axis){
    warnings.add('区间上下界需要相同的 X 列和纵轴');return ['',''];
  }
  const Y=lo.axis==='right'?m.y2:m.y;
  let d='',dots='',run=[],prevSide=-1,dir=0,badOrder=false;
  const flush=()=>{
    if(run.length>1){
      const seg=h.sampleEnvelope(run,m,r);
      d+=seg.map((v,i)=>(i?'L':'M')+n(m.x(v.x))+','+n(Y(v.hi))).join('')+
        seg.slice().reverse().map(v=>'L'+n(m.x(v.x))+','+n(Y(v.lo))).join('')+'Z';
    }
    run=[];dir=0;
  };
  if(p.bandShow){
    for(const [index,row] of state.dataset.rows.entries()){
      const x=row[lo.xColumn],a=row[lo.yColumn],b=row[hi.yColumn],side=m.side(x);
      if(side!==prevSide)flush();prevSide=side;
      if(side===-1||![x,a,b,m.x(x),Y(a),Y(b)].every(finite)||a>b){flush();continue;}
      if(run.length){
        const sign=Math.sign(x-run.at(-1).x);
        if(dir&&sign&&dir!==sign)badOrder=true;
        if(sign)dir=sign;
      }
      run.push({x,lo:a,hi:b,index});
    }
    flush();
  }
  if(badOrder){warnings.add('分位区间需要单调的 X 列，已跳过填色');d='';}
  if(stats.invalid)warnings.add('有 '+stats.invalid+' 行下界大于上界，已断开区间');
  if(p.outside&&obs){
    const getY=obs.axis==='right'?m.y2:m.y;
    for(const i of stats.outside){
      const row=state.dataset.rows[i],x=row[obs.xColumn],px=m.x(x),py=getY(row[obs.yColumn]);
      if(m.side(x)!==-1&&finite(px)&&finite(py))dots+=h.markerPath('circle',px,py,p.outsideSize);
    }
  }
  const attr=` clip-path="url(#${clip})"${h.edit(h.interactive,'paper')}`;
  return [d?`<path class="quantile-band" d="${d}" fill="${p.bandColor}" fill-opacity="${p.bandOpacity}"${attr}/>`:'',
    dots?`<path class="outside-points" d="${dots}" fill="${p.outsideColor}"${attr}/>`:''];
}

function axisValues(b,a,axis,first,h){
  const lo=b[axis+'Min'],hi=b[axis+'Max'],step=a[axis+'Step'],scale=a[axis+'Scale'];
  let major=h.axisTicks(lo,hi,scale,step,axis==='x'?6:h.tickCount||6);
  if(scale!=='log'&&finite(first)&&step>0){
    major=[];
    const start=Math.ceil((lo-first)/step-1e-9);
    for(let i=0;i<151;i++){
      const v=first+(i+start)*step;
      if(v>hi+step*1e-8)break;
      major.push(Math.abs(v)<1e-9*step?0:v);
    }
  }
  return {major,minor:minorTickValues(major,lo,hi,step,scale,a.minorCount)};
}
function tickText(v,a,axis,exp,h){
  const value=v/10**exp;
  const fmt=a[axis+'Format'];
  if(fmt==='scientific')return value.toExponential(a.digits).replace('e','E');
  if(fmt==='auto'&&Math.abs(value)<1e-14)return '0';
  return h.fmt(+value.toPrecision(12),fmt,a.digits);
}
function axesFor(state,r,b,m,index,h){
  const p=state.paper,a=state.axes,layer=p.layers[index],last=index===p.layers.length-1;
  const bottom=r.y+r.h,right=r.x+r.w,fs=a.fontSize,stroke=a.axisWidth,tick=p.tickLength;
  const second=state.series.some(s=>s.axis==='right'&&s.visible!==false);
  let faces='',labels='',majorGrid='',minorGrid='',zeroGrid='',ticks='';
  const emit=(x1,y1,x2,y2)=>`M${n(x1)},${n(y1)}L${n(x2)},${n(y2)}`;
  const mid=m.gapLeft+m.gap/2;
  const half=Math.min(6.7,m.gap*.28),run=half*.77,rise=half*1.29;
  const horizontal=y=>m.broken?emit(r.x,y,mid-half,y)+emit(mid+half,y,right,y):emit(r.x,y,right,y);
  const horizontalGrid=y=>m.broken&&!p.bridgeGrid?emit(r.x,y,m.gapLeft,y)+emit(m.gapLeft+m.gap,y,right,y):emit(r.x,y,right,y);
  if(a.frame||index===0)faces+=horizontal(r.y);
  if(a.frame||last)faces+=horizontal(bottom);
  faces+=emit(r.x,r.y,r.x,bottom);
  if(a.frame||second)faces+=emit(right,r.y,right,bottom);
  if(m.broken)for(const y of [r.y,bottom]){
    for(const x of [mid-half,mid+half])faces+=emit(x-run,y+rise,x+run,y-rise);
  }
  if(p.showTicks)for(const axis of (second?['x','y','y2']:['x','y'])){
    const {major,minor}=axisValues(b,a,axis,axis==='y'?layer.first:'',{...h,tickCount:Math.max(2,Math.min(6,Math.floor(r.h/(a.fontSize*1.35))))});
    const isX=axis==='x',rightY=axis==='y2';
    const hook=h.edit(h.interactive,index>0&&!isX?'paper':axis+'-axis',index);
    const color=a.tickColor;
    let numbers='';
    for(const majorTick of [false,true]){
      for(const val of majorTick?major:minor){
        if(isX&&m.side(val)===-1)continue;
        const coord=m[axis](val);
        if(!finite(coord))continue;
        const length=tick*(majorTick?1:.59),inner=a.tickDirection==='out'?0:length,outer=a.tickDirection==='in'?0:length;
        // Do not paint horizontal grid lines across the break in the outer frame.
        const frameLimit=!isX&&m.broken&&Math.min(Math.abs(coord-r.y),Math.abs(coord-bottom))<.001;
        if(a.grid&&!rightY&&!frameLimit){
          const gridLine=isX?emit(coord,r.y,coord,bottom):horizontalGrid(coord);
          if(majorTick){majorGrid+=gridLine;if(!isX&&val===0)zeroGrid+=gridLine;}
          else if(a.minorGrid)minorGrid+=gridLine;
        }
        if(!majorTick&&!a.minorTicks)continue;
        if(isX){
          if(last||a.frame)ticks+=emit(coord,bottom-inner,coord,bottom+outer);
          if(p.mirror&&a.frame)ticks+=emit(coord,r.y-outer,coord,r.y+inner);
        }else{
          if(!rightY)ticks+=emit(r.x-outer,coord,r.x+inner,coord);
          if(rightY||a.frame&&p.mirror&&!second)ticks+=emit(right-inner,coord,right+outer,coord);
        }
        if(!majorTick||isX&&!last)continue;
        const txt=esc(tickText(val,a,axis,axis==='y'?p.exponent:0,h));
        const x=isX?coord:rightY?right+fs*.35+outer:r.x-fs*.35-outer;
        const y=isX?bottom+fs*1.14+outer:coord+fs*.32;
        numbers+=`<text x="${n(x)}" y="${n(y)}">${txt}</text>`;
      }
    }
    labels+=`<g font-size="${fs}" fill="${color}" text-anchor="${isX?'middle':rightY?'start':'end'}"${hook}>${numbers}</g>`;
  }
  const grid=gridPaths(a,majorGrid,minorGrid,zeroGrid);
  const lines=`<g fill="none" stroke-width="${stroke}"${h.edit(h.interactive,index?'paper':'y-axis',index)}><path d="${faces}" stroke="${a.axisColor}"/>${ticks?`<path d="${ticks}" stroke="${a.tickColor}"/>`:''}</g>`;
  return {grid,axes:lines+labels};
}

function nodeOverlay(state,boxes,outer,h,warnings){
  const p=state.paper,r=outer;
  let guides='',points='';
  for(const [i,node] of p.nodes.entries()){
    const box=boxes[node.panel],s=box?.state.series.find(s=>s.visible!==false);
    if(!s)continue;
    let prev,at=null;
    for(const row of state.dataset.rows){
      const x=row[s.xColumn],y=row[s.yColumn];
      if(!finite(x)||!finite(y)){prev=null;continue;}
      if(node.x===x){at=y;break;}
      if(prev&&(prev.x-node.x)*(x-node.x)<0){
        at=prev.y+(y-prev.y)*(node.x-prev.x)/(x-prev.x);break;
      }
      prev={x,y};
    }
    if(at===null){warnings.add('有节点位于数据范围外或缺失段，已跳过');continue;}
    const {m}=box,x=m.x(node.x),y=(s.axis==='right'?m.y2:m.y)(at);
    if(!finite(x)||!finite(y)||m.side(node.x)<0||x<r.x||x>r.x+r.w||y<box.r.y||y>box.r.y+box.r.h)continue;
    const labelY=clamp(y+node.offset,r.y+p.nodeFont*.65,r.y+r.h-p.nodeFont*.65);
    const labelX=clamp(x,r.x+p.nodeFont*1.45,r.x+r.w-p.nodeFont*1.45);
    if(p.nodeGuides)guides+=`M${n(x)},${n(boxes.length>1?r.y:y)}V${n(r.y+r.h)}`;
    points+=`<g${h.edit(h.interactive,'paper',node.panel,'data-node="'+i+'"')}><circle cx="${n(x)}" cy="${n(y)}" r="${p.nodeSize/2}" fill="${p.nodeColor}" stroke="white" stroke-width="1.2"/><text x="${n(labelX)}" y="${n(labelY+p.nodeFont*.32)}" text-anchor="middle" font-size="${p.nodeFont}" fill="${state.axes.labelColor}" stroke="${state.figure.background}" stroke-width="5" paint-order="stroke">${esc(node.label)}</text></g>`;
  }
  return {guides:guides?`<path d="${guides}" fill="none" stroke="${p.guideColor}" stroke-width="1.1" stroke-dasharray="5 5"/>`:'',points};
}

// A shared, row-major legend also accepts data-dependent labels. Reserve the
// full string width even when an entry is much longer than the default name.
function paperLegend(state,r,h,summary){
  const lg=state.legend,p=state.paper;
  if(!lg.show)return '';
  const rows=state.series.filter(s=>s.visible!==false&&s.legendRank!==0).map(s=>({name:s.name,rank:s.legendRank,series:s}));
  const active=role=>state.series.some(s=>s.visible!==false&&s.paperRole===role);
  if(active('lower')&&active('upper')){
    if(p.bandShow)rows.push({rank:2,name:p.bandLabel,type:'band'});
    if(active('observed')){
      if(p.outside)rows.push({rank:4,name:p.outsideLabel,type:'outside'});
      if(p.coverage&&summary.coverage!==null)rows.push({rank:5,name:p.coverageLabel+' '+summary.coverage.toFixed(2)+'%',type:'coverage'});
    }
  }
  if(!rows.length)return '';
  rows.sort((a,b)=>a.rank-b.rank);
  const cols=Math.min(rows.length,p.legendColumns),count=Math.ceil(rows.length/cols),fs=lg.fontSize;
  const gutter=fs*.38,sample=p.legendSample;
  const rowH=p.legendHeight?Math.max(fs*1.09,(p.legendHeight*r.h/100-fs*.14)/count):fs*1.29;
  const widths=Array(cols).fill(0);
  rows.forEach((v,i)=>{widths[i%cols]=Math.max(widths[i%cols],legendTextWidth(v.name,fs)+(v.type==='coverage'?0:sample+fs*.245));});
  // A small adjustment to the inset allows a fixed-width legend to match
  // the reference box. Expand the box for genuinely longer user labels.
  const innerW=widths.reduce((a,b)=>a+b,0)+gutter*(cols-1),targetW=p.legendWidth*r.w/100;
  const padX=targetW?Math.max(fs*.055,Math.min(fs*.16,(targetW-innerW)/2)):fs*.16;
  const baseW=innerW+2*padX;
  const w=Math.max(baseW,targetW),height=rowH*count+fs*.14;
  const {x,y,fit,dx:dw,dy:dh}=legendPlacement(lg,r,w,height,lg.position,12);
  let out=`<g class="plot-legend" transform="translate(${n(x)} ${n(y)}) scale(${fit})" font-size="${fs}" fill="${lg.textColor}"${h.edit(h.interactive,'legend')}${h.placement(h.interactive,r,dw,dh,x,y)}>`;
  out+=legendBackdrop(lg,w,height);
  rows.forEach((v,i)=>{
    const x=padX+widths.slice(0,i%cols).reduce((a,b)=>a+b,0)+(i%cols)*gutter+(i%cols+.5)*(w-baseW)/cols;
    const y=rowH*(Math.floor(i/cols)+.5)+fs*.07;
    const sw=sample,mid=sw/2;
    out+=`<g transform="translate(${n(x)} ${n(y)})">`;
    if(v.series){
      const s=v.series;
      if(state.chartType==='bar')out+=`<rect width="${sw}" y="${-fs*.26}" height="${fs*.52}" fill="${s.color}"/>`;
      else if(state.chartType!=='scatter')out+=`<path d="M0,0H${sw}" fill="none" stroke="${s.color}" stroke-width="${s.width}"${dashAttr(h.dashArray(s.dash,s.width))}/>`;
      if(['line-scatter','scatter'].includes(state.chartType)&&(s.marker!=='none'||state.chartType==='scatter')&&s.markerSize>0)
        out+=`<path d="${h.markerPath(s.marker,mid,0,s.markerSize)}" stroke="${s.color}" stroke-width="${s.markerStroke}" fill="${s.markerFill==='series'?s.color:'white'}"/>`;
    }else if(v.type==='band')out+=`<rect y="${-fs*.23}" width="${sw}" height="${fs*.46}" fill="${p.bandColor}" fill-opacity="${p.bandOpacity}" stroke="${state.series.find(s=>s.paperRole==='lower').color}" stroke-width="1"/>`;
    else if(v.type==='outside')out+=`<circle cx="${mid}" cy="0" r="${p.outsideSize/2}" fill="${p.outsideColor}"/>`;
    out+=`<text x="${v.type==='coverage'?0:sw+fs*.23}" y="${fs*.33}">${rich(v.name,p.italic)}</text></g>`;
  });
  return out+'</g>';
}
function hitArea(index,b,m,r,a){
  return `<rect id="plot-hit-area${index?'-'+index:''}" ${rect(r)} fill="transparent" data-panel="${index}" data-x="${r.x}" data-y="${r.y}" data-width="${r.w}" data-height="${r.h}" data-x-min="${b.xMin}" data-x-max="${b.xMax}" data-y-min="${b.yMin}" data-y-max="${b.yMax}" data-x-scale="${a.xScale}" data-y-scale="${a.yScale}" data-x-reverse="${a.xReverse}" data-y-reverse="${a.yReverse}" data-break-from="${m.broken?m.from:''}" data-break-to="${m.broken?m.to:''}" data-break-gap="${m.gap}"/>`;
}

export function renderPaper(state,width,height,interactive,warnings,h){
  h={...h,interactive};
  const p=state.paper,a=state.axes,layers=p.layers;
  const secondary=state.series.some(s=>s.visible!==false&&s.axis==='right');
  const left=width*p.left/100,top=Math.max(height*p.top/100,state.title?a.titleSize*1.48:0,p.exponent!==0?a.fontSize*1.25:0);
  const outer={x:left,y:top,w:width-left-Math.max(width*p.right/100,secondary?width*.16:0),h:height-top-height*p.bottom/100};
  if(outer.w<100||outer.h<50)throw new Error('图框过小，请调整边距或画布尺寸。');
  const sum=layers.reduce((s,l,i)=>s+l.height+(i===layers.length-1?0:l.gap),0);
  const total=h.getPlotBounds(state),stats=intervalStats(state),boxes=[];
  let y=top,out='',labels='',annotations='',background='',paths='',axes='',breaks='';
  for(const [i,l] of layers.entries()){
    const r={x:left,y,w:outer.w,h:outer.h*l.height/sum};
    const local={...state,series:state.series.filter(s=>layers.length===1||s.panel===i),axes:{...a,xMin:total.xMin,xMax:total.xMax}};
    if(i>0)for(const k of ['yMin','yMax','yStep'])local.axes[k]=l[k];
    const b=h.getPlotBounds(local),m=h.mapping(b,r,a,{...state.axisBreak,gap:p.breakGap}),clip=h.id+'-layer-'+i;
    if(state.axisBreak.enabled&&!m.broken)warnings.add('断轴区间应落在未反向的线性 X 轴内');
    const axis=axesFor(local,r,b,m,i,h);
    background+=`<defs><clipPath id="${clip}">${h.clipRect(r,m)}</clipPath></defs>`+(interactive?hitArea(i,b,m,r,a):'')+axis.grid;
    const [band,points]=bandPaths(local,m,r,clip,stats,h,warnings);
    paths+=`<g class="journal-layer" data-layer="${i}">${band}${h.drawSeries(local,b,r,m,clip,interactive,i,warnings)}${points}</g>`;
    axes+=axis.axes;
    const nominal=local.series.find(s=>s.paperRole==='nominal'&&s.visible!==false);
    if(nominal){
      const row=state.dataset.rows.find(row=>finite(row[nominal.yColumn]));
      if(row){
        const v=row[nominal.yColumn],nomY=(nominal.axis==='right'?m.y2:m.y)(v);
        if(finite(nomY)&&nomY>=r.y&&nomY<=r.y+r.h)labels+=`<text x="${n(r.x+r.w-16)}" y="${n(nomY-10)}" text-anchor="end" fill="${nominal.color}" font-size="${p.legendColumns>1?state.legend.fontSize*.91:a.fontSize}"${h.edit(interactive,'series',i,'data-series-id="'+esc(nominal.id)+'"')}>${esc(nominal.name)} ${n(v)}%</text>`;
      }
    }
    if(p.kind==='node'||p.layerLabels||i===0){
      const cy=p.kind==='node'||p.layerLabels?r.y+r.h/2:top+outer.h/2;
      const txt=i===0?a.yLabel:l.label;
      labels+=`<text class="y-axis-label" transform="translate(${n(width*p.yTitleX/100+a.yLabelOffset+a.labelSize*.29)} ${n(cy)}) rotate(-90)"${h.edit(interactive,i>0?'paper':'y-label',i)}>${rich(txt,p.italic,true)}</text>`;
    }
    annotations+=h.drawAnnotations(local,width,height,r,m,interactive,i,clip);
    boxes.push({r,m,b,state:local});
    const gap=outer.h*l.gap/sum;
    y+=r.h+gap;
    if(i<layers.length-1&&!p.layerLabels&&p.kind!=='node'&&gap>0){
      const mid=y-gap/2;
      for(const x of [left,left+r.w])breaks+=`M${n(x-11)},${n(mid+1)}l22,-10m-22,19l22,-10`;
    }
  }
  const nodes=nodeOverlay(state,boxes,outer,h,warnings);
  out+=background+nodes.guides+paths+axes;
  if(breaks)out+=`<path d="${breaks}" stroke="${a.axisColor}" stroke-width="${a.axisWidth}" fill="none"${h.edit(interactive,'paper')}/>`;
  if(state.title)out+=`<text x="${n(left+outer.w/2)}" y="${n(top/2+a.titleSize*.32)}" text-anchor="middle" fill="${a.titleColor}" font-size="${a.titleSize}"${h.edit(interactive,'title')}>${esc(state.title)}</text>`;
  if(p.exponent!==0)out+=`<text class="axis-multiplier" x="${n(left)}" y="${n(top-9)}" font-size="${a.fontSize}" fill="${a.tickColor}"${h.edit(interactive,'paper')}>×10${power(p.exponent)}</text>`;
  if(secondary)labels+=`<text transform="translate(${width-a.labelSize*.69+a.y2LabelOffset} ${top+outer.h/2}) rotate(-90)"${h.edit(interactive,'y2-label')}>${rich(a.y2Label,p.italic,true)}</text>`;
  out+=`<g text-anchor="middle" fill="${a.labelColor}" font-size="${a.labelSize}">${labels}<text class="x-axis-label" x="${n(left+outer.w/2)}" y="${n(height*p.xTitleY/100+a.xLabelOffset+a.labelSize*.32)}"${h.edit(interactive,'x-label')}>${rich(a.xLabel,p.italic,true)}</text></g>`;
  out+=nodes.points+paperLegend(state,outer,h,stats);
  if(state.inset.enabled){
    if(layers.length===1)out+=h.drawInset(state,boxes[0].b,outer,boxes[0].m,interactive,0,warnings,h.id);
    else warnings.add('分层图请在各层设置纵轴范围，局部放大仅用于单层图');
  }
  if(!state.series.some(s=>s.visible!==false))out+=`<text x="${width/2}" y="${height/2}" text-anchor="middle" font-size="24">请显示至少一条曲线</text>`;
  return out+annotations;
}
