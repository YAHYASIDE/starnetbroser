import {createInvoice, invoiceRepCommission, invoiceTotal, type InvoiceList} from "./invoiceStore";
import {syncInvoiceCash} from "./invoiceEdit";
import type {CashEntryList} from "./cashStore";
import {MAIN_WAREHOUSE, computeWarehouseStock, type StoreTransactionList, type StoreItemRegistry} from "./storeStore";
import {computeAveragePurchaseCost} from "./storeReports";
import type {RepresentativeStore} from "./repStore";
import {isStarlinkItem} from "./saleDevices";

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
export interface PosLine {itemId:string;quantity:number;unitPrice:number}
export interface PosInput {warehouse:Warehouse;lines:PosLine[];currencyCode:string;commissionPercent:number;date:string}
export function preparePosSale(input:PosInput,items:StoreItemRegistry,invoices:InvoiceList,transactions:StoreTransactionList,cash:CashEntryList,reps:RepresentativeStore,rates?:Record<string,number>){
  const fail=(message:string)=>({ok:false as const,message});
  const {warehouse,lines,currencyCode,date,commissionPercent}=input;
  if(!lines.length||!currencyCode||!date||!Number.isFinite(commissionPercent)||commissionPercent<0||commissionPercent>100)return fail("راجع بيانات البيع");
  if(warehouse.repId&&!reps[warehouse.repId])return fail("المندوب غير موجود");
  const seen=new Set<string>();const invoiceLines=[];
  for(const l of lines){
    const item=items[l.itemId];
    if(!item||isStarlinkItem(item))return fail("بيع أجهزة Starlink يبقى من مسار الفواتير الحالي");
    if(seen.has(l.itemId)||!Number.isFinite(l.quantity)||l.quantity<=0||!Number.isFinite(l.unitPrice)||l.unitPrice<=0||l.quantity>computeWarehouseStock(transactions,l.itemId,warehouse.id))return fail("راجع الكمية والسعر والمخزون");
    seen.add(l.itemId);
    const cost=computeAveragePurchaseCost(transactions,invoices,l.itemId,currencyCode,rates);
    if(cost===undefined||!Number.isFinite(cost)||cost<0)return fail("لا توجد تكلفة شراء موثوقة لهذه المادة بهذه العملة");
    invoiceLines.push({...l,posUnitCost:cost});
  }
  const paid=invoiceLines.reduce((sum,l)=>sum+l.quantity*l.unitPrice,0);
  if(!Number.isFinite(paid)||paid<=0)return fail("المبلغ غير صحيح");
  const created=createInvoice(invoices,transactions,{kind:"sale",date,currencyCode,lines:invoiceLines,paidAmount:paid,representativeId:warehouse.repId,representativeCommissionPercent:warehouse.repId?commissionPercent:undefined,pos:{warehouseId:warehouse.id,warehouseName:warehouse.name,paymentLocation:warehouse.repId?"rep":"cash"}});
  if(!created.ok)return created;
  return {...created,cash:syncInvoiceCash(cash,created.invoice,created.invoice.id)};
}
export function posSummary(invoices:InvoiceList,warehouseId:string,date?:string){
  const out:Record<string,{sales:number;profit:number;commission:number;count:number}>={};
  for(const inv of invoices){
    if(!inv.pos||inv.pos.warehouseId!==warehouseId||(date&&inv.date!==date))continue;
    const value=out[inv.currencyCode]??{sales:0,profit:0,commission:0,count:0};
    const commission=invoiceRepCommission(inv)??0;
    value.sales+=invoiceTotal(inv);value.profit+=invoiceTotal(inv)-inv.lines.reduce((s,l)=>s+l.quantity*(l.posUnitCost??0),0)-commission;value.commission+=commission;value.count++;
    out[inv.currencyCode]=value;
  }
  return out;
}
