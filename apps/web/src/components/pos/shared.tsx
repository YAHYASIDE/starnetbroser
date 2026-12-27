"use client";

import { latinNumberText } from "@/lib/latinDigits";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getClient, type ClientStore } from "@/lib/clientStore";
import { formatAmount } from "@/lib/formatAmount";
import type { Invoice } from "@/lib/invoiceStore";
import { LEDGER_CURRENCIES, LEDGER_CURRENCY_LABELS, type LedgerCurrency } from "@/lib/ledgerStore";
import type { RepresentativeStore } from "@/lib/repStore";
import { isRepWorkspace } from "@/lib/repMode";
import { resolveClientTarget, routeLink, targetLabel, type MessageTarget } from "@/lib/repMessageTarget";
import { getDefaultInvoiceCurrency } from "@/lib/settingsStore";
import type { StoreItemRegistry } from "@/lib/storeStore";
import { buildInvoiceMessage } from "@/lib/whatsapp";

export function currencyLabel(code: string): string {
  return LEDGER_CURRENCY_LABELS[code as LedgerCurrency] ?? code;
}

/** The currency of a cart whose items name none: his default one for invoices. */
export function fallbackCurrency(): string {
  const saved = getDefaultInvoiceCurrency();
  return (LEDGER_CURRENCIES as readonly string[]).includes(saved) ? saved : "MRU";
}

/** An amount with its currency, the sign kept on its side in RTL text. */
export function Money({ amount, code }: { amount: number; code: string }) {
  return (
    <span className="pos-money">
      <bdi dir="ltr">{formatAmount(amount)}</bdi> {currencyLabel(code)}
    </span>
  );
}

/** Several currencies, one under the other (never added). `signed`: a minus is red. */
export function Amounts({ values, signed, inline }: { values: Record<string, number>; signed?: boolean; inline?: boolean }) {
  const rows = Object.entries(values);
  if (rows.length === 0) return <span className="pos-money">0</span>;
  return (
    <span className={`pos-amounts${inline ? " is-inline" : ""}`}>
      {rows.map(([code, amount]) => (
        <span key={code} className={signed && amount < 0 ? "is-due" : undefined}>
          <Money amount={amount} code={code} />
        </span>
      ))}
    </span>
  );
}

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`sale-field${wide ? " sale-field-wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** What he typed as a number, read as every number field of the app reads it («٫» and «,» are the decimal point). */
function typedNumber(text: string): number | undefined {
  const plain = latinNumberText(text).trim();
  return plain === "" ? undefined : Number(plain);
}

/** A number typed freely («12.» while typing) that hands out a number - or undefined when emptied. */
export function NumberField({ value, onChange, placeholder = "0", label, className = "search-input", focus }: { value: number | undefined; onChange: (value: number | undefined) => void; placeholder?: string; label?: string; className?: string; /** A new number here puts the cursor in it. */ focus?: number }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // emptied to type another number: the recorded one comes back only when he leaves the field
    setText((t) => (typedNumber(t) === value || (t === "" && document.activeElement === input.current) ? t : value === undefined ? "" : String(value)));
  }, [value]);
  useEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  return (
    <input
      ref={input}
      className={className}
      type="text"
      inputMode="decimal"
      dir="ltr"
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onFocus={(e) => e.target.select()}
      onBlur={() => setText(value === undefined ? "" : String(value))}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        const n = typedNumber(next);
        if (n === undefined || Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

export function CurrencySelect({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled?: boolean }) {
  return (
    <select className="search-input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {LEDGER_CURRENCIES.map((c) => (
        <option key={c} value={c}>
          {LEDGER_CURRENCY_LABELS[c]}
        </option>
      ))}
    </select>
  );
}

/** 🤝 A rep's customer: the send asks «المندوب أم الزبون» each time (his Dec 19 2026 change). */
export function InvoiceWhatsApp({ invoice, items, clients, reps, clientId = invoice.clientId, className = "text-action" }: { invoice: Invoice; /** A return: the customer of the sale it reverses. */ clientId?: string; items: StoreItemRegistry; clients: ClientStore; reps: RepresentativeStore; className?: string }) {
  const client = getClient(clients, clientId);
  if (invoice.kind !== "sale" || !client) return null;
  const target: MessageTarget = isRepWorkspace() ? { kind: "customer" } : resolveClientTarget(client, [], reps);
  if (!client.phone && target.kind === "customer") return null;
  const link = routeLink(target, client.phone, buildInvoiceMessage(invoice, items, client.name));
  if (!link) return null;
  return (
    <a className={className} href={link} target="_blank" rel="noreferrer">
      {target.kind === "customer" ? "💬 واتساب" : targetLabel(target, "")}
    </a>
  );
}
