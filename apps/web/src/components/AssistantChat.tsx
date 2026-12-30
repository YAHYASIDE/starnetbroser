"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PartySheet } from "./AccountsSection";
import { TICKET_SCHEMA, TICKET_SYSTEM, ticketUserText, type DeviceFacts, type SupportTicket } from "@/lib/claudeAssist";
import { askAssistant, askClaudeJson, hasClaudeKey } from "@/lib/claudeClient";
import { chatDeviceChoices } from "@/lib/chatDevices";
import { loadClientStore } from "@/lib/clientStore";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { demoAccounts } from "@/lib/demoData";
import { accountEmail } from "@/lib/dayActions";
import { useKeptState } from "@/lib/dataReload";
import { klasSystem } from "@/lib/klasKnowledge";
import { loadFacts } from "@/lib/klasMemory";
import { klasTools, type KlasEffects } from "@/lib/klasTools";
import { klasDataTool } from "@/lib/klasData";
import { klasLessonTools } from "@/lib/klasLessons";
import type { KlasScreen } from "@/lib/klasScreen";
import { loadKlasLog, undoKlasAction, type KlasAction } from "@/lib/klasLog";
import { localDay } from "@/lib/eveningSummary";
import { isRunningInAndroidApp, lessonPicture, listenVoice, listLessons, stopVoice, voiceOnDevice } from "@/lib/localBrowser";
import { voiceProblem } from "@/lib/voiceCommands";

interface AssistantTurn {
  role: "user" | "assistant";
  text: string;
  at: number;
  error?: boolean;
  /** what «كلاص» did in this answer («ما فعله كلاص» ids), each with «↩️ تراجع» */
  actions?: string[];
  whatsapp?: { link: string; to: string };
}

const KEY = "starnet.assistantChat";

/** What «كلاص» is doing, in his words, while it works. */
const TOOL_WORDS: Record<string, string> = {
  search_devices: "يبحث في الأجهزة",
  devices_overview: "يقرأ الأجهزة",
  find_customer: "يبحث عن الزبون",
  rep_statement: "يقرأ كشف المندوب",
  records_question: "يحسب من السجلات",
  today_report: "يقرأ تقرير اليوم",
  record_payment: "يسجّل الدفعة",
  add_expense: "يسجّل المصروف",
  add_reminder: "يضيف التذكير",
  remember_fact: "يحفظ ما قلت",
  prepare_whatsapp: "يجهّز رسالة واتساب",
  open_page: "يجهّز الصفحة",
  read_data: "يقرأ بياناتك",
  read_lessons: "يقرأ دروسك",
  look_at_step: "ينظر في صورة الخطوة",
};
const KEEP = 80;
/** How many past turns go with each message: enough to follow the conversation. */
const HISTORY = 24;

function loadTurns(): AssistantTurn[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? (v as AssistantTurn[]) : [];
  } catch {
    return [];
  }
}

function saveTurns(turns: AssistantTurn[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(turns.slice(-KEEP)));
  } catch {
    // storage full
  }
}

/**
 * 🎙️ «كلاص» - one free conversation with Claude (his Dec 29 2026: «أريد نموذجًا يفهم كل شيء، لا أريد شيئًا مرسومًا»).
 * Every word he types or says goes to the model with the conversation so far; it reads ALL his business data
 * (lib/klasTools.ts + lib/klasData.ts) and acts by itself (his «كل شيء وحده تمامًا»): each act shows under its answer with
 * «↩️ تراجع». Opened from 🎙️ (the floating button, «المزيد») and from the chat list. Kept on this phone only
 * (`starnet.assistantChat`). 🎫 writes a Starlink support ticket.
 */
export function AssistantChat({ onBack, onChanged, screen }: { onBack: () => void; onChanged?: () => void; screen?: KlasScreen | null }) {
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [text, setText] = useKeptState("assistant.text", "");
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [log, setLog] = useState<KlasAction[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.classList.add("chat-open");
    setTurns(loadTurns());
    setLog(loadKlasLog());
    if (isRunningInAndroidApp()) void voiceOnDevice().then(setCanListen);
    return () => document.documentElement.classList.remove("chat-open");
  }, []);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [turns, busy]);

  async function send(words?: string) {
    const q = (words ?? text).trim();
    if (!q || busy) return;
    const next = [...turns, { role: "user" as const, text: q, at: Date.now() }];
    setTurns(next);
    saveTurns(next);
    setText("");
    setNote(null);
    setBusy(true);
    const history = next.filter((t) => !t.error).slice(-HISTORY).map((t) => ({ role: t.role, text: t.text }));
    while (history.length && history[0]!.role !== "user") history.shift();
    const started = new Date().toISOString();
    const effects: KlasEffects = { calls: [], changed: false };
    const tools = [...klasTools(effects), klasDataTool(), ...klasLessonTools(listLessons, lessonPicture)];
    // ⚡ his «بطيء جدًا» (Dec 30 2026): low effort = fewer, grouped reads and a short answer; what it is reading shows live
    const r = await askAssistant(klasSystem(loadFacts(), localDay(new Date()), screen), history, tools, {
      maxIterations: 10,
      effort: "low",
      onTool: (name) => setWorking(TOOL_WORDS[name] ?? "يقرأ البيانات"),
    });
    setWorking(null);
    const actions = loadKlasLog().filter((a) => a.at >= started).map((a) => a.id);
    const answer: AssistantTurn = r.ok
      ? { role: "assistant", text: r.value, at: Date.now(), ...(actions.length ? { actions } : {}), ...(effects.whatsapp ? { whatsapp: { link: effects.whatsapp.link, to: effects.whatsapp.to } } : {}) }
      : { role: "assistant", text: `⚠️ ${r.message}`, at: Date.now(), error: true };
    const answered = [...next, answer];
    setTurns(answered);
    saveTurns(answered);
    setLog(loadKlasLog());
    setBusy(false);
    if (effects.changed) onChanged?.();
    if (effects.whatsapp) window.open(effects.whatsapp.link, "_blank", "noopener,noreferrer");
  }

  async function listen() {
    if (listening) return void stopVoice();
    setListening(true);
    setNote("🔴 أستمع… تكلّم ثم توقّف");
    const heard = await listenVoice();
    setListening(false);
    if (heard.text) return void send(heard.text);
    setNote(voiceProblem(heard.error));
  }

  function undo(id: string) {
    if (!undoKlasAction(id)) return;
    setLog(loadKlasLog());
    onChanged?.();
  }

  const byId = new Map(log.map((a) => [a.id, a]));

  return (
    <main className="home chat-page chat-conversation">
      <div className="chat-head">
        <button type="button" className="chat-back" onClick={onBack} aria-label="رجوع">
          →
        </button>
        <span className="chat-avatar chat-avatar-sm" aria-hidden="true">
          🎙️
        </span>
        <span className="chat-head-text">
          <strong>كلاص</strong>
          <small>{!hasClaudeKey() ? "ضع مفتاح Claude في الإعدادات" : screen ? "👁️ يرى صفحتك · يقرأ كل بياناتك وينفّذ" : "يفهم ما تقول، يقرأ كل بياناتك، وينفّذ"}</small>
        </span>
        <button type="button" className="chat-call" onClick={() => setTicket(true)} aria-label="تذكرة دعم جديدة">
          🎫
        </button>
      </div>
      <div className="chat-messages chat-wallpaper" ref={listRef}>
        {turns.length === 0 && (
          <p className="chat-day">
            كلّمني كما تكلّم شخصًا: اسأل عن أي شيء في عملك أو اطلب أي عمل - أسجّل وأكتب وأجهّز رسائل واتساب وأذكّرك.
          </p>
        )}
        {turns.map((t, i) => (
          <div key={i} className="chat-row-wrap">
            <div className={`chat-bubble${t.role === "user" ? " is-mine" : ""}`}>
              <p className="chat-text assistant-text">{t.text}</p>
              {t.actions?.map((id) => {
                const a = byId.get(id);
                if (!a) return null;
                return (
                  <span key={id} className="klas-act">
                    <bdi>{a.undoneAt ? `↩️ تراجعت: ${a.text}` : `✅ ${a.text}`}</bdi>
                    {a.undo && !a.undoneAt && (
                      <button type="button" className="text-action" onClick={() => undo(id)}>
                        ↩️ تراجع
                      </button>
                    )}
                  </span>
                );
              })}
              {t.whatsapp && (
                <button type="button" className="chat-device" onClick={() => window.open(t.whatsapp!.link, "_blank", "noopener,noreferrer")}>
                  📤 واتساب «<bdi>{t.whatsapp.to}</bdi>» - اضغط إرسال هناك
                </button>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="chat-day">⏳ {working ? `${working}…` : "كلاص يفكّر…"}</p>}
        {note && <p className="chat-day">{note}</p>}
      </div>
      <form
        className="chat-compose"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div className="chat-field">
          <textarea className="chat-input" rows={1} placeholder="كلّم كلاص…" aria-label="كلّم كلاص" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        {canListen && !text.trim() ? (
          <button type="button" className="chat-send" aria-label={listening ? "أوقف الاستماع" : "تكلّم"} disabled={busy} onClick={() => void listen()}>
            {listening ? "⏹" : "🎤"}
          </button>
        ) : (
          <button type="submit" className="chat-send" aria-label="إرسال" disabled={busy || !text.trim()}>
            ➤
          </button>
        )}
      </form>
      {ticket && <TicketWriter onClose={() => setTicket(false)} />}
    </main>
  );
}

/** 🎫 A new Starlink support ticket: the device, his words in Arabic → subject + body in French / English. */
function TicketWriter({ onClose }: { onClose: () => void }) {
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
