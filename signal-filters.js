/** Cascaded real second-order sections. Frequencies use the same units as fs. */
function positive(v,what){
  if(!Number.isFinite(v)||v<=0)throw Error(what+'必须为正数。');
  return v;
}
function frequencies(options){
  const fs=positive(options.sampleRate??100,'采样频率'),fc=positive(options.cutoff??5,'截止频率');
  if(fc>=fs/2)throw Error('截止频率必须低于奈奎斯特频率 fs / 2。');
  return {fs,fc,omega:2*Math.PI*fc/fs};
}

export function designSOS(options={}){
  const {fs,fc,omega:w}=frequencies(options);
  const type=options.filterType??'lowpass';
  const sections=[];
  if(options.method==='notch'){
    const q=positive(options.quality??30,'陷波品质因数 Q');
    if(fc/q>=fs/2)throw Error('陷波带宽应小于 fs / 2，请增大 Q。');
    const gain=1/(1+Math.tan(w/(2*q)));
    const b1=-2*gain*Math.cos(w);
    sections.push([gain,b1,gain,1,b1,2*gain-1]);
  }else{
    const order=options.order??2;
    if(![2,4,6,8].includes(order))throw Error('Butterworth 阶数可选 2、4、6 或 8。');
    if(!['lowpass','highpass'].includes(type))throw Error('Butterworth 类型无效。');
    const low=type==='lowpass';
    for(let j=0;j<order/2;j++){
      const a=Math.sin(w)*Math.cos(Math.PI*(2*j+1)/(2*order));
      const c=(low?Math.sin(w/2):Math.cos(w/2))**2/(1+a);
      sections.push([c,(low?2:-2)*c,c,1,-2*Math.cos(w)/(1+a),(1-a)/(1+a)]);
    }
  }
  if(sections.some(([b0,b1,b2,one,a1,a2])=>![b0,b1,b2,a1,a2].every(Number.isFinite)||b0===0||Math.abs(a2)>=1||1+a1+a2<=0||1-a1+a2<=0))
    throw Error('频率过于接近边界，计算精度不足。请调整频率或 Q 后重试。');
  return sections;
}
function cascade(data,sections,zeroDC){
  let out=data;
  for(const [b0,b1,b2,,a1,a2] of sections){
    const x0=out[0],y0=zeroDC?0:x0;
    let z1=y0-b0*x0,z2=b2*x0-a2*y0;
    out=out.map(x=>{
      const y=b0*x+z1;
      z1=b1*x-a1*y+z2;z2=b2*x-a2*y;
      if(!Number.isFinite(y))throw Error('滤波结果超出范围，请先缩小输入数值。');
      return y;
    });
  }
  return out;
}
function reflect(values,n){
  const start=values[0],end=values.at(-1);
  return values.slice(1,n+1).reverse().map(v=>2*start-v).concat(values,values.slice(-n-1,-1).reverse().map(v=>2*end-v));
}
export function designFIR(options={}){
  const {fs,fc}=frequencies(options);
  const taps=options.taps??51,style=options.taper??'hamming',pass=options.firType??'bandpass';
  if(!Number.isInteger(taps)||taps<5||taps>501||taps%2===0)throw Error('FIR 长度需为 5–501 的奇数。');
  if(!['hamming','hann','blackman'].includes(style))throw Error('窗函数无效。');
  const low=fc*2/fs,high=(options.cutoffHigh??fs*.25)*2/fs;
  const ranges={lowpass:[[0,low]],highpass:[[low,1]],bandpass:[[low,high]],bandstop:[[0,low],[high,1]]}[pass];
  if(!Array.isArray(ranges)||ranges.some(([a,b])=>!(a<b&&b<=1))||(['bandpass','bandstop'].includes(pass)&&!(low<high&&high<1&&Number.isFinite(options.cutoffHigh??fs*.25))))throw Error('频带需要满足 0 < 下限 < 上限 < fs / 2。');
  const center=(taps-1)/2;
  const coeff=[];
  const lp=(f,j)=>j===0?f:Math.sin(Math.PI*f*j)/(Math.PI*j);
  for(let i=0;i<taps;i++){
    const phi=Math.PI*i/center;
    const window=style==='hamming'?.54-.46*Math.cos(phi):style==='hann'?.5-.5*Math.cos(phi):.42-.5*Math.cos(phi)+.08*Math.cos(2*phi);
    coeff.push(window*ranges.reduce((sum,[left,right])=>sum+lp(right,i-center)-lp(left,i-center),0));
  }
  const [l,h]=ranges[0],ref=l===0?0:h===1?1:(l+h)/2;
  const gain=coeff.reduce((sum,v,i)=>sum+v*Math.cos(Math.PI*(i-center)*ref),0);
  if(Math.abs(gain)<1e-10)throw Error('选定频带过窄，请增加滤波长度或扩大频带。');
  return coeff.map(v=>v/gain);
}

export function filterSections(values,segments,options){
  const fir=options.method==='fir',notch=options.method==='notch';
  const {fs,fc}=frequencies(options);
  const coefficients=fir?designFIR(options):designSOS(options);
  const zero=!fir&&(options.phase??'causal')==='zero';
  if(!fir&&!['causal','zero'].includes(options.phase??'causal'))throw Error('请选择单程或双向滤波。');
  const pad=fir?(coefficients.length-1)/2:zero?3*(2*coefficients.length+1):0;
  const result=Array(values.length).fill(null),details=[];
  const type=options.filterType||'lowpass',zeroDC=!notch&&type==='highpass';
  let skipped=0;
  for(const [start,end] of segments){
    if(end-start<=pad){skipped++;continue;}
    const run=values.slice(start,end),data=pad?reflect(run,pad):run;
    if(fir){
      for(let i=0;i<run.length;i++){
        let sum=0;
        for(let j=0;j<coefficients.length;j++)sum+=coefficients[j]*data[i+j];
        if(!Number.isFinite(sum))throw Error('FIR 输出超出范围，请先缩小输入量级。');
        result[start+i]=sum;
      }
    }else{
      let pass=cascade(data,coefficients,zeroDC);
      if(zero)pass=cascade(pass.reverse(),coefficients,zeroDC).reverse().slice(pad,-pad);
      pass.forEach((v,i)=>result[start+i]=v);
    }
  }
  if(segments.length===skipped)throw Error('每个连续段至少需要 '+(pad+1)+' 个有效点，请降低阶数、缩短滤波器或改用单程。');
  if(fir){
    const names={lowpass:'低通',highpass:'高通',bandpass:'带通',bandstop:'带阻'};
    const pass=options.firType||'bandpass';
    details.push(`${coefficients.length} 抽头 ${options.taper||'hamming'} 窗 FIR ${names[pass]}，截止频率 ${fc}${pass.startsWith('band')?' / '+(options.cutoffHigh??fs*.25):''} Hz，采样率 ${fs} Hz。`,
      '采用对称卷积，补偿群延时，边缘使用奇对称延拓。有限长度会产生过渡带。');
  }else{
    details.push(notch?`二阶 IIR 陷波，中心 ${fc} Hz，Q = ${options.quality??30}，单程 −3 dB 带宽 ${+(fc/(options.quality??30)).toPrecision(5)} Hz。`:
      `${options.order??2} 阶 Butterworth ${zeroDC?'高通':'低通'}，截止 ${fc} Hz，采样率 ${fs} Hz。单程截止幅值约 −3 dB。`);
    details.push(zero?'前后双向零相位，幅度响应为单程幅度的平方，等效阶数加倍。每端奇对称延拓 '+pad+' 点。':'单程因果递推，每段用首值稳态初始化，会产生相位延迟。');
  }
  details.push('遇到缺失的 X 或 Y 会分段，不跨缺口计算。');
  if(skipped)details.push(skipped+' 段样本数不足 '+(pad+1)+'，保留为空。');
  return {result,details};
}
