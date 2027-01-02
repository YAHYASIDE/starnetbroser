/**
 * 🔀 Transfer an operation to another customer (his Dec 7 2026 ask, decisions in business.md):
 *  - «العملية فقط»: the shipment moves to the new customer, dated with its original date. Its payments move with it
 *    (only the payments that paid this shipment alone; a payment shared with another shipment blocks the move).
 *  - «العملية مع الجهاز»: every operation of the device that is his now moves, and the device goes with them.
 * The old rep keeps his locked share until the move (his decision): a customer of a representative is refused here.
 * Nothing is rewritten: a move is a record in `starnet_client_moves_v1` (clientMoves.ts), and the conservation
 * check below proves the money per currency is the same before and after. Pure.
 */

import { entryOwner, type ClientMove } from "./clientMoves";
import type { LedgerByAccount, LedgerEntry } from "./ledgerStore";
import type { AllocationsByAccount } from "./paymentAllocationStore";

export type TransferOption = "operation" | "device";

export interface TransferDevice {
  id: string;
  clientId?: string | null;
  deletedAt?: string | null;
}

export interface TransferInput {
  ledger: LedgerByAccount;
  allocations: AllocationsByAccount;
  moves: ClientMove[];
  devices: TransferDevice[];
  deviceId: string;
  entryId: string;
  fromClientId: string;
  toClientId: string;
  option: TransferOption;
  at: string;
  /** True when the source or the target customer is a representative's (his rule: locked rep shares stay). */
  repOwned: boolean;
}

export type TransferPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** One record per moved operation. */
      moves: ClientMove[];
      /** Only for «العملية مع الجهاز»: the device's new customer. */
      deviceClientId?: string;
      /** Every entry that moves (the shipment, its payments, and for the device option all its operations). */
      movedEntryIds: string[];
    };

/** Who owns each entry of the ledger now (undefined = nobody, e.g. a device with no customer). */
export function ownerMap(ledger: LedgerByAccount, devices: TransferDevice[], moves: ClientMove[]): Map<string, string | undefined> {
  const owners = new Map<string, string | undefined>();
  for (const [accountId, entries] of Object.entries(ledger)) {
    const device = devices.find((d) => d.id === accountId);
    for (const e of entries) owners.set(e.id, device ? entryOwner(e, device, moves) : undefined);
  }
  return owners;
}

/** What is owed to STAR NET per owner and currency (debits minus payments). Never mixes currencies. */
export function owedByOwner(
  ledger: LedgerByAccount,
  devices: TransferDevice[],
  moves: ClientMove[],
): Record<string, Record<string, number>> {
  const owners = ownerMap(ledger, devices, moves);
  const result: Record<string, Record<string, number>> = {};
  for (const entries of Object.values(ledger)) {
    for (const e of entries) {
      const key = owners.get(e.id) ?? "";
      const bucket = (result[key] ??= {});
      bucket[e.currency] = (bucket[e.currency] ?? 0) + (e.kind === "debit" ? e.amount : -e.amount);
    }
  }
  return result;
}

const EPSILON = 0.005;

/** The conservation check: across all customers, what is owed per currency is the same before and after, and only
 * the operations in `movedIds` changed owner. An empty list means the transfer kept the money. */
export function transferConservation(
  before: { ledger: LedgerByAccount; devices: TransferDevice[]; moves: ClientMove[] },
  after: { ledger: LedgerByAccount; devices: TransferDevice[]; moves: ClientMove[] },
  movedIds: string[],
): string[] {
  const problems: string[] = [];
  const totalsOf = (owed: Record<string, Record<string, number>>) => {
    const total: Record<string, number> = {};
    for (const bucket of Object.values(owed)) for (const [cur, v] of Object.entries(bucket)) total[cur] = (total[cur] ?? 0) + v;
    return total;
  };
  const tb = totalsOf(owedByOwner(before.ledger, before.devices, before.moves));
  const ta = totalsOf(owedByOwner(after.ledger, after.devices, after.moves));
  for (const cur of new Set([...Object.keys(tb), ...Object.keys(ta)])) {
    if (Math.abs((tb[cur] ?? 0) - (ta[cur] ?? 0)) > EPSILON) problems.push(`${cur}: المجموع تغيّر من ${tb[cur] ?? 0} إلى ${ta[cur] ?? 0}`);
  }
  const ob = ownerMap(before.ledger, before.devices, before.moves);
  const oa = ownerMap(after.ledger, after.devices, after.moves);
  const moved = new Set(movedIds);
  for (const [id, owner] of oa) {
    if (ob.get(id) !== owner && !moved.has(id)) problems.push(`الحركة ${id} تغيّر صاحبها دون أن تكون منقولة`);
  }
  return problems;
}

/** The payments that paid this shipment alone (every allocation of them goes to this shipment). */
function paymentsOfShipmentAlone(allocations: AllocationsByAccount, deviceId: string, shipmentId: string): { alone: string[]; shared: string[] } {
  const list = allocations[deviceId] ?? [];
  const toThis = new Set(list.filter((a) => a.shipmentEntryId === shipmentId).map((a) => a.paymentEntryId));
  const alone: string[] = [];
  const shared: string[] = [];
  for (const paymentId of toThis) {
    const others = list.some((a) => a.paymentEntryId === paymentId && a.shipmentEntryId !== shipmentId);
    (others ? shared : alone).push(paymentId);
  }
  return { alone, shared };
}

/** Decides a transfer. Refuses anything it cannot move cleanly, with the reason in Arabic. */
export function planTransfer(input: TransferInput): TransferPlan {
  if (input.fromClientId === input.toClientId) return { ok: false, reason: "الزبون الجديد هو نفس الزبون الحالي." };
  if (input.repOwned) return { ok: false, reason: "أحد الزبونين عند مندوب: لا يُنقل هنا، لأن ذلك يغيّر حصة المندوب المقفلة." };
  const device = input.devices.find((d) => d.id === input.deviceId && !d.deletedAt);
  if (!device) return { ok: false, reason: "الجهاز غير موجود أو محذوف." };
  const entries = input.ledger[input.deviceId] ?? [];
  const entry = entries.find((e) => e.id === input.entryId);
  if (!entry) return { ok: false, reason: "العملية غير موجودة." };
  if (entry.kind !== "debit") return { ok: false, reason: "لا يُنقل إلا الشحن (العملية نفسها)، والتسديد ينتقل مع شحنته." };
  if (entryOwner(entry, device, input.moves) !== input.fromClientId) return { ok: false, reason: "هذه العملية ليست لهذا الزبون الآن." };

  const at = input.at;
  const move = (e: LedgerEntry | { id: string }, from: string, to: string): ClientMove => ({
    accountId: input.deviceId,
    entryId: e.id,
    from,
    to,
    at,
  });

  if (input.option === "operation") {
    const { alone, shared } = paymentsOfShipmentAlone(input.allocations, input.deviceId, entry.id);
    if (shared.length > 0) {
      return { ok: false, reason: "بعض التسديدات لهذه الشحنة موزَّعة أيضا على شحنات أخرى، فلا تنتقل معها تلقائيا. عدّل توزيعها أولا." };
    }
    const payments = entries.filter((e) => alone.includes(e.id) && e.kind === "credit");
    const foreign = payments.find((p) => entryOwner(p, device, input.moves) !== input.fromClientId);
    if (foreign) return { ok: false, reason: "أحد التسديدات ليس لهذا الزبون، فلا يمكن نقل الشحنة بتسديداتها." };
    const moves = [move(entry, input.fromClientId, input.toClientId), ...payments.map((p) => move(p, input.fromClientId, input.toClientId))];
    return { ok: true, moves, movedEntryIds: moves.map((m) => m.entryId!) };
  }

  // «العملية مع الجهاز»: every operation of this device that is his now, and the device with them.
  const mine = entries.filter((e) => entryOwner(e, device, input.moves) === input.fromClientId);
  const moves = mine.map((e) => move(e, input.fromClientId, input.toClientId));
  return { ok: true, moves, deviceClientId: input.toClientId, movedEntryIds: mine.map((e) => e.id) };
}
