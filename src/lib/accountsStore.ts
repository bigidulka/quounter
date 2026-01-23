import { create } from "zustand";
import { scanLocalAuthFiles, LocalAuthFile } from "./api";

interface AccountsState {
  localAuthFiles: LocalAuthFile[];
  isLoadingAuthFiles: boolean;
  lastAuthFilesUpdate: number | null;
  error: string | null;

  loadAuthFiles: () => Promise<void>;
  
  getAuthFilesByProvider: (provider: string) => LocalAuthFile[];
  getAllProviders: () => string[];
}

export const useAccountsStore = create<AccountsState>((set, get) => ({
  localAuthFiles: [],
  isLoadingAuthFiles: false,
  lastAuthFilesUpdate: null,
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

  getAuthFilesByProvider: (provider: string) => {
    return get().localAuthFiles.filter(f => f.provider === provider);
  },

  getAllProviders: () => {
    const authProviders = new Set(get().localAuthFiles.map(f => f.provider));
    return [...authProviders];
  },
}));
