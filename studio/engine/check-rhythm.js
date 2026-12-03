// node check-rhythm.js <spec.json>  Visual-rhythm plan validator. spec.rhythm = [{at, role, note}], roles: attention|build|surprise|calm|transition|close
const fs=require('fs');const s=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const R=s.rhythm||[];const ROLES=['attention','build','surprise','calm','transition','close'];let f=[],w=[];
if(!R.length)f.push('no rhythm plan (spec.rhythm) - every ad needs one');
R.forEach(r=>{if(!ROLES.includes(r.role))f.push('bad role '+r.role);if(r.at<0||r.at>s.duration)f.push('at out of range '+r.at)});
const has=r=>R.some(x=>x.role===r);ROLES.filter(r=>r!=='transition').forEach(r=>{if(R.length&&!has(r))f.push('missing role: '+r)});
const a=R.find(x=>x.role==='attention');if(a&&a.at>1.5)f.push('attention moment must be within the first 1.5s');
const c=R.filter(x=>x.role==='close').pop();if(c&&c.at<s.duration*.75)f.push('close must start in the last 25%');
const su=R.find(x=>x.role==='surprise'),ca=R.find(x=>x.role==='calm');if(su&&ca&&Math.abs(su.at-ca.at)<1)w.push('surprise and calm too close: no contrast');
const order=R.map(x=>x.at);if(order.some((v,i)=>i&&v<order[i-1]))f.push('rhythm entries must be in time order');
const cuts=s.scenes.filter(x=>!/^tr\./.test(x.motion)).map(x=>x.at);R.filter(x=>x.role==='surprise').forEach(x=>{if(!cuts.some(t=>Math.abs(t-x.at)<.6)&&!(s.scenes.some(y=>/^tr\./.test(y.motion)&&Math.abs(y.at+y.dur/2-x.at)<.6)))w.push('surprise at '+x.at+'s has no cut/transition under it')});
f.forEach(x=>console.log('FAIL',x));w.forEach(x=>console.log('WARN',x));if(!f.length)console.log('rhythm OK ('+R.map(x=>x.role+'@'+x.at).join(' ')+')');process.exit(f.length?1:0);
