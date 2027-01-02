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
import { goesToRep, openRepChat, targetForAccount, targetLabel } from "@/lib/repMessageTarget";
import { askRecipient, sendOptions, type Recipient } from "@/lib/sendChoice";
import { getAccountEntries, type LedgerByAccount, type LedgerEntry, sortEntriesNewestFirst } from "@/lib/ledgerStore";
import type { PaymentAllocation } from "@/lib/paymentAllocationStore";
import { loadStatementSentTo, markStatementSent, operationsSinceSent, sentToLabel, type StatementSentMarks } from "@/lib/statementSent";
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

  // 🤝 A rep's customer: asks «إلى المندوب / إلى الزبون نفسه» (his Dec 19 2026 change); the «أُرسل» mark records the side he picked.
  const target = targetForAccount(account);
  const sentTo = sentAt ? loadStatementSentTo()[account.id] : undefined;
  function sendText() {
    const message = buildAccountStatementMessage(account.name, entries, allocations);
    if (openRepChat(target, message, { customerPhone: account.phone, onChosen: (to) => markStatementSent(account.id, to) })) return;
    const link = buildWhatsAppLink(account.phone, message) ?? `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(link, "_blank", "noopener,noreferrer");
    markStatementSent(account.id);
  }

  async function shareImage(number: string | undefined, to?: Recipient) {
    setBusy(true);
    setError(null);
    const result = await exportStatementImage(buildDeviceStatementData(account.name, account.phone, entries), number);
    setBusy(false);
    if (result.ok) markStatementSent(account.id, to);
    else setError(result.message);
  }

  function sendImage() {
    if (target.kind !== "customer") {
      askRecipient({ title: "📤 إلى من تُرسل الصورة؟", options: sendOptions(target, (to, number) => ({ act: () => shareImage(number, to) }), account.phone) });
      return;
    }
    void shareImage(account.phone);
  }

  return (
    <li className="unsent-row">
      <div className="unsent-row-info">
        <strong>{account.name}</strong>
        <span className="unsent-row-meta">
          {sentAt ? `${pending} حركة بعد آخر كشف${sentTo ? ` · ${sentToLabel(sentTo)}` : ""}` : "لم يُرسل له كشف بعد"}
          {lastDate ? ` · آخر حركة ${lastDate}` : ""}
        </span>
      </div>
      <div className="unsent-row-actions">
        <button type="button" className="card-action card-action-primary" onClick={sendText}>
          {goesToRep(target) ? `💬 ${targetLabel(target, "")}` : "💬 واتساب"}
        </button>
        <button type="button" className="card-action" onClick={sendImage} disabled={busy}>
          {busy ? "⏳ جارِ التجهيز…" : "🖼️ صورة"}
        </button>
      </div>
      {error && <span className="ledger-form-error">{error}</span>}
    </li>
  );
}
