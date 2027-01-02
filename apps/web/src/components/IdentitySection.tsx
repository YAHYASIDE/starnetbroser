"use client";

import { useEffect, useState } from "react";
import { SearchSelect } from "./SearchSelect";
import { demoAccounts } from "@/lib/demoData";
import { loadDemoAccounts } from "@/lib/demoAccountStore";
import { resizeImageToDataUrl } from "@/lib/imageUtils";
import { EVERY_DEVICE, cleanIdentity, everyDeviceIdentity, identityJson, isBirth, loadIdentityMap, ownIdentityIds, saveIdentityMap, withIdentity, type Identity } from "@/lib/identityStore";

type Kind = "passport" | "selfie";

/** Runs `job` with the phone's plugin. The plugin itself must never be what a promise resolves to: Capacitor answers any name on it,
 * `then` too, so awaiting it hangs for good - what he saved here never reached the phone (found Dec 27 2026). */
async function withPlugin<T>(job: (p: typeof import("@starnet/local-browser-plugin").LocalBrowser) => Promise<T>): Promise<T> {
  const { LocalBrowser } = await import("@starnet/local-browser-plugin");
  return job(LocalBrowser);
}

/** ⚙️ «🪪 بيانات التوثيق»: one person for every device (his Dec 27 2026 ask) - legal name, nationality, birth date, passport number -
 * and, folded, a device with its own person. Starlink's «Your Information» page is then filled by itself; the document's photo and
 * the sending are his. Phone only - never backed up or shared. */
export function IdentitySection() {
  const [accounts, setAccounts] = useState<{ id: string; name: string; email: string }[]>([]);
  const [map, setMap] = useState(() => loadIdentityMap());
  const [pick, setPick] = useState(EVERY_DEVICE);
  const [form, setForm] = useState<Identity>(() => ({ ...cleanIdentity({}), ...(everyDeviceIdentity(map) ?? {}) }));
  const [others, setOthers] = useState(false);
  const [photos, setPhotos] = useState<Record<Kind, boolean>>({ passport: false, selfie: false });
  const [note, setNote] = useState("");

  useEffect(() => {
    setAccounts(
      loadDemoAccounts(demoAccounts)
        .filter((a) => !a.deletedAt)
        .map((a) => ({ id: a.id, name: a.name, email: a.expectedEmail || a.starlinkAccountEmail || "" })),
    );
    void withPlugin((p) => p.identityStatus()).then((s) => setPhotos({ passport: s.passport, selfie: s.selfie })).catch(() => undefined);
    void withPlugin((p) => p.saveIdentity({ people: identityJson(loadIdentityMap()) })).catch(() => undefined);
  }, []);

  const choose = (id: string) => {
    setPick(id);
    setForm({ ...cleanIdentity({}), ...((id === EVERY_DEVICE ? everyDeviceIdentity(map) : map[id]) ?? {}) });
    setNote("");
  };

  const save = async () => {
    const birthBad = form.birth !== "" && !isBirth(form.birth);
    if (birthBad) return setNote("⛔ تاريخ الميلاد غير صحيح");
    const next = withIdentity(map, pick, form);
    saveIdentityMap(next);
    setMap(next);
    try {
      await withPlugin((p) => p.saveIdentity({ people: identityJson(next) }));
      setNote(pick === EVERY_DEVICE ? "✓ حُفظت - تُعبَّأ وحدها في كل جهاز تفتحه من الآن" : "✓ حُفظت - تُعبَّأ وحدها في هذا الجهاز");
    } catch {
      setNote("✓ حُفظت على الهاتف (التعبئة التلقائية في تطبيق الأندرويد فقط)");
    }
  };

  const upload = async (kind: Kind, file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 1600, 0.85);
      await withPlugin((p) => p.saveIdentityPhoto({ kind, dataUrl }));
      setPhotos((p) => ({ ...p, [kind]: true }));
      setNote("✓ حُفظت صورة السيلفي");
    } catch {
      setNote("⛔ تعذّر حفظ الصورة (تعمل في تطبيق الأندرويد فقط)");
    }
  };

  const drop = async (kind: Kind) => {
    try {
      await withPlugin((p) => p.deleteIdentityPhoto({ kind }));
    } catch {
      /* nothing to delete */
    }
    setPhotos((p) => ({ ...p, [kind]: false }));
  };

  const set = (k: keyof Identity, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const own = ownIdentityIds(map).filter((id) => accounts.some((a) => a.id === id));
  const everyone = everyDeviceIdentity(map);

  return (
    <section className="section" id="identity">
      <h2 className="section-title">🪪 بيانات التوثيق</h2>
      <p className="settings-hint">
        اكتبها مرة واحدة، فتُعبَّأ صفحة «Your Information» في ستارلينك وحدها في كل جهاز. صورة الجواز أو البطاقة تضيفها أنت في الصفحة، ثم تراجع وترسل. البيانات على هذا الهاتف فقط.
      </p>
      <p className="settings-hint" data-tour="identity-every">
        {pick === EVERY_DEVICE ? <strong>{everyone ? `✓ لكل الأجهزة: ${everyone.name || everyone.passport}` : "لكل الأجهزة: لم تُحفظ بعد"}</strong> : <strong>لهذا الجهاز وحده</strong>}
      </p>
      {pick !== "" && (
        <div className="identity-form">
          <label className="form-field">
            <span>الاسم الكامل كما في الجواز</span>
            <input dir="ltr" placeholder="Full Legal Name" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </label>
          <label className="form-field">
            <span>الجنسية بالإنجليزية</span>
            <input dir="ltr" placeholder="Mauritania" value={form.nationality} onChange={(e) => set("nationality", e.target.value)} />
          </label>
          <label className="form-field">
            <span>تاريخ الميلاد</span>
            <input type="date" dir="ltr" value={form.birth} onChange={(e) => set("birth", e.target.value)} />
          </label>
          <label className="form-field">
            <span>رقم الجواز</span>
            <input dir="ltr" placeholder="Passport Number" value={form.passport} onChange={(e) => set("passport", e.target.value)} />
          </label>
          <div className="wa-suggest-actions">
            <button type="button" className="dialog-primary" onClick={() => void save()}>
              💾 احفظ
            </button>
          </div>
        </div>
      )}
      {note && <p className="settings-hint">{note}</p>}
      <button
        type="button"
        className="text-action"
        aria-expanded={others}
        onClick={() => {
          setOthers(!others);
          choose(others ? EVERY_DEVICE : "");
        }}
      >
        {others ? "▴ رجوع إلى بيانات كل الأجهزة" : `▾ جهاز باسم شخص آخر${own.length ? ` (${own.length})` : ""}`}
      </button>
      {others && (
        <div className="form-field">
          <span>اختر الجهاز</span>
          <SearchSelect
            label="الجهاز"
            placeholder="ابحث باسم الجهاز أو بريده"
            options={accounts.map((a) => ({ id: a.id, name: `${map[a.id] ? "✓ " : ""}${a.name || a.email}`, hint: a.name ? a.email : undefined }))}
            value={pick}
            onChange={choose}
          />
        </div>
      )}
      <div className="wa-suggest-actions">
        <span>🤳 صورة السيلفي: {photos.selfie ? "✓ محفوظة" : "— لم تُضف"}</span>
        <label className="dialog-secondary" style={{ cursor: "pointer" }}>
          {photos.selfie ? "استبدال" : "إضافة"}
          <input type="file" accept="image/*" hidden onChange={(e) => void upload("selfie", e.target.files?.[0])} />
        </label>
        {photos.selfie && (
          <button type="button" className="text-action" onClick={() => void drop("selfie")}>
            🗑️ حذف
          </button>
        )}
      </div>
      {photos.passport && (
        <div className="wa-suggest-actions">
          <span>📕 صورة جواز محفوظة من قبل، لم تعد تُستخدم</span>
          <button type="button" className="text-action" onClick={() => void drop("passport")}>
            🗑️ حذف
          </button>
        </div>
      )}
    </section>
  );
}
