import { clsx } from "clsx";

import claudeIcon from "../assets/providers/claude.png";
import geminiIcon from "../assets/providers/gemini.png";
import openaiIcon from "../assets/providers/openai.png";
import qwenIcon from "../assets/providers/qwen.png";
import iflowIcon from "../assets/providers/iflow.png";
import antigravityIcon from "../assets/providers/antigravity.png";
import vertexIcon from "../assets/providers/vertex.png";
import kiroIcon from "../assets/providers/kiro.png";
import copilotIcon from "../assets/providers/copilot.png";
import cursorIcon from "../assets/providers/cursor.png";
import traeIcon from "../assets/providers/trae.png";
import glmIcon from "../assets/providers/glm.png";
import warpIcon from "../assets/providers/warp.png";

const PROVIDER_CONFIG: Record<string, { icon: string; displayName: string; color: string }> = {
  gemini: { icon: geminiIcon, displayName: "Gemini", color: "#4285F4" },
  "gemini-cli": { icon: geminiIcon, displayName: "Gemini CLI", color: "#4285F4" },
  claude: { icon: claudeIcon, displayName: "Claude", color: "#D97706" },
  "claude-code": { icon: claudeIcon, displayName: "Claude Code", color: "#D97706" },
  codex: { icon: openaiIcon, displayName: "Codex", color: "#10A37F" },
  openai: { icon: openaiIcon, displayName: "OpenAI", color: "#10A37F" },
  qwen: { icon: qwenIcon, displayName: "Qwen", color: "#7C3AED" },
  iflow: { icon: iflowIcon, displayName: "iFlow", color: "#06B6D4" },
  antigravity: { icon: antigravityIcon, displayName: "Antigravity", color: "#EC4899" },
  vertex: { icon: vertexIcon, displayName: "Vertex AI", color: "#EA4335" },
  kiro: { icon: kiroIcon, displayName: "Kiro", color: "#9046FF" },
  copilot: { icon: copilotIcon, displayName: "GitHub Copilot", color: "#238636" },
  "github-copilot": { icon: copilotIcon, displayName: "GitHub Copilot", color: "#238636" },
  cursor: { icon: cursorIcon, displayName: "Cursor", color: "#00D4AA" },
  trae: { icon: traeIcon, displayName: "Trae", color: "#00B4D8" },
  glm: { icon: glmIcon, displayName: "GLM", color: "#3B82F6" },
  warp: { icon: warpIcon, displayName: "Warp", color: "#01E5FF" },
};

export function getProviderConfig(provider: string) {
  const normalized = provider.toLowerCase().replace(/[\s_]/g, "-");
  return PROVIDER_CONFIG[normalized] || PROVIDER_CONFIG[provider] || null;
}

export function getProviderDisplayName(provider: string): string {
  const config = getProviderConfig(provider);
  if (config) return config.displayName;
  return provider.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export function getProviderColor(provider: string): string {
  const config = getProviderConfig(provider);
  return config?.color || "#666666";
}

export function getProviderIconUrl(provider: string): string | null {
  const config = getProviderConfig(provider);
  return config?.icon || null;
}

interface ProviderIconProps {
  provider: string;
  size?: number;
  className?: string;
}

export function ProviderIcon({ provider, size = 24, className }: ProviderIconProps) {
  const config = getProviderConfig(provider);
  const iconUrl = config?.icon || null;
  const color = config?.color || "#666666";
  const displayName = config?.displayName || provider;

  const needsInvert = provider === "cursor" || provider === "copilot" || provider === "github-copilot";

  if (iconUrl) {
    return (
      <img
        src={iconUrl}
        alt={displayName}
        width={size}
        height={size}
        className={clsx(
          "object-contain",
          needsInvert && "dark:invert",
          className
        )}
        style={{ width: size, height: size }}
        onError={(e) => {
          const target = e.target as HTMLImageElement;
          target.style.display = "none";
          const fallback = target.nextElementSibling as HTMLElement;
          if (fallback) fallback.style.display = "flex";
        }}
      />
    );
  }

  return (
    <div
      className={clsx(
        "flex items-center justify-center rounded font-bold text-white",
        className
      )}
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        fontSize: size * 0.4,
      }}
    >
      {displayName.charAt(0).toUpperCase()}
    </div>
  );
}

export function ProviderIconWithFallback({ provider, size = 24, className }: ProviderIconProps) {
  const config = getProviderConfig(provider);
  const iconUrl = config?.icon || null;
  const color = config?.color || "#666666";
  const displayName = config?.displayName || provider;

  const needsInvert = provider === "cursor" || provider === "copilot" || provider === "github-copilot";

  return (
    <div className="relative" style={{ width: size, height: size }}>
      {iconUrl && (
        <img
          src={iconUrl}
          alt={displayName}
          width={size}
          height={size}
          className={clsx(
            "object-contain absolute inset-0",
            needsInvert && "dark:invert",
            className
          )}
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.style.display = "none";
          }}
        />
      )}
      <div
        className={clsx(
          "flex items-center justify-center rounded font-bold text-white",
          iconUrl && "hidden",
          className
        )}
        style={{
          width: size,
          height: size,
          backgroundColor: color,
          fontSize: size * 0.4,
        }}
      >
        {displayName.charAt(0).toUpperCase()}
      </div>
    </div>
  );
}
