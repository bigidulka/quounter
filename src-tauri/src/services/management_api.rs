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
        let endpoint = format!("/auth-files?name={}", urlencoding::encode(name));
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
        let yaml_content = self.fetch_config_yaml().await?;
        let updated_yaml = update_yaml_field(&yaml_content, "routing.strategy", strategy);
        self.save_config_yaml(&updated_yaml).await
    }

    pub async fn get_routing_strategy(&self) -> Result<String, ApiError> {
        let config = self.fetch_config().await?;
        Ok(config.routing
            .and_then(|r| r.strategy)
            .unwrap_or_else(|| "round-robin".to_string()))
    }

    pub async fn fetch_config_yaml(&self) -> Result<String, ApiError> {
        self.make_request("/config.yaml", "GET", None).await
    }

    pub async fn save_config_yaml(&self, yaml_content: &str) -> Result<(), ApiError> {
        let url = format!("{}/config.yaml", self.base_url);
        log::info!("[ManagementAPI] PUT {} (yaml)", url);
        
        let response = self.client.put(&url)
            .header("Authorization", format!("Bearer {}", self.auth_key))
            .header("Content-Type", "application/yaml")
            .header("Connection", "close")
            .body(yaml_content.to_string())
            .send()
            .await?;
        
        let status = response.status().as_u16();
        if !(200..=299).contains(&status) {
            let error_body = response.text().await.unwrap_or_default();
            log::error!("[ManagementAPI] HTTP {} for {} - body: {}", status, url, error_body);
            return Err(ApiError::HttpError(status));
        }
        
        Ok(())
    }

    pub async fn set_streaming_keepalive(&self, seconds: i32) -> Result<(), ApiError> {
        let yaml_content = self.fetch_config_yaml().await?;
        let updated_yaml = update_yaml_field(&yaml_content, "streaming.keepalive-seconds", &seconds.to_string());
        self.save_config_yaml(&updated_yaml).await
    }

    pub async fn set_streaming_bootstrap_retries(&self, retries: i32) -> Result<(), ApiError> {
        let yaml_content = self.fetch_config_yaml().await?;
        let updated_yaml = update_yaml_field(&yaml_content, "streaming.bootstrap-retries", &retries.to_string());
        self.save_config_yaml(&updated_yaml).await
    }

    pub async fn set_force_model_prefix(&self, enabled: bool) -> Result<(), ApiError> {
        let yaml_content = self.fetch_config_yaml().await?;
        let updated_yaml = update_yaml_field(&yaml_content, "force-model-prefix", &enabled.to_string());
        self.save_config_yaml(&updated_yaml).await
    }

    pub async fn get_oauth_model_mappings(&self) -> Result<std::collections::HashMap<String, Vec<OAuthModelMapping>>, ApiError> {
        let config = self.fetch_config().await?;
        Ok(config.oauth_model_mappings.unwrap_or_default())
    }

    pub async fn set_oauth_model_mappings(&self, mappings: &std::collections::HashMap<String, Vec<OAuthModelMapping>>) -> Result<(), ApiError> {
        let yaml_content = self.fetch_config_yaml().await?;
        let updated_yaml = update_oauth_model_mappings_yaml(&yaml_content, mappings);
        self.save_config_yaml(&updated_yaml).await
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
    pub routing: Option<RoutingConfig>,
    pub streaming: Option<StreamingConfig>,
    #[serde(rename = "force-model-prefix")]
    pub force_model_prefix: Option<bool>,
    #[serde(rename = "oauth-model-mappings")]
    pub oauth_model_mappings: Option<std::collections::HashMap<String, Vec<OAuthModelMapping>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OAuthModelMapping {
    pub name: String,
    pub alias: String,
    #[serde(default)]
    pub fork: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutingConfig {
    pub strategy: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamingConfig {
    #[serde(rename = "keepalive-seconds")]
    pub keepalive_seconds: Option<i32>,
    #[serde(rename = "bootstrap-retries")]
    pub bootstrap_retries: Option<i32>,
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

fn update_yaml_field(yaml_content: &str, field_path: &str, value: &str) -> String {
    let mut lines: Vec<String> = yaml_content.lines().map(|s| s.to_string()).collect();
    let parts: Vec<&str> = field_path.split('.').collect();
    
    if parts.len() == 1 {
        update_top_level_field(&mut lines, parts[0], value);
    } else if parts.len() == 2 {
        update_nested_field(&mut lines, parts[0], parts[1], value);
    }
    
    lines.join("\n")
}

fn update_top_level_field(lines: &mut Vec<String>, field: &str, value: &str) {
    let field_prefix = format!("{}:", field);
    let mut found = false;
    
    for line in lines.iter_mut() {
        let trimmed = line.trim_start();
        if trimmed.starts_with(&field_prefix) && !line.starts_with(' ') && !line.starts_with('\t') {
            *line = format!("{}: {}", field, value);
            found = true;
            break;
        }
    }
    
    if !found {
        lines.push(format!("{}: {}", field, value));
    }
}

fn update_nested_field(lines: &mut Vec<String>, parent: &str, child: &str, value: &str) {
    let parent_prefix = format!("{}:", parent);
    let child_prefix = format!("{}:", child);
    let mut parent_idx: Option<usize> = None;
    let mut child_idx: Option<usize> = None;
    let mut parent_indent = 0;
    
    for (i, line) in lines.iter().enumerate() {
        let trimmed = line.trim_start();
        let current_indent = line.len() - trimmed.len();
        
        if trimmed.starts_with(&parent_prefix) && current_indent == 0 {
            parent_idx = Some(i);
            parent_indent = 2;
        } else if parent_idx.is_some() && current_indent > 0 {
            if trimmed.starts_with(&child_prefix) {
                child_idx = Some(i);
                break;
            }
        } else if parent_idx.is_some() && current_indent == 0 && !trimmed.is_empty() {
            break;
        }
    }
    
    if let Some(idx) = child_idx {
        lines[idx] = format!("{}{}  {}: {}", " ".repeat(parent_indent), "", child, value);
    } else if let Some(p_idx) = parent_idx {
        lines.insert(p_idx + 1, format!("  {}: {}", child, value));
    } else {
        lines.push(format!("{}:", parent));
        lines.push(format!("  {}: {}", child, value));
    }
}

fn update_oauth_model_mappings_yaml(
    yaml_content: &str,
    mappings: &std::collections::HashMap<String, Vec<OAuthModelMapping>>,
) -> String {
    let mut lines: Vec<String> = yaml_content.lines().map(|s| s.to_string()).collect();
    
    let section_start = lines.iter().position(|l| l.trim_start().starts_with("oauth-model-mappings:"));
    
    if let Some(start_idx) = section_start {
        let mut end_idx = start_idx + 1;
        while end_idx < lines.len() {
            let line = &lines[end_idx];
            let trimmed = line.trim_start();
            if !trimmed.is_empty() && !line.starts_with(' ') && !line.starts_with('\t') {
                break;
            }
            end_idx += 1;
        }
        lines.drain(start_idx..end_idx);
        
        let new_section = build_oauth_mappings_yaml(mappings);
        for (i, new_line) in new_section.into_iter().enumerate() {
            lines.insert(start_idx + i, new_line);
        }
    } else {
        lines.push(String::new());
        let new_section = build_oauth_mappings_yaml(mappings);
        lines.extend(new_section);
    }
    
    lines.join("\n")
}

fn build_oauth_mappings_yaml(mappings: &std::collections::HashMap<String, Vec<OAuthModelMapping>>) -> Vec<String> {
    let mut result = vec!["oauth-model-mappings:".to_string()];
    
    for (provider, models) in mappings {
        result.push(format!("  {}:", provider));
        for model in models {
            result.push(format!("    - name: \"{}\"", model.name));
            result.push(format!("      alias: \"{}\"", model.alias));
            if model.fork {
                result.push("      fork: true".to_string());
            }
        }
    }
    
    result
}
