"use client";

import { clientHint, loadClientNumbers } from "@/lib/clientNumbers";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { StarlinkAccountSummary } from "@starnet/shared";
import { PartySheet } from "@/components/AccountsSection";
import { ReminderSheet } from "@/components/ReminderSheet";
import { SearchSelect } from "@/components/SearchSelect";
import { TicketWriter } from "@/components/TicketWriter";
import { AGENT_EVENT, loadAgentSettings } from "@/lib/whatsappAgentLink";
import { DESK_EVENT, loadHandoffs, openHandoffs } from "@/lib/agentDesk";
import { loadClientStore, type ClientStore } from "@/lib/clientStore";
import { formatRelativeTime } from "@/lib/date";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { reminderWhenLabel } from "@/lib/deviceReminders";
import {
  deleteFollowUp,
  FOLLOW_UPS_ROUTE,
  parseFollowUp,
  reminderNote,
  reminderOf,
  reminderTarget,
  saveFollowUp,
  setTurn,
  sortFollowUps,
  TURN_LABELS,
  updateFollowUps,
  whereStopped,
  WITH_LABELS,
  type FollowInput,
  type FollowTurn,
  type FollowUp,
} from "@/lib/followUps";
import { homeOpenHref } from "@/lib/homeActions";
import { matches } from "@/lib/homeInsights";
import { loadMyReminders, remindFollowUp, updateMyReminders } from "@/lib/myReminders";
import { byName } from "@/lib/searchOptions";
import { SAME_PAGE_ROUTE_EVENT } from "@/lib/shortcuts";
import { useFollowUps } from "@/lib/useFollowUps";
import { useMyReminders } from "@/lib/useMyReminders";
import { buildWhatsAppLink } from "@/lib/whatsapp";

type Filter = "all" | FollowTurn;
const FULL = "ذاكرة الهاتف ممتلئة - لم يُحفظ";

/** A closed conversation reminds of nothing. */
function dropReminder(f: FollowUp) {
  if (reminderOf(loadMyReminders(), f.id)) updateMyReminders((list) => remindFollowUp(list, { ...reminderTarget(f), at: null, note: "", followId: f.id }));
}

/** 💬 «المتابعات» (his Dec 31 2026 ask): every conversation still open, with Starlink's support or a customer - where it stopped, what comes next,
 * when to be reminded. Logic: lib/followUps.ts; «كلاص» writes them after «💬 رد عليه» (lib/klasReply.ts). */
export default function FollowUpsPage() {
  const list = useFollowUps();
  const reminders = useMyReminders();
  const [devices, setDevices] = useState<StarlinkAccountSummary[]>([]);
  const [clients, setClients] = useState<ClientStore>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [ticket, setTicket] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<FollowUp | "new" | null>(null);
  const [remind, setRemind] = useState<FollowUp | null>(null);
  const [agent, setAgent] = useState<{ state: string; waiting: number } | null>(null);

  useEffect(() => {
    setDevices(loadDemoAccounts([]).filter((a) => !a.deletedAt));
    setClients(loadClientStore());
    const readAgent = () => {
      const s = loadAgentSettings();
      setAgent({ state: !s.on ? "متوقف" : s.everyone ? "يعمل" : "تجربة على أرقامك فقط", waiting: openHandoffs(loadHandoffs()).length });
    };
    readAgent();
    const show = (search: string) => {
      const id = parseFollowUp(search);
      if (id) setOpenId(id);
    };
    show(window.location.search);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
    const onRoute = (e: Event) => {
      const route = String((e as CustomEvent).detail ?? "");
      if (route.startsWith(`${FOLLOW_UPS_ROUTE}?`)) show(route.slice(FOLLOW_UPS_ROUTE.length));
    };
    window.addEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
    window.addEventListener(AGENT_EVENT, readAgent);
    window.addEventListener(DESK_EVENT, readAgent);
    return () => {
      window.removeEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
      window.removeEventListener(AGENT_EVENT, readAgent);
      window.removeEventListener(DESK_EVENT, readAgent);
    };
  }, []);

  const deviceById = useMemo(() => new Map(devices.map((d) => [d.id, d])), [devices]);
  const nameOf = (f: FollowUp) => (f.deviceId && deviceById.get(f.deviceId)?.name) || (!f.deviceId && f.clientId && clients[f.clientId]?.name) || f.name || "بلا اسم";
  const sorted = useMemo(() => sortFollowUps(list), [list]);
  const count = (t: FollowTurn) => list.filter((f) => f.turn === t).length;
  const shown = sorted.filter((f) => (filter === "all" ? query.trim() !== "" || f.turn !== "done" : f.turn === filter) && (!query.trim() || matches(query, nameOf(f), f.clientId ? clients[f.clientId]?.name : "", f.problem, f.goal, f.ticket)));
  const chosen = openId ? list.find((f) => f.id === openId) : undefined;

  return (
    <main className="home follow-page">
      <div className="session-header">
        <Link href="/" className="btn-link">
          ← رجوع
        </Link>
        <h1 className="section-title">💬 المتابعات</h1>
      </div>

      {agent && (
        <Link href="/agent" className="follow-agent">
          <span>
            🤖 الرد الآلي على الزبائن في واتساب: <b>{agent.state}</b>
          </span>
          <span>{agent.waiting > 0 ? `👨‍💼 ${agent.waiting} ينتظرون ردك` : "فتح"}</span>
        </Link>
      )}

      <button type="button" className="dialog-primary" data-tour="follow-new" onClick={() => setForm("new")}>
        ＋ متابعة جديدة
      </button>
      <button type="button" className="dialog-secondary" data-tour="ticket-writer" onClick={() => setTicket(true)}>
        🎫 اكتب تذكرة لدعم ستارلينك
      </button>
      <input className="search-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث بالجهاز أو الزبون أو المشكلة أو رقم التذكرة" aria-label="بحث في المتابعات" />
      <div className="tool-chips" role="group" aria-label="تصفية المتابعات">
        {(
          [
            ["all", `المفتوحة (${count("us") + count("them")})`],
            ["us", `🟠 دورنا (${count("us")})`],
            ["them", `🔵 ننتظرهم (${count("them")})`],
            ["done", `✅ انتهت (${count("done")})`],
          ] as [Filter, string][]
        ).map(([f, label]) => (
          <button key={f} type="button" aria-pressed={filter === f} className={`tool-chip${filter === f ? " tool-chip-on" : ""}`} onClick={() => setFilter(f)}>
            {label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="empty-state">
          {list.length === 0 || (filter === "all" && !query.trim())
            ? "لا محادثة مفتوحة. افتح محادثة الدعم أو الزبون، اضغط «كلاص» ثم «💬 رد عليه»، فتُحفظ هنا وحدها."
            : "لا نتيجة"}
        </p>
      ) : (
        <ul className="follow-list">
          {shown.map((f) => {
            const r = reminderOf(reminders, f.id);
            return (
              <li key={f.id}>
                <button type="button" className={`follow-card follow-${f.turn}`} onClick={() => setOpenId(f.id)}>
                  <span className="follow-top">
                    <strong>
                      {f.with === "support" ? "🛰️" : "👤"} <bdi>{nameOf(f)}</bdi>
                    </strong>
                    <small>{TURN_LABELS[f.turn]}</small>
                  </span>
                  <span className="follow-clip" dir="auto">{f.problem}</span>
                  {f.turn !== "done" && f.next && (
                    <span className="follow-clip follow-next" dir="auto">
                      ➡️ {f.next}
                    </span>
                  )}
                  <small className={r && r.at <= Date.now() ? "follow-due" : "author-mark"}>
                    {r ? `⏰ ${reminderWhenLabel({ at: r.at, fired: false }, Date.now())} · ` : ""}
                    {formatRelativeTime(f.updatedAt)}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {chosen && (
        <FollowSheet
          f={chosen}
          name={nameOf(chosen)}
          client={chosen.clientId ? clients[chosen.clientId] : undefined}
          hasDevice={Boolean(chosen.deviceId && deviceById.has(chosen.deviceId))}
          reminder={reminderOf(reminders, chosen.id)?.at}
          onRemind={() => setRemind(chosen)}
          onEdit={() => setForm(chosen)}
          onClose={() => setOpenId(null)}
        />
      )}
      {form && <FollowForm old={form === "new" ? null : form} devices={devices} clients={clients} onClose={() => setForm(null)} onSaved={(f, fresh) => (setForm(null), fresh ? setRemind(f) : setOpenId(f.id))} />}
      {remind && <ReminderSheet {...reminderTarget(remind)} name={nameOf(remind)} follow={{ id: remind.id, note: reminderNote(remind) }} onClose={() => setRemind(null)} />}
      {ticket && <TicketWriter onClose={() => setTicket(false)} />}
    </main>
  );
}

function FollowSheet({
  f,
  name,
  client,
  hasDevice,
  reminder,
  onRemind,
  onEdit,
  onClose,
}: {
  f: FollowUp;
  name: string;
  client?: { name: string; phone?: string };
  hasDevice: boolean;
  reminder?: number;
  onRemind: () => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("");
  const chat = f.with === "customer" ? buildWhatsAppLink(client?.phone, f.reply) : null;
  const turn = (t: FollowTurn) => {
    if (!updateFollowUps((list) => setTurn(list, f.id, t))) return setMessage(`⚠️ ${FULL}`);
    if (t === "done") dropReminder(f);
  };

  return (
    <PartySheet title={`💬 ${name}`} onClose={onClose}>
      <div className="tool-form follow-sheet">
        <p className={`follow-state follow-${f.turn}`} dir="auto">
          <b>{TURN_LABELS[f.turn]}</b>
          {f.turn !== "done" && <span>{whereStopped(f)}</span>}
        </p>
        <dl className="follow-facts">
          {(
            [
              ["مع", WITH_LABELS[f.with]],
              ["الزبون", f.deviceId ? client?.name : undefined],
              ["المشكلة", f.problem],
              ["نريد", f.goal],
              ["رقم التذكرة", f.ticket],
              ["الخطوة التالية", f.turn === "done" ? undefined : f.next],
            ] as [string, string | undefined][]
          )
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd dir="auto">{v}</dd>
              </div>
            ))}
        </dl>

        {f.turn !== "done" && f.with === "support" && hasDevice && (
          <Link href={homeOpenHref(f.deviceId!)} className="dialog-primary follow-go">
            ▶️ أكمل: افتح متصفح الجهاز
          </Link>
        )}
        {f.turn !== "done" && chat && (
          <a href={chat} target="_blank" rel="noopener noreferrer" className="dialog-primary follow-go">
            ▶️ أكمل: افتح واتساب الزبون
          </a>
        )}
        {f.turn !== "done" && f.reply && (
          <div className="follow-reply">
            <p dir="auto">{f.reply}</p>
            <button
              type="button"
              className="dialog-secondary"
              onClick={() =>
                void navigator.clipboard
                  .writeText(f.reply!)
                  .then(() => setMessage("✓ نُسخ الرد"))
                  .catch(() => setMessage("لم يُنسخ - اضغط على النص مطولًا"))
              }
            >
              📋 انسخ الرد
            </button>
          </div>
        )}
        {message && <p className="settings-hint">{message}</p>}

        <div className="reminder-actions follow-actions">
          {f.turn === "done" ? (
            <button type="button" onClick={() => turn("us")}>
              ↩️ أعد فتحها
            </button>
          ) : (
            <>
              <button type="button" onClick={() => turn("done")}>
                ✓ انتهت
              </button>
              <button type="button" onClick={() => turn(f.turn === "us" ? "them" : "us")}>
                {f.turn === "us" ? "🔵 رددنا" : "🟠 ردوا علينا"}
              </button>
              <button type="button" onClick={onRemind}>
                ⏰ {reminder ? reminderWhenLabel({ at: reminder, fired: false }, Date.now()) : "ذكّرني"}
              </button>
            </>
          )}
          <button type="button" onClick={onEdit}>
            ✎ تعديل
          </button>
          <button
            type="button"
            onClick={() => {
              if (!window.confirm("حذف هذه المتابعة من كل هواتف المسؤولين؟")) return;
              if (!updateFollowUps((list) => deleteFollowUp(list, f.id))) return setMessage(`⚠️ ${FULL}`);
              dropReminder(f);
              onClose();
            }}
          >
            🗑 حذف
          </button>
        </div>

        {f.log && f.log.length > 0 && (
          <details className="device-note-log">
            <summary>ما قيل حتى الآن ({f.log.length})</summary>
            <ul className="follow-log">
              {[...f.log].reverse().map((l, i) => (
                <li key={i}>
                  <small className="author-mark">
                    {l.who === "us" ? "نحن" : "هم"} · {formatRelativeTime(l.at)}
                  </small>
                  <span dir="auto">{l.text}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {f.by && <small className="author-mark">✍️ {f.by}</small>}
      </div>
    </PartySheet>
  );
}

const TEXTS: [keyof FollowInput & string, string, string][] = [
  ["problem", "المشكلة", "مثال: الجهاز متوقف منذ يومين"],
  ["goal", "ماذا نريد؟", "مثال: استبدال الطبق"],
  ["ticket", "رقم التذكرة (إن وجد)", ""],
  ["lastThem", "آخر ما قالوا", ""],
  ["lastUs", "آخر ما قلنا", ""],
  ["next", "الخطوة التالية", "مثال: نرسل لهم صورة الطبق"],
  ["reply", "رد جاهز للنسخ", ""],
];

function FollowForm({ old, devices, clients, onClose, onSaved }: { old: FollowUp | null; devices: StarlinkAccountSummary[]; clients: ClientStore; onClose: () => void; onSaved: (f: FollowUp, fresh: boolean) => void }) {
  const [v, setV] = useState<FollowInput>(() => (old ? { ...old } : { with: "support", turn: "us" }));
  const [error, setError] = useState("");
  const deviceOptions = useMemo(() => byName(devices.map((d) => ({ id: d.id, name: d.name, hint: d.clientId ? clients[d.clientId]?.name : undefined }))), [devices, clients]);
  const clientOptions = useMemo(() => byName(Object.values(clients).map((c) => ({ id: c.id, name: c.name, hint: clientHint(c, loadClientNumbers()) }))), [clients]);
  const set = (more: FollowInput) => {
    setV((x) => ({ ...x, ...more }));
    setError("");
  };

  function save() {
    const device = devices.find((d) => d.id === v.deviceId);
    const client = v.clientId ? clients[v.clientId] : undefined;
    const name = device?.name ?? client?.name ?? old?.name;
    if (!name) return setError(v.with === "support" ? "اختر الجهاز" : "اختر الزبون أو الجهاز");
    if (!v.problem?.trim()) return setError("اكتب المشكلة");
    const input: FollowInput & { id?: string } = { with: v.with, turn: v.turn, deviceId: v.deviceId ?? "", clientId: v.clientId ?? "", name };
    for (const [k] of TEXTS) (input as Record<string, string>)[k] = String(v[k] ?? "");
    let made: ReturnType<typeof saveFollowUp> = null;
    const ok = updateFollowUps((list) => {
      made = saveFollowUp(list, { ...input, ...(old ? { id: old.id } : {}) });
      return made?.list ?? list;
    });
    const kept = made as ReturnType<typeof saveFollowUp>;
    if (!kept) return setError("حُذفت هذه المتابعة من هاتف آخر");
    if (!ok) return setError(FULL);
    onSaved(kept.saved, !old);
  }

  return (
    <PartySheet title={old ? "✎ تعديل المتابعة" : "＋ متابعة جديدة"} onClose={onClose}>
      <div className="tool-form follow-form">
        <div className="tool-chips">
          {(["support", "customer"] as const).map((w) => (
            <button key={w} type="button" aria-pressed={v.with === w} className={`tool-chip${v.with === w ? " tool-chip-on" : ""}`} onClick={() => set({ with: w })}>
              {w === "support" ? "🛰️" : "👤"} {WITH_LABELS[w]}
            </button>
          ))}
        </div>
        <SearchSelect
          label="الجهاز"
          none="بلا جهاز"
          placeholder="ابحث باسم الجهاز أو الزبون"
          options={deviceOptions}
          value={v.deviceId ?? ""}
          onChange={(id) => {
            const owner = devices.find((d) => d.id === id)?.clientId;
            set({ deviceId: id, ...(owner ? { clientId: owner } : {}) });
          }}
        />
        <SearchSelect label="الزبون" none="بلا زبون" options={clientOptions} value={v.clientId ?? ""} onChange={(id) => set({ clientId: id })} />
        {TEXTS.map(([k, label, hint]) => (
          <label key={k} className="follow-field">
            <span>{label}</span>
            {k === "ticket" ? (
              <input className="search-input" dir="ltr" value={String(v[k] ?? "")} onChange={(e) => set({ [k]: e.target.value })} />
            ) : (
              <textarea className="search-input" rows={2} dir="auto" maxLength={1200} value={String(v[k] ?? "")} placeholder={hint} onChange={(e) => set({ [k]: e.target.value })} />
            )}
          </label>
        ))}
        <strong className="reminder-form-title">الدور على من؟</strong>
        <div className="tool-chips">
          {(["us", "them", "done"] as const).map((t) => (
            <button key={t} type="button" aria-pressed={v.turn === t} className={`tool-chip${v.turn === t ? " tool-chip-on" : ""}`} onClick={() => set({ turn: t })}>
              {TURN_LABELS[t]}
            </button>
          ))}
        </div>
        {error && <p className="settings-hint telegram-stopped">{error}</p>}
        <button type="button" className="dialog-primary" onClick={save}>
          💾 حفظ
        </button>
      </div>
    </PartySheet>
  );
}
