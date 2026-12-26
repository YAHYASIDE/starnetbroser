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
