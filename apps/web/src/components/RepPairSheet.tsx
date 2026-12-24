"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { ageWords } from "@/lib/repDownlink";
import { makeRepPair, pairState } from "@/lib/repPair";
import { REP_TEAM_NOW_EVENT } from "@/lib/repSyncStore";
import { loadRepresentativeStore } from "@/lib/repStore";
import { buildWhatsAppLink } from "@/lib/whatsapp";

/** The messages made since the app was opened: the sheet opened again shows the same one (a new code closes the one before). */
const made = new Map<string, { message: string; exp: string }>();
const WATCH_MS = 8_000;

const hourOf = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * 🔗 «اربط هاتفه» (his Dec 24 2026 «بدون البوت»): one message for the rep on WhatsApp - he copies it, pastes it in his app, and his devices arrive
 * by themselves (lib/repPair.ts). The sheet waits with the operator and says when his phone took it.
 */
export function RepPairSheet({ repId, linkedNow, onClose }: { repId: string; /** His phone works on the link now. */ linkedNow?: boolean; onClose: () => void }) {
  const rep = loadRepresentativeStore()[repId];
  const name = rep?.name ?? "المندوب";
  const [pair, setPair] = useState(() => {
    const have = made.get(repId);
    return have && Date.parse(have.exp) > Date.now() ? have : null;
  });
  /** A message made before (from another phone, or before the app was closed) that his phone did not use yet. */
  const [older, setOlder] = useState<string | null>(null);
  const [takenAt, setTakenAt] = useState<string | null>(null);
  const [elsewhere, setElsewhere] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  const make = useCallback(
    async (renew = false) => {
      setBusy(true);
      setError(null);
      setElsewhere(false);
      const got = await makeRepPair(repId, { renew }).catch(() => ({ ok: false as const, message: "تعذّر إنشاء الكود - أعد المحاولة" }));
      setBusy(false);
      if (!got.ok) {
        setError(got.message);
        setElsewhere("elsewhere" in got && got.elsewhere === true);
        return;
      }
      made.set(repId, { message: got.message, exp: got.exp });
      setPair({ message: got.message, exp: got.exp });
      setOlder(null);
      setTakenAt(null);
      // his devices are put on the server now, so they are there when he pastes it
      window.dispatchEvent(new Event(REP_TEAM_NOW_EVENT));
    },
    [repId],
  );

  useEffect(() => {
    if (started.current || pair) return;
    started.current = true;
    void (async () => {
      setBusy(true);
      const waiting = await pairState(repId).catch(() => null);
      setBusy(false);
      if (waiting && !waiting.takenAt && Date.parse(waiting.exp) > Date.now()) setOlder(waiting.exp);
      // a phone that works needs no new code: only when he asks for it
      else if (!linkedNow) await make();
    })();
  }, [repId, pair, linkedNow, make]);

  // ⏳ → ✓ his phone took it
  useEffect(() => {
    if (!pair || takenAt) return;
    const look = async () => {
      if (document.visibilityState !== "visible") return;
      const now = await pairState(repId).catch(() => null);
      if (now?.takenAt && now.exp === pair.exp) {
        setTakenAt(now.takenAt);
        made.delete(repId);
        window.dispatchEvent(new Event(REP_TEAM_NOW_EVENT));
      }
    };
    const id = window.setInterval(() => void look(), WATCH_MS);
    return () => window.clearInterval(id);
  }, [pair, takenAt, repId]);

  async function copy() {
    if (!pair) return;
    try {
      await navigator.clipboard.writeText(pair.message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("انسخ الرسالة:", pair.message);
    }
  }

  const link = pair ? buildWhatsAppLink(rep?.phone, pair.message) : null;
  return (
    <PartySheet title={`🔗 اربط هاتف ${name}`} onClose={onClose}>
      {takenAt ? (
        <div className="link-verdict link-verdict-ok" role="status">
          <strong>✓ رُبط هاتف {name} ({ageWords(takenAt)}) - أجهزته في الطريق إليه</strong>
        </div>
      ) : pair ? (
        <>
          <p className="settings-hint">أرسلها له: ينسخها ويلصقها في تطبيقه، فتصله أجهزته وحدها. بلا بوت وبلا ملف.</p>
          <pre className="activation-preview rep-pair-preview" dir="rtl">
            {pair.message}
          </pre>
          <div className="activation-actions">
            <button type="button" className="dialog-primary" onClick={() => window.open(link ?? `https://wa.me/?text=${encodeURIComponent(pair.message)}`, "_blank", "noopener,noreferrer")}>
              💬 {link ? `واتساب ${name}` : "واتساب"}
            </button>
            <button type="button" className="dialog-secondary" onClick={() => void copy()}>
              {copied ? "✓ نُسخت" : "📋 نسخ"}
            </button>
          </div>
          <p className="settings-hint">
            ⏳ ينتظر أن يلصقها في تطبيقه - تعمل حتى <bdi dir="ltr">{hourOf(pair.exp)}</bdi> ولهاتف واحد فقط.
          </p>
          <p className="settings-hint">📱 هاتف جديد؟ يطلب التطبيق «كود التفعيل» أول مرة، وتعطيه له أنت.</p>
          {!link && <p className="settings-hint">لا رقم واتساب مسجّل له - تختار محادثته في واتساب.</p>}
        </>
      ) : busy ? (
        <p className="settings-hint">⏳ يجهّز رسالة الربط…</p>
      ) : (
        <>
          {older && (
            <p className="settings-hint">
              أُرسلت له رسالة ربط من قبل ولم يلصقها بعد، وتعمل حتى <bdi dir="ltr">{hourOf(older)}</bdi>. الرسالة الجديدة توقف السابقة.
            </p>
          )}
          {!older && linkedNow && !error && <p className="settings-hint">هاتفه مربوط ويعمل. اصنع رسالة جديدة فقط إن غيّر هاتفه أو أعاد تثبيت التطبيق - والهاتف القديم يتوقف حين يلصقها في الجديد.</p>}
          {error && <p className="link-verdict link-verdict-bad">⚠️ {error}</p>}
          {elsewhere ? (
            <button
              type="button"
              className="dialog-secondary"
              onClick={() => {
                if (window.confirm(`ربط جديد لـ${name}؟ يتوقف هاتفه حتى يلصق الرسالة الجديدة.`)) void make(true);
              }}
            >
              اصنع ربطًا جديدًا رغم ذلك
            </button>
          ) : (
            <button type="button" className="dialog-primary" onClick={() => void make()}>
              {error ? "🔄 أعد المحاولة" : "🔗 اصنع رسالة ربط جديدة"}
            </button>
          )}
        </>
      )}
    </PartySheet>
  );
}
