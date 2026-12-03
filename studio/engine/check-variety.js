// node check-variety.js <spec.json> [--record]   Creative-variety gate vs recent ads (owner rule: no same tech bg/platform/orbits in every ad).
// History = engine/specs/*.json + memory/ad-fingerprints.json (appended with --record once an ad is approved). Exit 1 if a hard rule fails.
const fs=require('fs'),path=require('path');const spec=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const FP=path.join(__dirname,'..','memory','ad-fingerprints.json');
const TECH=/^bg\.(stars|grid|orbits|platform|circuit|particles)/; const fpOf=s=>({id:s.id||path.basename(process.argv[2],'.json'),style:s.style||'default',bg:(s.bg&&s.bg.motion)||'none',hook:(s.scenes[0]||{}).motion,motions:[...new Set(s.scenes.map(x=>x.motion))],trans:s.scenes.filter(x=>/^tr\./.test(x.motion)).map(x=>x.motion),close:(s.scenes[s.scenes.length-1]||{}).motion});
let hist=[];try{hist=JSON.parse(fs.readFileSync(FP,'utf8'))}catch(e){} const dir=path.join(__dirname,'specs');
fs.readdirSync(dir).filter(f=>f.endsWith('.json')&&path.join(dir,f)!==path.resolve(process.argv[2])).forEach(f=>{try{const s=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));if(!hist.find(h=>h.id===(s.id||f)))hist.push(Object.assign(fpOf(s),{id:s.id||f.replace('.json','')}))}catch(e){}});
const me=fpOf(spec),last=hist.slice(-3);let fail=[],warn=[];
const same=(k)=>last.filter(h=>h[k]===me[k]).length;
if(me.style!=='default'&&last.some(h=>h.style===me.style))fail.push(`style "${me.style}" was used in one of the last 3 ads (${last.filter(h=>h.style===me.style).map(h=>h.id)})`);
if(me.style==='default'&&last.filter(h=>h.style==='default').length>=2)warn.push('default look used in 2+ of the last 3 ads: choose a Creative Style');
if(TECH.test(me.bg)&&last.filter(h=>TECH.test(h.bg)).length>=1)fail.push(`tech background ${me.bg} again (recent: ${last.map(h=>h.bg)})`);
if(same('bg')>=1&&me.bg!=='none')warn.push('same background motion as a recent ad');
if(same('hook')>=1)fail.push(`same opening motion ${me.hook} as a recent ad`);
if(same('close')>=1)warn.push(`same closing motion ${me.close} as a recent ad`);
const ov=me.motions.filter(m=>last.every(h=>h.motions.includes(m)));if(ov.length>=3)warn.push('motions common to all recent ads: '+ov.join(', '));
const tr=me.trans.filter(t=>last.some(h=>h.trans.includes(t)));if(me.trans.length&&tr.length===me.trans.length)warn.push('all transitions repeat recent ones');
console.log('fingerprint',JSON.stringify(me));fail.forEach(f=>console.log('FAIL',f));warn.forEach(w=>console.log('WARN',w));if(!fail.length)console.log('variety OK');
if(process.argv.includes('--record')&&!fail.length){const h2=JSON.parse(fs.existsSync(FP)?fs.readFileSync(FP,'utf8'):'[]');h2.push(me);fs.writeFileSync(FP,JSON.stringify(h2,null,1));console.log('recorded');}
process.exit(fail.length?1:0);
