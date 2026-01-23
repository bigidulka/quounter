use super::{get_cli_proxy_auth_dir, is_auth_file_match, ModelQuota, QuotaError, QuotaInfo};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde::Deserialize;
use std::fs;
use std::path::PathBuf;

pub struct GeminiQuotaFetcher;

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct GeminiAuthFile {
    access_token: Option<String>,
    refresh_token: Option<String>,
    id_token: Option<String>,
    token_uri: Option<String>,
    client_id: Option<String>,
    client_secret: Option<String>,
    project_id: Option<String>,
    expiry_date: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct GeminiAccountsFile {
    active: Option<String>,
    old: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct JWTClaims {
    email: Option<String>,
    name: Option<String>,
    sub: Option<String>,
}

impl GeminiQuotaFetcher {
    pub fn find_auth_files() -> Vec<PathBuf> {
        let mut files = Vec::new();

        let auth_dir = get_cli_proxy_auth_dir();
        if let Ok(entries) = fs::read_dir(&auth_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        if is_auth_file_match(name, "gemini") {
                            files.push(path);
                        }
                    }
                }
            }
        }

        let gemini_cli_dir = dirs::home_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join(".gemini");

        if gemini_cli_dir.exists() {
            let creds_file = gemini_cli_dir.join("oauth_creds.json");
            if creds_file.exists() {
                files.push(creds_file);
            }
        }

        files
    }

    fn decode_jwt_email(token: &str) -> Option<String> {
        let segments: Vec<&str> = token.split('.').collect();
        if segments.len() < 2 {
            return None;
        }

        let payload = segments[1];
        let decoded = URL_SAFE_NO_PAD.decode(payload).ok()?;
        let claims: JWTClaims = serde_json::from_slice(&decoded).ok()?;
        claims.email
    }

    fn get_accounts_file_email() -> Option<String> {
        let accounts_path = dirs::home_dir()?
            .join(".gemini")
            .join("google_accounts.json");

        if !accounts_path.exists() {
            return None;
        }

        let content = fs::read_to_string(&accounts_path).ok()?;
        let accounts: GeminiAccountsFile = serde_json::from_str(&content).ok()?;
        accounts.active
    }

    pub fn parse_auth_file(path: &PathBuf) -> Result<Option<String>, QuotaError> {
        let content = fs::read_to_string(path)?;
        let auth: GeminiAuthFile = serde_json::from_str(&content)?;

        if auth.access_token.is_some() || auth.refresh_token.is_some() {
            if let Some(active_email) = Self::get_accounts_file_email() {
                return Ok(Some(active_email));
            }

            if let Some(ref id_token) = auth.id_token {
                if let Some(email) = Self::decode_jwt_email(id_token) {
                    return Ok(Some(email));
                }
            }

            let account = auth
                .project_id
                .or_else(|| path.file_stem().map(|s| s.to_string_lossy().to_string()))
                .unwrap_or_else(|| "default".to_string());
            return Ok(Some(account));
        }

        Ok(None)
    }

    pub fn get_accounts() -> Vec<QuotaInfo> {
        let files = Self::find_auth_files();
        let mut accounts = Vec::new();
        let mut seen_accounts = std::collections::HashSet::new();

        for file in files {
            if let Ok(Some(account)) = Self::parse_auth_file(&file) {
                if seen_accounts.contains(&account) {
                    continue;
                }
                seen_accounts.insert(account.clone());

                accounts.push(QuotaInfo {
                    provider: "gemini-cli".to_string(),
                    account,
                    models: vec![ModelQuota {
                        name: "quota".to_string(),
                        used: 0,
                        limit: 0,
                        percentage: -1.0,
                        reset_at: None,
                        unlimited: None,
                    }],
                    plan_type: None,
                });
            }
        }

        accounts
    }
}
