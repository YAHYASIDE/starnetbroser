"use client";

import { useState } from "react";
import { PartySheet } from "./AccountsSection";
import { loadMailForwards, markRouted, removeMailForward, routingReminder, routingRule, saveMailForwards, setMailForward, type MailForward } from "@/lib/mailForward";

/**
 * 📨 «حوّل بريده إلى…» (his Dec 16 2026 decision): the customer sent his personal address - kept on the device, with the rule to add in
 * Cloudflare Email Routing (the routing itself is done there) and a tick when it's done. Only for a device on his own domain.
 */
export function MailForwardSheet({ device, deviceMail, onClose }: { device: { id: string; name: string }; deviceMail: string; onClose: () => void }) {
  const [forward, setForward] = useState<MailForward | undefined>(() => loadMailForwards()[device.id]);
  const [text, setText] = useState(forward?.to ?? "");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function save() {
    const result = setMailForward(loadMailForwards(), device.id, text, new Date().toISOString());
    if (!result.ok) return setError(result.reason === "own" ? "هذا بريد على نطاقنا - اكتب بريد الزبون الشخصي" : "اكتب بريدًا صحيحًا مثل name@gmail.com");
    saveMailForwards(result.store);
    setForward(result.store[device.id]);
    setError(null);
  }

  function toggleRouted() {
    if (!forward) return;
    const next = markRouted(loadMailForwards(), device.id, !forward.routedAt, new Date().toISOString());
    saveMailForwards(next);
    setForward(next[device.id]);
  }

  function remove() {
    if (!window.confirm("إلغاء حفظ البريد الشخصي لهذا الجهاز؟ (لا يحذف التحويل من Cloudflare - احذفه هناك.)")) return;
    saveMailForwards(removeMailForward(loadMailForwards(), device.id));
    setForward(undefined);
    setText("");
  }

  async function copyRule() {
    if (!forward) return;
    try {
      await navigator.clipboard.writeText(routingRule(deviceMail, forward));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("انسخ:", routingRule(deviceMail, forward));
    }
  }

  return (
    <PartySheet title={`📨 تحويل بريد ${device.name}`} onClose={onClose}>
      <p className="settings-hint">
        بريد الجهاز <bdi dir="ltr">{deviceMail}</bdi> على نطاقنا. حين يرسل الزبون بريده الشخصي اكتبه هنا، ثم أضف التحويل في Cloudflare.
      </p>
      <label className="tool-field">
        <span>بريد الزبون الشخصي</span>
        <input className="search-input" type="email" dir="ltr" inputMode="email" autoComplete="off" placeholder="name@gmail.com" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {error && <span className="account-card-alert ledger-form-error">{error}</span>}
      <div className="settings-actions">
        <button type="button" className="dialog-primary" onClick={save} disabled={!text.trim()}>
          💾 حفظ
        </button>
        {forward && (
          <button type="button" className="dialog-secondary" onClick={remove}>
            🗑 إلغاء
          </button>
        )}
      </div>
      {forward && (
        <div className="mail-forward-todo" data-tour="mail-forward-todo">
          <strong>{forward.routedAt ? "✅ التحويل مضاف في Cloudflare" : "⏳ بقي أن تضيف التحويل في Cloudflare"}</strong>
          <ol className="settings-hint">
            {routingReminder(deviceMail, forward).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <div className="settings-actions">
            <button type="button" className="dialog-secondary" onClick={() => void copyRule()}>
              {copied ? "✓ نُسخ" : "📋 انسخ السطر"}
            </button>
            <button type="button" className="dialog-primary" onClick={toggleRouted}>
              {forward.routedAt ? "↩️ لم يُضف بعد" : "✅ أضفته"}
            </button>
          </div>
        </div>
      )}
    </PartySheet>
  );
}
