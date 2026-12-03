#!/usr/bin/env python3
"""Reference-video analyzer (step 1-7 of the owner's 10-step method, the measurable part).
usage: python3 -I analyze-reference.py <video> [out.json]
Outputs: shot boundaries + lengths (cut rhythm), motion energy per shot, dominant colors per shot, mean brightness
(lighting), audio loudness envelope, estimated BPM + onset times. The interpretation (principles, how to re-create it in
STAR NET style WITHOUT copying) is written by the Motion Research Agent from this data + viewing frames."""
import sys, json, subprocess, numpy as np
v = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else None
W, H, FPS = 54, 96, 12
def run(a): return subprocess.run(a, capture_output=True).stdout
dur = float(run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',v]).decode().strip() or 0)
raw = run(['ffmpeg','-v','error','-i',v,'-vf',f'fps={FPS},scale={W}:{H}','-pix_fmt','rgb24','-f','rawvideo','-'])
fr = np.frombuffer(raw, np.uint8); n = len(fr)//(W*H*3); fr = fr[:n*W*H*3].reshape(n,H,W,3).astype(np.float32)
g = fr.mean(axis=3); diff = np.abs(np.diff(g, axis=0)).mean(axis=(1,2)) if n > 1 else np.zeros(1)
thr = max(18.0, float(np.median(diff))*6)
cuts = [0] + [i+1 for i, d in enumerate(diff) if d > thr] + [n]
shots = []
for a, b in zip(cuts[:-1], cuts[1:]):
    if b - a < 2: continue
    seg = fr[a:b]; m = seg.reshape(-1,3); q = (m//64).astype(int); key = q[:,0]*16+q[:,1]*4+q[:,2]
    top = np.bincount(key, minlength=64).argsort()[::-1][:3]
    cols = ['#%02x%02x%02x' % tuple(int(x*64+32) for x in (k//16, (k//4)%4, k%4)) for k in top]
    en = float(np.abs(np.diff(g[a:b], axis=0)).mean()) if b-a > 2 else 0.0
    shots.append({'start': round(a/FPS,2), 'len': round((b-a)/FPS,2), 'motionEnergy': round(en,2), 'brightness': round(float(g[a:b].mean()),1), 'colors': cols})
lens = [s['len'] for s in shots]
aud = np.frombuffer(run(['ffmpeg','-v','error','-i',v,'-ac','1','-ar','8000','-f','s16le','-']), np.int16).astype(np.float32)/32768
res = {'duration': round(dur,2), 'shots': len(shots), 'avgShotLen': round(float(np.mean(lens)),2) if lens else None, 'cutRhythm': lens, 'shotDetail': shots}
if len(aud) > 8000:
    hop = 80; env = np.array([np.sqrt((aud[i:i+hop]**2).mean()) for i in range(0, len(aud)-hop, hop)])  # 100 Hz envelope
    res['loudnessPerSecond'] = [round(float(env[i*100:(i+1)*100].mean()),3) for i in range(int(len(env)/100))]
    on = np.maximum(np.diff(env), 0); ac = np.correlate(on-on.mean(), on-on.mean(), 'full')[len(on)-1:]
    lo, hi = int(100*60/200), int(100*60/70); lag = lo + int(np.argmax(ac[lo:hi])); res['bpmEstimate'] = round(6000/lag,1)
    pk = [i for i in range(2,len(on)-2) if on[i] > on[i-1] and on[i] >= on[i+1] and on[i] > on.mean()+2*on.std()]
    res['onsetsSec'] = [round(i/100,2) for i in pk][:80]
s = json.dumps(res, ensure_ascii=False, indent=1)
if out: open(out,'w').write(s)
print(s[:1800])
