"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PartySheet } from "@/components/AccountsSection";
import { LEVEL, removeReceiptCheck, useDevices } from "@/components/ReceiptChecks";
import { normalizeSearchText } from "@/lib/homeInsights";
import { refText } from "@/lib/masrviPage";
import { normalizeRef } from "@/lib/paymentRefs";
import { archiveOf, picKey, receiptsWord, type ArchivedReceipt, type PicsAnswer } from "@/lib/receiptArchive";
import { receiptDateLabel } from "@/lib/receiptCheck";
import { loadReceiptChecks, RECEIPT_CHECKS_EVENT, type ReceiptPay } from "@/lib/receiptChecks";
import { receiptMoneyNow } from "@/lib/receiptMoneyRun";
import { bringPic, picsRound, picUrl, wherePics } from "@/lib/receiptPics";
import { amountText, dayTime, SHOT_BANK_LABELS } from "@/lib/waReceipts";
import { shotsPhoneId } from "@/lib/waReceiptsDeps";

const clock = (iso: string) => dayTime(iso).split(" ").pop() ?? "";
const DAY_PAGE = 30;

/** 🗂️ The receipts «كلاص» checked, by month and day, each with its picture. Only an open day asks the phone for pictures. */
export function ReceiptArchiveSheet({ onClose, onPay }: { onClose: () => void; onPay: (p: ReceiptPay) => void }) {
  const [list, setList] = useState(loadReceiptChecks);
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("");
  /** null = the newest day is open. */
  const [day, setDay] = useState<string | null>(null);
  const [most, setMost] = useState(DAY_PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [pics, setPics] = useState<PicsAnswer | null>(null);
  const [asked, setAsked] = useState(false);
  const accounts = useDevices();
  const paid = useMemo(() => receiptMoneyNow((id) => accounts?.find((a) => a.id === id)?.name ?? ""), [accounts]);
  const me = shotsPhoneId();

  const months = useMemo(() => {
    const q = normalizeSearchText(query);
    const all = archiveOf(list);
    if (!q) return all;
    const has = (c: ArchivedReceipt) => normalizeSearchText([c.ref, c.amount, c.by, SHOT_BANK_LABELS[c.bank], paid.get(normalizeRef(c.ref))?.text].filter(Boolean).join(" ")).includes(q);
    return all.flatMap((m) => {
      const days = m.days.flatMap((d) => (d.items.some(has) ? [{ ...d, items: d.items.filter(has) }] : []));
      return days.length > 0 ? [{ ...m, days, count: days.reduce((n, d) => n + d.items.length, 0) }] : [];
    });
  }, [list, query, paid]);
  const shown = months.find((m) => m.month === month) ?? months[0];
  const openDay = shown?.days.find((d) => d.day === (day ?? shown.days[0]!.day));
  const wanted = (openDay?.items.slice(0, most).map((c) => c.ref) ?? []).join("\n");
  const one = open ? months.flatMap((m) => m.days).flatMap((d) => d.items).find((c) => c.id === open) : undefined;
  const key = one ? picKey(one.ref) : "";
  const bringing = !!pics?.wait.length;

  const look = useCallback(async () => {
    setPics(wanted ? await wherePics(wanted.split("\n")) : null);
    setAsked(true);
  }, [wanted]);
  useEffect(() => void look(), [look]);
  // the others' pictures come in the background, and the one asked from Drive in a moment
  useEffect(() => {
    const timer = window.setInterval(() => document.visibilityState === "visible" && void look(), bringing ? 1_200 : 6_000);
    return () => window.clearInterval(timer);
  }, [look, bringing]);
  useEffect(() => void picsRound(true), []);
  useEffect(() => {
    const load = () => setList(loadReceiptChecks());
    window.addEventListener(RECEIPT_CHECKS_EVENT, load);
    return () => window.removeEventListener(RECEIPT_CHECKS_EVENT, load);
  }, []);

  const who = (c: { phone?: string; by?: string }) => (c.phone === me ? "أنت" : c.by || "عضو آخر");
  const bring = async (ref: string) => {
    await bringPic(ref);
    await look();
  };

  if (one) {
    const l = LEVEL[one.level] ?? LEVEL.plain;
    const used = paid.get(normalizeRef(one.ref));
    const file = pics?.files[key];
    return (
      <PartySheet title="🗂️ إيصال من الأرشيف" onClose={() => setOpen(null)}>
        <div className="shot-sheet">
          {file ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="shot-picture" src={picUrl(file)} alt="صورة الإيصال" />
          ) : (
            <div className="archive-none">
              {pics?.wait.includes(key) ? (
                <span>أجلب الصورة من Google Drive…</span>
              ) : (
                <>
                  <span>{pics?.why[key] ?? (pics ? "الصورة ليست على هذا الهاتف" : "الصور تظهر على الهاتف فقط")}</span>
                  {pics?.drive && (
                    <button type="button" className="dialog-secondary" onClick={() => void bring(one.ref)}>
                      ☁️ اجلبها من Google Drive
                    </button>
                  )}
                </>
              )}
            </div>
          )}
          <div className={`shot-verdict is-${l.look}`}>
            <bdi className="shot-amount">{amountText(one.amount, one.unit)}</bdi>
            <strong>
              {l.icon} {l.label}
            </strong>
            {one.why.length > 0 && (
              <ul>
                {one.why.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>
          <dl className="shot-facts">
            <div>
              <dt>البنك</dt>
              <dd>{SHOT_BANK_LABELS[one.bank] ?? "غير معروف"}</dd>
            </div>
            <div>
              <dt>رقم العملية</dt>
              <dd>
                <bdi>{refText(one.ref)}</bdi>
              </dd>
            </div>
            {one.on && (
              <div>
                <dt>تاريخ الإيصال</dt>
                <dd>
                  <bdi dir="ltr">{receiptDateLabel(one.on.slice(0, 16))}</bdi>
                </dd>
              </div>
            )}
            <div>
              <dt>فحصه</dt>
              <dd>
                {who(one)} · <bdi dir="ltr">{dayTime(one.at)}</bdi>
              </dd>
            </div>
            {one.again.map((a) => (
              <div key={a.id}>
                <dt>فحصه أيضًا</dt>
                <dd>
                  {who(a)} · <bdi dir="ltr">{dayTime(a.at)}</bdi>
                </dd>
              </div>
            ))}
            <div>
              <dt>سُجّل به</dt>
              <dd>{used ? used.text : "لا شيء بعد"}</dd>
            </div>
          </dl>
          {!used && one.level !== "fake" && (
            <button type="button" className="dialog-primary" onClick={() => onPay({ ref: one.ref, bank: one.bank, amount: one.amount, unit: one.unit })}>
              💵 سجّل دفعة زبون
            </button>
          )}
          <button
            type="button"
            className="dialog-secondary"
            onClick={() => {
              const next = removeReceiptCheck(one);
              if (!next) return;
              setList(next);
              setOpen(null);
            }}
          >
            🗑️ حذف الفحص وصورته
          </button>
        </div>
      </PartySheet>
    );
  }

  return (
    <PartySheet title="🗂️ أرشيف الإيصالات" onClose={onClose}>
      <div className="shot-sheet">
        <p className="settings-hint">
          كل إيصال فحصته بزر «كلاص» يُحفظ هنا بصورته في يومه، ويراه كل المسؤولين.
          {pics && !pics.drive && " هذا الهاتف غير مربوط بـ Google Drive: اربطه من الإعدادات لتُحفظ نسخة من الصور هناك."}
        </p>
        {list.length > 0 && (
          <input
            className="assistant-input"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setDay(null);
            }}
            placeholder="🔎 رقم العملية، المبلغ، الاسم"
            aria-label="بحث في الأرشيف"
          />
        )}
        {months.length > 1 && (
          <div className="archive-months" role="group" aria-label="الشهر">
            {months.map((m) => (
              <button
                key={m.month}
                type="button"
                className={`klas-chip${m === shown ? " is-picked" : ""}`}
                aria-pressed={m === shown}
                onClick={() => {
                  setMonth(m.month);
                  setDay(null);
                  setMost(DAY_PAGE);
                }}
              >
                {m.label} ({m.count})
              </button>
            ))}
          </div>
        )}
        {!shown && <p className="party-empty">{query ? "لا شيء بهذا البحث" : "لا إيصالات بعد. اضغط زر «كلاص» مطولًا فوق أي إيصال"}</p>}
        {shown?.days.map((d) => (
          <section key={d.day} className="archive-day">
            <button
              type="button"
              className="archive-day-head"
              aria-expanded={d === openDay}
              onClick={() => {
                setDay(d === openDay ? "" : d.day);
                setMost(DAY_PAGE);
              }}
            >
              <strong>{d.label}</strong>
              <span>
                {receiptsWord(d.items.length)} {d === openDay ? "▴" : "▾"}
              </span>
            </button>
            {d === openDay && (
              <ul className="archive-grid">
                {d.items.slice(0, most).map((c) => {
                  const l = LEVEL[c.level] ?? LEVEL.plain;
                  const file = pics?.files[picKey(c.ref)];
                  return (
                    <li key={c.id}>
                      <button type="button" className={`archive-shot is-${l.look}`} onClick={() => setOpen(c.id)}>
                        {file ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={picUrl(file)} alt="" loading="lazy" decoding="async" />
                        ) : (
                          <span className="archive-blank">{!asked ? "…" : pics?.drive ? "☁️ اضغط لجلبها" : "🧾 بلا صورة"}</span>
                        )}
                        <strong>
                          {l.icon} <bdi>{amountText(c.amount, c.unit)}</bdi>
                        </strong>
                        <small>
                          {who(c)} · <bdi dir="ltr">{clock(c.at)}</bdi>
                          {paid.has(normalizeRef(c.ref)) && " · 💵"}
                        </small>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {d === openDay && d.items.length > most && (
              <button type="button" className="dialog-secondary" onClick={() => setMost((n) => n + DAY_PAGE)}>
                أظهر المزيد ({d.items.length - most})
              </button>
            )}
          </section>
        ))}
      </div>
    </PartySheet>
  );
}
