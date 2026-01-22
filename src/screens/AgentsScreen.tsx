import { useEffect, useState } from "react";
import { useAppStore } from "../lib/store";
import { useAgentsStore, type AgentStatus } from "../lib/agentsStore";
import { Terminal, Check, RefreshCw, Copy, ExternalLink, Settings, Loader2, X, Zap, CheckCircle2, XCircle, FileCode } from "lucide-react";
import { clsx } from "clsx";
import { testProxyConnection, fetchApiKeys, configureAgent, ConfigurationResult, openAgentConfig } from "../lib/api";
import { open } from "@tauri-apps/plugin-shell";

export function AgentsScreen() {
  const { proxyStatus } = useAppStore();
  const agentsStore = useAgentsStore();
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<AgentStatus | null>(null);
  const [apiKey, setApiKey] = useState<string>("");

  useEffect(() => {
    agentsStore.loadAgents();
    fetchApiKeys().then(keys => {
      if (keys.length > 0) setApiKey(keys[0]);
    }).catch(() => {});
  }, []);

  const copyEndpoint = () => {
    navigator.clipboard.writeText(`http://localhost:${proxyStatus.port}/v1`);
    setCopiedEndpoint(true);
    setTimeout(() => setCopiedEndpoint(false), 2000);
  };

  const openDocs = async (url: string) => {
    try {
      await open(url);
    } catch {
      window.open(url, "_blank");
    }
  };

  const installedAgents = agentsStore.getInstalledAgents();
  const notInstalledAgents = agentsStore.agents.filter((s) => !s.installed);

  return (
    <div className="flex-1 flex flex-col p-6 overflow-hidden">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">CLI Agents</h1>
          <p className="text-xs text-neutral-500 mt-1">
            Detect installed CLI tools and configure them to use the proxy
          </p>
        </div>
        <button
          onClick={() => agentsStore.refreshAgents()}
          disabled={agentsStore.isLoading}
          className="flex items-center gap-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm transition-colors disabled:opacity-50"
        >
          {agentsStore.isLoading ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <RefreshCw size={16} />
          )}
          {agentsStore.isLoading ? "Scanning..." : "Scan"}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">

      <div className="flex items-center gap-4 mb-6">
        <div className="flex items-center gap-2 text-sm text-neutral-400">
          <div className="flex items-center gap-1">
            <Check size={14} className="text-green-400" />
            <span>{installedAgents.length} installed</span>
          </div>
          <span>•</span>
          <div className="flex items-center gap-1">
            <Settings size={14} className="text-blue-400" />
            <span>{agentsStore.getConfiguredAgents().length} configured</span>
          </div>
        </div>
      </div>

      <div className="bg-neutral-900 rounded-xl border border-neutral-800 p-4 mb-6">
        <h2 className="text-sm font-medium mb-2">Proxy Endpoint</h2>
        <p className="text-neutral-500 text-xs mb-3">
          Configure your CLI agents to use this endpoint for API requests
        </p>
        <div className="flex items-center gap-2">
          <code className="flex-1 bg-neutral-800 px-3 py-2 rounded-lg text-sm font-mono text-neutral-300">
            http://localhost:{proxyStatus.port}/v1
          </code>
          <button
            onClick={copyEndpoint}
            className={clsx(
              "px-3 py-2 rounded-lg transition-colors",
              copiedEndpoint
                ? "bg-green-600/20 text-green-400"
                : "bg-neutral-800 hover:bg-neutral-700"
            )}
          >
            {copiedEndpoint ? <Check size={16} /> : <Copy size={16} />}
          </button>
        </div>
      </div>

      {installedAgents.length > 0 && (
        <div className="mb-6">
          <h2 className="text-lg font-semibold mb-3">Installed</h2>
          <div className="grid gap-4">
            {installedAgents.map((status) => (
              <div
                key={status.agent.id}
                className={clsx(
                  "bg-neutral-900 rounded-xl border p-4 transition-all",
                  status.configured
                    ? "border-green-500/50"
                    : "border-neutral-700"
                )}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: `${status.agent.color}20` }}
                    >
                      <Terminal size={20} style={{ color: status.agent.color }} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-medium">{status.agent.displayName}</h3>
                        {status.version && (
                          <span className="text-xs text-neutral-500 font-mono">
                            v{status.version}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-neutral-500">{status.agent.description}</p>
                      {status.binaryPath && (
                        <code className="text-xs text-neutral-600 mt-1 block font-mono">
                          {status.binaryPath}
                        </code>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {status.agent.docsUrl && (
                      <button
                        onClick={() => openDocs(status.agent.docsUrl!)}
                        className="p-2 text-neutral-500 hover:text-white hover:bg-neutral-700 rounded transition-colors"
                        title="Documentation"
                      >
                        <ExternalLink size={14} />
                      </button>
                    )}
                    {status.agent.configPaths.length > 0 && (
                      <button
                        onClick={() => openAgentConfig(status.agent.id).catch(e => console.error(e))}
                        className="p-2 text-neutral-500 hover:text-white hover:bg-neutral-700 rounded transition-colors"
                        title="Open Config File"
                      >
                        <FileCode size={14} />
                      </button>
                    )}
                    {status.configured ? (
                      <span className="flex items-center gap-1 px-3 py-1.5 bg-green-500/20 text-green-400 rounded text-xs font-medium">
                        <Check size={12} />
                        Configured
                      </span>
                    ) : (
                      <button
                        onClick={() => setSelectedAgent(status)}
                        className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-medium transition-colors"
                      >
                        <Settings size={12} />
                        Configure
                      </button>
                    )}
                  </div>
                </div>

                {!status.configured && status.agent.configPaths.length > 0 && (
                  <div className="mt-4 p-3 bg-neutral-800/50 rounded-lg">
                    <p className="text-xs text-neutral-400 mb-2">
                      Manual configuration path:
                    </p>
                    {status.agent.configPaths.map((path, i) => (
                      <code key={i} className="block text-xs font-mono text-neutral-500">
                        {path}
                      </code>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {notInstalledAgents.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-3 text-neutral-500">Not Installed</h2>
          <div className="grid grid-cols-2 gap-3">
            {notInstalledAgents.map((status) => (
              <div
                key={status.agent.id}
                className="bg-neutral-900/50 rounded-lg border border-neutral-800 p-3 flex items-center gap-3"
              >
                <div className="w-8 h-8 rounded-lg bg-neutral-800 flex items-center justify-center">
                  <Terminal size={16} className="text-neutral-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-neutral-500 truncate">{status.agent.displayName}</p>
                </div>
                {status.agent.docsUrl && (
                  <button
                    onClick={() => openDocs(status.agent.docsUrl!)}
                    className="p-1.5 text-neutral-600 hover:text-neutral-400 rounded transition-colors"
                    title="Documentation"
                  >
                    <ExternalLink size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 bg-neutral-900 rounded-xl border border-neutral-800 p-4">
        <h3 className="text-sm font-medium mb-2">Environment Variables</h3>
        <p className="text-neutral-500 text-xs mb-3">
          Set these environment variables in your shell to route requests through the proxy:
        </p>
        <div className="space-y-2">
          <code className="block text-xs font-mono text-neutral-300 bg-neutral-800 p-2 rounded">
            export OPENAI_BASE_URL="http://localhost:{proxyStatus.port}/v1"
          </code>
          <code className="block text-xs font-mono text-neutral-300 bg-neutral-800 p-2 rounded">
            export ANTHROPIC_BASE_URL="http://localhost:{proxyStatus.port}/v1"
          </code>
        </div>
      </div>

      {selectedAgent && (
        <AgentConfigModal
          status={selectedAgent}
          proxyPort={proxyStatus.port}
          apiKey={apiKey}
          onClose={() => setSelectedAgent(null)}
          onConfigured={() => {
            agentsStore.refreshAgents();
            setSelectedAgent(null);
          }}
        />
      )}
      </div>
    </div>
  );
}

interface AgentConfigModalProps {
  status: AgentStatus;
  proxyPort: number;
  apiKey: string;
  onClose: () => void;
  onConfigured: () => void;
}

function AgentConfigModal({ status, proxyPort, apiKey, onClose, onConfigured }: AgentConfigModalProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isConfiguring, setIsConfiguring] = useState(false);
  const [configResult, setConfigResult] = useState<ConfigurationResult | null>(null);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; latencyMs?: number } | null>(null);

  const proxyUrl = `http://localhost:${proxyPort}/v1`;
  const maskedKey = apiKey.length > 8 
    ? apiKey.slice(0, 4) + "••••" + apiKey.slice(-4)
    : "••••••••";

  const copyUrl = () => {
    navigator.clipboard.writeText(proxyUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const copyKey = () => {
    navigator.clipboard.writeText(apiKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const runTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await testProxyConnection();
      setTestResult(result);
    } catch (e) {
      setTestResult({ success: false, message: String(e) });
    } finally {
      setIsTesting(false);
    }
  };

  const runAutoConfigure = async () => {
    setIsConfiguring(true);
    setConfigResult(null);
    try {
      const result = await configureAgent(status.agent.id, proxyPort);
      setConfigResult(result);
      if (result.success) {
        onConfigured();
      }
    } catch (e) {
      setConfigResult({ success: false, message: String(e) });
    } finally {
      setIsConfiguring(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div 
        className="bg-neutral-900 rounded-2xl border border-neutral-700 w-full max-w-lg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center"
              style={{ backgroundColor: `${status.agent.color}20` }}
            >
              <Terminal size={20} style={{ color: status.agent.color }} />
            </div>
            <div>
              <h2 className="font-semibold">Configure {status.agent.displayName}</h2>
              <p className="text-xs text-neutral-500">{status.agent.description}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-neutral-500 hover:text-white hover:bg-neutral-700 rounded-lg transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="bg-neutral-800/50 rounded-lg p-4 space-y-3">
            <h3 className="text-sm font-medium">Connection Details</h3>
            
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-neutral-500">Proxy URL</p>
                <code className="text-sm font-mono">{proxyUrl}</code>
              </div>
              <button
                onClick={copyUrl}
                className={clsx(
                  "p-2 rounded transition-colors",
                  copiedUrl ? "text-green-400 bg-green-500/10" : "text-neutral-500 hover:text-white hover:bg-neutral-700"
                )}
              >
                {copiedUrl ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-neutral-500">API Key</p>
                <code className="text-sm font-mono">{maskedKey}</code>
              </div>
              <button
                onClick={copyKey}
                className={clsx(
                  "p-2 rounded transition-colors",
                  copiedKey ? "text-green-400 bg-green-500/10" : "text-neutral-500 hover:text-white hover:bg-neutral-700"
                )}
              >
                {copiedKey ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          {status.agent.configPaths.length > 0 && (
            <div className="bg-neutral-800/50 rounded-lg p-4">
              <h3 className="text-sm font-medium mb-2">Configuration Files</h3>
              <p className="text-xs text-neutral-500 mb-2">
                Update these files to point to the proxy:
              </p>
              {status.agent.configPaths.map((path, i) => (
                <code key={i} className="block text-xs font-mono text-neutral-400 mb-1">
                  {path}
                </code>
              ))}
            </div>
          )}

          <div className="bg-neutral-800/50 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-medium">Test Connection</h3>
              <button
                onClick={runTest}
                disabled={isTesting}
                className="flex items-center gap-1 px-3 py-1.5 bg-neutral-700 hover:bg-neutral-600 rounded text-xs font-medium transition-colors disabled:opacity-50"
              >
                {isTesting ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
                Test
              </button>
            </div>
            {testResult && (
              <div className={clsx(
                "flex items-center gap-2 p-2 rounded text-xs",
                testResult.success ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"
              )}>
                {testResult.success ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                <span>{testResult.message}</span>
                {testResult.latencyMs && (
                  <span className="ml-auto font-mono text-neutral-500">{testResult.latencyMs}ms</span>
                )}
              </div>
            )}
          </div>

          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-sm font-medium text-blue-400">Auto Configure</h3>
                <p className="text-xs text-neutral-500">Automatically update config files</p>
              </div>
              <button
                onClick={runAutoConfigure}
                disabled={isConfiguring}
                className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-xs font-medium transition-colors disabled:opacity-50"
              >
                {isConfiguring ? <Loader2 size={12} className="animate-spin" /> : <Settings size={12} />}
                Configure
              </button>
            </div>
            {configResult && (
              <div className={clsx(
                "flex items-start gap-2 p-2 rounded text-xs mt-2",
                configResult.success ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"
              )}>
                {configResult.success ? <CheckCircle2 size={14} className="mt-0.5 flex-shrink-0" /> : <XCircle size={14} className="mt-0.5 flex-shrink-0" />}
                <div>
                  <span>{configResult.message}</span>
                  {configResult.configPath && (
                    <code className="block text-xs font-mono text-neutral-500 mt-1">{configResult.configPath}</code>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 p-4 border-t border-neutral-800">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-neutral-700 hover:bg-neutral-600 rounded-lg text-sm font-medium transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
