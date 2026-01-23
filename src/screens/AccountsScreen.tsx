import { useEffect, useState, useMemo, useCallback } from "react";
import { useAppStore } from "../lib/store";
import { useAuthFileManager, ManagedAuthFile, syncWithProxyState } from "../lib/authFileManager";
import { useSettingsStore, maskSensitive } from "../lib/settingsStore";
import { clsx } from "clsx";
import { Trash2, RefreshCw, Loader2, Plus, X, Copy, Check, RotateCcw, ToggleLeft, ToggleRight } from "lucide-react";
import { authenticate, authenticateKiro, Provider, getAllProviders, AuthProviderType, KiroAuthMethod, startOAuth, getOAuthStatus, submitOAuthCallback, OAuthProviderType } from "../lib/api";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ProviderIcon, getProviderDisplayName, getProviderColor } from "../components/ProviderIcon";
import { 
  CLI_AUTH_PROVIDERS, 
  OAUTH_PROVIDERS, 
  AUTH_PROVIDER_MAPPING,
  KIRO_AUTH_METHODS,
  PROVIDER_IDS,
  isProviderMatch
} from "../lib/providers";

const cliAuthProviders = CLI_AUTH_PROVIDERS;

const PROVIDER_TO_OAUTH: Record<string, OAuthProviderType> = OAUTH_PROVIDERS as any;

const PROVIDER_TO_AUTH: Record<string, AuthProviderType> = AUTH_PROVIDER_MAPPING as any;

function ManagedAccountCard({ 
  file, 
  onDelete,
  onToggle,
  onReauthenticate, 
  hideSensitiveInfo,
  proxyRunning,
  isToggling
}: { 
  file: ManagedAuthFile;
  onDelete: (fileId: string) => void;
  onToggle: (fileId: string) => void;
  onReauthenticate?: (providerId: string) => void;
  hideSensitiveInfo: boolean;
  proxyRunning: boolean;
  isToggling: boolean;
}) {
  const color = getProviderColor(file.provider);

  const getDisplayName = (): string => {
    const name = file.email || file.account || file.name;
    return hideSensitiveInfo ? maskSensitive(name) : name;
  };

  const needsReauth = (): boolean => {
    return file.status === "error" && Boolean(
      file.statusMessage?.toLowerCase().includes("403") ||
      file.statusMessage?.toLowerCase().includes("unauthorized") ||
      file.statusMessage?.toLowerCase().includes("auth") ||
      file.statusMessage?.toLowerCase().includes("expired")
    );
  };

  const statusColor = file.isEnabled
    ? file.isQuotaOut
      ? "bg-yellow-500/20 text-yellow-400"
      : file.status === "active" || file.status === "ready"
      ? "bg-green-500/20 text-green-400"
      : file.status === "cooling"
      ? "bg-orange-500/20 text-orange-400"
      : file.status === "error"
      ? "bg-red-500/20 text-red-400"
      : "bg-neutral-500/20 text-neutral-400"
    : "bg-neutral-500/20 text-neutral-400";

  const statusText = file.isEnabled 
    ? file.isQuotaOut 
      ? "quota out" 
      : file.status 
    : "disabled";

  return (
    <div
      className={clsx(
        "bg-neutral-900 rounded-xl border border-neutral-800 px-4 py-3 flex items-center justify-between hover:bg-neutral-800/50 transition-colors",
        !file.isEnabled && "opacity-60"
      )}
      style={{ borderLeftColor: color, borderLeftWidth: 3 }}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-lg flex items-center justify-center"
          style={{ backgroundColor: `${color}20` }}
        >
          <ProviderIcon provider={file.provider} size={24} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">
            {getDisplayName()}
          </p>
          <p className="text-xs text-neutral-500">
            {getProviderDisplayName(file.provider)}
            {file.statusMessage && ` • ${file.statusMessage}`}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <span className={clsx("px-2 py-1 rounded text-xs", statusColor)}>
          {statusText}
        </span>
        {needsReauth() && onReauthenticate && (
          <button
            onClick={() => onReauthenticate(file.provider)}
            className="p-1.5 text-yellow-500 hover:text-yellow-400 hover:bg-yellow-500/10 rounded transition-colors"
            title="Re-authenticate"
          >
            <RotateCcw size={14} />
          </button>
        )}
        <button
          onClick={() => onToggle(file.id)}
          disabled={isToggling}
          className={clsx(
            "p-1.5 rounded transition-colors",
            isToggling && "opacity-50 cursor-wait",
            !file.isEnabled
              ? "text-neutral-500 hover:text-green-400 hover:bg-green-500/10"
              : "text-green-500 hover:text-orange-400 hover:bg-orange-500/10"
          )}
          title={file.isEnabled ? "Disable account" : "Enable account"}
        >
          {isToggling ? (
            <Loader2 size={18} className="animate-spin" />
          ) : file.isEnabled ? (
            <ToggleRight size={18} />
          ) : (
            <ToggleLeft size={18} />
          )}
        </button>
        <button
          onClick={() => onDelete(file.id)}
          disabled={!proxyRunning}
          className="p-1.5 text-neutral-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          title={proxyRunning ? "Delete account" : "Start proxy to delete"}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}

export function AccountsScreen() {
  const { proxyStatus, authFiles, refreshAuthFiles, isLoading } = useAppStore();
  const authFileManager = useAuthFileManager();
  const { hideSensitiveInfo } = useSettingsStore();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [oauthInProgress, setOauthInProgress] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [selectedProviderForAuth, setSelectedProviderForAuth] = useState<string | null>(null);
  const [kiroAuthMethod, setKiroAuthMethod] = useState<KiroAuthMethod>(KIRO_AUTH_METHODS[0].id);
  const [deviceCode, setDeviceCode] = useState<string | null>(null);
  const [verificationUrl, setVerificationUrl] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [, setOauthState] = useState<string | null>(null);
  const [callbackUrl, setCallbackUrl] = useState("");

  useEffect(() => {
    authFileManager.scanFiles();
    getAllProviders().then(setProviders).catch(console.error);
  }, []);

  useEffect(() => {
    if (proxyStatus.running) {
      refreshAuthFiles();
    }
  }, [proxyStatus.running, refreshAuthFiles]);

  useEffect(() => {
    if (proxyStatus.running && authFiles.length > 0) {
      syncWithProxyState(authFiles.map(f => ({
        id: f.id,
        name: f.name,
        provider: f.provider,
        status: f.status,
        status_message: f.status_message,
        disabled: f.disabled,
        email: f.email,
        account: f.account,
      })));
    }
  }, [proxyStatus.running, authFiles]);

  const displayFiles = useMemo(() => {
    return authFileManager.getAllFiles();
  }, [authFileManager.files, authFileManager.lastScanTime]);

  const pollForNewAuthFiles = useCallback((provider: string) => {
    const startCount = displayFiles.filter(f => isProviderMatch(f.provider, provider)).length;
    let attempts = 0;
    const maxAttempts = 150;

    const interval = setInterval(async () => {
      attempts++;
      await authFileManager.scanFiles();
      if (proxyStatus.running) {
        await refreshAuthFiles();
      }
      
      const currentCount = authFileManager.getAllFiles().filter(f => isProviderMatch(f.provider, provider)).length;
      
      if (currentCount > startCount) {
        clearInterval(interval);
        setOauthInProgress(null);
        setDeviceCode(null);
        setVerificationUrl(null);
      } else if (attempts >= maxAttempts) {
        clearInterval(interval);
        setOauthError("Authentication timeout");
        setOauthInProgress(null);
      }
    }, 2000);
  }, [displayFiles, authFileManager, proxyStatus.running, refreshAuthFiles]);

  const handleSelectProvider = (providerId: string) => {
    if (providerId === PROVIDER_IDS.KIRO) {
      setSelectedProviderForAuth(providerId);
    } else if (providerId === PROVIDER_IDS.COPILOT) {
      handleStartCopilotAuth();
    } else if (PROVIDER_TO_OAUTH[providerId]) {
      handleOAuthFlow(providerId);
    } else if (PROVIDER_TO_AUTH[providerId]) {
      handleAuth(providerId);
    }
  };

  const handleOAuthFlow = async (providerId: string) => {
    const oauthProvider = PROVIDER_TO_OAUTH[providerId];
    if (!oauthProvider) {
      setOauthError(`No OAuth provider for: ${providerId}`);
      return;
    }

    setOauthInProgress(providerId);
    setOauthError(null);
    setDeviceCode(null);
    setVerificationUrl(null);
    setSelectedProviderForAuth(null);
    setOauthUrl(null);
    setOauthState(null);
    setCallbackUrl("");

    try {
      const result = await startOAuth(oauthProvider);
      if (result.url) {
        setOauthUrl(result.url);
        setOauthState(result.state || null);
        await openUrl(result.url);
        pollOAuthStatus(result.state || "", providerId);
      } else {
        setOauthError("Failed to get OAuth URL");
        setOauthInProgress(null);
      }
    } catch (e) {
      setOauthError(String(e));
      setOauthInProgress(null);
    }
  };

  const pollOAuthStatus = (state: string, _providerId: string) => {
    if (!state) return;
    
    let attempts = 0;
    const maxAttempts = 90;

    const interval = setInterval(async () => {
      attempts++;
      
      try {
        const status = await getOAuthStatus(state);
        if (status.status === "ok") {
          clearInterval(interval);
          setOauthInProgress(null);
          setOauthUrl(null);
          setOauthState(null);
          await authFileManager.scanFiles();
          await refreshAuthFiles();
        } else if (status.status === "error") {
          clearInterval(interval);
          setOauthError(status.error || "Authentication failed");
          setOauthInProgress(null);
        } else if (attempts >= maxAttempts) {
          clearInterval(interval);
          setOauthError("Authentication timeout");
          setOauthInProgress(null);
        }
      } catch (e) {
        console.error("Error polling OAuth status:", e);
      }
    }, 2000);
  };

  const handleSubmitCallback = async () => {
    if (!callbackUrl || !oauthInProgress) return;
    
    const oauthProvider = PROVIDER_TO_OAUTH[oauthInProgress];
    if (!oauthProvider) return;

    try {
      const result = await submitOAuthCallback(oauthProvider, callbackUrl);
      if (result.status === "ok") {
        setOauthInProgress(null);
        setOauthUrl(null);
        setOauthState(null);
        setCallbackUrl("");
        await authFileManager.scanFiles();
        await refreshAuthFiles();
      } else {
        setOauthError(result.error || "Failed to submit callback");
      }
    } catch (e) {
      setOauthError(String(e));
    }
  };

  const handleAuth = async (providerId: string) => {
    const authProvider = PROVIDER_TO_AUTH[providerId];
    if (!authProvider) {
      setOauthError(`No auth provider for: ${providerId}`);
      return;
    }

    setOauthInProgress(providerId);
    setOauthError(null);
    setDeviceCode(null);
    setVerificationUrl(null);
    setSelectedProviderForAuth(null);

    try {
      const result = await authenticate(authProvider);
      if (result.success) {
        if (result.completed) {
          setOauthInProgress(null);
          await authFileManager.scanFiles();
          await refreshAuthFiles();
        } else {
          if (result.deviceCode) {
            setDeviceCode(result.deviceCode);
          }
          if (result.verificationUrl) {
            setVerificationUrl(result.verificationUrl);
            await openUrl(result.verificationUrl);
          }
          pollForNewAuthFiles(providerId);
        }
      } else {
        setOauthError(result.message);
        setOauthInProgress(null);
      }
    } catch (e) {
      setOauthError(String(e));
      setOauthInProgress(null);
    }
  };

  const handleAddAccount = async (providerId: string) => {
    handleAuth(providerId);
  };

  const handleStartGeminiAuth = () => {
    handleAuth(PROVIDER_IDS.GEMINI_CLI);
    setSelectedProviderForAuth(null);
  };

  const handleStartKiroAuth = async () => {
    setOauthInProgress(PROVIDER_IDS.KIRO);
    setOauthError(null);
    setDeviceCode(null);
    setVerificationUrl(null);
    setSelectedProviderForAuth(null);

    try {
      const result = await authenticateKiro(kiroAuthMethod);
      if (result.success) {
        if (result.completed) {
          setOauthInProgress(null);
          await authFileManager.scanFiles();
          await refreshAuthFiles();
        } else {
          if (result.deviceCode) {
            setDeviceCode(result.deviceCode);
          }
          if (result.verificationUrl) {
            setVerificationUrl(result.verificationUrl);
          }
          pollForNewAuthFiles(PROVIDER_IDS.KIRO);
        }
      } else {
        setOauthError(result.message);
        setOauthInProgress(null);
      }
    } catch (e) {
      setOauthError(String(e));
      setOauthInProgress(null);
    }
  };

  const handleStartCopilotAuth = async () => {
    setOauthInProgress(PROVIDER_IDS.COPILOT);
    setOauthError(null);
    setDeviceCode(null);
    setVerificationUrl(null);
    setSelectedProviderForAuth(null);

    try {
      const result = await authenticate(PROVIDER_IDS.COPILOT_SHORT as AuthProviderType);
      if (result.success) {
        if (result.completed) {
          setOauthInProgress(null);
          await authFileManager.scanFiles();
          await refreshAuthFiles();
        } else {
          if (result.deviceCode) {
            setDeviceCode(result.deviceCode);
          }
          if (result.verificationUrl) {
            setVerificationUrl(result.verificationUrl);
          }
          pollForNewAuthFiles(PROVIDER_IDS.COPILOT);
        }
      } else {
        setOauthError(result.message);
        setOauthInProgress(null);
      }
    } catch (e) {
      setOauthError(String(e));
      setOauthInProgress(null);
    }
  };

  const cancelOAuth = () => {
    setOauthInProgress(null);
    setOauthError(null);
    setSelectedProviderForAuth(null);
    setDeviceCode(null);
    setVerificationUrl(null);
    setCopiedCode(false);
    setOauthUrl(null);
    setOauthState(null);
    setCallbackUrl("");
  };

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const copyDeviceCode = async () => {
    if (deviceCode) {
      await copyToClipboard(deviceCode);
    }
  };

  const handleDelete = async (fileId: string) => {
    const file = authFileManager.getFileById(fileId);
    if (!file) return;
    
    if (!proxyStatus.running) {
      alert("Start the proxy to delete accounts");
      return;
    }
    if (confirm(`Delete account "${file.name}"?`)) {
      const success = await authFileManager.deleteFile(fileId);
      if (success) {
        await refreshAuthFiles();
      }
    }
  };

  const handleToggle = async (fileId: string) => {
    const result = await authFileManager.toggleFile(fileId);
    if (!result.success && result.error) {
      console.error("Failed to toggle:", result.error);
    }
    if (proxyStatus.running) {
      await refreshAuthFiles();
    }
  };

  const groupedByProvider = useMemo(() => {
    return displayFiles.reduce((acc, file) => {
      const provider = file.provider;
      if (!acc[provider]) {
        acc[provider] = [];
      }
      acc[provider].push(file);
      return acc;
    }, {} as Record<string, ManagedAuthFile[]>);
  }, [displayFiles]);

  const sortedProviders = Object.keys(groupedByProvider).sort((a, b) =>
    getProviderDisplayName(a).localeCompare(getProviderDisplayName(b))
  );

  useEffect(() => {
    if (sortedProviders.length > 0 && !selectedProvider) {
      setSelectedProvider(sortedProviders[0]);
    }
  }, [sortedProviders, selectedProvider]);

  const handleRefresh = async () => {
    await authFileManager.scanFiles();
    if (proxyStatus.running) {
      await refreshAuthFiles();
    }
  };

  const allAuthProviders = cliAuthProviders as readonly string[];
  const availableAuthProviders = providers.filter((p) => allAuthProviders.includes(p.id));

  const isRefreshing = isLoading || authFileManager.isLoading;

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Accounts</h1>
          <p className="text-xs text-neutral-500 mt-1">
            {proxyStatus.running 
              ? "Manage connected provider accounts" 
              : "Viewing local auth files • Start proxy to add or manage accounts"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAddModal(true)}
            disabled={!proxyStatus.running}
            className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            title={!proxyStatus.running ? "Start proxy to add accounts" : ""}
          >
            <Plus size={16} />
            Add Account
          </button>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
          >
            {isRefreshing ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <RefreshCw size={16} />
            )}
            Refresh
          </button>
        </div>
      </div>

      {sortedProviders.length > 1 && (
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {sortedProviders.map((provider) => {
            const isSelected = selectedProvider === provider;
            const count = groupedByProvider[provider]?.length ?? 0;

            return (
              <button
                key={provider}
                onClick={() => setSelectedProvider(provider)}
                className={clsx(
                  "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap",
                  isSelected
                    ? "bg-neutral-800 border border-neutral-600"
                    : "bg-neutral-900 border border-neutral-800 hover:border-neutral-700"
                )}
              >
                <ProviderIcon provider={provider} size={16} />
                <span>{getProviderDisplayName(provider)}</span>
                {count > 0 && (
                  <span
                    className={clsx(
                      "text-xs font-semibold px-1.5 py-0.5 rounded-full",
                      isSelected ? "bg-neutral-600" : "bg-neutral-800"
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {oauthError && !showAddModal && (
        <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400 text-sm flex items-center justify-between">
          <span>{oauthError}</span>
          <button onClick={() => setOauthError(null)} className="p-1 hover:bg-red-500/20 rounded">
            <X size={14} />
          </button>
        </div>
      )}

      {oauthInProgress && !showAddModal && (
        <div className="mb-4 p-4 bg-blue-500/20 border border-blue-500/50 rounded-lg">
          <div className="flex items-center gap-3">
            <Loader2 size={20} className="animate-spin text-blue-400" />
            <div className="flex-1">
              <p className="text-blue-400 font-medium">
                Waiting for {getProviderDisplayName(oauthInProgress)} authentication...
              </p>
              <p className="text-blue-300/70 text-sm">
                Complete the sign-in in your browser, then return here
              </p>
            </div>
            <button
              onClick={cancelOAuth}
              className="px-3 py-1 bg-neutral-700 hover:bg-neutral-600 rounded text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {sortedProviders.length === 0 ? (
          <div className="text-center py-12 bg-neutral-900 rounded-xl border border-neutral-800">
            <div className="w-16 h-16 mx-auto mb-4 bg-neutral-800 rounded-full flex items-center justify-center">
              <Plus size={32} className="text-neutral-500" />
            </div>
            <p className="text-neutral-400 mb-2">No accounts connected</p>
            <p className="text-neutral-500 text-sm mb-4">
              Connect your first provider account to get started
            </p>
            <button
              onClick={() => setShowAddModal(true)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium transition-colors"
            >
              Add Account
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {selectedProvider && groupedByProvider[selectedProvider] ? (
              groupedByProvider[selectedProvider].map((file) => (
                <ManagedAccountCard
                  key={file.id}
                  file={file}
                  onDelete={handleDelete}
                  onToggle={handleToggle}
                  onReauthenticate={(providerId: string) => handleAddAccount(providerId)}
                  hideSensitiveInfo={hideSensitiveInfo}
                  proxyRunning={proxyStatus.running}
                  isToggling={authFileManager.pendingToggles.has(file.id)}
                />
              ))
            ) : (
              sortedProviders.map((provider) =>
                groupedByProvider[provider].map((file) => (
                  <ManagedAccountCard
                    key={file.id}
                    file={file}
                    onDelete={handleDelete}
                    onToggle={handleToggle}
                    onReauthenticate={(providerId: string) => handleAddAccount(providerId)}
                    hideSensitiveInfo={hideSensitiveInfo}
                    proxyRunning={proxyStatus.running}
                    isToggling={authFileManager.pendingToggles.has(file.id)}
                  />
                ))
              )
            )}
          </div>
        )}
      </div>

      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-neutral-900 rounded-2xl border border-neutral-700 w-full max-w-lg max-h-[80vh] overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Add Provider Account</h2>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  cancelOAuth();
                }}
                className="p-1 hover:bg-neutral-800 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto max-h-[60vh]">
              {oauthError && (
                <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400 text-sm">
                  {oauthError}
                </div>
              )}

              {oauthInProgress && (
                <div className="mb-4 p-4 bg-blue-500/20 border border-blue-500/50 rounded-lg space-y-4">
                  <div className="flex items-center gap-3">
                    <Loader2 size={20} className="animate-spin text-blue-400" />
                    <div className="flex-1">
                      <p className="text-blue-400 font-medium">
                        Waiting for {getProviderDisplayName(oauthInProgress)} authentication...
                      </p>
                      <p className="text-blue-300/70 text-sm">
                        Complete the sign-in in your browser
                      </p>
                    </div>
                  </div>

                  {deviceCode && (
                    <div className="space-y-2">
                      <p className="text-xs text-neutral-400">Enter this code:</p>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 font-mono text-xl font-bold text-blue-300 bg-blue-500/20 px-4 py-3 rounded-lg text-center">
                          {deviceCode}
                        </div>
                        <button
                          onClick={copyDeviceCode}
                          className="p-3 hover:bg-blue-500/20 rounded-lg transition-colors"
                          title="Copy code"
                        >
                          {copiedCode ? (
                            <Check size={20} className="text-green-400" />
                          ) : (
                            <Copy size={20} className="text-blue-400" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {verificationUrl && (
                    <div className="space-y-2">
                      <p className="text-xs text-neutral-400">
                        {deviceCode ? "At this URL:" : "Open this URL:"}
                      </p>
                      <div className="flex items-center gap-2">
                        <a
                          href={verificationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 text-sm text-blue-400 hover:text-blue-300 underline px-4 py-2 bg-blue-500/10 rounded-lg truncate"
                        >
                          {verificationUrl}
                        </a>
                        <button
                          onClick={() => copyToClipboard(verificationUrl)}
                          className="p-2 hover:bg-blue-500/20 rounded-lg transition-colors"
                          title="Copy URL"
                        >
                          {copiedCode ? (
                            <Check size={18} className="text-green-400" />
                          ) : (
                            <Copy size={18} className="text-blue-400" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {oauthUrl && PROVIDER_TO_OAUTH[oauthInProgress] && (
                    <div className="space-y-3 border-t border-blue-500/30 pt-3">
                      <div className="space-y-2">
                        <p className="text-xs text-neutral-400">Auth URL:</p>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => oauthUrl && openUrl(oauthUrl)}
                            className="flex-1 text-sm text-blue-400 hover:text-blue-300 underline px-4 py-2 bg-blue-500/10 rounded-lg truncate text-left"
                          >
                            {oauthUrl.substring(0, 50)}...
                          </button>
                          <button
                            onClick={() => copyToClipboard(oauthUrl)}
                            className="p-2 hover:bg-blue-500/20 rounded-lg transition-colors"
                            title="Copy URL"
                          >
                            <Copy size={18} className="text-blue-400" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs text-neutral-400">
                          If automatic detection doesn't work, paste callback URL:
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={callbackUrl}
                            onChange={(e) => setCallbackUrl(e.target.value)}
                            placeholder="Paste callback URL..."
                            className="flex-1 px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                          />
                          <button
                            onClick={handleSubmitCallback}
                            disabled={!callbackUrl}
                            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
                          >
                            Submit
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedProviderForAuth === PROVIDER_IDS.GEMINI_CLI && !oauthInProgress && (
                <div className="mb-6 p-4 bg-neutral-800 rounded-xl border border-neutral-700">
                  <div className="flex items-center gap-3 mb-4">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${getProviderColor(PROVIDER_IDS.GEMINI_CLI)}20` }}
                    >
                      <ProviderIcon provider={PROVIDER_IDS.GEMINI_CLI} size={28} />
                    </div>
                    <div>
                      <h3 className="font-semibold">Gemini CLI</h3>
                      <p className="text-sm text-neutral-500">Sign in with Google</p>
                    </div>
                  </div>
                  <button
                    onClick={handleStartGeminiAuth}
                    className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 rounded-lg font-medium transition-colors"
                  >
                    Continue with Google
                  </button>
                </div>
              )}

              {selectedProviderForAuth === PROVIDER_IDS.KIRO && !oauthInProgress && (
                <div className="mb-6 p-4 bg-neutral-800 rounded-xl border border-neutral-700">
                  <div className="flex items-center gap-3 mb-4">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${getProviderColor(PROVIDER_IDS.KIRO)}20` }}
                    >
                      <ProviderIcon provider={PROVIDER_IDS.KIRO} size={28} />
                    </div>
                    <div>
                      <h3 className="font-semibold">Kiro</h3>
                      <p className="text-sm text-neutral-500">Authentication Method</p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <label className="block text-sm font-medium mb-1.5">
                        Auth Method
                      </label>
                      <select
                        value={kiroAuthMethod}
                        onChange={(e) => setKiroAuthMethod(e.target.value as KiroAuthMethod)}
                        className="w-full px-3 py-2 bg-neutral-900 border border-neutral-700 rounded-lg text-sm focus:outline-none focus:border-blue-500"
                      >
                        {KIRO_AUTH_METHODS.map((method) => (
                          <option key={method.id} value={method.id}>
                            {method.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={handleStartKiroAuth}
                      className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 rounded-lg font-medium transition-colors"
                    >
                      Continue
                    </button>
                  </div>
                </div>
              )}

              {selectedProviderForAuth === PROVIDER_IDS.COPILOT && !oauthInProgress && (
                <div className="mb-6 p-4 bg-neutral-800 rounded-xl border border-neutral-700">
                  <div className="flex items-center gap-3 mb-4">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${getProviderColor(PROVIDER_IDS.COPILOT)}20` }}
                    >
                      <ProviderIcon provider={PROVIDER_IDS.COPILOT} size={28} />
                    </div>
                    <div>
                      <h3 className="font-semibold">GitHub Copilot</h3>
                      <p className="text-sm text-neutral-500">Device Code Flow</p>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <p className="text-sm text-neutral-400">
                      This will open a browser window for GitHub authentication.
                      A device code will be displayed that you need to enter on GitHub.
                    </p>
                    <button
                      onClick={handleStartCopilotAuth}
                      className="w-full py-2.5 bg-green-600 hover:bg-green-500 rounded-lg font-medium transition-colors"
                    >
                      Continue with GitHub
                    </button>
                  </div>
                </div>
              )}

              {!selectedProviderForAuth && !oauthInProgress && (
                <div className="grid grid-cols-2 gap-3">
                  {availableAuthProviders.map((provider) => {
                    const existingCount = groupedByProvider[provider.id]?.length || 0;
                    const color = getProviderColor(provider.id);
                    
                    return (
                      <button
                        key={provider.id}
                        onClick={() => handleSelectProvider(provider.id)}
                        disabled={oauthInProgress !== null}
                        className={clsx(
                          "flex items-center gap-3 p-4 rounded-xl border transition-all text-left",
                          "bg-neutral-800/50 border-neutral-700 hover:border-neutral-500 hover:bg-neutral-800",
                          oauthInProgress === provider.id && "border-blue-500 bg-blue-500/10",
                          oauthInProgress !== null && oauthInProgress !== provider.id && "opacity-50 cursor-not-allowed"
                        )}
                      >
                        <div
                          className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
                          style={{ backgroundColor: `${color}20` }}
                        >
                          <ProviderIcon provider={provider.id} size={28} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium truncate">{getProviderDisplayName(provider.id)}</p>
                            {existingCount > 0 && (
                              <span
                                className="text-xs font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: `${color}20`, color }}
                              >
                                {existingCount}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-500">OAuth</p>
                        </div>
                        <Plus size={18} className="text-neutral-500 flex-shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-neutral-800 flex justify-between">
              {selectedProviderForAuth && !oauthInProgress ? (
                <button
                  onClick={() => setSelectedProviderForAuth(null)}
                  className="px-4 py-2 bg-neutral-700 hover:bg-neutral-600 rounded-lg text-sm font-medium transition-colors"
                >
                  Back
                </button>
              ) : (
                <div />
              )}
              <button
                onClick={() => {
                  setShowAddModal(false);
                  cancelOAuth();
                }}
                className="px-4 py-2 bg-neutral-700 hover:bg-neutral-600 rounded-lg text-sm font-medium transition-colors"
              >
                {oauthInProgress ? "Cancel" : "Close"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
