use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use thiserror::Error;

pub mod antigravity;
pub mod claude;
pub mod codex;
pub mod copilot;
pub mod gemini;
pub mod iflow;
pub mod kiro;
pub mod qwen;

pub use antigravity::AntigravityQuotaFetcher;
pub use claude::ClaudeQuotaFetcher;
pub use codex::CodexQuotaFetcher;
pub use copilot::CopilotQuotaFetcher;
pub use gemini::GeminiQuotaFetcher;
pub use iflow::IFlowQuotaFetcher;
pub use kiro::KiroQuotaFetcher;
pub use qwen::QwenQuotaFetcher;

#[derive(Error, Debug)]
pub enum QuotaError {
    #[error("Auth file not found")]
    AuthFileNotFound,
    #[error("Invalid auth file format")]
    InvalidFormat,
    #[error("IO error: {0}")]
    IoError(#[from] std::io::Error),
    #[error("JSON error: {0}")]
    JsonError(#[from] serde_json::Error),
    #[error("HTTP error: {0}")]
    HttpError(u16),
    #[error("Token expired")]
    TokenExpired,
    #[error("Forbidden")]
    Forbidden,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuotaInfo {
    pub provider: String,
    pub account: String,
    pub models: Vec<ModelQuota>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub plan_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelQuota {
    pub name: String,
    pub used: i64,
    pub limit: i64,
    pub percentage: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reset_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unlimited: Option<bool>,
}

impl ModelQuota {
    pub fn new(name: &str, used: i64, limit: i64) -> Self {
        let percentage = if limit > 0 {
            ((limit - used) as f64 / limit as f64) * 100.0
        } else {
            -1.0
        };
        Self {
            name: name.to_string(),
            used,
            limit,
            percentage,
            reset_at: None,
            unlimited: None,
        }
    }

    pub fn with_percentage(name: &str, percentage: f64) -> Self {
        Self {
            name: name.to_string(),
            used: 0,
            limit: 0,
            percentage,
            reset_at: None,
            unlimited: None,
        }
    }

    pub fn unlimited(name: &str) -> Self {
        Self {
            name: name.to_string(),
            used: 0,
            limit: 0,
            percentage: 100.0,
            reset_at: None,
            unlimited: Some(true),
        }
    }

    pub fn with_reset(mut self, reset_at: Option<String>) -> Self {
        self.reset_at = reset_at;
        self
    }
}

pub fn get_cli_proxy_auth_dir() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".cli-proxy-api")
}

pub fn is_auth_file_match(name: &str, prefix: &str) -> bool {
    let base_name = name
        .trim_end_matches(".disabled")
        .trim_end_matches(".quota_out");
    base_name.starts_with(prefix) && base_name.ends_with(".json")
}

pub fn build_http_client(proxy_url: Option<&str>) -> Option<reqwest::blocking::Client> {
    let mut builder =
        reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(5));

    if let Some(url) = proxy_url {
        if !url.is_empty() {
            if let Ok(proxy) = reqwest::Proxy::all(url) {
                builder = builder.proxy(proxy);
            }
        }
    }

    builder.build().ok()
}

pub fn get_all_quotas() -> Vec<QuotaInfo> {
    get_all_quotas_with_proxy(None)
}

pub fn get_all_quotas_with_proxy(proxy_url: Option<String>) -> Vec<QuotaInfo> {
    use std::thread;

    let handles: Vec<_> = vec![
        {
            let proxy = proxy_url.clone();
            thread::spawn(move || {
                AntigravityQuotaFetcher::get_accounts_with_proxy(proxy.as_deref())
            })
        },
        {
            let proxy = proxy_url.clone();
            thread::spawn(move || ClaudeQuotaFetcher::get_accounts_with_proxy(proxy.as_deref()))
        },
        thread::spawn(move || GeminiQuotaFetcher::get_accounts()),
        {
            let proxy = proxy_url.clone();
            thread::spawn(move || CodexQuotaFetcher::get_accounts_with_proxy(proxy.as_deref()))
        },
        {
            let proxy = proxy_url.clone();
            thread::spawn(move || CopilotQuotaFetcher::get_accounts_with_proxy(proxy.as_deref()))
        },
        {
            let proxy = proxy_url.clone();
            thread::spawn(move || QwenQuotaFetcher::get_accounts_with_proxy(proxy.as_deref()))
        },
        {
            let proxy = proxy_url.clone();
            thread::spawn(move || IFlowQuotaFetcher::get_accounts_with_proxy(proxy.as_deref()))
        },
        {
            let proxy = proxy_url;
            thread::spawn(move || KiroQuotaFetcher::get_accounts_with_proxy(proxy.as_deref()))
        },
    ];

    let mut quotas = Vec::new();
    for handle in handles {
        if let Ok(result) = handle.join() {
            quotas.extend(result);
        }
    }
    quotas
}
