"use client";

import type { StarlinkAccountSummary } from "@starnet/shared";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getAutoBackupLastRun } from "@/lib/autoBackup";
import { runAutoBackup } from "@/lib/autoBackupRunner";
import { todayKey } from "@/lib/storeSave";

/** Set once a copy of this phone's data from before the new store exists (a phone setting). */
const KEY = "starnet.posBackup";

/** 💾 His Dec 26 2026 condition «أخذ نسخة احتياطية قبل الدمج»: the first time the new store opens on a phone, the daily
 * copy is made at once; a phone with no backup password is told to make one by hand. Selling never waits for it. */
export function PosBackup({ accounts }: { accounts: StarlinkAccountSummary[] | null }) {
  const [state, setState] = useState<"" | "working" | "saved" | "ask">("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!accounts || window.localStorage.getItem(KEY)) return;
    setState("working");
    let gone = false;
    void runAutoBackup(accounts).then((result) => {
      if (gone) return;
      if (result.status === "saved" || getAutoBackupLastRun().date === todayKey()) {
        window.localStorage.setItem(KEY, todayKey());
        setState("saved");
      } else {
        setMessage(result.status === "failed" ? result.message : "");
        setState("ask");
      }
    });
    return () => {
      gone = true;
    };
  }, [accounts]);

  if (state === "working") return <p className="pos-note">💾 نسخة احتياطية قبل أول استعمال… (بِع ولا تنتظر)</p>;
  if (state === "saved") return <p className="pos-note">✅ حُفظت نسخة احتياطية من بياناتك.</p>;
  if (state !== "ask") return null;
  return (
    <div className="pos-ask">
      <span>💾 خذ نسخة كاملة قبل أول بيع{message ? ` (${message})` : ""}</span>
      <Link href="/settings#backup" className="text-action">
        النسخ
      </Link>
      <button
        type="button"
        className="text-action"
        onClick={() => {
          window.localStorage.setItem(KEY, todayKey());
          setState("");
        }}
      >
        تم
      </button>
    </div>
  );
}
