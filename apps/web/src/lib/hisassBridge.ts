import { invoiceRepCommission, invoiceTotal, type Invoice } from "./invoiceStore";

export const HISASS_URL = "https://hisass-device-partnership.metricloom65.chatgpt.site";
export const HISASS_CONFIG_KEY = "starnet.hisassBridge.v1"; // device-local secret; excluded from financial backups/team sync
const HISTORY_KEY = "starnet.hisassBridgeStatus.v1";
export type Mapping = Record<string, string>;
export interface BridgeConfig { token: string; currency: string; factor: number; since: string; sinceAt?: string; items: Mapping; reps: Mapping; }
export interface Catalog { project: string; items: {id:string;name:string;cost:number;stock:number}[]; partners: {id:string;name:string}[]; }
export interface BridgeUnit {key:string;itemId:string;amount:number;cost:number;shipping:number;commission:number}
export interface BridgeInvoice {invoiceId:string;repId:string;date:string;currency:string;factor:number;units:BridgeUnit[]}
export type Built = {kind:"send";invoice:BridgeInvoice} | {kind:"review";reason:string} | {kind:"skip"};
export interface BridgeStatus {sent:Record<string,string>; issues:Record<string,string>; lastRun:string; error:string}
export const EMPTY_STATUS:BridgeStatus={sent:{},issues:{},lastRun:"",error:""};
const safe=(n:number)=>Number.isSafeInteger(n)&&n>=0;
export function loadBridgeConfig():BridgeConfig|null {try { const raw=localStorage.getItem(HISASS_CONFIG_KEY);return raw?JSON.parse(raw):null } catch{return null}}
export function saveBridgeConfig(config:BridgeConfig|null){const prior=loadBridgeConfig();if(config){if(prior?.token!==config.token)localStorage.removeItem(HISTORY_KEY);localStorage.setItem(HISASS_CONFIG_KEY,JSON.stringify(config));}else localStorage.removeItem(HISASS_CONFIG_KEY);}
export function loadBridgeStatus():BridgeStatus{try{return JSON.parse(localStorage.getItem(HISTORY_KEY)||"null")||EMPTY_STATUS}catch{return EMPTY_STATUS}}
function saveStatus(s:BridgeStatus){localStorage.setItem(HISTORY_KEY,JSON.stringify(s))}
/** Exact integer apportionment. Rounded totals never drift when one invoice has more than one device. */
export function spread(total:number, weights:number[]):number[]{
 if(!safe(total)||!weights.length||weights.some(w=>!safe(w)))throw new Error("invalid amount");
 const sum=weights.reduce((a,b)=>a+BigInt(b),BigInt(0));
 const ws=sum===BigInt(0)?weights.map(()=>1):weights, denom=sum===BigInt(0)?BigInt(weights.length):sum;
 const rows=ws.map((w,i)=>({i,amount:Number(BigInt(total)*BigInt(w)/denom),remainder:BigInt(total)*BigInt(w)%denom}));
 let left=total-rows.reduce((a,b)=>a+b.amount,0);
 for(const row of [...rows].sort((a,b)=>a.remainder===b.remainder?a.i-b.i:a.remainder>b.remainder?-1:1)){if(!left)break;row.amount++;left--}
 return rows.map(x=>x.amount)
}
export function buildBridgeInvoice(inv:Invoice, config:BridgeConfig):Built{
 if(inv.kind!=="sale"||!inv.representativeId||inv.date.slice(0,10)<config.since||(config.sinceAt&&(!inv.createdAt||inv.createdAt<config.sinceAt)))return {kind:"skip"};
 if(inv.returnOfInvoiceId)return {kind:"review",reason:"مرتجع: راجع تسوية الفاتورة في حصص"};
 const repId=config.reps[inv.representativeId];if(!repId)return {kind:"review",reason:"لم يُربط المندوب بحساب حصص"};
 if(inv.currencyCode!==config.currency)return {kind:"review",reason:"عملة الفاتورة غير مطابقة لإعداد الربط"};
 const total=invoiceTotal(inv),fee=invoiceRepCommission(inv);
 if(inv.paidAmount+0.0001<total)return {kind:"review",reason:"فاتورة غير مسددة بالكامل؛ لن تُرحّل قبل السداد"};
 if(fee===undefined||!Number.isFinite(fee)||fee<0)return {kind:"review",reason:"العمولة غير مثبتة أو سالبة؛ تحتاج مراجعة"};
 const factor=config.factor,convert=(n:number)=>Math.round(n*factor);
 if(!Number.isFinite(factor)||factor<=0||!safe(convert(total))||!safe(convert(fee)))return {kind:"review",reason:"مبلغ أو تحويل عملة غير صالح"};
 const list:{key:string;itemId:string;cost:number;weight:number;shipping:number}[]=[];
 try{
 for(let n=0;n<inv.lines.length;n++){const l=inv.lines[n],itemId=config.items[l.itemId];if(!itemId)return {kind:"review",reason:"صنف غير مربوط في هذه الفاتورة"};
 if(!Number.isInteger(l.quantity)||l.quantity<=0||l.quantity>200||l.unitCost===undefined||!safe(convert(l.unitCost)))return {kind:"review",reason:"تكلفة الشراء غير مثبتة أو كمية غير صالحة"};
 const weights=spread(convert(l.unitPrice*l.quantity+(l.shippingCharge||0)),Array(l.quantity).fill(1));
 const shipping=spread(convert(l.shippingCost||0),Array(l.quantity).fill(1));
 for(let i=0;i<l.quantity;i++)list.push({key:l.units?.[i]?.id||`line-${n}-unit-${i}`,itemId,cost:convert(l.unitCost),weight:weights[i],shipping:shipping[i]});
 }
 if(!list.length||list.length>200)return {kind:"review",reason:"عدد القطع غير صالح"};
 const amounts=spread(convert(total),list.map(x=>x.weight)),fees=spread(convert(fee),list.map(x=>x.weight));
 return {kind:"send",invoice:{invoiceId:inv.id,repId,date:inv.date.slice(0,10),currency:config.currency,factor,units:list.map((x,i)=>({key:x.key,itemId:x.itemId,amount:amounts[i],cost:x.cost,shipping:x.shipping,commission:fees[i]}))}}
 }catch{return {kind:"review",reason:"تعذر توزيع المبالغ بدقة"}}
}
async function bridgeFetch(path:string,token:string,body?:unknown):Promise<Response>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);try{return await fetch(HISASS_URL+path,{method:body?"POST":"GET",headers:{"X-StarNet-Token":token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,signal:controller.signal,credentials:"omit"})}finally{clearTimeout(timer)}}
export async function fetchHisassCatalog(token:string):Promise<Catalog>{const r=await bridgeFetch("/api/starnet/catalog",token);if(!r.ok)throw new Error("تعذر الربط؛ تحقق من المفتاح");return r.json() as Promise<Catalog>}
let running=false;const retryAfter=new Map<string,{fingerprint:string,until:number}>();
/** Read-only on STAR NET's financial data. Retries independently; remote receipt is the deduplication authority. */
export async function syncHisass(invoices:Invoice[],cfg:BridgeConfig):Promise<BridgeStatus>{
 if(running)return loadBridgeStatus();running=true;
 const prior=loadBridgeStatus(),next:BridgeStatus={sent:{...prior.sent},issues:{},lastRun:new Date().toISOString(),error:""};
 try{
 const seen=new Set(invoices.map(i=>i.id));
 for(const id of Object.keys(next.sent))if(!seen.has(id))next.issues[id]="فاتورة مرحّلة غير موجودة محلياً؛ راجع الإلغاء، لم تُحذف من حصص";
 let attempts=0;
 for(const inv of invoices){const built=buildBridgeInvoice(inv,cfg);
 if(built.kind==="skip"){if(next.sent[inv.id])next.issues[inv.id]="فاتورة مرحّلة لم تعد مطابقة لشروط الربط";continue}
 if(built.kind==="review"){next.issues[inv.id]=built.reason;continue}
 const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(built.invoice)))),b=>b.toString(16).padStart(2,"0")).join("");if(next.sent[inv.id]===fingerprint)continue;
 const retry=retryAfter.get(inv.id);if(retry?.fingerprint===fingerprint&&retry.until>Date.now()){next.issues[inv.id]=prior.issues[inv.id]||"في انتظار إعادة المحاولة";continue}if(attempts>=20){next.issues[inv.id]="في انتظار الجولة التالية";continue}
 attempts++;
 try {const response=await bridgeFetch("/api/starnet/invoice",cfg.token,built.invoice);const data=await response.json() as {status?:string;error?:string};
 if(response.ok&&(data.status==="imported"||data.status==="duplicate")){next.sent[inv.id]=fingerprint;retryAfter.delete(inv.id)}
 else{next.issues[inv.id]=data.error||"تعذر ترحيل الفاتورة";retryAfter.set(inv.id,{fingerprint,until:Date.now()+180000});if(response.status===401||response.status===403){next.error="مفتاح الربط غير صالح";break}}
 }catch{next.error="الاتصال بحصص غير متاح؛ ستُعاد المحاولة";break}
 }
 saveStatus(next);return next;
 } finally{running=false}
}
