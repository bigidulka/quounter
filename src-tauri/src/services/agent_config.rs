use std::env;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::models::CLIAgent;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigurationResult {
    pub success: bool,
    pub message: String,
    #[serde(rename = "configPath")]
    pub config_path: Option<String>,
    #[serde(rename = "backupPath")]
    pub backup_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfigurationInput {
    pub proxy_url: String,
    pub api_key: String,
}

pub fn configure_agent(agent: CLIAgent, input: &ConfigurationInput) -> ConfigurationResult {
    match agent {
        CLIAgent::ClaudeCode => configure_claude_code(input),
        CLIAgent::Codex => configure_codex(input),
        CLIAgent::GeminiCli => configure_gemini_cli(input),
        CLIAgent::Amp => configure_amp(input),
        CLIAgent::Opencode => configure_opencode(input),
        CLIAgent::FactoryDroid => configure_factory_droid(input),
    }
}

fn get_home_dir() -> String {
    env::var("HOME")
        .or_else(|_| env::var("USERPROFILE"))
        .unwrap_or_else(|_| {
            dirs::home_dir()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| "/home".to_string())
        })
}

fn get_timestamp() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn ensure_dir(path: &str) -> Result<(), String> {
    if !Path::new(path).exists() {
        fs::create_dir_all(path).map_err(|e| format!("Failed to create directory: {}", e))?;
    }
    Ok(())
}

fn backup_file(path: &str) -> Option<String> {
    if Path::new(path).exists() {
        let backup_path = format!("{}.backup.{}", path, get_timestamp());
        if fs::copy(path, &backup_path).is_ok() {
            return Some(backup_path);
        }
    }
    None
}

fn configure_claude_code(input: &ConfigurationInput) -> ConfigurationResult {
    let home = get_home_dir();
    let config_dir = format!("{}/.claude", home);
    let config_path = format!("{}/settings.json", config_dir);

    let base_url = input.proxy_url.replace("/v1", "");

    if let Err(e) = ensure_dir(&config_dir) {
        return ConfigurationResult {
            success: false,
            message: e,
            config_path: None,
            backup_path: None,
        };
    }

    let backup_path = backup_file(&config_path);

    let mut existing_config: serde_json::Map<String, serde_json::Value> =
        if let Ok(content) = fs::read_to_string(&config_path) {
            serde_json::from_str(&content).unwrap_or_default()
        } else {
            serde_json::Map::new()
        };

    let mut env_map: serde_json::Map<String, serde_json::Value> = existing_config
        .get("env")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    env_map.insert(
        "ANTHROPIC_BASE_URL".to_string(),
        serde_json::json!(base_url),
    );
    env_map.insert(
        "ANTHROPIC_AUTH_TOKEN".to_string(),
        serde_json::json!(input.api_key),
    );
    existing_config.insert("env".to_string(), serde_json::Value::Object(env_map));

    let json_string = serde_json::to_string_pretty(&existing_config).unwrap_or_default();

    match fs::write(&config_path, &json_string) {
        Ok(_) => ConfigurationResult {
            success: true,
            message: "Claude Code configured successfully".to_string(),
            config_path: Some(config_path),
            backup_path,
        },
        Err(e) => ConfigurationResult {
            success: false,
            message: format!("Failed to write config: {}", e),
            config_path: None,
            backup_path: None,
        },
    }
}

fn configure_codex(input: &ConfigurationInput) -> ConfigurationResult {
    let home = get_home_dir();
    let config_dir = format!("{}/.codex", home);
    let config_path = format!("{}/config.toml", config_dir);
    let auth_path = format!("{}/auth.json", config_dir);

    if let Err(e) = ensure_dir(&config_dir) {
        return ConfigurationResult {
            success: false,
            message: e,
            config_path: None,
            backup_path: None,
        };
    }

    let backup_path = backup_file(&config_path);

    let config_toml = format!(
        r#"# CLIProxyAPI Configuration for Codex CLI
 model_provider = "cliproxyapi"
 model_reasoning_effort = "high"

[model_providers.cliproxyapi]
name = "cliproxyapi"
base_url = "{}"
wire_api = "responses"
"#,
        input.proxy_url
    );

    let auth_json = format!(
        r#"{{
  "OPENAI_API_KEY": "{}"
}}"#,
        input.api_key
    );

    if let Err(e) = fs::write(&config_path, &config_toml) {
        return ConfigurationResult {
            success: false,
            message: format!("Failed to write config.toml: {}", e),
            config_path: None,
            backup_path: None,
        };
    }

    if let Err(e) = fs::write(&auth_path, &auth_json) {
        return ConfigurationResult {
            success: false,
            message: format!("Failed to write auth.json: {}", e),
            config_path: None,
            backup_path: None,
        };
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&auth_path, fs::Permissions::from_mode(0o600));
    }

    ConfigurationResult {
        success: true,
        message: "Codex CLI configured successfully".to_string(),
        config_path: Some(config_path),
        backup_path,
    }
}

fn configure_gemini_cli(input: &ConfigurationInput) -> ConfigurationResult {
    let base_url = input.proxy_url.replace("/v1", "");

    let exports = format!(
        r#"# CLIProxyAPI Configuration for Gemini CLI
export CODE_ASSIST_ENDPOINT="{}"
export GEMINI_API_KEY="{}"
"#,
        base_url, input.api_key
    );

    ConfigurationResult {
        success: true,
        message: format!(
            "Add these to your shell profile (~/.zshrc or ~/.bashrc):\n\n{}",
            exports
        ),
        config_path: None,
        backup_path: None,
    }
}

fn configure_amp(input: &ConfigurationInput) -> ConfigurationResult {
    let home = get_home_dir();
    let config_dir = format!("{}/.config/amp", home);
    let data_dir = format!("{}/.local/share/amp", home);
    let settings_path = format!("{}/settings.json", config_dir);
    let secrets_path = format!("{}/secrets.json", data_dir);

    let base_url = input.proxy_url.replace("/v1", "");

    if let Err(e) = ensure_dir(&config_dir) {
        return ConfigurationResult {
            success: false,
            message: e,
            config_path: None,
            backup_path: None,
        };
    }

    if let Err(e) = ensure_dir(&data_dir) {
        return ConfigurationResult {
            success: false,
            message: e,
            config_path: None,
            backup_path: None,
        };
    }

    let settings_json = format!(
        r#"{{
  "amp.url": "{}"
}}"#,
        base_url
    );

    let secrets_json = format!(
        r#"{{
  "apiKey@{}": "{}"
}}"#,
        base_url, input.api_key
    );

    if let Err(e) = fs::write(&settings_path, &settings_json) {
        return ConfigurationResult {
            success: false,
            message: format!("Failed to write settings.json: {}", e),
            config_path: None,
            backup_path: None,
        };
    }

    if let Err(e) = fs::write(&secrets_path, &secrets_json) {
        return ConfigurationResult {
            success: false,
            message: format!("Failed to write secrets.json: {}", e),
            config_path: None,
            backup_path: None,
        };
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&secrets_path, fs::Permissions::from_mode(0o600));
    }

    ConfigurationResult {
        success: true,
        message: "Amp CLI configured successfully".to_string(),
        config_path: Some(settings_path),
        backup_path: None,
    }
}

fn configure_opencode(input: &ConfigurationInput) -> ConfigurationResult {
    let home = get_home_dir();
    let config_dir = format!("{}/.config/opencode", home);
    let config_path = format!("{}/opencode.json", config_dir);

    let base_url = format!("{}/v1", input.proxy_url.replace("/v1", ""));

    if let Err(e) = ensure_dir(&config_dir) {
        return ConfigurationResult {
            success: false,
            message: e,
            config_path: None,
            backup_path: None,
        };
    }

    let backup_path = backup_file(&config_path);

    let mut existing_config: serde_json::Map<String, serde_json::Value> =
        if let Ok(content) = fs::read_to_string(&config_path) {
            serde_json::from_str(&content).unwrap_or_default()
        } else {
            serde_json::Map::new()
        };

    if !existing_config.contains_key("$schema") {
        existing_config.insert(
            "$schema".to_string(),
            serde_json::json!("https://opencode.ai/config.json"),
        );
    }

    let quounter_provider = serde_json::json!({
        "name": "Quounter",
        "npm": "@ai-sdk/anthropic",
        "options": {
            "apiKey": input.api_key,
            "baseURL": base_url
        }
    });

    let mut providers = existing_config
        .get("provider")
        .and_then(|v| v.as_object())
        .cloned()
        .unwrap_or_default();

    providers.insert("quounter".to_string(), quounter_provider);
    existing_config.insert("provider".to_string(), serde_json::Value::Object(providers));

    let json_string = serde_json::to_string_pretty(&existing_config).unwrap_or_default();

    match fs::write(&config_path, &json_string) {
        Ok(_) => ConfigurationResult {
            success: true,
            message: "OpenCode configured successfully. Use /models to select quounter/* models."
                .to_string(),
            config_path: Some(config_path),
            backup_path,
        },
        Err(e) => ConfigurationResult {
            success: false,
            message: format!("Failed to write config: {}", e),
            config_path: None,
            backup_path: None,
        },
    }
}

fn configure_factory_droid(input: &ConfigurationInput) -> ConfigurationResult {
    let home = get_home_dir();
    let config_dir = format!("{}/.factory", home);
    let config_path = format!("{}/config.json", config_dir);

    let base_url = format!("{}/v1", input.proxy_url.replace("/v1", ""));

    if let Err(e) = ensure_dir(&config_dir) {
        return ConfigurationResult {
            success: false,
            message: e,
            config_path: None,
            backup_path: None,
        };
    }

    let backup_path = backup_file(&config_path);

    let mut existing_config: serde_json::Map<String, serde_json::Value> =
        if let Ok(content) = fs::read_to_string(&config_path) {
            serde_json::from_str(&content).unwrap_or_default()
        } else {
            serde_json::Map::new()
        };

    let custom_model = serde_json::json!({
        "name": "quounter-proxy",
        "base_url": base_url,
        "api_key": input.api_key
    });

    let mut custom_models = existing_config
        .get("custom_models")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    custom_models.retain(|m| {
        m.get("name")
            .and_then(|n| n.as_str())
            .map(|n| n != "quounter-proxy")
            .unwrap_or(true)
    });

    custom_models.push(custom_model);
    existing_config.insert(
        "custom_models".to_string(),
        serde_json::Value::Array(custom_models),
    );

    let json_string = serde_json::to_string_pretty(&existing_config).unwrap_or_default();

    match fs::write(&config_path, &json_string) {
        Ok(_) => ConfigurationResult {
            success: true,
            message: "Factory Droid configured successfully".to_string(),
            config_path: Some(config_path),
            backup_path,
        },
        Err(e) => ConfigurationResult {
            success: false,
            message: format!("Failed to write config: {}", e),
            config_path: None,
            backup_path: None,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_timestamp() {
        let ts = get_timestamp();
        assert!(ts > 0);
    }
}
