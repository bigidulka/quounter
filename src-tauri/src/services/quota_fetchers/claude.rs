use super::{
    build_http_client, get_cli_proxy_auth_dir, is_auth_file_match, ModelQuota, QuotaError,
    QuotaInfo,
};
use serde::Deserialize;
use std::fs;
use std::path::PathBuf;

pub struct ClaudeQuotaFetcher;

#[derive(Debug, Deserialize)]
struct ClaudeAuthFile {
    access_token: Option<String>,
    email: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ClaudeUsageResponse {
    five_hour: Option<QuotaUsage>,
    seven_day: Option<QuotaUsage>,
    seven_day_sonnet: Option<QuotaUsage>,
    seven_day_opus: Option<QuotaUsage>,
}

#[derive(Debug, Deserialize)]
struct QuotaUsage {
    utilization: Option<f64>,
    resets_at: Option<String>,
}

impl ClaudeQuotaFetcher {
    pub fn find_auth_files() -> Vec<PathBuf> {
        let auth_dir = get_cli_proxy_auth_dir();
        let mut files = Vec::new();

        if let Ok(entries) = fs::read_dir(&auth_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        if is_auth_file_match(name, "claude-") {
                            files.push(path);
                        }
                    }
                }
            }
        }

        files
    }

    pub fn parse_auth_file(path: &PathBuf) -> Result<Option<(String, String)>, QuotaError> {
        let content = fs::read_to_string(path)?;
        let auth: ClaudeAuthFile = serde_json::from_str(&content)?;

        if let (Some(token), Some(email)) = (auth.access_token, auth.email) {
            return Ok(Some((token, email)));
        }

        Ok(None)
    }

    fn fetch_usage_sync(
        access_token: &str,
        proxy_url: Option<&str>,
    ) -> Option<ClaudeUsageResponse> {
        let client = build_http_client(proxy_url)?;

        let response = client
            .get("https://api.anthropic.com/api/oauth/usage")
            .header("Accept", "application/json")
            .header("Authorization", format!("Bearer {}", access_token))
            .header("anthropic-beta", "oauth-2025-04-20")
            .send()
            .ok()?;

        if !response.status().is_success() {
            return None;
        }

        response.json::<ClaudeUsageResponse>().ok()
    }

    pub fn get_accounts() -> Vec<QuotaInfo> {
        Self::get_accounts_with_proxy(None)
    }

    pub fn get_accounts_with_proxy(proxy_url: Option<&str>) -> Vec<QuotaInfo> {
        use std::sync::Arc;
        use std::thread;

        let files = Self::find_auth_files();
        let mut valid_accounts: Vec<(String, String)> = Vec::new();
        let mut seen_emails = std::collections::HashSet::new();

        for file in files {
            if let Ok(Some((token, email))) = Self::parse_auth_file(&file) {
                if seen_emails.contains(&email) {
                    continue;
                }
                seen_emails.insert(email.clone());
                valid_accounts.push((token, email));
            }
        }

        let proxy_url = proxy_url.map(|s| Arc::new(s.to_string()));

        let handles: Vec<_> = valid_accounts
            .into_iter()
            .map(|(token, email)| {
                let proxy = proxy_url.clone();
                thread::spawn(move || {
                    let proxy_ref = proxy.as_ref().map(|s| s.as_str());
                    let mut models = Vec::new();

                    if let Some(usage) = Self::fetch_usage_sync(&token, proxy_ref) {
                        if let Some(five_hour) = usage.five_hour {
                            if let Some(util) = five_hour.utilization {
                                let remaining = (100.0 - util).max(0.0).min(100.0);
                                models.push(ModelQuota {
                                    name: "5hour".to_string(),
                                    used: 0,
                                    limit: 0,
                                    percentage: remaining,
                                    reset_at: five_hour.resets_at,
                                    unlimited: None,
                                });
                            }
                        }

                        if let Some(seven_day) = usage.seven_day {
                            if let Some(util) = seven_day.utilization {
                                let remaining = (100.0 - util).max(0.0).min(100.0);
                                models.push(ModelQuota {
                                    name: "weekly".to_string(),
                                    used: 0,
                                    limit: 0,
                                    percentage: remaining,
                                    reset_at: seven_day.resets_at,
                                    unlimited: None,
                                });
                            }
                        }

                        if let Some(sonnet) = usage.seven_day_sonnet {
                            if let Some(util) = sonnet.utilization {
                                let remaining = (100.0 - util).max(0.0).min(100.0);
                                models.push(ModelQuota {
                                    name: "sonnet".to_string(),
                                    used: 0,
                                    limit: 0,
                                    percentage: remaining,
                                    reset_at: sonnet.resets_at,
                                    unlimited: None,
                                });
                            }
                        }

                        if let Some(opus) = usage.seven_day_opus {
                            if let Some(util) = opus.utilization {
                                let remaining = (100.0 - util).max(0.0).min(100.0);
                                models.push(ModelQuota {
                                    name: "opus".to_string(),
                                    used: 0,
                                    limit: 0,
                                    percentage: remaining,
                                    reset_at: opus.resets_at,
                                    unlimited: None,
                                });
                            }
                        }
                    }

                    if models.is_empty() {
                        models.push(ModelQuota {
                            name: "quota".to_string(),
                            used: 0,
                            limit: 0,
                            percentage: -1.0,
                            reset_at: None,
                            unlimited: None,
                        });
                    }

                    QuotaInfo {
                        provider: "claude".to_string(),
                        account: email,
                        models,
                        plan_type: None,
                    }
                })
            })
            .collect();

        handles.into_iter().filter_map(|h| h.join().ok()).collect()
    }
}
