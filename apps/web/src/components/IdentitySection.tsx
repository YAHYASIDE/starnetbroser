"use client";

import { useEffect, useState } from "react";
import { demoAccounts } from "@/lib/demoData";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { resizeImageToDataUrl } from "@/lib/imageUtils";
import { cleanIdentity, hasIdentity, identityJson, isBirth, loadIdentityMap, saveIdentityMap, withIdentity, type Identity } from "@/lib/identityStore";

type Kind = "passport" | "selfie";

async function plugin() {
  const { LocalBrowser } = await import("@starnet/local-browser-plugin");
  return LocalBrowser;
}

/** ⚙️ «🪪 بيانات التوثيق»: per device - legal name, nationality, birth date, passport number - plus ONE passport photo and ONE selfie.
 * Starlink's «Your Information» page is then filled by itself (never sent: he reviews). Phone only - never backed up or shared. */
export function IdentitySection() {
  const [accounts, setAccounts] = useState<{ id: string; name: string; email: string }[]>([]);
  const [map, setMap] = useState(() => loadIdentityMap());
  const [pick, setPick] = useState("");
  const [form, setForm] = useState<Identity>(() => cleanIdentity({}));
  const [photos, setPhotos] = useState<Record<Kind, boolean>>({ passport: false, selfie: false });
  const [note, setNote] = useState("");

  useEffect(() => {
    setAccounts(
      loadDemoAccounts(demoAccounts)
        .filter((a) => !a.deletedAt)
        .map((a) => ({ id: a.id, name: a.name, email: a.expectedEmail || a.starlinkAccountEmail || "" })),
    );
    void plugin().then((p) => p.identityStatus()).then((s) => setPhotos({ passport: s.passport, selfie: s.selfie })).catch(() => undefined);
    void plugin().then((p) => p.saveIdentity({ people: identityJson(loadIdentityMap()) })).catch(() => undefined);
  }, []);

  const choose = (id: string) => {
    setPick(id);
    setForm({ ...cleanIdentity({}), ...(map[id] ?? {}) });
    setNote("");
  };

  const save = async () => {
    const birthBad = form.birth !== "" && !isBirth(form.birth);
    if (birthBad) return setNote("⛔ تاريخ الميلاد غير صحيح");
    const next = withIdentity(map, pick, form);
    saveIdentityMap(next);
    setMap(next);
    try {
      await (await plugin()).saveIdentity({ people: identityJson(next) });
      setNote("✓ حُفظت - تُعبَّأ صفحة Your Information لهذا الجهاز وحدها");
    } catch {
      setNote("✓ حُفظت على الهاتف (التعبئة التلقائية في تطبيق الأندرويد فقط)");
    }
  };

  const upload = async (kind: Kind, file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 1600, 0.85);
      await (await plugin()).saveIdentityPhoto({ kind, dataUrl });
      setPhotos((p) => ({ ...p, [kind]: true }));
      setNote(kind === "passport" ? "✓ حُفظت صورة الجواز" : "✓ حُفظت صورة السيلفي");
    } catch {
      setNote("⛔ تعذّر حفظ الصورة (تعمل في تطبيق الأندرويد فقط)");
    }
  };

  const drop = async (kind: Kind) => {
    try {
      await (await plugin()).deleteIdentityPhoto({ kind });
    } catch {
      /* nothing to delete */
    }
    setPhotos((p) => ({ ...p, [kind]: false }));
  };

  const set = (k: keyof Identity, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const done = Object.values(map).filter(hasIdentity).length;

  return (
    <section className="section" id="identity">
      <h2 className="section-title">🪪 بيانات التوثيق</h2>
      <p className="settings-hint">
        تُعبَّأ صفحة «Your Information» في ستارلينك وحدها: الاسم والجنسية وتاريخ الميلاد ورقم الجواز، وتُرفق صورة الجواز والسيلفي بلا اختيار منك. لا يضغط التطبيق «إرسال» - تراجع وترسل أنت. البيانات على هذا الهاتف فقط (لا نسخة احتياطية ولا فريق). مُعبَّأ لـ {done} جهاز.
      </p>
      {(["passport", "selfie"] as Kind[]).map((k) => (
        <div key={k} className="wa-suggest-actions">
          <span>{k === "passport" ? "📕 صورة صفحة الجواز" : "🤳 صورة السيلفي"}: {photos[k] ? "✓ محفوظة" : "— لم تُضف"}</span>
          <label className="dialog-secondary" style={{ cursor: "pointer" }}>
            {photos[k] ? "استبدال" : "إضافة"}
            <input type="file" accept="image/*" hidden onChange={(e) => void upload(k, e.target.files?.[0])} />
          </label>
          {photos[k] && (
            <button type="button" className="text-action" onClick={() => void drop(k)}>
              🗑️ حذف
            </button>
          )}
        </div>
      ))}
      <select className="settings-input" value={pick} onChange={(e) => choose(e.target.value)}>
        <option value="">اختر الجهاز…</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {map[a.id] ? "✓ " : ""}
            {a.name || a.email}
          </option>
        ))}
      </select>
      {pick && (
        <>
          <input className="settings-input" dir="ltr" placeholder="Full Legal Name (as on the passport)" value={form.name} onChange={(e) => set("name", e.target.value)} />
          <input className="settings-input" dir="ltr" placeholder="Nationality (Mauritania)" value={form.nationality} onChange={(e) => set("nationality", e.target.value)} />
          <label className="settings-hint">
            تاريخ الميلاد
            <input className="settings-input" type="date" dir="ltr" value={form.birth} onChange={(e) => set("birth", e.target.value)} />
          </label>
          <input className="settings-input" dir="ltr" placeholder="Passport Number" value={form.passport} onChange={(e) => set("passport", e.target.value)} />
          <div className="wa-suggest-actions">
            <button type="button" className="dialog-primary" onClick={() => void save()}>
              💾 احفظ
            </button>
          </div>
        </>
      )}
      {note && <p className="settings-hint">{note}</p>}
    </section>
  );
}
