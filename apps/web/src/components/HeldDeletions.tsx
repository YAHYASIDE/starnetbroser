"use client";

import { useEffect, useRef, useState } from "react";
import { DEVICE_LINK_EVENT, DEVICE_LINK_NOW_EVENT } from "@/components/DeviceLinkRunner";
import { bringBackHeld, cfOn } from "@/lib/cfSync";
import { requestDataReload, useKeptState } from "@/lib/dataReload";
import { browserLinkStorage, confirmHeldDeletion, loadLinkState } from "@/lib/deviceLink";
import type { HeldDeletion } from "@/lib/deviceSync";
import { storeName } from "@/lib/storeNames";

/**
 * 🛑 His word about many records that vanished here at once: «↩️ لا، أعدها» takes them back from the team (Cloudflare holds them: nothing of it was
 * sent), «نعم، حذفتها» lets the deletion go out to every phone. `onAnswer` gets what came of it (`back`: records came in - the page reads again).
 */
export function HeldAnswers({ held, disabled, onAnswer }: { held: HeldDeletion; disabled?: boolean; onAnswer: (done: boolean, message: string, back: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  async function back() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    const got = await bringBackHeld(browserLinkStorage(), held.k).catch(() => ({ ok: false, n: 0, message: "تعذّر الآن - أعد المحاولة" }));
    running.current = false;
    setBusy(false);
    onAnswer(got.ok, got.ok ? `✓ عاد من الفريق: ${got.n} في «${storeName(held.k)}»` : `⚠️ ${got.message}`, got.ok);
  }

  function deleted() {
    if (!window.confirm(`حذف ${held.count} من «${storeName(held.k)}» من كل هواتف الفريق أيضًا؟`)) return;
    confirmHeldDeletion(browserLinkStorage(), held.k);
    window.dispatchEvent(new Event(DEVICE_LINK_NOW_EVENT));
    onAnswer(true, "✓ يصل الحذف إلى الفريق الآن", false);
  }

  return (
    <div className="link-actions">
      {cfOn(browserLinkStorage()) && (
        <button type="button" className="dialog-primary" disabled={busy || disabled} onClick={() => void back()}>
          {busy ? "⏳ تعود من الفريق…" : "↩️ لا، أعدها من الفريق"}
        </button>
      )}
      <button type="button" className="dialog-secondary" disabled={busy || disabled} onClick={deleted}>
        🗑️ نعم، حذفتها أنا
      </button>
    </div>
  );
}

/** Every store of this phone that lost many records at once and waits for his word (`only`: these stores alone). Nothing waits = nothing shown. */
export function HeldDeletions({ only }: { only?: readonly string[] }) {
  const [held, setHeld] = useState<HeldDeletion[]>([]);
  // (what he reads after his answer stays when the page reads its data again)
  const [message, setMessage] = useKeptState<string | null>("held-deletions", null);
  useEffect(() => {
    const read = () => setHeld(loadLinkState(browserLinkStorage()).held);
    read();
    window.addEventListener(DEVICE_LINK_EVENT, read);
    return () => window.removeEventListener(DEVICE_LINK_EVENT, read);
  }, []);
  const shown = held.filter((h) => !only || only.includes(h.k));
  if (shown.length === 0 && !message) return null;
  return (
    <div className="held-deletions" data-tour="held-deletions">
      {shown.map((h) => (
        <div key={h.k} className="link-leave" role="alert">
          <p>
            🛑 اختفى {h.count} من {h.total} في «{storeName(h.k)}» من هذا الهاتف دفعة واحدة. لم يُحذف شيء عند الفريق ولا المندوبين. هل حذفتها أنت؟
          </p>
          <HeldAnswers
            held={h}
            onAnswer={(done, text, back) => {
              setMessage(text);
              if (done) setHeld((list) => list.filter((x) => x.k !== h.k));
              if (back) window.setTimeout(requestDataReload, 50);
            }}
          />
        </div>
      ))}
      {message && (
        <p className="link-result" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
