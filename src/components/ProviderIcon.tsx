import { clsx } from "clsx";
import { PROVIDER_IDS, PROVIDER_COLORS, PROVIDER_DISPLAY_NAMES } from "../lib/providers";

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

const PROVIDER_ICONS: Record<string, string> = {
  [PROVIDER_IDS.GEMINI_CLI]: geminiIcon,
  [PROVIDER_IDS.GEMINI]: geminiIcon,
  [PROVIDER_IDS.CLAUDE]: claudeIcon,
  "claude-code": claudeIcon,
  [PROVIDER_IDS.CODEX]: openaiIcon,
  [PROVIDER_IDS.OPENAI]: openaiIcon,
  [PROVIDER_IDS.QWEN]: qwenIcon,
  [PROVIDER_IDS.IFLOW]: iflowIcon,
  [PROVIDER_IDS.ANTIGRAVITY]: antigravityIcon,
  [PROVIDER_IDS.VERTEX]: vertexIcon,
  [PROVIDER_IDS.KIRO]: kiroIcon,
  [PROVIDER_IDS.COPILOT]: copilotIcon,
  [PROVIDER_IDS.COPILOT_SHORT]: copilotIcon,
  "cursor": cursorIcon,
  "trae": traeIcon,
  "glm": glmIcon,
  [PROVIDER_IDS.WARP]: warpIcon,
};

const PROVIDERS_NEEDING_INVERT = [
  "cursor",
  PROVIDER_IDS.COPILOT_SHORT,
  PROVIDER_IDS.COPILOT,
];

export function getProviderConfig(provider: string) {
  const normalized = provider.toLowerCase().replace(/[\s_]/g, "-");
  const icon = PROVIDER_ICONS[normalized] || PROVIDER_ICONS[provider];
  const displayName = PROVIDER_DISPLAY_NAMES[normalized] || PROVIDER_DISPLAY_NAMES[provider];
  const color = PROVIDER_COLORS[normalized] || PROVIDER_COLORS[provider];
  
  if (icon || displayName || color) {
    return { icon, displayName, color };
  }
  return null;
}

export function getProviderDisplayName(provider: string): string {
  const normalized = provider.toLowerCase().replace(/[\s_]/g, "-");
  return PROVIDER_DISPLAY_NAMES[normalized] || 
         PROVIDER_DISPLAY_NAMES[provider] ||
         provider.split("-").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

export function getProviderColor(provider: string): string {
  const normalized = provider.toLowerCase().replace(/[\s_]/g, "-");
  return PROVIDER_COLORS[normalized] || PROVIDER_COLORS[provider] || "#666666";
}

export function getProviderIconUrl(provider: string): string | null {
  const normalized = provider.toLowerCase().replace(/[\s_]/g, "-");
  return PROVIDER_ICONS[normalized] || PROVIDER_ICONS[provider] || null;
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

  const needsInvert = PROVIDERS_NEEDING_INVERT.includes(provider);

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

  const needsInvert = PROVIDERS_NEEDING_INVERT.includes(provider);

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
