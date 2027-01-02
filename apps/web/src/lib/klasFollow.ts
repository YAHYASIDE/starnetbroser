/** 💬 «كلاص» writes an open conversation down in «المتابعات» (lib/followUps.ts), here and over the other apps, with «↩️ تراجع». */

import type { AssistantTool } from "./claudeClient";
import { loadFollowUps, saveFollowUp, TURN_LABELS, updateFollowUps, WITH_LABELS, type FollowInput, type FollowTurn } from "./followUps";
import { logKlasAction } from "./klasLog";
import { clientsOf, devicesOf, several } from "./klasRecords";
import type { KlasEffects } from "./klasTools";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const given = (v: unknown) => (typeof v === "string" ? v.trim() : undefined);
const TURNS: FollowTurn[] = ["us", "them", "done"];

export function klasFollowTool(effects: KlasEffects): AssistantTool {
  return {
    name: "save_followup",
    description:
      "Writes an open conversation with Starlink's support or a customer down in «المتابعات», or updates it. id = the one to update (only what you give changes). with = support|customer. device / customer = the exact name (or id) in his data; name = who it is when they are not in it. problem, goal (what we want), ticket (its number), last_them, last_us, next (the step you suggest next), turn = us|them|done. In Arabic. No passwords, codes or card numbers.",
    schema: {
      type: "object",
      properties: Object.fromEntries(["id", "with", "device", "customer", "name", "problem", "goal", "ticket", "last_them", "last_us", "next", "turn"].map((k) => [k, { type: "string" }])),
      required: ["turn"],
    },
    run: (input) => {
      const id = str(input.id);
      const old = id ? loadFollowUps().find((f) => f.id === id) : undefined;
      if (id && !old) return "لا متابعة بهذا الرقم. احفظها جديدة بلا id.";
      const turn = str(input.turn) as FollowTurn;
      if (!TURNS.includes(turn)) return "turn: us أو them أو done.";
      const ask: FollowInput & { id?: string } = {
        ...(id ? { id } : {}),
        turn,
        problem: given(input.problem),
        goal: given(input.goal),
        ticket: given(input.ticket),
        lastThem: given(input.last_them),
        lastUs: given(input.last_us),
        next: given(input.next),
        name: given(input.name),
      };
      if (str(input.with) === "support" || str(input.with) === "customer") ask.with = str(input.with) as "support" | "customer";
      const device = str(input.device);
      if (device) {
        const found = devicesOf(device);
        if (found.length > 1) return several(device, found.map((d) => d.name));
        if (found[0]) Object.assign(ask, { deviceId: found[0].id, name: found[0].name, ...(found[0].clientId ? { clientId: found[0].clientId } : {}) });
        else ask.name ??= device;
      }
      const customer = str(input.customer);
      if (customer) {
        const found = clientsOf(customer);
        if (found.length > 1) return several(customer, found.map((c) => c.name));
        if (found[0]) Object.assign(ask, { clientId: found[0].id, ...(ask.deviceId ? {} : { name: found[0].name }) });
        else ask.name ??= customer;
      }
      if (!old && !ask.name) return "ناقص: الجهاز أو الزبون أو اسم من نكلمه.";
      if (!old && !ask.problem) return "ناقص: المشكلة.";
      let kept: ReturnType<typeof saveFollowUp> = null;
      const ok = updateFollowUps((list) => {
        kept = saveFollowUp(list, ask);
        return kept?.list ?? list;
      });
      const done = kept as ReturnType<typeof saveFollowUp>;
      if (!ok || !done) return "لم تُحفظ: ذاكرة الهاتف ممتلئة.";
      effects.changed = true;
      effects.followId = done.saved.id;
      const text = `💬 متابعة «${done.saved.name}» مع ${WITH_LABELS[done.saved.with]}: ${TURN_LABELS[turn]}`;
      logKlasAction({ text, undo: { kind: "follow", id: done.saved.id, ...(old ? { before: old } : {}) } });
      return `تم: ${text}. (id ${done.saved.id})`;
    },
  };
}
