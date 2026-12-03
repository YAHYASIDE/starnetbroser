// node build-dashboard.js -> studio/intel/dashboard/index.html (single file, data inlined, no network). Internal tool.
const fs=require('fs'),path=require('path');const D=path.join(__dirname,'..','data');const rd=k=>{try{return JSON.parse(fs.readFileSync(path.join(D,k+'.json'),'utf8'))}catch(e){return[]}};
const data={news:rd('news'),products:rd('products'),assets:rd('assets'),videos:rd('videos'),trends:rd('trends'),ideas:rd('ideas'),sources:rd('sources'),log:rd('log'),generated:new Date().toISOString().slice(0,10)};
const html=fs.readFileSync(path.join(__dirname,'dashboard-src.html'),'utf8').replace('/*DATA*/null',JSON.stringify(data).replace(/</g,'\\u003c'));
fs.writeFileSync(path.join(__dirname,'..','dashboard','index.html'),html);console.log('dashboard',Math.round(html.length/1024)+'KB',Object.entries(data).map(([k,v])=>k+':'+(v.length||'')).join(' '));
