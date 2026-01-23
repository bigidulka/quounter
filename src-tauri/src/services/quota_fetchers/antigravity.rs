use super::{
    build_http_client, get_cli_proxy_auth_dir, is_auth_file_match, ModelQuota, QuotaError,
    QuotaInfo,
};
use serde::Deserialize;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

pub struct AntigravityQuotaFetcher;

const QUOTA_API_URL: &str = "https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels";
const LOAD_PROJECT_API_URL: &str = "https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const CLIENT_ID: &str = "1071006060591-tmhssin2h21lcre235vtolojh4g403ep.apps.googleusercontent.com";
const CLIENT_SECRET: &str = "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";
const USER_AGENT: &str = "antigravity/1.11.3 Darwin/arm64";

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct AntigravityAuthFile {
    access_token: String,
    email: String,
    expired: Option<String>,
    expires_in: Option<i64>,
    refresh_token: Option<String>,
    timestamp: Option<i64>,
    #[serde(rename = "type")]
    auth_type: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct TokenRefreshResponse {
    access_token: String,
    expires_in: i64,
    token_type: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct QuotaAPIResponse {
    models: Option<HashMap<String, ModelInfo>>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct ModelInfo {
    #[serde(rename = "quotaInfo")]
    quota_info: Option<QuotaInfoResponse>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct QuotaInfoResponse {
    #[serde(rename = "remainingFraction")]
    remaining_fraction: Option<f64>,
    #[serde(rename = "resetTime")]
    reset_time: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct LoadProjectResponse {
    #[serde(rename = "cloudaicompanionProject")]
    cloudaicompanion_project: Option<String>,
    #[serde(rename = "currentTier")]
    current_tier: Option<SubscriptionTier>,
    #[serde(rename = "paidTier")]
    paid_tier: Option<SubscriptionTier>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct SubscriptionTier {
    id: Option<String>,
    name: Option<String>,
    description: Option<String>,
}

impl AntigravityQuotaFetcher {
    pub fn find_auth_files() -> Vec<PathBuf> {
        let auth_dir = get_cli_proxy_auth_dir();
        let mut files = Vec::new();

        if let Ok(entries) = fs::read_dir(&auth_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        if is_auth_file_match(name, "antigravity-") {
                            files.push(path);
                        }
                    }
                }
            }
        }

        files
    }

    fn is_token_expired(expired: Option<&str>) -> bool {
        let Some(expired_str) = expired else {
            return true;
        };

        let parsed = chrono::DateTime::parse_from_rfc3339(expired_str).or_else(|_| {
            chrono::NaiveDateTime::parse_from_str(expired_str, "%Y-%m-%dT%H:%M:%S%.fZ")
                .map(|dt| dt.and_utc().fixed_offset())
        });

        match parsed {
            Ok(expiry) => chrono::Utc::now() > expiry,
            Err(_) => true,
        }
    }

    fn refresh_token_sync(refresh_token: &str, proxy_url: Option<&str>) -> Option<String> {
        let client = build_http_client(proxy_url)?;

        let params = [
            ("client_id", CLIENT_ID),
            ("client_secret", CLIENT_SECRET),
            ("refresh_token", refresh_token),
            ("grant_type", "refresh_token"),
        ];

        let response = client
            .post(TOKEN_URL)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .form(&params)
            .send()
            .ok()?;

        if !response.status().is_success() {
            return None;
        }

        let token_response: TokenRefreshResponse = response.json().ok()?;
        Some(token_response.access_token)
    }

    fn fetch_project_info_sync(
        access_token: &str,
        proxy_url: Option<&str>,
    ) -> Option<(Option<String>, Option<String>)> {
        let client = build_http_client(proxy_url)?;

        let payload = serde_json::json!({
            "metadata": {
                "ideType": "ANTIGRAVITY"
            }
        });

        let response = client
            .post(LOAD_PROJECT_API_URL)
            .header("Authorization", format!("Bearer {}", access_token))
            .header("User-Agent", USER_AGENT)
            .header("Content-Type", "application/json")
            .json(&payload)
            .send()
            .ok()?;

        if !response.status().is_success() {
            return Some((None, None));
        }

        let project_response: LoadProjectResponse = response.json().ok()?;

        let project_id = project_response.cloudaicompanion_project;
        let plan_type = project_response
            .paid_tier
            .or(project_response.current_tier)
            .and_then(|tier| tier.name.or(tier.id));

        Some((project_id, plan_type))
    }

    fn fetch_quota_sync(
        access_token: &str,
        project_id: Option<&str>,
        proxy_url: Option<&str>,
    ) -> Option<Vec<ModelQuota>> {
        let client = build_http_client(proxy_url)?;

        let mut payload = serde_json::Map::new();
        if let Some(pid) = project_id {
            payload.insert(
                "project".to_string(),
                serde_json::Value::String(pid.to_string()),
            );
        }

        let response = client
            .post(QUOTA_API_URL)
            .header("Authorization", format!("Bearer {}", access_token))
            .header("User-Agent", USER_AGENT)
            .header("Content-Type", "application/json")
            .json(&payload)
            .send()
            .ok()?;

        if !response.status().is_success() {
            return None;
        }

        let quota_response: QuotaAPIResponse = response.json().ok()?;
        let models_map = quota_response.models?;

        let mut models = Vec::new();
        for (name, info) in models_map {
            if !name.contains("gemini") && !name.contains("claude") {
                continue;
            }

            if let Some(quota_info) = info.quota_info {
                let percentage = quota_info.remaining_fraction.unwrap_or(0.0) * 100.0;
                let reset_at = quota_info.reset_time;

                models.push(ModelQuota {
                    name,
                    used: 0,
                    limit: 0,
                    percentage,
                    reset_at,
                    unlimited: None,
                });
            }
        }

        if models.is_empty() {
            None
        } else {
            Some(models)
        }
    }

    fn extract_email_from_filename(filename: &str) -> String {
        filename
            .replace("antigravity-", "")
            .replace(".json", "")
            .replace("_", ".")
            .replace(".gmail.com", "@gmail.com")
    }

    pub fn parse_auth_file_with_proxy(
        path: &PathBuf,
        proxy_url: Option<&str>,
    ) -> Result<Option<(String, String, Option<String>)>, QuotaError> {
        let content = fs::read_to_string(path)?;
        let auth: AntigravityAuthFile = serde_json::from_str(&content)?;

        let mut access_token = auth.access_token;

        if Self::is_token_expired(auth.expired.as_deref()) {
            if let Some(ref refresh_token) = auth.refresh_token {
                if let Some(new_token) = Self::refresh_token_sync(refresh_token, proxy_url) {
                    access_token = new_token;
                }
            }
        }

        Ok(Some((access_token, auth.email, auth.refresh_token)))
    }

    pub fn parse_auth_file(
        path: &PathBuf,
    ) -> Result<Option<(String, String, Option<String>)>, QuotaError> {
        Self::parse_auth_file_with_proxy(path, None)
    }

    pub fn get_accounts() -> Vec<QuotaInfo> {
        Self::get_accounts_with_proxy(None)
    }

    pub fn get_accounts_with_proxy(proxy_url: Option<&str>) -> Vec<QuotaInfo> {
        use std::sync::Arc;
        use std::thread;

        let files = Self::find_auth_files();
        let mut seen_emails = std::collections::HashSet::new();
        let mut valid_accounts: Vec<(String, String)> = Vec::new();

        for file in files {
            if let Ok(Some((access_token, email, _))) =
                Self::parse_auth_file_with_proxy(&file, proxy_url)
            {
                let account_email = if email.is_empty() {
                    Self::extract_email_from_filename(
                        file.file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("unknown"),
                    )
                } else {
                    email
                };

                if seen_emails.contains(&account_email) {
                    continue;
                }
                seen_emails.insert(account_email.clone());
                valid_accounts.push((access_token, account_email));
            }
        }

        let proxy_url = proxy_url.map(|s| Arc::new(s.to_string()));

        let handles: Vec<_> = valid_accounts
            .into_iter()
            .map(|(access_token, account_email)| {
                let proxy = proxy_url.clone();
                thread::spawn(move || {
                    let proxy_ref = proxy.as_ref().map(|s| s.as_str());

                    let (project_id, plan_type) =
                        Self::fetch_project_info_sync(&access_token, proxy_ref)
                            .unwrap_or((None, None));

                    let models =
                        Self::fetch_quota_sync(&access_token, project_id.as_deref(), proxy_ref)
                            .unwrap_or_else(|| vec![ModelQuota::with_percentage("quota", -1.0)]);

                    QuotaInfo {
                        provider: "antigravity".to_string(),
                        account: account_email,
                        models,
                        plan_type,
                    }
                })
            })
            .collect();

        handles.into_iter().filter_map(|h| h.join().ok()).collect()
    }
}
