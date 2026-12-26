"use client";

import { useState } from "react";
import { LinkLines } from "@/components/LinkLines";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { demoAccounts } from "@/lib/demoData";
import { repsLines, type SheetLine } from "@/lib/repLinkSheet";
import { askServerReps, repRow } from "@/lib/repLinkTeam";
import { listRepresentatives, loadRepresentativeStore } from "@/lib/repStore";

/**
 * 🤝 «المندوبون في المزامنة» under the team link (his Dec 21 2026 «مسار واحد»): every rep in one place - do both phones hold the same devices,
 * and when was his last here. The rest is on his card («🔄 مزامنة»).
 */
export function RepsSyncOverview() {
  const [lines, setLines] = useState<SheetLine[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);

  async function look() {
    setBusy(true);
    setOffline(!(await askServerReps()));
    const here = new Map<string, string[]>();
    for (const a of loadDemoAccounts(demoAccounts)) {
      if (!a.representativeId || a.deletedAt || a.archivedAt) continue;
      const ids = here.get(a.representativeId);
      if (ids) ids.push(a.id);
      else here.set(a.representativeId, [a.id]);
    }
    setLines(repsLines(listRepresentatives(loadRepresentativeStore()).map((r) => ({ name: r.name, ...repRow(r.id, here.get(r.id) ?? []) })), new Date()));
    setBusy(false);
  }

  return (
    <div className="rep-sync-check" data-tour="reps-sync-overview">
      <button type="button" className="dialog-secondary" disabled={busy} onClick={() => void look()}>
        {busy ? "⏳ …" : "🤝 حالة مزامنة المندوبين"}
      </button>
      {offline && <p className="settings-hint">⚠️ لا اتصال بالخادم الآن - هذا آخر ما عُرف</p>}
      {lines && (lines.length > 0 ? <LinkLines lines={lines} /> : <p className="settings-hint">لا مندوبين</p>)}
    </div>
  );
}
