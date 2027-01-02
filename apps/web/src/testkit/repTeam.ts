/** 🧪 The operator's team and his reps, on whole phones (phones.ts): fake data only. Every private thing carries a `SECRET-` mark, so a test can
 * look for it anywhere a rep reaches. */

import type * as CfSync from "../lib/cfSync";
import type * as DeviceLink from "../lib/deviceLink";
import type * as Phone from "../lib/repLinkPhone";
import type * as RepCopyLib from "../lib/repCopy";
import type * as Pair from "../lib/repPair";
import type * as Run from "../lib/repSyncRun";
import type * as Store from "../lib/repSyncStore";
import type * as Team from "../lib/repLinkTeam";
import type * as Transfer from "../lib/repDeviceTransfer";
import { phonePanel } from "../lib/repLinkSheet";
import type { FakePhone, World } from "./phones";

export const ACCOUNTS = "starnet_demo_accounts_v1";
export const CLIENTS = "starnet_clients_v1";
export const REPS = "starnet_representatives_v1";
export const CURRENCIES = "starnet_currencies_v1";
export const ALERTS = "starnet_device_alerts_v1";
export const LEDGER = "starnet_customer_ledger_v1";

export type Device = Record<string, unknown> & { id: string; name: string };

/** One of the operator's devices, with everything on it a rep must never see. */
export function device(id: string, repId: string | undefined, over: Record<string, unknown> = {}): Device {
  return {
    id,
    name: `Demo ${id}`,
    kitNumber: `KIT${id.replace(/\W/g, "").toUpperCase()}000`,
    expectedEmail: `${id}@demo.test`,
    expectedEmailPassword: "DemoPass-1",
    balanceDue: "0",
    currency: "USD",
    dishStatus: "online",
    wifiStatus: "online",
    rechargeDate: "2027-01-10",
    lastUpdated: "2026-12-24T07:00:00.000Z",
    lastSuccessfulScanAt: "2026-12-24T07:00:00.000Z",
    addedAt: "2026-10-01T10:00:00.000Z",
    ...(repId ? { representativeId: repId } : {}),
    clientId: "SECRET-client",
    renewalPlan: { starlinkCost: 41.5, note: "SECRET-cost" },
    travelRegistrationPrice: { amount: 9, note: "SECRET-travel" },
    paymentCardLast4: "SECRET-4321",
    storeInvoiceId: "SECRET-invoice",
    storeSaleUnitId: "SECRET-unit",
    ...over,
  };
}

const AT = "2026-10-01T10:00:00.000Z";
export const repRecord = (id: string, name: string, over: Record<string, unknown> = {}) => ({ id, name, commissionPercent: 10, autoStatement: true, autoStatementSince: "SECRET-since", createdAt: AT, updatedAt: AT, ...over });

export function officeData(devices: Device[], reps: Record<string, unknown>[]): Record<string, unknown> {
  return {
    [ACCOUNTS]: devices,
    [REPS]: Object.fromEntries(reps.map((r) => [r.id, r])),
    [CLIENTS]: { "SECRET-client": { id: "SECRET-client", name: "SECRET-customer", phone: "SECRET-phone", createdAt: AT, updatedAt: AT } },
    [CURRENCIES]: {
      USD: { code: "USD", name: "دولار", symbol: "$", rateFromUsd: 1, updatedAt: AT, enabled: true },
      MRU: { code: "MRU", name: "أوقية", symbol: "MRU", rateFromUsd: 40, updatedAt: AT, enabled: true, changes: [{ at: AT, by: "SECRET-who", from: 39, to: 40 }] },
      SIFA: { code: "SIFA", name: "سيفا", symbol: "F", rateFromUsd: 600, updatedAt: AT, enabled: true },
    },
    [ALERTS]: Object.fromEntries(devices.slice(0, 2).map((d) => [d.id, [{ id: `al-${d.id}`, text: `تنبيه ${d.id}`, by: "أنا", at: AT }]])),
    [LEDGER]: {},
    starnet_message_templates_v1: [{ id: "t1", name: "قالب", text: "مرحبا" }],
    starnet_business_profile_v1: { name: "STAR NET" },
  };
}

type Links = { cf: typeof CfSync; storage: ReturnType<typeof DeviceLink.browserLinkStorage> };
const links = async (lib: <M>(path: string) => Promise<M>): Promise<Links> => ({ cf: await lib<typeof CfSync>("cfSync"), storage: (await lib<typeof DeviceLink>("deviceLink")).browserLinkStorage() });

/** The main phone (YAHYA 1) with its data, and the team's space on the server. Returns the code the other phones join with. */
export async function openOffice(w: World, data: Record<string, unknown>): Promise<{ main: FakePhone; code: string }> {
  const main = w.phone("YAHYA 1", data);
  const code = await w.on(main, async (lib) => {
    const { cf, storage } = await links(lib);
    const made = await cf.cfCreate(storage, w.url, "YAHYA 1");
    if (!made.ok) throw new Error(made.message);
    const seeded = await cf.cfSeed(storage);
    if (!seeded.ok) throw new Error(seeded.message);
    return made.code;
  });
  return { main, code };
}

export async function joinOffice(w: World, code: string, name: string): Promise<FakePhone> {
  const phone = w.phone(name);
  await w.on(phone, async (lib) => {
    const { cf, storage } = await links(lib);
    const got = await cf.cfJoin(storage, code, name);
    if (!got.ok) throw new Error(got.message);
  });
  return phone;
}

/** One full round of the team's own link on that phone (what happens every 8 seconds while he is idle). */
export const teamSync = (w: World, phone: FakePhone) =>
  w.on(phone, async (lib) => {
    const { cf, storage } = await links(lib);
    return cf.runCfRound(storage);
  });

/** The team's link, then the reps' round - as an operator's phone does. */
export async function teamRound(w: World, phone: FakePhone, opts: Team.TeamRoundOptions = {}) {
  await teamSync(w, phone);
  return w.on(phone, async (lib) => (await lib<typeof Team>("repLinkTeam")).runRepTeamRound({ background: !phone.app, ...opts }));
}

export const repRound = (w: World, phone: FakePhone, opts: Phone.PhoneRoundOptions = {}) =>
  w.on(phone, async (lib) => (await lib<typeof Phone>("repLinkPhone")).runRepLinkRound({ background: !phone.app, ...opts }));

/** The operator links the rep (his code + a token on the server). */
export const linkRep = (w: World, main: FakePhone, repId: string) =>
  w.on(main, async (lib) => {
    const code = (await lib<typeof Transfer>("repDeviceTransfer")).ensureRepDeviceCode(repId);
    const made = await (await lib<typeof Run>("repSyncRun")).issueRepSync(repId);
    if (!made.ok) throw new Error(made.message);
    return { code, token: (await lib<typeof Store>("repSyncStore")).loadRepSyncTokens()[repId]! };
  });

/** A rep's phone that got his link (and nothing else yet). */
export async function repPhone(w: World, name: string, repId: string, link: { code: string; token: string }): Promise<FakePhone> {
  const phone = w.phone(name);
  await w.on(phone, async (lib) => {
    (await lib<typeof Transfer>("repDeviceTransfer")).saveRepMode({ code: link.code, name });
    (await lib<typeof RepCopyLib>("repCopy")).saveRepCopy({ repId, repName: name, commissionPercent: 0, sentAt: AT, devices: [], rates: {}, repSync: { url: w.url, token: link.token } });
  });
  return phone;
}

/** «🔗 اربط هاتفه» on that phone of the team: the message for the rep. */
export const pairMessageFor = (w: World, office: FakePhone, repId: string) =>
  w.on(office, async (lib) => {
    const made = await (await lib<typeof Pair>("repPair")).makeRepPair(repId);
    if (!made.ok) throw new Error(made.message);
    return made.message;
  });

/** He pastes something in «📱 وضع المندوب». */
export const paste = (w: World, phone: FakePhone, text: string) => w.on(phone, async (lib) => (await lib<typeof Pair>("repPair")).takeRepPair(text));

export const read = <T>(phone: FakePhone, key: string, fallback: T): T => {
  const raw = phone.data.get(key);
  return raw ? (JSON.parse(raw) as T) : fallback;
};
export const write = (phone: FakePhone, key: string, value: unknown) => void phone.data.set(key, JSON.stringify(value));
export const devicesOn = (phone: FakePhone) => read<Device[]>(phone, ACCOUNTS, []);
export const liveIds = (phone: FakePhone, repId?: string) =>
  devicesOn(phone)
    .filter((d) => !d.deletedAt && !d.archivedAt && (repId === undefined || d.representativeId === repId))
    .map((d) => d.id)
    .sort();

/** He opens the device's browser on that phone and signs in to Starlink there. */
export function signIn(w: World, phone: FakePhone, id: string, ticket: string, opened = true): void {
  w.starlink.add(ticket);
  phone.browsers.set(id, { ...(phone.browsers.get(id) ?? {}), ticket });
  if (opened) write(phone, "starnet.recentDevices", { ...read<Record<string, string>>(phone, "starnet.recentDevices", {}), [id]: w.now().toISOString() });
}
/** Starlink ends that sign-in everywhere it is held. */
export const endSignIn = (w: World, ticket: string) => void w.starlink.delete(ticket);

export interface ServerRow {
  k: string;
  name: string;
  kind: string;
  d: boolean;
  value: unknown;
}

/** Every record of one rep as the server holds it, opened with his keys (what a rep could ever read, or what he ever sent). */
export const openAll = (w: World, main: FakePhone, table: "rep_up" | "rep_down", repId: string) =>
  w.on(main, async (lib) => {
    const { openRec, repLinkKeys } = await lib<typeof import("../lib/repLinkCrypto")>("repLinkCrypto");
    const code = (await lib<typeof Transfer>("repDeviceTransfer")).repDeviceCode(repId)!;
    const token = (await lib<typeof Store>("repSyncStore")).loadRepSyncTokens()[repId]!;
    const keys = await repLinkKeys(repId, code, token);
    const out: ServerRow[] = [];
    for (const r of w.raw.prepare(`SELECT k, kind, d, data FROM ${table} WHERE rep_id = '${repId}' ORDER BY seq`).all()) {
      if (r.d === 1) out.push({ k: String(r.k), name: "", kind: String(r.kind), d: true, value: null });
      else {
        const got = await openRec(keys, String(r.data), String(r.k));
        out.push({ k: String(r.k), name: got.name, kind: String(r.kind), d: false, value: got.value });
      }
    }
    return out;
  });

/** What the rep's sheet says on that phone (it asks the server first, as the sheet does when it opens). */
export const viewOf = (w: World, phone: FakePhone, repId: string) =>
  w.on(phone, async (lib) => {
    const t = await lib<typeof Team>("repLinkTeam");
    await t.askServerReps();
    return t.repLinkView(repId);
  });

/** The sheet «🔄 مزامنة» on the rep's card, as it opens on that phone. `ask: false` = the server is not asked first. */
export const sheetOf = (w: World, phone: FakePhone, repId: string, ask = true) =>
  w.on(phone, async (lib) => {
    const t = await lib<typeof Team>("repLinkTeam");
    return t.readRepSheet(repId, { asked: ask ? await t.askServerReps() : true });
  });

/** The rep's own panel on his phone. */
export const panelOf = (w: World, phone: FakePhone) => w.on(phone, async (lib) => phonePanel((await lib<typeof Phone>("repLinkPhone")).phoneLinkView(), w.now()));

/** The chips on the devices of the rep's phone that the operator does not have yet. */
export const chipsOf = (w: World, phone: FakePhone) => w.on(phone, async (lib) => Object.fromEntries((await lib<typeof Phone>("repLinkPhone")).phonePending()));

/** His app writes a new device, with a customer on it (the customer carries things that must never leave his phone). */
export function addOnRep(phone: FakePhone, id: string, over: Record<string, unknown> = {}, customer?: { id: string; name: string; phone?: string }): void {
  const { clientId: _c, renewalPlan: _r, travelRegistrationPrice: _t, paymentCardLast4: _p, storeInvoiceId: _i, storeSaleUnitId: _u, representativeId: _rep, ...plain } = device(id, undefined);
  void [_c, _r, _t, _p, _i, _u, _rep];
  editDevices(phone, (list) => [...list, { ...plain, ...(customer ? { clientId: customer.id } : {}), ...over } as Device]);
  if (customer) write(phone, CLIENTS, { ...read<Record<string, unknown>>(phone, CLIENTS, {}), [customer.id]: { ...customer, createdAt: "2026-12-24T08:00:00.000Z", updatedAt: "2026-12-24T08:00:00.000Z", creditLimit: 77, notes: "PRIVATE-note" } });
}

/** Changes the devices on a phone (as his app does: the whole list written again). */
export const editDevices = (phone: FakePhone, change: (list: Device[]) => Device[]) => write(phone, ACCOUNTS, change(devicesOn(phone)));

/** Everyone runs until nothing moves any more (a full day of rounds would do the same). */
export async function settle(w: World, office: FakePhone[], reps: FakePhone[], rounds = 3): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    for (const p of office) await teamRound(w, p);
    for (const p of reps) await repRound(w, p);
    w.wait(15_000);
  }
}
