import {describe,it,expect} from "vitest";
import {createStoreItem,recordStoreTransaction,recordWarehouseTransfer,computeStock,computeWarehouseStock,MAIN_WAREHOUSE,type StoreTransactionList} from "./storeStore";
import {preparePosSale,makeWarehouse,mainWarehouse,posSummary,warehouseCommission} from "./quickPos";
import {createRepresentative,computeRepCashHeldByCurrency,computeRepCommissionEarnedByCurrency} from "./repStore";
import {invoiceRepCommission} from "./invoiceStore";
import {computeStoreSalesSummary} from "./storeReports";
const date="2026-12-26";
function fixture(){
 const {item,items}=createStoreItem({}, {name:"كابل",defaultSalePrice:1000,defaultSaleCurrencyCode:"MRU"});
 const buy=recordStoreTransaction([],{itemId:item.id,kind:"buy",quantity:10,unitPrice:800,currencyCode:"MRU",date});
 if(!buy.ok)throw new Error(buy.message);
 const {store:reps,representative}=createRepresentative({}, {name:"مندوب",commissionPercent:20});
 const w={id:"w1",name:"مخزن مندوب",repId:representative.id,commissionPercent:20};
 const move=recordWarehouseTransfer(buy.transactions,{itemId:item.id,from:MAIN_WAREHOUSE,to:w.id,quantity:4,date});
 if(!move.ok)throw new Error(move.message);
 return {item,items,reps,w,tx:move.transactions};
}
describe("STAR NET POS warehouses",()=>{
 it("transfers without changing global quantity or inflating purchase cost",()=>{
  const {item,w,tx}=fixture();
  expect(computeStock(tx,item.id)).toBe(10);
  expect(computeWarehouseStock(tx,item.id)).toBe(6);
  expect(computeWarehouseStock(tx,item.id,w.id)).toBe(4);
  expect(recordStoreTransaction(tx,{itemId:item.id,kind:"sell",quantity:7,unitPrice:1000,currencyCode:"MRU",date}).ok).toBe(false);
  expect(recordWarehouseTransfer(tx,{itemId:item.id,from:w.id,to:"main",quantity:5,date}).ok).toBe(false);
 });
 it("locks profit commission, attributes collected funds to rep not owner cash, and reduces only selected stock",()=>{
  const {item,items,w,reps,tx}=fixture();
  const result=preparePosSale({warehouse:w,lines:[{itemId:item.id,quantity:1,unitPrice:1000}],currencyCode:"MRU",commissionPercent:20,date},items,[],tx,[],reps);
  expect(result.ok).toBe(true);if(!result.ok)return;
  expect(computeWarehouseStock(result.transactions,item.id,w.id)).toBe(3);
  expect(computeWarehouseStock(result.transactions,item.id)).toBe(6);
  expect(result.cash).toEqual([]);
  expect(invoiceRepCommission(result.invoice)).toBe(40);
  expect(computeRepCashHeldByCurrency(w.repId,result.invoices,[]).MRU).toBe(1000);
  expect(computeRepCommissionEarnedByCurrency(w.repId,result.invoices).MRU).toBe(40);
  expect(posSummary(result.invoices,w.id).MRU).toEqual({sales:1000,profit:160,commission:40,count:1});
  const extra:StoreTransactionList=[...result.transactions,{id:"later",itemId:item.id,kind:"buy",quantity:12,unitPrice:500,currencyCode:"MRU",date,createdAt:date}];
  expect(computeStoreSalesSummary(extra,result.invoices,result.invoices).cogsByCurrency.MRU).toBe(800);
 });
 it("records main warehouse sale in owner cash; rejects excess stock or invalid rate",()=>{
  const {item,items,reps,tx}=fixture();
  const input={warehouse:mainWarehouse,lines:[{itemId:item.id,quantity:1,unitPrice:1000}],currencyCode:"MRU",commissionPercent:0,date};
  const result=preparePosSale(input,items,[],tx,[],reps);
  expect(result.ok).toBe(true);if(result.ok)expect(result.cash[0]?.amount).toBe(1000);
  expect(preparePosSale({...input,commissionPercent:101},items,[],tx,[],reps).ok).toBe(false);
  expect(preparePosSale({...input,lines:[{itemId:item.id,quantity:7,unitPrice:1000}]},items,[],tx,[],reps).ok).toBe(false);
  expect(preparePosSale({...input,currencyCode:"XYZ"},items,[],tx,[],reps).ok).toBe(false);
 });
 it("creates warehouses with existing rep IDs and validates the percentage",()=>{
  const {w,reps}=fixture();
  expect(makeWarehouse({},w,reps)?.[w.id]).toEqual(w);
  expect(warehouseCommission({...w,commissionMode:"auto"},{...reps,[w.repId]:{...reps[w.repId]!,commissionPercent:35}})).toBe(35);
  expect(warehouseCommission({...w,commissionMode:"fixed"},reps)).toBe(20);
  expect(makeWarehouse({}, {...w,commissionPercent:101},reps)).toBeNull();
  expect(makeWarehouse({}, {...w,repId:"wrong"},reps)).toBeNull();
 });
});

describe("purchase and serial POS",()=>{
 it("buys directly to rep warehouse, records only paid cash and preserves supplier debt and currency",async()=>{
  const {item,items,w,tx}=fixture();const {preparePosPurchase}=await import("./quickPos");
  const {computeSupplierStoreBalance}=await import("./invoiceStore");
  const r=preparePosPurchase({warehouse:w,lines:[{itemId:item.id,quantity:2,unitPrice:300}],currencyCode:"SIFA",commissionPercent:0,date,supplierId:"supplier",paidAmount:100},items,[],tx,[]);
  expect(r.ok).toBe(true);if(!r.ok)return;
  expect(computeWarehouseStock(r.transactions,item.id,w.id)).toBe(6);
  expect(computeWarehouseStock(r.transactions,item.id)).toBe(6);
  expect(r.invoice.supplierId).toBe("supplier");
  expect(r.cash[0]).toMatchObject({kind:"out",amount:100,currencyCode:"SIFA"});
  expect(computeSupplierStoreBalance(r.invoices,"supplier").SIFA).toBe(500);
  expect(posSummary(r.invoices,w.id)).toEqual({});
  expect(computeRepCashHeldByCurrency(w.repId,r.invoices,[])).toEqual({});
  expect(preparePosPurchase({warehouse:w,lines:[{itemId:item.id,quantity:2,unitPrice:300}],currencyCode:"SIFA",commissionPercent:0,date,paidAmount:0},items,[],tx,[]).ok).toBe(false);
 });
 it("sells a purchased KIT/SN, preserves client, rejects duplicate identifiers and other warehouse",async()=>{
  const {preparePosPurchase}=await import("./quickPos");
  const {syncSaleDevices,unsoldDeviceUnits}=await import("./saleDevices");
  const {item,items}=createStoreItem({}, {name:"Mini",isStarlinkDevice:true});
  const line={itemId:item.id,quantity:1,unitPrice:100,units:[{id:"p",kit:"KIT123456",serial:"SN123456"}]};
  const p=preparePosPurchase({warehouse:mainWarehouse,lines:[line],currencyCode:"USD",commissionPercent:0,date,supplierId:"s"},items,[],[],[]);
  expect(p.ok).toBe(true);if(!p.ok)return;
  const duplicate=preparePosPurchase({warehouse:mainWarehouse,lines:[{...line,units:[{id:"p2",serial:"SN123456"}]}],currencyCode:"USD",commissionPercent:0,date},items,p.invoices,p.transactions,p.cash);
  expect(duplicate.ok).toBe(false);
  const r=preparePosSale({warehouse:mainWarehouse,lines:[{...line,unitPrice:150,units:[{id:"sale",serial:"SN123456"}]}],currencyCode:"USD",commissionPercent:0,date,clientId:"c"},items,p.invoices,p.transactions,p.cash,{});
  expect(r.ok).toBe(true);if(!r.ok)return;
  expect(r.invoice.clientId).toBe("c");expect(unsoldDeviceUnits(r.invoices)).toEqual([]);
  const saved=syncSaleDevices([],{invoice:r.invoice,itemName:()=>"Mini",isDeviceItem:()=>true,now:date,newId:()=>"d"});
  expect(saved.created[0]).toMatchObject({serialNumber:"SN123456",clientId:"c"});
  expect(preparePosSale({warehouse:mainWarehouse,lines:[line],currencyCode:"USD",commissionPercent:0,date},items,p.invoices,p.transactions,p.cash,{},undefined,saved.accounts).ok).toBe(false);
  expect(preparePosPurchase({warehouse:{...mainWarehouse,id:"other"},lines:[line],currencyCode:"USD",commissionPercent:0,date},items,[],[],[]).ok).toBe(false);
 });
});

describe("POS cart checkout",()=>{
 it("records cash sale, credit and partial sales with correct balances and no duplicate cash",async()=>{
  const {item,items,reps,tx,w}=fixture();const {computeClientStoreBalance}=await import("./invoiceStore");
  const input={warehouse:mainWarehouse,lines:[{itemId:item.id,quantity:2,unitPrice:1000}],currencyCode:"MRU",commissionPercent:0,date,discount:100};
  const a=preparePosSale({...input,paidAmount:1000,clientId:"client"},items,[],tx,[],reps);
  expect(a.ok).toBe(true);if(!a.ok)return;
  expect(a.invoice.paidAmount).toBe(1000);expect(a.invoice.discount).toBe(100);
  expect(a.cash[0]?.amount).toBe(1000);
  expect(computeClientStoreBalance(a.invoices,"client").MRU).toBe(900);
  expect(preparePosSale({...input,paidAmount:0},items,[],tx,[],reps).ok).toBe(false);
  expect(preparePosSale({...input,paidAmount:2000,clientId:"client"},items,[],tx,[],reps).ok).toBe(false);
  const b=preparePosSale({...input,warehouse:w,paidAmount:0,clientId:"client",commissionPercent:20},items,[],tx,[],reps);
  expect(b.ok).toBe(true);if(!b.ok)return;
  expect(b.cash).toEqual([]);expect(computeRepCashHeldByCurrency(w.repId,b.invoices,[])).toEqual({});
  expect(invoiceRepCommission(b.invoice)).toBe(60);
  expect(computeClientStoreBalance(b.invoices,"client").MRU).toBe(1900);
 });
 it("cancels unused purchases and sales atomically but blocks settled or subsequently used purchases",async()=>{
  const {item,items,w,tx,reps}=fixture();const {preparePosPurchase,preparePosCancellation}=await import("./quickPos");
  const input={warehouse:w,lines:[{itemId:item.id,quantity:2,unitPrice:800}],currencyCode:"MRU",commissionPercent:20,date};
  const p=preparePosPurchase(input,items,[],tx,[]);
  expect(p.ok).toBe(true);if(!p.ok)return;
  const reversal=preparePosCancellation(p.invoices,p.transactions,p.cash,p.invoice.id,false);
  expect(reversal.ok).toBe(true);if(reversal.ok){expect(reversal.transactions).toEqual(tx);expect(reversal.invoices).toEqual([]);expect(reversal.cash).toEqual([]);}
  expect(preparePosCancellation(p.invoices,p.transactions,p.cash,p.invoice.id,true).ok).toBe(false);
  const sale=preparePosSale({...input,lines:[{itemId:item.id,quantity:1,unitPrice:1000}]},items,p.invoices,p.transactions,p.cash,reps);
  expect(sale.ok).toBe(true);if(!sale.ok)return;
  expect(preparePosCancellation(sale.invoices,sale.transactions,sale.cash,p.invoice.id,false).ok).toBe(false);
  const canceled=preparePosCancellation(sale.invoices,sale.transactions,sale.cash,sale.invoice.id,false);
  expect(canceled.ok).toBe(true);if(canceled.ok)expect(canceled.transactions).toEqual(p.transactions);
 });
 it("prefills saved prices first, uses real purchase history if a price is not set",async()=>{
  const {item,tx}=fixture();const {posItemPrice}=await import("./quickPos");
  expect(posItemPrice(item,tx,"sale")).toEqual({price:1000,currency:"MRU",source:"saved"});
  expect(posItemPrice(item,tx,"purchase")).toEqual({price:800,currency:"MRU",source:"history"});
 });
});
