"use client";

import { useState } from "react";
import { checkAllReps } from "@/lib/repSyncRun";
import type { CheckLine } from "@/lib/repSyncCheck";

const ICON: Record<CheckLine["level"], string> = { bad: "❌", warn: "⚠️", ok: "✓", info: "ℹ️" };

/**
 * 🤝 «المندوبون في المزامنة» under the team link (his Dec 21 2026 «مسار واحد»): every rep's sync in one place - when his phone
 * last reached the Worker and what waits in his box. A rep's full check stays on his card («🔄 مزامنة» ← «🔎 افحص المزامنة»).
 */
export function RepsSyncOverview() {
  const [lines, setLines] = useState<CheckLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="rep-sync-check" data-tour="reps-sync-overview">
      <button
        type="button"
        className="dialog-secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const got = await checkAllReps().catch(() => ({ ok: false as const, message: "لا اتصال" }));
          setBusy(false);
          if (got.ok) {
            setLines(got.lines);
            setError(null);
          } else setError(got.message);
        }}
      >
        {busy ? "⏳ …" : "🤝 حالة مزامنة المندوبين"}
      </button>
      {error && <p className="settings-hint">⚠️ {error}</p>}
      {lines && (
        <ul>
          {lines.length === 0 && <li className="rep-sync-check-info">ℹ️ لا مندوبين</li>}
          {lines.map((l, i) => (
            <li key={i} className={`rep-sync-check-${l.level}`}>
              {ICON[l.level]} {l.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
