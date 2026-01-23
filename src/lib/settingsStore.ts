import { create } from "zustand";
import { persist } from "zustand/middleware";

// MARK: - Operating Mode

export type OperatingMode = "monitor" | "localProxy" | "remoteProxy";

export const OperatingModeConfig: Record<
  OperatingMode,
  {
    displayName: string;
    description: string;
    icon: string;
    color: string;
    badge?: string;
    features: string[];
  }
> = {
  monitor: {
    displayName: "Monitor Only",
    description: "Track quotas without running a proxy server",
    icon: "BarChart2",
    color: "green",
    badge: "Default",
    features: [
      "View quota usage from IDE accounts",
      "Track Cursor and Trae usage",
      "No proxy server needed",
    ],
  },
  localProxy: {
    displayName: "Local Proxy",
    description: "Run a local proxy server for AI coding agents",
    icon: "Server",
    color: "blue",
    features: [
      "Route requests through multiple accounts",
      "Automatic quota-based failover",
      "Configure CLI agents automatically",
    ],
  },
  remoteProxy: {
    displayName: "Remote Proxy",
    description: "Connect to a remote CLIProxyAPI server",
    icon: "Globe",
    color: "purple",
    badge: "Experimental",
    features: [
      "Connect to self-hosted server",
      "Share accounts across machines",
      "Centralized management",
    ],
  },
};

// MARK: - Quota Display

export type QuotaDisplayMode = "used" | "remaining";
export type QuotaDisplayStyle = "card" | "lowestBar" | "ring";
export type AppearanceMode = "system" | "light" | "dark";
export type RefreshCadence = "manual" | "1min" | "2min" | "5min" | "10min" | "15min";
export type TotalUsageMode = "sessionOnly" | "combined";
export type ModelAggregationMode = "lowest" | "average";
export type MenuBarColorMode = "colored" | "monochrome";

export const RefreshCadenceConfig: Record<RefreshCadence, { label: string; seconds: number | null }> = {
  manual: { label: "Manual", seconds: null },
  "1min": { label: "1 minute", seconds: 60 },
  "2min": { label: "2 minutes", seconds: 120 },
  "5min": { label: "5 minutes", seconds: 300 },
  "10min": { label: "10 minutes", seconds: 600 },
  "15min": { label: "15 minutes", seconds: 900 },
};

// MARK: - Remote Connection Config

export interface RemoteConnectionConfig {
  id: string;
  endpointURL: string;
  displayName: string;
  verifySSL: boolean;
  timeoutSeconds: number;
  lastConnected?: string;
}

export type ConnectionStatus = "connected" | "connecting" | "disconnected" | { error: string };

// MARK: - Settings State

interface SettingsState {
  // Operating Mode
  operatingMode: OperatingMode;
  hasCompletedOnboarding: boolean;
  remoteConfig: RemoteConnectionConfig | null;
  connectionStatus: ConnectionStatus;

  // Appearance
  appearanceMode: AppearanceMode;

  // Privacy
  hideSensitiveInfo: boolean;

  // Quota Display
  quotaDisplayMode: QuotaDisplayMode;
  quotaDisplayStyle: QuotaDisplayStyle;

  // Usage Display
  totalUsageMode: TotalUsageMode;
  modelAggregationMode: ModelAggregationMode;
  aggregateAccountsByProvider: boolean;
  sortProvidersBy: "name" | "quota";
  sortAccountsBy: "name" | "quota";
  sortModelsBy: "name" | "quota";

  // Menu Bar
  showMenuBarIcon: boolean;
  showQuotaInMenuBar: boolean;
  menuBarColorMode: MenuBarColorMode;

  // Refresh
  refreshCadence: RefreshCadence;

  // Notifications
  notificationsEnabled: boolean;
  notifyOnQuotaLow: boolean;
  notifyOnCooling: boolean;
  notifyOnProxyCrash: boolean;
  notifyOnUpgradeAvailable: boolean;
  quotaAlertThreshold: number;

  // Proxy Settings (hot-reload via API)
  autoStartProxy: boolean;
  autoStartTunnel: boolean;
  allowNetworkAccess: boolean;

  // Actions
  setOperatingMode: (mode: OperatingMode) => void;
  completeOnboarding: (mode: OperatingMode) => void;
  setRemoteConfig: (config: RemoteConnectionConfig | null) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  setAppearanceMode: (mode: AppearanceMode) => void;
  setHideSensitiveInfo: (hide: boolean) => void;
  setQuotaDisplayMode: (mode: QuotaDisplayMode) => void;
  setQuotaDisplayStyle: (style: QuotaDisplayStyle) => void;
  setTotalUsageMode: (mode: TotalUsageMode) => void;
  setModelAggregationMode: (mode: ModelAggregationMode) => void;
  setAggregateAccountsByProvider: (enabled: boolean) => void;
  setSortProvidersBy: (sort: "name" | "quota") => void;
  setSortAccountsBy: (sort: "name" | "quota") => void;
  setSortModelsBy: (sort: "name" | "quota") => void;
  setShowMenuBarIcon: (show: boolean) => void;
  setShowQuotaInMenuBar: (show: boolean) => void;
  setMenuBarColorMode: (mode: MenuBarColorMode) => void;
  setRefreshCadence: (cadence: RefreshCadence) => void;
  setNotificationsEnabled: (enabled: boolean) => void;
  setNotifyOnQuotaLow: (enabled: boolean) => void;
  setNotifyOnCooling: (enabled: boolean) => void;
  setNotifyOnProxyCrash: (enabled: boolean) => void;
  setNotifyOnUpgradeAvailable: (enabled: boolean) => void;
  setQuotaAlertThreshold: (threshold: number) => void;
  setAutoStartProxy: (enabled: boolean) => void;
  setAutoStartTunnel: (enabled: boolean) => void;
  setAllowNetworkAccess: (enabled: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      // Operating Mode - default to localProxy for cross-platform
      operatingMode: "localProxy",
      hasCompletedOnboarding: false,
      remoteConfig: null,
      connectionStatus: "disconnected",

      // Appearance
      appearanceMode: "system",

      // Privacy
      hideSensitiveInfo: false,

      // Quota Display
      quotaDisplayMode: "used",
      quotaDisplayStyle: "card",

      // Usage Display
      totalUsageMode: "sessionOnly",
      modelAggregationMode: "lowest",
      aggregateAccountsByProvider: false,
      sortProvidersBy: "name",
      sortAccountsBy: "name",
      sortModelsBy: "quota",

      // Menu Bar / System Tray
      showMenuBarIcon: true,
      showQuotaInMenuBar: true,
      menuBarColorMode: "colored",

      // Refresh
      refreshCadence: "10min",

      // Notifications
      notificationsEnabled: true,
      notifyOnQuotaLow: true,
      notifyOnCooling: true,
      notifyOnProxyCrash: true,
      notifyOnUpgradeAvailable: true,
      quotaAlertThreshold: 20,

      // Proxy Settings
      autoStartProxy: false,
      autoStartTunnel: false,
      allowNetworkAccess: false,

      // Actions
      setOperatingMode: (mode) => set({ operatingMode: mode }),
      completeOnboarding: (mode) =>
        set({ operatingMode: mode, hasCompletedOnboarding: true }),
      setRemoteConfig: (config) => set({ remoteConfig: config }),
      setConnectionStatus: (status) => set({ connectionStatus: status }),
      setAppearanceMode: (mode) => set({ appearanceMode: mode }),
      setHideSensitiveInfo: (hide) => set({ hideSensitiveInfo: hide }),
      setQuotaDisplayMode: (mode) => set({ quotaDisplayMode: mode }),
      setQuotaDisplayStyle: (style) => set({ quotaDisplayStyle: style }),
      setTotalUsageMode: (mode) => set({ totalUsageMode: mode }),
      setModelAggregationMode: (mode) => set({ modelAggregationMode: mode }),
      setAggregateAccountsByProvider: (enabled) => set({ aggregateAccountsByProvider: enabled }),
      setSortProvidersBy: (sort) => set({ sortProvidersBy: sort }),
      setSortAccountsBy: (sort) => set({ sortAccountsBy: sort }),
      setSortModelsBy: (sort) => set({ sortModelsBy: sort }),
      setShowMenuBarIcon: (show) => set({ showMenuBarIcon: show }),
      setShowQuotaInMenuBar: (show) => set({ showQuotaInMenuBar: show }),
      setMenuBarColorMode: (mode) => set({ menuBarColorMode: mode }),
      setRefreshCadence: (cadence) => set({ refreshCadence: cadence }),
      setNotificationsEnabled: (enabled) => set({ notificationsEnabled: enabled }),
      setNotifyOnQuotaLow: (enabled) => set({ notifyOnQuotaLow: enabled }),
      setNotifyOnCooling: (enabled) => set({ notifyOnCooling: enabled }),
      setNotifyOnProxyCrash: (enabled) => set({ notifyOnProxyCrash: enabled }),
      setNotifyOnUpgradeAvailable: (enabled) =>
        set({ notifyOnUpgradeAvailable: enabled }),
      setQuotaAlertThreshold: (threshold) =>
        set({ quotaAlertThreshold: threshold }),
      setAutoStartProxy: (enabled) => set({ autoStartProxy: enabled }),
      setAutoStartTunnel: (enabled) => set({ autoStartTunnel: enabled }),
      setAllowNetworkAccess: (enabled) => set({ allowNetworkAccess: enabled }),
    }),
    {
      name: "quounter-settings",
      partialize: (state) => ({
        // Persist only these fields
        operatingMode: state.operatingMode,
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        remoteConfig: state.remoteConfig,
        appearanceMode: state.appearanceMode,
        hideSensitiveInfo: state.hideSensitiveInfo,
        quotaDisplayMode: state.quotaDisplayMode,
        quotaDisplayStyle: state.quotaDisplayStyle,
        totalUsageMode: state.totalUsageMode,
        modelAggregationMode: state.modelAggregationMode,
        aggregateAccountsByProvider: state.aggregateAccountsByProvider,
        sortProvidersBy: state.sortProvidersBy,
        sortAccountsBy: state.sortAccountsBy,
        sortModelsBy: state.sortModelsBy,
        showMenuBarIcon: state.showMenuBarIcon,
        showQuotaInMenuBar: state.showQuotaInMenuBar,
        menuBarColorMode: state.menuBarColorMode,
        refreshCadence: state.refreshCadence,
        notificationsEnabled: state.notificationsEnabled,
        notifyOnQuotaLow: state.notifyOnQuotaLow,
        notifyOnCooling: state.notifyOnCooling,
        notifyOnProxyCrash: state.notifyOnProxyCrash,
        notifyOnUpgradeAvailable: state.notifyOnUpgradeAvailable,
        quotaAlertThreshold: state.quotaAlertThreshold,
        autoStartProxy: state.autoStartProxy,
        autoStartTunnel: state.autoStartTunnel,
        allowNetworkAccess: state.allowNetworkAccess,
      }),
    }
  )
);

// MARK: - Helper Functions

/**
 * Check if page should be visible in current mode
 */
export function isPageVisible(
  page: string,
  mode: OperatingMode,
  loggingEnabled = true
): boolean {
  const visiblePages: Record<OperatingMode, string[]> = {
    monitor: ["dashboard", "quota", "providers", "settings", "about"],
    localProxy: [
      "dashboard",
      "quota",
      "providers",
      "fallback",
      "agents",
      "apiKeys",
      "logs",
      "settings",
      "about",
    ],
    remoteProxy: [
      "dashboard",
      "quota",
      "providers",
      "apiKeys",
      "settings",
      "about",
    ],
  };

  let pages = visiblePages[mode];
  if (!loggingEnabled) {
    pages = pages.filter((p) => p !== "logs");
  }
  return pages.includes(page);
}

/**
 * Mask sensitive string (email or account name)
 */
export function maskSensitive(value: string): string {
  if (value.includes("@")) {
    const [local, domain] = value.split("@");
    const maskedLocal = "*".repeat(Math.min(local.length, 8));
    const domainParts = domain.split(".");
    if (domainParts.length >= 2) {
      const maskedDomain = "*".repeat(Math.min(domainParts[0].length, 5));
      return `${maskedLocal}@${maskedDomain}.${domainParts.slice(1).join(".")}`;
    }
    return `${maskedLocal}@${"*".repeat(5)}`;
  }
  return "*".repeat(Math.min(value.length, 12));
}
