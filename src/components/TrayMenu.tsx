import { useState, useEffect } from "react";
import { useAppStore } from "../lib/store";
import { useQuotaStore, getGroupedQuotas, getAggregatedQuotaForProvider, aggregateQuotasForProvider } from "../lib/quotaStore";
import { useSettingsStore } from "../lib/settingsStore";
import { ProviderIcon, getProviderDisplayName } from "./ProviderIcon";
import { QuotaInfo } from "../lib/api";
import { clsx } from "clsx";
import {
  RefreshCw,
  Loader2,
  ExternalLink,
  Power,
  Copy,
  Check,
  Play,
  Square,
} from "lucide-react";

interface TrayMenuProps {
  onOpenApp: () => void;
  onQuit: () => void;
}

export function TrayMenu({ onOpenApp, onQuit }: TrayMenuProps) {
  const { proxyStatus, toggleProxyAction, isLoading: isProxyLoading } = useAppStore();
  const { quotas, isBackgroundRefreshing, manualRefresh, lastUpdated } = useQuotaStore();
  const settings = useSettingsStore();

  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const groupedQuotas = getGroupedQuotas(quotas);
  const providers = Object.keys(groupedQuotas).sort();

  useEffect(() => {
    if (providers.length > 0 && !selectedProvider) {
      setSelectedProvider(providers[0]);
    }
  }, [providers, selectedProvider]);

  const handleCopyUrl = () => {
    const url = `http://localhost:${proxyStatus.port}/v1`;
    navigator.clipboard.writeText(url);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div className="w-80 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl overflow-hidden">
      <TrayHeader isLoading={isBackgroundRefreshing} onRefresh={manualRefresh} />

      {settings.operatingMode === "localProxy" && (
        <TrayProxyInfo
          isRunning={proxyStatus.running}
          port={proxyStatus.port}
          isLoading={isProxyLoading}
          onToggle={toggleProxyAction}
          onCopy={handleCopyUrl}
          copied={copiedUrl}
        />
      )}

      {providers.length > 0 && (
        <>
          <TrayProviderPicker
            providers={providers}
            selectedProvider={selectedProvider}
            onSelect={setSelectedProvider}
            groupedQuotas={groupedQuotas}
            aggregationMode={settings.modelAggregationMode}
          />

          <div className="max-h-64 overflow-y-auto">
            {selectedProvider && groupedQuotas[selectedProvider] ? (
              (() => {
                const aggregated = aggregateQuotasForProvider(groupedQuotas[selectedProvider]);
                return aggregated ? (
                  <TrayAggregatedCard
                    quota={aggregated}
                    displayMode={settings.quotaDisplayMode}
                  />
                ) : (
                  <TrayEmptyState />
                );
              })()
            ) : (
              <TrayEmptyState />
            )}
          </div>
        </>
      )}

      {providers.length === 0 && <TrayEmptyState />}

      <TrayActions
        onOpenApp={onOpenApp}
        onQuit={onQuit}
        lastUpdated={lastUpdated}
      />
    </div>
  );
}

function TrayHeader({ isLoading, onRefresh }: { isLoading: boolean; onRefresh: () => void }) {
  return (
    <div className="px-4 py-3 flex items-center justify-between border-b border-neutral-800">
      <span className="font-semibold text-sm">Quounter</span>
      <button
        onClick={onRefresh}
        disabled={isLoading}
        className="p-1.5 hover:bg-neutral-800 rounded-lg transition-colors disabled:opacity-50"
      >
        {isLoading ? (
          <Loader2 size={14} className="animate-spin text-neutral-400" />
        ) : (
          <RefreshCw size={14} className="text-neutral-400" />
        )}
      </button>
    </div>
  );
}

function TrayProxyInfo({
  isRunning,
  port,
  isLoading,
  onToggle,
  onCopy,
  copied,
}: {
  isRunning: boolean;
  port: number;
  isLoading: boolean;
  onToggle: () => void;
  onCopy: () => void;
  copied: boolean;
}) {
  const proxyUrl = `http://127.0.0.1:${port}`;

  return (
    <div className="mx-3 my-2 p-3 bg-neutral-800/50 rounded-lg">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className={clsx(
              "w-2 h-2 rounded-full",
              isRunning ? "bg-green-500" : "bg-neutral-500"
            )}
          />
          <span className="text-xs font-medium text-neutral-400">Proxy</span>
        </div>

        <div className="flex items-center gap-1">
          {isRunning && (
            <>
              <code className="text-xs font-mono text-neutral-300 mr-2">
                {proxyUrl}
              </code>
              <button
                onClick={onCopy}
                className="p-1 hover:bg-neutral-700 rounded transition-colors"
                title="Copy URL"
              >
                {copied ? (
                  <Check size={12} className="text-green-400" />
                ) : (
                  <Copy size={12} className="text-neutral-500" />
                )}
              </button>
            </>
          )}
          <button
            onClick={onToggle}
            disabled={isLoading}
            className={clsx(
              "p-1 rounded transition-colors",
              isRunning
                ? "hover:bg-red-500/20 text-red-400"
                : "hover:bg-green-500/20 text-green-400"
            )}
            title={isRunning ? "Stop" : "Start"}
          >
            {isLoading ? (
              <Loader2 size={12} className="animate-spin" />
            ) : isRunning ? (
              <Square size={12} />
            ) : (
              <Play size={12} />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function TrayProviderPicker({
  providers,
  selectedProvider,
  onSelect,
  groupedQuotas,
  aggregationMode,
}: {
  providers: string[];
  selectedProvider: string | null;
  onSelect: (provider: string) => void;
  groupedQuotas: Record<string, QuotaInfo[]>;
  aggregationMode: "lowest" | "average";
}) {
  return (
    <div className="px-3 py-2 border-b border-neutral-800">
      <div className="flex flex-wrap gap-1.5">
        {providers.map((provider) => {
          const isSelected = selectedProvider === provider;
          const aggregatedQuota = getAggregatedQuotaForProvider(groupedQuotas[provider], aggregationMode);
          const remaining = Math.max(0, 100 - aggregatedQuota);

          return (
            <button
              key={provider}
              onClick={() => onSelect(provider)}
              className={clsx(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium transition-all",
                isSelected
                  ? "bg-neutral-700 text-white"
                  : "bg-neutral-800/50 text-neutral-400 hover:bg-neutral-800"
              )}
            >
              <ProviderIcon provider={provider} size={12} />
              <span>{getProviderDisplayName(provider).split(" ")[0]}</span>
              <span
                className={clsx(
                  "text-[10px] font-bold",
                  remaining > 50
                    ? "text-green-400"
                    : remaining > 20
                    ? "text-yellow-400"
                    : "text-red-400"
                )}
              >
                {Math.round(remaining)}%
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TrayAggregatedCard({
  quota,
  displayMode,
}: {
  quota: QuotaInfo;
  displayMode: "used" | "remaining";
}) {
  const sortedModels = [...quota.models].sort((a, b) => a.percentage - b.percentage);

  const getDisplayValue = (percentage: number) => {
    if (displayMode === "remaining") {
      return Math.max(0, 100 - percentage);
    }
    return percentage;
  };

  const getStatusColor = (percentage: number) => {
    const remaining = 100 - percentage;
    if (remaining > 50) return "text-green-400";
    if (remaining > 20) return "text-yellow-400";
    return "text-red-400";
  };

  const getBgClass = (percentage: number) => {
    const remaining = 100 - percentage;
    if (remaining > 50) return "bg-green-500";
    if (remaining > 20) return "bg-yellow-500";
    return "bg-red-500";
  };

  return (
    <div className="mx-3 my-2 p-3 bg-neutral-800/30 rounded-lg">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <ProviderIcon provider={quota.provider} size={16} />
          <span className="text-xs font-medium text-neutral-300">
            {getProviderDisplayName(quota.provider)}
          </span>
        </div>
        <span className="text-[10px] px-1.5 py-0.5 bg-neutral-700 text-neutral-400 rounded">
          {quota.account}
        </span>
      </div>

      <div className="space-y-2">
        {sortedModels.map((model, idx) => (
          <div key={idx} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-400 truncate max-w-[160px]">
                {model.name}
              </span>
              <div className="flex items-center gap-2">
                {model.reset_at && (
                  <span className="text-[10px] text-neutral-600">
                    {formatResetTime(model.reset_at)}
                    {model.reset_at_full && model.reset_at_full !== model.reset_at && (
                      <span className="text-neutral-700"> → {formatResetTime(model.reset_at_full)}</span>
                    )}
                  </span>
                )}
                <span className={clsx("font-bold", getStatusColor(model.percentage))}>
                  {Math.round(getDisplayValue(model.percentage))}%
                </span>
              </div>
            </div>
            <div className="h-1.5 bg-neutral-700 rounded-full overflow-hidden">
              <div
                className={clsx("h-full rounded-full transition-all", getBgClass(model.percentage))}
                style={{ width: `${getDisplayValue(model.percentage)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TrayEmptyState() {
  return (
    <div className="px-4 py-8 text-center">
      <p className="text-xs text-neutral-500">No quota data available</p>
      <p className="text-[10px] text-neutral-600 mt-1">
        Add provider accounts to start tracking
      </p>
    </div>
  );
}

function TrayActions({
  onOpenApp,
  onQuit,
  lastUpdated,
}: {
  onOpenApp: () => void;
  onQuit: () => void;
  lastUpdated: number | null;
}) {
  return (
    <div className="border-t border-neutral-800">
      {lastUpdated && (
        <div className="px-4 py-1.5 text-[10px] text-neutral-600 text-center border-b border-neutral-800/50">
          Updated {formatTimeAgo(lastUpdated)}
        </div>
      )}
      <div className="p-2 space-y-0.5">
        <TrayActionButton
          icon={<ExternalLink size={12} />}
          label="Open Quounter"
          onClick={onOpenApp}
        />
        <TrayActionButton
          icon={<Power size={12} />}
          label="Quit"
          onClick={onQuit}
          destructive
        />
      </div>
    </div>
  );
}

function TrayActionButton({
  icon,
  label,
  onClick,
  destructive,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-colors",
        destructive
          ? "text-neutral-400 hover:text-red-400 hover:bg-red-500/10"
          : "text-neutral-400 hover:text-white hover:bg-neutral-800"
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function formatResetTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();

    if (diffMs <= 0) return "now";

    const diffMins = Math.floor(diffMs / 60000);
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    const days = Math.floor(hours / 24);

    if (days > 0) return `in ${days}d`;
    if (hours > 0) return `in ${hours}h ${mins}m`;
    return `in ${mins}m`;
  } catch {
    return "";
  }
}

function formatTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}
