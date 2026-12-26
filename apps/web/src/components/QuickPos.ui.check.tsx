// @vitest-environment jsdom
import {it,expect} from "vitest";
import {act,useState} from "react";
import {createRoot} from "react-dom/client";
import {QuickPos} from "./QuickPos";
import {loadStoreItems,loadStoreTransactions,type StoreTransactionList} from "@/lib/storeStore";
import {loadInvoices,type InvoiceList} from "@/lib/invoiceStore";
import {loadCashEntries} from "@/lib/cashStore";
it("records a sale from product tile and payment button in two clicks using stored items",async()=>{
 (globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
 localStorage.clear();
 const date="2026-12-26";
 localStorage.setItem("starnet_store_items_v1",JSON.stringify({a:{id:"a",name:"كابل",unit:"قطعة",defaultSalePrice:1000,defaultSaleCurrencyCode:"MRU",createdAt:date,updatedAt:date}}));
 localStorage.setItem("starnet_store_transactions_v1",JSON.stringify([{id:"t",itemId:"a",kind:"buy",quantity:10,unitPrice:800,currencyCode:"MRU",date,createdAt:date}]));
 const host=document.createElement("div");document.body.append(host);const root=createRoot(host);
 function Harness(){const [tx,setTx]=useState<StoreTransactionList>(loadStoreTransactions);const [inv,setInv]=useState<InvoiceList>(loadInvoices);return <QuickPos items={loadStoreItems()} transactions={tx} invoices={inv} reps={{}} onChange={(t,i)=>{setTx(t);setInv(i)}}/>}
 await act(async()=>root.render(<Harness/>));
 const tile=Array.from(host.querySelectorAll("button")).find(b=>b.textContent?.includes("كابل"))!;
 await act(async()=>tile.click());
 const pay=Array.from(host.querySelectorAll("button")).find(b=>b.textContent?.includes("تسجيل البيع نقدًا"))!;
 expect(pay).toBeTruthy();
 await act(async()=>{pay.click();pay.click();});
 expect(loadInvoices()).toHaveLength(1);
 expect(loadStoreTransactions()).toHaveLength(2);
 expect(loadCashEntries()).toHaveLength(1);
 expect(host.textContent).toContain("تم تسجيل البيع");
 await act(async()=>root.unmount());host.remove();
});
