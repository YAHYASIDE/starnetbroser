"use client";

import { useEffect, useMemo, useState } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { openRepSync } from "@/components/RepSyncChip";
import { repAttention } from "@/lib/repCards";
import { loadRepDevicesInbox, REP_DEVICES_EVENT } from "@/lib/repDevicesInbox";
import { loadRenewRequests, REP_DOWNLINK_EVENT } from "@/lib/repDownlinkRun";
import { loadRepInbox, REP_INBOX_EVENT } from "@/lib/repInbox";
import { repTrouble } from "@/lib/repLinkSheet";
import { repRow, REP_TEAM_EVENT } from "@/lib/repLinkTeam";
import { loadRepRequests, pendingRepRequests, REP_REQUESTS_CHANGED } from "@/lib/repRequests";
import type { Representative } from "@/lib/repStore";
import { REP_SYNC_EVENT } from "@/lib/repSyncRun";

const EVENTS = [REP_SYNC_EVENT, REP_TEAM_EVENT, REP_DOWNLINK_EVENT, REP_INBOX_EVENT, REP_DEVICES_EVENT, REP_REQUESTS_CHANGED];
/** Shown at once; the rest one tap away. */
const FIRST = 4;

/** 🔔 «يحتاج انتباهك»: over the cards, one line for each thing that waits - who asks, whose phone is quiet or lacks devices (lib/repCards.ts). */
export function RepAttentionList({
  reps,
  accounts,
  requestsOpen,
  onRequests,
}: {
  reps: Representative[];
  accounts: StarlinkAccountSummary[];
  requestsOpen: boolean;
  /** Shows / hides the requests under this list. */
  onRequests: () => void;
}) {
  const [version, setVersion] = useState(0);
  const [all, setAll] = useState(false);
  useEffect(() => {
    const on = () => setVersion((n) => n + 1);
    for (const e of EVENTS) window.addEventListener(e, on);
    // «لم يتصل منذ…» comes with time alone
    const every = window.setInterval(on, 60_000);
    return () => {
      for (const e of EVENTS) window.removeEventListener(e, on);
      window.clearInterval(every);
    };
  }, []);

  const lines = useMemo(() => {
    const now = new Date();
    const here = new Map<string, string[]>();
    for (const a of accounts) {
      if (!a.representativeId || a.deletedAt || a.archivedAt) continue;
      const ids = here.get(a.representativeId);
      if (ids) ids.push(a.id);
      else here.set(a.representativeId, [a.id]);
    }
    const renewals = new Map<string, number>();
    const requests = new Map<string, number>();
    const add = (map: Map<string, number>, id: string, n: number) => void (n > 0 && map.set(id, (map.get(id) ?? 0) + n));
    for (const r of loadRenewRequests()) if (r.state === "open") add(renewals, r.repId, 1);
    for (const r of pendingRepRequests(loadRepRequests())) add(requests, r.repId, 1);
    for (const f of loadRepInbox().files) add(requests, f.repId, f.pendingCount);
    for (const f of loadRepDevicesInbox()) add(requests, f.repId, 1);
    const known = new Set(reps.map((r) => r.id));
    // (a request of a rep who was deleted still waits: under «مندوب محذوف»)
    const lost = [...new Set([...renewals.keys(), ...requests.keys()])].filter((id) => !known.has(id)).map((id) => ({ id, name: "مندوب محذوف" }));
    return repAttention(
      [...reps, ...lost].map((r) => ({
        repId: r.id,
        name: r.name,
        renewals: renewals.get(r.id) ?? 0,
        requests: requests.get(r.id) ?? 0,
        phone: known.has(r.id) ? repTrouble(repRow(r.id, here.get(r.id) ?? []), now) : null,
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version`: something of what is read from the phone changed
  }, [reps, accounts, version]);

  if (lines.length === 0) return null;
  const shown = all ? lines : lines.slice(0, FIRST);
  return (
    <section className="rep-attention" data-tour="rep-attention" aria-label="يحتاج انتباهك">
      <strong className="rep-attention-title">🔔 يحتاج انتباهك ({lines.length})</strong>
      <ul>
        {shown.map((l) => (
          <li key={`${l.repId}-${l.text}`}>
            <button type="button" aria-expanded={l.go === "requests" ? requestsOpen : undefined} onClick={() => (l.go === "requests" ? onRequests() : openRepSync(l.repId))}>
              <span>
                <b>{l.name}</b>: {l.text}
              </span>
              <span aria-hidden="true">{l.go === "requests" ? (requestsOpen ? "▴" : "▾") : "‹"}</span>
            </button>
          </li>
        ))}
      </ul>
      {lines.length > FIRST && (
        <button type="button" className="text-action" onClick={() => setAll((v) => !v)}>
          {all ? "أقل" : `عرض الكل (${lines.length})`}
        </button>
      )}
    </section>
  );
}
