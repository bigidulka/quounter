import { useState, useEffect } from "react";
import { useAppStore } from "../lib/store";
import {
  Route,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Shuffle,
  Layers,
} from "lucide-react";
import { clsx } from "clsx";
import {
  getRoutingStrategy,
  setRoutingStrategy,
  getProxyConfig,
  setQuotaExceededSwitchProject,
  setQuotaExceededSwitchPreviewModel,
  setRequestRetry,
  setMaxRetryInterval,
} from "../lib/api";

export function StrategyScreen() {
  const { proxyStatus } = useAppStore();

  const [routingStrategy, setRoutingStrategyState] = useState("round-robin");
  const [switchProject, setSwitchProject] = useState(true);
  const [switchPreviewModel, setSwitchPreviewModel] = useState(true);
  const [requestRetryCount, setRequestRetryCount] = useState(3);
  const [maxRetryIntervalSec, setMaxRetryIntervalSec] = useState(30);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);

  useEffect(() => {
    if (proxyStatus.running) {
      loadProxyConfig();
    }
  }, [proxyStatus.running]);

  const loadProxyConfig = async () => {
    setIsLoadingConfig(true);
    try {
      const [strategy, config] = await Promise.all([
        getRoutingStrategy(),
        getProxyConfig(),
      ]);
      setRoutingStrategyState(strategy);
      if (config) {
        setSwitchProject(config.quota_exceeded?.switch_project ?? true);
        setSwitchPreviewModel(config.quota_exceeded?.switch_preview_model ?? true);
        setRequestRetryCount(config.request_retry ?? 3);
        setMaxRetryIntervalSec(config.max_retry_interval ?? 30);
      }
    } catch (e) {
      console.error("Failed to load config:", e);
    } finally {
      setIsLoadingConfig(false);
    }
  };

  const handleRoutingChange = async (value: string) => {
    setRoutingStrategyState(value);
    try {
      await setRoutingStrategy(value);
    } catch (e) {
      console.error("Failed to set routing:", e);
    }
  };

  if (!proxyStatus.running) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center">
          <Route size={48} className="mx-auto text-neutral-600 mb-4" />
          <p className="text-neutral-400 mb-2">Proxy is not running</p>
          <p className="text-neutral-500 text-sm">
            Start the proxy to configure account routing and failover behavior
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Routing Strategy</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Configure how requests are distributed across accounts
          </p>
        </div>
        <button
          onClick={loadProxyConfig}
          disabled={isLoadingConfig}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
        >
          {isLoadingConfig ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
          Refresh
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-6">
        {/* Routing Strategy */}
        <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-800 flex items-center gap-3">
            <span className="text-neutral-400"><Shuffle size={20} /></span>
            <h2 className="font-medium">Account Selection</h2>
          </div>
          <div className="p-4">
            <p className="text-sm text-neutral-400 mb-4">
              Choose how requests are distributed across your connected accounts
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => handleRoutingChange("round-robin")}
                className={clsx(
                  "p-4 rounded-lg border-2 text-left transition-all",
                  routingStrategy === "round-robin"
                    ? "border-blue-500 bg-blue-500/10"
                    : "border-neutral-700 hover:border-neutral-600 bg-neutral-800/50"
                )}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Shuffle size={18} className={routingStrategy === "round-robin" ? "text-blue-400" : "text-neutral-400"} />
                  <span className="font-medium">Round Robin</span>
                </div>
                <p className="text-xs text-neutral-500">
                  Distribute requests evenly across all accounts
                </p>
              </button>
              <button
                onClick={() => handleRoutingChange("fill-first")}
                className={clsx(
                  "p-4 rounded-lg border-2 text-left transition-all",
                  routingStrategy === "fill-first"
                    ? "border-blue-500 bg-blue-500/10"
                    : "border-neutral-700 hover:border-neutral-600 bg-neutral-800/50"
                )}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Layers size={18} className={routingStrategy === "fill-first" ? "text-blue-400" : "text-neutral-400"} />
                  <span className="font-medium">Fill First</span>
                </div>
                <p className="text-xs text-neutral-500">
                  Use one account until exhausted, then switch
                </p>
              </button>
            </div>
          </div>
        </div>

        {/* Quota Exceeded Behavior */}
        <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-800 flex items-center gap-3">
            <span className="text-neutral-400"><AlertTriangle size={20} /></span>
            <h2 className="font-medium">Quota Exceeded Behavior</h2>
          </div>
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <p className="text-sm font-medium">Auto Switch Account</p>
                <p className="text-xs text-neutral-500">
                  Automatically switch to another account when quota is exceeded
                </p>
              </div>
              <Toggle
                checked={switchProject}
                onChange={async (v) => {
                  setSwitchProject(v);
                  await setQuotaExceededSwitchProject(v);
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <p className="text-sm font-medium">Auto Switch Preview Model</p>
                <p className="text-xs text-neutral-500">
                  Switch to preview model when main model quota is exceeded
                </p>
              </div>
              <Toggle
                checked={switchPreviewModel}
                onChange={async (v) => {
                  setSwitchPreviewModel(v);
                  await setQuotaExceededSwitchPreviewModel(v);
                }}
              />
            </div>
          </div>
        </div>

        {/* Retry Configuration */}
        <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-800 flex items-center gap-3">
            <span className="text-neutral-400"><RefreshCw size={20} /></span>
            <h2 className="font-medium">Retry Configuration</h2>
          </div>
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <p className="text-sm font-medium">Max Retries</p>
                <p className="text-xs text-neutral-500">
                  Maximum number of retry attempts on failure
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    const v = Math.max(0, requestRetryCount - 1);
                    setRequestRetryCount(v);
                    await setRequestRetry(v);
                  }}
                  className="w-8 h-8 bg-neutral-800 hover:bg-neutral-700 rounded-lg flex items-center justify-center"
                >
                  -
                </button>
                <span className="w-8 text-center font-mono">{requestRetryCount}</span>
                <button
                  onClick={async () => {
                    const v = Math.min(10, requestRetryCount + 1);
                    setRequestRetryCount(v);
                    await setRequestRetry(v);
                  }}
                  className="w-8 h-8 bg-neutral-800 hover:bg-neutral-700 rounded-lg flex items-center justify-center"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <p className="text-sm font-medium">Max Retry Interval</p>
                <p className="text-xs text-neutral-500">
                  Maximum wait time between retries (seconds)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    const v = Math.max(5, maxRetryIntervalSec - 5);
                    setMaxRetryIntervalSec(v);
                    await setMaxRetryInterval(v);
                  }}
                  className="w-8 h-8 bg-neutral-800 hover:bg-neutral-700 rounded-lg flex items-center justify-center"
                >
                  -
                </button>
                <span className="w-12 text-center font-mono">{maxRetryIntervalSec}s</span>
                <button
                  onClick={async () => {
                    const v = Math.min(300, maxRetryIntervalSec + 5);
                    setMaxRetryIntervalSec(v);
                    await setMaxRetryInterval(v);
                  }}
                  className="w-8 h-8 bg-neutral-800 hover:bg-neutral-700 rounded-lg flex items-center justify-center"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      className={clsx(
        "w-11 h-6 rounded-full relative transition-colors flex-shrink-0",
        checked ? "bg-blue-600" : "bg-neutral-700",
        disabled && "opacity-50 cursor-not-allowed"
      )}
    >
      <div
        className={clsx(
          "absolute top-1 w-4 h-4 bg-white rounded-full transition-transform",
          checked ? "translate-x-6" : "translate-x-1"
        )}
      />
    </button>
  );
}
