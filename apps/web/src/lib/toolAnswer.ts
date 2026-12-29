/** A tool's answer for the model: words, or a picture to look at (a lesson step's screen, JPEG base64) with its words.
 * Kept apart from lib/claudeClient.ts so the tools don't pull the SDK in. */
export type ToolAnswer = string | { caption: string; jpegBase64: string };

/** The words of an answer (a picture's caption). */
export function answerText(answer: ToolAnswer): string {
  return typeof answer === "string" ? answer : answer.caption;
}
