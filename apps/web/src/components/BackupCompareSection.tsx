"use client";

import { useMemo, useState } from "react";
import { readEncryptedBackupFile } from "@/lib/accountBackup";
import { getAutoBackupPassword } from "@/lib/autoBackup";
import { addMissing, COMPARE_STORES, compareWithBackup, restoreRecord, type CompareRow, type CompareStore } from "@/lib/backupCompare";
import { deletedNow } from "@/lib/deletedOpsStore";
import { browserLinkStorage, loadActivityLog, loadOrigins } from "@/lib/deviceLink";

function currentData(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const def of COMPARE_STORES) {
    const v = window.localStorage.getItem(def.key);
    if (v !== null) out[def.key] = v;
  }
  return out;
}

const PAGE = 150;

/**
 * 🧾 «قارن بنسخة احتياطية» (his Dec 12 2026 ask) - read only until he presses «↩️ أرجعه» on ONE line and confirms
 * (lib/backupCompare.ts). The backup is never restored as a whole, nothing is removed.
 */
export function BackupCompareSection() {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState(() => (typeof window === "undefined" ? "" : getAutoBackupPassword() ?? ""));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{ rows: CompareRow[]; exportedAt: string; backup: Record<string, string> } | null>(null);
  const [store, setStore] = useState<CompareStore | "all">("all");
  const [onlyGone, setOnlyGone] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [restored, setRestored] = useState<Set<string>>(new Set());

  async function run() {
    setMessage(null);
    if (!file) return setMessage("اختر ملف النسخة أولًا");
    if (!password) return setMessage("أدخل كلمة مرور النسخة");
    setBusy(true);
    try {
      const read = await readEncryptedBackupFile(await file.text(), password);
      if (!read.ok) return setMessage(read.message);
      if (!Object.keys(read.data).length) return setMessage("هذه نسخة قديمة (أجهزة فقط) - لا تحمل العمليات للمقارنة");
      const s = browserLinkStorage();
      const rows = compareWithBackup({ backup: read.data, current: currentData(), activity: loadActivityLog(s), origins: loadOrigins(s), deleted: deletedNow() });
      setResult({ rows, exportedAt: read.exportedAt, backup: read.data });
      setRestored(new Set());
      setShown(PAGE);
    } catch {
      setMessage("تعذّرت قراءة النسخة");
    } finally {
      setBusy(false);
    }
  }

  function restore(row: CompareRow) {
    const def = COMPARE_STORES.find((d) => d.id === row.store)!;
    const what = `${def.label} · ${row.owner ? `${row.owner} · ` : ""}${row.label}${row.date ? ` · ${row.date}` : ""}`;
    if (!window.confirm(`أرجع هذا السطر كما كان في النسخة؟\n${what}\n${row.kind === "gone" ? "سيُضاف من جديد." : "سيعود كما كان (يُلغى التغيير عليه)."} لا يتغير غيره.`)) return;
    try {
      window.localStorage.setItem(def.key, restoreRecord(window.localStorage.getItem(def.key), row.store, row.rid, row.old));
      setRestored((prev) => new Set(prev).add(`${row.store}|${row.rid}`));
      setMessage("✓ أُرجع. افتح الصفحة من جديد لتراه - ويصل إلى هواتف الفريق في الجولة القادمة.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "تعذّر الإرجاع - لم يتغير شيء");
    }
  }

  function addAll() {
    if (!result) return;
    const missing = result.rows.filter((r) => r.kind === "gone" && !restored.has(`${r.store}|${r.rid}`));
    const cur: Record<string, string | null> = {};
    for (const def of COMPARE_STORES) cur[def.key] = window.localStorage.getItem(def.key);
    const plan = addMissing(cur, missing);
    if (!plan.added) return setMessage(plan.skippedDeleted ? `لا شيء يُضاف (${plan.skippedDeleted} محذوف عندك عمدًا)` : "✓ لا ينقصك شيء من هذه النسخة");
    const parts = COMPARE_STORES.filter((d) => plan.writes[d.key]).map((d) => `${d.label}: ${missing.filter((r) => r.store === d.id && !r.deletedHere).length}`);
    if (!window.confirm(`تُضاف ${plan.added} سجلًا غير موجود عندك:\n${parts.join("\n")}\n${plan.skippedDeleted ? `(${plan.skippedDeleted} محذوف عندك عمدًا - لا يُضاف)\n` : ""}لا يُحذف ولا يُستبدل شيء. ما اختلف في الطرفين يبقى في القائمة لتختار. متابعة؟`)) return;
    try {
      for (const [key, text] of Object.entries(plan.writes)) window.localStorage.setItem(key, text);
      setRestored((prev) => {
        const next = new Set(prev);
        for (const r of missing) if (!r.deletedHere) next.add(`${r.store}|${r.rid}`);
        return next;
      });
      setMessage(`✓ أُضيف ${plan.added} سجلًا${plan.failed ? ` (تعذّر ${plan.failed})` : ""}. أعد فتح الصفحة لتراها. اعمل نسخة احتياطية الآن.`);
    } catch {
      setMessage("تعذّرت الكتابة (الهاتف ممتلئ؟) - لم يتغير شيء");
    }
  }

  const counts = useMemo(() => {
    const c: Partial<Record<CompareStore, number>> = {};
    for (const r of result?.rows ?? []) c[r.store] = (c[r.store] ?? 0) + 1;
    return c;
  }, [result]);
  const rows = (result?.rows ?? []).filter((r) => (store === "all" || r.store === store) && (!onlyGone || r.kind === "gone"));

  return (
    <div className="auth-form backup-compare">
      <p className="settings-hint">اختر نسخة قديمة (مثل 9 أو 10 ديسمبر): يظهر كل ما كان فيها واختفى الآن أو تغيّر مبلغه أو حالته، ومن غيّره ومتى إن كان معروفًا. للقراءة فقط - لا تُستعاد النسخة ولا يُمسح شيء. «↩️ أرجعه» يرجع سطرًا واحدًا بعد موافقتك. إن كان الملف نسخة هاتف آخر (YOUBE) فـ«➕ أضف كل ما ينقصني» يضيف ما ليس عندك فقط، وسطر «تغيّر» + «↩️ أرجعه» يأخذ نسخة الملف مكان ما عندك.</p>
      <label className="backup-file-pick">
        <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <span className="backup-file-button">📂 اختر ملف النسخة</span>
        <span className="backup-file-name">{file ? file.name : "لم تختر ملفًا بعد"}</span>
      </label>
      <input className="search-input" type="password" placeholder="كلمة مرور النسخة الاحتياطية" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="settings-actions">
        <button type="button" className="btn-icon" disabled={busy} onClick={() => void run()}>{busy ? "⏳ جارِ المقارنة…" : "🧾 قارن"}</button>
      </div>
      {message && <div className="account-card-alert">{message}</div>}

      {result && (
        <>
          <p className="backup-compare-summary">
            نسخة {new Date(result.exportedAt).toLocaleString("ar-u-nu-latn")}: {result.rows.length === 0 ? "✓ لا شيء اختفى أو تغيّر" : `${result.rows.length} سطر (${result.rows.filter((r) => r.kind === "gone").length} اختفى)`}
          </p>
          {result.rows.length > 0 && (
            <>
              <div className="rep-period-chips" role="tablist" aria-label="النوع">
                <button type="button" className={`rep-period-chip${store === "all" ? " rep-period-chip-active" : ""}`} onClick={() => setStore("all")}>الكل {result.rows.length}</button>
                {COMPARE_STORES.filter((d) => counts[d.id]).map((d) => (
                  <button key={d.id} type="button" className={`rep-period-chip${store === d.id ? " rep-period-chip-active" : ""}`} onClick={() => setStore(d.id)}>{d.label} {counts[d.id]}</button>
                ))}
              </div>
              {result.rows.some((r) => r.kind === "gone" && !r.deletedHere && !restored.has(`${r.store}|${r.rid}`)) && (
                <button type="button" className="btn-icon" onClick={addAll}>➕ أضف كل ما ينقصني ({result.rows.filter((r) => r.kind === "gone" && !r.deletedHere && !restored.has(`${r.store}|${r.rid}`)).length})</button>
              )}
              <label className="rep-compare-only">
                <input type="checkbox" checked={onlyGone} onChange={(e) => setOnlyGone(e.target.checked)} /> ما اختفى فقط
              </label>
              <button
                type="button"
                className="dialog-secondary"
                onClick={() => {
                  const text = rows
                    .map((r) => `${r.kind === "gone" ? "اختفى" : "تغيّر"} · ${COMPARE_STORES.find((d) => d.id === r.store)!.label} · ${r.date ?? ""} · ${r.owner ? `${r.owner} · ` : ""}${r.label}${r.changes.map((c) => ` | ${c.field}: ${c.was} ← ${c.now}`).join("")}${r.who ? ` | 👤 ${r.who}` : ""}`)
                    .join("\n");
                  void navigator.clipboard?.writeText(`🧾 مقارنة بنسخة ${result.exportedAt} - ${rows.length} سطر\n${text}`).then(() => setMessage("✓ نُسخت القائمة - الصقها وأرسلها"), () => setMessage("تعذّر النسخ"));
                }}
              >
                📋 انسخ القائمة ({rows.length})
              </button>
              <ul className="backup-compare-list">
                {rows.slice(0, shown).map((r) => {
                  const done = restored.has(`${r.store}|${r.rid}`);
                  return (
                    <li key={`${r.store}|${r.rid}`} className={`backup-compare-row${r.kind === "gone" ? " is-gone" : ""}`}>
                      <div className="backup-compare-head">
                        <span className={`rep-compare-kind is-diff`}>{r.kind === "gone" ? "اختفى" : "تغيّر"}</span>
                        <small>{COMPARE_STORES.find((d) => d.id === r.store)!.label}</small>
                        {r.date && <small><bdi dir="ltr">{r.date}</bdi></small>}
                      </div>
                      <strong>{r.owner ? `${r.owner} · ` : ""}{r.label}</strong>
                      {r.changes.map((c) => (
                        <span key={c.field} className="backup-compare-change">{c.field}: <bdi dir="auto">{c.was}</bdi> ← الآن <bdi dir="auto">{c.now}</bdi></span>
                      ))}
                      <small className="backup-compare-who">{r.who ? `👤 ${r.who}` : "👤 من غيّره غير معروف على هذا الهاتف"}</small>
                      <button type="button" className="dialog-secondary" disabled={done} onClick={() => restore(r)}>{done ? "✓ أُرجع" : "↩️ أرجعه"}</button>
                    </li>
                  );
                })}
              </ul>
              {rows.length > shown && <button type="button" className="dialog-secondary" onClick={() => setShown((n) => n + PAGE)}>عرض المزيد ({rows.length - shown})</button>}
            </>
          )}
        </>
      )}
    </div>
  );
}
