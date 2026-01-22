use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use thiserror::Error;

use crate::models::{AuthFile, AuthFilesResponse, UsageStats, APIKeysResponse};

#[derive(Error, Debug)]
pub enum ApiError {
    #[error("Invalid URL")]
    InvalidUrl,
    #[error("HTTP error: {0}")]
    HttpError(u16),
    #[error("Connection error: {0}")]
    ConnectionError(String),
    #[error("Request error: {0}")]
    RequestError(#[from] reqwest::Error),
    #[error("JSON error: {0}")]
    JsonError(#[from] serde_json::Error),
}

pub struct ManagementAPIClient {
    base_url: String,
    auth_key: String,
    client: Client,
    is_remote: bool,
}

impl ManagementAPIClient {
    pub fn new_local(base_url: String, auth_key: String) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .expect("Failed to create HTTP client");

        Self {
            base_url,
            auth_key,
            client,
            is_remote: false,
        }
    }

    pub fn new_remote(base_url: String, auth_key: String, timeout_secs: u64) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(timeout_secs))
            .build()
            .expect("Failed to create HTTP client");

        Self {
            base_url,
            auth_key,
            client,
            is_remote: true,
        }
    }

    async fn make_request(&self, endpoint: &str, method: &str, body: Option<serde_json::Value>) -> Result<String, ApiError> {
        let url = format!("{}{}", self.base_url, endpoint);
        log::info!("[ManagementAPI] {} {} (auth_key={}...)", method, url, &self.auth_key.chars().take(8).collect::<String>());
        
        let mut request = match method {
            "GET" => self.client.get(&url),
            "POST" => self.client.post(&url),
            "PUT" => self.client.put(&url),
            "PATCH" => self.client.patch(&url),
            "DELETE" => self.client.delete(&url),
            _ => self.client.get(&url),
        };

        request = request
            .header("Authorization", format!("Bearer {}", self.auth_key))
            .header("Content-Type", "application/json")
            .header("Connection", "close");

        if let Some(body_data) = body {
            request = request.json(&body_data);
        }

        let response = request.send().await?;
        let status = response.status().as_u16();

        if !(200..=299).contains(&status) {
            let error_body = response.text().await.unwrap_or_default();
            log::error!("[ManagementAPI] HTTP {} for {} - body: {}", status, url, error_body);
            return Err(ApiError::HttpError(status));
        }

        let response_text = response.text().await?;
        log::debug!("[ManagementAPI] Response: {}", &response_text.chars().take(200).collect::<String>());
        Ok(response_text)
    }

    pub async fn fetch_auth_files(&self) -> Result<Vec<AuthFile>, ApiError> {
        let data = self.make_request("/auth-files", "GET", None).await?;
        let response: AuthFilesResponse = serde_json::from_str(&data)?;
        Ok(response.files)
    }

    pub async fn delete_auth_file(&self, name: &str) -> Result<(), ApiError> {
        let endpoint = format!("/auth-files?name={}", name);
        self.make_request(&endpoint, "DELETE", None).await?;
        Ok(())
    }

    pub async fn fetch_usage_stats(&self) -> Result<UsageStats, ApiError> {
        let data = self.make_request("/usage", "GET", None).await?;
        Ok(serde_json::from_str(&data)?)
    }

    pub async fn fetch_api_keys(&self) -> Result<Vec<String>, ApiError> {
        let data = self.make_request("/api-keys", "GET", None).await?;
        let response: APIKeysResponse = serde_json::from_str(&data)?;
        Ok(response.api_keys)
    }

    pub async fn add_api_key(&self, key: &str) -> Result<(), ApiError> {
        let mut keys = self.fetch_api_keys().await?;
        keys.push(key.to_string());
        self.replace_api_keys(&keys).await
    }

    pub async fn replace_api_keys(&self, keys: &[String]) -> Result<(), ApiError> {
        let body = serde_json::to_value(keys)?;
        self.make_request("/api-keys", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn delete_api_key(&self, value: &str) -> Result<(), ApiError> {
        let endpoint = format!("/api-keys?value={}", urlencoding::encode(value));
        self.make_request(&endpoint, "DELETE", None).await?;
        Ok(())
    }

    pub async fn update_api_key(&self, old: &str, new: &str) -> Result<(), ApiError> {
        let body = serde_json::json!({ "old": old, "new": new });
        self.make_request("/api-keys", "PATCH", Some(body)).await?;
        Ok(())
    }

    pub async fn set_routing_strategy(&self, strategy: &str) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": strategy });
        match self.make_request("/routing/strategy", "PUT", Some(body.clone())).await {
            Ok(_) => Ok(()),
            Err(ApiError::HttpError(404)) => {
                let legacy_body = serde_json::json!({ "strategy": strategy });
                self.make_request("/routing", "PUT", Some(legacy_body)).await?;
                Ok(())
            }
            Err(e) => Err(e),
        }
    }

    pub async fn get_routing_strategy(&self) -> Result<String, ApiError> {
        let data = match self.make_request("/routing/strategy", "GET", None).await {
            Ok(d) => d,
            Err(ApiError::HttpError(404)) => {
                self.make_request("/routing", "GET", None).await?
            }
            Err(e) => return Err(e),
        };
        
        let response: RoutingStrategyResponse = serde_json::from_str(&data)?;
        Ok(response.strategy)
    }

    pub async fn fetch_config(&self) -> Result<ProxyConfigResponse, ApiError> {
        let data = self.make_request("/config", "GET", None).await?;
        Ok(serde_json::from_str(&data)?)
    }

    pub async fn set_quota_exceeded_switch_project(&self, enabled: bool) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": enabled });
        self.make_request("/quota-exceeded/switch-project", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn set_quota_exceeded_switch_preview_model(&self, enabled: bool) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": enabled });
        self.make_request("/quota-exceeded/switch-preview-model", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn set_request_retry(&self, count: i32) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": count });
        self.make_request("/request-retry", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn set_max_retry_interval(&self, seconds: i32) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": seconds });
        self.make_request("/max-retry-interval", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn set_debug(&self, enabled: bool) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": enabled });
        self.make_request("/debug", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn set_logging_to_file(&self, enabled: bool) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": enabled });
        self.make_request("/logging-to-file", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn set_request_log(&self, enabled: bool) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": enabled });
        self.make_request("/request-log", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn set_proxy_url(&self, url: &str) -> Result<(), ApiError> {
        let body = serde_json::json!({ "value": url });
        self.make_request("/proxy-url", "PUT", Some(body)).await?;
        Ok(())
    }

    pub async fn delete_proxy_url(&self) -> Result<(), ApiError> {
        self.make_request("/proxy-url", "DELETE", None).await?;
        Ok(())
    }

    pub async fn check_proxy_responding(&self) -> bool {
        self.make_request("/debug", "GET", None).await.is_ok()
    }

    pub async fn fetch_logs(&self, after: Option<i64>) -> Result<LogsResponse, ApiError> {
        let endpoint = match after {
            Some(ts) => format!("/logs?after={}", ts),
            None => "/logs".to_string(),
        };
        let data = self.make_request(&endpoint, "GET", None).await?;
        Ok(serde_json::from_str(&data)?)
    }

    pub async fn clear_logs(&self) -> Result<(), ApiError> {
        self.make_request("/logs", "DELETE", None).await?;
        Ok(())
    }

    pub fn is_remote(&self) -> bool {
        self.is_remote
    }
}

#[derive(Debug, Deserialize)]
struct RoutingStrategyResponse {
    #[serde(alias = "value")]
    strategy: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProxyConfigResponse {
    #[serde(rename = "proxy-url")]
    pub proxy_url: Option<String>,
    #[serde(rename = "request-retry")]
    pub request_retry: Option<i32>,
    #[serde(rename = "max-retry-interval")]
    pub max_retry_interval: Option<i32>,
    #[serde(rename = "logging-to-file")]
    pub logging_to_file: Option<bool>,
    #[serde(rename = "request-log")]
    pub request_log: Option<bool>,
    pub debug: Option<bool>,
    #[serde(rename = "quota-exceeded")]
    pub quota_exceeded: Option<QuotaExceededConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuotaExceededConfig {
    #[serde(rename = "switch-project")]
    pub switch_project: Option<bool>,
    #[serde(rename = "switch-preview-model")]
    pub switch_preview_model: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogsResponse {
    pub lines: Option<Vec<String>>,
    #[serde(rename = "line-count")]
    pub line_count: Option<i32>,
    #[serde(rename = "latest-timestamp")]
    pub latest_timestamp: Option<i64>,
}

// ==================== OAuth API ====================

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum OAuthProvider {
    Codex,
    Anthropic,
    Antigravity,
    GeminiCli,
    Qwen,
    Iflow,
    Copilot,
}

impl OAuthProvider {
    pub fn endpoint_name(&self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::Anthropic => "anthropic",
            Self::Antigravity => "antigravity",
            Self::GeminiCli => "gemini-cli",
            Self::Qwen => "qwen",
            Self::Iflow => "iflow",
            Self::Copilot => "github-copilot",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Codex => "OpenAI Codex",
            Self::Anthropic => "Claude Code",
            Self::Antigravity => "Antigravity",
            Self::GeminiCli => "Gemini CLI",
            Self::Qwen => "Qwen Code",
            Self::Iflow => "iFlow",
            Self::Copilot => "GitHub Copilot",
        }
    }

    pub fn from_string(s: &str) -> Option<Self> {
        match s.to_lowercase().as_str() {
            "codex" => Some(Self::Codex),
            "anthropic" | "claude" => Some(Self::Anthropic),
            "antigravity" => Some(Self::Antigravity),
            "gemini-cli" | "gemini" => Some(Self::GeminiCli),
            "qwen" => Some(Self::Qwen),
            "iflow" => Some(Self::Iflow),
            "copilot" | "github-copilot" | "ghcp" => Some(Self::Copilot),
            _ => None,
        }
    }
    
    pub fn is_device_code_flow(&self) -> bool {
        matches!(self, Self::Copilot | Self::Qwen)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OAuthStartResponse {
    pub url: String,
    pub state: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OAuthStatusResponse {
    pub status: String, // "ok", "wait", "error"
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OAuthCallbackRequest {
    pub provider: String,
    pub redirect_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OAuthCallbackResponse {
    pub status: String,
    pub error: Option<String>,
}

impl ManagementAPIClient {
    /// Start OAuth flow for a provider
    /// Returns the auth URL and state for tracking
    pub async fn start_oauth(&self, provider: OAuthProvider, project_id: Option<&str>) -> Result<OAuthStartResponse, ApiError> {
        let mut endpoint = format!("/{}-auth-url?is_webui=true", provider.endpoint_name());
        
        if let Some(pid) = project_id {
            if provider == OAuthProvider::GeminiCli {
                endpoint = format!("{}&project_id={}", endpoint, urlencoding::encode(pid));
            }
        }
        
        let data = self.make_request(&endpoint, "GET", None).await?;
        Ok(serde_json::from_str(&data)?)
    }

    /// Poll OAuth status by state
    pub async fn get_oauth_status(&self, state: &str) -> Result<OAuthStatusResponse, ApiError> {
        let endpoint = format!("/get-auth-status?state={}", urlencoding::encode(state));
        let data = self.make_request(&endpoint, "GET", None).await?;
        Ok(serde_json::from_str(&data)?)
    }

    /// Submit OAuth callback URL (when user completes auth in browser)
    pub async fn submit_oauth_callback(&self, provider: OAuthProvider, redirect_url: &str) -> Result<OAuthCallbackResponse, ApiError> {
        // Map provider for callback endpoint
        let callback_provider = match provider {
            OAuthProvider::GeminiCli => "gemini",
            _ => provider.endpoint_name(),
        };

        let body = serde_json::json!({
            "provider": callback_provider,
            "redirect_url": redirect_url
        });

        let data = self.make_request("/oauth-callback", "POST", Some(body)).await?;
        Ok(serde_json::from_str(&data)?)
    }

    /// iFlow cookie authentication
    pub async fn iflow_cookie_auth(&self, cookie: &str) -> Result<serde_json::Value, ApiError> {
        let body = serde_json::json!({ "cookie": cookie });
        let data = self.make_request("/iflow-auth-url", "POST", Some(body)).await?;
        Ok(serde_json::from_str(&data)?)
    }
}
