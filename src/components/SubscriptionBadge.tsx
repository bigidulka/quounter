import { clsx } from "clsx";
import { Crown, Star, Users, Sparkles } from "lucide-react";
import type { SubscriptionInfo } from "../lib/api";

interface SubscriptionBadgeProps {
  subscriptionInfo?: SubscriptionInfo;
  planType?: string;
  tokenExpiry?: string;
  compact?: boolean;
}

export function SubscriptionBadge({
  subscriptionInfo,
  planType,
  tokenExpiry,
  compact = false,
}: SubscriptionBadgeProps) {
  const tier = subscriptionInfo?.tier || planType;
  
  if (!tier && !tokenExpiry) return null;

  const { icon, colorClass, bgClass } = getTierStyle(tier?.toLowerCase() ?? "free");

  if (compact) {
    return (
      <span
        className={clsx(
          "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium",
          bgClass,
          colorClass
        )}
      >
        {icon}
        {formatTierName(tier)}
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span
        className={clsx(
          "inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-semibold",
          bgClass,
          colorClass
        )}
      >
        {icon}
        {formatTierName(tier)}
      </span>
      {tokenExpiry && (
        <TokenExpiryBadge expiry={tokenExpiry} />
      )}
    </div>
  );
}

function TokenExpiryBadge({ expiry }: { expiry: string }) {
  const expiryDate = new Date(expiry);
  const now = new Date();
  const diffMs = expiryDate.getTime() - now.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  const isExpired = diffMs <= 0;
  const isExpiringSoon = !isExpired && diffDays < 7;

  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs",
        isExpired
          ? "bg-red-500/20 text-red-400"
          : isExpiringSoon
          ? "bg-yellow-500/20 text-yellow-400"
          : "bg-neutral-700 text-neutral-400"
      )}
    >
      {isExpired ? (
        "Expired"
      ) : isExpiringSoon ? (
        `${diffDays}d left`
      ) : (
        formatExpiryDate(expiryDate)
      )}
    </span>
  );
}

function getTierStyle(tier: string): {
  icon: React.ReactNode;
  colorClass: string;
  bgClass: string;
} {
  switch (tier) {
    case "pro":
    case "plus":
    case "premium":
      return {
        icon: <Crown size={12} />,
        colorClass: "text-purple-400",
        bgClass: "bg-purple-500/20",
      };
    case "team":
    case "business":
      return {
        icon: <Users size={12} />,
        colorClass: "text-blue-400",
        bgClass: "bg-blue-500/20",
      };
    case "enterprise":
      return {
        icon: <Sparkles size={12} />,
        colorClass: "text-amber-400",
        bgClass: "bg-amber-500/20",
      };
    case "free":
    default:
      return {
        icon: <Star size={12} />,
        colorClass: "text-neutral-400",
        bgClass: "bg-neutral-700",
      };
  }
}

function formatTierName(tier?: string): string {
  if (!tier) return "Free";
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

function formatExpiryDate(date: Date): string {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
