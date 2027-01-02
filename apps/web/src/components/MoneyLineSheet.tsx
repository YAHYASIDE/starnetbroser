"use client";

import { useCallback, useEffect, useState } from "react";
import { DATA_RELOAD_EVENT } from "@/lib/dataReload";
import { loadLinkBackgroundWanted, saveLinkBackgroundWanted } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { isRunningInAndroidApp, notificationReaderStatus, openKastNotificationAccess, openNotificationSettings, openOverlaySettings } from "@/lib/localBrowser";
import { formatAmount } from "@/lib/formatAmount";
import { loadAccountsBook } from "@/lib/moneyAccounts";
import { loadRates } from "@/lib/myMoneyData";
import { firstPicks, LINE_MOST, lineRows, lineTotal, type LineRow, type MoneyLineSettings } from "@/lib/moneyLine";
import { forgetFailedOp, loadFailedOps, loadLineSettings, readLineChoices, refreshMoneyLine, saveLineSettings, type FailedOp } from "@/lib/moneyLineRun";
import { refreshScreenIndex } from "@/lib/screenIndexRun";
import { askMoneyLine, type LineState } from "@/lib/waShots";
import { PartySheet } from "./AccountsSection";

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (next: boolean) => void }) {
  return (
    <label className="toggle-switch-row">
      <span>{label}</span>
      <span className={`toggle-switch${on ? " toggle-switch-on" : ""}`}>
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
        <span className="toggle-switch-thumb" />
      </span>
    </label>
  );
}

const ACT_NAMES = { out: "مصروف", in: "دخل", client: "دفعة زبون", debt: "دين على زبون", repin: "استلمت من مندوب", repout: "دفعت لمندوب", move: "نقل", usdt: "شراء USDT", topup: "شحن البطاقة", fix: "مثل البنك", person: "زبون جديد" } as const;

function Steps({ label, names, value, onPick }: { label: string; names: [string, string, string]; value: 1 | 2 | 3; onPick: (v: 1 | 2 | 3) => void }) {
  return (
    <div className="money-line-steps" role="group" aria-label={label}>
      <span>{label}</span>
      {([1, 2, 3] as const).map((v) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onPick(v)}>
          {names[v - 1]}
        </button>
      ))}
    </div>
  );
}

function Amount({ row }: { row: LineRow }) {
  return (
    <span className="money-line-amount">
      <b>
        <bdi dir="ltr">{row.text}</bdi> {row.unit}
      </b>
      {row.open && (
        <small>
          منها <bdi dir="ltr">{row.open}</bdi> لم تؤكدها
        </small>
      )}
      {row.untyped && <small>لم تكتب رصيده الحقيقي</small>}
    </span>
  );
}

/** 📌 «خط الرصيد»: what shows on the screen's edge and in the fixed notification (his Dec 30 2026 ask). Logic: lib/moneyLine.ts. */
export function MoneyLineSheet({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<MoneyLineSettings | null>(null);
  const [choices, setChoices] = useState<LineRow[] | null>(null);
  const [state, setState] = useState<LineState | null>(null);
  const [reader, setReader] = useState<boolean | null>(null);
  const [failed, setFailed] = useState<FailedOp[]>([]);
  const native = isRunningInAndroidApp();

  const look = useCallback(async () => {
    const saved = loadLineSettings();
    const since = saved?.since ?? new Date().toISOString();
    const all = await readLineChoices(since);
    setChoices(all);
    setS(saved ?? { line: false, notice: false, picks: firstPicks(all), since, size: 1, glass: 1, total: true });
    setFailed(loadFailedOps());
    setReader((await notificationReaderStatus())?.enabled ?? null);
    if (!saved) return;
    const now = await refreshMoneyLine(true);
    if (now) setState(now);
  }, []);

  useEffect(() => {
    void look();
    // back from Android's permission page
    const again = () => document.visibilityState === "visible" && void look();
    document.addEventListener("visibilitychange", again);
    window.addEventListener(DATA_RELOAD_EVENT, again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener(DATA_RELOAD_EVENT, again);
    };
  }, [look]);

  function change(next: MoneyLineSettings) {
    const wasOff = !s?.line && !s?.notice;
    const on = next.line || next.notice;
    // off for a while: what the bank said meanwhile he already saw in «حسابي»
    const kept = on && wasOff ? { ...next, since: new Date().toISOString() } : next;
    setS(kept);
    saveLineSettings(kept);
    if (on && !loadLinkBackgroundWanted()) saveLinkBackgroundWanted(true);
    if (on && wasOff) void applyLinkBackground();
    void refreshMoneyLine(true).then((now) => {
      if (now) setState(now);
      // «دفعة زبون» on the screen searches his customers with the app closed
      if (on && wasOff) void refreshScreenIndex(true);
    });
  }

  if (!s || !choices) {
    return (
      <PartySheet title="📌 رصيدي على الشاشة" onClose={onClose}>
        <p className="settings-hint">⏳ أحسب الأرصدة…</p>
      </PartySheet>
    );
  }

  const shown = lineRows(choices, s.picks);
  const rest = choices.filter((c) => !s.picks.includes(c.id));
  const total = s.total ? lineTotal(shown, loadAccountsBook(), loadRates()) : null;
  const picked = shown.map((r) => r.id);
  const full = picked.length >= LINE_MOST;
  const move = (i: number) => change({ ...s, picks: picked.map((p, k) => (k === i - 1 ? picked[i]! : k === i ? picked[i - 1]! : p)) });

  return (
    <PartySheet title="📌 رصيدي على الشاشة" onClose={onClose}>
      <div className="money-line-sheet">
        {!native && <p className="settings-hint">الأيقونات والإشعار يعملان على الهاتف فقط.</p>}
        <Switch on={s.line} label="أيقونات حساباتك معًا، فوق كل التطبيقات" onChange={(line) => change({ ...s, line })} />
        {s.line && state && !state.canOverlay && (
          <button type="button" className="dialog-primary" onClick={() => void openOverlaySettings()}>
            اسمح لـ STAR NET بالظهور فوق التطبيقات
          </button>
        )}
        <Switch on={s.notice} label="الأرصدة في إشعار ثابت" onChange={(notice) => change({ ...s, notice })} />
        {s.notice && state && !state.canNotify && (
          <button type="button" className="dialog-primary" onClick={() => void openNotificationSettings()}>
            اسمح بإشعارات STAR NET
          </button>
        )}
        {(s.line || s.notice) && reader === false && (
          <button type="button" className="dialog-secondary" onClick={() => void openKastNotificationAccess()}>
            🏦 اسمح بقراءة إشعارات البنك (ليتغيّر الرقم فورًا)
          </button>
        )}

        {s.line && (
          <>
            <Steps label="الحجم" names={["صغير جدًا", "صغير", "وسط"]} value={s.size} onPick={(size) => change({ ...s, size })} />
            <Steps label="الشفافية" names={["كثيرة", "وسط", "قليلة"]} value={s.glass} onPick={(glass) => change({ ...s, glass })} />
            <p className="settings-hint">🔒 على الشاشة كرة صغيرة فقط. اضغطها فتظهر الأيقونات وأرصدتها 10 ثوانٍ، ثم تعود كرة وحدها، فلقطة الشاشة لا تُظهر شيئًا.</p>
            <button type="button" className="dialog-secondary" onClick={() => void askMoneyLine({ do: "reset" })}>
              ↪️ أعد الأيقونات إلى يمين الشاشة
            </button>
          </>
        )}

        {failed.length > 0 && (
          <div className="money-line-failed">
            <strong>⚠️ عمليات كتبتها على الشاشة ولم تُسجَّل</strong>
            {failed.map(({ op, why }) => (
              <div key={op.id}>
                <span>
                  {ACT_NAMES[op.act]} <bdi dir="ltr">{op.act === "person" ? op.name || op.phone : formatAmount(op.amount ?? (op.paid ?? []).reduce((n, p) => n + p.amount, 0))}</bdi> · {why}
                </span>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => {
                    forgetFailedOp(op.id);
                    setFailed(loadFailedOps());
                  }}
                >
                  سجّلتها بيدي
                </button>
              </div>
            ))}
          </div>
        )}

        <Switch on={s.total} label="المجموع بالأوقية تحتها" onChange={(total) => change({ ...s, total })} />
        {total && (
          <p className="money-line-total">
            {total.row.name}
            <b>
              <bdi dir="ltr">{total.row.text}</bdi> أوقية
            </b>
          </p>
        )}

        <h3 className="money-line-title">يظهر بهذا الترتيب</h3>
        {shown.length === 0 && <p className="settings-hint">اختر حسابًا من القائمة أدناه.</p>}
        <ul className="money-line-list">
          {shown.map((r, i) => (
            <li key={r.id} className="is-on">
              <span className="money-line-name">{r.name}</span>
              <Amount row={r} />
              <button type="button" className="money-line-btn" aria-label={`ارفع ${r.name}`} disabled={i === 0} onClick={() => move(i)}>
                ▲
              </button>
              <button type="button" className="money-line-btn" aria-label={`أخفِ ${r.name}`} onClick={() => change({ ...s, picks: picked.filter((p) => p !== r.id) })}>
                ✕
              </button>
            </li>
          ))}
        </ul>

        {rest.length > 0 && (
          <>
            <h3 className="money-line-title">{full ? `${LINE_MOST} حسابات كحد أقصى` : "أضف حسابًا"}</h3>
            <ul className="money-line-list">
              {rest.map((r) => (
                <li key={r.id}>
                  <button type="button" className="money-line-add" disabled={full} onClick={() => change({ ...s, picks: [...picked, r.id] })}>
                    <span className="money-line-name">➕ {r.name}</span>
                    <Amount row={r} />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <p className="settings-hint">
          الأيقونات كتلة واحدة: اسحبها من أي مكان فيها وتتحرك كلها معًا. الضغطة على الكرة تُظهرها مع الأرصدة 10 ثوانٍ، وضغطة على أيقونة قبل أن تختفي تفتح الكتابة على حسابها. و«＋» يفتح الكتابة فورًا وتختار الحساب: مصروف، دخل، دفعة زبون (ينقص دينه)، دين على زبون (يزيد دينه)، استلمت من مندوب، دفعت لمندوب، نقل، شراء USDT، شحن البطاقة. كل هذا على الشاشة دون فتح التطبيق. الضغط الطويل يعيدها كرة فورًا. ضغطة على المجموع وهو ظاهر تعرض من أين جاء، بأسعار صفحة «العملات». النقطة الصفراء •، أو حافة صفراء على الكرة = عملية قالها البنك ولم تُسجَّل بعد. حافة خضراء أو حمراء = رصيد تحرّك الآن.
        </p>
      </div>
    </PartySheet>
  );
}
