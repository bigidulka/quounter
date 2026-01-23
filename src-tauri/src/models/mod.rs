use serde::{Deserialize, Serialize};

pub const DEFAULT_PROXY_PORT: u16 = 8318;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AIProvider {
    #[serde(rename = "gemini-cli")]
    Gemini,
    Claude,
    Codex,
    Qwen,
    Iflow,
    Antigravity,
    Vertex,
    Kiro,
    #[serde(rename = "github-copilot")]
    Copilot,
    Cursor,
    Trae,
    Glm,
    Warp,
}

impl AIProvider {
    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Gemini => "Gemini CLI",
            Self::Claude => "Claude Code",
            Self::Codex => "Codex (OpenAI)",
            Self::Qwen => "Qwen Code",
            Self::Iflow => "iFlow",
            Self::Antigravity => "Antigravity",
            Self::Vertex => "Vertex AI",
            Self::Kiro => "Kiro (CodeWhisperer)",
            Self::Copilot => "GitHub Copilot",
            Self::Cursor => "Cursor",
            Self::Trae => "Trae",
            Self::Glm => "GLM",
            Self::Warp => "Warp",
        }
    }

    pub fn color(&self) -> &'static str {
        match self {
            Self::Gemini => "#4285F4",
            Self::Claude => "#D97706",
            Self::Codex => "#10A37F",
            Self::Qwen => "#7C3AED",
            Self::Iflow => "#06B6D4",
            Self::Antigravity => "#EC4899",
            Self::Vertex => "#EA4335",
            Self::Kiro => "#9046FF",
            Self::Copilot => "#238636",
            Self::Cursor => "#00D4AA",
            Self::Trae => "#00B4D8",
            Self::Glm => "#3B82F6",
            Self::Warp => "#01E5FF",
        }
    }

    pub fn supports_quota_only_mode(&self) -> bool {
        matches!(
            self,
            Self::Claude
                | Self::Codex
                | Self::Cursor
                | Self::Gemini
                | Self::Antigravity
                | Self::Copilot
                | Self::Trae
                | Self::Glm
                | Self::Warp
        )
    }

    pub fn is_quota_tracking_only(&self) -> bool {
        matches!(self, Self::Cursor | Self::Trae | Self::Warp)
    }

    pub fn all() -> &'static [AIProvider] {
        &[
            Self::Gemini,
            Self::Claude,
            Self::Codex,
            Self::Qwen,
            Self::Iflow,
            Self::Antigravity,
            Self::Vertex,
            Self::Kiro,
            Self::Copilot,
            Self::Cursor,
            Self::Trae,
            Self::Glm,
            Self::Warp,
        ]
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ProxyStatus {
    pub running: bool,
    pub port: u16,
}

impl ProxyStatus {
    pub fn new() -> Self {
        Self {
            running: false,
            port: DEFAULT_PROXY_PORT,
        }
    }

    pub fn endpoint(&self) -> String {
        format!("http://localhost:{}/v1", self.port)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthFile {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub label: Option<String>,
    pub status: String,
    #[serde(rename = "status_message")]
    pub status_message: Option<String>,
    pub disabled: bool,
    pub unavailable: bool,
    #[serde(rename = "runtime_only")]
    pub runtime_only: Option<bool>,
    pub source: Option<String>,
    pub path: Option<String>,
    pub email: Option<String>,
    #[serde(rename = "account_type")]
    pub account_type: Option<String>,
    pub account: Option<String>,
    #[serde(rename = "auth_index")]
    pub auth_index: Option<String>,
    #[serde(rename = "created_at")]
    pub created_at: Option<String>,
    #[serde(rename = "updated_at")]
    pub updated_at: Option<String>,
    #[serde(rename = "last_refresh")]
    pub last_refresh: Option<String>,
}

impl AuthFile {
    pub fn provider_type(&self) -> Option<AIProvider> {
        let provider_str = if self.provider == "copilot" {
            "github-copilot"
        } else {
            &self.provider
        };
        serde_json::from_value(serde_json::Value::String(provider_str.to_string())).ok()
    }

    pub fn is_ready(&self) -> bool {
        self.status == "ready" && !self.disabled && !self.unavailable
    }

    pub fn quota_lookup_key(&self) -> String {
        if let Some(ref email) = self.email {
            if !email.is_empty() {
                return email.clone();
            }
        }
        if let Some(ref account) = self.account {
            if !account.is_empty() {
                return account.clone();
            }
        }
        let mut key = self.name.clone();
        if key.starts_with("github-copilot-") {
            key = key
                .strip_prefix("github-copilot-")
                .unwrap_or(&key)
                .to_string();
        }
        if key.ends_with(".json") {
            key = key.strip_suffix(".json").unwrap_or(&key).to_string();
        }
        key
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthFilesResponse {
    pub files: Vec<AuthFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsageStats {
    pub usage: Option<UsageData>,
    #[serde(rename = "failed_requests")]
    pub failed_requests: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsageData {
    #[serde(rename = "total_requests")]
    pub total_requests: Option<i32>,
    #[serde(rename = "success_count")]
    pub success_count: Option<i32>,
    #[serde(rename = "failure_count")]
    pub failure_count: Option<i32>,
    #[serde(rename = "total_tokens")]
    pub total_tokens: Option<i64>,
    #[serde(rename = "input_tokens")]
    pub input_tokens: Option<i64>,
    #[serde(rename = "output_tokens")]
    pub output_tokens: Option<i64>,
    pub apis: Option<std::collections::HashMap<String, APISnapshot>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct APISnapshot {
    #[serde(rename = "total_requests")]
    pub total_requests: Option<i64>,
    #[serde(rename = "total_tokens")]
    pub total_tokens: Option<i64>,
    pub models: Option<std::collections::HashMap<String, ModelSnapshot>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelSnapshot {
    #[serde(rename = "total_requests")]
    pub total_requests: Option<i64>,
    #[serde(rename = "total_tokens")]
    pub total_tokens: Option<i64>,
    pub details: Option<Vec<RequestDetail>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RequestDetail {
    pub timestamp: Option<String>,
    pub source: Option<String>,
    #[serde(rename = "auth_index")]
    pub auth_index: Option<String>,
    pub tokens: Option<TokenStats>,
    pub failed: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TokenStats {
    #[serde(rename = "input_tokens")]
    pub input_tokens: Option<i64>,
    #[serde(rename = "output_tokens")]
    pub output_tokens: Option<i64>,
    #[serde(rename = "reasoning_tokens")]
    pub reasoning_tokens: Option<i64>,
    #[serde(rename = "cached_tokens")]
    pub cached_tokens: Option<i64>,
    #[serde(rename = "total_tokens")]
    pub total_tokens: Option<i64>,
}

impl UsageData {
    pub fn success_rate(&self) -> f64 {
        match (self.total_requests, self.success_count) {
            (Some(total), Some(success)) if total > 0 => (success as f64 / total as f64) * 100.0,
            _ => 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct APIKeysResponse {
    #[serde(rename = "api-keys")]
    pub api_keys: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum NavigationPage {
    Dashboard,
    Quota,
    Providers,
    Fallback,
    Agents,
    ApiKeys,
    Logs,
    Settings,
    About,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RoutingStrategy {
    RoundRobin,
    FillFirst,
}

impl Default for RoutingStrategy {
    fn default() -> Self {
        Self::RoundRobin
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FallbackEntry {
    pub id: String,
    pub provider: String,
    #[serde(rename = "modelId")]
    pub model_id: String,
    pub priority: i32,
    #[serde(default)]
    pub fork: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VirtualModel {
    pub id: String,
    pub name: String,
    #[serde(rename = "fallbackEntries")]
    pub fallback_entries: Vec<FallbackEntry>,
    #[serde(rename = "isEnabled")]
    pub is_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FallbackConfiguration {
    #[serde(rename = "isEnabled")]
    pub is_enabled: bool,
    #[serde(rename = "virtualModels")]
    pub virtual_models: Vec<VirtualModel>,
}

impl Default for FallbackConfiguration {
    fn default() -> Self {
        Self {
            is_enabled: false,
            virtual_models: vec![],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FallbackRouteState {
    #[serde(rename = "virtualModelName")]
    pub virtual_model_name: String,
    #[serde(rename = "currentEntryIndex")]
    pub current_entry_index: i32,
    #[serde(rename = "currentEntry")]
    pub current_entry: FallbackEntry,
    #[serde(rename = "totalEntries")]
    pub total_entries: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AvailableModel {
    pub provider: String,
    #[serde(rename = "modelId")]
    pub model_id: String,
    #[serde(rename = "displayName")]
    pub display_name: String,
}

// MARK: - CLI Agent Types

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CLIAgent {
    ClaudeCode,
    Codex,
    GeminiCli,
    Amp,
    Opencode,
    FactoryDroid,
}

impl CLIAgent {
    pub fn all() -> &'static [CLIAgent] {
        &[
            Self::ClaudeCode,
            Self::Codex,
            Self::GeminiCli,
            Self::Amp,
            Self::Opencode,
            Self::FactoryDroid,
        ]
    }

    pub fn id(&self) -> &'static str {
        match self {
            Self::ClaudeCode => "claude-code",
            Self::Codex => "codex",
            Self::GeminiCli => "gemini-cli",
            Self::Amp => "amp",
            Self::Opencode => "opencode",
            Self::FactoryDroid => "factory-droid",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Self::ClaudeCode => "Claude Code",
            Self::Codex => "Codex CLI",
            Self::GeminiCli => "Gemini CLI",
            Self::Amp => "Amp CLI",
            Self::Opencode => "OpenCode",
            Self::FactoryDroid => "Factory Droid",
        }
    }

    pub fn description(&self) -> &'static str {
        match self {
            Self::ClaudeCode => "Anthropic's official CLI for Claude models",
            Self::Codex => "OpenAI's Codex CLI for GPT-5 models",
            Self::GeminiCli => "Google's Gemini CLI for Gemini models",
            Self::Amp => "Sourcegraph's Amp coding assistant",
            Self::Opencode => "The open source AI coding agent",
            Self::FactoryDroid => "Factory's AI coding agent",
        }
    }

    pub fn binary_names(&self) -> &'static [&'static str] {
        match self {
            Self::ClaudeCode => &["claude"],
            Self::Codex => &["codex"],
            Self::GeminiCli => &["gemini"],
            Self::Amp => &["amp"],
            Self::Opencode => &["opencode", "oc"],
            Self::FactoryDroid => &["droid", "factory-droid", "fd"],
        }
    }

    pub fn config_paths(&self) -> &'static [&'static str] {
        match self {
            Self::ClaudeCode => &["~/.claude/settings.json"],
            Self::Codex => &["~/.codex/config.toml", "~/.codex/auth.json"],
            Self::GeminiCli => &[],
            Self::Amp => &[
                "~/.config/amp/settings.json",
                "~/.local/share/amp/secrets.json",
            ],
            Self::Opencode => &["~/.config/opencode/opencode.json"],
            Self::FactoryDroid => &["~/.factory/config.json"],
        }
    }

    pub fn docs_url(&self) -> &'static str {
        match self {
            Self::ClaudeCode => "https://docs.anthropic.com/en/docs/claude-code",
            Self::Codex => "https://github.com/openai/codex",
            Self::GeminiCli => "https://github.com/google-gemini/gemini-cli",
            Self::Amp => "https://ampcode.com/manual",
            Self::Opencode => "https://github.com/sst/opencode",
            Self::FactoryDroid => "https://github.com/github/github-spark",
        }
    }

    pub fn color(&self) -> &'static str {
        match self {
            Self::ClaudeCode => "#D97706",
            Self::Codex => "#10A37F",
            Self::GeminiCli => "#4285F4",
            Self::Amp => "#FF5543",
            Self::Opencode => "#8B5CF6",
            Self::FactoryDroid => "#238636",
        }
    }

    pub fn config_type(&self) -> AgentConfigType {
        match self {
            Self::ClaudeCode => AgentConfigType::Both,
            Self::Codex => AgentConfigType::File,
            Self::GeminiCli => AgentConfigType::Environment,
            Self::Amp => AgentConfigType::Both,
            Self::Opencode => AgentConfigType::File,
            Self::FactoryDroid => AgentConfigType::File,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentConfigType {
    Environment,
    File,
    Both,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentStatus {
    pub agent: CLIAgent,
    pub installed: bool,
    pub configured: bool,
    #[serde(rename = "binaryPath")]
    pub binary_path: Option<String>,
    pub version: Option<String>,
    #[serde(rename = "lastConfigured")]
    pub last_configured: Option<String>,
}
