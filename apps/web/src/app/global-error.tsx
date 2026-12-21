"use client";

import { useEffect } from "react";
import { recordScreenError } from "@/lib/screenErrors";

/** 🧯 The last net: an error in the app's frame itself (not one screen) - a plain page with «أعد فتح التطبيق»
 * instead of a blank screen. Data is never touched here. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    recordScreenError("app", error);
  }, [error]);
  return (
    <html lang="ar" dir="rtl">
      <body style={{ background: "#060A14", color: "#e8ecf4", fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <h2>⚠️ تعذّر فتح التطبيق</h2>
        <p>بياناتك محفوظة ولم يُحذف شيء.</p>
        <p dir="ltr" style={{ opacity: 0.7, fontSize: 13 }}>{error.message.slice(0, 160)}</p>
        <button type="button" onClick={() => reset()} style={{ minHeight: 44, padding: "0 18px", marginInlineEnd: 8 }}>
          🔄 حاول مرة أخرى
        </button>
        <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 44, padding: "0 18px" }}>
          ↻ أعد فتح التطبيق
        </button>
      </body>
    </html>
  );
}
