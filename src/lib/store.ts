import { create } from "zustand";
import {
  ProxyStatus,
  AuthFile,
  UsageStats,
  Provider,
  BinaryVersionInfo,
  getProxyStatus,
  startProxy,
  stopProxy,
  toggleProxy,
  restartProxy,
  fetchAuthFiles,
  fetchUsageStats,
  isBinaryInstalled,
  downloadBinary,
  checkBinaryUpdate,
  updateBinary,
  getAllProviders,
} from "./api";
import { notifyProxyCrash } from "./notifications";

export const DEFAULT_PROXY_PORT = 8318;

export type NavigationPage =
  | "dashboard"
  | "quota"
  | "accounts"
  | "models"
  | "strategy"
  | "virtualModels"
  | "agents"
  | "apiKeys"
  | "logs"
  | "settings"
  | "about";

interface AppState {
  currentPage: NavigationPage;
  proxyStatus: ProxyStatus;
  previousProxyRunning: boolean | null;
  authFiles: AuthFile[];
  usageStats: UsageStats | null;
  providers: Provider[];
  binaryInstalled: boolean;
  binaryVersion: BinaryVersionInfo | null;
  isLoading: boolean;
  isDownloading: boolean;
  isRestarting: boolean;
  isCheckingUpdate: boolean;
  isUpdatingBinary: boolean;
  error: string | null;

  setCurrentPage: (page: NavigationPage) => void;
  refreshStatus: () => Promise<void>;
  refreshAuthFiles: () => Promise<void>;
  refreshUsageStats: () => Promise<void>;
  toggleProxyAction: () => Promise<void>;
  restartProxyAction: () => Promise<void>;
  checkBinary: () => Promise<void>;
  downloadBinaryAction: () => Promise<void>;
  checkBinaryUpdateAction: () => Promise<void>;
  updateBinaryAction: () => Promise<void>;
  loadProviders: () => Promise<void>;
  initialize: () => Promise<void>;
  startProxyAction: () => Promise<void>;
  stopProxyAction: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  currentPage: "dashboard",
  proxyStatus: { running: false, port: DEFAULT_PROXY_PORT },
  previousProxyRunning: null,
  authFiles: [],
  usageStats: null,
  providers: [],
  binaryInstalled: false,
  binaryVersion: null,
  isLoading: false,
  isDownloading: false,
  isRestarting: false,
  isCheckingUpdate: false,
  isUpdatingBinary: false,
  error: null,

  setCurrentPage: (page) => set({ currentPage: page }),

  refreshStatus: async () => {
    try {
      const status = await getProxyStatus();
      const prevRunning = get().previousProxyRunning;
      
      if (prevRunning === true && !status.running && !get().isLoading && !get().isRestarting) {
        notifyProxyCrash();
      }
      
      set({ proxyStatus: status, previousProxyRunning: status.running });
    } catch (e) {
      console.error("Failed to get proxy status:", e);
    }
  },

  refreshAuthFiles: async () => {
    try {
      const files = await fetchAuthFiles();
      set({ authFiles: files });
    } catch (e) {
      console.error("Failed to fetch auth files:", e);
    }
  },

  refreshUsageStats: async () => {
    try {
      const stats = await fetchUsageStats();
      set({ usageStats: stats });
    } catch (e) {
      console.error("Failed to fetch usage stats:", e);
    }
  },

  toggleProxyAction: async () => {
    set({ isLoading: true, error: null });
    try {
      const status = await toggleProxy();
      set({ proxyStatus: status, isLoading: false });
      
      if (status.running) {
        get().refreshAuthFiles();
        get().refreshUsageStats();
      }
    } catch (e) {
      set({ isLoading: false, error: String(e) });
    }
  },

  restartProxyAction: async () => {
    set({ isRestarting: true, error: null });
    try {
      const status = await restartProxy();
      set({ proxyStatus: status, isRestarting: false });
      
      if (status.running) {
        get().refreshAuthFiles();
        get().refreshUsageStats();
      }
    } catch (e) {
      set({ isRestarting: false, error: String(e) });
    }
  },

  checkBinary: async () => {
    try {
      const installed = await isBinaryInstalled();
      set({ binaryInstalled: installed });
    } catch (e) {
      console.error("Failed to check binary:", e);
    }
  },

  downloadBinaryAction: async () => {
    set({ isDownloading: true, error: null });
    try {
      await downloadBinary();
      set({ isDownloading: false, binaryInstalled: true });
    } catch (e) {
      set({ isDownloading: false, error: String(e) });
    }
  },

  checkBinaryUpdateAction: async () => {
    set({ isCheckingUpdate: true, error: null });
    try {
      const versionInfo = await checkBinaryUpdate();
      set({ binaryVersion: versionInfo, isCheckingUpdate: false });
    } catch (e) {
      set({ isCheckingUpdate: false, error: String(e) });
    }
  },

  updateBinaryAction: async () => {
    const wasRunning = get().proxyStatus.running;
    set({ isUpdatingBinary: true, error: null });
    try {
      await updateBinary();
      await get().checkBinaryUpdateAction();
      set({ isUpdatingBinary: false });
      
      if (wasRunning) {
        await get().restartProxyAction();
      }
    } catch (e) {
      set({ isUpdatingBinary: false, error: String(e) });
    }
  },

  loadProviders: async () => {
    try {
      const providers = await getAllProviders();
      set({ providers });
    } catch (e) {
      console.error("Failed to load providers:", e);
    }
  },

  initialize: async () => {
    set({ isLoading: true });
    await get().checkBinary();
    await get().loadProviders();
    await get().refreshStatus();
    
    if (get().binaryInstalled) {
      get().checkBinaryUpdateAction();
    }
    
    const status = get().proxyStatus;
    if (status.running) {
      await get().refreshAuthFiles();
      await get().refreshUsageStats();
    }
    set({ isLoading: false });
  },

  startProxyAction: async () => {
    set({ isLoading: true, error: null });
    try {
      await startProxy();
      await get().refreshStatus();
      
      const status = get().proxyStatus;
      set({ isLoading: false });
      
      if (status.running) {
        get().refreshAuthFiles();
        get().refreshUsageStats();
      }
    } catch (e) {
      set({ error: String(e), isLoading: false });
    }
  },

  stopProxyAction: async () => {
    set({ isLoading: true, error: null });
    try {
      await stopProxy();
      await get().refreshStatus();
    } catch (e) {
      set({ error: String(e) });
    } finally {
      set({ isLoading: false });
    }
  },
}));
