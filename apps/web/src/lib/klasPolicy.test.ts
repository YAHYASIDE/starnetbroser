// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { AssistantTool } from "./claudeClient";
import { klasDataTool } from "./klasData";
import { phoneTools } from "./klasPhone";
import { allowedTools, changesRecords, riskOf, TOOL_RISK } from "./klasPolicy";
import { replyTools } from "./klasReply";
import { klasTools } from "./klasTools";

const phone = async () => ({});
const all = () => [...klasTools({ changed: false }), klasDataTool(), ...phoneTools(phone), ...replyTools(phone, {})];

describe("🛡️ what each tool may do", () => {
  it("every tool of «كلاص» has its rule, and no rule is left without a tool", () => {
    expect([...new Set(all().map((t) => t.name))].sort()).toEqual(Object.keys(TOOL_RISK).sort());
  });
  it("a tool with no rule never reaches the model", () => {
    const made = (name: string) => ({ name, description: "", schema: { type: "object", properties: {} }, run: () => "" }) as AssistantTool;
    expect(allowedTools([made("read_data"), made("delete_everything"), made("toString"), made("constructor")]).map((t) => t.name)).toEqual(["read_data"]);
  });
  it("money and records are known as changes; looking is not", () => {
    expect(["record_payment", "add_expense", "edit_device", "add_customer"].every(changesRecords)).toBe(true);
    expect(["read_data", "phone_look", "remember_fact", "phone_press"].some(changesRecords)).toBe(false);
    expect(riskOf("record_payment")).toBe("money");
  });
});
