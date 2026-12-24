"use client";

import { useMemo, useState } from "react";
import { EditLedgerEntryDialog } from "./EditLedgerEntryDialog";
import { PartySheet } from "./AccountsSection";
import { loadCurrencyStore, saveCurrencyStore, upsertCurrency, type UpsertCurrencyInput } from "@/lib/currencyStore";
import { addEntry, createLedgerEntry, getAccountEntries, saveLedgerStore, type LedgerByAccount, type LedgerCurrency } from "@/lib/ledgerStore";
import { confirmClosedMonthChange } from "@/lib/monthClosing";
import { markDeviceTouched } from "@/lib/recentDevices";
import { loadExpectedCurrency } from "@/lib/partyCurrencyData";
import { formatAmount } from "@/lib/formatAmount";

export interface CompareAddDraft {
  date: string;
  amount: number;
  currency: LedgerCurrency;
  /** The email in his line (may be cut) - only to pre-pick the device. */
  email?: string;
}

export interface CompareAddDevice {
  id: string;
  name: string;
}

const localPart = (s: string | undefined) => s?.toLowerCase().match(/([a-z0-9._-]{4,})@/)?.[1];

/**
 * ➕ «أضفه عندي» (his Dec 24 2026 ask, «📥 قارن بكشف المندوب»): a line only the rep has. He picks the device (the one
 * whose email matches his line is marked), then the ordinary operation form opens with HIS amount, date and email
 * already filled in - he confirms or edits before anything is saved. Cancelling saves nothing.
 */
export function CompareAddEntry({
  draft,
  devices,
  ledgerStore,
  onSaved,
  onClose,
}: {
  draft: CompareAddDraft;
  devices: CompareAddDevice[];
  ledgerStore: LedgerByAccount;
  onSaved: (next: LedgerByAccount) => void;
  onClose: () => void;
}) {
  const wanted = localPart(draft.email);
  const matches = (device: CompareAddDevice) =>
    Boolean(wanted && (getAccountEntries(ledgerStore, device.id).some((e) => localPart(e.email) === wanted) || device.name.toLowerCase().includes(wanted)));
  const [deviceId, setDeviceId] = useState<string | null>(() => {
    const hits = devices.filter(matches);
    return hits.length === 1 ? hits[0]!.id : null;
  });
  const [currencyStore, setCurrencyStore] = useState(loadCurrencyStore);
  const expectedCurrency = useMemo(() => (deviceId ? loadExpectedCurrency({ accountId: deviceId }) : undefined), [deviceId]);
  const entry = useMemo(
    () => createLedgerEntry({ kind: "debit", amount: draft.amount, currency: draft.currency, note: "", email: draft.email && draft.email.includes("@") ? draft.email : "", date: draft.date }),
    [draft],
  );

  function handleUpsertCurrency(input: UpsertCurrencyInput) {
    const next = upsertCurrency(currencyStore, input);
    setCurrencyStore(next);
    saveCurrencyStore(next);
    return next[input.code.trim().toUpperCase()]!;
  }

  if (!deviceId) {
    return (
      <PartySheet title="➕ على أي جهاز تضيفه؟" onClose={onClose}>
        <p className="settings-hint">
          عنده: <bdi dir="ltr">{draft.date}</bdi> · <bdi dir="ltr">{formatAmount(draft.amount)}</bdi>
        </p>
        <div className="party-sheet-options">
          {devices.length === 0 && <p className="party-empty">لا أجهزة لزبائنه عندي.</p>}
          {[...devices].sort((a, b) => Number(matches(b)) - Number(matches(a))).map((d) => (
            <button key={d.id} type="button" className="party-sheet-option" onClick={() => setDeviceId(d.id)}>
              <span aria-hidden="true">{matches(d) ? "🎯" : "📡"}</span>
              <span>
                <strong>{d.name}</strong>
                {matches(d) && <small>بريده يطابق سطره</small>}
              </span>
            </button>
          ))}
        </div>
      </PartySheet>
    );
  }

  return (
    <EditLedgerEntryDialog
      entry={entry}
      currencyStore={currencyStore}
      hasAllocations={false}
      expectedCurrency={expectedCurrency}
      onUpsertCurrency={handleUpsertCurrency}
      onClose={onClose}
      onSave={(patch) => {
        const saved = { ...entry, ...patch };
        if (!confirmClosedMonthChange([saved.date])) return;
        const next = { ...ledgerStore, [deviceId]: addEntry(getAccountEntries(ledgerStore, deviceId), saved) };
        saveLedgerStore(next);
        markDeviceTouched(deviceId);
        onSaved(next);
        onClose();
      }}
    />
  );
}
