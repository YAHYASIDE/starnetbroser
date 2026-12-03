#!/usr/bin/env bash
# Playground v2 end-to-end evidence: rate /10, sound rate, note, favorite, combine layers, export ratings -> import into memory (temp file). usage: bash studio/tests/pg-e2e.sh
cd "$(dirname "$0")/../.."; T=$(mktemp -d)
NODE_PATH=$(npm root -g) T=$T node -e "
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const c=await b.newContext({acceptDownloads:true,viewport:{width:1280,height:900}});const p=await c.newPage();const e=[];p.on('pageerror',x=>e.push(String(x)));
await p.goto('file://'+process.cwd()+'/studio/playground/index.html');await p.waitForTimeout(1200);
await p.click('#list .m[data-id=\"text.glitch\"]');await p.click('body',{position:{x:5,y:5}});await p.waitForTimeout(1200);
await p.click('#rbar button:nth-child(8)');await p.click('#sbar button:nth-child(6)');await p.fill('#note','قوية لكن الخط كبير');await p.click('#favbtn');
await p.click('#addl');await p.click('#pl');await p.waitForTimeout(400);
const st=await p.evaluate(()=>({rate:JSON.parse(localStorage.getItem('sn_rate'))['text.glitch'],favs:JSON.parse(localStorage.getItem('sn_favs')),combo:spec.scenes[0].motion,sounds:Object.keys(bufs).length}));
const [d]=await Promise.all([p.waitForEvent('download'),p.click('#expr')]);await d.saveAs(process.env.T+'/motion-ratings.json');await b.close();
console.log(JSON.stringify(st));process.exit(e.length?1:0)})()" || { echo "FAIL playground e2e"; exit 1; }
node studio/engine/import-ratings.js $T/motion-ratings.json --out $T/mem.json && node -e "const m=require('$T/mem.json');const r=m.ratings['text.glitch'];console.log('imported:',JSON.stringify({log:r.log,status:r.status,favs:m.favorites}))"
rm -rf $T
