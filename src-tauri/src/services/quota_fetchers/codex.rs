use super::{
    build_http_client, get_cli_proxy_auth_dir, is_auth_file_match, ModelQuota, QuotaError,
    QuotaInfo,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde::Deserialize;
use std::fs;
use std::path::PathBuf;

pub struct CodexQuotaFetcher;

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct CodexAuthFile {
    #[serde(rename = "OPENAI_API_KEY")]
    openai_api_key: Option<String>,
    tokens: Option<CodexTokens>,
    #[serde(rename = "last_refresh")]
    last_refresh: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct CodexTokens {
    id_token: Option<String>,
    access_token: Option<String>,
    refresh_token: Option<String>,
    account_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct CodexProxyAuthFile {
    access_token: String,
    account_id: Option<String>,
    email: Option<String>,
    expired: Option<String>,
    id_token: Option<String>,
    refresh_token: Option<String>,
    #[serde(rename = "type")]
    auth_type: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct UsageResponse {
    plan_type: Option<String>,
    rate_limit: Option<RateLimitInfo>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct RateLimitInfo {
    allowed: Option<bool>,
    limit_reached: Option<bool>,
    primary_window: Option<WindowInfo>,
    secondary_window: Option<WindowInfo>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct WindowInfo {
    used_percent: Option<i64>,
    reset_at: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct JWTClaims {
    email: Option<String>,
    #[serde(rename = "https://api.openai.com/auth")]
    auth_info: Option<AuthInfo>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct AuthInfo {
    chatgpt_plan_type: Option<String>,
    chatgpt_account_id: Option<String>,
}

impl CodexQuotaFetcher {
    pub fn find_auth_files() -> Vec<PathBuf> {
        let mut files = Vec::new();

        let auth_dir = get_cli_proxy_auth_dir();
        if let Ok(entries) = fs::read_dir(&auth_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        if is_auth_file_match(name, "codex-") {
                            files.push(path);
                        }
                    }
                }
            }
        }

        let codex_cli_dir = dirs::home_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join(".codex");

        if codex_cli_dir.exists() {
            let auth_file = codex_cli_dir.join("auth.json");
            if auth_file.exists() {
                files.push(auth_file);
            }
        }

        files
    }

    fn decode_jwt_claims(token: &str) -> Option<JWTClaims> {
        let segments: Vec<&str> = token.split('.').collect();
        if segments.len() < 2 {
            return None;
        }

        let decoded = URL_SAFE_NO_PAD.decode(segments[1]).ok()?;
        serde_json::from_slice(&decoded).ok()
    }

    fn fetch_usage_sync(
        access_token: &str,
        account_id: Option<&str>,
        proxy_url: Option<&str>,
    ) -> Option<(UsageResponse, Option<String>)> {
        let client = build_http_client(proxy_url)?;

        let mut request = client
            .get("https://chatgpt.com/backend-api/wham/usage")
            .header("Accept", "application/json")
            .header("Authorization", format!("Bearer {}", access_token));

        if let Some(acc_id) = account_id {
            if !acc_id.is_empty() {
                request = request.header("ChatGPT-Account-Id", acc_id);
            }
        }

        let response = request.send().ok()?;

        if !response.status().is_success() {
            return None;
        }

        let usage: UsageResponse = response.json().ok()?;
        Some((usage, None))
    }

    pub fn parse_proxy_auth_file(
        path: &PathBuf,
    ) -> Result<Option<(String, String, Option<String>)>, QuotaError> {
        let content = fs::read_to_string(path)?;
        let auth: CodexProxyAuthFile = serde_json::from_str(&content)?;

        let email = auth.email.unwrap_or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .map(|s| s.replace("codex-", ""))
                .unwrap_or_else(|| "unknown".to_string())
        });

        Ok(Some((auth.access_token, email, auth.account_id)))
    }

    pub fn parse_cli_auth_file(
        path: &PathBuf,
    ) -> Result<Option<(String, String, Option<String>)>, QuotaError> {
        let content = fs::read_to_string(path)?;
        let auth: CodexAuthFile = serde_json::from_str(&content)?;

        let tokens = match auth.tokens {
            Some(t) => t,
            None => return Ok(None),
        };
        let access_token = match tokens.access_token {
            Some(t) => t,
            None => return Ok(None),
        };

        let mut email = "Codex User".to_string();
        let mut account_id = tokens.account_id.clone();

        if let Some(ref id_token) = tokens.id_token {
            if let Some(claims) = Self::decode_jwt_claims(id_token) {
                if let Some(e) = claims.email {
                    email = e;
                }
                if account_id.is_none() {
                    account_id = claims.auth_info.and_then(|a| a.chatgpt_account_id);
                }
            }
        }

        Ok(Some((access_token, email, account_id)))
    }

    pub fn get_accounts() -> Vec<QuotaInfo> {
        Self::get_accounts_with_proxy(None)
    }

    pub fn get_accounts_with_proxy(proxy_url: Option<&str>) -> Vec<QuotaInfo> {
        use std::sync::Arc;
        use std::thread;

        let files = Self::find_auth_files();
        let mut valid_accounts: Vec<(String, String, Option<String>)> = Vec::new();
        let mut seen_emails = std::collections::HashSet::new();

        for file in files {
            let is_cli_auth = file.to_string_lossy().contains(".codex/auth.json");

            let parsed = if is_cli_auth {
                Self::parse_cli_auth_file(&file)
            } else {
                Self::parse_proxy_auth_file(&file)
            };

            if let Ok(Some((access_token, email, account_id))) = parsed {
                if seen_emails.contains(&email) {
                    continue;
                }
                seen_emails.insert(email.clone());
                valid_accounts.push((access_token, email, account_id));
            }
        }

        let proxy_url = proxy_url.map(|s| Arc::new(s.to_string()));

        let handles: Vec<_> = valid_accounts
            .into_iter()
            .map(|(access_token, email, account_id)| {
                let proxy = proxy_url.clone();
                thread::spawn(move || {
                    let proxy_ref = proxy.as_ref().map(|s| s.as_str());
                    let mut models = Vec::new();
                    let mut plan_type = None;

                    if let Some((usage, _)) =
                        Self::fetch_usage_sync(&access_token, account_id.as_deref(), proxy_ref)
                    {
                        plan_type = usage.plan_type;

                        if let Some(rate_limit) = usage.rate_limit {
                            if let Some(primary) = rate_limit.primary_window {
                                if let Some(used_percent) = primary.used_percent {
                                    let remaining = (100 - used_percent).max(0).min(100) as f64;
                                    let reset_at = primary.reset_at.map(|ts| {
                                        chrono::DateTime::from_timestamp(ts, 0)
                                            .map(|dt| dt.to_rfc3339())
                                            .unwrap_or_default()
                                    });
                                    models.push(
                                        ModelQuota::with_percentage("session", remaining)
                                            .with_reset(reset_at),
                                    );
                                }
                            }

                            if let Some(secondary) = rate_limit.secondary_window {
                                if let Some(used_percent) = secondary.used_percent {
                                    let remaining = (100 - used_percent).max(0).min(100) as f64;
                                    let reset_at = secondary.reset_at.map(|ts| {
                                        chrono::DateTime::from_timestamp(ts, 0)
                                            .map(|dt| dt.to_rfc3339())
                                            .unwrap_or_default()
                                    });
                                    models.push(
                                        ModelQuota::with_percentage("weekly", remaining)
                                            .with_reset(reset_at),
                                    );
                                }
                            }
                        }
                    }

                    if models.is_empty() {
                        models.push(ModelQuota::with_percentage("quota", -1.0));
                    }

                    QuotaInfo {
                        provider: "codex".to_string(),
                        account: email,
                        models,
                        plan_type,
                    }
                })
            })
            .collect();

        handles.into_iter().filter_map(|h| h.join().ok()).collect()
    }
}
