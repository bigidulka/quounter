use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use super::quota_fetchers::get_cli_proxy_auth_dir;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalAuthFile {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub email: Option<String>,
    pub account: Option<String>,
    pub status: String,
    pub disabled: bool,
    pub quota_out: bool,
    pub path: String,
}

#[derive(Debug, Deserialize)]
struct GenericAuthFile {
    email: Option<String>,
    account: Option<String>,
    access_token: Option<String>,
    token: Option<String>,
    api_key: Option<String>,
    #[allow(dead_code)]
    disabled: Option<bool>,
}

pub fn scan_auth_files() -> Vec<LocalAuthFile> {
    let auth_dir = get_cli_proxy_auth_dir();
    let mut files = Vec::new();

    if !auth_dir.exists() {
        return files;
    }

    if let Ok(entries) = fs::read_dir(&auth_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    let is_disabled = name.ends_with(".disabled");
                    let is_quota_out =
                        name.ends_with(".quota_out") || name.ends_with(".quota_out.disabled");
                    let is_json = name.contains(".json");

                    if is_json && !name.starts_with(".") {
                        if let Some(auth_file) =
                            parse_auth_file(&path, name, is_disabled, is_quota_out)
                        {
                            files.push(auth_file);
                        }
                    }
                }
            }
        }
    }

    files
}

fn parse_auth_file(
    path: &PathBuf,
    filename: &str,
    is_file_disabled: bool,
    is_quota_out: bool,
) -> Option<LocalAuthFile> {
    let content = fs::read_to_string(path).ok()?;
    let parsed: GenericAuthFile = serde_json::from_str(&content).ok()?;

    // Убираем .disabled и .quota_out для логики имени
    let base_filename = filename
        .trim_end_matches(".disabled")
        .trim_end_matches(".quota_out");

    let provider = detect_provider(base_filename);

    // Проверяем наличие любых валидных кредов
    let has_credentials =
        parsed.access_token.is_some() || parsed.token.is_some() || parsed.api_key.is_some();

    // disabled определяется ТОЛЬКО снаружи
    let disabled = is_file_disabled;

    let status = if disabled {
        "disabled"
    } else if is_quota_out {
        "quota_out"
    } else if has_credentials {
        "ready"
    } else {
        "invalid"
    };

    let account_name = extract_account_name(base_filename, &parsed);

    Some(LocalAuthFile {
        id: filename.to_string(),
        name: filename.to_string(),
        provider,
        email: parsed.email.clone(),
        account: parsed.account.or(Some(account_name)),
        status: status.to_string(),
        disabled,
        quota_out: is_quota_out,
        path: path.to_string_lossy().to_string(),
    })
}

fn detect_provider(filename: &str) -> String {
    let lower = filename.to_lowercase();

    if lower.starts_with("claude-") {
        "claude".to_string()
    } else if lower.starts_with("gemini-") || lower.starts_with("gcloud-") {
        "gemini-cli".to_string()
    } else if lower.starts_with("codex-") || lower.starts_with("openai-") {
        "codex".to_string()
    } else if lower.starts_with("copilot-") || lower.starts_with("github-copilot-") {
        "github-copilot".to_string()
    } else if lower.starts_with("antigravity-") {
        "antigravity".to_string()
    } else if lower.starts_with("kiro-") || lower.starts_with("codewhisperer-") {
        "kiro".to_string()
    } else if lower.starts_with("qwen-") {
        "qwen".to_string()
    } else if lower.starts_with("iflow-") {
        "iflow".to_string()
    } else if lower.starts_with("vertex-") {
        "vertex".to_string()
    } else if lower.starts_with("cursor-") {
        "cursor".to_string()
    } else if lower.starts_with("trae-") {
        "trae".to_string()
    } else if lower.starts_with("glm-") {
        "glm".to_string()
    } else if lower.starts_with("warp-") {
        "warp".to_string()
    } else {
        "unknown".to_string()
    }
}

fn extract_account_name(filename: &str, parsed: &GenericAuthFile) -> String {
    if let Some(ref email) = parsed.email {
        if !email.is_empty() {
            return email.clone();
        }
    }
    if let Some(ref account) = parsed.account {
        if !account.is_empty() {
            return account.clone();
        }
    }

    let name = filename.trim_end_matches(".json");
    let parts: Vec<&str> = name.splitn(2, '-').collect();
    if parts.len() > 1 {
        parts[1].to_string()
    } else {
        name.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_detect_provider() {
        assert_eq!(detect_provider("claude-user@example.com.json"), "claude");
        assert_eq!(detect_provider("gemini-account.json"), "gemini-cli");
        assert_eq!(
            detect_provider("github-copilot-user.json"),
            "github-copilot"
        );
        assert_eq!(detect_provider("unknown-file.json"), "unknown");
    }
}
