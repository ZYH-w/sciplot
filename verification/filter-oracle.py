import numpy as np, json
from scipy import signal
from pathlib import Path
v=json.loads(Path('.tmp/filter-cases.json').read_text())
src=np.array(v['data']['rows'],dtype=float)[:,1]
errors={}
for run in v['runs']:
 o=run['options'];fs=o['sampleRate'];fc=o['cutoff'];method=o['method']
 for i,j in [(0,500),(501,len(src))]:
  x=src[i:j]
  y=np.array(run['values'][i:j])
  if method in ['notch','butterworth']:
   if method=='notch':
    b,a=signal.iirnotch(fc,o['quality'],fs)
    sos=signal.tf2sos(b,a)
   else:sos=signal.butter(o['order'],fc,btype=o['filterType'],fs=fs,output='sos')
   if o['phase']=='zero':ref=signal.sosfiltfilt(sos,x)
   else:ref=signal.sosfilt(sos,x,zi=signal.sosfilt_zi(sos)*x[0])[0]
  elif method=='fir':
   band=o['firType'].startswith('band');n=o['taps']
   h=signal.firwin(n,[fc,o['cutoffHigh']] if band else fc,window=o['taper'],fs=fs,pass_zero=o['firType'])
   ref=np.convolve(np.pad(x,n//2,mode='reflect',reflect_type='odd'),h,mode='valid')
  elif method=='detrend':ref=signal.detrend(x)
  else:
   ref=x.copy()
   for k,t in enumerate(x):
    arr=x[max(0,k-6):k+7];med=np.median(arr)
    if method=='hampel':
     if abs(t-med)>3*1.482602218505602*np.median(np.abs(arr-med)):ref[k]=med
    else:ref[k]=np.sqrt(np.mean(np.square(arr)))
  errors[method]=max(errors.get(method,0.),float(np.abs(y-ref).max()))
  assert run['values'][500] is None
  assert np.allclose(y,ref,atol=1e-9,rtol=1e-10),(o,errors)
print(len(v['runs']),errors)
Path('.tmp/filter-verify.json').write_text(json.dumps(errors))
