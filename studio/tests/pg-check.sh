#!/usr/bin/env bash
# Playground static + runtime check (headless): 14 sounds decode, rating persists, combine builds. Needs playwright (global).
cd "$(dirname "$0")/../.."; node -e "
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:900}});const e=[];p.on('pageerror',x=>e.push(x));
await p.goto('file://'+process.cwd()+'/studio/playground/index.html');await p.waitForTimeout(1200);await p.click('#list .m[data-id=\"text.glitch\"]');await p.click('body',{position:{x:5,y:5}});await p.waitForTimeout(1200);
await p.click('#rbar button:nth-child(8)');const r=await p.evaluate(()=>({b:Object.keys(bufs).length,rt:JSON.parse(localStorage.getItem('sn_rate'))['text.glitch'].m}));
await p.click('#addl');await p.click('#pl');await p.waitForTimeout(500);const c=await p.evaluate(()=>spec.scenes[0].motion);await b.close();
process.exit(!e.length&&r.b===14&&r.rt===7&&c==='combo.layers'?0:1)})()"
