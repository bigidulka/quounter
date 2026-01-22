import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useAppStore } from "./lib/store";
import { useQuotaStore } from "./lib/quotaStore";
import { useSettingsStore, RefreshCadenceConfig } from "./lib/settingsStore";
import { Sidebar } from "./components/Sidebar";
import { DashboardScreen } from "./screens/DashboardScreen";
import { AccountsScreen } from "./screens/AccountsScreen";
import { ModelsScreen } from "./screens/ModelsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ApiKeysScreen } from "./screens/ApiKeysScreen";
import { LogsScreen } from "./screens/LogsScreen";
import { StrategyScreen } from "./screens/StrategyScreen";
import { VirtualModelsScreen } from "./screens/VirtualModelsScreen";
import { AgentsScreen } from "./screens/AgentsScreen";
import { QuotaScreen } from "./screens/QuotaScreen";
import { AboutScreen } from "./screens/PlaceholderScreens";
import { ProxyStatus } from "./lib/api";

function App() {
  const { currentPage, initialize, refreshStatus, startProxyAction } = useAppStore();
  const quotaStore = useQuotaStore();
  const settings = useSettingsStore();

  useEffect(() => {
    initialize().then(() => {
      const state = useAppStore.getState();
      if (settings.operatingMode === "localProxy" && 
          settings.autoStartProxy && 
          state.binaryInstalled && 
          !state.proxyStatus.running) {
        startProxyAction();
      }
    });
    quotaStore.initializeIfNeeded();

    const unlisten = listen<ProxyStatus>("proxy-status-changed", () => {
      refreshStatus();
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    const cadenceConfig = RefreshCadenceConfig[settings.refreshCadence];
    if (cadenceConfig.seconds === null) {
      quotaStore.stopBackgroundPolling();
    } else {
      quotaStore.startBackgroundPolling(cadenceConfig.seconds * 1000);
    }

    return () => {
      quotaStore.stopBackgroundPolling();
    };
  }, [settings.refreshCadence]);

  useEffect(() => {
    const interval = setInterval(() => {
      refreshStatus();
    }, 5000);

    return () => clearInterval(interval);
  }, [refreshStatus]);

  const renderScreen = () => {
    switch (currentPage) {
      case "dashboard":
        return <DashboardScreen />;
      case "quota":
        return <QuotaScreen />;
      case "accounts":
        return <AccountsScreen />;
      case "models":
        return <ModelsScreen />;
      case "strategy":
        return <StrategyScreen />;
      case "virtualModels":
        return <VirtualModelsScreen />;
      case "agents":
        return <AgentsScreen />;
      case "apiKeys":
        return <ApiKeysScreen />;
      case "logs":
        return <LogsScreen />;
      case "settings":
        return <SettingsScreen />;
      case "about":
        return <AboutScreen />;
      default:
        return <DashboardScreen />;
    }
  };

  return (
    <div className="flex h-screen bg-neutral-950 text-white">
      <Sidebar />
      {renderScreen()}
    </div>
  );
}

export default App;
