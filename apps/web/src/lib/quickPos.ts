import type {StarlinkAccountSummary} from "@starnet/shared";
import {createInvoice, invoiceRepCommission, invoiceTotal, type InvoiceList, type SaleUnit} from "./invoiceStore";
import {syncInvoiceCash} from "./invoiceEdit";
import type {CashEntryList} from "./cashStore";
import {MAIN_WAREHOUSE, computeWarehouseStock, type StoreTransactionList, type StoreItemRegistry, type StoreItem} from "./storeStore";
import {computeAveragePurchaseCost} from "./storeReports";
import type {RepresentativeStore} from "./repStore";
import {LEDGER_CURRENCIES} from "./ledgerStore";
import {isStarlinkItem,cleanKit,findKitClashes,unsoldDeviceUnits} from "./saleDevices";

export const WAREHOUSES_KEY = "starnet_store_warehouses_v1";
export interface Warehouse {id:string; name:string; repId?:string; commissionPercent:number; commissionMode?:"auto"|"fixed"}
export type WarehouseBook = Record<string,Warehouse>;
export const mainWarehouse: Warehouse = {id:MAIN_WAREHOUSE,name:"المخزن الرئيسي",commissionPercent:0};
export function loadWarehouses(): WarehouseBook {
  if(typeof window==="undefined") return {};
  try {const x=JSON.parse(localStorage.getItem(WAREHOUSES_KEY)??"{}");return x && typeof x==="object"&&!Array.isArray(x)?x:{};}catch{return {};}
}
export function saveWarehouses(book:WarehouseBook){localStorage.setItem(WAREHOUSES_KEY,JSON.stringify(book));}
export function warehouseList(book:WarehouseBook){return [mainWarehouse,...Object.values(book).filter(w=>w.id!==MAIN_WAREHOUSE)];}
export function posToday(now=new Date()){return [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");}
export function makeWarehouse(book:WarehouseBook, input:{id:string;name:string;repId?:string;commissionPercent:number;commissionMode?:"auto"|"fixed"}, reps:RepresentativeStore){
  if(!input.id||input.id===MAIN_WAREHOUSE||!input.name.trim()||!Number.isFinite(input.commissionPercent)||input.commissionPercent<0||input.commissionPercent>100|| (input.repId&&!reps[input.repId])) return null;
  if(Object.values(book).some(w=>w.id!==input.id&&w.name.trim()===input.name.trim()))return null;
  return {...book,[input.id]:{...input,name:input.name.trim(),commissionPercent:input.repId?input.commissionPercent:0}};
}
export function warehouseCommission(w:Warehouse,reps:RepresentativeStore):number {return w.repId&&w.commissionMode==="auto" ? (reps[w.repId]?.commissionPercent??w.commissionPercent) : w.commissionPercent;}
export interface PosLine {itemId:string;quantity:number;unitPrice:number;units?:SaleUnit[]}
export interface PosInput {warehouse:Warehouse;lines:PosLine[];currencyCode:string;commissionPercent:number;date:string;clientId?:string; supplierId?:string; paidAmount?:number; discount?:number}
export function preparePosSale(input:PosInput,items:StoreItemRegistry,invoices:InvoiceList,transactions:StoreTransactionList,cash:CashEntryList,reps:RepresentativeStore,rates?:Record<string,number>,accounts:StarlinkAccountSummary[]=[]){
  const fail=(message:string)=>({ok:false as const,message});
  const {warehouse,lines,currencyCode,date,commissionPercent}=input;
  if(!lines.length||!(LEDGER_CURRENCIES as string[]).includes(currencyCode)||!date||!Number.isFinite(commissionPercent)||commissionPercent<0||commissionPercent>100)return fail("راجع بيانات البيع");
  if(warehouse.repId&&!reps[warehouse.repId])return fail("المندوب غير موجود");
  const seen=new Set<string>();const invoiceLines=[];
  for(const l of lines){
    const item=items[l.itemId];
    if(!item||(!isStarlinkItem(item)&&l.units?.length))return fail("المادة غير موجودة أو بيانات الجهاز غير صحيحة");
    if(isStarlinkItem(item)&&(warehouse.id!==MAIN_WAREHOUSE||!Number.isInteger(l.quantity)||l.units?.length!==l.quantity))return fail("الأجهزة ذات الأرقام التسلسلية تباع من المخزن الرئيسي فقط");
    if(seen.has(l.itemId)||!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.unitPrice)||l.unitPrice<=0||l.quantity>computeWarehouseStock(transactions,l.itemId,warehouse.id))return fail("راجع الكمية والسعر والمخزون");
    seen.add(l.itemId);
    const cost=computeAveragePurchaseCost(transactions,invoices,l.itemId,currencyCode,rates);
    if(cost===undefined||!Number.isFinite(cost)||cost<0)return fail("لا توجد تكلفة شراء موثوقة لهذه المادة بهذه العملة");
    invoiceLines.push({...l,posUnitCost:cost});
  }
  const stock=unsoldDeviceUnits(invoices);
  for(const l of invoiceLines)if(l.units)l.units=l.units.map(u=>{
    const identifiers=[cleanKit(u.kit),cleanKit(u.serial)].filter(Boolean);
    const match=stock.find(v=>v.itemId===l.itemId&&[cleanKit(v.unit.kit),cleanKit(v.unit.serial)].some(x=>x&&identifiers.includes(x)));
    return {...u,kit:cleanKit(u.kit)||cleanKit(match?.unit.kit)||undefined,serial:cleanKit(u.serial)||cleanKit(match?.unit.serial)||undefined};
  });
  const deviceError=validatePosDevices(invoiceLines,invoices,accounts,false);if(deviceError)return fail(deviceError);
  const subtotal=invoiceLines.reduce((sum,l)=>sum+l.quantity*l.unitPrice,0);
  const discount=input.discount??0,total=subtotal-discount,paid=input.paidAmount??total;
  if(!Number.isFinite(total)||!Number.isFinite(discount)||discount<0||total<=0||!Number.isFinite(paid)||paid<0||paid>total)return fail("راجع الخصم والمبلغ المدفوع");
  if(paid<total&&!input.clientId)return fail("اختر زبونًا لتسجيل البيع بالدين");
  const created=createInvoice(invoices,transactions,{kind:"sale",date,currencyCode,lines:invoiceLines,discount,paidAmount:paid,clientId:input.clientId,representativeId:warehouse.repId,representativeCommissionPercent:warehouse.repId?commissionPercent:undefined,pos:{warehouseId:warehouse.id,warehouseName:warehouse.name,paymentLocation:warehouse.repId?"rep":"cash"}});
  if(!created.ok)return created;
  return {...created,cash:syncInvoiceCash(cash,created.invoice,created.invoice.id)};
}
export function posSummary(invoices:InvoiceList,warehouseId:string,date?:string){
  const out:Record<string,{sales:number;profit:number;commission:number;count:number}>={};
  for(const inv of invoices){
    if(inv.kind!=="sale"||!inv.pos||inv.pos.warehouseId!==warehouseId||(date&&inv.date!==date))continue;
    const value=out[inv.currencyCode]??{sales:0,profit:0,commission:0,count:0};
    const commission=invoiceRepCommission(inv)??0;
    value.sales+=invoiceTotal(inv);value.profit+=invoiceTotal(inv)-inv.lines.reduce((s,l)=>s+l.quantity*(l.posUnitCost??0),0)-commission;value.commission+=commission;value.count++;
    out[inv.currencyCode]=value;
  }
  return out;
}

function validatePosDevices(lines:PosLine[],invoices:InvoiceList,accounts:StarlinkAccountSummary[],purchase:boolean){
  const units=lines.flatMap(l=>l.units??[]);
  const clashes=findKitClashes(units,accounts);if(clashes.length)return "رقم KIT أو SN مكرر أو مسجل على جهاز آخر";
  const stock=unsoldDeviceUnits(invoices);
  for(const l of lines)for(const u of l.units??[]){
    const ids=[cleanKit(u.kit),cleanKit(u.serial)].filter(Boolean);
    const matches=stock.filter(s=>[cleanKit(s.unit.kit),cleanKit(s.unit.serial)].some(x=>x&&ids.includes(x)));
    if(purchase&&matches.length)return "رقم الجهاز موجود في المخزون";
    if(!purchase&&(matches.length>1||matches.some(m=>m.itemId!==l.itemId)))return "رقم الجهاز يتبع مادة أخرى أو أكثر من جهاز";
    if(!purchase&&matches.length===1){
      const prior=matches[0]!.unit;
      if((u.kit&&prior.kit&&cleanKit(u.kit)!==cleanKit(prior.kit))||(u.serial&&prior.serial&&cleanKit(u.serial)!==cleanKit(prior.serial)))return "بيانات الجهاز لا تطابق الشراء السابق";
    }
  }
  return null;
}
/** Use the saved price; a prior real movement of the same type is a fallback only if unset. */
export function posItemPrice(item:StoreItem,transactions:StoreTransactionList,kind:"sale"|"purchase"){
  const price=kind==="sale"?item.defaultSalePrice:item.defaultPurchasePrice;
  const currency=kind==="sale"?item.defaultSaleCurrencyCode:item.defaultPurchaseCurrencyCode;
  if(price!==undefined&&Number.isFinite(price)&&price>0&&currency)return {price,currency,source:"saved" as const};
  const prior=transactions.filter(t=>t.itemId===item.id&&t.kind===(kind==="sale"?"sell":"buy")&&t.currencyCode&&Number.isFinite(t.unitPrice)&&t.unitPrice>0&&(!currency||t.currencyCode===currency)).sort((a,b)=>(b.date+b.createdAt).localeCompare(a.date+a.createdAt))[0];
  if(prior)return {price:price&&price>0&&currency?price:prior.unitPrice,currency:currency||prior.currencyCode,source:"history" as const};
  return {price:currency?price??0:0,currency:currency??"",source:"missing" as const};
}
/** Purchases may only be canceled if no later stock use/transfer or supplier settlement
 * could depend on them. Sale reversal is also refused once a related settlement exists. */
export function preparePosCancellation(invoices:InvoiceList,transactions:StoreTransactionList,cash:CashEntryList,id:string,hasSettlement:boolean){
  const fail=(message:string)=>({ok:false as const,message});
  const current=invoices.find(i=>i.id===id&&i.pos);
  if(!current)return fail("الفاتورة غير موجودة");
  if(hasSettlement||invoices.some(i=>i.returnOfInvoiceId===id))return fail("توجد تسوية أو مرتجع مرتبط؛ راجع الحساب أولاً");
  const next=transactions.filter(t=>t.invoiceId!==id);
  if(current.kind==="purchase"){
    const ids=new Set(current.lines.map(l=>l.itemId));
    const own=transactions.filter(t=>t.invoiceId===id);
    const last=transactions.reduce((n,t,i)=>t.invoiceId===id?i:n,-1);
    if(own.length!==current.lines.length||transactions.some((t,i)=>(i>last||t.createdAt>current.createdAt)&&t.invoiceId!==id&&ids.has(t.itemId)&&t.kind!=="buy"))return fail("استُخدم مخزون هذه الفاتورة بعد الشراء؛ لا يمكن إلغاؤها بأمان");
    if(current.lines.some(l=>computeWarehouseStock(next,l.itemId,current.pos!.warehouseId)<0))return fail("إلغاء الشراء سيجعل المخزون سالبًا");
  }
  return {ok:true as const,invoices:invoices.filter(i=>i.id!==id),transactions:next,cash:syncInvoiceCash(cash,undefined,id),invoice:current};
}
export function preparePosPurchase(input:PosInput,items:StoreItemRegistry,invoices:InvoiceList,transactions:StoreTransactionList,cash:CashEntryList,accounts:StarlinkAccountSummary[]=[]){
  const fail=(message:string)=>({ok:false as const,message});
  const {warehouse,lines,currencyCode,date}=input;
  if(!lines.length||!(LEDGER_CURRENCIES as string[]).includes(currencyCode)||!date)return fail("راجع بيانات الشراء");
  const seen=new Set<string>();
  for(const l of lines){
    const item=items[l.itemId];
    if(!item||(!isStarlinkItem(item)&&l.units?.length)||seen.has(l.itemId)||!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.unitPrice)||l.unitPrice<=0)return fail("راجع المادة والكمية والسعر");
    if(isStarlinkItem(item)&&(warehouse.id!==MAIN_WAREHOUSE||!Number.isInteger(l.quantity)||l.units?.length!==l.quantity))return fail("شراء الأجهزة المسلسلة من المخزن الرئيسي فقط");
    seen.add(l.itemId);
  }
  const clash=validatePosDevices(lines,invoices,accounts,true);if(clash)return fail(clash);
  const total=lines.reduce((s,l)=>s+l.quantity*l.unitPrice,0),paid=input.paidAmount??total;
  if(!Number.isFinite(total)||!Number.isFinite(paid)||paid<0||paid>total||(!input.supplierId&&paid<total))return fail("حدد المورد عند الشراء بالدين وراجع المبلغ المدفوع");
  const created=createInvoice(invoices,transactions,{kind:"purchase",date,currencyCode,lines,paidAmount:paid,supplierId:input.supplierId,pos:{warehouseId:warehouse.id,warehouseName:warehouse.name,paymentLocation:"cash"}});
  if(!created.ok)return created;
  return {...created,cash:syncInvoiceCash(cash,created.invoice,created.invoice.id)};
}
