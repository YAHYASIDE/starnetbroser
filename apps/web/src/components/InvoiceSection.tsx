"use client";

import { clientHint, loadClientNumbers } from "@/lib/clientNumbers";
import { useMemo, useState } from "react";
import { type Client, type ClientStore } from "@/lib/clientStore";
import { formatAmount } from "@/lib/formatAmount";
import { normalizeSearchText } from "@/lib/homeInsights";
import { invoiceLockReason, type InvoiceEditInput } from "@/lib/invoiceEdit";
import { invoicePaymentStatus, invoiceRepCommission, invoiceTotal, listInvoices, type Invoice } from "@/lib/invoiceStore";
import { posId, returnableLines, returnValue, type PosData } from "@/lib/posCart";
import { unitText, unitIds } from "@/lib/saleDevices";
import { buildInvoicePdf } from "@/lib/storeInvoicePdf";
import { saveInvoiceDelete, saveInvoiceEdit, saveReturn, todayKey } from "@/lib/storeSave";
import type { Supplier, SupplierStore } from "@/lib/supplierStore";
import { warehouseName } from "@/lib/warehouseStore";
import { PartySheet } from "./AccountsSection";
import { AuthorMark } from "./AuthorMark";
import { DateInput } from "./DateInput";
import { InvoiceEditSheet } from "./InvoiceEditSheet";
import { PdfButton } from "./PdfButton";
import { Amounts, currencyLabel, Field, InvoiceWhatsApp, Money, NumberField } from "./pos/shared";

const PAGE = 30;
type Filter = "all" | "sale" | "purchase" | "return" | "debt";
const FILTERS: [Filter, string][] = [
  ["all", "الكل"],
  ["sale", "بيع"],
  ["purchase", "شراء"],
  ["return", "مرتجع"],
  ["debt", "غير مدفوعة"],
];

interface Props {
  /** The invoices to show: a warehouse's page gives only its own. */
  data: PosData;
  /** 🏬 The warehouse on each invoice (the list of all of them). */
  showWarehouse?: boolean;
  clients: Client[];
  clientStore: ClientStore;
  suppliers: Supplier[];
  supplierStore: SupplierStore;
  /** Something was written: the page reads the stores again. */
  onSaved: () => void;
}

/** 🧾 Every invoice: search, open, ✎ edit, ↩ return, 🗑 cancel, 🖨️ PDF, 💬 WhatsApp. New ones are made in the register. */
export function InvoiceSection({ data, showWarehouse, clients, clientStore, suppliers, supplierStore, onSaved }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [returning, setReturning] = useState<{ invoice: Invoice; id: string } | null>(null);
  const { items, invoices, reps } = data;
  const editing = editingId ? invoices.find((i) => i.id === editingId) : undefined;
  const partyOf = (invoice: Invoice) => (invoice.clientId ? clientStore[invoice.clientId] : invoice.supplierId ? supplierStore[invoice.supplierId] : undefined);
  // a return has no party of its own: the original's
  const originalOf = (invoice: Invoice) => (invoice.returnOfInvoiceId ? invoices.find((i) => i.id === invoice.returnOfInvoiceId) : undefined);

  const returned = useMemo(() => new Set(invoices.flatMap((i) => i.returnOfInvoiceId ?? [])), [invoices]);
  const sorted = useMemo(() => listInvoices(invoices), [invoices]);
  const shown = useMemo(() => {
    const q = normalizeSearchText(query);
    return sorted.filter((i) => {
      if (filter === "return" && !i.returnOfInvoiceId) return false;
      if ((filter === "sale" || filter === "purchase") && (i.kind !== filter || i.returnOfInvoiceId)) return false;
      if (filter === "debt" && (i.returnOfInvoiceId || invoicePaymentStatus(i) === "paid")) return false;
      if (!q) return true;
      const party = partyOf(originalOf(i) ?? i);
      const words = [party?.name, party?.phone, i.date, i.note, i.id.slice(0, 8), i.representativeId && reps[i.representativeId]?.name, ...i.lines.flatMap((l) => [items[l.itemId]?.name, ...(l.units ?? []).flatMap(unitIds)])];
      return normalizeSearchText(words.filter(Boolean).join(" ")).includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, query, filter, clientStore, supplierStore, items, reps]);

  // «بيع» / «شراء»: what the shown ones add up to, each currency alone (a sale's returns are their own list)
  const sum = useMemo(() => {
    const out: Record<string, number> = {};
    if (filter === "sale" || filter === "purchase") for (const i of shown) out[i.currencyCode] = Math.round(((out[i.currencyCode] ?? 0) + invoiceTotal(i)) * 100) / 100;
    return out;
  }, [shown, filter]);

  return (
    <section className="section" data-tour="store-invoices">
      <input
        className="search-input pos-search"
        type="search"
        placeholder="🔎 زبون، مادة، KIT، تاريخ…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(PAGE);
        }}
      />
      <div className="pos-chips">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            className={filter === key ? "active" : ""}
            onClick={() => {
              setFilter(key);
              setLimit(PAGE);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {Object.keys(sum).length > 0 && (
        <p className="pos-note">
          {shown.length} فاتورة: <Amounts values={sum} inline />
        </p>
      )}
      {shown.length === 0 && <p className="empty-state">{invoices.length === 0 ? "لا توجد فواتير بعد." : "لا نتيجة."}</p>}
      <ul className="pos-invoices">
        {shown.slice(0, limit).map((invoice) => {
          const isReturn = Boolean(invoice.returnOfInvoiceId);
          const original = originalOf(invoice);
          const party = partyOf(original ?? invoice);
          const rep = invoice.representativeId ? reps[invoice.representativeId] : undefined;
          const status = invoicePaymentStatus(invoice);
          const open = openId === invoice.id;
          const kind = invoice.kind === "sale" ? "بيع" : "شراء";
          return (
            <li key={invoice.id} className={open ? "is-open" : ""}>
              <button type="button" className="pos-invoice-head" aria-expanded={open} onClick={() => setOpenId(open ? null : invoice.id)}>
                <span className={`badge ${isReturn ? "badge-red" : invoice.kind === "sale" ? "badge-green" : "badge-yellow"}`}>{isReturn ? `↩ مرتجع ${kind}` : kind}</span>
                <strong>{party?.name ?? invoice.lines.map((l) => items[l.itemId]?.name ?? "مادة محذوفة").join("، ")}</strong>
                <Money amount={invoiceTotal(invoice)} code={invoice.currencyCode} />
                <small>
                  <bdi dir="ltr">{invoice.date}</bdi>
                  {party && ` · ${invoice.lines.map((l) => items[l.itemId]?.name ?? "مادة محذوفة").join("، ")}`}
                  {rep && ` · 🤝 ${rep.name}`}
                  {showWarehouse && ` · 🏬 ${warehouseName(data.warehouses, invoice.warehouseId)}`}
                </small>
                <span className={`pos-status is-${isReturn || returned.has(invoice.id) ? "return" : status}`}>
                  {isReturn ? ((invoice.refund ?? 0) > 0 ? "أُعيدت نقود" : "من الحساب") : returned.has(invoice.id) ? "↩ عليها مرتجع" : status === "paid" ? "مدفوعة" : status === "partial" ? "جزئيًا" : "دين"}
                </span>
              </button>
              {open && (
                <div className="pos-invoice-body">
                  <InvoiceDetails invoice={invoice} data={data} />
                  <AuthorMark record={invoice} />
                  <div className="pos-actions">
                    {!isReturn && (
                      <button type="button" className="text-action" onClick={() => setReturning({ invoice, id: posId() })}>
                        ↩ إرجاع
                      </button>
                    )}
                    <button type="button" className="text-action" onClick={() => setEditingId(invoice.id)}>
                      {isReturn ? "🗑 إلغاء المرتجع" : "✎ تعديل / إلغاء"}
                    </button>
                    <PdfButton className="text-action" label="🖨️ PDF" build={() => buildInvoicePdf(invoice, items, { name: party?.name, phone: party?.phone }, rep?.name)} />
                    <InvoiceWhatsApp invoice={invoice} clientId={(original ?? invoice).clientId} items={items} clients={clientStore} reps={reps} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {shown.length > limit && (
        <button type="button" className="dialog-secondary" onClick={() => setLimit((n) => n + PAGE)}>
          المزيد ({shown.length - limit})
        </button>
      )}

      {returning && (
        <PartySheet title="↩ إرجاع" onClose={() => setReturning(null)}>
          <ReturnSheet
            key={returning.id}
            original={returning.invoice}
            id={returning.id}
            data={data}
            partyName={partyOf(returning.invoice)?.name}
            onDone={() => {
              setReturning(null);
              onSaved();
            }}
          />
        </PartySheet>
      )}

      {editing && (
        <PartySheet title={editing.returnOfInvoiceId ? "مرتجع" : `✎ فاتورة ${editing.kind === "sale" ? "البيع" : "الشراء"}`} onClose={() => setEditingId(null)}>
          <InvoiceEditSheet
            invoice={editing}
            currencyLabel={currencyLabel(editing.currencyCode)}
            lock={invoiceLockReason(invoices, editing.id)}
            parties={(editing.kind === "sale" ? clients : suppliers).map((p) => ({ id: p.id, name: p.name, hint: clientHint(p, loadClientNumbers()) }))}
            onSave={(input: InvoiceEditInput) => {
              const result = saveInvoiceEdit(editing.id, input);
              if (!result.ok) return result.message;
              setEditingId(null);
              onSaved();
              return null;
            }}
            onDelete={() => {
              const result = saveInvoiceDelete(editing.id);
              if (!result.ok) return result.message;
              setEditingId(null);
              onSaved();
              return null;
            }}
            onCancel={() => setEditingId(null)}
          />
        </PartySheet>
      )}
    </section>
  );
}

function InvoiceDetails({ invoice, data }: { invoice: Invoice; data: PosData }) {
  const code = invoice.currencyCode;
  const commission = invoiceRepCommission(invoice);
  const isReturn = Boolean(invoice.returnOfInvoiceId);
  const known = invoice.kind === "sale" && !isReturn && invoice.lines.every((l) => l.unitCost !== undefined);
  const profit = known ? invoiceTotal(invoice) - invoice.lines.reduce((s, l) => s + l.unitCost! * l.quantity + (l.shippingCost ?? 0), 0) - (commission ?? 0) : undefined;
  const rows: [string, React.ReactNode][] = [];
  for (const [i, line] of invoice.lines.entries()) {
    const item = data.items[line.itemId];
    rows.push([
      item?.name ?? "مادة محذوفة",
      <bdi key={i} dir="ltr">
        {formatAmount(line.quantity)} × {formatAmount(line.unitPrice)}
      </bdi>,
    ]);
    for (const unit of line.units ?? []) if (unitIds(unit).length > 0) rows.push(["📡", <bdi key={unit.id} dir="ltr">{unitText(unit)}</bdi>]);
    if (line.shippingCharge !== undefined) rows.push(["🚚 توصيل", <Money key={`s${i}`} amount={line.shippingCharge} code={code} />]);
  }
  if (invoice.discount > 0) rows.push(["الخصم", <Money key="d" amount={-invoice.discount} code={code} />]);
  if (isReturn) rows.push(["أُعيد نقدًا", <span key="r"><Money amount={invoice.refund ?? 0} code={code} />{invoice.refundFrom === "rep" ? " (من المندوب)" : ""}</span>]);
  else rows.push(["المدفوع", <span key="p"><Money amount={invoice.paidAmount} code={code} />{invoice.paidTo === "rep" ? " (عند المندوب)" : ""}</span>]);
  if (commission !== undefined) rows.push(["🤝 عمولة المندوب", <Money key="c" amount={commission} code={code} />]);
  if (profit !== undefined) rows.push([profit < 0 ? "⚠️ خسارة" : "ربحك", <Money key="g" amount={Math.abs(profit)} code={code} />]);
  if (invoice.warehouseId) rows.push(["🏬 المخزن", warehouseName(data.warehouses, invoice.warehouseId)]);
  if (invoice.note) rows.push(["ملاحظة", invoice.note]);
  return (
    <dl className="pos-details">
      {rows.map(([label, value], i) => (
        <div key={i}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** ↩️ What comes back, then his choice each time (his Dec 26 2026 decision): the money given back, or off the account. */
function ReturnSheet({ original, id, data, partyName, onDone }: { original: Invoice; id: string; data: PosData; partyName?: string; onDone: () => void }) {
  const rows = useMemo(() => returnableLines(original, data.invoices), [original, data.invoices]);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [units, setUnits] = useState<string[]>([]);
  const [way, setWay] = useState<"cash" | "account" | null>(null);
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [fromRep, setFromRep] = useState(original.paidTo === "rep");
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sale = original.kind === "sale";
  const code = original.currencyCode;
  const lines = rows.map((r) => ({ index: r.index, quantity: r.units.length > 0 ? r.units.filter((u) => units.includes(u.id)).length : picked[r.index] ?? 0, unitIds: r.units.filter((u) => units.includes(u.id)).map((u) => u.id) }));
  const value = returnValue(original, data.invoices, lines.filter((l) => l.quantity > 0));
  const alreadyBack = data.invoices.filter((i) => i.returnOfInvoiceId === original.id).reduce((s, i) => s + (i.refund ?? 0), 0);
  // what they paid of it is what can be given back; the unpaid part only comes off the debt - he can change it
  const suggested = partyName ? Math.max(0, Math.min(value.total, original.paidAmount - alreadyBack)) : value.total;
  const refund = way === "cash" ? amount ?? suggested : 0;

  function save() {
    if (value.total <= 0) return setError("اختر ما يرجع");
    if (!way) return setError("اختر: النقود أم الحساب");
    const result = saveReturn(original.id, { lines, date, refund, fromRep, note }, id);
    if (result.ok || result.duplicate) onDone();
    else setError(result.message);
  }

  if (rows.every((r) => r.left <= 0)) return <p className="empty-state">رجعت هذه الفاتورة كلها.</p>;
  return (
    <div className="pos-cart">
      <button
        type="button"
        className="text-action"
        onClick={() => {
          setPicked(Object.fromEntries(rows.map((r) => [r.index, r.left])));
          setUnits(rows.flatMap((r) => r.units.map((u) => u.id)));
        }}
      >
        الكل يرجع
      </button>
      <ul className="pos-lines">
        {rows.filter((r) => r.left > 0).map((r) => (
          <li key={r.index} className="pos-line">
            <div className="pos-line-top">
              <strong>{data.items[r.line.itemId]?.name ?? "مادة"}</strong>
              <Money amount={r.line.unitPrice} code={code} />
            </div>
            {r.units.length > 0 ? (
              r.units.map((u, k) => (
                <label key={u.id} className="sale-check">
                  <input type="checkbox" checked={units.includes(u.id)} onChange={(e) => setUnits((all) => (e.target.checked ? [...all, u.id] : all.filter((x) => x !== u.id)))} />
                  <span>
                    📡 {unitIds(u).length > 0 ? <bdi dir="ltr">{unitText(u)}</bdi> : `جهاز ${k + 1}`} {u.name ?? ""}
                  </span>
                </label>
              ))
            ) : (
              <Field label={`يرجع (من ${formatAmount(r.left)})`}>
                <NumberField value={picked[r.index]} onChange={(v) => setPicked((p) => ({ ...p, [r.index]: v ?? 0 }))} />
              </Field>
            )}
          </li>
        ))}
      </ul>
      <dl className="sale-summary">
        <div className="sale-summary-total">
          <dt>قيمة المرتجع</dt>
          <dd>
            <Money amount={value.total} code={code} />
          </dd>
        </div>
      </dl>
      <div className="pos-pay" role="radiogroup" aria-label="كيف">
        <button type="button" role="radio" aria-checked={way === "cash"} className={way === "cash" ? "active" : ""} onClick={() => setWay("cash")}>
          💵 {sale ? "أعدت له النقود" : "أعاد لنا النقود"}
        </button>
        <button type="button" role="radio" aria-checked={way === "account"} disabled={!partyName} className={way === "account" ? "active" : ""} onClick={() => setWay("account")}>
          📒 اخصمها من {sale ? "حسابه" : "حسابنا عنده"}
        </button>
      </div>
      {!partyName && <p className="pos-note">بلا {sale ? "زبون" : "مورد"}: النقود كلها تُعاد.</p>}
      {way === "cash" && (
        <>
          <Field label={`المبلغ (${currencyLabel(code)})`}>
            <NumberField value={amount ?? suggested} onChange={(v) => setAmount(v ?? 0)} />
          </Field>
          {partyName && value.total - refund > 0.005 && (
            <p className="pos-note">
              الباقي <Money amount={value.total - refund} code={code} /> يُخصم من حساب {partyName}
            </p>
          )}
          {original.representativeId && (
            <div className="pos-pay" role="radiogroup" aria-label="من أين">
              <button type="button" role="radio" aria-checked={!fromRep} className={!fromRep ? "active" : ""} onClick={() => setFromRep(false)}>
                من الكاش
              </button>
              <button type="button" role="radio" aria-checked={fromRep} className={fromRep ? "active" : ""} onClick={() => setFromRep(true)}>
                أعادها المندوب مما عنده
              </button>
            </div>
          )}
        </>
      )}
      <div className="sale-grid-2">
        <Field label="التاريخ">
          <DateInput className="search-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="ملاحظة">
          <input className="search-input" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {error && (
        <p className="account-card-alert ledger-form-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="dialog-primary pos-save" onClick={save}>
        ✅ سجّل المرتجع
      </button>
    </div>
  );
}
