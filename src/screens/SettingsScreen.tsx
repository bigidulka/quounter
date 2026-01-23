import { useState, useEffect } from "react";
import { useAppStore } from "../lib/store";
import {
  useSettingsStore,
  OperatingModeConfig,
  type OperatingMode,
  type RemoteConnectionConfig,
} from "../lib/settingsStore";
import {
  Server,
  Globe,
  Copy,
  Check,
  Folder,
  RefreshCw,
  Loader2,
  Bell,
  Eye,
  Link,
  Trash2,
  Plus,
  Settings2,
  BarChart2,
  KeyRound,
  Save,
  Network,
  Monitor,
} from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { clsx } from "clsx";
import {
  getProxyConfig,
  setLoggingToFile,
  setRequestLog,
  setDebugMode,
  setProxyURL,
  deleteProxyURL,
  testUpstreamProxy,
  type TestConnectionResult,
} from "../lib/api";

export function SettingsScreen() {
  const { proxyStatus } = useAppStore();
  const settings = useSettingsStore();
  const [copiedManagementKey, setCopiedManagementKey] = useState(false);
  const [copiedProxyUrl, setCopiedProxyUrl] = useState(false);
  const [managementKey, setManagementKey] = useState<string | null>(null);

  const [editablePort, setEditablePort] = useState<string>(String(proxyStatus.port));
  const [isPortEditing, setIsPortEditing] = useState(false);
  const [isSavingPort, setIsSavingPort] = useState(false);
  const [isRegeneratingKey, setIsRegeneratingKey] = useState(false);

  const [loggingToFile, setLoggingToFileState] = useState(true);
  const [requestLogEnabled, setRequestLogEnabled] = useState(false);
  const [debugModeEnabled, setDebugModeEnabled] = useState(false);
  const [isLoadingConfig, setIsLoadingConfig] = useState(false);

  const [upstreamProxyUrl, setUpstreamProxyUrl] = useState("");
  const [isSavingProxyUrl, setIsSavingProxyUrl] = useState(false);
  const [isDeletingProxyUrl, setIsDeletingProxyUrl] = useState(false);
  const [isTestingUpstream, setIsTestingUpstream] = useState(false);
  const [upstreamTestResult, setUpstreamTestResult] = useState<TestConnectionResult | null>(null);

  useEffect(() => {
    loadManagementKey();
    if (proxyStatus.running) {
      loadProxyConfig();
    }
  }, [proxyStatus.running]);

  useEffect(() => {
    setEditablePort(String(proxyStatus.port));
  }, [proxyStatus.port]);

  const loadManagementKey = async () => {
    try {
      const key = await invoke<string>("get_management_key");
      setManagementKey(key);
    } catch (e) {
      console.error("Failed to load management key:", e);
    }
  };

  const loadProxyConfig = async () => {
    setIsLoadingConfig(true);
    try {
      const config = await getProxyConfig();
      if (config) {
        setLoggingToFileState(config.logging_to_file ?? true);
        setRequestLogEnabled(config.request_log ?? false);
        setDebugModeEnabled(config.debug ?? false);
        setUpstreamProxyUrl(config.proxy_url ?? "");
      }
    } catch (e) {
      console.error("Failed to load config:", e);
    } finally {
      setIsLoadingConfig(false);
    }
  };

  const handleSavePort = async () => {
    const port = parseInt(editablePort, 10);
    if (isNaN(port) || port < 1024 || port > 65535) {
      return;
    }
    
    setIsSavingPort(true);
    try {
      await invoke("set_proxy_port", { port });
      setIsPortEditing(false);
    } catch (e) {
      console.error("Failed to save port:", e);
    } finally {
      setIsSavingPort(false);
    }
  };

  const handleRegenerateKey = async () => {
    setIsRegeneratingKey(true);
    try {
      const newKey = await invoke<string>("regenerate_management_key");
      setManagementKey(newKey);
    } catch (e) {
      console.error("Failed to regenerate key:", e);
    } finally {
      setIsRegeneratingKey(false);
    }
  };

  const proxyUrl = `http://localhost:${proxyStatus.port}`;

  const copyToClipboard = async (text: string, type: "key" | "url") => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "key") {
        setCopiedManagementKey(true);
        setTimeout(() => setCopiedManagementKey(false), 2000);
      } else {
        setCopiedProxyUrl(true);
        setTimeout(() => setCopiedProxyUrl(false), 2000);
      }
} catch (e) {
      console.error("Failed to copy:", e);
    }
  };

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Configure proxy server and application preferences
          </p>
        </div>
        {proxyStatus.running && (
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
        )}
      </div>

      <div className="flex-1 overflow-y-auto space-y-4">
        {/* Operating Mode Section */}
        <OperatingModeSection />

        {/* Proxy Server Section */}
        <SettingsSection title="Local Proxy Server" icon={<Server size={20} />}>
          <SettingsRow label="Status" description="Current proxy server status">
            <div className="flex items-center gap-2">
              <span
                className={clsx(
                  "w-2 h-2 rounded-full",
                  proxyStatus.running ? "bg-green-500" : "bg-neutral-500"
                )}
              />
              <span
                className={clsx(
                  "text-sm",
                  proxyStatus.running ? "text-green-400" : "text-neutral-400"
                )}
              >
                {proxyStatus.running ? "Running" : "Stopped"}
              </span>
            </div>
          </SettingsRow>

          <SettingsRow label="Port" description="The port number for the proxy server (requires restart)">
            <div className="flex items-center gap-2">
              {isPortEditing ? (
                <>
                  <input
                    type="number"
                    value={editablePort}
                    onChange={(e) => setEditablePort(e.target.value)}
                    min={1024}
                    max={65535}
                    className="w-24 px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-500"
                  />
                  <button
                    onClick={handleSavePort}
                    disabled={isSavingPort}
                    className="p-2 bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50"
                    title="Save"
                  >
                    {isSavingPort ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Save size={16} />
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setIsPortEditing(false);
                      setEditablePort(String(proxyStatus.port));
                    }}
                    className="p-2 hover:bg-neutral-800 rounded-lg transition-colors text-neutral-400"
                    title="Cancel"
                  >
                    ✕
                  </button>
                </>
              ) : (
                <>
                  <code className="px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm font-mono">
                    {proxyStatus.port}
                  </code>
                  <button
                    onClick={() => setIsPortEditing(true)}
                    disabled={proxyStatus.running}
                    className="p-2 hover:bg-neutral-800 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={proxyStatus.running ? "Stop proxy to change port" : "Edit port"}
                  >
                    <Settings2 size={16} className="text-neutral-400" />
                  </button>
                </>
              )}
            </div>
          </SettingsRow>

          <SettingsRow label="Proxy URL" description="Use this URL in your AI coding agents">
            <div className="flex items-center gap-2">
              <code className="px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm font-mono">
                {proxyUrl}
              </code>
              <button
                onClick={() => copyToClipboard(proxyUrl, "url")}
                className="p-2 hover:bg-neutral-800 rounded-lg transition-colors"
                title="Copy to clipboard"
              >
                {copiedProxyUrl ? (
                  <Check size={16} className="text-green-400" />
                ) : (
                  <Copy size={16} className="text-neutral-400" />
                )}
              </button>
            </div>
          </SettingsRow>

          <SettingsRow label="Management Key" description="Required for authenticating with the management API">
            <div className="flex items-center gap-2">
              {managementKey ? (
                <>
                  <code className="px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm font-mono max-w-[200px] truncate">
                    {managementKey.substring(0, 12)}...
                  </code>
                  <button
                    onClick={() => copyToClipboard(managementKey, "key")}
                    className="p-2 hover:bg-neutral-800 rounded-lg transition-colors"
                    title="Copy to clipboard"
                  >
                    {copiedManagementKey ? (
                      <Check size={16} className="text-green-400" />
                    ) : (
                      <Copy size={16} className="text-neutral-400" />
                    )}
                  </button>
                  <button
                    onClick={handleRegenerateKey}
                    disabled={isRegeneratingKey || proxyStatus.running}
                    className="p-2 hover:bg-neutral-800 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={proxyStatus.running ? "Stop proxy to regenerate key" : "Regenerate key"}
                  >
                    {isRegeneratingKey ? (
                      <Loader2 size={16} className="animate-spin text-neutral-400" />
                    ) : (
                      <KeyRound size={16} className="text-neutral-400" />
                    )}
                  </button>
                </>
              ) : (
                <span className="text-sm text-neutral-500">
                  Loading...
                </span>
              )}
            </div>
          </SettingsRow>
        </SettingsSection>

        {/* Remote Proxy Section */}
        <RemoteProxySection />

        {/* Upstream Proxy Section */}
        <SettingsSection title="Upstream Proxy" icon={<Network size={20} />}>
          <SettingsRow
            label="Proxy URL"
            description="Route outgoing requests through another proxy (HTTP/HTTPS/SOCKS5)"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={upstreamProxyUrl}
                onChange={(e) => {
                  setUpstreamProxyUrl(e.target.value);
                  setUpstreamTestResult(null);
                }}
                placeholder="http://proxy:8080 or socks5://..."
                disabled={!proxyStatus.running}
                className={clsx(
                  "w-64 px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm font-mono focus:outline-none focus:border-blue-500",
                  !proxyStatus.running && "opacity-50 cursor-not-allowed"
                )}
              />
              <button
                onClick={async () => {
                  if (!upstreamProxyUrl.trim()) return;
                  setIsTestingUpstream(true);
                  setUpstreamTestResult(null);
                  try {
                    const result = await testUpstreamProxy(upstreamProxyUrl.trim());
                    setUpstreamTestResult(result);
                    if (result.success) {
                      setIsSavingProxyUrl(true);
                      await setProxyURL(upstreamProxyUrl.trim());
                      setIsSavingProxyUrl(false);
                    }
                  } catch (e) {
                    setUpstreamTestResult({
                      success: false,
                      message: String(e),
                    });
                  } finally {
                    setIsTestingUpstream(false);
                  }
                }}
                disabled={!proxyStatus.running || !upstreamProxyUrl.trim() || isTestingUpstream || isSavingProxyUrl}
                className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                title="Test and apply proxy"
              >
                {isTestingUpstream || isSavingProxyUrl ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Check size={16} />
                )}
                Apply
              </button>
              {upstreamProxyUrl && proxyStatus.running && (
                <button
                  onClick={async () => {
                    setIsDeletingProxyUrl(true);
                    setUpstreamTestResult(null);
                    try {
                      await deleteProxyURL();
                      setUpstreamProxyUrl("");
                    } catch (e) {
                      console.error("Failed to delete proxy URL:", e);
                    } finally {
                      setIsDeletingProxyUrl(false);
                    }
                  }}
                  disabled={isDeletingProxyUrl}
                  className="p-2 hover:bg-red-500/20 rounded-lg transition-colors text-red-400"
                  title="Remove"
                >
                  {isDeletingProxyUrl ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Trash2 size={16} />
                  )}
                </button>
              )}
            </div>
          </SettingsRow>
          {upstreamTestResult && (
            <div
              className={clsx(
                "p-3 rounded-lg text-sm flex items-center gap-2",
                upstreamTestResult.success
                  ? "bg-green-500/10 text-green-400 border border-green-500/30"
                  : "bg-red-500/10 text-red-400 border border-red-500/30"
              )}
            >
              {upstreamTestResult.success ? <Check size={16} /> : null}
              {upstreamTestResult.message}
              {upstreamTestResult.latencyMs && (
                <span className="text-neutral-500 ml-auto">
                  {upstreamTestResult.latencyMs}ms
                </span>
              )}
            </div>
          )}
          <p className={clsx(
            "text-xs mt-2",
            proxyStatus.running ? "text-neutral-500" : "text-yellow-500"
          )}>
            {proxyStatus.running
              ? "Click Apply to test the proxy connection before saving."
              : "Start the proxy to configure upstream proxy settings."}
          </p>
        </SettingsSection>

        {/* Logging Section */}
        <SettingsSection title="Logging" icon={<Folder size={20} />}>
          <SettingsRow label="Log to File" description="Save logs to disk for later review">
            <Toggle
              checked={loggingToFile}
              disabled={!proxyStatus.running}
              onChange={async (v) => {
                setLoggingToFileState(v);
                await setLoggingToFile(v);
              }}
            />
          </SettingsRow>

          <SettingsRow label="Request Log" description="Log individual requests for debugging">
            <Toggle
              checked={requestLogEnabled}
              disabled={!proxyStatus.running}
              onChange={async (v) => {
                setRequestLogEnabled(v);
                await setRequestLog(v);
              }}
            />
          </SettingsRow>

          <SettingsRow label="Debug Mode" description="Enable verbose logging for troubleshooting">
            <Toggle
              checked={debugModeEnabled}
              disabled={!proxyStatus.running}
              onChange={async (v) => {
                setDebugModeEnabled(v);
                await setDebugMode(v);
              }}
            />
          </SettingsRow>

          {!proxyStatus.running && (
            <p className="text-xs text-yellow-500 mt-2">
              Start the proxy to configure logging settings.
            </p>
          )}
        </SettingsSection>

        {/* Privacy Section */}
        <SettingsSection title="Privacy" icon={<Eye size={20} />}>
          <SettingsRow label="Hide Sensitive Info" description="Mask email addresses and account names">
            <Toggle
              checked={settings.hideSensitiveInfo}
              onChange={settings.setHideSensitiveInfo}
            />
          </SettingsRow>
        </SettingsSection>

        {/* System Settings Section */}
        <SystemSettingsSection />

        {/* Notifications Section */}
        <NotificationsSection />

      </div>
    </div>
  );
}

function OperatingModeSection() {
  const settings = useSettingsStore();
  const { proxyStatus } = useAppStore();
  
  const modes: OperatingMode[] = ["monitor", "localProxy", "remoteProxy"];
  
  const getIcon = (mode: OperatingMode) => {
    switch (mode) {
      case "monitor":
        return <BarChart2 size={16} />;
      case "localProxy":
        return <Server size={16} />;
      case "remoteProxy":
        return <Globe size={16} />;
    }
  };
  
  const getColorClass = (mode: OperatingMode, isSelected: boolean) => {
    if (!isSelected) return "border-neutral-700 hover:border-neutral-600";
    switch (OperatingModeConfig[mode].color) {
      case "green":
        return "border-green-500 bg-green-500/10";
      case "blue":
        return "border-blue-500 bg-blue-500/10";
      case "purple":
        return "border-purple-500 bg-purple-500/10";
      default:
        return "border-blue-500 bg-blue-500/10";
    }
  };
  
  const getIconColorClass = (mode: OperatingMode) => {
    switch (OperatingModeConfig[mode].color) {
      case "green":
        return "text-green-400";
      case "blue":
        return "text-blue-400";
      case "purple":
        return "text-purple-400";
      default:
        return "text-blue-400";
    }
  };

  const canChangeMode = !proxyStatus.running;

  return (
    <SettingsSection title="Operating Mode" icon={<Settings2 size={20} />}>
      <div className="space-y-2">
        {modes.map((mode) => {
          const config = OperatingModeConfig[mode];
          const isSelected = settings.operatingMode === mode;
          
          return (
            <button
              key={mode}
              onClick={() => canChangeMode && settings.setOperatingMode(mode)}
              disabled={!canChangeMode}
              className={clsx(
                "w-full p-3 rounded-lg border transition-all text-left",
                getColorClass(mode, isSelected),
                !canChangeMode && "opacity-50 cursor-not-allowed"
              )}
            >
              <div className="flex items-center gap-3">
                <div className={clsx(getIconColorClass(mode))}>
                  {getIcon(mode)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{config.displayName}</span>
                    {config.badge && (
                      <span className={clsx(
                        "px-1.5 py-0.5 text-xs rounded-full",
                        config.badge === "Default" 
                          ? "bg-green-500/20 text-green-400"
                          : "bg-yellow-500/20 text-yellow-400"
                      )}>
                        {config.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 mt-0.5">{config.description}</p>
                </div>
                <div className={clsx(
                  "w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0",
                  isSelected 
                    ? "border-current" 
                    : "border-neutral-600"
                )}>
                  {isSelected && (
                    <div className={clsx(
                      "w-2 h-2 rounded-full",
                      OperatingModeConfig[mode].color === "green" && "bg-green-400",
                      OperatingModeConfig[mode].color === "blue" && "bg-blue-400",
                      OperatingModeConfig[mode].color === "purple" && "bg-purple-400"
                    )} />
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      {!canChangeMode && (
        <p className="text-xs text-yellow-500 mt-2">
          Stop the proxy to change operating mode.
        </p>
      )}
    </SettingsSection>
  );
}

function RemoteProxySection() {
  const settings = useSettingsStore();
  const [showAddModal, setShowAddModal] = useState(false);
  const [endpointUrl, setEndpointUrl] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [managementKey, setManagementKey] = useState("");
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const handleAddRemote = () => {
    if (!endpointUrl.trim()) return;

    const config: RemoteConnectionConfig = {
      id: crypto.randomUUID(),
      endpointURL: endpointUrl.trim(),
      displayName: displayName.trim() || "Remote Server",
      verifySSL: true,
      timeoutSeconds: 30,
    };

    settings.setRemoteConfig(config);
    setShowAddModal(false);
    resetForm();
  };

  const handleTestConnection = async () => {
    if (!endpointUrl.trim()) return;
    
    setIsTesting(true);
    setTestResult(null);
    
    try {
      const response = await fetch(`${endpointUrl.trim()}/v0/management/config`, {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${managementKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(10000),
      });
      
      if (response.ok) {
        setTestResult({ success: true, message: "Connection successful!" });
      } else {
        setTestResult({ success: false, message: `Failed: ${response.status} ${response.statusText}` });
      }
    } catch (e) {
      setTestResult({ success: false, message: `Error: ${String(e)}` });
    } finally {
      setIsTesting(false);
    }
  };

  const handleRemoveRemote = () => {
    settings.setRemoteConfig(null);
    settings.setConnectionStatus("disconnected");
  };

  const resetForm = () => {
    setEndpointUrl("");
    setDisplayName("");
    setManagementKey("");
    setTestResult(null);
  };

  return (
    <SettingsSection title="Remote Proxy Server" icon={<Globe size={20} />}>
      {settings.remoteConfig ? (
        <div className="space-y-3">
          <div className="p-3 bg-neutral-800 rounded-lg border border-neutral-700">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
                  <Globe size={16} className="text-purple-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{settings.remoteConfig.displayName}</p>
                  <p className="text-xs text-neutral-500 font-mono truncate max-w-[200px]">
                    {settings.remoteConfig.endpointURL}
                  </p>
                </div>
              </div>
              <button
                onClick={handleRemoveRemote}
                className="p-2 hover:bg-neutral-700 rounded-lg transition-colors text-red-400"
                title="Remove"
              >
                <Trash2 size={16} />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span
                className={clsx(
                  "w-2 h-2 rounded-full",
                  settings.connectionStatus === "connected"
                    ? "bg-green-500"
                    : settings.connectionStatus === "connecting"
                    ? "bg-yellow-500 animate-pulse"
                    : "bg-neutral-500"
                )}
              />
              <span className="text-xs text-neutral-400">
                {settings.connectionStatus === "connected"
                  ? "Connected"
                  : settings.connectionStatus === "connecting"
                  ? "Connecting..."
                  : typeof settings.connectionStatus === "object"
                  ? settings.connectionStatus.error
                  : "Disconnected"}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="text-center py-4">
          <Globe size={28} className="mx-auto text-neutral-600 mb-2" />
          <p className="text-neutral-400 text-sm mb-3">
            Connect to a remote CLIProxyAPI server
          </p>
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-sm"
          >
            <Plus size={16} />
            Add Remote Server
          </button>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-neutral-900 border border-neutral-700 rounded-xl p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <Globe size={20} className="text-purple-400" />
              Add Remote Server
            </h3>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">
                  Endpoint URL <span className="text-red-400">*</span>
                </label>
                <input
                  type="url"
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder="https://your-server.com"
                  className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Remote Server"
                  className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">
                  Management Key
                </label>
                <input
                  type="password"
                  value={managementKey}
                  onChange={(e) => setManagementKey(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-purple-500"
                />
              </div>

              {testResult && (
                <div
                  className={clsx(
                    "p-3 rounded-lg text-sm",
                    testResult.success
                      ? "bg-green-500/10 text-green-400 border border-green-500/30"
                      : "bg-red-500/10 text-red-400 border border-red-500/30"
                  )}
                >
                  {testResult.message}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={handleTestConnection}
                  disabled={!endpointUrl.trim() || isTesting}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm disabled:opacity-50"
                >
                  {isTesting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Link size={16} />
                  )}
                  Test
                </button>
                <button
                  onClick={() => {
                    setShowAddModal(false);
                    resetForm();
                  }}
                  className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddRemote}
                  disabled={!endpointUrl.trim()}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-sm disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </SettingsSection>
  );
}

function NotificationsSection() {
  const settings = useSettingsStore();

  return (
    <SettingsSection title="Notifications" icon={<Bell size={20} />}>
      <SettingsRow label="Enable Notifications" description="Show desktop notifications">
        <Toggle
          checked={settings.notificationsEnabled}
          onChange={settings.setNotificationsEnabled}
        />
      </SettingsRow>

      {settings.notificationsEnabled && (
        <>
          <SettingsRow label="Low Quota Alert" description="Notify when quota falls below threshold">
            <Toggle
              checked={settings.notifyOnQuotaLow}
              onChange={settings.setNotifyOnQuotaLow}
            />
          </SettingsRow>

          <SettingsRow label="Cooling Period" description="Notify when account enters cooling period">
            <Toggle
              checked={settings.notifyOnCooling}
              onChange={settings.setNotifyOnCooling}
            />
          </SettingsRow>

          <SettingsRow label="Proxy Crash" description="Notify if proxy server crashes">
            <Toggle
              checked={settings.notifyOnProxyCrash}
              onChange={settings.setNotifyOnProxyCrash}
            />
          </SettingsRow>

          <SettingsRow label="Alert Threshold" description="Quota percentage to trigger low quota alert">
            <select
              value={settings.quotaAlertThreshold}
              onChange={(e) => settings.setQuotaAlertThreshold(Number(e.target.value))}
              className="px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-blue-500"
            >
              <option value={10}>10%</option>
              <option value={20}>20%</option>
              <option value={30}>30%</option>
              <option value={50}>50%</option>
            </select>
          </SettingsRow>
        </>
      )}
    </SettingsSection>
  );
}

function SystemSettingsSection() {
  const settings = useSettingsStore();
  const [isAutoStartEnabled, setIsAutoStartEnabled] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadAutoStartStatus();
  }, []);

  const loadAutoStartStatus = async () => {
    try {
      const { isEnabled } = await import("@tauri-apps/plugin-autostart");
      const enabled = await isEnabled();
      setIsAutoStartEnabled(enabled);
    } catch (e) {
      console.error("Failed to load autostart status:", e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleAutoStart = async (enabled: boolean) => {
    try {
      const { enable, disable } = await import("@tauri-apps/plugin-autostart");
      if (enabled) {
        await enable();
      } else {
        await disable();
      }
      setIsAutoStartEnabled(enabled);
    } catch (e) {
      console.error("Failed to toggle autostart:", e);
    }
  };

  return (
    <SettingsSection title="System" icon={<Monitor size={20} />}>
      <SettingsRow label="Launch at Login" description="Start Quounter automatically when you log in">
        <Toggle
          checked={isAutoStartEnabled}
          onChange={handleToggleAutoStart}
          disabled={isLoading}
        />
      </SettingsRow>

      <SettingsRow label="Auto-start CLIProxy" description="Automatically start the proxy server when Quounter launches">
        <Toggle
          checked={settings.autoStartProxy}
          onChange={settings.setAutoStartProxy}
        />
      </SettingsRow>
    </SettingsSection>
  );
}

function SettingsSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-neutral-800 flex items-center gap-2">
        <span className="text-neutral-400">{icon}</span>
        <h2 className="text-sm font-medium">{title}</h2>
      </div>
      <div className="p-3 space-y-3">{children}</div>
    </div>
  );
}

function SettingsRow({
  label,
  description,
  badge,
  children,
}: {
  label: string;
  description?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium">{label}</p>
          {badge}
        </div>
        {description && (
          <p className="text-xs text-neutral-500 mt-0.5">{description}</p>
        )}
      </div>
      <div className="flex-shrink-0">{children}</div>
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
        "w-11 h-6 rounded-full relative transition-colors",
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
