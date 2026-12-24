"use client";

/**
 * ✅ What a rep's devices and customers do to the operator's stores, once the rules decided (repSync.ts `planIncoming`) - the same step for
 * both versions of the reps' link (repSyncRun.ts, repLinkTeam.ts):
 *  1. the new devices, under the rep - without a customer, without money;
 *  2. his customers (name + phone only): created as his, or changed only where the operator did not change them since;
 *  3. a customer attached only to a device that has none yet.
 * A device the operator already has is never written from here.
 */

import { commitClientStore, loadClientStore, type ClientStore } from "./clientStore";
import { commitDemoAccounts, loadDemoAccounts } from "./demoAccountStore";
import { demoAccounts } from "./demoData";
import { applyRepChangeSet } from "./repChanges";
import { devicesChangeSet } from "./repDevices";
import type { IncomingPlan } from "./repSync";
import { readStores } from "./repWorkspace";

/** Throws when the phone has no room for the new devices (nothing is counted as taken then). */
export function applyIncoming(rep: { id: string; name?: string }, devices: Record<string, Record<string, unknown>>, incoming: IncomingPlan, now: Date): void {
  const { plan, customers } = incoming;
  const at = now.toISOString();
  if (plan.install.length > 0) {
    const result = applyRepChangeSet(readStores(), devicesChangeSet(devices, plan.install.map((d) => d.id)), rep.id, now);
    for (const [key, value] of Object.entries(result.stores)) window.localStorage.setItem(key, JSON.stringify(value));
  }
  if (customers.creates.length > 0 || customers.patches.length > 0) {
    const before = loadClientStore();
    const next: ClientStore = { ...before };
    for (const c of customers.creates) {
      // ✍️ his customer carries his name, not this phone's (lib/authorMark.ts)
      next[c.id] = { id: c.id, name: c.name, ...(c.phone ? { phone: c.phone } : {}), repSegments: [{ repId: rep.id, from: at, carry: false }], createdAt: at, updatedAt: at, ...(rep.name ? { by: rep.name } : {}) };
    }
    for (const p of customers.patches) {
      const mine = next[p.id];
      if (mine) next[p.id] = { ...mine, ...p.patch, updatedAt: at };
    }
    commitClientStore(before, next);
  }
  if (customers.links.length > 0) {
    const current = loadDemoAccounts(demoAccounts);
    const link = new Map(customers.links.map((l) => [l.deviceId, l.clientId]));
    commitDemoAccounts(current, current.map((a) => (link.has(a.id) && !a.clientId ? { ...a, clientId: link.get(a.id) } : a)), "rep-sync");
  }
}
