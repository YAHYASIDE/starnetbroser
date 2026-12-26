"use client";
import {useEffect,useRef,useState} from "react";
import {formatAmount} from "@/lib/formatAmount";
import {loadStoreItems,loadStoreTransactions,saveStoreTransactions,computeWarehouseStock,recordWarehouseTransfer,MAIN_WAREHOUSE,type StoreItemRegistry,type StoreTransactionList} from "@/lib/storeStore";
import {loadInvoices,saveInvoices,invoiceTotal,invoiceRepCommission,type InvoiceList, type Invoice} from "@/lib/invoiceStore";
import {loadCashEntries,saveCashEntries,type CashEntryList} from "@/lib/cashStore";
import {loadRepresentativeStore,loadRepSettlements,type RepresentativeStore} from "@/lib/repStore";
import {loadCurrencyStore} from "@/lib/currencyStore";
import {moneyWritesConfirmed} from "@/lib/bigStorage";
import {saveTogether} from "@/lib/saveTogether";
import {isStarlinkItem,resizeUnits,unsoldDeviceUnits} from "@/lib/saleDevices";
import {loadWarehouses,saveWarehouses,warehouseList,makeWarehouse,preparePosSale,preparePosPurchase,posSummary,posToday,warehouseCommission,type WarehouseBook,type PosLine} from "@/lib/quickPos";
import {syncInvoiceCash} from "@/lib/invoiceEdit";
import {loadClientStore,listClients,type ClientStore} from "@/lib/clientStore";
import {loadSupplierStore,listSuppliers,type SupplierStore} from "@/lib/supplierStore";
import {isDemoMode} from "@/lib/settingsStore";
import {loadDemoAccounts} from "@/lib/demoAccountStore";
import {commitInvoiceWithDevices} from "@/lib/saleDevicesStore";
import {PdfButton} from "./PdfButton";
import {buildInvoicePdf} from "@/lib/storeInvoicePdf";
import styles from "./QuickPos.module.css";

type Props={items:StoreItemRegistry;transactions:StoreTransactionList;invoices:InvoiceList;reps:RepresentativeStore;clients?:ClientStore;suppliers?:SupplierStore;onChange:(tx:StoreTransactionList,inv:InvoiceList,cash:CashEntryList)=>void};
const keys=["starnet_store_transactions_v1","starnet_store_invoices_v1","starnet_cash_entries_v1"];
const money=(n:number,c:string)=>formatAmount(n)+" "+c;
export function QuickPos({items,transactions,invoices,reps,clients,suppliers,onChange}:Props){
 const [kind,setKind]=useState<"sale"|"purchase">("sale");
 const [party,setParty]=useState("");
 const [paid,setPaid]=useState("");
 const [receipt,setReceipt]=useState<Invoice|null>(null);
 const clientBook=clients??loadClientStore(),supplierBook=suppliers??loadSupplierStore();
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
 const products=Object.values(items);
 const displayed=products.filter(item=>active===MAIN_WAREHOUSE||(!isStarlinkItem(item)&&(kind==="purchase"||computeWarehouseStock(transactions,item.id,active)>0||lines.some(l=>l.itemId===item.id))));
 const summary=posSummary(invoices,active,posToday());
 const total=lines.reduce((s,l)=>s+l.quantity*l.unitPrice,0);
 const tell=(m:string,bad=false)=>{setMsg(m);setError(bad);};
 function clear(){setLines([]);setCurrency("");setRate("");setPaid("");}
 function switchKind(k:"sale"|"purchase"){if(busy)return;clear();setKind(k);setParty("");setMsg("");setReceipt(null);}
 function changeWarehouse(id:string){setActive(id);clear();setTransferItem("");setTransferTo("");setMsg("");}
 function selectItem(id:string){
  if(busy)return;
  saving.current=false;
  const item=items[id]; if(!item)return;
  const stock=computeWarehouseStock(transactions,id,active), previous=lines.find(l=>l.itemId===id);
  if(kind==="sale"&&(stock<=0||stock<=(previous?.quantity??0)))return tell("الكمية غير متوفرة",true);
  const code=kind==="purchase"?item.defaultPurchaseCurrencyCode:item.defaultSaleCurrencyCode;
  if(!code)return tell("حدد عملة البيع من إعدادات المادة أولًا",true);
  if(currency&&currency!==code)return tell("سجل كل عملة في فاتورة مستقلة",true);
  const price=previous?.unitPrice??(kind==="purchase"?item.defaultPurchasePrice:item.defaultSalePrice)??0;
  const qty=(previous?.quantity??0)+1;
  if(isStarlinkItem(item)&&qty>200)return tell("الحد الأقصى 200 جهاز لكل مادة",true);
  const units=isStarlinkItem(item)?resizeUnits(previous?.units,qty,()=>crypto.randomUUID?.()??"unit-"+Date.now()+"-"+Math.random()):undefined;
  setCurrency(code);setLines(old=>[...old.filter(l=>l.itemId!==id),{itemId:id,quantity:qty,unitPrice:price,units}]);tell("");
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
   const clientId=kind==="sale"&&party?party:undefined,supplierId=kind==="purchase"&&party?party:undefined;
   if((clientId&&!loadClientStore()[clientId])||(supplierId&&!loadSupplierStore()[supplierId]))return tell("أعد اختيار الزبون أو المورد",true);
   const input={warehouse:w,lines,currencyCode:currency,date:posToday(),commissionPercent:rate===""?warehouseCommission(w,loadRepresentativeStore()):Number(rate),clientId,supplierId,paidAmount:paid===""?undefined:Number(paid)};
   if(lines.some(l=>l.units?.length)&&!isDemoMode())return tell("تسجيل الأجهزة من هذا المسار متاح فقط في التخزين المحلي المعتمد",true);
   const accounts=loadDemoAccounts([]);
   const result=kind==="purchase"?preparePosPurchase(input,loadStoreItems(),inv,txn,cash,accounts):preparePosSale(input,loadStoreItems(),inv,txn,cash,loadRepresentativeStore(),latestRates,accounts);
   if(!result.ok)return tell(result.message,true);
   const saved=kind==="sale"&&lines.some(l=>l.units?.length)?commitInvoiceWithDevices(result,result.invoice,result.invoice.id):saveTogether(keys,()=>{saveStoreTransactions(result.transactions);saveInvoices(result.invoices);saveCashEntries(result.cash);});
   if(!saved.ok)return tell(saved.message,true);
   completed=true;setReceipt(result.invoice);clear();onChange(result.transactions,result.invoices,result.cash);
   if(await moneyWritesConfirmed()) tell((kind==="sale"?"تم تسجيل البيع":"تم تسجيل الشراء")+" · "+money(invoiceTotal(result.invoice),currency));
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
  const inv=loadInvoices(),current=inv.find(i=>i.id===id && i.pos&&i.kind==="sale");if(!current)return;
  if(current.lines.some(l=>l.units?.length)&&(!isDemoMode()||loadDemoAccounts([]).some(a=>a.storeInvoiceId===current.id&&!a.deletedAt&&!a.pendingActivation)))return tell("يوجد جهاز مفعّل مرتبط بالفاتورة؛ لا يمكن إلغاؤها سريعًا",true);
  if(current.representativeId && loadRepSettlements().some(s=>s.representativeId===current.representativeId&&s.date>=current.date))return tell("توجد تسويات للمندوب بعد البيع؛ راجع الحساب قبل الإلغاء",true);
  if(!window.confirm("هل تريد إلغاء البيع وإرجاع الكمية وعكس الرصيد؟"))return;
  const next=inv.filter(i=>i.id!==id),tx=loadStoreTransactions().filter(t=>t.invoiceId!==id),cash=syncInvoiceCash(loadCashEntries(),undefined,id);
  const saved=current.lines.some(l=>l.units?.length)?commitInvoiceWithDevices({transactions:tx,invoices:next,cash},undefined,id):saveTogether(keys,()=>{saveStoreTransactions(tx);saveInvoices(next);saveCashEntries(cash);});
  if(!saved.ok)return tell(saved.message,true);
  onChange(tx,next,cash);if(receipt?.id===id)setReceipt(null);tell("تم إلغاء البيع وإرجاع الكمية");
 }
 return <section className={styles.pos} dir="rtl">
  <header className={styles.header}><div><h2>STAR NET POS</h2><small>البيع السريع</small></div><button type="button" onClick={()=>editWarehouse("")}>+ مخزن</button></header>
  <div className={styles.actions}><button type="button" aria-pressed={kind==="sale"} onClick={()=>switchKind("sale")}>بيع</button><button type="button" aria-pressed={kind==="purchase"} onClick={()=>switchKind("purchase")}>شراء</button></div>
  <div className={styles.warehouse}><label htmlFor="pos-warehouse">المخزن</label><select id="pos-warehouse" value={active} onChange={e=>changeWarehouse(e.target.value)}>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}{w.repId?" · "+(reps[w.repId]?.name??"مندوب غير متوفر"):""}</option>)}</select>{active!==MAIN_WAREHOUSE&&<button type="button" onClick={()=>editWarehouse(active)}>تعديل</button>}</div>
  {manage&&<div className={styles.panel}>
   <label>اسم المخزن<input value={name} onChange={e=>setName(e.target.value)}/></label>
   <label>المندوب<select value={rep} onChange={e=>{setRep(e.target.value);setDefaultRate(String(reps[e.target.value]?.commissionPercent??0));}}><option value="">بدون مندوب</option>{Object.values(reps).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
   {rep&&<><label>طريقة النسبة<select value={commissionMode} onChange={e=>setCommissionMode(e.target.value as "auto"|"fixed")}><option value="auto">تلقائيًا من نسبة المندوب المسجلة</option><option value="fixed">نسبة ثابتة للمخزن</option></select></label>{commissionMode==="fixed"&&<label>النسبة الثابتة من الربح %<input type="number" min="0" max="100" value={defaultRate} onChange={e=>setDefaultRate(e.target.value)}/></label>}</>}
   <div className={styles.actions}><button type="button" onClick={saveWarehouse}>حفظ المخزن</button><button type="button" onClick={()=>setManage(false)}>إلغاء</button></div>
  </div>}
  <label className={styles.party}>{kind==="sale"?"الزبون":"المورد"}<select value={party} onChange={e=>setParty(e.target.value)}><option value="">{kind==="sale"?"بيع نقدي بدون اسم":"اختر المورد (اختياري للنقد)"}</option>{(kind==="sale"?listClients(clientBook):listSuppliers(supplierBook)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  <div className={styles.summary}>{Object.keys(summary).length?Object.entries(summary).map(([c,v])=><div key={c}><small>مبيعات اليوم</small><strong dir="ltr">{money(v.sales,c)}</strong><small>ربحك بعد نصيب المندوب</small><strong dir="ltr">{money(v.profit,c)}</strong>{warehouse.repId&&<small>حصة المندوب: {money(v.commission,c)}</small>}</div>):<div><small>مبيعات اليوم</small><strong>0</strong></div>}</div>
  <div className={styles.grid}>{displayed.map(item=>{const stock=computeWarehouseStock(transactions,item.id,active);const line=lines.find(l=>l.itemId===item.id);return <div key={item.id} className={styles.product}>
    <button className={styles.tile} type="button" disabled={busy||(kind==="sale"&&stock<=0)} onClick={()=>selectItem(item.id)}>
     {item.imageDataUrl?<img src={item.imageDataUrl} alt=""/>:<span className={styles.placeholder}>📦</span>}
     <strong>{item.name}</strong><small>متاح: {formatAmount(stock)}</small><b dir="ltr">{(kind==="sale"?item.defaultSalePrice:item.defaultPurchasePrice)?money((kind==="sale"?item.defaultSalePrice:item.defaultPurchasePrice)!,(kind==="sale"?item.defaultSaleCurrencyCode:item.defaultPurchaseCurrencyCode)??""):"حدد السعر"}</b>
    </button>
    {line&&<div className={styles.quantity}><button type="button" aria-label={"إنقاص "+item.name} onClick={()=>setLines(old=>{const next=old.flatMap(l=>l.itemId!==item.id?[l]:l.quantity>1?[{...l,quantity:l.quantity-1,units:l.units?.slice(0,-1)}]:[]);if(!next.length)setCurrency("");return next;})}>−</button><b>{line.quantity}</b><button type="button" aria-label={"زيادة "+item.name} disabled={kind==="sale"&&line.quantity>=stock} onClick={()=>selectItem(item.id)}>+</button></div>}
   </div>})}</div>
  {!displayed.length&&<p>{products.length?"لا توجد كمية في هذا المخزن. انقل الكمية إليه من مخزن آخر.":"لا توجد مواد مسجلة."}</p>}
  {lines.length>0&&<div className={styles.checkout}>
   {lines.filter(l=>l.units?.length).map(l=><div key={l.itemId} className={styles.panel}><strong>{items[l.itemId]?.name} · أرقام الأجهزة</strong>{l.units!.map((u,index)=><div key={u.id}><label>KIT {index+1}<input dir="ltr" value={u.kit??""} placeholder="KIT…" onChange={e=>setLines(old=>old.map(x=>x.itemId!==l.itemId?x:{...x,units:x.units?.map(y=>y.id===u.id?{...y,kit:e.target.value}:y)}))}/></label><label>SN {index+1}<input dir="ltr" value={u.serial??""} placeholder="Serial number" onChange={e=>setLines(old=>old.map(x=>x.itemId!==l.itemId?x:{...x,units:x.units?.map(y=>y.id===u.id?{...y,serial:e.target.value}:y)}))}/></label>{kind==="sale"&&unsoldDeviceUnits(invoices).filter(v=>v.itemId===l.itemId&&(v.unit.kit||v.unit.serial)).slice(0,8).map(v=><button key={v.unit.id} type="button" onClick={()=>setLines(old=>old.map(x=>x.itemId!==l.itemId?x:{...x,units:x.units?.map(y=>y.id===u.id?{...y,kit:v.unit.kit,serial:v.unit.serial}:y)}))}>{v.unit.kit||v.unit.serial}</button>)}</div>)}</div>)}
   <div className={styles.total}><span>{kind==="sale"?"إجمالي البيع":"إجمالي الشراء"}</span><strong dir="ltr">{money(total,currency)}</strong></div>
   <button className={styles.pay} type="button" disabled={busy||total<=0||lines.some(l=>l.unitPrice<=0)} onClick={saveSale}>{busy?"جاري الحفظ…":kind==="purchase"?"تسجيل الشراء":warehouse.repId?"تسجيل البيع لدى المندوب":"تسجيل البيع نقدًا"}</button>
   <details><summary>تعديل السعر {kind==="sale"?"أو النسبة":"أو المدفوع"}</summary>{lines.map(l=><label key={l.itemId}>{items[l.itemId]?.name}<input type="number" min="0" value={l.unitPrice||""} onChange={e=>setLines(old=>old.map(x=>x.itemId===l.itemId?{...x,unitPrice:Number(e.target.value)}:x))}/></label>)}
   {kind==="purchase"&&<label>المدفوع للمورد (فارغ = كامل)<input type="number" min="0" max={total} value={paid} onChange={e=>setPaid(e.target.value)} placeholder={String(total)}/></label>}
   {kind==="sale"&&warehouse.repId&&<label>نسبة هذه البيعة من الربح %<input type="number" min="0" max="100" value={rate} placeholder={String(warehouseCommission(warehouse,reps))} onChange={e=>setRate(e.target.value)}/></label>}
   <button type="button" onClick={clear}>مسح البيع</button></details>
  </div>}
  {receipt&&<div className={styles.panel}><strong>فاتورة {receipt.kind==="sale"?"بيع":"شراء"} · {money(invoiceTotal(receipt),receipt.currencyCode)}</strong><small>{receipt.clientId?clientBook[receipt.clientId]?.name:receipt.supplierId?supplierBook[receipt.supplierId]?.name:"بدون اسم"}</small><PdfButton label="تحميل / مشاركة الفاتورة PDF" build={()=>buildInvoicePdf(receipt,items,receipt.clientId?clientBook[receipt.clientId]?.name:receipt.supplierId?supplierBook[receipt.supplierId]?.name:undefined,receipt.clientId?clientBook[receipt.clientId]?.phone:receipt.supplierId?supplierBook[receipt.supplierId]?.phone:undefined,receipt.representativeId?reps[receipt.representativeId]?.name:undefined)}/></div>}
  {msg&&<p role="status" className={error?styles.error:styles.success}>{msg}</p>}
  {warehouses.length>1&&<details className={styles.panel}><summary>نقل كمية إلى مخزن آخر</summary><label>المادة<select value={transferItem} onChange={e=>setTransferItem(e.target.value)}><option value="">اختر المادة</option>{products.filter(i=>!isStarlinkItem(i)).map(i=><option value={i.id} key={i.id}>{i.name} ({computeWarehouseStock(transactions,i.id,active)})</option>)}</select></label><label>إلى<select value={transferTo} onChange={e=>setTransferTo(e.target.value)}><option value="">اختر المخزن</option>{warehouses.filter(w=>w.id!==active).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label>الكمية<input type="number" min="1" value={transferQty} onChange={e=>setTransferQty(e.target.value)}/></label><button type="button" onClick={transfer}>نقل الكمية</button></details>}
  <button type="button" className={styles.history} onClick={()=>setHistory(v=>!v)}>{history?"إخفاء":"عرض"} فواتير المخزن</button>
  {history&&<div className={styles.panel}>{invoices.filter(i=>i.pos?.warehouseId===active).slice().reverse().map(i=><div key={i.id} className={styles.sale}><span>{i.kind==="purchase"?"شراء":"بيع"} · {i.date} · {i.lines.map(l=>items[l.itemId]?.name??"مادة").join("، ")}<br/><b dir="ltr">{money(invoiceTotal(i),i.currencyCode)}</b>{i.representativeId&&<small> · حصة المندوب {money(invoiceRepCommission(i)??0,i.currencyCode)}</small>}</span><PdfButton label="PDF" build={()=>buildInvoicePdf(i,items,i.clientId?clientBook[i.clientId]?.name:i.supplierId?supplierBook[i.supplierId]?.name:undefined,undefined,i.representativeId?reps[i.representativeId]?.name:undefined)}/>{i.kind==="sale"&&<button type="button" onClick={()=>cancel(i.id)}>إلغاء</button>}</div>)}</div>}
 </section>
}
