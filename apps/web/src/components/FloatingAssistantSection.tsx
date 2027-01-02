"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KlasMemory } from "@/components/KlasMemory";
import { openAccessibilitySettings, recipeServiceStatus } from "@/lib/assistantNative";
import { assistantStart, assistantStatus, assistantStop, isRunningInAndroidApp, openOverlaySettings } from "@/lib/localBrowser";
import { isRepWorkspace } from "@/lib/repMode";
import { refreshScreenIndex } from "@/lib/screenIndexRun";

/** 👁 The floating «كلاص» over other apps: on/off, and the two permissions it needs («الظهور فوق التطبيقات» and seeing the screen). */
export function FloatingAssistantSection() {
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [canOverlay, setCanOverlay] = useState(false);
  const [running, setRunning] = useState(false);
  const [sees, setSees] = useState(false);
  const [rep, setRep] = useState(false);
  const [memory, setMemory] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const look = useCallback(async () => {
    const [status, service] = await Promise.all([assistantStatus(), recipeServiceStatus()]);
    setCanOverlay(status.canOverlay);
    setRunning(status.running);
    setSees(service.connected);
    setLoaded(true);
  }, []);
  useEffect(() => {
    setRep(isRepWorkspace());
    void look();
    // back from Android's settings
    const back = () => document.visibilityState === "visible" && void look();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [look]);

  if (rep) return null;
  if (!isRunningInAndroidApp()) return <p className="settings-hint">زر «كلاص» العائم متاح داخل تطبيق الهاتف فقط.</p>;

  async function toggle(on: boolean) {
    setMessage(null);
    if (!on) {
      await assistantStop();
      setRunning(false);
      return;
    }
    const started = await assistantStart();
    setRunning(started);
    if (started) void refreshScreenIndex(true);
    else {
      setMessage("اسمح لـSTAR NET بـ«الظهور فوق التطبيقات» ثم أعد المحاولة.");
      setCanOverlay(false);
    }
  }

  return (
    <div className="morning-digest-settings" data-tour="klas-screen">
      <label className="toggle-switch-row">
        <span>👁 زر «كلاص» فوق كل التطبيقات</span>
        <span className={`toggle-switch${running ? " toggle-switch-on" : ""}`}>
          <input type="checkbox" checked={running} disabled={!loaded} onChange={(e) => void toggle(e.target.checked)} />
          <span className="toggle-switch-thumb" />
        </span>
      </label>
      {loaded && !canOverlay && (
        <button type="button" className="dialog-primary" onClick={() => void openOverlaySettings()}>
          اسمح بـ«الظهور فوق التطبيقات»
        </button>
      )}
      {loaded && canOverlay && running && !sees && (
        <>
          <button type="button" className="dialog-primary" onClick={() => void openAccessibilitySettings()}>
            ⚙️ شغّل رؤية الشاشة
          </button>
          <p className="settings-hint">
            اختر «STAR NET» من القائمة وشغّله. إن رفض الهاتف وقال «إعداد مقيَّد»: معلومات التطبيق ← ⋮ ← «السماح بالإعدادات المقيَّدة»، ثم أعد المحاولة. وبعض تطبيقات
            البنوك لا تعمل ما دامت رؤية الشاشة مشغّلة، فأوقفها عندها.
          </p>
        </>
      )}
      {message && <p className="settings-hint">{message}</p>}
      <p className="settings-hint">
        اضغطه فوق أي تطبيق: يعطيك الإيميل والكود والاسم والرقم الظاهرة للنسخ، ويريك جهازها إن كان في STAR NET. اسحبه إلى أي مكان.
      </p>
      <p className="settings-hint">
        🎙️ «قل له ماذا يعمل هنا»: يعمل في ذلك التطبيق أمامك ويسألك قبل الإرسال والحذف والشراء. ⏹ أو ضغطة على زره توقفه. عندها فقط تذهب الشاشة إلى Claude بمفتاحك، دون
        رقم البطاقة والرقم السري للبنك ورموز الدخول.
      </p>
      <p className="settings-hint">🧾 واضغطه مطولًا فوق إيصال بنكي: يفحص رقمه وتاريخه، ويقول لك إن فحصه أحد الفريق من قبل. نتائجه في «📥 لقطات التحويل».</p>
      <button type="button" className="text-action" onClick={() => router.push("/?action=recipes")}>
        📝 وصفاتي
      </button>
      <button type="button" className="text-action" onClick={() => setMemory(true)}>
        🧠 ما تعلّمه وما سجّله
      </button>
      {memory && <KlasMemory onClose={() => setMemory(false)} />}
    </div>
  );
}
