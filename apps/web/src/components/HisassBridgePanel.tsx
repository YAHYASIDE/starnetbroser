"use client";
import { useEffect, useState } from "react";
import { fetchHisassCatalog, loadBridgeConfig, saveBridgeConfig, loadBridgeStatus, syncHisass, type BridgeConfig, type Catalog, type BridgeStatus, EMPTY_STATUS } from "@/lib/hisassBridge";
import { loadInvoices } from "@/lib/invoiceStore";
import { listStoreItems, loadStoreItems } from "@/lib/storeStore";
import { listRepresentatives, loadRepresentativeStore } from "@/lib/repStore";
import { loadRepMode } from "@/lib/repDeviceTransfer";
import { isDemoMode } from "@/lib/settingsStore";

const today=()=>new Date().toISOString().slice(0,10);
const initial=():BridgeConfig=>({token:"",currency:"MRU",factor:1,since:today(),items:{},reps:{}});
export function HisassBridgePanel(){
 const [open,setOpen]=useState(false),[config,setConfig]=useState<BridgeConfig>(initial),[catalog,setCatalog]=useState<Catalog|null>(null),[status,setStatus]=useState<BridgeStatus>(EMPTY_STATUS),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[allowed,setAllowed]=useState(false),[backfill,setBackfill]=useState(false);
 useEffect(()=>{setAllowed(!loadRepMode()&&!isDemoMode());const existing=loadBridgeConfig();setConfig(existing||initial());setBackfill(Boolean(existing&&!existing.sinceAt));setStatus(loadBridgeStatus())},[]);
 useEffect(()=>{if(!open)return;const t=setInterval(()=>setStatus(loadBridgeStatus()),3000);return()=>clearInterval(t)},[open]);
 if(!allowed)return null;
 const check=async()=>{setBusy(true);setMessage("");try{const c=await fetchHisassCatalog(config.token.trim());setCatalog(c);setMessage("تم التحقق من الربط. اختر الأصناف والمندوبين.")}catch(e){setCatalog(null);setMessage(e instanceof Error?e.message:"تعذر الاتصال")}finally{setBusy(false)}};
 const save=async()=>{if(!catalog||!config.token.trim()||!config.since||!Number.isFinite(config.factor)||config.factor<=0||!Object.values(config.items).some(Boolean)||!Object.values(config.reps).some(Boolean)){setMessage("أكمل مفتاح الربط والعملة والأصناف والمندوبين");return}
 const prior=loadBridgeConfig();const c={...config,token:config.token.trim(),sinceAt:backfill?undefined:(prior?.token===config.token.trim()?prior.sinceAt||new Date().toISOString():new Date().toISOString())};saveBridgeConfig(c);window.dispatchEvent(new Event("hisass-config"));setMessage("تم تفعيل الربط التلقائي على هذا الجهاز. لا تتغير أي فاتورة في STAR NET.")};
 return <section className="card" style={{margin:"12px 0"}}>
 <button type="button" className="btn-link" onClick={()=>setOpen(!open)}>☁️ ربط متجر STAR NET بحصص {open?"−":"+"}</button>
 {open&&<div style={{display:"grid",gap:10,padding:12}}>
 <p>الربط يقرأ الفواتير فقط ويرحّل المبيعات المسددة إلى حصص. فعّله على جهاز الإدارة الذي يستقبل فواتير المندوبين، وليس على هواتفهم.</p>
 <label>مفتاح ربط الشراكة<input type="password" autoComplete="off" value={config.token} onChange={e=>{setConfig({...config,token:e.target.value});setCatalog(null)}} style={{width:"100%"}} /></label>
 <button type="button" disabled={busy} onClick={()=>void check()}>التحقق من المفتاح وجلب الشراكة</button>
 {catalog&&<><strong>{catalog.project}</strong>
 <label>عملة الفواتير<select value={config.currency} onChange={e=>setConfig({...config,currency:e.target.value})}><option>MRU</option><option>USD</option><option>SIFA</option></select></label>
 <label>معامل التحويل إلى وحدة الأوقية في حصص (1 إذا كانت نفس الوحدة)<input type="number" min="0.0001" step="any" value={config.factor} onChange={e=>setConfig({...config,factor:Number(e.target.value)})}/></label>
 <label><input type="checkbox" checked={backfill} onChange={e=>setBackfill(e.target.checked)}/> ترحيل فواتير سابقة (اختياري)</label>{backfill?<label>ترحيل الفواتير ابتداءً من<input type="date" value={config.since} onChange={e=>setConfig({...config,since:e.target.value})}/></label>:<small>الربط الجديد يبدأ من لحظة تفعيله لتجنب تكرار فواتير قديمة.</small>}
 <h3>ربط أصناف المخزون</h3>
 {listStoreItems(loadStoreItems()).map(x=><label key={x.id} style={{display:"grid",gap:4}}>{x.name}<select value={config.items[x.id]||""} onChange={e=>setConfig({...config,items:{...config.items,[x.id]:e.target.value}})}><option value="">لا يُرحّل</option>{catalog.items.map(i=><option key={i.id} value={i.id}>{i.name} · {i.cost} · متوفر {i.stock}</option>)}</select></label>)}
 <h3>ربط المندوبين</h3>
 {listRepresentatives(loadRepresentativeStore()).map(x=><label key={x.id} style={{display:"grid",gap:4}}>{x.name}<select value={config.reps[x.id]||""} onChange={e=>setConfig({...config,reps:{...config.reps,[x.id]:e.target.value}})}><option value="">لا يُرحّل</option>{catalog.partners.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>)}
 <button type="button" onClick={()=>void save()}>تفعيل المزامنة التلقائية</button></>}
 <button type="button" disabled={busy||!loadBridgeConfig()} onClick={async()=>{const c=loadBridgeConfig();if(!c)return;setBusy(true);try{setStatus(await syncHisass(loadInvoices(),c))}finally{setBusy(false)}}}>مزامنة الآن</button>
 <button type="button" onClick={()=>{saveBridgeConfig(null);setConfig(initial());setBackfill(false);setCatalog(null);setMessage("تم إيقاف الربط على هذا الجهاز. السجلات محفوظة.")}}>إيقاف الربط على الجهاز</button>
 <p role="status">{message||status.error}</p><small>تم ترحيل أو تأكيد {Object.keys(status.sent).length} فاتورة. آخر فحص: {status.lastRun||"—"}</small>
 {Object.entries(status.issues).length>0&&<details><summary>فواتير تحتاج مراجعة ({Object.keys(status.issues).length})</summary>{Object.entries(status.issues).map(([id,issue])=><p key={id}>{id}: {issue}</p>)}</details>}
 </div>}</section>
}
