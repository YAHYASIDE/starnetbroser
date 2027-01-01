"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { MyNumbersSheet } from "@/components/MyNumbersSheet";
import { ReceiptArchiveSheet } from "@/components/ReceiptArchive";
import { ReceiptChecksSheet, ReceiptPaySheet } from "@/components/ReceiptChecks";
import { SHOTS_NOW, WaReceiptsRunner } from "@/components/WaReceiptsRunner";
import { hasClaudeKey } from "@/lib/claudeClient";
import { DATA_RELOAD_EVENT } from "@/lib/dataReload";
import { normalizeSearchText } from "@/lib/homeInsights";
import { resizeImageToDataUrl } from "@/lib/imageUtils";
import { loadLinkBackgroundWanted, saveLinkBackgroundWanted } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { openAppDetails, openKastNotificationAccess, readImageText } from "@/lib/localBrowser";
import { parseMineAsk } from "@/lib/myNumbers";
import { receiptDateLabel } from "@/lib/receiptCheck";
import { firstChecks, loadReceiptChecks, parseReceiptPay, RECEIPT_CHECKS_EVENT, type ReceiptPay } from "@/lib/receiptChecks";
import { SAME_PAGE_ROUTE_EVENT } from "@/lib/shortcuts";
import {
  addReceipt,
  amountText,
  dayTime,
  fromText,
  learnAll,
  LESSON_MIN,
  loadWaReceipts,
  makeJudge,
  readShot,
  saveWaReceipts,
  SHOT_BANK_LABELS,
  STATUS_WORDS,
  statusNow,
  twinIds,
  updateWaReceipt,
  WA_RECEIPTS_EVENT,
  type ShotStatus,
  type Verdict,
  type WaReceipt,
} from "@/lib/waReceipts";
import { askLook, myReceivingNumbers, shotsPhoneId, usedElsewhereNow } from "@/lib/waReceiptsDeps";
import { FIRST_DAYS, loadShotsSettings, saveShotsSettings, startSettings, type ShotsSettings } from "@/lib/waReceiptsRun";
import { withLook } from "@/lib/waShotLook";
import { dropSample, getSample, keepSample } from "@/lib/waShotSamples";
import { askPhotoAccess, canReadShots, shotPicture, shotsStatus, type ShotsStatus } from "@/lib/waShots";
import { namedInterval } from "@/lib/workSpans";

type Filter = "all" | "look" | "paid" | "open";
const FILTERS: { id: Filter; label: string; has: ShotStatus[] }[] = [
  { id: "all", label: "الكل", has: [] },
  { id: "look", label: "⚠️ انتبه لها", has: ["fake", "dup", "doubt"] },
  { id: "paid", label: "✅ وصل المال", has: ["paid", "good"] },
  { id: "open", label: "❔ بلا تأكيد", has: ["wait", "unsure", "maybe"] },
];
const PAGE = 40;

interface Row {
  r: WaReceipt;
  v: Verdict;
}

/**
 * 📥 «لقطات التحويل» (his Dec 30 2026 ask): the transfer screenshots that came on WhatsApp, each with what the bank says about it. It only warns -
 * nothing here records money. Logic: lib/waReceipts.ts; reading: components/WaReceiptsRunner.tsx.
 */
export default function TransfersPage() {
  const [list, setList] = useState<WaReceipt[]>([]);
  const [settings, setSettings] = useState<ShotsSettings | null>(null);
  const [status, setStatus] = useState<ShotsStatus | null>(null);
  const [now, setNow] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const [note, setNote] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  // 🧾 what «كلاص» checked over the other apps
  const [checks, setChecks] = useState(0);
  const [checksOpen, setChecksOpen] = useState(false);
  const [archive, setArchive] = useState(false);
  const [pay, setPay] = useState<ReceiptPay | null>(null);
  // 🔢 null = closed; "" = opened by hand; else the number of the receipt he checked
  const [mine, setMine] = useState<string | null>(null);

  const load = useCallback(() => {
    setList(loadWaReceipts());
    setSettings(loadShotsSettings());
    setChecks(firstChecks(loadReceiptChecks()).length);
    setNow(Date.now());
  }, []);

  // 💵 «سجّل دفعة زبون» on the phone's panel opens this page with the receipt
  useEffect(() => {
    const take = (search: string) => {
      const asked = parseReceiptPay(search);
      if (asked) setPay(asked);
      const number = parseMineAsk(search);
      if (number) setMine(number);
      return asked ?? number;
    };
    if (take(window.location.search)) window.history.replaceState(null, "", window.location.pathname);
    const onRoute = (e: Event) => void take(String((e as CustomEvent<string>).detail).split("?")[1] ?? "");
    window.addEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
    return () => window.removeEventListener(SAME_PAGE_ROUTE_EVENT, onRoute);
  }, []);
  const look = useCallback(() => void shotsStatus().then(setStatus), []);

  useEffect(() => {
    load();
    look();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      load();
      look();
    };
    window.addEventListener(WA_RECEIPTS_EVENT, load);
    window.addEventListener(RECEIPT_CHECKS_EVENT, load);
    window.addEventListener(DATA_RELOAD_EVENT, load);
    document.addEventListener("visibilitychange", onVisible);
    const timer = namedInterval("صفحة لقطات التحويل", () => (load(), look()), 10_000);
    return () => {
      window.removeEventListener(WA_RECEIPTS_EVENT, load);
      window.removeEventListener(RECEIPT_CHECKS_EVENT, load);
      window.removeEventListener(DATA_RELOAD_EVENT, load);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [load, look]);

  const rows = useMemo<Row[]>(() => {
    const j = makeJudge(list, usedElsewhereNow());
    const twins = twinIds(list);
    return list
      .filter((r) => !twins.has(r.id))
      .sort((a, b) => b.at.localeCompare(a.at))
      .map((r) => ({ r, v: statusNow(r, j, now) }));
  }, [list, now]);
  const count = (f: (typeof FILTERS)[number]) => (f.id === "all" ? rows.length : rows.filter((x) => f.has.includes(x.v.status)).length);
  const wanted = useMemo(() => {
    const has = FILTERS.find((f) => f.id === filter)!.has;
    const q = normalizeSearchText(query);
    return rows.filter(
      ({ r, v }) =>
        (has.length === 0 || has.includes(v.status)) &&
        (!q || normalizeSearchText([r.ref, r.amount, r.from?.name, r.from?.phone, SHOT_BANK_LABELS[r.bank]].filter(Boolean).join(" ")).includes(q)),
    );
  }, [rows, filter, query]);
  const open = openId ? rows.find((x) => x.r.id === openId) : undefined;

  function turnOn() {
    const old = loadShotsSettings();
    saveShotsSettings(old ? { ...old, on: true } : startSettings(new Date()));
    load();
    window.dispatchEvent(new Event(SHOTS_NOW));
  }

  async function allow() {
    if (asked) return void openAppDetails();
    setAsked(true);
    await askPhotoAccess();
  }

  async function addFake(file: File) {
    setNote("أقرأ الصورة…");
    try {
      const url = await resizeImageToDataUrl(file, 1200, 0.85);
      const data = url.slice(url.indexOf(",") + 1);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer())), (b) => b.toString(16).padStart(2, "0")).join("");
      const same = loadWaReceipts().find((r) => r.hash === hash);
      const read = await readImageText(url);
      const text = read.ok ? read.text : "";
      const at = new Date().toISOString();
      const lines = text.split("\n").map((t, i) => ({ t, x: 0, y: i * 30, w: 100, h: 20 }));
      // the letters' sizes are not known from a sample: only its number and its picture are kept
      const got = readShot({ hash, w: 0, h: 0, text, lines }, at, myReceivingNumbers());
      const { look: _l, maybe: _m, ...r } = got ?? ({ id: `${hash.slice(0, 16)}-sample`, at, hash, bank: "other" } as WaReceipt);
      const id = same?.id ?? r.id;
      if (same) updateWaReceipt(same.id, (x) => ({ ...x, mark: "fake" }));
      else saveWaReceipts(addReceipt(loadWaReceipts(), { ...r, mark: "fake", old: true }));
      await keepSample(id, { bank: same?.bank ?? r.bank, kind: "fake", at, data });
      setNote("✓ أُضيفت إلى اللقطات المزوّرة");
      load();
      setOpenId(id);
    } catch {
      setNote("تعذّرت قراءة الصورة");
    }
  }

  const reads = canReadShots();
  const on = Boolean(settings?.on);

  return (
    <main className="home shots-page">
      <WaReceiptsRunner />
      <div className="session-header">
        <Link href="/money" className="btn-link">
          ← رجوع
        </Link>
        <h1 className="section-title">📥 لقطات التحويل</h1>
      </div>

      <button type="button" className="dialog-secondary" data-tour="klas-receipts" onClick={() => setChecksOpen(true)}>
        🧾 فحوص «كلاص» ({checks})
      </button>
      <button type="button" className="dialog-secondary" data-tour="receipt-archive" onClick={() => setArchive(true)}>
        🗂️ أرشيف الإيصالات بالصور
      </button>
      <button type="button" className="dialog-secondary" data-tour="my-numbers" onClick={() => setMine("")}>
        🔢 أرقامي وحساباتي
      </button>

      <section className={`shots-state${on && status?.granted ? " is-on" : ""}`}>
        {!reads ? (
          <p>قراءة الصور تعمل على الهاتف الذي فيه واتساب. هنا ترى النتائج فقط.</p>
        ) : status && !status.granted ? (
          <>
            <strong>{status.partial ? "سمحت ببعض الصور فقط" : "يحتاج إذن الصور"}</strong>
            <p>{status.partial ? "بهذا الإذن لا يرى الصور الجديدة. اختر «السماح بالكل»." : "ليقرأ صور واتساب التي تصل إلى هذا الهاتف. اختر «السماح بالكل»."}</p>
            <button type="button" className="dialog-primary" onClick={() => void allow()}>
              {asked ? "افتح إعدادات الهاتف ← الأذونات ← الصور" : "اسمح بقراءة الصور"}
            </button>
          </>
        ) : !on ? (
          <>
            <strong>متوقفة</strong>
            <p>يقرأ كل لقطة تحويل تصلك على واتساب، ويقارنها بإشعار البنك، وينبّهك إن جاءت من قبل أو فيها شك. لا يسجّل أي مبلغ.</p>
            {settings === null && <p>يقرأ أولًا لقطات آخر {FIRST_DAYS} أيام بصمت ليعرف أرقامها.</p>}
            <button type="button" className="dialog-primary" onClick={turnOn}>
              ▶️ شغّلها
            </button>
          </>
        ) : (
          <>
            <div className="shots-state-row">
              <strong>{(settings?.left ?? 0) > 0 ? `⏳ أقرأ الصور… بقي ${settings!.left}` : "✓ تعمل"}</strong>
              <button
                type="button"
                className="klas-chip"
                onClick={() => {
                  saveShotsSettings({ ...loadShotsSettings()!, on: false });
                  load();
                }}
              >
                ⏸️ أوقفها
              </button>
            </div>
            <p>
              فُحصت {settings?.read ?? 0} صورة على هذا الهاتف{settings?.lastRound ? ` · ${dayTime(settings.lastRound)}` : ""}
            </p>
            {status && !status.closed && (
              <button
                type="button"
                className="dialog-secondary"
                onClick={() => {
                  if (!loadLinkBackgroundWanted()) saveLinkBackgroundWanted(true);
                  void applyLinkBackground().then(() => window.setTimeout(look, 1500));
                }}
              >
                🔔 لتعمل والتطبيق مغلق: شغّل العمل في الخلفية
              </button>
            )}
            {status && !status.reader.enabled && (
              <button type="button" className="dialog-secondary" onClick={() => void openKastNotificationAccess()}>
                🏦 اسمح بقراءة إشعارات البنك (بدونها لا يؤكد وصول المال)
              </button>
            )}
          </>
        )}
      </section>

      {rows.length > 0 && (
        <>
          <div className="mailbox-tabs" role="tablist">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                className={`mailbox-tab${filter === f.id ? " mailbox-tab-active" : ""}`}
                onClick={() => {
                  setFilter(f.id);
                  setShown(PAGE);
                }}
              >
                {f.label} ({count(f)})
              </button>
            ))}
          </div>
          <input className="assistant-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔎 رقم العملية، المبلغ، الاسم" aria-label="بحث في اللقطات" />
        </>
      )}

      {rows.length === 0 ? (
        <p className="empty-state">لا لقطات بعد</p>
      ) : wanted.length === 0 ? (
        <p className="empty-state">لا شيء هنا</p>
      ) : (
        <ul className="shots-list">
          {wanted.slice(0, shown).map(({ r, v }) => (
            <li key={r.id}>
              <button type="button" className={`shot-row is-${v.status}`} onClick={() => setOpenId(r.id)}>
                <span className="shot-top">
                  <strong>
                    <bdi>{amountText(r.amount, r.unit)}</bdi>
                  </strong>
                  <span className="shot-status">
                    {STATUS_WORDS[v.status].icon} {v.label ?? STATUS_WORDS[v.status].label}
                  </span>
                </span>
                <span className="shot-sub">
                  {[SHOT_BANK_LABELS[r.bank], fromText(r)].filter(Boolean).join(" · ")} · <bdi dir="ltr">{dayTime(r.at)}</bdi>
                </span>
                {["fake", "dup", "doubt"].includes(v.status) && <span className="shot-why">{v.reasons[0]}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {wanted.length > shown && (
        <button type="button" className="dialog-secondary" onClick={() => setShown((n) => n + PAGE)}>
          أظهر المزيد ({wanted.length - shown})
        </button>
      )}

      <Training list={list} />
      <button type="button" className="dialog-secondary" onClick={() => fileRef.current?.click()}>
        ➕ أضف لقطة مزوّرة عندك ليتعلّم منها
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void addFake(f);
        }}
      />
      {note && (
        <p className="settings-hint" role="status">
          {note}
        </p>
      )}
      <p className="settings-hint">
        الذي يثبت وصول المال هو إشعار البنك، لا الصورة.
        {hasClaudeKey() ? " المشكوك فيها فقط تُرسل صورتها إلى Claude بمفتاحك (سنتات قليلة للصورة)." : " لفحص الصورة المشكوك فيها ضع مفتاح Claude في الإعدادات."}
      </p>

      {mine !== null && <MyNumbersSheet key={mine} ask={mine || undefined} onClose={() => setMine(null)} />}
      {checksOpen && !pay && <ReceiptChecksSheet onClose={() => setChecksOpen(false)} onPay={setPay} />}
      {archive && !pay && <ReceiptArchiveSheet onClose={() => setArchive(false)} onPay={setPay} />}
      {pay && <ReceiptPaySheet key={pay.ref} pay={pay} onClose={() => setPay(null)} />}
      {open && <ShotSheet row={open} onClose={() => setOpenId(null)} onOpen={setOpenId} onChange={load} />}
    </main>
  );
}

/** 🎓 What it knows of each bank so far. */
function Training({ list }: { list: WaReceipt[] }) {
  const lessons = useMemo(() => Object.entries(learnAll(list)).filter(([b, l]) => b !== "other" && l.good + l.fake > 0), [list]);
  if (lessons.length === 0) return null;
  return (
    <details className="shots-training">
      <summary>🎓 ماذا تعلّم</summary>
      <ul>
        {lessons.map(([bank, l]) => {
          const knows = [l.refLength && "طول رقم العملية", l.dayAt !== undefined && "التاريخ داخل الرقم", l.words.length > 1 && "كلمات اللقطة", l.big && "حجم خط المبلغ"].filter(Boolean);
          return (
            <li key={bank}>
              <strong>{SHOT_BANK_LABELS[bank]}</strong>: {l.good} سليمة، {l.fake} مزوّرة
              <small>{knows.length ? `يفحص: ${knows.join("، ")}` : l.good < LESSON_MIN ? `يبدأ المقارنة بعد ${LESSON_MIN} سليمة` : "لم يجد شيئًا ثابتًا يقارن به"}</small>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ShotSheet({ row: { r, v }, onClose, onOpen, onChange }: { row: Row; onClose: () => void; onOpen: (id: string) => void; onChange: () => void }) {
  const [picture, setPicture] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const here = r.shot !== undefined && r.phone === shotsPhoneId();

  useEffect(() => {
    let live = true;
    setPicture(undefined);
    setMessage("");
    void (async () => {
      const data = (here ? await shotPicture(r.shot!, 1200) : null) ?? (await getSample(r.id))?.data ?? null;
      if (live) setPicture(data);
    })();
    return () => {
      live = false;
    };
  }, [r.id, r.shot, here]);

  async function mark(kind: "good" | "fake") {
    const off = r.mark === kind;
    updateWaReceipt(r.id, (x) => {
      const { mark: _m, ...rest } = x;
      return off ? rest : { ...rest, mark: kind };
    });
    if (off) await dropSample(r.id);
    else if (picture) await keepSample(r.id, { bank: r.bank, kind, at: r.at, data: picture });
    onChange();
  }

  async function check() {
    setBusy(true);
    setMessage("");
    const a = await askLook(r, v.reasons);
    setBusy(false);
    if (!a.ok) return setMessage(a.message);
    const next = withLook(r, a.value, new Date());
    if (!next) return setMessage("🤖 هذه ليست لقطة تحويل");
    updateWaReceipt(r.id, (x) => withLook(x, a.value, new Date()) ?? x);
    setMessage(next.ai?.doubt === "none" ? "🤖 لا يرى علامات تزوير. هذا لا يعني أن المال وصل." : "");
    onChange();
  }

  const facts: [string, string][] = [
    ["البنك", SHOT_BANK_LABELS[r.bank] ?? ""],
    ["رقم العملية", r.ref ?? "غير مقروء"],
    ["تاريخ العملية", r.on ? receiptDateLabel(r.on) : "غير مقروء"],
    ["وصلت", `${dayTime(r.at)}${fromText(r) ? ` من ${fromText(r)}` : ""}`],
    ...(r.from?.phone && r.from.name ? ([["هاتفه", r.from.phone]] as [string, string][]) : []),
  ];

  return (
    <PartySheet title="لقطة تحويل" onClose={onClose}>
      <div className="shot-sheet">
        <div className={`shot-verdict is-${v.status}`}>
          <strong>
            {STATUS_WORDS[v.status].icon} {v.label ?? STATUS_WORDS[v.status].label}
          </strong>
          <span className="shot-amount">
            <bdi>{amountText(r.amount, r.unit)}</bdi>
          </span>
          <ul>
            {v.reasons.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        {v.first && (
          <button type="button" className="dialog-secondary" onClick={() => onOpen(v.first!.id)}>
            🔁 افتح الأولى
          </button>
        )}
        <dl className="shot-facts">
          {facts.map(([k, t]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                <bdi>{t}</bdi>
              </dd>
            </div>
          ))}
        </dl>
        <div className="shot-marks">
          <button type="button" className={`dialog-secondary${r.mark === "good" ? " is-picked" : ""}`} aria-pressed={r.mark === "good"} onClick={() => void mark("good")}>
            👍 سليمة
          </button>
          <button type="button" className={`dialog-secondary${r.mark === "fake" ? " is-picked" : ""}`} aria-pressed={r.mark === "fake"} onClick={() => void mark("fake")}>
            ⛔ مزوّرة
          </button>
        </div>
        {r.mark === "fake" && r.bank === "other" && (
          <label className="shot-bank">
            من أي بنك؟
            <select
              value={r.bank}
              onChange={(e) => {
                const bank = e.target.value;
                updateWaReceipt(r.id, (x) => ({ ...x, bank }));
                if (picture) void keepSample(r.id, { bank, kind: "fake", at: r.at, data: picture });
                onChange();
              }}
            >
              {Object.entries(SHOT_BANK_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {here && hasClaudeKey() && (
          <button type="button" className="dialog-secondary" disabled={busy} onClick={() => void check()}>
            {busy ? "🤖 يفحص الصورة…" : r.ai ? "🤖 افحصها مرة أخرى" : "🤖 افحصها بـ Claude"}
          </button>
        )}
        {message && (
          <p className="settings-hint" role="status">
            {message}
          </p>
        )}
        {picture ? (
          <img className="shot-picture" src={`data:image/jpeg;base64,${picture}`} alt="لقطة التحويل" />
        ) : (
          <p className="settings-hint">{picture === undefined ? "أفتح الصورة…" : here ? "حُذفت الصورة من الهاتف" : "الصورة على الهاتف الذي وصلت إليه"}</p>
        )}
      </div>
    </PartySheet>
  );
}
