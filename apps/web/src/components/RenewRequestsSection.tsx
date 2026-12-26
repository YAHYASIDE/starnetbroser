"use client";

import { useEffect, useState } from "react";
import { loadCfConfig } from "@/lib/cfSync";
import { browserLinkStorage } from "@/lib/deviceLink";
import { decideRenewalRequest, loadRenewRequests, REP_DOWNLINK_EVENT } from "@/lib/repDownlinkRun";
import { loadRepSyncTokens } from "@/lib/repSyncRun";
import { loadRepresentativeStore } from "@/lib/repStore";
import type { RenewRequest } from "@/lib/repDownlink";

/**
 * 🔁 «طلبات التجديد» (his Dec 20 2026 decision): a rep's request on a device of his. «✅ تم التجديد» / «❌ رفض» (with a reason that reaches the
 * rep). A request changes no device and records no money - he renews the device himself, then taps ✅.
 */
export function RenewRequestsSection() {
  const [list, setList] = useState<RenewRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  useEffect(() => {
    const read = () => setList(loadRenewRequests());
    read();
    window.addEventListener(REP_DOWNLINK_EVENT, read);
    return () => window.removeEventListener(REP_DOWNLINK_EVENT, read);
  }, []);
  const open = list.filter((r) => r.state === "open");
  if (open.length === 0) return null;
  const reps = loadRepresentativeStore();

  async function decide(id: string, decision: "done" | "rejected") {
    setBusy(id);
    const cfg = loadCfConfig(browserLinkStorage());
    await decideRenewalRequest(id, decision, reason, cfg?.url && cfg.secret ? { url: cfg.url, secret: cfg.secret } : null, loadRepSyncTokens());
    setBusy(null);
    setRejecting(null);
    setReason("");
  }

  return (
    <section className="section renew-requests" data-tour="renew-requests">
      <h2 className="section-title">🔁 طلبات التجديد ({open.length})</h2>
      <ul className="party-card-list">
        {open.map((r) => (
          <li key={r.id} className="party-card">
            <strong>{reps[r.repId]?.name ?? "مندوب"} يطلب تجديد «{r.deviceName}»</strong>
            <small className="settings-hint">
              {r.customerName ? `الزبون: ${r.customerName} · ` : ""}
              {r.renewalDate ? `التجديد: ${r.renewalDate} · ` : ""}
              {r.status ? `الحالة: ${r.status}` : ""}
            </small>
            {rejecting === r.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void decide(r.id, "rejected");
                }}
              >
                <input placeholder="سبب الرفض (يصل للمندوب)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="dialog-actions">
                  <button type="button" className="dialog-secondary" onClick={() => setRejecting(null)}>إلغاء</button>
                  <button type="submit" className="dialog-danger" disabled={busy === r.id}>❌ رفض</button>
                </div>
              </form>
            ) : (
              <div className="dialog-actions">
                <button type="button" className="dialog-primary" disabled={busy === r.id} onClick={() => void decide(r.id, "done")}>✅ تم التجديد</button>
                <button type="button" className="dialog-secondary" disabled={busy === r.id} onClick={() => setRejecting(r.id)}>❌ رفض</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
