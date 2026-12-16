"use client";

/**
 * 📄 «كشف غير مرسلة» rows (his Dec 9 2026 ask): each device with an operation after its last statement, with
 * 💬 واتساب (the same text as the card's statement) and 🖼️ صورة (the picture of the same entries). Sending either
 * marks the device as sent, so the row leaves the box and the other phones see it too (team link).
 */
import { useState } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { buildDeviceStatementData } from "@/lib/deviceStatementImage";
import { exportStatementImage } from "@/lib/imageExport";
import { goesToRep, missingRepPhoneAlert, openRepChat, targetForAccount, targetLabel } from "@/lib/repMessageTarget";
import { getAccountEntries, type LedgerByAccount, type LedgerEntry, sortEntriesNewestFirst } from "@/lib/ledgerStore";
import type { PaymentAllocation } from "@/lib/paymentAllocationStore";
import { markStatementSent, operationsSinceSent, type StatementSentMarks } from "@/lib/statementSent";
import { buildAccountStatementMessage, buildWhatsAppLink } from "@/lib/whatsapp";

interface Props {
  accounts: StarlinkAccountSummary[];
  ledgerStore: LedgerByAccount;
  allocations: PaymentAllocation[];
  marks: StatementSentMarks;
}

export function UnsentStatementRows({ accounts, ledgerStore, allocations, marks }: Props) {
  if (accounts.length === 0) return <p className="unsent-empty">✅ كل الكشوف أُرسلت</p>;
  return (
    <ul className="unsent-rows" aria-label="كشوف غير مرسلة">
      {accounts.map((account) => (
        <UnsentStatementRow
          key={account.id}
          account={account}
          entries={getAccountEntries(ledgerStore, account.id)}
          allocations={allocations}
          sentAt={marks[account.id]}
        />
      ))}
    </ul>
  );
}

function UnsentStatementRow({
  account,
  entries,
  allocations,
  sentAt,
}: {
  account: StarlinkAccountSummary;
  entries: LedgerEntry[];
  allocations: PaymentAllocation[];
  sentAt: string | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = operationsSinceSent(entries, sentAt);
  const lastDate = sortEntriesNewestFirst(entries)[0]?.date;

  // 🤝 A rep's customer: the statement goes to the rep's WhatsApp (his Dec 16 2026 decision), never the customer's number.
  const target = targetForAccount(account);
  function sendText() {
    const message = buildAccountStatementMessage(account.name, entries, allocations);
    if (openRepChat(target, message)) {
      if (target.kind === "rep") markStatementSent(account.id);
      return;
    }
    const link = buildWhatsAppLink(account.phone, message) ?? `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(link, "_blank", "noopener,noreferrer");
    markStatementSent(account.id);
  }

  async function sendImage() {
    if (target.kind === "repNoPhone") {
      window.alert(missingRepPhoneAlert(target));
      return;
    }
    setBusy(true);
    setError(null);
    const result = await exportStatementImage(buildDeviceStatementData(account.name, account.phone, entries), target.kind === "rep" ? target.number : account.phone);
    setBusy(false);
    if (result.ok) markStatementSent(account.id);
    else setError(result.message);
  }

  return (
    <li className="unsent-row">
      <div className="unsent-row-info">
        <strong>{account.name}</strong>
        <span className="unsent-row-meta">
          {sentAt ? `${pending} حركة بعد آخر كشف` : "لم يُرسل له كشف بعد"}
          {lastDate ? ` · آخر حركة ${lastDate}` : ""}
        </span>
      </div>
      <div className="unsent-row-actions">
        <button type="button" className="card-action card-action-primary" onClick={sendText}>
          {goesToRep(target) ? targetLabel(target, "") : "💬 واتساب"}
        </button>
        <button type="button" className="card-action" onClick={sendImage} disabled={busy}>
          {busy ? "⏳ جارِ التجهيز…" : "🖼️ صورة"}
        </button>
      </div>
      {error && <span className="ledger-form-error">{error}</span>}
    </li>
  );
}
