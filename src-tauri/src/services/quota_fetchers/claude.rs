use super::{build_http_client, get_cli_proxy_auth_dir, ModelQuota, QuotaError, QuotaInfo};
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
                        if name.starts_with("claude-") && name.ends_with(".json") {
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
        let files = Self::find_auth_files();
        let mut accounts = Vec::new();

        for file in files {
            if let Ok(Some((token, email))) = Self::parse_auth_file(&file) {
                let mut models = Vec::new();

                if let Some(usage) = Self::fetch_usage_sync(&token, proxy_url) {
                    if let Some(five_hour) = usage.five_hour {
                        if let Some(util) = five_hour.utilization {
                            let remaining = (100.0 - util).max(0.0).min(100.0);
                            let model = ModelQuota {
                                name: "session".to_string(),
                                used: 0,
                                limit: 0,
                                percentage: remaining,
                                reset_at: five_hour.resets_at,
                            };
                            models.push(model);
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
                            });
                        }
                    }

                    if let Some(sonnet) = usage.seven_day_sonnet {
                        if let Some(util) = sonnet.utilization {
                            let remaining = (100.0 - util).max(0.0).min(100.0);
                            models.push(ModelQuota {
                                name: "tier-1".to_string(),
                                used: 0,
                                limit: 0,
                                percentage: remaining,
                                reset_at: sonnet.resets_at,
                            });
                        }
                    }

                    if let Some(opus) = usage.seven_day_opus {
                        if let Some(util) = opus.utilization {
                            let remaining = (100.0 - util).max(0.0).min(100.0);
                            models.push(ModelQuota {
                                name: "tier-2".to_string(),
                                used: 0,
                                limit: 0,
                                percentage: remaining,
                                reset_at: opus.resets_at,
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
                    });
                }

                accounts.push(QuotaInfo {
                    provider: "claude".to_string(),
                    account: email,
                    models,
                    plan_type: None,
                });
            }
        }

        accounts
    }
}
