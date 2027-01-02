"use client";

/**
 * 🤖 The calls to Claude (lib/claudeAssist.ts holds the words). His own Anthropic API key, pasted once in Settings
 * («🤖 مساعد Claude», `starnet.claudeKey`) - kept on this phone only: never in the code, the backup, the team link or a
 * rep's copy. The app talks to the API directly (no server of our own - his Nov 9 2026 choice), so the key lives on his
 * phone the way his bot tokens do. Model: Claude Opus 5.5; a declined request falls back server-side ("default").
 */

import Anthropic from "@anthropic-ai/sdk";
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { parseJsonAnswer } from "./claudeAssist";
import { withoutSeen } from "./klasSeen";
import type { ToolAnswer } from "./toolAnswer";

export type { ToolAnswer } from "./toolAnswer";
import { hasClaudeKey, readClaudeKey } from "./claudeKey";

export { hasClaudeKey, saveClaudeKey } from "./claudeKey";

export const CLAUDE_MODEL = "claude-opus-5-5";
/** 🤖 The WhatsApp agent's model (his Nov 21 2026 choice): Claude Haiku 5.5, about 40 times cheaper per reply. It has
 * no server-side fallback, so its requests go without that beta. */
export const AGENT_MODEL = "claude-haiku-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

async function client(): Promise<Anthropic> {
  const apiKey = await readClaudeKey();
  if (!apiKey) throw new Error(NO_KEY);
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 120_000 });
}

export type ClaudeResult<T> = { ok: true; value: T; usage?: { model: string; input: number; output: number } } | { ok: false; message: string };

const NO_KEY = "تعذّر فتح مفتاح Claude على هذا الهاتف - أعد لصقه: الإعدادات ← 🤖 مساعد Claude";

/** What went wrong, in his words. */
function failure(err: unknown): string {
  if (err instanceof Error && err.message === NO_KEY) return NO_KEY;
  if (err instanceof Anthropic.AuthenticationError) return "مفتاح Claude غير صحيح - تأكد منه في الإعدادات";
  if (err instanceof Anthropic.PermissionDeniedError) return "المفتاح لا يملك صلاحية - تحقق من حسابك في console.anthropic.com";
  if (err instanceof Anthropic.RateLimitError) return "طلبات كثيرة - انتظر دقيقة وأعد";
  if (err instanceof Anthropic.BadRequestError && /credit|balance|billing/i.test(err.message)) return "رصيد حساب Claude انتهى - اشحنه في console.anthropic.com";
  if (err instanceof Anthropic.APIConnectionError) return "لا اتصال بالإنترنت";
  if (err instanceof Anthropic.APIError) return `خطأ من Claude (${err.status ?? "?"})`;
  return "تعذّر الاتصال بـ Claude";
}

/** One question, a JSON answer of the given shape. */
export async function askClaudeJson<T>(input: {
  system: string;
  user: string;
  /** Pictures shown before the words, each with its name (JPEG, base64). */
  images?: { name: string; jpegBase64: string }[];
  schema: Record<string, unknown>;
  keys: readonly string[];
  effort?: "low" | "medium" | "high";
  /** Another model than CLAUDE_MODEL (the agent: AGENT_MODEL) - asked without the fallback beta. */
  model?: string;
}): Promise<ClaudeResult<T>> {
  if (!hasClaudeKey()) return { ok: false, message: "ضع مفتاح Claude أولًا: الإعدادات ← 🤖 مساعد Claude" };
  if (input.model && input.model !== CLAUDE_MODEL) {
    try {
      const message = await (await client()).messages.create({
        model: input.model,
        max_tokens: 4000,
        system: input.system,
        messages: [{ role: "user", content: input.user }],
        output_config: { effort: input.effort ?? "low", format: { type: "json_schema", schema: input.schema } },
      });
      if (message.stop_reason === "refusal") return { ok: false, message: "رفض Claude هذا الطلب" };
      if (message.stop_reason === "max_tokens") return { ok: false, message: "الجواب طويل جدًا - أعد المحاولة" };
      const text = message.content.find((b) => b.type === "text");
      const value = text && text.type === "text" ? parseJsonAnswer<T>(text.text, input.keys) : null;
      const usage = { model: input.model, input: message.usage.input_tokens, output: message.usage.output_tokens };
      return value ? { ok: true, value, usage } : { ok: false, message: "جواب غير مفهوم من Claude - أعد المحاولة" };
    } catch (err) {
      return { ok: false, message: failure(err) };
    }
  }
  try {
    const message = await (await client()).beta.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      system: input.system,
      messages: [
        {
          role: "user",
          content: input.images?.length
            ? [
                ...input.images.flatMap((i) => [
                  { type: "text" as const, text: i.name },
                  { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: i.jpegBase64 } },
                ]),
                { type: "text" as const, text: input.user },
              ]
            : input.user,
        },
      ],
      output_config: { effort: input.effort ?? "medium", format: { type: "json_schema", schema: input.schema } },
    });
    if (message.stop_reason === "refusal") return { ok: false, message: "رفض Claude هذا الطلب" };
    if (message.stop_reason === "max_tokens") return { ok: false, message: "الجواب طويل جدًا - أعد المحاولة" };
    const text = message.content.find((b) => b.type === "text");
    const value = text && text.type === "text" ? parseJsonAnswer<T>(text.text, input.keys) : null;
    return value ? { ok: true, value } : { ok: false, message: "جواب غير مفهوم من Claude - أعد المحاولة" };
  } catch (err) {
    return { ok: false, message: failure(err) };
  }
}

/** 🧪 «اختبار»: does the key answer? */
export async function testClaudeKey(): Promise<ClaudeResult<string>> {
  if (!hasClaudeKey()) return { ok: false, message: "المفتاح يبدأ بـ sk-ant-" };
  try {
    const message = await (await client()).messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "قل «جاهز» فقط." }],
    });
    const text = message.content.find((b) => b.type === "text");
    return { ok: true, value: text && text.type === "text" ? text.text.trim() : "جاهز" };
  } catch (err) {
    return { ok: false, message: failure(err) };
  }
}

export interface AssistantTool {
  name: string;
  description: string;
  schema: { type: "object"; properties: Record<string, { type: "string" | "number" | "boolean"; description?: string } | { type: "array"; items: { type: "string" }; description?: string }>; required?: string[]; additionalProperties?: boolean };
  run: (input: Record<string, unknown>) => Promise<ToolAnswer> | ToolAnswer;
}

/** 🤖 The assistant: the conversation so far + read-only tools over the app's data; the final answer's text. */
export async function askAssistant(
  system: string,
  history: { role: "user" | "assistant"; text: string }[],
  tools: AssistantTool[],
  options: {
    maxIterations?: number;
    effort?: "low" | "medium" | "high";
    signal?: AbortSignal;
    /** 💰 What each step used (lib/klasSpend.ts). */
    onStep?: (used: { input: number; cacheWrite: number; cacheRead: number; output: number }) => void;
    /** Asked before each act: a reason = stop here and say it. */
    halt?: () => string | null;
  } = {},
): Promise<ClaudeResult<string>> {
  if (!hasClaudeKey()) return { ok: false, message: "ضع مفتاح Claude أولًا: الإعدادات ← 🤖 مساعد Claude" };
  try {
    const runner = (await client()).beta.messages.toolRunner(
      {
        // the tools and what it knows are the same from one step to the next: read again at a tenth of the price
        cache_control: { type: "ephemeral" },
        model: CLAUDE_MODEL,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        max_iterations: options.maxIterations ?? 8,
        system,
        output_config: { effort: options.effort ?? "medium" },
        tools: tools.map((t) =>
          betaTool({
            name: t.name,
            description: t.description,
            inputSchema: t.schema,
            run: async (args) => {
              try {
                const answer = await t.run((args ?? {}) as Record<string, unknown>);
                if (typeof answer === "string") return answer;
                return [
                  { type: "text" as const, text: answer.caption },
                  { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: answer.jpegBase64 } },
                ];
              } catch (err) {
                // the reason goes with it, so it does not guess; its secrets are covered
                return `تعذّر: ${withoutSeen(err instanceof Error ? err.message : "سبب غير معروف").slice(0, 160)}`;
              }
            },
          }),
        ),
        messages: history.map((m) => ({ role: m.role, content: m.text })),
      },
      { signal: options.signal },
    );
    let last: Awaited<ReturnType<typeof runner.runUntilDone>> | null = null;
    for await (const message of runner) {
      last = message;
      const u = message.usage;
      options.onStep?.({ input: u.input_tokens, cacheWrite: u.cache_creation_input_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, output: u.output_tokens });
      // the acts it asks for run after this: halted here, none of them does
      const why = message.stop_reason === "tool_use" ? options.halt?.() : null;
      if (why) return { ok: false, message: why };
    }
    if (!last) return { ok: false, message: "لم يصل جواب - أعد السؤال" };
    const final = last;
    if (final.stop_reason === "refusal") return { ok: false, message: "رفض Claude هذا الطلب" };
    const text = final.content
      .filter((b) => b.type === "text")
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("\n")
      .trim();
    return text ? { ok: true, value: text } : { ok: false, message: final.stop_reason === "tool_use" ? "خطوات كثيرة - توقفت هنا. قل «أكمل» لأتابع" : "لم يصل جواب - أعد السؤال" };
  } catch (err) {
    if (options.signal?.aborted) return { ok: false, message: "أوقفته" };
    return { ok: false, message: failure(err) };
  }
}
