"use client";

import { useMemo, useState } from "react";
import { loadClientStore } from "@/lib/clientStore";
import { deletedNow } from "@/lib/deletedOpsStore";
import { browserLinkStorage, loadActivityLog, loadCloud, loadConflicts, loadLinkState, loadOrigins } from "@/lib/deviceLink";
import { teamSelf } from "@/lib/teamSelf";
import { buildDeviceTrace } from "@/lib/deviceTrace";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** 🔎 «سجل الجهاز» - read only (lib/deviceTrace.ts): everything this phone knows about the device, to copy and send. */
export function DeviceTraceSheet({ accountId, accountName, onClose }: { accountId: string; accountName: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = useMemo(() => {
    try {
      const s = browserLinkStorage();
      const state = loadLinkState(s);
      return buildDeviceTrace({
        accountId,
        devices: readJson("starnet_demo_accounts_v1", []),
        ledger: readJson("starnet_customer_ledger_v1", {}),
        clients: loadClientStore(),
        reps: readJson("starnet_representatives_v1", {}),
        deleted: deletedNow(),
        conflicts: loadConflicts(s),
        activity: loadActivityLog(s),
        origins: loadOrigins(s),
        moves: readJson("starnet_client_moves_v1", []),
        link: { lastAt: state.lastAt, lastMessage: state.lastMessage, cloudMessage: loadCloud(s).lastMessage, me: teamSelf(s)?.name },
      });
    } catch (e) {
      return `تعذّر بناء السجل: ${e instanceof Error ? e.message : String(e)}`;
    }
  }, [accountId]);

  return (
    <div className="party-sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="party-sheet" role="dialog" aria-modal="true" aria-label="سجل الجهاز" onClick={(e) => e.stopPropagation()}>
        <div className="party-sheet-head">
          <strong>🔎 سجل الجهاز - {accountName}</strong>
          <button type="button" className="dialog-close" onClick={onClose} aria-label="إغلاق">×</button>
        </div>
        <p className="settings-hint">للقراءة فقط - لا يتغير شيء. انسخه وأرسله: فيه كل عمليات الجهاز و D، ومن غيّر أو حذف من هواتف الفريق ومتى، والتعارضات والنقل.</p>
        <button
          type="button"
          className="dialog-primary"
          onClick={() => {
            void navigator.clipboard?.writeText(text).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? "✓ نُسخ" : "📋 انسخ السجل"}
        </button>
        <pre className="device-trace-text" dir="auto">{text}</pre>
      </div>
    </div>
  );
}
