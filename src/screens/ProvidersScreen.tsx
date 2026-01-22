import { useEffect, useState, useMemo } from "react";
import { useAppStore } from "../lib/store";
import { useAccountsStore } from "../lib/accountsStore";
import { useSettingsStore, maskSensitive } from "../lib/settingsStore";
import { clsx } from "clsx";
import { Trash2, RefreshCw, Loader2, Plus, X, ChevronDown, ChevronRight, Copy, Check, RotateCcw } from "lucide-react";
import { deleteAuthFile, authenticate, authenticateKiro, Provider, getAllProviders, AuthFile, AuthProviderType, KiroAuthMethod, startOAuth, getOAuthStatus, submitOAuthCallback, OAuthProviderType } from "../lib/api";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ProviderIcon, getProviderDisplayName, getProviderColor } from "../components/ProviderIcon";

const cliAuthProviders = ["gemini-cli", "claude", "codex", "qwen", "iflow", "antigravity", "kiro", "github-copilot"];

const PROVIDER_TO_OAUTH: Record<string, OAuthProviderType> = {
  "gemini-cli": "gemini-cli",
  "claude": "anthropic",
  "codex": "codex",
  "qwen": "qwen",
  "iflow": "iflow",
  "antigravity": "antigravity",
};

const PROVIDER_TO_AUTH: Record<string, AuthProviderType> = {
  "gemini-cli": "gemini",
  "claude": "claude",
  "codex": "codex",
  "qwen": "qwen",
  "iflow": "iflow",
  "antigravity": "antigravity",
  "github-copilot": "copilot",
  "kiro": "kiro",
};

const KIRO_AUTH_METHODS: { id: KiroAuthMethod; name: string }[] = [
  { id: "import", name: "Import from Kiro IDE" },
  { id: "google", name: "Google Login" },
  { id: "aws-auth-code", name: "AWS Auth Code" },
  { id: "aws-login", name: "AWS Login" },
];

interface ProviderGroupProps {
  provider: string;
  accounts: AuthFile[];
  onDelete: (name: string) => void;
  onReauthenticate?: (providerId: string, accountName: string) => void;
  hideSensitiveInfo: boolean;
}

function ProviderCountRing({ count, maxCount, color }: { count: number; maxCount: number; color: string }) {
  const radius = 5;
  const circumference = 2 * Math.PI * radius;
  const progress = maxCount > 0 ? Math.min(1, count / maxCount) : 0;
  const offset = circumference * (1 - progress);
  const displayCount = count > 99 ? "99+" : count.toString();

  return (
    <div className="relative w-[14px] h-[14px] flex items-center justify-center">
      <svg width="14" height="14" className="transform -rotate-90">
        <circle
          cx="7"
          cy="7"
          r={radius}
          fill="none"
          stroke="#374151"
          strokeWidth="2"
        />
        <circle
          cx="7"
          cy="7"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="absolute text-[9px] font-semibold text-neutral-200 leading-none">
        {displayCount}
      </span>
    </div>
  );
}

function ProviderDisclosureGroup({ provider, accounts, onDelete, onReauthenticate, hideSensitiveInfo }: ProviderGroupProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const color = getProviderColor(provider);

  const getDisplayName = (file: AuthFile): string => {
    const name = file.email || file.account || file.name;
    return hideSensitiveInfo ? maskSensitive(name) : name;
  };

  const needsReauth = (file: AuthFile): boolean => {
    return file.status === "error" && Boolean(
      file.status_message?.toLowerCase().includes("403") ||
      file.status_message?.toLowerCase().includes("unauthorized") ||
      file.status_message?.toLowerCase().includes("auth") ||
      file.status_message?.toLowerCase().includes("expired")
    );
  };

  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 overflow-hidden">
<button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-4 py-3 flex items-center gap-3 hover:bg-neutral-800/50 transition-colors"
        style={{ borderLeftColor: color, borderLeftWidth: 3 }}
      >
{isExpanded ? (
          <ChevronDown size={16} className="text-neutral-500 flex-shrink-0" />
        ) : (
          <ChevronRight size={16} className="text-neutral-500 flex-shrink-0" />
        )}
        
        <ProviderIcon provider={provider} size={20} />
        
        <span className="font-medium flex-1 text-left">
          {getProviderDisplayName(provider)}
        </span>
        
        <span className="text-xs text-neutral-500">
          {accounts.length} accounts
        </span>
      </button>

{isExpanded && (
        <div className="divide-y divide-neutral-800 border-t border-neutral-800">
          {accounts.map((file) => (
            <div
              key={file.id}
              className="px-4 py-3 flex items-center justify-between hover:bg-neutral-800/50 transition-colors"
            >
              <div className="flex items-center gap-3 pl-7">
                <div
                  className={clsx(
                    "w-2 h-2 rounded-full flex-shrink-0",
                    file.status === "ready" && !file.disabled && !file.unavailable
                      ? "bg-green-500"
                      : file.status === "cooling"
                      ? "bg-orange-500"
                      : file.status === "error"
                      ? "bg-red-500"
                      : "bg-neutral-500"
                  )}
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {getDisplayName(file)}
                  </p>
                  {file.status_message && (
                    <p className="text-xs text-neutral-500 truncate">{file.status_message}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <span
                  className={clsx(
                    "px-2 py-1 rounded text-xs",
                    file.status === "ready"
                      ? "bg-green-500/20 text-green-400"
                      : file.status === "cooling"
                      ? "bg-orange-500/20 text-orange-400"
                      : file.status === "error"
                      ? "bg-red-500/20 text-red-400"
                      : "bg-neutral-500/20 text-neutral-400"
                  )}
                >
                  {file.status}
                </span>
                {file.disabled && (
                  <span className="px-2 py-1 rounded text-xs bg-neutral-500/20 text-neutral-400">
                    disabled
                  </span>
                )}
                {needsReauth(file) && onReauthenticate && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onReauthenticate(provider, file.name);
                    }}
                    className="p-1.5 text-yellow-500 hover:text-yellow-400 hover:bg-yellow-500/10 rounded transition-colors"
                    title="Re-authenticate"
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(file.name);
                  }}
                  className="p-1.5 text-neutral-500 hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProvidersScreen() {
  const { proxyStatus, authFiles, refreshAuthFiles, isLoading } = useAppStore();
  const accountsStore = useAccountsStore();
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
    if (proxyStatus.running) {
      refreshAuthFiles();
    } else {
      accountsStore.loadAuthFiles();
    }
    getAllProviders().then(setProviders).catch(console.error);
  }, [proxyStatus.running, refreshAuthFiles]);

  const displayAuthFiles = useMemo(() => {
    if (proxyStatus.running && authFiles.length > 0) {
      return authFiles;
    }
    return accountsStore.localAuthFiles.map((f): AuthFile => ({
      id: f.id,
      name: f.name,
      provider: f.provider,
      status: f.status,
      disabled: f.disabled,
      unavailable: false,
      email: f.email,
      account: f.account,
      path: f.path,
    }));
  }, [proxyStatus.running, authFiles, accountsStore.localAuthFiles]);

  const pollForNewAuthFiles = (provider: string) => {
    const startCount = authFiles.filter(f => f.provider === provider || (provider === "github-copilot" && f.provider === "copilot")).length;
    let attempts = 0;
    const maxAttempts = 90;

    const interval = setInterval(async () => {
      attempts++;
      await refreshAuthFiles();
      
      const freshAuthFiles = useAppStore.getState().authFiles;
      const currentCount = freshAuthFiles.filter(f => f.provider === provider || (provider === "github-copilot" && f.provider === "copilot")).length;
      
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
  };

  const handleSelectProvider = (providerId: string) => {
    if (providerId === "kiro") {
      setSelectedProviderForAuth(providerId);
    } else if (providerId === "github-copilot") {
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
    handleAuth("gemini-cli");
    setSelectedProviderForAuth(null);
  };

  const handleStartKiroAuth = async () => {
    setOauthInProgress("kiro");
    setOauthError(null);
    setDeviceCode(null);
    setVerificationUrl(null);
    setSelectedProviderForAuth(null);

    try {
      const result = await authenticateKiro(kiroAuthMethod);
      if (result.success) {
        if (result.completed) {
          setOauthInProgress(null);
          await refreshAuthFiles();
        } else {
          if (result.deviceCode) {
            setDeviceCode(result.deviceCode);
          }
          if (result.verificationUrl) {
            setVerificationUrl(result.verificationUrl);
          }
          pollForNewAuthFiles("kiro");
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
    setOauthInProgress("github-copilot");
    setOauthError(null);
    setDeviceCode(null);
    setVerificationUrl(null);
    setSelectedProviderForAuth(null);

    try {
      const result = await authenticate("copilot");
      if (result.success) {
        if (result.completed) {
          setOauthInProgress(null);
          await refreshAuthFiles();
        } else {
          if (result.deviceCode) {
            setDeviceCode(result.deviceCode);
          }
          if (result.verificationUrl) {
            setVerificationUrl(result.verificationUrl);
          }
          pollForNewAuthFiles("github-copilot");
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

  const copyDeviceCode = async () => {
    if (deviceCode) {
      await navigator.clipboard.writeText(deviceCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleDelete = async (name: string) => {
    if (!proxyStatus.running) {
      alert("Start the proxy to delete accounts");
      return;
    }
    if (confirm(`Delete account "${name}"?`)) {
      try {
        await deleteAuthFile(name);
        await refreshAuthFiles();
      } catch (e) {
        console.error("Failed to delete:", e);
      }
    }
  };

  const groupedByProvider = displayAuthFiles.reduce((acc, file) => {
    const provider = file.provider;
    if (!acc[provider]) {
      acc[provider] = [];
    }
    acc[provider].push(file);
    return acc;
  }, {} as Record<string, typeof displayAuthFiles>);

  const sortedProviders = Object.keys(groupedByProvider).sort((a, b) =>
    getProviderDisplayName(a).localeCompare(getProviderDisplayName(b))
  );

  useEffect(() => {
    if (sortedProviders.length > 0 && !selectedProvider) {
      setSelectedProvider(sortedProviders[0]);
    }
  }, [sortedProviders, selectedProvider]);

  const totalAccountCount = displayAuthFiles.length;

  const handleRefresh = async () => {
    if (proxyStatus.running) {
      await refreshAuthFiles();
    } else {
      await accountsStore.loadAuthFiles();
    }
  };

  const allAuthProviders = cliAuthProviders;
  const availableAuthProviders = providers.filter((p) => allAuthProviders.includes(p.id));

  const isRefreshing = isLoading || accountsStore.isLoadingAuthFiles;

  return (
    <div className="flex-1 p-6 overflow-y-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Providers</h1>
          {!proxyStatus.running && (
            <p className="text-xs text-neutral-500 mt-1">
              Viewing local auth files • Start proxy to add or manage accounts
            </p>
          )}
        </div>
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

      {sortedProviders.length > 1 && (
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {sortedProviders.map((provider) => {
            const isSelected = selectedProvider === provider;
            const count = groupedByProvider[provider]?.length ?? 0;
            const maxCount = Math.max(...sortedProviders.map((key) => groupedByProvider[key]?.length ?? 0));
            const color = getProviderColor(provider);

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
                <ProviderCountRing count={count} maxCount={maxCount} color={color} />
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

      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            Your Accounts
            {totalAccountCount > 0 && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-700 text-neutral-300">
                {totalAccountCount}
              </span>
            )}
          </h2>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-3 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} />
            Add Account
          </button>
        </div>

        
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
              <ProviderDisclosureGroup
                key={selectedProvider}
                provider={selectedProvider}
                accounts={groupedByProvider[selectedProvider]}
                onDelete={handleDelete}
                onReauthenticate={(providerId) => {
                  handleAddAccount(providerId);
                }}
                hideSensitiveInfo={hideSensitiveInfo}
              />
            ) : (
              sortedProviders.map((provider) => (
                <ProviderDisclosureGroup
                  key={provider}
                  provider={provider}
                  accounts={groupedByProvider[provider]}
                  onDelete={handleDelete}
                  onReauthenticate={(providerId) => {
                    handleAddAccount(providerId);
                  }}
                  hideSensitiveInfo={hideSensitiveInfo}
                />
              ))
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
                <div className="mb-4 p-4 bg-blue-500/20 border border-blue-500/50 rounded-lg">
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
                    <div className="mt-4 flex items-center justify-center gap-3">
                      <span className="font-mono text-2xl font-bold text-blue-300 bg-blue-500/20 px-4 py-2 rounded-lg">
                        {deviceCode}
                      </span>
                      <button
                        onClick={copyDeviceCode}
                        className="p-2 hover:bg-blue-500/20 rounded-lg transition-colors"
                      >
                        {copiedCode ? (
                          <Check size={20} className="text-green-400" />
                        ) : (
                          <Copy size={20} className="text-blue-400" />
                        )}
                      </button>
                    </div>
                  )}
                  {verificationUrl && (
                    <div className="mt-3 text-center">
                      <p className="text-xs text-neutral-400 mb-1">Open this URL if browser didn't open:</p>
                      <a
                        href={verificationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-blue-400 hover:text-blue-300 underline break-all"
                      >
                        {verificationUrl}
                      </a>
                    </div>
                  )}
                  {oauthUrl && PROVIDER_TO_OAUTH[oauthInProgress] && (
                    <div className="mt-4 space-y-3">
                      <div className="text-center">
                        <p className="text-xs text-neutral-400 mb-1">Auth URL (click to reopen):</p>
                        <button
                          onClick={() => oauthUrl && openUrl(oauthUrl)}
                          className="text-sm text-blue-400 hover:text-blue-300 underline break-all"
                        >
                          {oauthUrl.substring(0, 60)}...
                        </button>
                      </div>
                      <div className="border-t border-neutral-700 pt-3">
                        <p className="text-xs text-neutral-400 mb-2">
                          If automatic detection doesn't work, paste the callback URL here:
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

              {selectedProviderForAuth === "gemini-cli" && !oauthInProgress && (
                <div className="mb-6 p-4 bg-neutral-800 rounded-xl border border-neutral-700">
                  <div className="flex items-center gap-3 mb-4">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${getProviderColor("gemini-cli")}20` }}
                    >
                      <ProviderIcon provider="gemini-cli" size={28} />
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

              {selectedProviderForAuth === "kiro" && !oauthInProgress && (
                <div className="mb-6 p-4 bg-neutral-800 rounded-xl border border-neutral-700">
                  <div className="flex items-center gap-3 mb-4">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${getProviderColor("kiro")}20` }}
                    >
                      <ProviderIcon provider="kiro" size={28} />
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

              {selectedProviderForAuth === "github-copilot" && !oauthInProgress && (
                <div className="mb-6 p-4 bg-neutral-800 rounded-xl border border-neutral-700">
                  <div className="flex items-center gap-3 mb-4">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: `${getProviderColor("github-copilot")}20` }}
                    >
                      <ProviderIcon provider="github-copilot" size={28} />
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
