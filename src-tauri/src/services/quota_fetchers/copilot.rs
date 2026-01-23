use super::{
    build_http_client, get_cli_proxy_auth_dir, is_auth_file_match, ModelQuota, QuotaError,
    QuotaInfo,
};
use serde::Deserialize;
use std::fs;
use std::path::PathBuf;

pub struct CopilotQuotaFetcher;

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct CopilotAuthFile {
    access_token: String,
    token_type: Option<String>,
    scope: Option<String>,
    username: Option<String>,
    #[serde(rename = "type")]
    auth_type: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct CopilotEntitlement {
    access_type_sku: Option<String>,
    copilot_plan: Option<String>,
    chat_enabled: Option<bool>,
    quota_reset_date: Option<String>,
    quota_reset_date_utc: Option<String>,
    limited_user_reset_date: Option<String>,
    quota_snapshots: Option<QuotaSnapshots>,
    limited_user_quotas: Option<LimitedUserQuotas>,
    monthly_quotas: Option<MonthlyQuotas>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct QuotaSnapshots {
    chat: Option<QuotaSnapshot>,
    completions: Option<QuotaSnapshot>,
    premium_interactions: Option<QuotaSnapshot>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct QuotaSnapshot {
    entitlement: Option<i64>,
    remaining: Option<i64>,
    percent_remaining: Option<f64>,
    unlimited: Option<bool>,
    overage_permitted: Option<bool>,
    overage_count: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct LimitedUserQuotas {
    chat: Option<i64>,
    completions: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct MonthlyQuotas {
    chat: Option<i64>,
    completions: Option<i64>,
}

impl CopilotQuotaFetcher {
    pub fn find_auth_files() -> Vec<PathBuf> {
        let auth_dir = get_cli_proxy_auth_dir();
        let mut files = Vec::new();

        if let Ok(entries) = fs::read_dir(&auth_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        if is_auth_file_match(name, "github-copilot-") {
                            files.push(path);
                        }
                    }
                }
            }
        }

        files
    }

    fn get_plan_display_name(entitlement: &CopilotEntitlement) -> String {
        let sku = entitlement
            .access_type_sku
            .as_ref()
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        let plan = entitlement
            .copilot_plan
            .as_ref()
            .map(|s| s.to_lowercase())
            .unwrap_or_default();

        if sku.contains("enterprise") || plan == "enterprise" {
            return "Enterprise".to_string();
        }
        if sku.contains("business") || plan == "business" {
            return "Business".to_string();
        }
        if sku.contains("educational") {
            return "Pro".to_string();
        }
        if sku.contains("pro") || plan.contains("pro") {
            return "Pro".to_string();
        }
        if plan == "individual" && !sku.contains("free_limited") {
            return "Pro".to_string();
        }
        if sku.contains("free_limited") || sku == "free" || plan.contains("free") {
            return "Free".to_string();
        }

        entitlement
            .copilot_plan
            .clone()
            .or(entitlement.access_type_sku.clone())
            .map(|s| {
                s.split('_')
                    .map(|w| {
                        let mut c = w.chars();
                        match c.next() {
                            None => String::new(),
                            Some(f) => f.to_uppercase().chain(c).collect(),
                        }
                    })
                    .collect::<Vec<_>>()
                    .join(" ")
            })
            .unwrap_or_else(|| "Unknown".to_string())
    }

    fn fetch_entitlement_sync(
        access_token: &str,
        proxy_url: Option<&str>,
    ) -> Option<CopilotEntitlement> {
        let client = build_http_client(proxy_url)?;

        let response = client
            .get("https://api.github.com/copilot_internal/user")
            .header("Accept", "application/vnd.github+json")
            .header("Authorization", format!("Bearer {}", access_token))
            .header("X-GitHub-Api-Version", "2022-11-28")
            .header("User-Agent", "Quounter/1.0")
            .send()
            .ok()?;

        if !response.status().is_success() {
            return None;
        }

        response.json().ok()
    }

    pub fn parse_auth_file(path: &PathBuf) -> Result<Option<(String, String)>, QuotaError> {
        let content = fs::read_to_string(path)?;
        let auth: CopilotAuthFile = serde_json::from_str(&content)?;

        let username = auth.username.unwrap_or_else(|| {
            path.file_stem()
                .and_then(|s| s.to_str())
                .map(|s| s.replace("github-copilot-", ""))
                .unwrap_or_else(|| "unknown".to_string())
        });

        Ok(Some((auth.access_token, username)))
    }

    pub fn get_accounts() -> Vec<QuotaInfo> {
        Self::get_accounts_with_proxy(None)
    }

    pub fn get_accounts_with_proxy(proxy_url: Option<&str>) -> Vec<QuotaInfo> {
        use std::sync::Arc;
        use std::thread;

        let files = Self::find_auth_files();
        let mut valid_accounts: Vec<(String, String)> = Vec::new();
        let mut seen_usernames = std::collections::HashSet::new();

        for file in files {
            if let Ok(Some((access_token, username))) = Self::parse_auth_file(&file) {
                if seen_usernames.contains(&username) {
                    continue;
                }
                seen_usernames.insert(username.clone());
                valid_accounts.push((access_token, username));
            }
        }

        let proxy_url = proxy_url.map(|s| Arc::new(s.to_string()));

        let handles: Vec<_> = valid_accounts
            .into_iter()
            .map(|(access_token, username)| {
                let proxy = proxy_url.clone();
                thread::spawn(move || {
                    let proxy_ref = proxy.as_ref().map(|s| s.as_str());
                    let mut models = Vec::new();
                    let mut plan_type = None;

                    if let Some(entitlement) =
                        Self::fetch_entitlement_sync(&access_token, proxy_ref)
                    {
                        plan_type = Some(Self::get_plan_display_name(&entitlement));

                        let reset_time = entitlement
                            .quota_reset_date_utc
                            .or(entitlement.quota_reset_date)
                            .or(entitlement.limited_user_reset_date);

                        if let Some(snapshots) = entitlement.quota_snapshots {
                            if let Some(chat) = snapshots.chat {
                                if chat.unlimited == Some(true) {
                                    models.push(
                                        ModelQuota::unlimited("chat")
                                            .with_reset(reset_time.clone()),
                                    );
                                } else {
                                    let percentage = chat.percent_remaining.unwrap_or_else(|| {
                                        let remaining = chat.remaining.unwrap_or(0);
                                        let total = chat.entitlement.unwrap_or(50);
                                        if total > 0 {
                                            (remaining as f64 / total as f64) * 100.0
                                        } else {
                                            0.0
                                        }
                                    });
                                    models.push(
                                        ModelQuota::with_percentage("chat", percentage.max(0.0))
                                            .with_reset(reset_time.clone()),
                                    );
                                }
                            }

                            if let Some(completions) = snapshots.completions {
                                if completions.unlimited == Some(true) {
                                    models.push(
                                        ModelQuota::unlimited("completions")
                                            .with_reset(reset_time.clone()),
                                    );
                                } else {
                                    let percentage =
                                        completions.percent_remaining.unwrap_or_else(|| {
                                            let remaining = completions.remaining.unwrap_or(0);
                                            let total = completions.entitlement.unwrap_or(2000);
                                            if total > 0 {
                                                (remaining as f64 / total as f64) * 100.0
                                            } else {
                                                0.0
                                            }
                                        });
                                    models.push(
                                        ModelQuota::with_percentage(
                                            "completions",
                                            percentage.max(0.0),
                                        )
                                        .with_reset(reset_time.clone()),
                                    );
                                }
                            }

                            if let Some(premium) = snapshots.premium_interactions {
                                if premium.unlimited == Some(true) {
                                    models.push(
                                        ModelQuota::unlimited("premium")
                                            .with_reset(reset_time.clone()),
                                    );
                                } else {
                                    let remaining = premium.remaining.unwrap_or(0);
                                    let total = premium.entitlement.unwrap_or(300);
                                    let is_overage =
                                        premium.overage_permitted == Some(true) && remaining < 0;

                                    if is_overage {
                                        models.push(
                                            ModelQuota::unlimited("premium (overage)")
                                                .with_reset(reset_time.clone()),
                                        );
                                    } else {
                                        let percentage = if total > 0 {
                                            ((remaining as f64 / total as f64) * 100.0).max(0.0)
                                        } else {
                                            0.0
                                        };
                                        models.push(
                                            ModelQuota::with_percentage("premium", percentage)
                                                .with_reset(reset_time.clone()),
                                        );
                                    }
                                }
                            }
                        }

                        if models.is_empty() {
                            if let (Some(remaining), Some(total)) =
                                (entitlement.limited_user_quotas, entitlement.monthly_quotas)
                            {
                                if let (Some(chat_remaining), Some(chat_total)) =
                                    (remaining.chat, total.chat)
                                {
                                    if chat_total > 0 {
                                        let percentage =
                                            (chat_remaining as f64 / chat_total as f64) * 100.0;
                                        models.push(
                                            ModelQuota::with_percentage("chat", percentage)
                                                .with_reset(reset_time.clone()),
                                        );
                                    }
                                }

                                if let (Some(comp_remaining), Some(comp_total)) =
                                    (remaining.completions, total.completions)
                                {
                                    if comp_total > 0 {
                                        let percentage =
                                            (comp_remaining as f64 / comp_total as f64) * 100.0;
                                        models.push(
                                            ModelQuota::with_percentage("completions", percentage)
                                                .with_reset(reset_time.clone()),
                                        );
                                    }
                                }
                            }
                        }
                    }

                    if models.is_empty() {
                        models.push(ModelQuota::with_percentage("quota", -1.0));
                    }

                    QuotaInfo {
                        provider: "github-copilot".to_string(),
                        account: username,
                        models,
                        plan_type,
                    }
                })
            })
            .collect();

        handles.into_iter().filter_map(|h| h.join().ok()).collect()
    }
}
