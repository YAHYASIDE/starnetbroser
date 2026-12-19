"use client";

import { useEffect, useState } from "react";
import { PartySheet } from "./AccountsSection";
import { pendingFromHref, runOption, SEND_CHOICE_EVENT, type PendingChoice, type SendOption } from "@/lib/sendChoice";

/**
 * 📤 «الإرسال اختياري في كل مرة» (his Dec 19 2026 change): a rep's customer's message / statement / file asks which side gets it -
 * «📤 إلى المندوب lobn» (first) or «📤 إلى الزبون نفسه (مروان باب)». Nothing opens before he taps one; a side with no number is disabled
 * with the reason under it. One sheet for the whole app: the places that send only call `askRecipient` (or carry a `#starnet-send=`
 * link that a tap turns into this question) - lib/sendChoice.ts.
 */
export function SendChoiceHost() {
  const [pending, setPending] = useState<PendingChoice | null>(null);

  useEffect(() => {
    const onAsk = (e: Event) => setPending((e as CustomEvent<PendingChoice>).detail);
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const choice = pendingFromHref(a?.getAttribute("href"));
      if (!choice) return;
      e.preventDefault();
      setPending(choice);
    };
    window.addEventListener(SEND_CHOICE_EVENT, onAsk);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener(SEND_CHOICE_EVENT, onAsk);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  if (!pending) return null;
  const choose = (option: SendOption) => {
    const done = runOption(option);
    if (!done) return;
    pending.onChosen?.(option.to);
    setPending(null);
  };
  return (
    <PartySheet title={pending.title ?? "📤 إلى من تُرسل؟"} onClose={() => setPending(null)}>
      <div className="send-choice" data-tour="send-choice">
        <p className="settings-hint">الزبون مربوط بمندوب - الإرسال باختيارك في كل مرة، ولا يُرسل شيء قبل أن تختار.</p>
        {pending.options.map((option) => (
          <div key={option.to} className="send-choice-option">
            <button type="button" className={`party-action ${option.to === "rep" ? "party-action-primary" : ""}`} disabled={!!option.disabledNote} onClick={() => choose(option)}>
              {option.label}
            </button>
            {option.disabledNote && <small className="settings-hint send-choice-note">{option.disabledNote}</small>}
            {!option.disabledNote && option.hint && <small className="settings-hint">{option.hint}</small>}
          </div>
        ))}
      </div>
    </PartySheet>
  );
}
