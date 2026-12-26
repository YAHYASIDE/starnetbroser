"use client";
import {useEffect,useRef,useState} from "react";
import {formatAmount} from "@/lib/formatAmount";
import {loadStoreItems,loadStoreTransactions,saveStoreTransactions,computeWarehouseStock,recordWarehouseTransfer,MAIN_WAREHOUSE,type StoreItemRegistry,type StoreTransactionList} from "@/lib/storeStore";
import {loadInvoices,saveInvoices,invoiceTotal,invoiceRepCommission,type InvoiceList} from "@/lib/invoiceStore";
import {loadCashEntries,saveCashEntries,type CashEntryList} from "@/lib/cashStore";
import {loadRepresentativeStore,loadRepSettlements,type RepresentativeStore} from "@/lib/repStore";
import {loadCurrencyStore} from "@/lib/currencyStore";
import {moneyWritesConfirmed} from "@/lib/bigStorage";
import {saveTogether} from "@/lib/saveTogether";
import {isStarlinkItem} from "@/lib/saleDevices";
import {loadWarehouses,saveWarehouses,warehouseList,makeWarehouse,preparePosSale,posSummary,posToday,warehouseCommission,type WarehouseBook,type PosLine} from "@/lib/quickPos";
import {syncInvoiceCash} from "@/lib/invoiceEdit";
import styles from "./QuickPos.module.css";

type Props={items:StoreItemRegistry;transactions:StoreTransactionList;invoices:InvoiceList;reps:RepresentativeStore;onChange:(tx:StoreTransactionList,inv:InvoiceList,cash:CashEntryList)=>void};
const keys=["starnet_store_transactions_v1","starnet_store_invoices_v1","starnet_cash_entries_v1"];
const money=(n:number,c:string)=>formatAmount(n)+" "+c;
export function QuickPos({items,transactions,invoices,reps,onChange}:Props){
 const [book,setBook]=useState<WarehouseBook>({});
 const [active,setActive]=useState(MAIN_WAREHOUSE);
 const [lines,setLines]=useState<PosLine[]>([]);
 const [currency,setCurrency]=useState("");
 const [rate,setRate]=useState("");
 const [msg,setMsg]=useState("");
 const [error,setError]=useState(false);
 const [manage,setManage]=useState(false);
 const [editId,setEditId]=useState("");
 const [name,setName]=useState("");
 const [rep,setRep]=useState("");
 const [defaultRate,setDefaultRate]=useState("0");
 const [commissionMode,setCommissionMode]=useState<"auto"|"fixed">("auto");
 const [transferItem,setTransferItem]=useState("");
 const [transferTo,setTransferTo]=useState("");
 const [transferQty,setTransferQty]=useState("1");
 const [history,setHistory]=useState(false);
 const saving=useRef(false);
 const [busy,setBusy]=useState(false);
 const moving=useRef(false);
 useEffect(()=>{setBook(loadWarehouses());},[]);
 const warehouses=warehouseList(book);
 const warehouse=warehouses.find(w=>w.id===active)??warehouses[0]!;
 const products=Object.values(items).filter(item=>!isStarlinkItem(item));
 const displayed=products.filter(item=>active===MAIN_WAREHOUSE||computeWarehouseStock(transactions,item.id,active)>0||lines.some(l=>l.itemId===item.id));
 const summary=posSummary(invoices,active,posToday());
 const total=lines.reduce((s,l)=>s+l.quantity*l.unitPrice,0);
 const tell=(m:string,bad=false)=>{setMsg(m);setError(bad);};
 function clear(){setLines([]);setCurrency("");setRate("");}
 function changeWarehouse(id:string){setActive(id);clear();setTransferItem("");setTransferTo("");setMsg("");}
 function selectItem(id:string){
  if(busy)return;
  saving.current=false;
  const item=items[id]; if(!item)return;
  const stock=computeWarehouseStock(transactions,id,active), previous=lines.find(l=>l.itemId===id);
  if(stock<=0||stock<=(previous?.quantity??0))return tell("الكمية غير متوفرة",true);
  const code=item.defaultSaleCurrencyCode||item.defaultPurchaseCurrencyCode;
  if(!code)return tell("حدد عملة البيع من إعدادات المادة أولًا",true);
  if(currency&&currency!==code)return tell("سجل كل عملة في فاتورة مستقلة",true);
  const price=previous?.unitPrice??item.defaultSalePrice??0;
  setCurrency(code);setLines(old=>previous?old.map(l=>l.itemId===id?{...l,quantity:l.quantity+1}:l):[...old,{itemId:id,quantity:1,unitPrice:price}]);tell("");
 }
 async function saveSale(){
  if(saving.current||!lines.length)return;
  saving.current=true;setBusy(true);
  let completed=false;
  try{
   const freshBook=loadWarehouses(),w=warehouseList(freshBook).find(w=>w.id===active);
   if(!w)return tell("المخزن غير موجود",true);
   const latestRates=Object.fromEntries(Object.values(loadCurrencyStore()).map(c=>[c.code,c.rateFromUsd]));
   const inv=loadInvoices(),txn=loadStoreTransactions(),cash=loadCashEntries();
   const result=preparePosSale({warehouse:w,lines,currencyCode:currency,date:posToday(),commissionPercent:rate===""?warehouseCommission(w,loadRepresentativeStore()):Number(rate)},loadStoreItems(),inv,txn,cash,loadRepresentativeStore(),latestRates);
   if(!result.ok)return tell(result.message,true);
   const saved=saveTogether(keys,()=>{saveStoreTransactions(result.transactions);saveInvoices(result.invoices);saveCashEntries(result.cash);});
   if(!saved.ok)return tell(saved.message,true);
   completed=true;clear();onChange(result.transactions,result.invoices,result.cash);
   if(await moneyWritesConfirmed()) tell("تم تسجيل البيع · "+money(invoiceTotal(result.invoice),currency));
   else tell("تعذر تأكيد الحفظ على الهاتف. راجع سجل البيع ولا تكرر العملية.",true);
  }finally{setBusy(false);if(!completed)saving.current=false;}
 }
 function editWarehouse(id:string){const w=book[id];setEditId(w?.id??"");setName(w?.name??"");setRep(w?.repId??"");setDefaultRate(String(w?.commissionPercent??0));setCommissionMode(w?.commissionMode??"auto");setManage(true);}
 function saveWarehouse(){
  const fresh=loadWarehouses();const id=editId||(typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():"warehouse-"+Date.now());
  const next=makeWarehouse(fresh,{id,name,repId:rep||undefined,commissionPercent:Number(defaultRate),commissionMode},loadRepresentativeStore());
  if(!next)return tell("راجع الاسم والمندوب والنسبة (0–100)",true);
  try{saveWarehouses(next);setBook(next);setName("");setEditId("");changeWarehouse(id);setManage(false);tell("تم حفظ المخزن");}catch{tell("تعذر حفظ المخزن",true);}
 }
 async function transfer(){
  if(moving.current)return;
  moving.current=true;
  try{
  const fresh=loadWarehouses();const all=warehouseList(fresh);const item=loadStoreItems()[transferItem];
  if(!item||isStarlinkItem(item)||!all.some(w=>w.id===active)||!all.some(w=>w.id===transferTo))return tell("حدد مادة ومخزنًا صحيحين",true);
  const result=recordWarehouseTransfer(loadStoreTransactions(),{itemId:transferItem,from:active,to:transferTo,quantity:Number(transferQty),date:posToday()});
  if(!result.ok)return tell(result.message,true);
  const saved=saveTogether([keys[0]!],()=>saveStoreTransactions(result.transactions));
  if(!saved.ok)return tell(saved.message,true);
  onChange(result.transactions,loadInvoices(),loadCashEntries());setTransferQty("1");setTransferItem("");
  if(await moneyWritesConfirmed())tell("تم نقل الكمية دون أي قيد مالي");else tell("تعذر تأكيد الحفظ؛ راجع المخزون قبل التكرار",true);
  }finally{moving.current=false;}
 }
 function cancel(id:string){
  const inv=loadInvoices(),current=inv.find(i=>i.id===id && i.pos);if(!current)return;
  if(current.representativeId && loadRepSettlements().some(s=>s.representativeId===current.representativeId&&s.date>=current.date))return tell("توجد تسويات للمندوب بعد البيع؛ راجع الحساب قبل الإلغاء",true);
  if(!window.confirm("هل تريد إلغاء البيع وإرجاع الكمية وعكس الرصيد؟"))return;
  const next=inv.filter(i=>i.id!==id),tx=loadStoreTransactions().filter(t=>t.invoiceId!==id),cash=syncInvoiceCash(loadCashEntries(),undefined,id);
  const saved=saveTogether(keys,()=>{saveStoreTransactions(tx);saveInvoices(next);saveCashEntries(cash);});
  if(!saved.ok)return tell(saved.message,true);
  onChange(tx,next,cash);tell("تم إلغاء البيع وإرجاع الكمية");
 }
 return <section className={styles.pos} dir="rtl">
  <header className={styles.header}><div><h2>STAR NET POS</h2><small>البيع السريع</small></div><button type="button" onClick={()=>editWarehouse("")}>+ مخزن</button></header>
  <div className={styles.warehouse}><label htmlFor="pos-warehouse">المخزن</label><select id="pos-warehouse" value={active} onChange={e=>changeWarehouse(e.target.value)}>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}{w.repId?" · "+(reps[w.repId]?.name??"مندوب غير متوفر"):""}</option>)}</select>{active!==MAIN_WAREHOUSE&&<button type="button" onClick={()=>editWarehouse(active)}>تعديل</button>}</div>
  {manage&&<div className={styles.panel}>
   <label>اسم المخزن<input value={name} onChange={e=>setName(e.target.value)}/></label>
   <label>المندوب<select value={rep} onChange={e=>{setRep(e.target.value);setDefaultRate(String(reps[e.target.value]?.commissionPercent??0));}}><option value="">بدون مندوب</option>{Object.values(reps).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
   {rep&&<><label>طريقة النسبة<select value={commissionMode} onChange={e=>setCommissionMode(e.target.value as "auto"|"fixed")}><option value="auto">تلقائيًا من نسبة المندوب المسجلة</option><option value="fixed">نسبة ثابتة للمخزن</option></select></label>{commissionMode==="fixed"&&<label>النسبة الثابتة من الربح %<input type="number" min="0" max="100" value={defaultRate} onChange={e=>setDefaultRate(e.target.value)}/></label>}</>}
   <div className={styles.actions}><button type="button" onClick={saveWarehouse}>حفظ المخزن</button><button type="button" onClick={()=>setManage(false)}>إلغاء</button></div>
  </div>}
  <div className={styles.summary}>{Object.keys(summary).length?Object.entries(summary).map(([c,v])=><div key={c}><small>مبيعات اليوم</small><strong dir="ltr">{money(v.sales,c)}</strong><small>ربحك بعد نصيب المندوب</small><strong dir="ltr">{money(v.profit,c)}</strong>{warehouse.repId&&<small>حصة المندوب: {money(v.commission,c)}</small>}</div>):<div><small>مبيعات اليوم</small><strong>0</strong></div>}</div>
  <div className={styles.grid}>{displayed.map(item=>{const stock=computeWarehouseStock(transactions,item.id,active);const line=lines.find(l=>l.itemId===item.id);return <div key={item.id} className={styles.product}>
    <button className={styles.tile} type="button" disabled={busy||stock<=0} onClick={()=>selectItem(item.id)}>
     {item.imageDataUrl?<img src={item.imageDataUrl} alt=""/>:<span className={styles.placeholder}>📦</span>}
     <strong>{item.name}</strong><small>متاح: {formatAmount(stock)}</small><b dir="ltr">{item.defaultSalePrice?money(item.defaultSalePrice,item.defaultSaleCurrencyCode??""):"حدد السعر"}</b>
    </button>
    {line&&<div className={styles.quantity}><button type="button" aria-label={"إنقاص "+item.name} onClick={()=>setLines(old=>{const next=old.flatMap(l=>l.itemId!==item.id?[l]:l.quantity>1?[{...l,quantity:l.quantity-1}]:[]);if(!next.length)setCurrency("");return next;})}>−</button><b>{line.quantity}</b><button type="button" aria-label={"زيادة "+item.name} disabled={line.quantity>=stock} onClick={()=>selectItem(item.id)}>+</button></div>}
   </div>})}</div>
  {!displayed.length&&<p>{products.length?"لا توجد كمية في هذا المخزن. انقل الكمية إليه من مخزن آخر.":"لا توجد مواد إكسسوارات مسجلة. بيع الأجهزة يبقى من الفواتير الحالية."}</p>}
  {lines.length>0&&<div className={styles.checkout}>
   <div className={styles.total}><span>إجمالي البيع</span><strong dir="ltr">{money(total,currency)}</strong></div>
   <button className={styles.pay} type="button" disabled={busy||total<=0||lines.some(l=>l.unitPrice<=0)} onClick={saveSale}>{busy?"جاري الحفظ…":warehouse.repId?"تسجيل البيع لدى المندوب":"تسجيل البيع نقدًا"}</button>
   <details><summary>تعديل السعر أو النسبة</summary>{lines.map(l=><label key={l.itemId}>{items[l.itemId]?.name}<input type="number" min="0" value={l.unitPrice||""} onChange={e=>setLines(old=>old.map(x=>x.itemId===l.itemId?{...x,unitPrice:Number(e.target.value)}:x))}/></label>)}
   {warehouse.repId&&<label>نسبة هذه البيعة من الربح %<input type="number" min="0" max="100" value={rate} placeholder={String(warehouseCommission(warehouse,reps))} onChange={e=>setRate(e.target.value)}/></label>}
   <button type="button" onClick={clear}>مسح البيع</button></details>
  </div>}
  {msg&&<p role="status" className={error?styles.error:styles.success}>{msg}</p>}
  {warehouses.length>1&&<details className={styles.panel}><summary>نقل كمية إلى مخزن آخر</summary><label>المادة<select value={transferItem} onChange={e=>setTransferItem(e.target.value)}><option value="">اختر المادة</option>{products.map(i=><option value={i.id} key={i.id}>{i.name} ({computeWarehouseStock(transactions,i.id,active)})</option>)}</select></label><label>إلى<select value={transferTo} onChange={e=>setTransferTo(e.target.value)}><option value="">اختر المخزن</option>{warehouses.filter(w=>w.id!==active).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label>الكمية<input type="number" min="1" value={transferQty} onChange={e=>setTransferQty(e.target.value)}/></label><button type="button" onClick={transfer}>نقل الكمية</button></details>}
  <button type="button" className={styles.history} onClick={()=>setHistory(v=>!v)}>{history?"إخفاء":"عرض"} مبيعات المخزن</button>
  {history&&<div className={styles.panel}>{invoices.filter(i=>i.pos?.warehouseId===active).slice().reverse().map(i=><div key={i.id} className={styles.sale}><span>{i.date} · {i.lines.map(l=>items[l.itemId]?.name??"مادة").join("، ")}<br/><b dir="ltr">{money(invoiceTotal(i),i.currencyCode)}</b>{i.representativeId&&<small> · حصة المندوب {money(invoiceRepCommission(i)??0,i.currencyCode)}</small>}</span><button type="button" onClick={()=>cancel(i.id)}>إلغاء</button></div>)}</div>}
 </section>
}
