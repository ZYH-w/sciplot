import {processColumn} from '../data-processing.js';
import {writeFileSync,mkdirSync} from 'node:fs';
const rows=Array.from({length:1001},(_,i)=>[i/400,(i===500?null:2.3+Math.sin(i*.04)+.35*Math.cos(2*Math.PI*i*50/400)+.002*i+(i===97?4:0))]);
const data={columns:['t','y'],rows,name:'trace'},runs=[];
function examine(opts){
 const options={sampleRate:400,column:1,xColumn:0,cutoff:50,...opts};
 const result=processColumn(data,options);
 runs.push({options,values:result.dataset.rows.map(r=>r.at(-1))});
}
for(const phase of ['causal','zero']){
 for (const order of [2,4,6,8])for(const filterType of ['lowpass','highpass'])for(const cutoff of [3,50,167])examine({method:'butterworth',order,phase,filterType,cutoff});
 for(const quality of [3,30,90])examine({method:'notch',phase,quality});
}
for(const taper of ['hann','hamming','blackman'])for(const firType of ['lowpass','highpass','bandpass','bandstop'])examine({method:'fir',taps:61,cutoff:33,cutoffHigh:75,taper,firType});
for(const method of ['rolling-rms','hampel','detrend'])examine({method,window:13,threshold:3});
mkdirSync('.tmp',{recursive:true});
writeFileSync('.tmp/filter-cases.json',JSON.stringify({data,runs}));
