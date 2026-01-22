export function getQuotaDisplayName(modelName: string, provider: string): string {
  const key = `${provider}:${modelName}`.toLowerCase();
  
  const mapping: Record<string, string> = {
    // Claude
    "claude:5hour": "5-hour limit",
    "claude:weekly": "Weekly limit",
    "claude:sonnet": "Sonnet tier",
    "claude:opus": "Opus tier",
    
    // Codex
    "codex:5hour": "5-hour limit",
    "codex:weekly": "Weekly limit",
    "codex:session": "Session",
    
    // Copilot
    "github-copilot:chat": "Premium chats",
    "copilot:chat": "Premium chats",
    "github-copilot:completions": "Completions",
    "copilot:completions": "Completions",
    "github-copilot:premium": "Premium interactions",
    "copilot:premium": "Premium interactions",
    
    // Antigravity - use model name as-is
    
    // Gemini - no quota info
    "gemini-cli:quota": "No quota data",
    "gemini:quota": "No quota data",
    
    // Fallback
    "quota": "Quota",
  };
  
  return mapping[key] || mapping[modelName.toLowerCase()] || modelName;
}

export function getQuotaDescription(modelName: string, provider: string): string | null {
  const key = `${provider}:${modelName}`.toLowerCase();
  
  const descriptions: Record<string, string> = {
    "claude:5hour": "Resets every 5 hours",
    "claude:weekly": "Resets weekly",
    "claude:sonnet": "For Claude Sonnet models",
    "claude:opus": "For Claude Opus models",
    
    "codex:5hour": "Resets every 5 hours",
    "codex:weekly": "Resets weekly",
    
    "github-copilot:chat": "AI chat requests",
    "copilot:chat": "AI chat requests",
    "github-copilot:completions": "Code completion suggestions",
    "copilot:completions": "Code completion suggestions",
    "github-copilot:premium": "Advanced AI features",
    "copilot:premium": "Advanced AI features",
  };
  
  return descriptions[key] || null;
}
