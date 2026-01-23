import { invoke } from "@tauri-apps/api/core";
import { PROVIDER_IDS } from "./providers";

export interface ProxyStatus {
  running: boolean;
  port: number;
}

export interface AuthFile {
  id: string;
  name: string;
  provider: string;
  label?: string;
  status: string;
  status_message?: string;
  disabled: boolean;
  unavailable: boolean;
  runtime_only?: boolean;
  source?: string;
  path?: string;
  email?: string;
  account_type?: string;
  account?: string;
  auth_index?: string;
  created_at?: string;
  updated_at?: string;
  last_refresh?: string;
}

export interface UsageStats {
  usage?: {
    total_requests?: number;
    success_count?: number;
    failure_count?: number;
    total_tokens?: number;
    input_tokens?: number;
    output_tokens?: number;
  };
  failed_requests?: number;
}

export interface Provider {
  id: string;
  displayName: string;
  color: string;
  supportsQuotaOnlyMode: boolean;
  isQuotaTrackingOnly: boolean;
}

export async function getProxyStatus(): Promise<ProxyStatus> {
  return invoke("get_proxy_status");
}

export async function startProxy(): Promise<void> {
  return invoke("start_proxy");
}

export async function stopProxy(): Promise<void> {
  return invoke("stop_proxy");
}

export async function toggleProxy(): Promise<ProxyStatus> {
  return invoke("toggle_proxy");
}

export async function isBinaryInstalled(): Promise<boolean> {
  return invoke("is_binary_installed");
}

export async function downloadBinary(): Promise<void> {
  return invoke("download_binary");
}

export async function restartProxy(): Promise<ProxyStatus> {
  return invoke("restart_proxy");
}

export interface BinaryVersionInfo {
  currentVersion: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
}

export async function checkBinaryUpdate(): Promise<BinaryVersionInfo> {
  return invoke("check_binary_update");
}

export async function updateBinary(): Promise<void> {
  return invoke("update_binary");
}

export async function fetchAuthFiles(): Promise<AuthFile[]> {
  return invoke("fetch_auth_files");
}

export interface LocalAuthFile {
  id: string;
  name: string;
  provider: string;
  email?: string;
  account?: string;
  status: string;
  disabled: boolean;
  path: string;
}

export async function scanLocalAuthFiles(): Promise<LocalAuthFile[]> {
  return invoke("scan_local_auth_files");
}

export async function fetchUsageStats(): Promise<UsageStats> {
  return invoke("fetch_usage_stats");
}

export async function deleteAuthFile(name: string): Promise<void> {
  return invoke("delete_auth_file", { name });
}

export async function toggleAuthFile(name: string, disable: boolean): Promise<void> {
  return invoke("toggle_auth_file", { name, disable });
}

export async function fetchApiKeys(): Promise<string[]> {
  return invoke("fetch_api_keys");
}

export async function addApiKey(key: string): Promise<void> {
  return invoke("add_api_key", { key });
}

export async function deleteApiKey(key: string): Promise<void> {
  return invoke("delete_api_key", { key });
}

export async function updateApiKey(oldKey: string, newKey: string): Promise<void> {
  return invoke("update_api_key", { oldKey, newKey });
}

export async function setRoutingStrategy(strategy: string): Promise<void> {
  return invoke("set_routing_strategy", { strategy });
}

export async function getRoutingStrategy(): Promise<string> {
  return invoke("get_routing_strategy");
}

export interface FallbackConfig {
  switchProject?: boolean;
  switchPreviewModel?: boolean;
  requestRetry?: number;
  maxRetryInterval?: number;
}

export async function getFallbackConfig(): Promise<FallbackConfig> {
  return invoke("get_fallback_config");
}

export async function setFallbackConfig(config: FallbackConfig): Promise<void> {
  return invoke("set_fallback_config", { config });
}

export async function getAllProviders(): Promise<Provider[]> {
  return invoke("get_all_providers");
}

export interface ModelQuota {
  name: string;
  used: number;
  limit: number;
  percentage: number;
  reset_at?: string;
  reset_at_full?: string;
  percentage_after_first_reset?: number;
  unlimited?: boolean;
}

export interface SubscriptionInfo {
  tier?: string;
  status?: string;
  billing_cycle?: string;
  expires_at?: string;
}

export interface QuotaInfo {
  provider: string;
  account: string;
  models: ModelQuota[];
  plan_type?: string;
  subscription_info?: SubscriptionInfo;
  token_expiry?: string;
}

export async function fetchDirectQuotas(): Promise<QuotaInfo[]> {
  return invoke("fetch_direct_quotas");
}

export interface AuthResponse {
  success: boolean;
  message: string;
  deviceCode?: string;
  verificationUrl?: string;
  completed?: boolean;
}

export type AuthProviderType = 
  | "gemini"
  | "claude"
  | "codex"
  | "qwen"
  | "iflow"
  | "antigravity"
  | "copilot"
  | "kiro";

export type KiroAuthMethod = 
  | "google"
  | "aws-login"
  | "aws-auth-code"
  | "import";

export async function authenticate(provider: AuthProviderType): Promise<AuthResponse> {
  return invoke("authenticate", { provider });
}

export async function authenticateKiro(method: KiroAuthMethod): Promise<AuthResponse> {
  return invoke("authenticate_kiro", { method });
}

export type OAuthProviderType = 
  | "codex"
  | "anthropic"
  | "antigravity"
  | "gemini-cli"
  | "qwen"
  | "iflow"
  | "copilot";

export interface OAuthStartResult {
  url: string;
  state?: string;
  status?: string;
}

export interface OAuthStatusResult {
  status: "ok" | "wait" | "error";
  error?: string;
}

export interface OAuthCallbackResult {
  status: string;
  error?: string;
}

export async function startOAuth(provider: OAuthProviderType, projectId?: string): Promise<OAuthStartResult> {
  return invoke("start_oauth", { provider, projectId });
}

export async function getOAuthStatus(oauthState: string): Promise<OAuthStatusResult> {
  return invoke("get_oauth_status", { oauthState });
}

export async function submitOAuthCallback(provider: OAuthProviderType, redirectUrl: string): Promise<OAuthCallbackResult> {
  return invoke("submit_oauth_callback", { provider, redirectUrl });
}

export interface LogsResponse {
  lines?: string[];
  lineCount?: number;
  latestTimestamp?: number;
}

export async function fetchLogs(after?: number): Promise<LogsResponse> {
  return invoke("fetch_logs", { after });
}

export async function clearLogs(): Promise<void> {
  return invoke("clear_logs");
}

export async function setDebugMode(enabled: boolean): Promise<void> {
  return invoke("set_debug_mode", { enabled });
}

export interface RequestLogEntry {
  id: string;
  timestamp: string;
  method: string;
  endpoint: string;
  provider?: string;
  model?: string;
  source?: string;
  authIndex?: string;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedTokens?: number;
  totalTokens?: number;
  statusCode?: number;
  failed?: boolean;
  errorMessage?: string;
}

export interface RequestHistoryStats {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}

export interface RequestHistoryResponse {
  entries?: RequestLogEntry[];
  stats?: RequestHistoryStats;
}

export async function fetchRequestHistory(): Promise<RequestHistoryResponse> {
  return invoke("fetch_request_history");
}

export async function clearRequestHistory(): Promise<void> {
  return invoke("clear_request_history");
}

export interface FallbackEntry {
  id: string;
  provider: string;
  modelId: string;
  priority: number;
}

export interface VirtualModel {
  id: string;
  name: string;
  fallbackEntries: FallbackEntry[];
  isEnabled: boolean;
}

export interface FallbackConfiguration {
  isEnabled: boolean;
  virtualModels: VirtualModel[];
}

export interface FallbackRouteState {
  virtualModelName: string;
  currentEntryIndex: number;
  currentEntry: FallbackEntry;
  totalEntries: number;
}

export interface AvailableModel {
  provider: string;
  modelId: string;
  displayName: string;
}

export async function getVirtualModels(): Promise<FallbackConfiguration> {
  return invoke("get_virtual_models");
}

export async function setVirtualModelsEnabled(enabled: boolean): Promise<void> {
  return invoke("set_virtual_models_enabled", { enabled });
}

export async function addVirtualModel(name: string): Promise<VirtualModel | null> {
  return invoke("add_virtual_model", { name });
}

export async function removeVirtualModel(id: string): Promise<void> {
  return invoke("remove_virtual_model", { id });
}

export async function renameVirtualModel(id: string, newName: string): Promise<boolean> {
  return invoke("rename_virtual_model", { id, newName });
}

export async function toggleVirtualModel(id: string): Promise<void> {
  return invoke("toggle_virtual_model", { id });
}

export async function addFallbackEntry(
  modelId: string,
  provider: string,
  targetModelId: string
): Promise<void> {
  return invoke("add_fallback_entry", { modelId, provider, targetModelId });
}

export async function removeFallbackEntry(modelId: string, entryId: string): Promise<void> {
  return invoke("remove_fallback_entry", { modelId, entryId });
}

export async function moveFallbackEntry(
  modelId: string,
  fromIndex: number,
  toIndex: number
): Promise<void> {
  return invoke("move_fallback_entry", { modelId, fromIndex, toIndex });
}

export async function getActiveRouteStates(): Promise<FallbackRouteState[]> {
  return invoke("get_active_route_states");
}

export async function clearAllRouteStates(): Promise<void> {
  return invoke("clear_all_route_states");
}

export async function syncVirtualModelsToProxy(): Promise<void> {
  return invoke("sync_virtual_models_to_proxy");
}

export async function getAvailableModels(): Promise<AvailableModel[]> {
  return invoke("get_available_models");
}

export interface CLIAgentInfo {
  id: string;
  displayName: string;
  description: string;
  binaryNames: string[];
  configPaths: string[];
  docsUrl: string;
  color: string;
  configType: "environment" | "file" | "both";
}

export interface DetectedAgent {
  agent: CLIAgentInfo;
  installed: boolean;
  configured: boolean;
  binaryPath?: string;
  version?: string;
  lastConfigured?: string;
}

export async function detectAgents(): Promise<DetectedAgent[]> {
  const result = await invoke<RawAgentStatus[]>("detect_agents");
  return result.map(mapAgentStatus);
}

interface RawAgentStatus {
  agent: string;
  installed: boolean;
  configured: boolean;
  binaryPath?: string;
  version?: string;
  lastConfigured?: string;
}

const AGENT_INFO: Record<string, CLIAgentInfo> = {
  "claude-code": {
    id: "claude-code",
    displayName: "Claude Code",
    description: "Anthropic's official CLI for Claude models",
    binaryNames: ["claude"],
    configPaths: ["~/.claude/settings.json"],
    docsUrl: "https://docs.anthropic.com/en/docs/agents-and-tools/claude-code/overview",
    color: "#D97706",
    configType: "both",
  },
  [PROVIDER_IDS.CODEX]: {
    id: PROVIDER_IDS.CODEX,
    displayName: "Codex CLI",
    description: "OpenAI's Codex CLI",
    binaryNames: ["codex"],
    configPaths: ["~/.codex/config.toml", "~/.codex/auth.json"],
    docsUrl: "https://github.com/openai/codex",
    color: "#10A37F",
    configType: "file",
  },
  [PROVIDER_IDS.GEMINI_CLI]: {
    id: PROVIDER_IDS.GEMINI_CLI,
    displayName: "Gemini CLI",
    description: "Google's Gemini CLI for Gemini models",
    binaryNames: ["gemini"],
    configPaths: [],
    docsUrl: "https://github.com/google-gemini/gemini-cli",
    color: "#4285F4",
    configType: "environment",
  },
  "amp": {
    id: "amp",
    displayName: "Amp CLI",
    description: "Sourcegraph's Amp coding assistant",
    binaryNames: ["amp"],
    configPaths: ["~/.config/amp/settings.json", "~/.local/share/amp/secrets.json"],
    docsUrl: "https://ampcode.com/docs",
    color: "#FF5543",
    configType: "both",
  },
  "opencode": {
    id: "opencode",
    displayName: "OpenCode",
    description: "The open source AI coding agent",
    binaryNames: ["opencode", "oc"],
    configPaths: ["~/.config/opencode/opencode.json"],
    docsUrl: "https://opencode.ai/docs",
    color: "#8B5CF6",
    configType: "file",
  },
  "factory-droid": {
    id: "factory-droid",
    displayName: "Factory Droid",
    description: "Factory's AI coding agent",
    binaryNames: ["droid", "factory-droid", "fd"],
    configPaths: ["~/.factory/config.json"],
    docsUrl: "https://docs.factory.ai/droid/overview",
    color: "#238636",
    configType: "file",
  },
};

function mapAgentStatus(raw: RawAgentStatus): DetectedAgent {
  const agentId = typeof raw.agent === "string" ? raw.agent : (raw.agent as unknown as { id: string }).id || raw.agent;
  const info = AGENT_INFO[agentId] || {
    id: agentId,
    displayName: agentId,
    description: "",
    binaryNames: [],
    configPaths: [],
    docsUrl: "",
    color: "#666666",
    configType: "file" as const,
  };
  return {
    agent: info,
    installed: raw.installed,
    configured: raw.configured,
    binaryPath: raw.binaryPath,
    version: raw.version,
    lastConfigured: raw.lastConfigured,
  };
}

export interface ConfigurationResult {
  success: boolean;
  message: string;
  configPath?: string;
  backupPath?: string;
}

export async function configureAgent(agentId: string, port: number): Promise<ConfigurationResult> {
  return invoke("configure_agent", { agentId, port });
}

export async function openAgentConfig(agentId: string): Promise<void> {
  return invoke("open_agent_config", { agentId });
}

export async function getAgentConfigPath(agentId: string): Promise<string | null> {
  return invoke("get_agent_config_path", { agentId });
}

export interface ProxyConfig {
  proxy_url?: string;
  request_retry?: number;
  max_retry_interval?: number;
  logging_to_file?: boolean;
  request_log?: boolean;
  debug?: boolean;
  quota_exceeded?: {
    switch_project?: boolean;
    switch_preview_model?: boolean;
  };
  routing?: {
    strategy?: string;
  };
  streaming?: {
    keepalive_seconds?: number;
    bootstrap_retries?: number;
  };
  force_model_prefix?: boolean;
}

export async function getProxyConfig(): Promise<ProxyConfig | null> {
  return invoke("get_proxy_config");
}

export async function setProxyURL(url: string): Promise<void> {
  return invoke("set_proxy_url", { url });
}

export async function deleteProxyURL(): Promise<void> {
  return invoke("delete_proxy_url");
}

export async function setQuotaExceededSwitchProject(enabled: boolean): Promise<void> {
  return invoke("set_quota_exceeded_switch_project", { enabled });
}

export async function setQuotaExceededSwitchPreviewModel(enabled: boolean): Promise<void> {
  return invoke("set_quota_exceeded_switch_preview_model", { enabled });
}

export async function setRequestRetry(count: number): Promise<void> {
  return invoke("set_request_retry", { count });
}

export async function setMaxRetryInterval(seconds: number): Promise<void> {
  return invoke("set_max_retry_interval", { seconds });
}

export async function setLoggingToFile(enabled: boolean): Promise<void> {
  return invoke("set_logging_to_file", { enabled });
}

export async function setRequestLog(enabled: boolean): Promise<void> {
  return invoke("set_request_log", { enabled });
}

export async function setStreamingKeepalive(seconds: number): Promise<void> {
  return invoke("set_streaming_keepalive", { seconds });
}

export async function setStreamingBootstrapRetries(retries: number): Promise<void> {
  return invoke("set_streaming_bootstrap_retries", { retries });
}

export async function setForceModelPrefix(enabled: boolean): Promise<void> {
  return invoke("set_force_model_prefix", { enabled });
}

export interface TestConnectionResult {
  success: boolean;
  message: string;
  latencyMs?: number;
}

export async function testProxyConnection(): Promise<TestConnectionResult> {
  return invoke("test_proxy_connection");
}

export async function testUpstreamProxy(url: string): Promise<TestConnectionResult> {
  return invoke("test_upstream_proxy", { url });
}

export async function setProxyPort(port: number): Promise<void> {
  return invoke("set_proxy_port", { port });
}

export async function getProxyPort(): Promise<number> {
  return invoke("get_proxy_port");
}

export async function regenerateManagementKey(): Promise<string> {
  return invoke("regenerate_management_key");
}

export async function getManagementKey(): Promise<string> {
  return invoke("get_management_key");
}

export async function updateTrayMenu(): Promise<void> {
  return invoke("update_tray_menu");
}

// Models API
export interface CLIProxyModel {
  id: string;
  object: string;
  created: number;
  owned_by: string;
}

export interface ModelsListResponse {
  data: CLIProxyModel[];
  object: string;
}

export async function fetchAvailableModels(): Promise<CLIProxyModel[]> {
  return invoke("fetch_available_models");
}
