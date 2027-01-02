"use client";

import { useEffect, useState } from "react";
import { loadLinkBackgroundWanted, saveLinkBackgroundWanted } from "@/lib/linkBackground";
import { applyLinkBackground } from "@/lib/linkBackgroundNative";
import { isRunningInAndroidApp } from "@/lib/localBrowser";

/** 🔔 The team keeps running with the app closed (a small persistent notification) - lib/linkBackground.ts. */
export function LinkBackgroundToggle() {
  const [on, setOn] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => {
    setOn(loadLinkBackgroundWanted());
    setNative(isRunningInAndroidApp());
  }, []);
  if (!native) return null;
  const change = (next: boolean) => {
    saveLinkBackgroundWanted(next);
    setOn(next);
    void applyLinkBackground();
  };
  return (
    <>
      <label className="toggle-switch-row" data-tour="link-background">
        <span>🔔 الفريق يعمل والتطبيق مغلق</span>
        <span className={`toggle-switch${on ? " toggle-switch-on" : ""}`}>
          <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
          <span className="toggle-switch-thumb" />
        </span>
      </label>
      <p className="settings-hint">
        عند التشغيل يظهر إشعار ثابت «🔗 الفريق يُزامَن في الخلفية»، وتصل التغييرات وجلسات Starlink من هواتف الفريق وتظهر إشعاراتها وأنت لا تفتح التطبيق - ومعها مزامنة المندوبين (أجهزتهم وزبائنهم وطلبات التجديد؛ جلساتهم حين تفتح التطبيق). بعد إعادة تشغيل الهاتف يعمل حين تفتح التطبيق مرة.
      </p>
    </>
  );
}
