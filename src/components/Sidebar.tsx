import { clsx } from "clsx";
import {
  LayoutDashboard,
  BarChart3,
  Users,
  Layers,
  Route,
  Terminal,
  Key,
  FileText,
  Settings,
  Info,
  Play,
  Square,
  Loader2,
  RotateCw,
  Download,
  Package,
  RefreshCw,
  ArrowUp,
  Check,
  Box,
} from "lucide-react";
import { useAppStore, NavigationPage } from "../lib/store";

interface NavItem {
  id: NavigationPage;
  label: string;
  icon: React.ReactNode;
  proxyRequired?: boolean;
  badge?: string;
}

const navItems: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} /> },
  { id: "quota", label: "Quota", icon: <BarChart3 size={18} /> },
  { id: "accounts", label: "Accounts", icon: <Users size={18} /> },
  { id: "models", label: "Models", icon: <Box size={18} />, proxyRequired: true },
  { id: "strategy", label: "Strategy", icon: <Route size={18} />, proxyRequired: true },
  { id: "virtualModels", label: "Virtual Models", icon: <Layers size={18} />, proxyRequired: true, badge: "Beta" },
  { id: "agents", label: "CLI Agents", icon: <Terminal size={18} />, proxyRequired: true },
  { id: "apiKeys", label: "API Keys", icon: <Key size={18} />, proxyRequired: true },
  { id: "logs", label: "Logs", icon: <FileText size={18} />, proxyRequired: true },
  { id: "settings", label: "Settings", icon: <Settings size={18} /> },
  { id: "about", label: "About", icon: <Info size={18} /> },
];

export function Sidebar() {
  const {
    currentPage,
    setCurrentPage,
    proxyStatus,
    binaryInstalled,
    binaryVersion,
    isLoading,
    isDownloading,
    isRestarting,
    isCheckingUpdate,
    isUpdatingBinary,
    toggleProxyAction,
    restartProxyAction,
    downloadBinaryAction,
    checkBinaryUpdateAction,
    updateBinaryAction,
  } = useAppStore();

  const isProxyBusy = isLoading || isRestarting || isUpdatingBinary;

  return (
    <aside className="w-56 bg-neutral-900 border-r border-neutral-800 flex flex-col h-full">
      <div className="p-4 border-b border-neutral-800">
        <h1 className="text-xl font-bold text-white">Quounter</h1>
        <p className="text-xs text-neutral-500 mt-1">CLI Proxy Manager</p>
      </div>

      <nav className="flex-1 p-2 overflow-y-auto">
        {navItems.map((item) => {
          const disabled = item.proxyRequired && !proxyStatus.running;
          return (
            <button
              key={item.id}
              onClick={() => !disabled && setCurrentPage(item.id)}
              disabled={disabled}
              className={clsx(
                "w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
                currentPage === item.id
                  ? "bg-neutral-800 text-white"
                  : disabled
                  ? "text-neutral-600 cursor-not-allowed"
                  : "text-neutral-400 hover:text-white hover:bg-neutral-800/50"
              )}
            >
              {item.icon}
              <span className="flex-1 text-left">{item.label}</span>
              {item.badge && (
                <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-purple-500/20 text-purple-400">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-neutral-800">
        <div className="bg-neutral-800/50 rounded-lg p-3 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Package size={16} className="text-neutral-400" />
              <span className="text-sm font-medium">CLIProxy</span>
            </div>
            {!binaryInstalled ? (
              <span className="text-xs text-yellow-400">Not installed</span>
            ) : (
              <div className="flex items-center gap-1.5">
                <div
                  className={clsx(
                    "w-2 h-2 rounded-full",
                    proxyStatus.running ? "bg-green-500" : "bg-neutral-500"
                  )}
                />
                <span className="text-xs text-neutral-400">
                  :{proxyStatus.port}
                </span>
              </div>
            )}
          </div>

          {!binaryInstalled ? (
            <button
              onClick={downloadBinaryAction}
              disabled={isDownloading}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50"
            >
              {isDownloading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              {isDownloading ? "Downloading..." : "Install Binary"}
            </button>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleProxyAction}
                  disabled={isProxyBusy}
                  className={clsx(
                    "flex-1 flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors disabled:opacity-50",
                    proxyStatus.running
                      ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                      : "bg-green-500/20 text-green-400 hover:bg-green-500/30"
                  )}
                >
                  {isLoading ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : proxyStatus.running ? (
                    <Square size={14} />
                  ) : (
                    <Play size={14} />
                  )}
                  {isLoading ? "..." : proxyStatus.running ? "Stop" : "Start"}
                </button>

                {proxyStatus.running && (
                  <button
                    onClick={restartProxyAction}
                    disabled={isProxyBusy}
                    className="p-2 text-orange-400 bg-orange-500/20 hover:bg-orange-500/30 rounded-lg transition-colors disabled:opacity-50"
                    title="Restart proxy"
                  >
                    {isRestarting ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <RotateCw size={14} />
                    )}
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-neutral-700">
                {binaryVersion?.updateAvailable ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-neutral-500">
                        {binaryVersion.currentVersion} → <span className="text-green-400">{binaryVersion.latestVersion}</span>
                      </span>
                      <span className="flex items-center gap-1 text-green-400">
                        <ArrowUp size={10} />
                        Update
                      </span>
                    </div>
                    <button
                      onClick={updateBinaryAction}
                      disabled={isUpdatingBinary}
                      className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs text-white bg-green-600 hover:bg-green-500 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {isUpdatingBinary ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Download size={12} />
                      )}
                      {isUpdatingBinary ? "Updating..." : "Update Now"}
                    </button>
                  </div>
                ) : binaryVersion ? (
                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <div className="flex items-center gap-1">
                      <Check size={12} className="text-green-500" />
                      <span>Up to date</span>
                    </div>
                    <span className="font-mono">{binaryVersion.currentVersion}</span>
                  </div>
                ) : (
                  <button
                    onClick={checkBinaryUpdateAction}
                    disabled={isCheckingUpdate}
                    className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-700/50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {isCheckingUpdate ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <RefreshCw size={12} />
                    )}
                    {isCheckingUpdate ? "Checking..." : "Check for Updates"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
