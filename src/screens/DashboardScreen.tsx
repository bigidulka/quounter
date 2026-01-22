import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BarChart2,
  CheckCircle,
  Clock,
  Copy,
  Download,
  Link,
  Loader2,
  Network,
  Power,
  RefreshCw,
  Terminal,
  Users,
  Zap,
  Rocket,
} from "lucide-react";
import { useAppStore } from "../lib/store";
import { useAccountsStore } from "../lib/accountsStore";
import { clsx } from "clsx";
import { ProviderIcon, getProviderDisplayName, getProviderColor } from "../components/ProviderIcon";
import {
  useSettingsStore,
  maskSensitive,
  type ConnectionStatus,
  type RemoteConnectionConfig,
} from "../lib/settingsStore";
import {
  useQuotaStore,
  getGroupedQuotas,
  getAggregatedQuotaForProvider,
} from "../lib/quotaStore";
import { type AuthFile, type QuotaInfo } from "../lib/api";

interface GettingStartedStep {
  id: string;
  title: string;
  description: string;
  actionLabel?: string;
  isCompleted: boolean;
}

export function DashboardScreen() {
  const {
    proxyStatus,
    usageStats,
    authFiles,
    binaryInstalled,
    isLoading,
    isDownloading,
    error,
    refreshUsageStats,
    refreshAuthFiles,
    downloadBinaryAction,
    setCurrentPage,
  } = useAppStore();
  const settings = useSettingsStore();
  const quotaStore = useQuotaStore();
  const accountsStore = useAccountsStore();

  const [copied, setCopied] = useState(false);
  const [hideGettingStarted, setHideGettingStarted] = useState(() => {
    return localStorage.getItem("hideGettingStarted") === "true";
  });

  useEffect(() => {
    if (proxyStatus.running) {
      refreshUsageStats();
      refreshAuthFiles();
      const interval = setInterval(() => {
        refreshUsageStats();
      }, 10000);
      return () => clearInterval(interval);
    } else {
      accountsStore.loadAuthFiles();
    }
  }, [proxyStatus.running, refreshUsageStats, refreshAuthFiles]);

  useEffect(() => {
    if (settings.operatingMode === "monitor") {
      quotaStore.initializeIfNeeded();
    }
  }, [settings.operatingMode, quotaStore]);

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

  const copyEndpoint = (endpoint: string) => {
    navigator.clipboard.writeText(endpoint);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const connectedProviders = useMemo(() => {
    return [...new Set(displayAuthFiles.map((f) => f.provider))].filter(Boolean);
  }, [displayAuthFiles]);

  const providerCounts = useMemo(() => {
    return displayAuthFiles.reduce((acc, file) => {
      const provider = file.provider;
      acc[provider] = (acc[provider] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }, [displayAuthFiles]);

  const readyAccounts = displayAuthFiles.filter(
    (f) => f.status === "ready" && !f.disabled && !f.unavailable
  ).length;

  const isSetupComplete =
    binaryInstalled && proxyStatus.running && displayAuthFiles.length > 0 && readyAccounts > 0;

  const showGettingStarted =
    settings.operatingMode === "localProxy" && !hideGettingStarted && !isSetupComplete;

  const lowestQuotaPercentage = useMemo(() => {
    if (quotaStore.quotas.length === 0) return 100;
    const totals: number[] = [];
    for (const quota of quotaStore.quotas) {
      const providerTotal = getAggregatedQuotaForProvider(
        [quota],
        settings.modelAggregationMode
      );
      if (providerTotal >= 0) {
        totals.push(providerTotal);
      }
    }
    if (totals.length === 0) return 100;
    return Math.min(...totals);
  }, [quotaStore.quotas, settings.modelAggregationMode]);

  const quotaProvidersCount = useMemo(() => {
    return new Set(quotaStore.quotas.map((quota) => quota.provider)).size;
  }, [quotaStore.quotas]);

  if (settings.operatingMode === "localProxy" && !binaryInstalled) {
    return (
      <div className="flex-1 p-6 overflow-y-auto">
        <h1 className="text-2xl font-bold mb-6">Dashboard</h1>
        
        <SetupRequiredBanner
          icon={<AlertCircle size={24} className="text-yellow-500" />}
          title="CLIProxyAPI Not Installed"
          description="Download the proxy binary to enable full functionality. You can still view your local auth files below."
          actionLabel={isDownloading ? "Downloading..." : "Download Binary"}
          actionIcon={isDownloading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
          onAction={downloadBinaryAction}
          actionDisabled={isDownloading}
          color="yellow"
        />
        
        {error && <p className="text-red-400 mt-4 text-sm">{error}</p>}
        
        <LocalAccountsPreview
          authFiles={displayAuthFiles}
          connectedProviders={connectedProviders}
          providerCounts={providerCounts}
          onGoToProviders={() => setCurrentPage("accounts")}
        />
      </div>
    );
  }

  if (settings.operatingMode === "localProxy" && !proxyStatus.running) {
    return (
      <div className="flex-1 p-6 overflow-y-auto">
        <h1 className="text-2xl font-bold mb-6">Dashboard</h1>
        
        <SetupRequiredBanner
          icon={<Power size={24} className="text-neutral-400" />}
          title="Proxy Not Running"
          description="Start the proxy server to route AI requests through your accounts. You can still view your local auth files below."
          actionLabel={isLoading ? "Starting..." : "Start Proxy"}
          actionIcon={isLoading ? <Loader2 size={16} className="animate-spin" /> : <Power size={16} />}
          onAction={() => useAppStore.getState().startProxyAction()}
          actionDisabled={isLoading}
          color="neutral"
        />
        
        {error && <p className="text-red-400 mt-4 text-sm">{error}</p>}
        
        <LocalAccountsPreview
          authFiles={displayAuthFiles}
          connectedProviders={connectedProviders}
          providerCounts={providerCounts}
          onGoToProviders={() => setCurrentPage("accounts")}
        />
      </div>
    );
  }

  if (settings.operatingMode === "monitor") {
    return (
      <QuotaOnlyDashboard
        connectedProviders={quotaProvidersCount}
        lowestQuota={lowestQuotaPercentage}
        lastUpdated={quotaStore.lastUpdated}
        quotas={quotaStore.quotas}
        authFiles={displayAuthFiles}
        hideSensitiveInfo={settings.hideSensitiveInfo}
        isLoadingQuotas={quotaStore.isInitialLoading || quotaStore.isBackgroundRefreshing}
        onRefresh={() => quotaStore.manualRefresh()}
      />
    );
  }

  if (settings.operatingMode === "remoteProxy") {
    return (
      <RemoteModeDashboard
        connectionStatus={settings.connectionStatus}
        remoteConfig={settings.remoteConfig}
        onReconnect={() => settings.setConnectionStatus("connecting")}
        kpiData={getKpiData(displayAuthFiles, usageStats?.usage)}
        providers={connectedProviders}
        providerCounts={providerCounts}
        endpoint={settings.remoteConfig?.endpointURL ?? ""}
        onCopy={copyEndpoint}
        copied={copied}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Overview of your proxy status and accounts
          </p>
        </div>
        <button
          onClick={() => {
            refreshUsageStats();
            refreshAuthFiles();
          }}
          disabled={isLoading}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
        >
          {isLoading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
          Refresh
        </button>
      </div>

      <div className="flex-1 overflow-y-auto space-y-6">
        {showGettingStarted && (
          <GettingStartedSection
            steps={getGettingStartedSteps(
              displayAuthFiles.length > 0,
              readyAccounts > 0,
              (usageStats?.usage?.total_requests ?? 0) > 0
            )}
            onDismiss={() => {
              setHideGettingStarted(true);
              localStorage.setItem("hideGettingStarted", "true");
            }}
            onAction={(stepId) => {
              if (stepId === "provider") {
                setCurrentPage("accounts");
              }
              if (stepId === "agent") {
                setCurrentPage("agents");
              }
            }}
          />
        )}

        <KPISection kpis={getKpiData(displayAuthFiles, usageStats?.usage)} />

        <ProviderSection
          providers={connectedProviders}
          providerCounts={providerCounts}
          onAddProvider={() => setCurrentPage("accounts")}
        />

        <EndpointSection
          endpoint={`http://localhost:${proxyStatus.port}/v1`}
          onCopy={copyEndpoint}
          copied={copied}
        />
      </div>
    </div>
  );
}

function QuotaOnlyDashboard({
  connectedProviders,
  lowestQuota,
  lastUpdated,
  quotas,
  authFiles,
  hideSensitiveInfo,
  isLoadingQuotas,
  onRefresh,
}: {
  connectedProviders: number;
  lowestQuota: number;
  lastUpdated: number | null;
  quotas: QuotaInfo[];
  authFiles: AuthFile[];
  hideSensitiveInfo: boolean;
  isLoadingQuotas: boolean;
  onRefresh: () => void;
}) {
  const groupedQuotas = getGroupedQuotas(quotas);
  const providers = Object.keys(groupedQuotas).sort((a, b) => a.localeCompare(b));

  return (
    <div className="flex-1 p-6 overflow-y-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <button
          onClick={onRefresh}
          disabled={isLoadingQuotas}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
        >
          {isLoadingQuotas ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <QuotaKPI
          icon={<Users size={20} className="text-blue-400" />}
          title="Tracked Accounts"
          value={authFiles.length.toString()}
          subtitle="accounts"
          color="blue"
        />
        <QuotaKPI
          icon={<Activity size={20} className="text-green-400" />}
          title="Providers"
          value={connectedProviders.toString()}
          subtitle="connected"
          color="green"
        />
        <QuotaKPI
          icon={<BarChart2 size={20} className="text-orange-400" />}
          title="Lowest Quota"
          value={`${Math.round(lowestQuota)}%`}
          subtitle="remaining"
          color={lowestQuota > 50 ? "green" : lowestQuota > 20 ? "orange" : "red"}
        />
        <QuotaKPI
          icon={<Clock size={20} className="text-purple-400" />}
          title="Last Refresh"
          value={lastUpdated ? formatTime(lastUpdated) : "—"}
          subtitle="updated"
          color="purple"
        />
      </div>

      <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-5 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-neutral-400">
            <BarChart2 size={16} />
          </span>
          <h2 className="text-sm font-medium text-neutral-400">Quota Overview</h2>
        </div>

        {providers.length === 0 ? (
          <div className="text-center py-8">
            <BarChart2 size={32} className="mx-auto text-neutral-600 mb-3" />
            <p className="text-neutral-400 text-sm">No quota data yet</p>
          </div>
        ) : (
          <div className="space-y-3">
            {providers.map((provider) => {
              const accounts = groupedQuotas[provider];
              if (!accounts || accounts.length === 0) return null;
              return (
                <QuotaProviderRow
                  key={provider}
                  provider={provider}
                  quotas={accounts}
                />
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-5">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-neutral-400">
            <Users size={16} />
          </span>
          <h2 className="text-sm font-medium text-neutral-400">Tracked Accounts</h2>
        </div>

        {authFiles.length === 0 ? (
          <div className="text-center py-8">
            <Users size={32} className="mx-auto text-neutral-600 mb-3" />
            <p className="text-neutral-400 text-sm">No accounts tracked yet</p>
            <p className="text-neutral-500 text-xs mt-2">
              Add provider accounts to start tracking quotas.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {Object.entries(groupAuthFiles(authFiles)).map(([provider, accounts]) => (
              <div key={provider} className="flex items-center gap-3 py-2">
                <ProviderIcon provider={provider} size={20} />
                <span className="text-sm font-medium">
                  {getProviderDisplayName(provider)}
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full" style={{
                  backgroundColor: `${getProviderColor(provider)}20`,
                  color: getProviderColor(provider),
                }}>
                  {accounts.length}
                </span>
                <div className="flex-1" />
                <span className="text-xs text-neutral-500">
                  {hideSensitiveInfo ? maskSensitive(accounts[0] ?? "") : accounts[0]}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function RemoteModeDashboard({
  connectionStatus,
  remoteConfig,
  onReconnect,
  kpiData,
  providers,
  providerCounts,
  endpoint,
  onCopy,
  copied,
}: {
  connectionStatus: ConnectionStatus;
  remoteConfig: RemoteConnectionConfig | null;
  onReconnect: () => void;
  kpiData: KPICardData[];
  providers: string[];
  providerCounts: Record<string, number>;
  endpoint: string;
  onCopy: (endpoint: string) => void;
  copied: boolean;
}) {
  return (
    <div className="flex-1 p-6 overflow-y-auto">
      <div className="space-y-6">
        <RemoteConnectionBanner
          status={connectionStatus}
          remoteConfig={remoteConfig}
        />

        {connectionStatus === "connecting" && (
          <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-6 text-center">
            <Loader2 size={32} className="animate-spin text-orange-400 mx-auto mb-3" />
            <p className="text-lg font-medium">Connecting to remote server</p>
            {remoteConfig?.endpointURL && (
              <p className="text-xs text-neutral-500 mt-2">
                {remoteConfig.endpointURL}
              </p>
            )}
          </div>
        )}

        {(connectionStatus === "disconnected" || isConnectionError(connectionStatus)) && (
          <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-6 text-center">
            <Network size={32} className="text-neutral-500 mx-auto mb-3" />
            <p className="text-lg font-medium">Remote Disconnected</p>
            <p className="text-sm text-neutral-500 mt-2">
              {isConnectionError(connectionStatus)
                ? connectionStatus.error
                : "Reconnect to view usage statistics."}
            </p>
            <button
              onClick={onReconnect}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm"
            >
              <RefreshCw size={16} />
              Reconnect
            </button>
          </div>
        )}

        {connectionStatus === "connected" && (
          <>
            <KPISection kpis={kpiData} />
            <ProviderSection providers={providers} providerCounts={providerCounts} />
            <EndpointSection endpoint={endpoint} onCopy={onCopy} copied={copied} />
          </>
        )}
      </div>
    </div>
  );
}

function RemoteConnectionBanner({
  status,
  remoteConfig,
}: {
  status: ConnectionStatus;
  remoteConfig: RemoteConnectionConfig | null;
}) {
  const color = status === "connected"
    ? "text-green-400"
    : status === "connecting"
    ? "text-orange-400"
    : status === "disconnected"
    ? "text-neutral-400"
    : "text-red-400";

  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-4 flex items-center gap-3">
      <Network size={20} className={color} />
      <div>
        <p className="font-medium">Remote Proxy Mode</p>
        <p className="text-sm text-neutral-500">
          {remoteConfig?.displayName ?? "Remote CLIProxyAPI"}
        </p>
      </div>
      <div className="flex-1" />
      <span className={clsx("text-xs font-medium px-3 py-1 rounded-full bg-neutral-800", color)}>
        {connectionStatusLabel(status)}
      </span>
    </div>
  );
}

function SetupRequiredBanner({
  icon,
  title,
  description,
  actionLabel,
  actionIcon,
  onAction,
  actionDisabled,
  color,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel: string;
  actionIcon: React.ReactNode;
  onAction: () => void;
  actionDisabled?: boolean;
  color: "yellow" | "neutral" | "red";
}) {
  const colorClasses = {
    yellow: "border-yellow-500/30 bg-yellow-500/5",
    neutral: "border-neutral-600 bg-neutral-800/50",
    red: "border-red-500/30 bg-red-500/5",
  };
  const buttonClasses = {
    yellow: "bg-yellow-600 hover:bg-yellow-500",
    neutral: "bg-green-600 hover:bg-green-500",
    red: "bg-red-600 hover:bg-red-500",
  };

  return (
    <div className={clsx("rounded-xl border p-5 mb-6", colorClasses[color])}>
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0 mt-0.5">{icon}</div>
        <div className="flex-1">
          <h3 className="font-semibold mb-1">{title}</h3>
          <p className="text-sm text-neutral-400 mb-4">{description}</p>
          <button
            onClick={onAction}
            disabled={actionDisabled}
            className={clsx(
              "inline-flex items-center gap-2 px-4 py-2 text-white text-sm rounded-lg transition-colors disabled:opacity-50",
              buttonClasses[color]
            )}
          >
            {actionIcon}
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function LocalAccountsPreview({
  authFiles,
  connectedProviders,
  providerCounts,
  onGoToProviders,
}: {
  authFiles: AuthFile[];
  connectedProviders: string[];
  providerCounts: Record<string, number>;
  onGoToProviders: () => void;
}) {
  if (authFiles.length === 0) {
    return (
      <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-6 text-center">
        <Users size={32} className="mx-auto text-neutral-600 mb-3" />
        <p className="text-neutral-400 mb-2">No local auth files found</p>
        <p className="text-neutral-500 text-sm mb-4">
          Add provider accounts to start using Quounter
        </p>
        <button
          onClick={onGoToProviders}
          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg"
        >
          <Users size={16} />
          Add Providers
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-4">
          <div className="flex items-center gap-2 mb-2">
            <Users size={16} className="text-blue-400" />
            <span className="text-sm text-neutral-400">Accounts</span>
          </div>
          <p className="text-2xl font-bold text-blue-400">{authFiles.length}</p>
        </div>
        <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-4">
          <div className="flex items-center gap-2 mb-2">
            <Activity size={16} className="text-green-400" />
            <span className="text-sm text-neutral-400">Providers</span>
          </div>
          <p className="text-2xl font-bold text-green-400">{connectedProviders.length}</p>
        </div>
        <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-4">
          <div className="flex items-center gap-2 mb-2">
            <CheckCircle size={16} className="text-purple-400" />
            <span className="text-sm text-neutral-400">Ready</span>
          </div>
          <p className="text-2xl font-bold text-purple-400">
            {authFiles.filter(f => f.status === "ready" && !f.disabled).length}
          </p>
        </div>
      </div>

      <ProviderSection
        providers={connectedProviders}
        providerCounts={providerCounts}
        onAddProvider={onGoToProviders}
      />
    </div>
  );
}

function GettingStartedSection({
  steps,
  onDismiss,
  onAction,
}: {
  steps: GettingStartedStep[];
  onDismiss: () => void;
  onAction: (stepId: string) => void;
}) {
  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-5">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Zap size={16} className="text-purple-400" />
          <h2 className="text-sm font-medium text-neutral-400">Getting Started</h2>
        </div>
        <button
          onClick={onDismiss}
          className="text-neutral-500 hover:text-neutral-300"
        >
          ✕
        </button>
      </div>
      <div className="space-y-4">
        {steps.map((step) => (
          <GettingStartedStepRow
            key={step.id}
            step={step}
            onAction={() => onAction(step.id)}
          />
        ))}
      </div>
    </div>
  );
}

function GettingStartedStepRow({
  step,
  onAction,
}: {
  step: GettingStartedStep;
  onAction: () => void;
}) {
  const getStepIcon = () => {
    if (step.isCompleted) {
      return <CheckCircle size={18} className="text-white" />;
    }
    switch (step.id) {
      case "provider":
        return <Users size={18} className="text-blue-400" />;
      case "agent":
        return <Terminal size={18} className="text-purple-400" />;
      case "request":
        return <Rocket size={18} className="text-orange-400" />;
      default:
        return <Zap size={18} className="text-blue-400" />;
    }
  };

  const getStepColor = () => {
    if (step.isCompleted) return "bg-green-500";
    switch (step.id) {
      case "provider":
        return "bg-blue-500/20";
      case "agent":
        return "bg-purple-500/20";
      case "request":
        return "bg-orange-500/20";
      default:
        return "bg-blue-500/20";
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div
        className={clsx(
          "w-10 h-10 rounded-full flex items-center justify-center",
          getStepColor()
        )}
      >
        {getStepIcon()}
      </div>
      <div className="flex-1">
        <div className="flex items-center gap-2">
          <p className="font-medium">{step.title}</p>
          {step.isCompleted && (
            <CheckCircle size={14} className="text-green-400" />
          )}
        </div>
        <p className="text-sm text-neutral-500">{step.description}</p>
      </div>
      {step.actionLabel && (
        <button
          onClick={onAction}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs rounded-lg transition-colors"
        >
          {step.actionLabel}
        </button>
      )}
    </div>
  );
}

function KPISection({ kpis }: { kpis: KPICardData[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {kpis.map((kpi) => (
        <KPICard key={kpi.title} {...kpi} />
      ))}
    </div>
  );
}

function ProviderSection({
  providers,
  providerCounts,
  onAddProvider,
}: {
  providers: string[];
  providerCounts: Record<string, number>;
  onAddProvider?: () => void;
}) {
  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-5">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-neutral-400">
          <Activity size={16} />
        </span>
        <h2 className="text-sm font-medium text-neutral-400">Providers</h2>
      </div>

      {providers.length === 0 ? (
        <div className="text-center py-6">
          <p className="text-neutral-500 text-sm">No providers connected</p>
          {onAddProvider && (
            <button
              onClick={onAddProvider}
              className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-xs"
            >
              <Users size={14} />
              Add Provider
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {providers.map((provider) => (
            <ProviderChip
              key={provider}
              provider={provider}
              count={providerCounts[provider] || 0}
            />
          ))}
          {onAddProvider && (
            <button
              onClick={onAddProvider}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs bg-neutral-800 hover:bg-neutral-700"
            >
              <Users size={14} />
              Add Provider
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function EndpointSection({
  endpoint,
  onCopy,
  copied,
}: {
  endpoint: string;
  onCopy: (endpoint: string) => void;
  copied: boolean;
}) {
  return (
    <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-5">
      <div className="flex items-center gap-2 mb-4">
        <Link size={16} className="text-neutral-400" />
        <h2 className="text-sm font-medium text-neutral-400">API Endpoint</h2>
      </div>
      <div className="flex items-center gap-3">
        <code className="flex-1 bg-neutral-800 px-4 py-3 rounded-lg text-sm font-mono text-neutral-300">
          {endpoint}
        </code>
        <button
          onClick={() => onCopy(endpoint)}
          className={clsx(
            "flex items-center gap-2 px-4 py-3 rounded-lg text-sm transition-all",
            copied
              ? "bg-green-600/20 text-green-400"
              : "bg-neutral-800 hover:bg-neutral-700 text-white"
          )}
        >
          {copied ? <CheckCircle size={16} /> : <Copy size={16} />}
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <p className="text-xs text-neutral-500 mt-3">
        Use this endpoint in your AI tools and CLI agents to route requests through the proxy.
      </p>
    </div>
  );
}

function QuotaProviderRow({
  provider,
  quotas,
}: {
  provider: string;
  quotas: QuotaInfo[];
}) {
  const lowestQuota = useMemo(() => {
    let lowest = 100;
    for (const quota of quotas) {
      for (const model of quota.models) {
        if (model.percentage >= 0 && model.percentage < lowest) {
          lowest = model.percentage;
        }
      }
    }
    return lowest;
  }, [quotas]);

  const quotaColor = lowestQuota > 50 ? "text-green-400" : lowestQuota > 20 ? "text-orange-400" : "text-red-400";

  return (
    <div className="flex items-center gap-3">
      <ProviderIcon provider={provider} size={24} />
      <div>
        <p className="text-sm font-medium">{getProviderDisplayName(provider)}</p>
        <p className="text-xs text-neutral-500">{quotas.length} accounts</p>
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-2 px-3 py-1 rounded-full" style={{ backgroundColor: `${getProviderColor(provider)}20` }}>
        <span className={clsx("text-xs font-semibold", quotaColor)}>
          {Math.round(lowestQuota)}%
        </span>
      </div>
    </div>
  );
}

interface KPICardData {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ReactNode;
  color: "blue" | "purple" | "green" | "orange" | "red";
}

function KPICard({ title, value, subtitle, icon, color }: KPICardData) {
  const colorClasses = {
    blue: "from-blue-500/10 to-blue-600/5 border-blue-500/20",
    purple: "from-purple-500/10 to-purple-600/5 border-purple-500/20",
    green: "from-green-500/10 to-green-600/5 border-green-500/20",
    orange: "from-orange-500/10 to-orange-600/5 border-orange-500/20",
    red: "from-red-500/10 to-red-600/5 border-red-500/20",
  };

  const textColors = {
    blue: "text-blue-400",
    purple: "text-purple-400",
    green: "text-green-400",
    orange: "text-orange-400",
    red: "text-red-400",
  };

  return (
    <div
      className={clsx(
        "rounded-xl border p-4 bg-gradient-to-br",
        colorClasses[color]
      )}
    >
      <div className="flex items-center gap-2 mb-3">
        {icon}
        <span className="text-sm text-neutral-400">{title}</span>
      </div>
      <p className={clsx("text-2xl font-bold", textColors[color])}>{value}</p>
      <p className="text-xs text-neutral-500 mt-1">{subtitle}</p>
    </div>
  );
}

function QuotaKPI({
  title,
  value,
  subtitle,
  icon,
  color,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ReactNode;
  color: "blue" | "green" | "orange" | "purple" | "red";
}) {
  return (
    <KPICard title={title} value={value} subtitle={subtitle} icon={icon} color={color} />
  );
}

function ProviderChip({ provider, count }: { provider: string; count: number }) {
  const color = getProviderColor(provider);
  const name = getProviderDisplayName(provider);

  return (
    <div
      className="flex items-center gap-2 px-3 py-1.5 rounded-full text-sm"
      style={{ backgroundColor: `${color}20` }}
    >
      <ProviderIcon provider={provider} size={16} />
      <span className="font-medium" style={{ color }}>{name}</span>
      <span className="font-bold" style={{ color }}>×{count}</span>
    </div>
  );
}

function getKpiData(
  authFiles: AuthFile[],
  usage: {
    total_requests?: number;
    success_count?: number;
    failure_count?: number;
    total_tokens?: number;
  } | null | undefined
): KPICardData[] {
  const totalRequests = usage?.total_requests ?? 0;
  const successCount = usage?.success_count ?? 0;
  const successRate = totalRequests ? ((successCount / totalRequests) * 100).toFixed(1) : "0.0";
  const readyAccounts = authFiles.filter(
    (f) => f.status === "ready" && !f.disabled && !f.unavailable
  ).length;

  return [
    {
      icon: <Users className="text-blue-400" size={20} />,
      title: "Accounts",
      value: authFiles.length.toString(),
      subtitle: `${readyAccounts} ready`,
      color: "blue",
    },
    {
      icon: <Zap className="text-purple-400" size={20} />,
      title: "Requests",
      value: formatNumber(totalRequests),
      subtitle: "total",
      color: "purple",
    },
    {
      icon: <Activity className="text-green-400" size={20} />,
      title: "Tokens",
      value: formatCompact(usage?.total_tokens ?? 0),
      subtitle: "processed",
      color: "green",
    },
    {
      icon: <CheckCircle className="text-orange-400" size={20} />,
      title: "Success Rate",
      value: `${successRate}%`,
      subtitle: `${usage?.failure_count ?? 0} failed`,
      color: "orange",
    },
  ];
}

function getGettingStartedSteps(hasProviders: boolean, hasConfiguredAgents: boolean, hasRequests: boolean): GettingStartedStep[] {
  return [
    {
      id: "provider",
      title: "Connect AI Provider",
      description: "Add accounts from Claude, Gemini, Copilot or other AI providers",
      actionLabel: hasProviders ? undefined : "Add Provider",
      isCompleted: hasProviders,
    },
    {
      id: "agent",
      title: "Configure CLI Agent",
      description: "Set up Claude Code, Gemini CLI, or other tools to use the proxy",
      actionLabel: hasConfiguredAgents ? undefined : "Configure",
      isCompleted: hasConfiguredAgents,
    },
    {
      id: "request",
      title: "Make Your First Request",
      description: "Use your configured CLI agent to send a request through the proxy",
      isCompleted: hasRequests,
    },
  ];
}

function formatNumber(n: number): string {
  return n.toLocaleString();
}

function formatCompact(n: number): string {
  if (n >= 1_000_000_000) {
    return `${(n / 1_000_000_000).toFixed(1)}B`;
  }
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1)}M`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1)}K`;
  }
  return n.toString();
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function groupAuthFiles(
  authFiles: AuthFile[]
): Record<string, string[]> {
  return authFiles.reduce((acc, file) => {
    const provider = file.provider;
    if (!acc[provider]) acc[provider] = [];
    const label = file.email || file.account || file.name || provider;
    acc[provider].push(label);
    return acc;
  }, {} as Record<string, string[]>);
}

function isConnectionError(status: ConnectionStatus): status is { error: string } {
  return typeof status === "object" && status !== null && "error" in status;
}

function connectionStatusLabel(status: ConnectionStatus): string {
  if (status === "connected") return "Connected";
  if (status === "connecting") return "Connecting";
  if (status === "disconnected") return "Disconnected";
  return "Error";
}
