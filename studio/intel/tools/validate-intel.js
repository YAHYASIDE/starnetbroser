// node validate-intel.js  -> checks every record against SCHEMA rules, prints counts and problems. Exit 1 on errors.
const fs=require('fs'),path=require('path');const D=path.join(__dirname,'..','data');const ACC=['read-page','search-snippet','title-only','not-accessible'];
const need={products:['id','name','maker','category','source_url','checked','access','confidence'],assets:['id','kind','title','page_url','license','commercial_ok','access','checked'],sources:['id','name','url','type','checked'],videos:['id','title','url','platform','access','checked'],news:['id','headline','event_date','category','class','source_url','checked'],trends:['id','topic','evidence','source_url','checked'],ideas:['id','title','hook','fact_status','rights_status','engine_feasible','scores']};
let err=0;const out={};
for(const k of Object.keys(need)){const f=path.join(D,k+'.json');if(!fs.existsSync(f)){out[k]='missing';continue;}let a;try{a=JSON.parse(fs.readFileSync(f,'utf8'));}catch(e){console.log('ERR',k,'bad JSON');err++;continue;}
 const ids=new Set();a.forEach((r,i)=>{need[k].forEach(f=>{if(r[f]===undefined){console.log('ERR',k,r.id||i,'missing',f);err++;}});if(ids.has(r.id)){console.log('ERR',k,r.id,'duplicate id');err++;}ids.add(r.id);
  if(r.access&&!ACC.includes(r.access)){console.log('ERR',k,r.id,'bad access',r.access);err++;}
  if(k==='products'&&r.in_stock&&r.in_stock!=='unknown'&&!r.owner_confirmed_stock){console.log('ERR',k,r.id,'in_stock must be unknown unless owner confirmed');err++;}
  if(k==='assets'&&r.commercial_ok==='yes'&&(!r.license||r.license==='unknown')){console.log('ERR',k,r.id,'commercial_ok yes without license text');err++;}
  if(k==='assets'&&r.watermark===true){console.log('ERR',k,r.id,'watermarked asset must not be indexed as usable');err++;}
  if(k==='videos'&&r.visual_style&&r.access!=='read-page'){console.log('ERR',k,r.id,'visual_style claimed without having seen/read it');err++;}
  if(k==='news'&&/price|plan/.test(r.category||'')&&(!r.country||!r.currency)&&r.class!=='rumor'){console.log('WARN',k,r.id,'price/plan item without country/currency');}
 });out[k]=a.length;}
console.log(JSON.stringify(out));process.exit(err?1:0);
