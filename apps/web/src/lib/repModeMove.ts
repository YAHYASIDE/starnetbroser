/**
 * 📱➡️ The devices a rep put in «📱 أجهزة للإرسال» (the add-and-send screen, from before his app had its own devices) used to reach the operator
 * only as files through the bot. Once his phone is on the link (repLinkPhone.ts) they become ordinary devices of his app and go out by
 * themselves: the same id, so the sign-in of a device's browser stays its own, and the customer he typed is one of his customers.
 *
 * One he already sent as a file stays on that screen: the operator has it, or refused it. Pure.
 */

import type { ClientStore } from "./clientStore";
import { deviceDisplayName, type RepModeDevice } from "./repDeviceTransfer";
import { ACCOUNTS_KEY, CLIENTS_KEY, type StoreValues } from "./repWorkspace";
import { blankDevice } from "./saleDevices";

type Rec = Record<string, unknown>;

/** Null = nothing to move. `stores`: what to write · `left`: what stays on that screen. */
export function moveModeDevices(stores: StoreValues, list: RepModeDevice[], now: Date): { stores: StoreValues; left: RepModeDevice[]; moved: string[] } | null {
  const unsent = list.filter((d) => !d.sentAt);
  if (unsent.length === 0) return null;
  const accounts = Array.isArray(stores[ACCOUNTS_KEY]) ? (stores[ACCOUNTS_KEY] as Rec[]) : [];
  const have = new Set(accounts.map((a) => String(a.id)));
  const clients: ClientStore = { ...((stores[CLIENTS_KEY] ?? {}) as ClientStore) };
  const added: Rec[] = [];
  const at = now.toISOString();
  for (const d of unsent) {
    // written before, and the screen's own list was not (the phone closed in between)
    if (have.has(d.id)) continue;
    const name = d.clientName.trim();
    const phone = d.phone?.trim();
    const known = Object.values(clients).find((c) => c.name.trim() === name && (!phone || !c.phone || c.phone === phone));
    const client = known ?? { id: `rm-${d.id}`, name, ...(phone ? { phone } : {}), createdAt: d.createdAt || at, updatedAt: at };
    clients[client.id] = client;
    added.push({
      ...blankDevice(d.id, d.createdAt || at),
      name: deviceDisplayName(d),
      clientId: client.id,
      ...(phone ? { phone } : {}),
      ...(d.email ? { expectedEmail: d.email } : {}),
      ...(d.emailPassword ? { expectedEmailPassword: d.emailPassword } : {}),
      ...(d.wifiPassword ? { wifiPassword: d.wifiPassword } : {}),
      ...(d.kit ? { kitNumber: d.kit } : {}),
    });
  }
  return { stores: added.length > 0 ? { [ACCOUNTS_KEY]: [...added, ...accounts], [CLIENTS_KEY]: clients } : {}, left: list.filter((d) => d.sentAt), moved: added.map((a) => String(a.name)) };
}
