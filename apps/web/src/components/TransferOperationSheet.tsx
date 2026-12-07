import { useState } from "react";
import type { TransferOption, TransferPlan } from "@/lib/transferOperation";

export interface TransferArgs {
  deviceId: string;
  entryId: string;
  fromClientId: string;
  toClientId: string;
  option: TransferOption;
}

/** Plans and applies a transfer (the clients page does it with the stored ledger, allocations and moves). */
export interface TransferHandler {
  clients: { id: string; name: string }[];
  planFor(args: TransferArgs): { plan: TransferPlan; problems: string[] };
  apply(args: TransferArgs): void;
}

const OPTIONS: { id: TransferOption; label: string; hint: string }[] = [
  {
    id: "operation",
    label: "العملية فقط",
    hint: "تنتقل الشحنة وتسديداتها إلى الزبون الجديد بتاريخها الأصلي. بقية أجهزته وعملياته تبقى عند الزبون الحالي.",
  },
  {
    id: "device",
    label: "العملية مع الجهاز",
    hint: "ينتقل الجهاز نفسه وكل العمليات التي له الآن إلى الزبون الجديد.",
  },
];

/** 🔀 Pick the new customer and one of the two options; the preview says what moves, and blocks what cannot move cleanly. */
export function TransferOperationSheet({
  deviceId,
  entryId,
  fromClientId,
  amountLabel,
  transfer,
  onDone,
  onCancel,
}: {
  deviceId: string;
  entryId: string;
  fromClientId: string;
  amountLabel: string;
  transfer: TransferHandler;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [toClientId, setToClientId] = useState("");
  const [option, setOption] = useState<TransferOption>("operation");
  const candidates = transfer.clients.filter((c) => c.id !== fromClientId);
  const args: TransferArgs = { deviceId, entryId, fromClientId, toClientId, option };
  const result = toClientId ? transfer.planFor(args) : undefined;
  const ready = !!result && result.plan.ok && result.problems.length === 0;

  return (
    <div className="transfer-sheet">
      <p className="settings-hint">
        العملية: <bdi dir="ltr">{amountLabel}</bdi>
      </p>
      <label className="transfer-field">
        <span>الزبون الجديد</span>
        <select className="assistant-input" value={toClientId} onChange={(e) => setToClientId(e.target.value)}>
          <option value="">اختر الزبون</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="transfer-options">
        <legend>ماذا ينتقل؟</legend>
        {OPTIONS.map((o) => (
          <label key={o.id} className="transfer-option">
            <input type="radio" name="transfer-option" checked={option === o.id} onChange={() => setOption(o.id)} />
            <span>
              <strong>{o.label}</strong>
              <small>{o.hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {result && !result.plan.ok && <p className="transfer-blocked">{result.plan.reason}</p>}
      {result && result.plan.ok && result.problems.length > 0 && <p className="transfer-blocked">{result.problems.join(" · ")}</p>}
      {ready && result?.plan.ok && (
        <p className="transfer-summary">
          سينتقل {result.plan.movedEntryIds.length} حركة
          {result.plan.deviceClientId ? " مع الجهاز" : ""}. ✓ مجموع ما يُدين به الزبائن لم يتغير لكل عملة.
        </p>
      )}
      <div className="statement-detail-actions">
        <button type="button" className="dialog-secondary" onClick={onCancel}>
          رجوع
        </button>
        <button
          type="button"
          className="dialog-primary"
          disabled={!ready}
          onClick={() => {
            transfer.apply(args);
            onDone();
          }}
        >
          🔀 نقل
        </button>
      </div>
    </div>
  );
}
