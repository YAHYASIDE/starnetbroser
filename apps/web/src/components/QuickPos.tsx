"use client";
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {formatAmount} from "@/lib/formatAmount";
import {loadStoreItems,loadStoreTransactions,saveStoreTransactions,computeWarehouseStock,isLowStock,recordWarehouseTransfer,MAIN_WAREHOUSE,type StoreItemRegistry,type StoreTransactionList} from "@/lib/storeStore";
import {loadInvoices,saveInvoices,invoiceTotal,invoiceBalanceDue,listInvoices,computeClientStoreBalance,computeSupplierStoreBalance,invoiceRepCommission,type InvoiceList, type Invoice} from "@/lib/invoiceStore";
import {loadCashEntries,saveCashEntries,computeCashBalanceByCurrency,type CashEntryList} from "@/lib/cashStore";
import {loadRepresentativeStore,loadRepSettlements,computeRepCashHeldByCurrency,computeRepCommissionOwedByCurrency,type RepresentativeStore} from "@/lib/repStore";
import {loadCurrencyStore} from "@/lib/currencyStore";
import {moneyWritesConfirmed} from "@/lib/bigStorage";
import {saveTogether} from "@/lib/saveTogether";
import {isStarlinkItem,resizeUnits,unsoldDeviceUnits} from "@/lib/saleDevices";
import {loadWarehouses,saveWarehouses,warehouseList,makeWarehouse,preparePosSale,preparePosPurchase,preparePosCancellation,posItemPrice,posSummary,posToday,warehouseCommission,type WarehouseBook,type PosLine} from "@/lib/quickPos";
import {loadPartyAdjustments} from "@/lib/partyBalanceStore";
import {confirmClosedMonthChange} from "@/lib/monthClosing";
import {loadClientStore,listClients,type ClientStore,type CreateClientInput,type Client} from "@/lib/clientStore";
import {loadSupplierStore,listSuppliers,type SupplierStore,type CreateSupplierInput,type Supplier} from "@/lib/supplierStore";
import {isDemoMode,getDefaultInvoiceCurrency} from "@/lib/settingsStore";
import {loadDemoAccounts} from "@/lib/demoAccountStore";
import {commitInvoiceWithDevices} from "@/lib/saleDevicesStore";
import {PdfButton} from "./PdfButton";
import {buildInvoicePdf} from "@/lib/storeInvoicePdf";
import styles from "./QuickPos.module.css";

type Props={items:StoreItemRegistry;transactions:StoreTransactionList;invoices:InvoiceList;reps:RepresentativeStore;clients?:ClientStore;suppliers?:SupplierStore;cashEntries?:CashEntryList;cashControl?:ReactNode;reportsControl?:ReactNode;onManage?:()=>void;onCreateClient?:(input:CreateClientInput)=>Client;onCreateSupplier?:(input:CreateSupplierInput)=>Supplier;onChange:(tx:StoreTransactionList,inv:InvoiceList,cash:CashEntryList)=>void};
const keys=["starnet_store_transactions_v1","starnet_store_invoices_v1","starnet_cash_entries_v1"];
const money=(n:number,c:string)=>formatAmount(n)+" "+c;
export function QuickPos({items,transactions,invoices,reps,clients,suppliers,cashEntries,cashControl,reportsControl,onManage,onCreateClient,onCreateSupplier,onChange}:Props){
 const [tab,setTab]=useState<"register"|"stock"|"history"|"accounts"|"reps">("register");
 const [query,setQuery]=useState("");
 const [partySearch,setPartySearch]=useState("");
 const [partyOpen,setPartyOpen]=useState(false);
 const [addingParty,setAddingParty]=useState(false);
 const [newPartyName,setNewPartyName]=useState("");
 const [newPartyPhone,setNewPartyPhone]=useState("");
 const [payment,setPayment]=useState<"full"|"credit"|"partial">("full");
 const [discount,setDiscount]=useState("");
 const [historyFilter,setHistoryFilter]=useState<"all"|"sale"|"purchase">("all");
 const [historySearch,setHistorySearch]=useState("");
 const [accountQuery,setAccountQuery]=useState("");
 const [accountKind,setAccountKind]=useState<"clients"|"suppliers">("clients");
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
 const saving=useRef(false);
 const [busy,setBusy]=useState(false);
 const moving=useRef(false);
 useEffect(()=>{setBook(loadWarehouses());},[]);
 const warehouses=warehouseList(book);
 const warehouse=warehouses.find(w=>w.id===active)??warehouses[0]!;
 const products=Object.values(items);
 const displayed=products.filter(item=>(active===MAIN_WAREHOUSE||!isStarlinkItem(item))&&(!query.trim()||[item.name,item.code??""].some(v=>v.toLowerCase().includes(query.trim().toLowerCase()))));
 const clientsList=useMemo(()=>listClients(clientBook),[clientBook]), suppliersList=useMemo(()=>listSuppliers(supplierBook),[supplierBook]);
 const parties=kind==="sale"?clientsList:suppliersList;
 const filteredParties=[...parties.filter(p=>p.id===party),...parties.filter(p=>p.id!==party&&[p.name,p.phone??""].some(v=>v.toLowerCase().includes(partySearch.trim().toLowerCase()))).slice(0,99)];
 const adjustments=tab==="accounts"?loadPartyAdjustments():[],settlements=tab==="reps"?loadRepSettlements():[];
 const till=computeCashBalanceByCurrency(cashEntries??loadCashEntries());
 const selectedParty=kind==="sale"?clientBook[party]:supplierBook[party];
 const summary=posSummary(invoices,active,posToday());
 const subtotal=lines.reduce((s,l)=>s+l.quantity*l.unitPrice,0);
 const total=subtotal-(kind==="sale"?Number(discount||0):0);
 const paidNow=payment==="full"?total:payment==="credit"?0:Number(paid);
 const validPayment=Number.isFinite(paidNow)&&paidNow>=0&&paidNow<=total&&(payment!=="partial"||paidNow>0&&paidNow<total)&&(payment==="full"||!!party);
 const cartCount=lines.reduce((n,l)=>n+l.quantity,0);
 const tell=(m:string,bad=false)=>{setMsg(m);setError(bad);};
 function clear(){setLines([]);setCurrency("");setRate("");setPaid("");setDiscount("");setPayment("full");setParty("");setPartySearch("");setPartyOpen(false);setAddingParty(false);setNewPartyName("");setNewPartyPhone("");}
 function switchKind(k:"sale"|"purchase"){if(busy||kind===k)return;if(lines.length&&!window.confirm("تغيير نوع العملية سيمسح السلة الحالية. متابعة؟"))return;clear();setKind(k);setMsg("");setReceipt(null);}
 function goTab(next:typeof tab){if(busy)return;setTab(next);setMsg("");}
 function changeParty(id:string){setParty(id);setAddingParty(false);if(!id){setPayment("full");setPaid("");}}
 function createParty(){
    const n=newPartyName.trim(),phone=newPartyPhone.trim();
    if(!n||busy)return tell("اكتب الاسم أولًا",true);
    const existing=parties.find(p=>p.name.trim()===n&&(!phone||p.phone?.trim()===phone));
    if(existing){changeParty(existing.id);setPartyOpen(false);tell("تم اختيار الاسم المسجل مسبقًا");return;}
    try {
      const made=kind==="sale"?onCreateClient?.({name:n,phone:phone||undefined}):onCreateSupplier?.({name:n,phone:phone||undefined});
      if(!made)return;
      changeParty(made.id);setPartyOpen(false);setNewPartyName("");setNewPartyPhone("");tell("تم إضافة الاسم واختياره للفاتورة");
    }catch{tell("تعذر حفظ الاسم؛ لم تُسجل الفاتورة",true);}
 }
 function updateLine(id:string,patch:Partial<PosLine>){setLines(old=>old.map(l=>l.itemId===id?{...l,...patch}:l));}
 function setQuantity(l:PosLine,value:string){
    const q=Number(value);const serialized=isStarlinkItem(items[l.itemId]);
    if(!Number.isFinite(q)||q<=0)return;
    if(serialized&&(!Number.isInteger(q)||q>200))return tell("أدخل عدد أجهزة صحيحًا من 1 إلى 200",true);
    if(kind==="sale"&&q>computeWarehouseStock(transactions,l.itemId,active))return tell("الكمية المطلوبة أكبر من المخزون المتاح",true);
    const units=serialized?resizeUnits(l.units,q,()=>crypto.randomUUID?.()??"unit-"+Date.now()+"-"+Math.random()):undefined;
    updateLine(l.itemId,{quantity:q,units});tell("");
 }
 function removeOne(id:string){const next=lines.flatMap(l=>l.itemId!==id?[l]:l.quantity>1?[{...l,quantity:l.quantity-1,units:l.units?.slice(0,-1)}]:[]);if(!next.length)clear();else setLines(next);}
 function removeLine(id:string){if(lines.length===1)clear();else setLines(old=>old.filter(l=>l.itemId!==id));}
 function receiptName(i:Invoice){return i.clientId?clientBook[i.clientId]?.name:i.supplierId?supplierBook[i.supplierId]?.name:undefined;}
 function pdf(i:Invoice){return buildInvoicePdf(i,items,receiptName(i),i.clientId?clientBook[i.clientId]?.phone:i.supplierId?supplierBook[i.supplierId]?.phone:undefined,i.representativeId?reps[i.representativeId]?.name:undefined);}
 const balances=(v:Record<string,number>)=>Object.entries(v).filter(([,a])=>Math.abs(a)>0.000001).map(([c,a])=>money(a,c)).join(" · ")||"0";
 function changeWarehouse(id:string){if(busy||id===active)return;if(lines.length&&!window.confirm("تغيير المخزن سيمسح السلة الحالية. متابعة؟"))return;setActive(id);clear();setTransferItem("");setTransferTo("");setMsg("");}
 function selectItem(id:string){
  if(busy)return;
  saving.current=false;
  const item=items[id]; if(!item)return;
  const stock=computeWarehouseStock(transactions,id,active), previous=lines.find(l=>l.itemId===id);
  if(kind==="sale"&&(stock<=0||stock<=(previous?.quantity??0)))return tell("الكمية غير متوفرة",true);
  const saved=posItemPrice(item,transactions,kind);
  const code=saved.currency||currency||getDefaultInvoiceCurrency()||"USD";
  if(currency&&currency!==code)return tell("سجل كل عملة في فاتورة مستقلة",true);
  const price=previous?.unitPrice??saved.price;
  const qty=(previous?.quantity??0)+1;
  if(isStarlinkItem(item)&&qty>200)return tell("الحد الأقصى 200 جهاز لكل مادة",true);
  const units=isStarlinkItem(item)?resizeUnits(previous?.units,qty,()=>crypto.randomUUID?.()??"unit-"+Date.now()+"-"+Math.random()):undefined;
  setCurrency(code);setLines(old=>previous?old.map(l=>l.itemId===id?{itemId:id,quantity:qty,unitPrice:price,units}:l):[...old,{itemId:id,quantity:qty,unitPrice:price,units}]);setReceipt(null);tell(saved.source==="missing"?"أدخل سعر هذه العملية في السلة. لن نغيّر سعر المادة المسجل.":"");
 }
 async function saveSale(){
  if(saving.current||!lines.length||!validPayment)return;
  if(!confirmClosedMonthChange([posToday()]))return;
  saving.current=true;setBusy(true);
  let completed=false;
  try{
   const freshBook=loadWarehouses(),w=warehouseList(freshBook).find(w=>w.id===active);
   if(!w)return tell("المخزن غير موجود",true);
   const latestRates=Object.fromEntries(Object.values(loadCurrencyStore()).map(c=>[c.code,c.rateFromUsd]));
   const inv=loadInvoices(),txn=loadStoreTransactions(),cash=loadCashEntries();
   const clientId=kind==="sale"&&party?party:undefined,supplierId=kind==="purchase"&&party?party:undefined;
   if((clientId&&!loadClientStore()[clientId])||(supplierId&&!loadSupplierStore()[supplierId]))return tell("أعد اختيار الزبون أو المورد",true);
   const input={warehouse:w,lines,currencyCode:currency,date:posToday(),commissionPercent:rate===""?warehouseCommission(w,loadRepresentativeStore()):Number(rate),clientId,supplierId,paidAmount:paidNow,discount:kind==="sale"?Number(discount||0):0};
   if(lines.some(l=>l.units?.length)&&!isDemoMode())return tell("تسجيل الأجهزة من هذا المسار متاح فقط في التخزين المحلي المعتمد",true);
   if(kind==="sale"&&clientId&&paidNow<total){
    const customer=loadClientStore()[clientId];
    if(customer?.creditLimit&&((computeClientStoreBalance(inv,clientId,loadPartyAdjustments())[currency]??0)+total-paidNow)>customer.creditLimit&&!window.confirm("هذا البيع يتجاوز سقف دين الزبون. هل تريد المتابعة؟"))return;
   }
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
 function editWarehouse(id:string){if(busy)return;setTab("stock");const w=book[id];setEditId(w?.id??"");setName(w?.name??"");setRep(w?.repId??"");setDefaultRate(String(w?.commissionPercent??0));setCommissionMode(w?.commissionMode??"auto");setManage(true);}
 function saveWarehouse(){
  const fresh=loadWarehouses();const id=editId||(typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID():"warehouse-"+Date.now());
  const next=makeWarehouse(fresh,{id,name,repId:rep||undefined,commissionPercent:Number(defaultRate),commissionMode},loadRepresentativeStore());
  if(!next)return tell("راجع الاسم والمندوب والنسبة (0–100)",true);
  try{saveWarehouses(next);setBook(next);setName("");setEditId("");setManage(false);tell("تم حفظ المخزن");}catch{tell("تعذر حفظ المخزن",true);}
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
 async function cancel(id:string){
  if(busy||saving.current&&lines.length)return;
  const inv=loadInvoices(),current=inv.find(i=>i.id===id&&i.pos);if(!current)return;
  if(!confirmClosedMonthChange([current.date]))return;
  if(current.kind==="sale"&&current.lines.some(l=>l.units?.length)&&(!isDemoMode()||loadDemoAccounts([]).some(a=>a.storeInvoiceId===current.id&&!a.deletedAt&&!a.pendingActivation)))return tell("يوجد جهاز مفعّل مرتبط بالفاتورة؛ لا يمكن إلغاؤها سريعًا",true);
  const hasSettlement=Boolean(
    current.representativeId&&loadRepSettlements().some(s=>s.representativeId===current.representativeId&&s.currencyCode===current.currencyCode&&s.date>=current.date)||
    loadPartyAdjustments().some(a=>a.currencyCode===current.currencyCode&&a.date>=current.date&&((a.partyKind==="client"&&a.partyId===current.clientId)||(a.partyKind==="supplier"&&a.partyId===current.supplierId)))
  );
  const result=preparePosCancellation(inv,loadStoreTransactions(),loadCashEntries(),id,hasSettlement);
  if(!result.ok)return tell(result.message,true);
  if(!window.confirm("إلغاء الفاتورة وعكس المخزون والقيد المالي؟"))return;
  setBusy(true);
  try{
    const saved=current.kind==="sale"&&current.lines.some(l=>l.units?.length)?commitInvoiceWithDevices(result,undefined,id):saveTogether(keys,()=>{saveStoreTransactions(result.transactions);saveInvoices(result.invoices);saveCashEntries(result.cash);});
    if(!saved.ok)return tell(saved.message,true);
    onChange(result.transactions,result.invoices,result.cash);if(receipt?.id===id)setReceipt(null);
    tell(await moneyWritesConfirmed()?"تم إلغاء الفاتورة وعكس المخزون والحساب":"تعذر تأكيد الحفظ؛ راجع السجل قبل إعادة المحاولة",false);
  }finally{setBusy(false);}
 }
 const nav=[["register","نقطة البيع"],["stock","المخزون"],["history","الفواتير"],["accounts","الحسابات"],["reps","المندوبون"]] as const;
 const visibleInvoices=tab!=="history"?[]:listInvoices(invoices).filter(i=>(i.pos?.warehouseId??MAIN_WAREHOUSE)===active&&(historyFilter==="all"||i.kind===historyFilter)&&(!historySearch.trim()||[i.id,i.date,receiptName(i)??"",...i.lines.map(l=>items[l.itemId]?.name??"")].some(x=>x.toLowerCase().includes(historySearch.trim().toLowerCase()))));
 const activePartyIds=tab==="accounts"?new Set([...invoices.flatMap(i=>[i.clientId,i.supplierId]),...adjustments.map(a=>a.partyId)]):new Set();
 const accountParties=tab!=="accounts"?[]:(accountKind==="clients"?clientsList:suppliersList).filter(p=>[p.name,p.phone??""].some(x=>x.toLowerCase().includes(accountQuery.trim().toLowerCase()))).filter(p=>accountQuery.trim()||activePartyIds.has(p.id)).slice(0,50);
 return <section className={styles.pos} dir="rtl">
  <header className={styles.header}><div><h2>STAR NET POS</h2><small>المتجر</small></div><span className={styles.statusDot}>● {warehouse.name}</span></header>
  <nav className={styles.nav} aria-label="أقسام المتجر">{nav.map(([id,label])=><button type="button" key={id} aria-pressed={tab===id} onClick={()=>goTab(id)}>{label}{id==="register"&&cartCount>0?" · "+cartCount:""}</button>)}</nav>
  {(tab==="register"||tab==="stock"||tab==="history")&&<div className={styles.warehouse}><label htmlFor="pos-warehouse">المخزن</label><select id="pos-warehouse" value={active} disabled={busy} onChange={e=>changeWarehouse(e.target.value)}>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}{w.repId?" · "+(reps[w.repId]?.name??"مندوب غير متوفر"):""}</option>)}</select></div>}
  {msg&&<p role="status" className={error?styles.error:styles.success}>{msg}</p>}
  {tab==="register"&&<>
    <div className={styles.mode}><button type="button" aria-pressed={kind==="sale"} onClick={()=>switchKind("sale")}>بيع</button><button type="button" aria-pressed={kind==="purchase"} onClick={()=>switchKind("purchase")}>شراء</button></div>
    <div className={styles.registerLayout}>
      <div className={styles.catalog}>
        <div className={styles.sectionHead}><h3>المنتجات</h3><span>{displayed.length} مادة</span></div>
        {products.length>6&&<input aria-label="بحث عن منتج" placeholder="بحث عن منتج أو رمز" value={query} onChange={e=>setQuery(e.target.value)}/>}
        <div className={styles.grid}>{displayed.map(item=>{
          const stock=computeWarehouseStock(transactions,item.id,active), line=lines.find(l=>l.itemId===item.id),p=posItemPrice(item,transactions,kind);
          return <button className={styles.tile} key={item.id} type="button" disabled={busy||(kind==="sale"&&(stock<=0||(line?.quantity??0)>=stock))} onClick={()=>selectItem(item.id)}>
           <span className={styles.productVisual}>{item.imageDataUrl?<img src={item.imageDataUrl} alt=""/>:<span>{isStarlinkItem(item)?"📡":"📦"}</span>}{line&&<b className={styles.count}>{line.quantity}</b>}</span>
           <strong>{item.name}</strong><small className={isLowStock(item,stock)||stock<=0?styles.low:""}>{kind==="sale"?"متاح":"المخزون الحالي"}: {formatAmount(stock)}</small>
           <b dir="ltr">{p.price>0?money(p.price,p.currency):"أدخل السعر"}</b>{p.source==="history"&&<small>آخر سعر مسجل</small>}<span className={styles.addMark}>+ {kind==="sale"?"أضف للبيع":"أضف للشراء"}</span>
          </button>;
        })}</div>
        {!displayed.length&&<p className={styles.empty}>لا توجد منتجات مطابقة.</p>}
      </div>
      <div className={styles.checkout}>
       <div className={styles.sectionHead}><h3>سلة {kind==="sale"?"البيع":"الشراء"}</h3><span>{cartCount} قطعة</span></div>
       {!lines.length?<div className={styles.empty}><span className={styles.emptyIcon}>🛒</span><strong>السلة فارغة</strong><small>اضغط المنتج لإضافته</small></div>:<>
        <div className={styles.cartLines}>{lines.map(l=><div className={styles.cartLine} key={l.itemId}>
          <div className={styles.sectionHead}><strong>{items[l.itemId]?.name??"مادة"}</strong><button type="button" disabled={busy} className={styles.remove} aria-label={"حذف "+items[l.itemId]?.name} onClick={()=>removeLine(l.itemId)}>×</button></div>
          <div className={styles.lineBottom}><div className={styles.quantity}><button type="button" disabled={busy} aria-label={"إنقاص "+items[l.itemId]?.name} onClick={()=>removeOne(l.itemId)}>−</button><input className={styles.qtyInput} type="number" aria-label={"كمية "+items[l.itemId]?.name} min="1" step={isStarlinkItem(items[l.itemId])?"1":"any"} value={l.quantity} disabled={busy} onChange={e=>setQuantity(l,e.target.value)}/><button type="button" disabled={busy||kind==="sale"&&l.quantity>=computeWarehouseStock(transactions,l.itemId,active)} aria-label={"زيادة "+items[l.itemId]?.name} onClick={()=>selectItem(l.itemId)}>+</button></div><b dir="ltr">{money(l.quantity*l.unitPrice,currency)}</b></div>
          {l.unitPrice<=0&&<label>سعر الوحدة<input type="number" min="0.01" step="any" value={l.unitPrice||""} onChange={e=>updateLine(l.itemId,{unitPrice:Number(e.target.value)})}/></label>}
          {!!l.units?.length&&<details className={styles.deviceFields} open><summary>KIT / SN للأجهزة</summary>{l.units.map((u,index)=><div key={u.id} className={styles.deviceRow}>
           <label>KIT {index+1}<input dir="ltr" value={u.kit??""} placeholder="KIT…" onChange={e=>updateLine(l.itemId,{units:l.units?.map(y=>y.id===u.id?{...y,kit:e.target.value}:y)})}/></label>
           <label>SN {index+1}<input dir="ltr" value={u.serial??""} placeholder="Serial number" onChange={e=>updateLine(l.itemId,{units:l.units?.map(y=>y.id===u.id?{...y,serial:e.target.value}:y)})}/></label>
           {kind==="sale"&&unsoldDeviceUnits(invoices).filter(v=>v.itemId===l.itemId&&(v.unit.kit||v.unit.serial)).slice(0,8).map(v=><button key={v.unit.id} type="button" onClick={()=>updateLine(l.itemId,{units:l.units?.map(y=>y.id===u.id?{...y,kit:v.unit.kit,serial:v.unit.serial}:y)})}>{v.unit.kit||v.unit.serial}</button>)}
          </div>)}</details>}
        </div>)}</div>
        <div className={styles.total}><span>الإجمالي</span><strong dir="ltr">{money(total,currency)}</strong></div>
        <button type="button" className={styles.partyButton} aria-expanded={partyOpen} onClick={()=>setPartyOpen(v=>!v)}>{selectedParty?.name??(kind==="sale"?"بدون زبون · بيع نقدي":"بدون مورد · شراء نقدي")} <span>⌄</span></button>
        {partyOpen&&<div className={styles.partyBox}><input aria-label={kind==="sale"?"بحث عن زبون":"بحث عن مورد"} placeholder={kind==="sale"?"ابحث عن زبون بالاسم أو الهاتف":"ابحث عن مورد بالاسم أو الهاتف"} value={partySearch} onChange={e=>setPartySearch(e.target.value)}/><select aria-label={kind==="sale"?"اختيار الزبون":"اختيار المورد"} value={party} onChange={e=>{changeParty(e.target.value);setPartyOpen(false);}}><option value="">بدون اسم</option>{filteredParties.map(p=><option value={p.id} key={p.id}>{p.name}{p.phone?" · "+p.phone:""}</option>)}</select>{parties.length>100&&<small>استخدم البحث للوصول إلى بقية الأسماء.</small>}{(kind==="sale"?onCreateClient:onCreateSupplier)&&<><button type="button" onClick={()=>setAddingParty(v=>!v)}>+ {kind==="sale"?"زبون جديد":"مورد جديد"}</button>{addingParty&&<div className={styles.partyBox}><input aria-label="الاسم الجديد" placeholder="الاسم" value={newPartyName} onChange={e=>setNewPartyName(e.target.value)}/><input aria-label="الهاتف الجديد" placeholder="رقم الهاتف (اختياري)" value={newPartyPhone} onChange={e=>setNewPartyPhone(e.target.value)}/><button type="button" disabled={!newPartyName.trim()||busy} onClick={createParty}>حفظ واختيار</button></div>}</>}</div>}
        {party&&<><div className={styles.mode} aria-label="طريقة الدفع">{([["full","نقد كامل"],["credit","آجل"],["partial","جزئي"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={payment===id} onClick={()=>setPayment(id)}>{label}</button>)}</div>{payment==="partial"&&<label>المدفوع الآن<input type="number" min="0" max={total} step="any" value={paid} onChange={e=>setPaid(e.target.value)}/></label>}{payment!=="full"&&<div className={styles.total}><span>المتبقي على الحساب</span><b dir="ltr">{money(total-paidNow,currency)}</b></div>}</>}
        {payment==="partial"&&!validPayment&&<small className={styles.low}>أدخل مبلغًا مدفوعًا أكبر من صفر وأقل من الإجمالي.</small>}
        {warehouse.repId&&kind==="sale"&&<small>التحصيل لدى {reps[warehouse.repId]?.name??"المندوب"} · حصة الربح {rate===""?warehouseCommission(warehouse,reps):rate}%</small>}
        <button className={styles.pay} type="button" disabled={busy||total<=0||!validPayment||lines.some(l=>l.unitPrice<=0)} onClick={saveSale}>{busy?"جاري الحفظ…":kind==="purchase"?"حفظ الشراء":party?"إتمام البيع":"بيع نقدي"} · {money(total,currency)}</button>
        <details className={styles.options}><summary>خيارات الفاتورة</summary>{lines.map(l=><label key={l.itemId}>سعر {items[l.itemId]?.name}<input type="number" min="0.01" step="any" value={l.unitPrice||""} onChange={e=>updateLine(l.itemId,{unitPrice:Number(e.target.value)})}/></label>)}{kind==="sale"&&<label>خصم الفاتورة<input type="number" min="0" max={subtotal} step="any" value={discount} placeholder="0" onChange={e=>setDiscount(e.target.value)}/></label>}{kind==="sale"&&warehouse.repId&&<label>نسبة المندوب لهذه البيعة %<input type="number" min="0" max="100" value={rate} placeholder={String(warehouseCommission(warehouse,reps))} onChange={e=>setRate(e.target.value)}/></label>}<button type="button" disabled={busy} onClick={clear}>إفراغ السلة</button></details>
       </>}
       {receipt&&<div className={styles.receipt}><strong>✓ فاتورة {receipt.kind==="sale"?"بيع":"شراء"} محفوظة</strong><span>{receiptName(receipt)??"نقدي بدون اسم"} · {money(invoiceTotal(receipt),receipt.currencyCode)}</span>{invoiceBalanceDue(receipt)>0&&<small>المتبقي: {money(invoiceBalanceDue(receipt),receipt.currencyCode)}</small>}<PdfButton label="تحميل / مشاركة الفاتورة PDF" build={()=>pdf(receipt)}/><button type="button" onClick={()=>setReceipt(null)}>عملية جديدة</button></div>}
      </div>
    </div>
  </>}
  {tab==="stock"&&<>
    <div className={styles.sectionHead}><h3>المخازن والمواد</h3><button type="button" onClick={()=>editWarehouse("")}>+ مخزن</button></div>
    {active!==MAIN_WAREHOUSE&&<button type="button" onClick={()=>editWarehouse(active)}>تعديل بيانات المخزن</button>}
    {manage&&<div className={styles.panel}><label>اسم المخزن<input value={name} onChange={e=>setName(e.target.value)}/></label><label>المندوب<select value={rep} onChange={e=>{setRep(e.target.value);setDefaultRate(String(reps[e.target.value]?.commissionPercent??0));}}><option value="">بدون مندوب</option>{Object.values(reps).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>{rep&&<><label>طريقة النسبة<select value={commissionMode} onChange={e=>setCommissionMode(e.target.value as "auto"|"fixed")}><option value="auto">تلقائيًا من نسبة المندوب</option><option value="fixed">نسبة ثابتة للمخزن</option></select></label>{commissionMode==="fixed"&&<label>النسبة الثابتة من الربح %<input type="number" min="0" max="100" value={defaultRate} onChange={e=>setDefaultRate(e.target.value)}/></label>}</>}<div className={styles.actions}><button type="button" onClick={saveWarehouse}>حفظ المخزن</button><button type="button" onClick={()=>setManage(false)}>إلغاء</button></div></div>}
    <div className={styles.stockList}>{products.map(i=>{const n=computeWarehouseStock(transactions,i.id,active),b=posItemPrice(i,transactions,"purchase"),s=posItemPrice(i,transactions,"sale");return <div key={i.id} className={styles.stockRow}><div><strong>{i.name}</strong><small>شراء: {b.price?money(b.price,b.currency):"—"} · بيع: {s.price?money(s.price,s.currency):"—"}</small></div><b className={isLowStock(i,n)||n<=0?styles.low:styles.ok}>{formatAmount(n)} {i.unit}</b></div>})}</div>
    {warehouses.length>1&&<details className={styles.panel}><summary>نقل كمية بين المخازن</summary><label>المادة<select value={transferItem} onChange={e=>setTransferItem(e.target.value)}><option value="">اختر المادة</option>{products.filter(i=>!isStarlinkItem(i)).map(i=><option value={i.id} key={i.id}>{i.name} ({computeWarehouseStock(transactions,i.id,active)})</option>)}</select></label><label>إلى<select value={transferTo} onChange={e=>setTransferTo(e.target.value)}><option value="">اختر المخزن</option>{warehouses.filter(w=>w.id!==active).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label>الكمية<input type="number" min="1" value={transferQty} onChange={e=>setTransferQty(e.target.value)}/></label><button type="button" onClick={transfer}>نقل الكمية</button></details>}
    {onManage&&<button type="button" onClick={onManage}>إدارة المواد والأسعار المسجلة</button>}
  </>}
  {tab==="history"&&<>
    <div className={styles.sectionHead}><h3>سجل الفواتير</h3><span>{visibleInvoices.length} فاتورة</span></div><div className={styles.mode}>{([["all","الكل"],["sale","بيع"],["purchase","شراء"]] as const).map(([id,t])=><button type="button" key={id} aria-pressed={historyFilter===id} onClick={()=>setHistoryFilter(id)}>{t}</button>)}</div>
    <input placeholder="بحث عن فاتورة أو اسم أو منتج" aria-label="بحث في الفواتير" value={historySearch} onChange={e=>setHistorySearch(e.target.value)}/>
    {!visibleInvoices.length&&<div className={styles.empty}>لا توجد فواتير مطابقة.</div>}
    {visibleInvoices.slice(0,100).map(i=><div key={i.id} className={styles.invoiceRow}><div className={styles.sectionHead}><b>{i.kind==="sale"?"بيع":"شراء"} · {receiptName(i)??"بدون اسم"}</b><strong dir="ltr">{money(invoiceTotal(i),i.currencyCode)}</strong></div><small>{i.date} · {i.lines.map(l=>(items[l.itemId]?.name??"مادة")+" × "+l.quantity).join("، ")}</small><small>المدفوع: {money(i.paidAmount,i.currencyCode)} · المتبقي: {money(invoiceBalanceDue(i),i.currencyCode)}</small>{i.representativeId&&<small>المندوب: {reps[i.representativeId]?.name} · حصة الربح {money(invoiceRepCommission(i)??0,i.currencyCode)}</small>}<div className={styles.actions}><PdfButton label="الفاتورة PDF" build={()=>pdf(i)}/>{i.pos&&<button type="button" disabled={busy} onClick={()=>cancel(i.id)}>إلغاء العملية</button>}</div></div>)}
    {visibleInvoices.length>100&&<small>تظهر أحدث 100 فاتورة. استخدم البحث لعرض غيرها.</small>}
    {onManage&&<button type="button" onClick={onManage}>الفواتير والإدارة المتقدمة</button>}
  </>}
  {tab==="accounts"&&<>
    <div className={styles.sectionHead}><h3>الحسابات والكاش</h3></div>
    <div className={styles.summary}><div><small>الكاش الرئيسي · كل العملات</small><strong dir="ltr">{balances(till)}</strong></div>{Object.entries(summary).map(([c,v])=><div key={c}><small>مبيعات نقطة البيع اليوم · {warehouse.name}</small><strong dir="ltr">{money(v.sales,c)}</strong><small>الربح بعد العمولة</small><strong dir="ltr">{money(v.profit,c)}</strong></div>)}</div>
    <div className={styles.mode}><button type="button" aria-pressed={accountKind==="clients"} onClick={()=>setAccountKind("clients")}>حسابات الزبائن</button><button type="button" aria-pressed={accountKind==="suppliers"} onClick={()=>setAccountKind("suppliers")}>حسابات الموردين</button></div>
    <input placeholder="بحث بالاسم أو الهاتف" aria-label="بحث الحسابات" value={accountQuery} onChange={e=>setAccountQuery(e.target.value)}/>
    {accountParties.map(p=>{const b=accountKind==="clients"?computeClientStoreBalance(invoices,p.id,adjustments):computeSupplierStoreBalance(invoices,p.id,adjustments);return <div className={styles.stockRow} key={p.id}><div><strong>{p.name}</strong><small>{accountKind==="clients"?"مستحقات المتجر":"مستحقات المورد"}</small></div><b dir="ltr">{balances(b)}</b></div>})}
    {!accountParties.length&&<p className={styles.empty}>لا توجد حسابات متجر مسجلة بعد (يمكن البحث عن الأسماء الحالية).</p>}
    {onManage&&<a className={styles.link} href="/clients/">كشوف الحسابات · استلام وتسديد الديون</a>}
    {cashControl}{reportsControl}
  </>}
  {tab==="reps"&&<>
    <div className={styles.sectionHead}><h3>المندوبون والمخازن</h3><button type="button" onClick={()=>editWarehouse("")}>ربط مخزن</button></div>
    {Object.values(reps).map(r=><div className={styles.invoiceRow} key={r.id}><div className={styles.sectionHead}><strong>{r.name}</strong><b>{r.commissionPercent}%</b></div><small>المخازن: {warehouses.filter(w=>w.repId===r.id).map(w=>w.name+" ("+warehouseCommission(w,reps)+"%)").join("، ")||"لا يوجد مخزن مرتبط"}</small><div className={styles.summary}><div><small>نقد المبيعات لديه</small><strong dir="ltr">{balances(computeRepCashHeldByCurrency(r.id,invoices,settlements))}</strong></div><div><small>العمولة المستحقة من المتجر</small><strong dir="ltr">{balances(computeRepCommissionOwedByCurrency(r.id,invoices,settlements))}</strong></div></div></div>)}
    {!Object.keys(reps).length&&<p className={styles.empty}>لا يوجد مندوبون مسجلون.</p>}
    {onManage&&<a className={styles.link} href="/representatives/">تسوية المندوبين · تسليم النقد والعمولات</a>}
  </>}
 </section>
}
