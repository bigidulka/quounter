import { useState } from "react";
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
  ChevronUp,
  ChevronDown,
  Package,
  RefreshCw,
  ArrowUp,
  Check,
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
  { id: "providers", label: "Providers", icon: <Users size={18} /> },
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

  const [showProxyMenu, setShowProxyMenu] = useState(false);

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
        <div className="bg-neutral-800/50 rounded-lg overflow-hidden">
          <button
            onClick={() => setShowProxyMenu(!showProxyMenu)}
            className="w-full px-3 py-2 flex items-center justify-between hover:bg-neutral-800 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Package size={16} className="text-neutral-400" />
              <span className="text-sm font-medium">CLIProxy</span>
            </div>
            <div className="flex items-center gap-2">
              {!binaryInstalled ? (
                <span className="text-xs text-yellow-400">Not installed</span>
              ) : (
                <>
                  <div
                    className={clsx(
                      "w-2 h-2 rounded-full",
                      proxyStatus.running ? "bg-green-500" : "bg-neutral-500"
                    )}
                  />
                  <span className="text-xs text-neutral-400">
                    :{proxyStatus.port}
                  </span>
                </>
              )}
              {showProxyMenu ? (
                <ChevronUp size={14} className="text-neutral-500" />
              ) : (
                <ChevronDown size={14} className="text-neutral-500" />
              )}
            </div>
          </button>

          {showProxyMenu && (
            <div className="px-2 pb-2 space-y-1">
              {!binaryInstalled ? (
                <button
                  onClick={downloadBinaryAction}
                  disabled={isDownloading}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-blue-400 hover:bg-blue-500/10 rounded-lg transition-colors disabled:opacity-50"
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
                  <button
                    onClick={toggleProxyAction}
                    disabled={isProxyBusy}
                    className={clsx(
                      "w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors disabled:opacity-50",
                      proxyStatus.running
                        ? "text-red-400 hover:bg-red-500/10"
                        : "text-green-400 hover:bg-green-500/10"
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
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-orange-400 hover:bg-orange-500/10 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {isRestarting ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <RotateCw size={14} />
                      )}
                      {isRestarting ? "Restarting..." : "Restart"}
                    </button>
                  )}

                  <div className="border-t border-neutral-700 my-1" />

                  {binaryVersion?.updateAvailable ? (
                    <div className="px-3 py-2">
                      <div className="flex items-center gap-2 mb-2">
                        <ArrowUp size={14} className="text-green-400" />
                        <span className="text-xs font-medium text-green-400">Update Available</span>
                      </div>
                      <div className="text-xs space-y-1 mb-2">
                        <div className="flex items-center justify-between">
                          <span className="text-neutral-500">Current:</span>
                          <span className="font-mono text-neutral-400">{binaryVersion.currentVersion || "unknown"}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-neutral-500">Latest:</span>
                          <span className="font-mono text-green-400">{binaryVersion.latestVersion || "unknown"}</span>
                        </div>
                      </div>
                      <button
                        onClick={updateBinaryAction}
                        disabled={isUpdatingBinary}
                        className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-sm text-white bg-green-600 hover:bg-green-500 rounded-lg transition-colors disabled:opacity-50"
                      >
                        {isUpdatingBinary ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Download size={14} />
                        )}
                        {isUpdatingBinary ? "Updating..." : "Update Now"}
                      </button>
                    </div>
                  ) : binaryVersion ? (
                    <div className="px-3 py-2">
                      <div className="flex items-center gap-2 text-xs text-neutral-500">
                        <Check size={12} className="text-green-500" />
                        <span>Up to date</span>
                        <span className="font-mono ml-auto">{binaryVersion.currentVersion || "unknown"}</span>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={checkBinaryUpdateAction}
                      disabled={isCheckingUpdate}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-neutral-400 hover:bg-neutral-700/50 rounded-lg transition-colors disabled:opacity-50"
                    >
                      {isCheckingUpdate ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <RefreshCw size={14} />
                      )}
                      {isCheckingUpdate ? "Checking..." : "Check for Updates"}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
