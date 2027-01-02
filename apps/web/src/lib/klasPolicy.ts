/**
 * 🛡️ What each tool of «كلاص» may do, in code and not in the model's instructions: a tool missing here is never given to it, and what a tool does is known
 * before it runs. The phone keeps its own rules beside this one (PhoneEyes.java, PhoneHands.java, ReplyRules.java): what is hidden, what is asked, what is
 * never pressed. Nothing the model, a page or a kept way says changes either.
 */

import type { AssistantTool } from "./claudeClient";

/** read = looks only · memory = what he taught · record = a record of STAR NET · money = a record with an amount · phone = acts on the screen · ask = asks him */
export type Risk = "read" | "memory" | "record" | "money" | "phone" | "ask";

export const TOOL_RISK: Readonly<Record<string, Risk>> = {
  search_devices: "read",
  devices_overview: "read",
  find_customer: "read",
  rep_statement: "read",
  records_question: "read",
  today_report: "read",
  read_data: "read",
  device_logins: "read",
  remember_fact: "memory",
  save_way: "memory",
  add_reminder: "record",
  add_customer: "record",
  edit_customer: "record",
  edit_device: "record",
  save_followup: "record",
  record_payment: "money",
  add_expense: "money",
  prepare_whatsapp: "phone",
  phone_look: "read",
  phone_photo: "read",
  phone_press: "phone",
  phone_write: "phone",
  phone_scroll: "phone",
  phone_go: "phone",
  phone_open: "phone",
  ask_him: "ask",
  send_reply: "phone",
};

export const riskOf = (tool: string): Risk | null => (Object.prototype.hasOwnProperty.call(TOOL_RISK, tool) ? TOOL_RISK[tool]! : null);

/** It changes his records: counted for «الجملة», checked after saving. */
export const changesRecords = (tool: string): boolean => riskOf(tool) === "record" || riskOf(tool) === "money";

/** Only tools with a rule reach the model. */
export const allowedTools = (tools: AssistantTool[]): AssistantTool[] => tools.filter((t) => riskOf(t.name) !== null);
