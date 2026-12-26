"use client";

import { useEffect, useState } from "react";
import { loadRenewStates, loadRepInbox, REP_DOWNLINK_EVENT, type StoredInbox } from "@/lib/repDownlinkRun";
import type { InboxRenewal } from "@/lib/repDownlink";

/** 📥 The rep's read-only data from the operator (lib/repDownlink.ts) + the state of his renewal requests; refreshes when a new one arrives. */
export function useRepInbox(): { stored: StoredInbox | null; renewals: Record<string, InboxRenewal> } {
  const [state, setState] = useState<{ stored: StoredInbox | null; renewals: Record<string, InboxRenewal> }>({ stored: null, renewals: {} });
  useEffect(() => {
    const read = () => setState({ stored: loadRepInbox(), renewals: loadRenewStates() });
    read();
    window.addEventListener(REP_DOWNLINK_EVENT, read);
    return () => window.removeEventListener(REP_DOWNLINK_EVENT, read);
  }, []);
  return state;
}
