"use client";

import { useMemo, useState } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { PartySheet } from "./AccountsSection";
import type { RepresentativeStore } from "@/lib/repStore";
import { accountTargetResolver, noLinkText, targetLabel } from "@/lib/repMessageTarget";
import { groupTravelByOwner, loadTravelSent, markTravelSent, needsTravelRegistration, travelDueArabic, travelRouteLink } from "@/lib/travelRegistration";

/** 🛂 The devices that need the travel registration, each with its WhatsApp message ready - after
 * a «كشف توثيق» (`checked`: how many were checked) or from the home «🛂 تحتاج توثيق» button (all of
 * them, any time: add a number, come back, send). A device leaves the list by itself once Starlink
 * no longer shows the banner. */
export function TravelCheckSheet({
  label,
  ids,
  skipped = 0,
  checked = true,
  accounts,
  reps,
  phoneFor,
  onDone,
  onClose,
}: {
  label: string;
  ids: string[];
  skipped?: number;
  checked?: boolean;
  accounts: StarlinkAccountSummary[];
  /** 👥 His devices apart from each rep's. */
  reps: RepresentativeStore;
  phoneFor: (account: StarlinkAccountSummary) => string | undefined;
  /** ✅ «اكتمل التوثيق» - takes the device out of the list (and tells its rep). */
  onDone?: (account: StarlinkAccountSummary) => void;
  onClose: () => void;
}) {
  // 🤝 A rep's customer: the travel message goes to the rep's WhatsApp (his Dec 16 2026 decision).
  const targetOf = useMemo(() => accountTargetResolver(), []);
  const [sent, setSent] = useState<Record<string, string>>(() => loadTravelSent());
  const found = ids
    .map((id) => accounts.find((a) => a.id === id))
    .filter((a): a is StarlinkAccountSummary => Boolean(a) && needsTravelRegistration(a!));
  return (
    <PartySheet title={`🛂 ${checked ? "كشف توثيق" : "الأجهزة التي تحتاج توثيق"}${label ? ` - ${label}` : ""}`} onClose={onClose}>
      <p className="sync-choice-hint">
        {checked ? `فُحص ${ids.length} جهاز · ` : ""}يحتاج توثيق: {found.length}
        {skipped > 0 && ` · لم يُفحص ${skipped}`}
      </p>
      {found.length === 0 ? (
        <p className="sync-choice-hint">✅ لا جهاز يحتاج توثيقًا.</p>
      ) : (
        groupTravelByOwner(found, reps).map((group) => (
          <div key={group.key} className="travel-group">
            <h3 className={`travel-group-title${group.key === "mine" ? "" : " travel-group-rep"}`}>
              {group.label} <small>({group.accounts.length})</small>
            </h3>
            <div className="day-sheet-rows">
              {group.accounts.map((account) => {
                const phone = phoneFor(account);
                const target = targetOf(account);
                const link = travelRouteLink(account, phone, target);
                return (
                  <div key={account.id} className={`day-sheet-row${account.representativeId ? " travel-row-rep" : ""}`}>
                    <span>
                      {account.name}
                      <small> · قبل {travelDueArabic(account.travelRegistrationDue)}</small>
                      {sent[account.id] && <small className="day-sheet-ok"> · ✓ أُرسل</small>}
                      <br />
                      <small dir="ltr">{account.expectedEmail || account.starlinkAccountEmail || "—"}</small>
                      {!phone && <small> · بلا رقم - تختار الزبون في واتساب</small>}
                    </span>
                    <span className="travel-row-actions">
                      {link ? (
                        <a
                          className="day-sheet-wa"
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setSent(markTravelSent(account.id))}
                        >
                          {target.kind === "customer" ? "واتساب" : targetLabel(target, "")}
                        </a>
                      ) : (
                        <small className="day-sheet-muted">{noLinkText(target, "")}</small>
                      )}
                      {onDone && (
                        <button
                          type="button"
                          className="travel-done"
                          onClick={() => {
                            if (window.confirm(`اكتمل توثيق «${account.name}»؟ يخرج من القائمة${account.representativeId ? " ويصل إشعار لمندوبه" : ""}.`)) onDone(account);
                          }}
                        >
                          ✅ اكتمل
                        </button>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}
    </PartySheet>
  );
}
