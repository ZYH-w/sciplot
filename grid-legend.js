// Shared geometry for regular charts, journal layouts, insets and exports.
// All lengths are in the plot's own viewBox units, including the shadow.
const n=x=>Math.round(x*1000)/1000;
const finite=Number.isFinite;
const number=(x,def,lo,hi)=>finite(x)?Math.max(lo,Math.min(hi,x)):def;
const color=(c,def)=>/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c||'')?c:def;

export function minorTickValues(major,lo,hi,step,scale,count=1){
  const out=[];
  if(!finite(lo)||!finite(hi)||hi<=lo)return out;
  if(scale==='log'){
    if(lo<=0)return out;
    const first=Math.floor(Math.log10(lo)),last=Math.ceil(Math.log10(hi));
    for(let e=first;e<last&&out.length<1200;e++){
      const base=10**e;
      for(let j=2;j<10;j++){
        const v=j*base;
        if(v>lo&&v<hi&&!major.some(x=>Math.abs(x-v)<=1e-10*v))out.push(v);
      }
    }
    return out;
  }
  const inc=step>0?+step:major[1]-major[0];
  if(!finite(inc)||inc<=0)return out;
  const parts=Math.round(number(count,1,1,9))+1;
  const anchor=major[0]??Math.ceil(lo/inc)*inc;
  // Generate the two partially visible end intervals as well. Use the
  // unbroken scale before clipping so a break never invents a midpoint.
  for(let k=-1;k<Math.max(major.length,1);k++){
    for(let j=1;j<parts;j++){
      const v=anchor+(k+j/parts)*inc;
      if(v>lo+1e-9*inc&&v<hi-1e-9*inc&&(!out.length||v>out.at(-1)))out.push(v);
    }
  }
  return out;
}

function pattern(style,width,a,minor){
  let d=[];
  if(style==='dashed'){
    d=minor?[number(a.minorDash,2.2,.4,25),number(a.minorGap,3.5,.4,25)]:[5,3.5];
  }else if(style==='dotted')d=[1,3];
  else if(style==='dashdot')d=[6,3,1,3];
  return d.length?' stroke-dasharray="'+d.map(v=>n(v*width)).join(' ')+'"':'';
}
export function gridPaths(a,major,minor,zero=''){
  if(a.grid===false)return '';
  const main=number(a.gridWidth,1.05,.1,5),sub=number(a.minorWidth,.85,.1,8);
  let out='';
  if(minor&&a.minorGrid!==false)out+=`<path class="minor-grid" d="${minor}" fill="none" stroke="${color(a.minorColor,'#c5c9cc')}" stroke-width="${n(sub)}" stroke-linecap="butt"${pattern(a.minorGridStyle??'dashed',sub,a,true)}/>`;
  if(major&&a.majorGrid!==false)out+=`<path class="major-grid" d="${major}" fill="none" stroke="${color(a.gridColor,'#b2b6ba')}" stroke-width="${n(main)}" stroke-linecap="butt"${pattern(a.gridStyle??'solid',main,a,false)}/>`;
  if(zero&&a.majorGrid!==false&&a.emphasizeZero)out+=`<path class="zero-grid" d="${zero}" fill="none" stroke="${color(a.zeroColor,'#5a5a5a')}" stroke-width="${n(number(a.zeroWidth,1.6,.1,6))}"/>`;
  return out;
}
// Reserve space for wide Latin capitals in the same row as CJK glyphs.
// Keep measurements deterministic in SVG exports, browsers and Node.
export function legendTextWidth(text,fs){
  // A final fullwidth closing parenthesis leaves visible space to its right.
  const endSpace=/）$/.test(text)?fs*.24:0;
  return [...String(text)].reduce((v,c)=>{
    if(/[MWmw]/.test(c))return v+fs*(c==='w'?.74:.94);
    if(/[LST]/.test(c))return v+fs*.65;
    if(/[A-Z]/.test(c))return v+fs*(c==='I'?.4:.74);
    if(/[a-z]/.test(c))return v+fs*.54;
    if(/[0-9#]/.test(c))return v+fs*.5;
    if(/[%,√×]/.test(c))return v+fs*.82;
    return v+fs*(/[\s().]/.test(c)?.32:c.charCodeAt(0)>255?1:.54);
  },0)-endSpace;
}

// A legacy zero offset or opacity should not leave a newly ticked box invisible.
export function enableShadow(project){
  const l=project.legend;
  l.shadow=true;
  if(!l.shadowSize)l.shadowSize=project.paper?7:5;
  if(!l.shadowOpacity)l.shadowOpacity=1;
}
function shadowOffset(l){
  return l.shadow===false||l.shadowOpacity===0?0:number(l.shadowSize,5,0,40);
}
export function legendPlacement(l,r,w,h,position,pad){
  const off=shadowOffset(l),border=l.border===false?0:number(l.borderWidth,1.25,.1,8);
  const fit=Math.max(0.0001,Math.min(1,(r.w-2)/(w+off+border),(r.h-2)/(h+off+border)));
  const dx=Math.max(0,r.w-(w+off)*fit),dy=Math.max(0,r.h-(h+off)*fit);
  const x=r.x+(position==='custom'?dx*number(l.x,5,0,100)/100:position.endsWith('right')?Math.max(0,dx-pad):Math.min(dx,pad));
  const y=r.y+(position==='custom'?dy*number(l.y,5,0,100)/100:position.startsWith('bottom')?Math.max(0,dy-pad):Math.min(dy,pad));
  return {x,y,fit,dx,dy};
}

export function legendBackdrop(l,w,h){
  const offset=shadowOffset(l);
  let svg='';
  if(offset>0){
    // A hard right-and-bottom shadow. Draw only its exposed region so a
    // transparent legend does not tint the curves or its own content.
    const s=n(offset),right=n(w+offset),bottom=n(h+offset);
    const path=offset>=Math.min(w,h)?`M${s},${s}H${right}V${bottom}H${s}Z`:
      `M${s},${n(h)}H${n(w)}V${s}H${right}V${bottom}H${s}Z`;
    svg+=`<path class="legend-shadow" d="${path}" fill="${color(l.shadowColor,'#000000')}" fill-opacity="${number(l.shadowOpacity,1,0,1)}" stroke="none"/>`;
  }
  return svg+`<rect class="legend-frame" x="0" y="0" width="${n(w)}" height="${n(h)}" fill="${color(l.background,'#ffffff')}" fill-opacity="${number(l.opacity,1,0,1)}" stroke="${l.border===false?'none':color(l.borderColor,'#000000')}" stroke-width="${n(number(l.borderWidth,1.25,.1,8))}" stroke-linejoin="round"/>`;
}

// Restore just these visual details. Keep ranges, data, named curves,
// legend placement, labels, annotations and the chosen graph type intact.
export function applyReferenceDetails(project,spec){
  const a=spec?.axes||{},p=spec?.paper||{},l=spec?.legend||{},journal=!!project.paper;
  Object.assign(project.axes,{
    grid:true,majorGrid:true,minorGrid:true,minorTicks:true,minorCount:1,
    gridStyle:'solid',minorGridStyle:'dashed',
    gridColor:a.gridColor||(journal?'#888888':'#a3a7ab'),gridWidth:a.gridWidth??(journal?1.67:1.15),
    minorColor:a.minorColor??p.minorColor??(journal?'#a4a4a4':'#bfc3c7'),
    minorWidth:a.minorWidth??p.minorWidth??(journal?1.54:.95),
    minorDash:a.minorDash??(journal?1.6:2.7),minorGap:a.minorGap??(journal?2.6:3.6),
    emphasizeZero:a.emphasizeZero??false,zeroColor:a.zeroColor??'#5a5a5a',zeroWidth:a.zeroWidth??1.6
  });
  Object.assign(project.legend,{
    border:true,borderColor:l.borderColor??'#000000',borderWidth:l.borderWidth??(journal?2.25:1.3),
    shadow:true,shadowColor:'#000000',shadowOpacity:1,
    shadowSize:l.shadowSize||p.legendShadow||(journal?7.7:5),background:'#ffffff',opacity:1
  });
}
