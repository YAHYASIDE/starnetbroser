"use client";

import type { StarlinkAccountSummary } from "@starnet/shared";
import { PartySheet } from "./AccountsSection";

/**
 * 🔗 «⚠️ مكرّر · دمج» (his Dec 11 2026 ask): the two registrations side by side - he picks the one to KEEP.
 * The other goes to the trash and its operations move to the kept one; the kept one loses the mark
 * (deviceTwins ignores trashed devices). Before, the button merged the card he tapped and the
 * confirm text made the choice confusing.
 */
export function DuplicateMergeSheet({
  account,
  twin,
  onKeep,
  onClose,
}: {
  account: StarlinkAccountSummary;
  twin: StarlinkAccountSummary;
  /** Called with the device to keep and the one to drop. */
  onKeep: (keep: StarlinkAccountSummary, drop: StarlinkAccountSummary) => void;
  onClose: () => void;
}) {
  const emailOf = (a: StarlinkAccountSummary) => (a.expectedEmail ?? "").trim();
  const sameEmail = Boolean(emailOf(account)) && emailOf(account).toLowerCase() === emailOf(twin).toLowerCase();
  const reason = sameEmail ? "نفس الإيميل" : "نفس رقم KIT";

  function keep(keepIt: StarlinkAccountSummary, dropIt: StarlinkAccountSummary) {
    if (
      !window.confirm(
        `سيبقى «${keepIt.name}» ويُنقل «${dropIt.name}» إلى سلة المحذوفات.\n\nكل عمليات «${dropIt.name}» تنتقل إلى «${keepIt.name}»، ويصبح «${keepIt.name}» عادياً بلا علامة مكرّر.\n\nيمكن استرجاع «${dropIt.name}» من السلة.`,
      )
    )
      return;
    onKeep(keepIt, dropIt);
  }

  const card = (a: StarlinkAccountSummary, other: StarlinkAccountSummary) => (
    <div className="dup-merge-card" key={a.id}>
      <strong className="dup-merge-name">{a.name}</strong>
      <span className="dup-merge-line">
        {emailOf(a) ? <bdi dir="ltr">{emailOf(a)}</bdi> : "بدون إيميل"}
      </span>
      {a.kitNumber ? (
        <span className="dup-merge-line">
          KIT: <bdi dir="ltr">{a.kitNumber}</bdi>
        </span>
      ) : null}
      <button type="button" className="dialog-primary" onClick={() => keep(a, other)}>
        ✓ ابقِ هذا
      </button>
    </div>
  );

  return (
    <PartySheet title="🔗 جهازان مكرّران" onClose={onClose}>
      <p className="settings-hint">
        {reason}. اختر الجهاز الذي تبقيه. الآخر يذهب إلى السلة، وتنتقل عملياته إلى الذي تبقيه.
      </p>
      {card(account, twin)}
      {card(twin, account)}
    </PartySheet>
  );
}
