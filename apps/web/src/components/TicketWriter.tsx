"use client";

import { useMemo, useState } from "react";
import { PartySheet } from "./AccountsSection";
import { TICKET_SCHEMA, TICKET_SYSTEM, ticketUserText, type DeviceFacts, type SupportTicket } from "@/lib/claudeAssist";
import { askClaudeJson } from "@/lib/claudeClient";
import { chatDeviceChoices } from "@/lib/chatDevices";
import { loadClientStore } from "@/lib/clientStore";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { demoAccounts } from "@/lib/demoData";
import { accountEmail } from "@/lib/dayActions";

/** 🎫 A new Starlink support ticket: the device, his words in Arabic → subject + body in French / English. */
export function TicketWriter({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [lang, setLang] = useState<"fr" | "en">("fr");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SupportTicket | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const devices = useMemo(() => loadDemoAccounts(demoAccounts), []);
  const clients = useMemo(() => loadClientStore(), []);
  const choices = useMemo(() => chatDeviceChoices(devices, (id) => clients[id]?.name, q, null, 8), [devices, clients, q]);
  const device = devices.find((d) => d.id === deviceId);

  async function write() {
    if (!device || !problem.trim()) return;
    setBusy(true);
    setNote("⏳ يكتب Claude التذكرة…");
    const facts: DeviceFacts = {
      name: device.name,
      email: accountEmail(device) || undefined,
      kit: device.kitNumber || undefined,
      status: device.serviceStatus || undefined,
      renewal: device.rechargeDate || undefined,
      balance: device.balanceDue ? `${device.balanceDue} ${device.currency ?? ""}`.trim() : undefined,
    };
    const r = await askClaudeJson<SupportTicket>({ system: TICKET_SYSTEM, user: ticketUserText(problem, facts, lang), schema: TICKET_SCHEMA as unknown as Record<string, unknown>, keys: ["subject", "body", "translation_ar"] });
    setBusy(false);
    if (r.ok) {
      setResult(r.value);
      setNote(null);
    } else setNote(`⚠️ ${r.message}`);
  }

  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      setNote("📋 نُسخ - الصقه في صفحة الدعم");
    } catch {
      setNote("تعذّر النسخ - حدّد النص بيدك");
    }
  };

  return (
    <PartySheet title="🎫 تذكرة دعم Starlink جديدة" onClose={onClose}>
      {!device ? (
        <>
          <input className="msg-input" placeholder="الجهاز: الاسم، الزبون، الإيميل، KIT" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          <div className="msg-list chat-picker">
            {choices.map((c) => (
              <button key={c.id} type="button" className="msg-item" onClick={() => setDeviceId(c.id)}>
                <span className="msg-item-label">{c.name}</span>
                {c.hint && <small className="msg-item-hint">{c.hint}</small>}
              </button>
            ))}
          </div>
        </>
      ) : !result ? (
        <>
          <p className="settings-hint">
            📡 {device.name}{" "}
            <button type="button" className="text-action" onClick={() => setDeviceId(null)}>
              تغيير
            </button>
          </p>
          <textarea className="msg-input" rows={4} placeholder="اكتب المشكلة بالعربية: مثلًا الطبق لا يتصل منذ 3 أيام، أعدنا تشغيله ولم يتغير شيء" value={problem} onChange={(e) => setProblem(e.target.value)} />
          <div className="chat-filters">
            {(["fr", "en"] as const).map((l) => (
              <button key={l} type="button" className={`chat-filter${lang === l ? " is-on" : ""}`} onClick={() => setLang(l)}>
                {l === "fr" ? "Français" : "English"}
              </button>
            ))}
          </div>
          <button type="button" className="dialog-primary" disabled={busy || !problem.trim()} onClick={() => void write()}>
            {busy ? "⏳ يكتب…" : "✍️ اكتب التذكرة"}
          </button>
        </>
      ) : (
        <>
          <p className="settings-hint">العنوان:</p>
          <p className="assistant-ticket" dir="auto">
            {result.subject}
          </p>
          <p className="settings-hint">النص:</p>
          <p className="assistant-ticket" dir="auto">
            {result.body}
          </p>
          <details>
            <summary className="settings-hint">🇸🇦 الترجمة للعربية (للتأكد)</summary>
            <p className="assistant-ticket">{result.translation_ar}</p>
          </details>
          <div className="call-server-actions">
            <button type="button" className="dialog-primary" onClick={() => void copy(`${result.subject}\n\n${result.body}`)}>
              📋 نسخ العنوان والنص
            </button>
            <button type="button" className="dialog-secondary" onClick={() => setResult(null)}>
              ✎ عدّل الوصف
            </button>
          </div>
        </>
      )}
      {note && <p className="settings-hint">{note}</p>}
    </PartySheet>
  );
}
