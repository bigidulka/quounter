/**
 * Centralized provider and model constants
 * Single source of truth for all provider-related data
 */

export const PROVIDER_IDS = {
  GEMINI_CLI: "gemini-cli",
  GEMINI: "gemini",
  CLAUDE: "claude",
  CODEX: "codex",
  QWEN: "qwen",
  IFLOW: "iflow",
  ANTIGRAVITY: "antigravity",
  COPILOT: "github-copilot",
  COPILOT_SHORT: "copilot",
  KIRO: "kiro",
  ANTHROPIC: "anthropic",
  OPENAI: "openai",
  VERTEX: "vertex",
  WARP: "warp",
} as const;

export type ProviderId = typeof PROVIDER_IDS[keyof typeof PROVIDER_IDS];

export const PROVIDER_ALIASES: Record<string, string> = {
  "copilot": PROVIDER_IDS.COPILOT,
  "gemini": PROVIDER_IDS.GEMINI_CLI,
  "github-copilot": PROVIDER_IDS.COPILOT,
  "gemini-cli": PROVIDER_IDS.GEMINI_CLI,
};

export const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  [PROVIDER_IDS.GEMINI_CLI]: "Gemini CLI",
  [PROVIDER_IDS.CLAUDE]: "Claude",
  [PROVIDER_IDS.CODEX]: "Codex",
  [PROVIDER_IDS.QWEN]: "Qwen",
  [PROVIDER_IDS.IFLOW]: "iFlow",
  [PROVIDER_IDS.ANTIGRAVITY]: "Antigravity",
  [PROVIDER_IDS.COPILOT]: "GitHub Copilot",
  [PROVIDER_IDS.KIRO]: "Kiro",
  [PROVIDER_IDS.ANTHROPIC]: "Anthropic",
  [PROVIDER_IDS.OPENAI]: "OpenAI",
  [PROVIDER_IDS.VERTEX]: "Vertex AI",
  [PROVIDER_IDS.WARP]: "Warp",
  "gemini": "Gemini",
  "copilot": "GitHub Copilot",
};

export const PROVIDER_COLORS: Record<string, string> = {
  [PROVIDER_IDS.GEMINI_CLI]: "#4285f4",
  [PROVIDER_IDS.CLAUDE]: "#d97757",
  [PROVIDER_IDS.CODEX]: "#10a37f",
  [PROVIDER_IDS.QWEN]: "#7c3aed",
  [PROVIDER_IDS.IFLOW]: "#3b82f6",
  [PROVIDER_IDS.ANTIGRAVITY]: "#8b5cf6",
  [PROVIDER_IDS.COPILOT]: "#58a6ff",
  [PROVIDER_IDS.KIRO]: "#ec4899",
  [PROVIDER_IDS.ANTHROPIC]: "#d97757",
  [PROVIDER_IDS.OPENAI]: "#10a37f",
  [PROVIDER_IDS.VERTEX]: "#4285f4",
  [PROVIDER_IDS.WARP]: "#00d4ff",
  "gemini": "#4285f4",
  "copilot": "#58a6ff",
};

export const CLI_AUTH_PROVIDERS = [
  PROVIDER_IDS.GEMINI_CLI,
  PROVIDER_IDS.CLAUDE,
  PROVIDER_IDS.CODEX,
  // PROVIDER_IDS.QWEN,        // TODO: Implement Qwen quota fetcher
  // PROVIDER_IDS.IFLOW,       // TODO: Implement iFlow quota fetcher
  PROVIDER_IDS.ANTIGRAVITY,
  // PROVIDER_IDS.KIRO,        // TODO: Implement Kiro quota fetcher
  PROVIDER_IDS.COPILOT,
] as const;

export const OAUTH_PROVIDERS = {
  [PROVIDER_IDS.GEMINI_CLI]: "gemini-cli",
  [PROVIDER_IDS.CLAUDE]: "anthropic",
  [PROVIDER_IDS.CODEX]: "codex",
  // [PROVIDER_IDS.QWEN]: "qwen",              // TODO: Implement Qwen quota fetcher
  // [PROVIDER_IDS.IFLOW]: "iflow",            // TODO: Implement iFlow quota fetcher
  [PROVIDER_IDS.ANTIGRAVITY]: "antigravity",
} as const;

export const AUTH_PROVIDER_MAPPING = {
  [PROVIDER_IDS.GEMINI_CLI]: "gemini",
  [PROVIDER_IDS.CLAUDE]: "claude",
  [PROVIDER_IDS.CODEX]: "codex",
  // [PROVIDER_IDS.QWEN]: "qwen",              // TODO: Implement Qwen quota fetcher
  // [PROVIDER_IDS.IFLOW]: "iflow",            // TODO: Implement iFlow quota fetcher
  [PROVIDER_IDS.ANTIGRAVITY]: "antigravity",
  [PROVIDER_IDS.COPILOT]: "copilot",
  // [PROVIDER_IDS.KIRO]: "kiro",              // TODO: Implement Kiro quota fetcher
} as const;

export const KIRO_AUTH_METHODS = [
  { id: "import", name: "Import from Kiro IDE" },
  { id: "google", name: "Google Login" },
  { id: "aws-auth-code", name: "AWS Auth Code" },
  { id: "aws-login", name: "AWS Login" },
] as const;

export const QUOTA_MODEL_NAMES: Record<string, Record<string, string>> = {
  [PROVIDER_IDS.CLAUDE]: {
    "5hour": "5-hour limit",
    "weekly": "Weekly limit",
    "sonnet": "Sonnet tier",
    "opus": "Opus tier",
    "session": "5-hour limit",
  },
  [PROVIDER_IDS.CODEX]: {
    "5hour": "5-hour limit",
    "weekly": "Weekly limit",
    "session": "Session",
  },
  [PROVIDER_IDS.COPILOT]: {
    "chat": "Premium chats",
    "completions": "Completions",
    "premium": "Premium interactions",
  },
  [PROVIDER_IDS.GEMINI_CLI]: {
    "quota": "No quota data",
  },
};

export const QUOTA_MODEL_DESCRIPTIONS: Record<string, Record<string, string>> = {
  [PROVIDER_IDS.CLAUDE]: {
    "5hour": "Resets every 5 hours",
    "weekly": "Resets weekly",
    "sonnet": "For Claude Sonnet models",
    "opus": "For Claude Opus models",
  },
  [PROVIDER_IDS.CODEX]: {
    "5hour": "Resets every 5 hours",
    "weekly": "Resets weekly",
  },
  [PROVIDER_IDS.COPILOT]: {
    "chat": "AI chat requests",
    "completions": "Code completion suggestions",
    "premium": "Advanced AI features",
  },
};

export function getProviderDisplayName(providerId: string): string {
  return PROVIDER_DISPLAY_NAMES[providerId.toLowerCase()] || providerId;
}

export function getProviderColor(providerId: string): string {
  return PROVIDER_COLORS[providerId.toLowerCase()] || "#6b7280";
}

export function normalizeProviderId(providerId: string): string {
  return PROVIDER_ALIASES[providerId] || providerId;
}

export function isProviderMatch(provider1: string, provider2: string): boolean {
  const normalized1 = normalizeProviderId(provider1);
  const normalized2 = normalizeProviderId(provider2);
  return normalized1 === normalized2 || provider1 === provider2;
}

export function getQuotaDisplayName(modelName: string, provider: string): string {
  const providerQuotas = QUOTA_MODEL_NAMES[provider.toLowerCase()];
  if (providerQuotas) {
    const name = providerQuotas[modelName.toLowerCase()];
    if (name) return name;
  }
  
  return modelName
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function getQuotaDescription(modelName: string, provider: string): string | null {
  const providerDescriptions = QUOTA_MODEL_DESCRIPTIONS[provider.toLowerCase()];
  if (providerDescriptions) {
    return providerDescriptions[modelName.toLowerCase()] || null;
  }
  return null;
}
