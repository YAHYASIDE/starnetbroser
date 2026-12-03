// node idea-bank.js rank [n] | dedupe | ready  -- Creative Idea Bank helper
const fs=require('fs'),path=require('path');const F=path.join(__dirname,'..','data','ideas.json');const A=JSON.parse(fs.readFileSync(F,'utf8'));
const score=i=>{const s=i.scores||{};let v=(s.audience_value||0)*3+(s.marketing||0)*2+(s.visual_strength||0)*2;if(i.fact_status==='verified')v+=3;else if(i.fact_status==='unverified')v-=4;if(i.rights_status==='ok')v+=2;if(i.rights_status==='unknown')v-=2;if(/^yes/.test(i.engine_feasible||''))v+=2;if(i.owner_rating!=null)v+=(i.owner_rating-5);if(i.status==='produced'||i.status==='rejected')v-=99;return v;};
const norm=t=>(t||'').toLowerCase().replace(/[^\p{L}\p{N} ]/gu,'').split(/\s+/).filter(w=>w.length>2);
const sim=(a,b)=>{const x=new Set(norm(a)),y=new Set(norm(b));if(!x.size||!y.size)return 0;let n=0;x.forEach(w=>y.has(w)&&n++);return n/Math.min(x.size,y.size);};
const cmd=process.argv[2]||'rank';
if(cmd==='rank'){const n=+process.argv[3]||10;A.map(i=>[score(i),i]).sort((a,b)=>b[0]-a[0]).slice(0,n).forEach(([s,i],k)=>console.log(`${k+1}. [${s}] ${i.title}  (facts:${i.fact_status}, rights:${i.rights_status}, engine:${i.engine_feasible})`));}
if(cmd==='dedupe'){let d=0;for(let i=0;i<A.length;i++)for(let j=i+1;j<A.length;j++){if(sim(A[i].title,A[j].title)>=.7){console.log('similar:',A[i].id,'~',A[j].id);d++;}}console.log(d+' similar pairs');}
if(cmd==='ready'){A.filter(i=>i.fact_status==='verified'&&i.rights_status==='ok'&&/^yes/.test(i.engine_feasible||'')&&i.status==='new').forEach(i=>console.log(i.id,'-',i.title));}
