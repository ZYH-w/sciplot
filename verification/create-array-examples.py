"""Small synthetic fixtures for the scientific-array reader (requires NumPy and SciPy)."""
from pathlib import Path
import numpy as np
from scipy.io import savemat

out = Path(__file__).resolve().parents[1] / 'examples'
out.mkdir(exist_ok=True)
t = np.arange(51, dtype=np.float64) / 10
base = np.round(np.sin(t * 3), 8)
samples = np.stack([np.column_stack([base * k, np.round(np.cos(t * 3), 8)]) for k in [1, 2, 3]])
np.savez_compressed(out / '09_模拟_多通道.npz', model=samples + 0.05, observed=samples, time=t, response=base)
mat = out / '10_模拟_工作表.mat'
signals = np.column_stack([t,base,base*0.99])
signals[17, 1] = np.nan
book = {'trial': {
    'run01': {'label':'正弦响应','columns':np.array(['时间 (s)','实测 (V)','模型 (V)'],dtype=object),'values':signals},
    'run02': {'label':'余弦响应','columns':np.array(['时间 (s)','幅值 (V)'],dtype=object),'values':np.column_stack([t,samples[0,:,1]])}}}
savemat(mat, book, do_compression=True)
# Eliminate build timestamps from file headers.
with mat.open('r+b') as f:
    f.write(b'MATLAB 5.0 MAT-file, SciPlot synthetic signal examples'.ljust(116,b' '))
