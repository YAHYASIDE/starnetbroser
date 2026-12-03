#!/usr/bin/env python3
"""prep-asset.py <original> <outdir> [--cutout]
Never modifies the original. Writes <outdir>/<name>.report.json (resolution, alpha, watermark-suspect flag no-op) and a processed copy
<outdir>/<name>.proc.png (optional --cutout: background removal ONLY if the license allows derivatives - caller must have checked
asset-rights-inspector). Refuses images smaller than 800px on the long side as 'low-res'. Does not crop/distort the product."""
import sys,os,json,hashlib
from PIL import Image
src,out=sys.argv[1],sys.argv[2];cut='--cutout' in sys.argv;os.makedirs(out,exist_ok=True)
raw=open(src,'rb').read();im=Image.open(src);w,h=im.size;name=os.path.splitext(os.path.basename(src))[0]
rep={'file':os.path.basename(src),'sha256':hashlib.sha256(raw).hexdigest(),'width':w,'height':h,'mode':im.mode,'has_alpha':'A' in im.mode,'quality':'ok' if max(w,h)>=1600 else ('usable' if max(w,h)>=800 else 'low-res'),'original_modified':False,'cutout':False}
if rep['quality']!='low-res':
    p=im.convert('RGBA')
    if cut and not rep['has_alpha']:
        try:
            from rembg import remove  # optional; not installed by default (license/security check first)
            p=remove(p);rep['cutout']=True
        except Exception as e: rep['cutout_note']='rembg unavailable: '+str(e)[:80]
    p.save(os.path.join(out,name+'.proc.png'))
json.dump(rep,open(os.path.join(out,name+'.report.json'),'w'),indent=1);print(json.dumps(rep))
