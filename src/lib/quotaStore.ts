import { create } from "zustand";
import { fetchDirectQuotas, QuotaInfo, updateTrayMenu } from "./api";
import { notifyQuotaLow } from "./notifications";
import { useSettingsStore } from "./settingsStore";
import { useAuthFileManager } from "./authFileManager";

interface QuotaState {
  quotas: QuotaInfo[];
  isInitialLoading: boolean;
  isBackgroundRefreshing: boolean;
  lastUpdated: number | null;
  error: string | null;
  pollingIntervalId: number | null;
  isFetching: boolean;
  notifiedLowQuotaAccounts: Set<string>;

  initializeIfNeeded: () => void;
  manualRefresh: () => Promise<void>;
  startBackgroundPolling: (intervalMs?: number) => void;
  stopBackgroundPolling: () => void;
  clearError: () => void;
}

export const useQuotaStore = create<QuotaState>((set, get) => ({
  quotas: [],
  isInitialLoading: false,
  isBackgroundRefreshing: false,
  lastUpdated: null,
  error: null,
  pollingIntervalId: null,
  isFetching: false,
  notifiedLowQuotaAccounts: new Set(),

  initializeIfNeeded: () => {
    const state = get();
    if (state.quotas.length === 0 && !state.isFetching && !state.isInitialLoading) {
      set({ isInitialLoading: true });
      fetchDirectQuotas()
        .then((data) => {
          checkAndNotifyLowQuotas(data, get().notifiedLowQuotaAccounts, (notified) =>
            set({ notifiedLowQuotaAccounts: notified })
          );
          set({
            quotas: data,
            lastUpdated: Date.now(),
            error: null,
            isInitialLoading: false,
          });
          updateTrayMenu().catch(() => {});
          updateQuotaOutFlags(data).catch(() => {});
        })
        .catch((e) => {
          set({
            error: String(e),
            isInitialLoading: false,
          });
        });
    }
  },

  manualRefresh: async () => {
    const state = get();
    if (state.isFetching) return;

    set({ isFetching: true, isBackgroundRefreshing: true });
    try {
      const data = await fetchDirectQuotas();
      checkAndNotifyLowQuotas(data, get().notifiedLowQuotaAccounts, (notified) =>
        set({ notifiedLowQuotaAccounts: notified })
      );
      set({
        quotas: data,
        lastUpdated: Date.now(),
        error: null,
        isFetching: false,
        isBackgroundRefreshing: false,
      });
      updateTrayMenu().catch(() => {});
      await updateQuotaOutFlags(data);
    } catch (e) {
      set({
        error: String(e),
        isFetching: false,
        isBackgroundRefreshing: false,
      });
    }
  },

  startBackgroundPolling: (intervalMs = 60000) => {
    const state = get();
    if (state.pollingIntervalId !== null) {
      clearInterval(state.pollingIntervalId);
    }

    const doBackgroundFetch = async () => {
      const currentState = get();
      if (currentState.isFetching) return;

      set({ isFetching: true });
      try {
        const data = await fetchDirectQuotas();
        checkAndNotifyLowQuotas(data, get().notifiedLowQuotaAccounts, (notified) =>
          set({ notifiedLowQuotaAccounts: notified })
        );
        set({
          quotas: data,
          lastUpdated: Date.now(),
          error: null,
          isFetching: false,
          isInitialLoading: false,
        });
        updateTrayMenu().catch(() => {});
        updateQuotaOutFlags(data).catch(() => {});
      } catch (e) {
        set({
          isFetching: false,
        });
      }
    };

    doBackgroundFetch();

    const intervalId = window.setInterval(doBackgroundFetch, intervalMs);
    set({ pollingIntervalId: intervalId });
  },

  stopBackgroundPolling: () => {
    const state = get();
    if (state.pollingIntervalId !== null) {
      clearInterval(state.pollingIntervalId);
      set({ pollingIntervalId: null });
    }
  },

  clearError: () => set({ error: null }),
}));

export function getGroupedQuotas(quotas: QuotaInfo[]): Record<string, QuotaInfo[]> {
  return quotas.reduce((acc, quota) => {
    if (!acc[quota.provider]) {
      acc[quota.provider] = [];
    }
    acc[quota.provider].push(quota);
    return acc;
  }, {} as Record<string, QuotaInfo[]>);
}

export function getLowestQuotaForProvider(providerQuotas: QuotaInfo[]): number {
  let lowest = 100;
  for (const q of providerQuotas) {
    for (const m of q.models) {
      if (m.percentage >= 0 && m.percentage < lowest) {
        lowest = m.percentage;
      }
    }
  }
  return lowest;
}

export function getAggregatedQuotaForProvider(
  providerQuotas: QuotaInfo[],
  mode: "lowest" | "average"
): number {
  if (mode === "lowest") {
    return getLowestQuotaForProvider(providerQuotas);
  }

  let total = 0;
  let count = 0;
  for (const q of providerQuotas) {
    for (const m of q.models) {
      if (m.percentage >= 0) {
        total += m.percentage;
        count += 1;
      }
    }
  }

  if (count === 0) return -1;
  return total / count;
}

export function getQuotaColorClass(percentage: number): string {
  if (percentage < 0) return "text-neutral-500";
  if (percentage > 50) return "text-green-400";
  if (percentage > 20) return "text-yellow-400";
  return "text-red-400";
}

export function getQuotaBgClass(percentage: number): string {
  if (percentage < 0) return "bg-neutral-600";
  if (percentage > 50) return "bg-gradient-to-r from-green-600 to-green-400";
  if (percentage > 20) return "bg-gradient-to-r from-yellow-600 to-yellow-400";
  return "bg-gradient-to-r from-red-600 to-red-400";
}

export function aggregateQuotasForProvider(providerQuotas: QuotaInfo[]): QuotaInfo | null {
  if (providerQuotas.length === 0) return null;

  const provider = providerQuotas[0].provider;
  
  const modelMap = new Map<
    string,
    {
      used: number;
      limit: number;
      percentageSum: number;
      percentageCount: number;
      resetAtEarliest: string | null;
      resetAtLatest: string | null;
    }
  >();

  for (const quota of providerQuotas) {
    for (const model of quota.models) {
      const entry = modelMap.get(model.name) ?? {
        used: 0,
        limit: 0,
        percentageSum: 0,
        percentageCount: 0,
        resetAtEarliest: null,
        resetAtLatest: null,
      };

      entry.used += model.used || 0;
      entry.limit += model.limit || 0;
      if (model.percentage >= 0) {
        entry.percentageSum += model.percentage;
        entry.percentageCount += 1;
      }

      if (model.reset_at) {
        const resetTime = new Date(model.reset_at).getTime();
        
        if (!entry.resetAtEarliest) {
          entry.resetAtEarliest = model.reset_at;
        } else if (resetTime < new Date(entry.resetAtEarliest).getTime()) {
          entry.resetAtEarliest = model.reset_at;
        }
        
        if (!entry.resetAtLatest) {
          entry.resetAtLatest = model.reset_at;
        } else if (resetTime > new Date(entry.resetAtLatest).getTime()) {
          entry.resetAtLatest = model.reset_at;
        }
      }

      modelMap.set(model.name, entry);
    }
  }

  const models = Array.from(modelMap.entries()).map(([name, entry]) => {
    let percentage = -1;
    if (entry.limit > 0) {
      percentage = Math.max(0, Math.min(100, (entry.used / entry.limit) * 100));
    } else if (entry.percentageCount > 0) {
      percentage = entry.percentageSum / entry.percentageCount;
    }

    return {
      name,
      used: entry.used,
      limit: entry.limit,
      percentage,
      reset_at: entry.resetAtEarliest || undefined,
      reset_at_full: entry.resetAtLatest || undefined,
    };
  });

  return {
    provider,
    account: `${providerQuotas.length} accounts`,
    models,
  };
}

function checkAndNotifyLowQuotas(
  quotas: QuotaInfo[],
  alreadyNotified: Set<string>,
  updateNotified: (notified: Set<string>) => void
): void {
  const settings = useSettingsStore.getState();
  const threshold = settings.quotaAlertThreshold;
  const newNotified = new Set(alreadyNotified);

  for (const quota of quotas) {
    const accountKey = `${quota.provider}:${quota.account}`;
    
    if (alreadyNotified.has(accountKey)) continue;

    let lowestPercentage = 100;
    for (const model of quota.models) {
      if (model.percentage >= 0 && model.percentage < lowestPercentage) {
        lowestPercentage = model.percentage;
      }
    }

    const remainingPercentage = 100 - lowestPercentage;
    if (remainingPercentage <= threshold && remainingPercentage >= 0) {
      notifyQuotaLow(quota.provider, quota.account, remainingPercentage);
      newNotified.add(accountKey);
    }
  }

  if (newNotified.size !== alreadyNotified.size) {
    updateNotified(newNotified);
  }
}

async function updateQuotaOutFlags(quotas: QuotaInfo[]): Promise<void> {
  const authManager = useAuthFileManager.getState();
  const allFiles = authManager.getAllFiles();
  
  for (const quota of quotas) {
    const matchingFile = allFiles.find(f => {
      const accountMatch = 
        f.email === quota.account || 
        f.account === quota.account ||
        f.name.includes(quota.account);
      const providerMatch = 
        f.provider === quota.provider ||
        f.provider.replace("-", "").toLowerCase() === quota.provider.replace("-", "").toLowerCase();
      return accountMatch && providerMatch;
    });
    
    if (!matchingFile) continue;
    
    let lowestPercentage = 100;
    let hasValidQuota = false;
    for (const model of quota.models) {
      if (model.percentage >= 0) {
        hasValidQuota = true;
        if (model.percentage < lowestPercentage) {
          lowestPercentage = model.percentage;
        }
      }
    }
    
    if (!hasValidQuota) continue;
    
    const isQuotaExhausted = lowestPercentage <= 0;
    
    if (isQuotaExhausted && !matchingFile.isQuotaOut) {
      await authManager.setQuotaOut(matchingFile.id, true);
    } else if (!isQuotaExhausted && matchingFile.isQuotaOut) {
      await authManager.setQuotaOut(matchingFile.id, false);
    }
  }
}
