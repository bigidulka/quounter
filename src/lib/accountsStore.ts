import { create } from "zustand";
import { scanLocalAuthFiles, LocalAuthFile, fetchDirectQuotas, QuotaInfo } from "./api";

interface AccountsState {
  localAuthFiles: LocalAuthFile[];
  quotas: QuotaInfo[];
  isLoadingAuthFiles: boolean;
  isLoadingQuotas: boolean;
  lastAuthFilesUpdate: number | null;
  lastQuotasUpdate: number | null;
  error: string | null;

  loadAuthFiles: () => Promise<void>;
  loadQuotas: () => Promise<void>;
  refreshAll: () => Promise<void>;
  
  getAuthFilesByProvider: (provider: string) => LocalAuthFile[];
  getQuotasByProvider: (provider: string) => QuotaInfo[];
  getAllProviders: () => string[];
}

export const useAccountsStore = create<AccountsState>((set, get) => ({
  localAuthFiles: [],
  quotas: [],
  isLoadingAuthFiles: false,
  isLoadingQuotas: false,
  lastAuthFilesUpdate: null,
  lastQuotasUpdate: null,
  error: null,

  loadAuthFiles: async () => {
    if (get().isLoadingAuthFiles) return;
    
    set({ isLoadingAuthFiles: true, error: null });
    try {
      const files = await scanLocalAuthFiles();
      set({
        localAuthFiles: files,
        isLoadingAuthFiles: false,
        lastAuthFilesUpdate: Date.now(),
      });
    } catch (e) {
      set({
        isLoadingAuthFiles: false,
        error: String(e),
      });
    }
  },

  loadQuotas: async () => {
    if (get().isLoadingQuotas) return;
    
    set({ isLoadingQuotas: true, error: null });
    try {
      const quotas = await fetchDirectQuotas();
      set({
        quotas,
        isLoadingQuotas: false,
        lastQuotasUpdate: Date.now(),
      });
    } catch (e) {
      set({
        isLoadingQuotas: false,
        error: String(e),
      });
    }
  },

  refreshAll: async () => {
    await Promise.all([
      get().loadAuthFiles(),
      get().loadQuotas(),
    ]);
  },

  getAuthFilesByProvider: (provider: string) => {
    return get().localAuthFiles.filter(f => f.provider === provider);
  },

  getQuotasByProvider: (provider: string) => {
    return get().quotas.filter(q => q.provider === provider);
  },

  getAllProviders: () => {
    const authProviders = new Set(get().localAuthFiles.map(f => f.provider));
    const quotaProviders = new Set(get().quotas.map(q => q.provider));
    return [...new Set([...authProviders, ...quotaProviders])];
  },
}));

export function mergeAuthFilesWithQuotas(
  authFiles: LocalAuthFile[],
  quotas: QuotaInfo[]
): Array<LocalAuthFile & { quota?: QuotaInfo }> {
  const quotaMap = new Map<string, QuotaInfo>();
  
  for (const quota of quotas) {
    const key = `${quota.provider}:${quota.account}`;
    quotaMap.set(key, quota);
  }

  return authFiles.map(file => {
    const accountKey = file.email || file.account || file.name;
    const key = `${file.provider}:${accountKey}`;
    const quota = quotaMap.get(key);
    return { ...file, quota };
  });
}
