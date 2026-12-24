/** Providers a user can connect with their own account. */
export const OWN_PROVIDERS = ["openrouter", "openai", "anthropic"] as const;
export type OwnProvider = (typeof OWN_PROVIDERS)[number];

/** Models to choose from, the first one is chosen at the start. OpenRouter also takes any other id. */
export const MODELS: Record<OwnProvider, readonly string[]> = {
  openrouter: ["openrouter/free", "google/gemma-4-31b-it:free", "openai/gpt-6-luna"],
  openai: ["gpt-6-luna", "gpt-6-astra"],
  anthropic: ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"],
};

export const isModelId = (value: unknown): value is string =>
  typeof value === "string" && /^[\w.:/-]{1,100}$/.test(value);

export type OwnAi = { provider: OwnProvider; model: string; keyHint: string };

/** Free requests of today. */
export type AiUsage = { left: number; limit: number; /** ISO */ resetsAt: string };

export type AiProblem =
  | "signed_out"
  | "not_configured"
  /** The ai migration has not been run. */
  | "needs_database"
  /** The user has no free requests left today. */
  | "tired"
  /** The free capacity shared by everyone is used up until resetsAt. */
  | "everyone_tired"
  /** The user's own provider refused: a bad key, no money or limit, an unknown model. */
  | "own_key"
  | "own_quota"
  | "own_model"
  | "unreadable"
  | "refused"
  | "too_large"
  | "invalid"
  | "unavailable";

export type AiStatus = { problem: AiProblem | null; usage: AiUsage | null; own: OwnAi | null };

/** What was read from a label, per 100 g or 100 ml. null = not printed or not legible. */
export type LabelFacts = {
  name: string | null;
  /** portion = the label has no values per 100, so the numbers were converted by the AI. */
  basis: "100g" | "100ml" | "portion" | null;
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
  sugar: number | null;
  salt: number | null;
};

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type AiAnswer<T> = { usage: AiUsage | null } & ({ result: T } | { error: AiProblem });

export const MAX_PHOTO_BYTES = 4_000_000;
export const MAX_QUESTION_CHARS = 2_000;
export const MAX_CONTEXT_CHARS = 16_000;
export const MAX_TURNS = 12;
