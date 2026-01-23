import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  RefreshCw,
  Loader2,
  ChevronDown,
  ChevronRight,
  BarChart3,
  Clock,
  Settings2,
  Circle,
  LayoutGrid,
  AlignLeft,
  Timer,
  Users,
} from "lucide-react";
import { clsx } from "clsx";

import type { QuotaInfo, ModelQuota } from "../lib/api";
import { ProviderIcon, getProviderDisplayName, getProviderColor } from "../components/ProviderIcon";
import { SubscriptionBadge } from "../components/SubscriptionBadge";
import {
  useSettingsStore,
  RefreshCadenceConfig,
  type QuotaDisplayMode,
  type QuotaDisplayStyle,
  type RefreshCadence,
  type ModelAggregationMode,
  maskSensitive,
} from "../lib/settingsStore";
import {
  useQuotaStore,
  getGroupedQuotas,
  getAggregatedQuotaForProvider,
  getQuotaColorClass,
  getQuotaBgClass,
} from "../lib/quotaStore";
import { useModelsStore } from "../lib/modelsStore";
import { getQuotaDisplayName } from "../lib/providers";

function SkeletonPulse({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse bg-neutral-700/50 rounded", className)} />;
}

function ProviderTabSkeleton() {
  return (
    <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-neutral-900 border border-neutral-800">
      <SkeletonPulse className="w-4 h-4 rounded" />
      <SkeletonPulse className="w-16 h-4" />
      <SkeletonPulse className="w-8 h-4" />
    </div>
  );
}

function AccountCardSkeleton() {
  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
      <div className="px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <SkeletonPulse className="w-10 h-10 rounded-lg" />
          <div className="space-y-2">
            <SkeletonPulse className="w-32 h-4" />
            <SkeletonPulse className="w-20 h-3" />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <SkeletonPulse className="w-12 h-6 rounded" />
          <SkeletonPulse className="w-4 h-4" />
        </div>
      </div>
      <div className="px-4 pb-4 space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <div className="flex items-center justify-between">
              <SkeletonPulse className="w-24 h-4" />
              <SkeletonPulse className="w-10 h-4" />
            </div>
            <SkeletonPulse className="h-2 w-full rounded-full" />
            <div className="flex justify-between">
              <SkeletonPulse className="w-16 h-3" />
              <SkeletonPulse className="w-16 h-3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function QuotaScreenSkeleton() {
  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <SkeletonPulse className="w-24 h-8" />
        <SkeletonPulse className="w-24 h-9 rounded-lg" />
      </div>

      <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
        {[1, 2, 3].map((i) => (
          <ProviderTabSkeleton key={i} />
        ))}
      </div>

      <div className="flex-1 overflow-y-auto space-y-4">
        {[1, 2].map((i) => (
          <AccountCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export function QuotaScreen() {
  const { quotas, isInitialLoading, isBackgroundRefreshing, lastUpdated, manualRefresh } = useQuotaStore();
  const settings = useSettingsStore();
  const { modelSettings } = useModelsStore();

  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [showStyleMenu, setShowStyleMenu] = useState(false);

  // -----------------------------
  // Настройки моделей (enable/order/поиск)
  // -----------------------------
  const normalizeModelName = (name: string): string => {
    return name.toLowerCase().replace(/[^a-z0-9]/g, "");
  };

  /**
   * Извлекает базовое имя модели, удаляя префиксы типа PRO_, HIGH_, LOW_
   * и суффиксы типа -pro, -high, -low для более точного сопоставления
   */
  const extractBaseModelName = (name: string): string => {
    return name
      .toLowerCase()
      // Удаляем префиксы типа PRO_, HIGH_, LOW_, STANDARD_
      .replace(/^(pro_|high_|low_|standard_|basic_)/i, "")
      // Удаляем суффиксы -pro, -high, -low если они не часть имени модели
      .replace(/[^a-z0-9]/g, "");
  };

  const findModelSetting = (modelName: string, provider?: string) => {
    // 1. Сначала ищем точное совпадение по полному ключу provider:modelName
    if (provider) {
      const fullKey = `${provider}:${modelName}`;
      if (modelSettings[fullKey]) {
        return modelSettings[fullKey];
      }
      // Также проверяем с нормализованным провайдером
      const normalizedFullKey = `${provider.toLowerCase()}:${modelName}`;
      if (modelSettings[normalizedFullKey]) {
        return modelSettings[normalizedFullKey];
      }
    }

    const normalizedName = normalizeModelName(modelName);
    const baseName = extractBaseModelName(modelName);

    // 2. Ищем по точному совпадению нормализованного имени
    for (const [id, setting] of Object.entries(modelSettings)) {
      // Если ключ содержит ":", извлекаем имя модели после провайдера
      const modelPart = id.includes(":") ? id.split(":")[1] : id;
      const normId = normalizeModelName(modelPart);
      
      if (normId === normalizedName) return setting;
    }

    // 3. Ищем по базовому имени (без префиксов PRO/HIGH/LOW)
    for (const [id, setting] of Object.entries(modelSettings)) {
      const modelPart = id.includes(":") ? id.split(":")[1] : id;
      const baseId = extractBaseModelName(modelPart);
      
      if (baseId === baseName && baseName.length > 3) return setting;
    }

    // 4. Частичное совпадение как fallback
    for (const [id, setting] of Object.entries(modelSettings)) {
      const modelPart = id.includes(":") ? id.split(":")[1] : id;
      const normId = normalizeModelName(modelPart);
      
      if (normId.includes(normalizedName) || normalizedName.includes(normId)) {
        // Только если достаточно длинное совпадение (избегаем ложных срабатываний)
        if (normalizedName.length > 5 || normId.length > 5) {
          return setting;
        }
      }
    }

    return null;
  };

  const filterAndSortModels = (models: ModelQuota[], provider?: string): ModelQuota[] => {
    const filtered = models.filter((m) => {
      const setting = findModelSetting(m.name, provider);
      return setting?.enabled !== false;
    });

    // Важно: percentage везде считаем как % USED (как в API/витрине).
    if (settings.sortModelsBy === "quota") {
      return filtered.slice().sort((a, b) => a.percentage - b.percentage);
    }

    return filtered.slice().sort((a, b) => {
      const settingA = findModelSetting(a.name, provider);
      const settingB = findModelSetting(b.name, provider);
      const orderA = settingA?.order ?? 999;
      const orderB = settingB?.order ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.name.localeCompare(b.name);
    });
  };

  const applyModelSettings = (quotaList: QuotaInfo[]): QuotaInfo[] => {
    return quotaList.map((q) => ({
      ...q,
      models: filterAndSortModels(q.models, q.provider),
    }));
  };

  const displayStyles: { id: QuotaDisplayStyle; label: string; icon: ReactNode }[] = [
    { id: "card", label: "Detailed Cards", icon: <LayoutGrid size={14} /> },
    { id: "lowestBar", label: "Lowest Bar", icon: <AlignLeft size={14} /> },
    { id: "ring", label: "Ring Progress", icon: <Circle size={14} /> },
  ];

  const displayModes: { id: QuotaDisplayMode; label: string }[] = [
    { id: "remaining", label: "Show Remaining" },
    { id: "used", label: "Show Used" },
  ];

  const aggregationModes: { id: ModelAggregationMode; label: string }[] = [
    { id: "lowest", label: "Lowest (bottleneck)" },
    { id: "average", label: "Average" },
  ];

  const refreshOptions: RefreshCadence[] = ["manual", "1min", "2min", "5min", "10min", "15min"];

  // percentage в данных = % USED, а UI может показывать remaining
  const getDisplayPercentage = (usedPercent: number): number => {
    if (usedPercent < 0) return -1;
    if (settings.quotaDisplayMode === "remaining") return Math.max(0, 100 - usedPercent);
    return usedPercent;
  };

  useEffect(() => {
    if (quotas.length > 0 && !selectedProvider) {
      setSelectedProvider(quotas[0].provider);
    }
  }, [quotas, selectedProvider]);

  const { providers, groupedQuotas, hasCachedData } = useMemo(() => {
    const filteredQuotas = applyModelSettings(quotas);

    const displayQuotas = settings.aggregateAccountsByProvider
      ? aggregateQuotasByProvider(filteredQuotas)
      : filteredQuotas;

    const grouped = getGroupedQuotas(displayQuotas);

    // Sort accounts within each provider
    for (const provider of Object.keys(grouped)) {
      grouped[provider] = grouped[provider].slice().sort((a, b) => {
        if (settings.sortAccountsBy === "quota") {
          // Sort by lowest quota (most used first)
          const getLowestQuota = (q: QuotaInfo) => {
            let lowest = 100;
            for (const m of q.models) {
              if (m.percentage >= 0 && m.percentage < lowest) {
                lowest = m.percentage;
              }
            }
            return lowest;
          };
          return getLowestQuota(a) - getLowestQuota(b);
        }
        // Sort by account name
        return a.account.localeCompare(b.account);
      });
    }

    const sortedProviders = Object.keys(grouped).sort((a, b) => {
      if (settings.sortProvidersBy === "quota") {
        const qa = getAggregatedQuotaForProvider(grouped[a], settings.modelAggregationMode);
        const qb = getAggregatedQuotaForProvider(grouped[b], settings.modelAggregationMode);
        return qa - qb;
      }
      return a.localeCompare(b);
    });

    return {
      providers: sortedProviders,
      groupedQuotas: grouped,
      hasCachedData: quotas.length > 0,
    };
  }, [
    quotas,
    settings.aggregateAccountsByProvider,
    settings.sortProvidersBy,
    settings.sortAccountsBy,
    settings.modelAggregationMode,
    settings.sortModelsBy,
    settings.quotaDisplayMode,
    settings.hideSensitiveInfo,
    modelSettings,
  ]);

  if (isInitialLoading && !hasCachedData) {
    return <QuotaScreenSkeleton />;
  }

  if (!hasCachedData && !isInitialLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-purple-500/20 to-blue-500/20 flex items-center justify-center">
            <BarChart3 size={40} className="text-purple-400" />
          </div>
          <h2 className="text-xl font-semibold mb-3">No Quota Data</h2>
          <p className="text-neutral-400 mb-6">
            No provider accounts found. Log in to providers like Antigravity, Claude, or Gemini CLI to see your quota
            usage.
          </p>
          <button
            onClick={manualRefresh}
            disabled={isBackgroundRefreshing}
            className="inline-flex items-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            {isBackgroundRefreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            Refresh Quotas
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Quota</h1>
          <p className="text-xs text-neutral-500 mt-1">
            {lastUpdated ? `Updated ${formatTimeAgo(lastUpdated)}` : "Monitor your usage quotas across providers"}
            {isBackgroundRefreshing && " • Refreshing..."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              onClick={() => setShowStyleMenu((v) => !v)}
              className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors"
            >
              <Settings2 size={16} />
              Display
              <ChevronDown size={14} />
            </button>

            {showStyleMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowStyleMenu(false)} />
                <div className="absolute right-0 top-full mt-1 w-48 bg-neutral-800 border border-neutral-700 rounded-lg shadow-xl z-50 overflow-hidden">
                  <div className="p-2 border-b border-neutral-700">
                    <p className="text-xs text-neutral-500 font-medium mb-2">Display Style</p>
                    {displayStyles.map((style) => (
                      <button
                        key={style.id}
                        onClick={() => settings.setQuotaDisplayStyle(style.id)}
                        className={clsx(
                          "w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm text-left transition-colors",
                          settings.quotaDisplayStyle === style.id
                            ? "bg-blue-600/20 text-blue-400"
                            : "hover:bg-neutral-700"
                        )}
                      >
                        {style.icon}
                        {style.label}
                      </button>
                    ))}
                  </div>

                  <div className="p-2 border-b border-neutral-700">
                    <p className="text-xs text-neutral-500 font-medium mb-2">Display Mode</p>
                    {displayModes.map((mode) => (
                      <button
                        key={mode.id}
                        onClick={() => settings.setQuotaDisplayMode(mode.id)}
                        className={clsx(
                          "w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm text-left transition-colors",
                          settings.quotaDisplayMode === mode.id
                            ? "bg-blue-600/20 text-blue-400"
                            : "hover:bg-neutral-700"
                        )}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <div className="p-2 border-b border-neutral-700">
                    <p className="text-xs text-neutral-500 font-medium mb-2 flex items-center gap-1">
                      <Users size={12} />
                      Accounts
                    </p>
                    <button
                      onClick={() => settings.setAggregateAccountsByProvider(!settings.aggregateAccountsByProvider)}
                      className={clsx(
                        "w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm text-left transition-colors",
                        settings.aggregateAccountsByProvider ? "bg-blue-600/20 text-blue-400" : "hover:bg-neutral-700"
                      )}
                    >
                      <Users size={14} />
                      Aggregate by Provider
                    </button>
                  </div>

                  <div className="p-2 border-b border-neutral-700">
                    <p className="text-xs text-neutral-500 font-medium mb-2">Model Aggregation</p>
                    {aggregationModes.map((mode) => (
                      <button
                        key={mode.id}
                        onClick={() => settings.setModelAggregationMode(mode.id)}
                        className={clsx(
                          "w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm text-left transition-colors",
                          settings.modelAggregationMode === mode.id
                            ? "bg-blue-600/20 text-blue-400"
                            : "hover:bg-neutral-700"
                        )}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  <div className="p-2 border-b border-neutral-700">
                    <p className="text-xs text-neutral-500 font-medium mb-2">Sort</p>
                    <div className="space-y-1">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-neutral-600 w-14">Providers</span>
                        <button
                          onClick={() => settings.setSortProvidersBy("name")}
                          className={clsx(
                            "px-1.5 py-0.5 rounded text-[10px] transition-colors",
                            settings.sortProvidersBy === "name"
                              ? "bg-blue-600/20 text-blue-400"
                              : "hover:bg-neutral-700 text-neutral-400"
                          )}
                        >
                          A-Z
                        </button>
                        <button
                          onClick={() => settings.setSortProvidersBy("quota")}
                          className={clsx(
                            "px-1.5 py-0.5 rounded text-[10px] transition-colors",
                            settings.sortProvidersBy === "quota"
                              ? "bg-blue-600/20 text-blue-400"
                              : "hover:bg-neutral-700 text-neutral-400"
                          )}
                        >
                          Quota
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-neutral-600 w-14">Accounts</span>
                        <button
                          onClick={() => settings.setSortAccountsBy("name")}
                          className={clsx(
                            "px-1.5 py-0.5 rounded text-[10px] transition-colors",
                            settings.sortAccountsBy === "name"
                              ? "bg-blue-600/20 text-blue-400"
                              : "hover:bg-neutral-700 text-neutral-400"
                          )}
                        >
                          A-Z
                        </button>
                        <button
                          onClick={() => settings.setSortAccountsBy("quota")}
                          className={clsx(
                            "px-1.5 py-0.5 rounded text-[10px] transition-colors",
                            settings.sortAccountsBy === "quota"
                              ? "bg-blue-600/20 text-blue-400"
                              : "hover:bg-neutral-700 text-neutral-400"
                          )}
                        >
                          Quota
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-neutral-600 w-14">Models</span>
                        <button
                          onClick={() => settings.setSortModelsBy("name")}
                          className={clsx(
                            "px-1.5 py-0.5 rounded text-[10px] transition-colors",
                            settings.sortModelsBy === "name"
                              ? "bg-blue-600/20 text-blue-400"
                              : "hover:bg-neutral-700 text-neutral-400"
                          )}
                        >
                          A-Z
                        </button>
                        <button
                          onClick={() => settings.setSortModelsBy("quota")}
                          className={clsx(
                            "px-1.5 py-0.5 rounded text-[10px] transition-colors",
                            settings.sortModelsBy === "quota"
                              ? "bg-blue-600/20 text-blue-400"
                              : "hover:bg-neutral-700 text-neutral-400"
                          )}
                        >
                          Quota
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="p-2">
                    <p className="text-xs text-neutral-500 font-medium mb-2 flex items-center gap-1">
                      <Timer size={12} />
                      Auto Refresh
                    </p>
                    {refreshOptions.map((cadence) => (
                      <button
                        key={cadence}
                        onClick={() => settings.setRefreshCadence(cadence)}
                        className={clsx(
                          "w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm text-left transition-colors",
                          settings.refreshCadence === cadence
                            ? "bg-blue-600/20 text-blue-400"
                            : "hover:bg-neutral-700"
                        )}
                      >
                        {RefreshCadenceConfig[cadence].label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            onClick={manualRefresh}
            disabled={isBackgroundRefreshing}
            className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            {isBackgroundRefreshing ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            Refresh
          </button>
        </div>
      </div>

      {providers.length > 1 && (
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {providers.map((provider) => {
            const aggregatedUsed = getAggregatedQuotaForProvider(groupedQuotas[provider], settings.modelAggregationMode);
            const displayValue = getDisplayPercentage(aggregatedUsed);
            const isSelected = selectedProvider === provider;
            const accountCount = groupedQuotas[provider].length;

            const ringColor =
              displayValue > 50 ? "#22c55e" : displayValue > 20 ? "#eab308" : "#ef4444";

            return (
              <button
                key={provider}
                onClick={() => setSelectedProvider(provider)}
                className={clsx(
                  "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap",
                  isSelected
                    ? "bg-neutral-800 border border-neutral-600"
                    : "bg-neutral-900 border border-neutral-800 hover:border-neutral-700"
                )}
              >
                <ProviderIcon provider={provider} size={16} />
                <span>{getProviderDisplayName(provider)}</span>

                {accountCount > 0 && (
                  <span
                    className={clsx(
                      "text-xs font-semibold px-1.5 py-0.5 rounded-full",
                      isSelected ? "bg-neutral-600" : "bg-neutral-800"
                    )}
                  >
                    {accountCount}
                  </span>
                )}

                {displayValue >= 0 && <MiniRingIndicator value={displayValue} color={ringColor} />}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-4">
        {selectedProvider && groupedQuotas[selectedProvider] ? (
          groupedQuotas[selectedProvider].map((quota, index) => (
            <AccountQuotaCard
              key={`${quota.provider}-${quota.account}-${index}`}
              quota={quota}
              displayMode={settings.quotaDisplayMode}
              displayStyle={settings.quotaDisplayStyle}
              hideSensitiveInfo={settings.hideSensitiveInfo}
              onRefresh={manualRefresh}
              isRefreshing={isBackgroundRefreshing}
            />
          ))
        ) : (
          providers.flatMap((provider) =>
            groupedQuotas[provider].map((quota, index) => (
              <AccountQuotaCard
                key={`${quota.provider}-${quota.account}-${index}`}
                quota={quota}
                displayMode={settings.quotaDisplayMode}
                displayStyle={settings.quotaDisplayStyle}
                hideSensitiveInfo={settings.hideSensitiveInfo}
                onRefresh={manualRefresh}
                isRefreshing={isBackgroundRefreshing}
              />
            ))
          )
        )}
      </div>
    </div>
  );
}

function formatModelName(name: string, provider?: string): string {
  if (provider) return getQuotaDisplayName(name, provider);
  return name
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function AccountQuotaCard({
  quota,
  displayMode,
  displayStyle,
  hideSensitiveInfo,
  onRefresh,
  isRefreshing,
}: {
  quota: QuotaInfo;
  displayMode: QuotaDisplayMode;
  displayStyle: QuotaDisplayStyle;
  hideSensitiveInfo: boolean;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(true);
  const color = getProviderColor(quota.provider);
  const providerName = getProviderDisplayName(quota.provider);
  const displayAccount = hideSensitiveInfo ? maskSensitive(quota.account) : quota.account;

  // lowestQuota хранит % USED (минимальный used — “лучше”)
  let lowestQuota = -1;
  for (const model of quota.models) {
    if (model.percentage >= 0) {
      if (lowestQuota < 0 || model.percentage < lowestQuota) lowestQuota = model.percentage;
    }
  }

  const sortedModels = [...quota.models].sort((a, b) => {
    if (a.percentage < 0 && b.percentage < 0) return a.name.localeCompare(b.name);
    if (a.percentage < 0) return 1;
    if (b.percentage < 0) return -1;
    return a.percentage - b.percentage;
  });

  // displayLowest — то, что показываем в UI (remaining/used)
  const displayLowest =
    displayMode === "remaining" && lowestQuota >= 0 ? Math.max(0, 100 - lowestQuota) : lowestQuota;

  const showModels = displayStyle === "card";
  const showLowestBar = displayStyle === "lowestBar";
  const showRing = displayStyle === "ring";

  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden" style={{ borderLeftColor: color, borderLeftWidth: 3 }}>
      <button
        onClick={() => showModels && setIsExpanded((v) => !v)}
        className="w-full px-4 py-3 flex items-center justify-between hover:bg-neutral-800/50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${color}20` }}>
            <ProviderIcon provider={quota.provider} size={24} />
          </div>

          <div className="text-left">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium">{displayAccount}</p>
              <SubscriptionBadge
                subscriptionInfo={(quota as any).subscription_info}
                planType={(quota as any).plan_type}
                tokenExpiry={(quota as any).token_expiry}
                compact
              />
            </div>
            <p className="text-xs text-neutral-500">{providerName}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onRefresh && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onRefresh();
              }}
              disabled={isRefreshing}
              className="p-1.5 hover:bg-neutral-700 rounded-lg transition-colors disabled:opacity-50"
              title="Refresh this account"
            >
              {isRefreshing ? <Loader2 size={14} className="animate-spin text-neutral-400" /> : <RefreshCw size={14} className="text-neutral-400" />}
            </button>
          )}

          {showRing ? (
            <RingIndicator value={displayLowest} />
          ) : (
            <div
              className={clsx(
                "px-2 py-1 rounded text-xs font-bold",
                displayLowest > 50
                  ? "bg-green-500/20 text-green-400"
                  : displayLowest > 20
                    ? "bg-yellow-500/20 text-yellow-400"
                    : "bg-red-500/20 text-red-400"
              )}
            >
              {displayLowest >= 0 ? `${Math.round(displayLowest)}%` : "—"}
            </div>
          )}

          {showModels &&
            (isExpanded ? <ChevronDown size={16} className="text-neutral-500" /> : <ChevronRight size={16} className="text-neutral-500" />)}
        </div>
      </button>

      {showLowestBar && (
        <div className="px-4 pb-4 space-y-1">
          {sortedModels.map((model, index) => {
            // displayValue — что показываем справа (remaining/used)
            const displayValue =
              displayMode === "remaining" ? Math.max(0, 100 - model.percentage) : model.percentage;

            // multiple resets (агрегированный провайдер или реальный full reset)
            const hasMultipleResets = (() => {
              if (!model.reset_at || !model.reset_at_full) return false;
              const a = new Date(model.reset_at).getTime();
              const b = new Date(model.reset_at_full).getTime();
              if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
              return Math.abs(b - a) >= 60_000; // показываем стрелки только если разница >= 1 мин
            })();

            // Если API/агрегация дала точное значение после первого ресета — используем его.
            // ВАЖНО: percentage_after_first_reset хранится как % USED
            const percentAfterReset =
              model.percentage_after_first_reset !== undefined
                ? displayMode === "remaining"
                  ? Math.round(100 - model.percentage_after_first_reset)
                  : Math.round(model.percentage_after_first_reset)
                : calculatePercentageAfterReset(model, displayMode);

            return (
              <div key={`${model.name}-${index}`} className="flex items-center justify-between text-xs">
                <span className="text-neutral-400 truncate">{formatModelName(model.name, quota.provider)}</span>
                <div className="flex items-center gap-2">
                  {model.reset_at && (
                    <span className="text-neutral-600 font-mono">
                      {formatResetTime(model.reset_at)}
                      {hasMultipleResets && (
                        <>
                          <span className="text-neutral-700"> → </span>
                          <span className="text-neutral-500">{percentAfterReset}%</span>
                          <span className="text-neutral-700"> → </span>
                          <span className="text-neutral-600">{formatResetTime(model.reset_at_full!)}</span>
                        </>
                      )}
                    </span>
                  )}

                  <span className={clsx("font-bold min-w-[36px] text-right", getQuotaColorClass(displayValue))}>
                    {displayValue >= 0 ? `${Math.round(displayValue)}%` : "—"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showModels && isExpanded && (
        <div className="px-4 pb-4 space-y-3">
          {quota.models.map((model, index) => (
            <ModelQuotaRow key={`${model.name}-${index}`} model={model} displayMode={displayMode} provider={quota.provider} />
          ))}
        </div>
      )}
    </div>
  );
}

function RingIndicator({ value, size = 32 }: { value: number; size?: number }) {
  const normalized = value < 0 ? 0 : Math.min(100, Math.max(0, value));
  const ringColor = normalized > 50 ? "#22c55e" : normalized > 20 ? "#eab308" : "#ef4444";

  const radius = (size - 4) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - normalized / 100);
  const center = size / 2;

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        <circle cx={center} cy={center} r={radius} fill="none" stroke="#374151" strokeWidth={3} />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className="transition-all duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-[9px] font-semibold text-neutral-200">{value >= 0 ? `${Math.round(value)}` : "—"}</span>
      </div>
    </div>
  );
}

function MiniRingIndicator({ value, color }: { value: number; color: string }) {
  const normalized = Math.min(100, Math.max(0, value));
  const radius = 5;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - normalized / 100);

  return (
    <svg width={14} height={14} className="transform -rotate-90">
      <circle cx={7} cy={7} r={radius} fill="none" stroke="#374151" strokeWidth={2} />
      <circle
        cx={7}
        cy={7}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
      />
    </svg>
  );
}

function ModelQuotaRow({
  model,
  displayMode,
  provider,
}: {
  model: ModelQuota;
  displayMode: QuotaDisplayMode;
  provider?: string;
}) {
  const isUnlimited = model.unlimited === true;
  const usedPercent = model.percentage;
  const isUnavailable = usedPercent < 0 && !isUnlimited;

  const displayPercent = isUnlimited
    ? 100
    : isUnavailable
      ? -1
      : displayMode === "remaining"
        ? Math.max(0, 100 - usedPercent)
        : usedPercent;

  const displayUsed = displayMode === "remaining" ? Math.max(0, model.limit - model.used) : model.used;
  const displayLimitLabel = displayMode === "remaining" ? "remaining" : "used";

  const hasFullReset = !!model.reset_at_full && model.reset_at_full !== model.reset_at;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{formatModelName(model.name, provider)}</span>

          {isUnlimited && (
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-green-500/20 text-green-400 font-medium">
              unlimited
            </span>
          )}

          {model.reset_at && !isUnlimited && (
            <span className="flex items-center gap-1 text-xs text-neutral-500 font-mono">
              <Clock size={10} />
              {formatResetTime(model.reset_at)}
              {hasFullReset && (
                <>
                  <span className="text-neutral-600">→</span>
                  <span className="text-neutral-400">{calculatePercentageAfterReset(model, displayMode)}%</span>
                  <span className="text-neutral-600">→</span>
                  <span className="text-neutral-500">{formatResetTime(model.reset_at_full!)}</span>
                </>
              )}
            </span>
          )}
        </div>

        <span className={clsx("text-sm font-bold", isUnlimited ? "text-green-400" : getQuotaColorClass(displayPercent))}>
          {isUnlimited ? "∞" : displayPercent < 0 ? "—" : `${Math.round(displayPercent)}%`}
        </span>
      </div>

      {!isUnlimited && (
        <div className="h-2 bg-neutral-800 rounded-full overflow-hidden">
          {displayPercent >= 0 && (
            <div
              className={clsx("h-full rounded-full transition-all", getQuotaBgClass(displayPercent))}
              style={{ width: `${Math.max(0, Math.min(100, displayPercent))}%` }}
            />
          )}
        </div>
      )}

      {model.limit > 0 && !isUnlimited && (
        <div className="flex justify-between text-xs text-neutral-500">
          <span>
            {displayUsed.toLocaleString()} {displayLimitLabel}
          </span>
          <span>{model.limit.toLocaleString()} limit</span>
        </div>
      )}
    </div>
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
    const remainingHours = hours % 24;

    if (days > 0) return remainingHours > 0 ? `${days}d ${remainingHours}h` : `${days}d`;
    if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    return `${Math.max(1, mins)}m`;
  } catch {
    return "—";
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

/**
 * Для одиночного аккаунта, если API не отдало percentage_after_first_reset,
 * мы НЕ “угадываем магию”, а делаем аккуратную оценку:
 * - считаем, что remaining восстанавливается линейно от текущего remaining до 100 к reset_at_full
 * - и берём значение в момент reset_at
 *
 * ВАЖНО: если reset_at_full нет — прогноз невозможен (вернём 0/100 по режиму).
 */
function calculatePercentageAfterReset(model: ModelQuota, displayMode: QuotaDisplayMode): number {
  if (!model.reset_at || !model.reset_at_full) {
    // Нет данных для прогноза — возвращаем нейтрально
    return displayMode === "remaining" ? 0 : 0;
  }

  const now = Date.now();
  const firstReset = new Date(model.reset_at).getTime();
  const fullReset = new Date(model.reset_at_full).getTime();

  // Если полный ресет уже прошёл — полностью восстановлено
  if (fullReset <= now) return displayMode === "remaining" ? 100 : 0;

  // Текущее состояние (в данных percentage = % USED)
  const usedNow = Math.max(0, Math.min(100, model.percentage));
  const remainingNow = 100 - usedNow;

  // Если первый ресет уже прошёл — “после первого” по факту совпадает с текущим
  if (firstReset <= now) return displayMode === "remaining" ? Math.round(remainingNow) : Math.round(usedNow);

  // Если первый ресет почему-то после полного — считаем по полному
  const windowMs = fullReset - now;
  if (windowMs <= 0) return displayMode === "remaining" ? 100 : 0;

  // Доля времени до первого ресета внутри окна now -> fullReset (0..1)
  const t = (firstReset - now) / windowMs;
  const clamped = Math.max(0, Math.min(1, t));

  // remaining растёт от remainingNow к 100 линейно
  const remainingAtFirst = remainingNow + (100 - remainingNow) * clamped;

  const remainingClamped = Math.max(0, Math.min(100, remainingAtFirst));
  return displayMode === "remaining"
    ? Math.round(remainingClamped)
    : Math.round(100 - remainingClamped);
}

/**
 * АГРЕГАЦИЯ ПО ПРОВАЙДЕРУ (правильная по “событиям”):
 * - percentage: текущий средний % USED по аккаунтам
 * - reset_at: время ПЕРВОГО восстановления (минимальный reset_at)
 * - percentage_after_first_reset: средний % USED СРАЗУ ПОСЛЕ первого восстановления
 *   (в момент reset_at, аккаунты, которые ресетятся в этот момент => used=0)
 * - reset_at_full: полный цикл (максимальный reset_at_full||reset_at), когда “все аккаунты 100% remaining”
 */
function aggregateQuotasByProvider(quotas: QuotaInfo[]): QuotaInfo[] {
  const grouped = quotas.reduce((acc, q) => {
    (acc[q.provider] ??= []).push(q);
    return acc;
  }, {} as Record<string, QuotaInfo[]>);

  return Object.entries(grouped).map(([provider, providerQuotas]) => {
    type Acc = {
      usedPercent: number;            // текущий % USED
      resetAtMs: number | null;       // reset_at (первое восстановление)
      fullResetAtMs: number | null;   // reset_at_full (или reset_at если full нет)
    };

    const modelMap = new Map<string, { accounts: Acc[] }>();

    for (const quota of providerQuotas) {
      for (const model of quota.models) {
        const entry = modelMap.get(model.name) ?? { accounts: [] };

        if (model.percentage >= 0) {
          const usedPercent = Math.max(0, Math.min(100, model.percentage));
          const resetAtMs = model.reset_at ? new Date(model.reset_at).getTime() : null;
          const fullResetAtMs = (model.reset_at_full || model.reset_at) ? new Date(model.reset_at_full || model.reset_at!).getTime() : null;

          entry.accounts.push({ usedPercent, resetAtMs, fullResetAtMs });
        }

        modelMap.set(model.name, entry);
      }
    }

    const models: ModelQuota[] = Array.from(modelMap.entries()).map(([name, entry]) => {
      const accounts = entry.accounts;
      if (accounts.length === 0) {
        return {
          name,
          used: 0,
          limit: 0,
          percentage: -1,
          reset_at: undefined,
          reset_at_full: undefined,
          percentage_after_first_reset: undefined,
        };
      }

      // 1) текущий средний % USED
      const currentAvgUsed = accounts.reduce((s, a) => s + a.usedPercent, 0) / accounts.length;

      // Берём только аккаунты, где известен reset_at
      const withReset = accounts.filter((a) => a.resetAtMs !== null) as Array<Acc & { resetAtMs: number }>;
      const withFullReset = accounts.filter((a) => a.fullResetAtMs !== null) as Array<Acc & { fullResetAtMs: number }>;

      // Если нет времён — просто отдаём среднее сейчас
      if (withReset.length === 0 || withFullReset.length === 0) {
        return {
          name,
          used: 0,
          limit: 0,
          percentage: currentAvgUsed,
          reset_at: undefined,
          reset_at_full: undefined,
          percentage_after_first_reset: undefined,
        };
      }

      // 2) время первого восстановления (минимальный reset_at)
      const firstResetMs = Math.min(...withReset.map((a) => a.resetAtMs));

      // 3) полный цикл (когда все “должны стать 100% remaining”) — максимальный reset_at_full||reset_at
      const fullCycleMs = Math.max(...withFullReset.map((a) => a.fullResetAtMs));

      // 4) средний % USED сразу после первого восстановления:
      //    аккаунты, которые ресетятся в firstResetMs -> used=0, остальные остаются как сейчас
      const usedAfterFirstList = accounts.map((a) => {
        if (a.resetAtMs !== null && a.resetAtMs === firstResetMs) return 0;
        return a.usedPercent;
      });
      const afterFirstAvgUsed = usedAfterFirstList.reduce((s, v) => s + v, 0) / usedAfterFirstList.length;

      return {
        name,
        used: 0,
        limit: 0,
        percentage: currentAvgUsed, // % USED
        reset_at: new Date(firstResetMs).toISOString(),
        reset_at_full: new Date(fullCycleMs).toISOString(),
        percentage_after_first_reset: afterFirstAvgUsed, // % USED после первого ресета
      };
    });

    return {
      provider,
      account: "All Accounts",
      models,
    };
  });
}
