/**
 * 📝 Recipes: a few steps he taught once in one app (his Dec 6 2026 ask), replayed by voice.
 * Pure rules here (matching, safety, validation). The phone does the taps (the accessibility
 * service in the local browser plugin); the same MONEY_WORDS list is kept in that service.
 */
import { foldArabic, VOICE_TARGETS } from "./voiceCommands";

export const RECIPES_KEY = "starnet_assistant_recipes_v1";
export const MAX_RECIPE_STEPS = 60;
export const MAX_RECIPE_TEXT = 2000;

export type RecipeStep =
  | { kind: "tap"; text: string; desc: string; x: number | null; y: number | null; id?: string }
  /** 🔢 He types his secret number himself; the run waits. Which keys he pressed is never kept. */
  | { kind: "hand" }
  | { kind: "wait"; ms: number }
  | { kind: "paste"; value: string }
  | { kind: "copy"; value: string };

export interface AssistantRecipe {
  id: string;
  name: string;
  /** The word he says to run it («بيع»، «تحويل»…). */
  phrase: string;
  packageName: string;
  appLabel: string;
  steps: RecipeStep[];
  createdAt: string;
}

/** A tap whose text has one of these waits for his approval, every time (money is never by itself). */
export const MONEY_WORDS = [
  "دفع", "ادفع", "تحويل", "حول", "حوّل", "إرسال", "ارسال", "ارسل", "تأكيد", "تاكيد", "موافق", "شراء", "اشتر", "سحب",
  "confirm", "send", "pay", "transfer", "submit", "approve", "buy", "withdraw",
];

export function isMoneyLabel(label: string): boolean {
  const lower = label.toLowerCase();
  return MONEY_WORDS.some((word) => lower.includes(word));
}

export function stepNeedsApproval(step: RecipeStep): boolean {
  return step.kind === "tap" && isMoneyLabel(`${step.text} ${step.desc}`);
}

export function recipeNeedsApproval(recipe: Pick<AssistantRecipe, "steps">): boolean {
  return recipe.steps.some(stepNeedsApproval);
}

/** The Arabic line a person reads for a step («اضغط «تأكيد»»). */
export function describeStep(step: RecipeStep): string {
  switch (step.kind) {
    case "tap":
      return `اضغط «${step.text || step.desc || "نقطة في الشاشة"}»`;
    case "wait":
      return `انتظر ${(step.ms / 1000).toFixed(1)} ثانية`;
    case "paste":
      return "الصق النص المحفوظ";
    case "copy":
      return "انسخ النص المحفوظ";
    case "hand":
      return "🔢 تكتب رمزك السري بيدك";
  }
}

/** A problem in the steps (Arabic), or null when they can be saved. */
export function stepsProblem(steps: RecipeStep[]): string | null {
  if (steps.length === 0) return "أضف خطوة واحدة على الأقل";
  if (steps.length > MAX_RECIPE_STEPS) return `الوصفة فيها أكثر من ${MAX_RECIPE_STEPS} خطوة`;
  for (const step of steps) {
    if (step.kind === "tap" && !step.text.trim() && !step.desc.trim() && step.x === null) return "خطوة ضغط بلا وصف";
    if (step.kind === "wait" && (!Number.isFinite(step.ms) || step.ms < 100 || step.ms > 10000)) return "مدة الانتظار بين 0.1 و10 ثوان";
    if ((step.kind === "paste" || step.kind === "copy") && (!step.value.trim() || step.value.length > MAX_RECIPE_TEXT)) {
      return "النص فارغ أو طويل جدا";
    }
  }
  return null;
}

/** A problem with the word that runs the recipe (Arabic), or null when it is free to use. */
export function phraseProblem(phrase: string, recipes: AssistantRecipe[], exceptId?: string): string | null {
  const folded = foldArabic(phrase);
  if (folded.length < 2 || folded.length > 40) return "الكلمة بين حرفين و40 حرفا";
  if (VOICE_TARGETS.some((target) => target.phrases.some((p) => foldArabic(p) === folded))) return "هذه الكلمة لأمر موجود في التطبيق";
  if (recipes.some((recipe) => recipe.id !== exceptId && foldArabic(recipe.phrase) === folded)) return "هذه الكلمة مستخدمة في وصفة أخرى";
  return null;
}

/** The recipe a spoken or typed command names (the longest phrase wins), or null. */
export function recipeForCommand(text: string, recipes: AssistantRecipe[]): AssistantRecipe | null {
  const folded = ` ${foldArabic(text)} `;
  if (folded.trim() === "") return null;
  let best: AssistantRecipe | null = null;
  let bestLength = 0;
  for (const recipe of recipes) {
    const phrase = foldArabic(recipe.phrase);
    if (phrase && folded.includes(` ${phrase} `) && phrase.length > bestLength) {
      best = recipe;
      bestLength = phrase.length;
    }
  }
  return best;
}

/** Recipes taught before Jan 2027 could hold the keys of a secret number: three digit taps in a row become «he types it». */
export function withoutSecretKeys(steps: RecipeStep[]): RecipeStep[] {
  const isKey = (s: RecipeStep) => s.kind === "tap" && /^[0-9٠-٩]$/.test((s.text || s.desc).trim());
  const out: RecipeStep[] = [];
  for (let i = 0; i < steps.length; ) {
    let end = i;
    while (end < steps.length && isKey(steps[end])) end++;
    if (end - i >= 3) out.push({ kind: "hand" });
    else out.push(...steps.slice(i, Math.max(end, i + 1)));
    i = Math.max(end, i + 1);
  }
  return out;
}

export function newRecipeId(): string {
  return `rc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function isRecipe(value: unknown): value is AssistantRecipe {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.name === "string" &&
    typeof r.phrase === "string" &&
    typeof r.packageName === "string" &&
    typeof r.appLabel === "string" &&
    Array.isArray(r.steps)
  );
}

export function loadRecipes(): AssistantRecipe[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECIPES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    const recipes = Array.isArray(parsed) ? parsed.filter(isRecipe).map((r) => ({ ...r, steps: withoutSecretKeys(r.steps) })) : [];
    if (Array.isArray(parsed) && recipes.some((r, i) => r.steps.some((s) => s.kind === "hand") && JSON.stringify(r.steps) !== JSON.stringify(parsed.filter(isRecipe)[i].steps))) saveRecipes(recipes);
    return recipes;
  } catch {
    return [];
  }
}

export function saveRecipes(recipes: AssistantRecipe[]): void {
  try {
    window.localStorage.setItem(RECIPES_KEY, JSON.stringify(recipes));
  } catch {
    // storage full or blocked - the recipes stay for this session only
  }
}
