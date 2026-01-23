pub mod models;
pub mod services;

use std::path::PathBuf;
use std::sync::Arc;
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent, TrayIconId},
    AppHandle, Emitter, Manager, Runtime, State,
};
use tokio::sync::RwLock;

use models::{AuthFile, ProxyStatus, UsageStats, AIProvider, FallbackConfiguration, VirtualModel, FallbackEntry, FallbackRouteState, AvailableModel, AgentStatus, CLIAgent};
use services::{ManagementAPIClient, ProxyManager, AuthService, AuthProvider, KiroAuthMethod, quota_fetchers, agent_detection, agent_config, auth_file_scanner, LocalAuthFile, OAuthProvider};

fn get_fallback_config_path() -> PathBuf {
    let home_dir = dirs::home_dir().expect("Failed to get home directory");
    let data_dir = home_dir.join(".local/share/quounter");
    std::fs::create_dir_all(&data_dir).ok();
    data_dir.join("fallback_config.json")
}

fn load_fallback_config() -> FallbackConfiguration {
    let path = get_fallback_config_path();
    if path.exists() {
        if let Ok(content) = std::fs::read_to_string(&path) {
            if let Ok(config) = serde_json::from_str(&content) {
                log::info!("Loaded fallback config from {:?}", path);
                return config;
            }
        }
    }
    log::info!("Using default fallback config");
    FallbackConfiguration::default()
}

fn save_fallback_config(config: &FallbackConfiguration) {
    let path = get_fallback_config_path();
    if let Ok(json) = serde_json::to_string_pretty(config) {
        if let Err(e) = std::fs::write(&path, json) {
            log::error!("Failed to save fallback config: {}", e);
        } else {
            log::debug!("Saved fallback config to {:?}", path);
        }
    }
}

pub struct AppState {
    pub proxy_manager: Arc<ProxyManager>,
    #[allow(dead_code)]
    api_client: Arc<RwLock<Option<ManagementAPIClient>>>,
    fallback_config: Arc<RwLock<FallbackConfiguration>>,
    route_states: Arc<RwLock<Vec<FallbackRouteState>>>,
}

impl AppState {
    pub fn new() -> Self {
        let fallback_config = load_fallback_config();
        Self {
            proxy_manager: Arc::new(ProxyManager::new()),
            api_client: Arc::new(RwLock::new(None)),
            fallback_config: Arc::new(RwLock::new(fallback_config)),
            route_states: Arc::new(RwLock::new(vec![])),
        }
    }

    pub async fn cleanup_on_start(&self) {
        self.proxy_manager.cleanup_orphan_processes().await;
    }

    pub async fn get_api_client(&self) -> Option<ManagementAPIClient> {
        let status = self.proxy_manager.status().await;
        if status.running {
            Some(ManagementAPIClient::new_local(
                self.proxy_manager.management_url(),
                self.proxy_manager.management_key_async().await,
            ))
        } else {
            None
        }
    }
    
    pub async fn save_fallback_config(&self) {
        let config = self.fallback_config.read().await;
        save_fallback_config(&config);
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

const TRAY_ID: &str = "quounter-tray";

fn build_tray_menu<R: Runtime>(app: &AppHandle<R>, quotas: &[quota_fetchers::QuotaInfo], proxy_running: bool) -> tauri::Result<Menu<R>> {
    let proxy_status_text = if proxy_running { "● Proxy Running" } else { "○ Proxy Stopped" };
    let proxy_status = MenuItem::with_id(app, "proxy_status", proxy_status_text, false, None::<&str>)?;
    let toggle_proxy = MenuItem::with_id(app, "toggle_proxy", if proxy_running { "Stop Proxy" } else { "Start Proxy" }, true, None::<&str>)?;
    
    let sep1 = PredefinedMenuItem::separator(app)?;
    
    let mut menu_items: Vec<&dyn tauri::menu::IsMenuItem<R>> = vec![&proxy_status, &toggle_proxy, &sep1];
    
    let mut quota_items: Vec<MenuItem<R>> = Vec::new();
    let mut submenu_items: Vec<Submenu<R>> = Vec::new();
    
    if quotas.is_empty() {
        let no_accounts = MenuItem::with_id(app, "no_accounts", "No accounts connected", false, None::<&str>)?;
        quota_items.push(no_accounts);
    } else {
        for quota in quotas.iter().take(8) {
            let account_display = if quota.account.len() > 20 {
                format!("{}...", &quota.account[..17])
            } else {
                quota.account.clone()
            };
            
            if quota.models.is_empty() {
                let item_text = format!("{}: {}", quota.provider, account_display);
                let item = MenuItem::with_id(app, &format!("quota_{}", quota.account), &item_text, false, None::<&str>)?;
                quota_items.push(item);
            } else {
                let mut model_items: Vec<MenuItem<R>> = Vec::new();
                for model in quota.models.iter().take(5) {
                    let model_text = if model.percentage >= 0.0 {
                        let bar = format_quota_bar(model.percentage);
                        format!("{} {} {:.0}%", model.name, bar, model.percentage)
                    } else {
                        format!("{} - No data", model.name)
                    };
                    let model_item = MenuItem::with_id(
                        app,
                        &format!("model_{}_{}", quota.account, model.name),
                        &model_text,
                        false,
                        None::<&str>
                    )?;
                    model_items.push(model_item);
                }
                
                if !model_items.is_empty() {
                    let refs: Vec<&dyn tauri::menu::IsMenuItem<R>> = model_items.iter().map(|i| i as &dyn tauri::menu::IsMenuItem<R>).collect();
                    let submenu_title = format!("{}: {}", quota.provider, account_display);
                    let submenu = Submenu::with_id_and_items(app, &format!("sub_{}", quota.account), &submenu_title, true, &refs)?;
                    submenu_items.push(submenu);
                }
            }
        }
    }
    
    for item in &quota_items {
        menu_items.push(item);
    }
    for submenu in &submenu_items {
        menu_items.push(submenu);
    }
    
    let sep2 = PredefinedMenuItem::separator(app)?;
    let show_item = MenuItem::with_id(app, "show", "Open Quounter", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    
    menu_items.push(&sep2);
    menu_items.push(&show_item);
    menu_items.push(&quit_item);
    
    Menu::with_items(app, &menu_items)
}

fn format_quota_bar(percentage: f64) -> String {
    let filled = (percentage / 20.0).round() as usize;
    let empty = 5 - filled.min(5);
    format!("[{}{}]", "█".repeat(filled.min(5)), "░".repeat(empty))
}

#[tauri::command]
async fn update_tray_menu(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let proxy_status = state.proxy_manager.status().await;
    
    let proxy_url = if let Some(client) = state.get_api_client().await {
        client.fetch_config().await.ok().and_then(|c| c.proxy_url)
    } else {
        None
    };
    
    let quotas = tokio::task::spawn_blocking(move || {
        quota_fetchers::get_all_quotas_with_proxy(proxy_url)
    })
    .await
    .map_err(|e| e.to_string())?;
    
    let menu = build_tray_menu(&app, &quotas, proxy_status.running)
        .map_err(|e| e.to_string())?;
    
    if let Some(tray) = app.tray_by_id(&TrayIconId::new(TRAY_ID)) {
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
        log::info!("Tray menu updated with {} quota entries", quotas.len());
    }
    
    Ok(())
}

async fn update_tray_menu_internal<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let state = app.try_state::<AppState>().ok_or("No state")?;
    let proxy_status = state.proxy_manager.status().await;
    
    let proxy_url = if let Some(client) = state.get_api_client().await {
        client.fetch_config().await.ok().and_then(|c| c.proxy_url)
    } else {
        None
    };
    
    let quotas = tokio::task::spawn_blocking(move || {
        quota_fetchers::get_all_quotas_with_proxy(proxy_url)
    })
    .await
    .map_err(|e| e.to_string())?;
    
    let menu = build_tray_menu(app, &quotas, proxy_status.running)
        .map_err(|e| e.to_string())?;
    
    if let Some(tray) = app.tray_by_id(&TrayIconId::new(TRAY_ID)) {
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
        log::debug!("Tray menu updated internally with {} quota entries", quotas.len());
    }
    
    Ok(())
}

#[tauri::command]
async fn get_proxy_status(state: State<'_, AppState>) -> Result<ProxyStatus, String> {
    Ok(state.proxy_manager.status().await)
}

#[tauri::command]
async fn start_proxy(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.proxy_manager.start().await.map_err(|e| e.to_string())?;
    let status = state.proxy_manager.status().await;
    let _ = app.emit("proxy-status-changed", &status);
    let _ = update_tray_menu_internal(&app).await;
    Ok(())
}

#[tauri::command]
async fn stop_proxy(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    state.proxy_manager.stop().await;
    let status = state.proxy_manager.status().await;
    let _ = app.emit("proxy-status-changed", &status);
    let _ = update_tray_menu_internal(&app).await;
    Ok(())
}

#[tauri::command]
async fn toggle_proxy(app: AppHandle, state: State<'_, AppState>) -> Result<ProxyStatus, String> {
    state.proxy_manager.toggle().await.map_err(|e| e.to_string())?;
    let status = state.proxy_manager.status().await;
    let _ = app.emit("proxy-status-changed", &status);
    let _ = update_tray_menu_internal(&app).await;
    Ok(status)
}

#[tauri::command]
async fn is_binary_installed(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(state.proxy_manager.is_binary_installed())
}

#[tauri::command]
async fn download_binary(state: State<'_, AppState>) -> Result<(), String> {
    state.proxy_manager.download_and_install().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn restart_proxy(app: AppHandle, state: State<'_, AppState>) -> Result<ProxyStatus, String> {
    state.proxy_manager.restart().await.map_err(|e| e.to_string())?;
    let status = state.proxy_manager.status().await;
    let _ = app.emit("proxy-status-changed", &status);
    let _ = update_tray_menu_internal(&app).await;
    Ok(status)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryVersionInfo {
    current_version: Option<String>,
    latest_version: Option<String>,
    update_available: bool,
}

#[tauri::command]
async fn check_binary_update(state: State<'_, AppState>) -> Result<BinaryVersionInfo, String> {
    let current_raw = state.proxy_manager.get_binary_version().await;
    let latest_raw = state.proxy_manager.get_latest_version().await.ok();
    
    fn normalize_version(v: &str) -> String {
        let v = v.trim();
        if let Some(caps) = regex::Regex::new(r"(?i)(?:version:\s*)?v?(\d+\.\d+\.\d+(?:-\d+)?)")
            .ok()
            .and_then(|re| re.captures(v))
        {
            return caps.get(1).map(|m| m.as_str().to_string()).unwrap_or_default();
        }
        v.to_string()
    }
    
    let current_normalized = current_raw.as_ref().map(|s| normalize_version(s));
    let latest_normalized = latest_raw.as_ref().map(|s| normalize_version(s));
    
    let update_available = match (&current_normalized, &latest_normalized) {
        (Some(curr), Some(lat)) => {
            !curr.is_empty() && !lat.is_empty() && lat != curr
        }
        _ => false,
    };
    
    Ok(BinaryVersionInfo {
        current_version: current_normalized,
        latest_version: latest_normalized,
        update_available,
    })
}

#[tauri::command]
async fn update_binary(state: State<'_, AppState>) -> Result<(), String> {
    let was_running = state.proxy_manager.status().await.running;
    
    if was_running {
        state.proxy_manager.stop().await;
    }
    
    state.proxy_manager.download_and_install().await.map_err(|e| e.to_string())?;
    
    if was_running {
        state.proxy_manager.start().await.map_err(|e| e.to_string())?;
    }
    
    Ok(())
}

#[tauri::command]
async fn fetch_auth_files(state: State<'_, AppState>) -> Result<Vec<AuthFile>, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.fetch_auth_files().await.map_err(|e| e.to_string())
}

#[tauri::command]
fn scan_local_auth_files() -> Vec<LocalAuthFile> {
    auth_file_scanner::scan_auth_files()
}

#[tauri::command]
async fn fetch_usage_stats(state: State<'_, AppState>) -> Result<UsageStats, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.fetch_usage_stats().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn delete_auth_file(state: State<'_, AppState>, name: String) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.delete_auth_file(&name).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn toggle_auth_file(_state: State<'_, AppState>, name: String, disable: bool) -> Result<(), String> {
    let auth_dir = dirs::home_dir()
        .ok_or("Cannot find home directory")?
        .join(".cli-proxy-api");
    
    let base_name = name.trim_end_matches(".disabled");
    let current_path = auth_dir.join(&name);
    let json_path = auth_dir.join(format!("{}", base_name));
    let disabled_path = auth_dir.join(format!("{}.disabled", base_name));
    
    if disable {
        if current_path.exists() && !name.ends_with(".disabled") {
            std::fs::rename(&json_path, &disabled_path)
                .map_err(|e| format!("Failed to disable: {}", e))?;
        }
    } else {
        if disabled_path.exists() {
            std::fs::rename(&disabled_path, &json_path)
                .map_err(|e| format!("Failed to enable: {}", e))?;
        }
    }
    
    Ok(())
}

#[tauri::command]
async fn set_auth_file_quota_out(name: String, quota_out: bool) -> Result<(), String> {
    let auth_dir = dirs::home_dir()
        .ok_or("Cannot find home directory")?
        .join(".cli-proxy-api");
    
    let base_name = name
        .trim_end_matches(".disabled")
        .trim_end_matches(".quota_out");
    
    let has_disabled = name.ends_with(".disabled") || 
        auth_dir.join(format!("{}.quota_out.disabled", base_name)).exists();
    
    let current_path = auth_dir.join(&name);
    
    let possible_paths = vec![
        auth_dir.join(format!("{}", base_name)),
        auth_dir.join(format!("{}.quota_out", base_name)),
        auth_dir.join(format!("{}.disabled", base_name)),
        auth_dir.join(format!("{}.quota_out.disabled", base_name)),
    ];
    
    let existing_path = possible_paths.iter()
        .find(|p| p.exists())
        .cloned()
        .unwrap_or(current_path);
    
    if !existing_path.exists() {
        return Err(format!("Auth file not found: {}", name));
    }
    
    let target_name = if quota_out {
        if has_disabled {
            format!("{}.quota_out.disabled", base_name)
        } else {
            format!("{}.quota_out", base_name)
        }
    } else {
        if has_disabled {
            format!("{}.disabled", base_name)
        } else {
            base_name.to_string()
        }
    };
    
    let target_path = auth_dir.join(&target_name);
    
    if existing_path != target_path {
        std::fs::rename(&existing_path, &target_path)
            .map_err(|e| format!("Failed to rename auth file: {}", e))?;
    }
    
    Ok(())
}

#[tauri::command]
async fn fetch_api_keys(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.fetch_api_keys().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn add_api_key(state: State<'_, AppState>, key: String) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.add_api_key(&key).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn delete_api_key(state: State<'_, AppState>, key: String) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.delete_api_key(&key).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn update_api_key(state: State<'_, AppState>, old_key: String, new_key: String) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.update_api_key(&old_key, &new_key).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_routing_strategy(state: State<'_, AppState>, strategy: String) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_routing_strategy(&strategy).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_routing_strategy(state: State<'_, AppState>) -> Result<String, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.get_routing_strategy().await.map_err(|e| e.to_string())
}

#[derive(serde::Deserialize)]
struct FallbackConfigInput {
    #[serde(rename = "switchProject")]
    switch_project: Option<bool>,
    #[serde(rename = "switchPreviewModel")]
    switch_preview_model: Option<bool>,
    #[serde(rename = "requestRetry")]
    request_retry: Option<i32>,
    #[serde(rename = "maxRetryInterval")]
    max_retry_interval: Option<i32>,
}

#[tauri::command]
async fn get_fallback_config(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    
    let config = client.fetch_config().await.map_err(|e| e.to_string())?;
    
    Ok(serde_json::json!({
        "switchProject": config.quota_exceeded.as_ref().and_then(|q| q.switch_project).unwrap_or(true),
        "switchPreviewModel": config.quota_exceeded.as_ref().and_then(|q| q.switch_preview_model).unwrap_or(true),
        "requestRetry": config.request_retry.unwrap_or(3),
        "maxRetryInterval": config.max_retry_interval.unwrap_or(30)
    }))
}

#[tauri::command]
async fn set_fallback_config(state: State<'_, AppState>, config: FallbackConfigInput) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    
    if let Some(switch_project) = config.switch_project {
        client.set_quota_exceeded_switch_project(switch_project).await.map_err(|e| e.to_string())?;
    }
    if let Some(switch_preview_model) = config.switch_preview_model {
        client.set_quota_exceeded_switch_preview_model(switch_preview_model).await.map_err(|e| e.to_string())?;
    }
    if let Some(request_retry) = config.request_retry {
        client.set_request_retry(request_retry).await.map_err(|e| e.to_string())?;
    }
    if let Some(max_retry_interval) = config.max_retry_interval {
        client.set_max_retry_interval(max_retry_interval).await.map_err(|e| e.to_string())?;
    }
    
    Ok(())
}

#[tauri::command]
fn get_all_providers() -> Vec<serde_json::Value> {
    AIProvider::all()
        .iter()
        .map(|p| {
            serde_json::json!({
                "id": serde_json::to_value(p).unwrap(),
                "displayName": p.display_name(),
                "color": p.color(),
                "supportsQuotaOnlyMode": p.supports_quota_only_mode(),
                "isQuotaTrackingOnly": p.is_quota_tracking_only(),
            })
        })
        .collect()
}

#[tauri::command]
async fn fetch_direct_quotas(state: State<'_, AppState>) -> Result<Vec<quota_fetchers::QuotaInfo>, String> {
    let proxy_url = state.proxy_manager.get_proxy_url().await;
    
    tokio::task::spawn_blocking(move || quota_fetchers::get_all_quotas_with_proxy(proxy_url))
        .await
        .map_err(|e| format!("Task join error: {}", e))
}

#[tauri::command]
async fn authenticate(state: State<'_, AppState>, provider: String) -> Result<serde_json::Value, String> {
    let auth_provider = AuthProvider::from_string(&provider)
        .ok_or_else(|| format!("Unknown provider: {}", provider))?;
    
    let auth_service = AuthService::new(
        state.proxy_manager.binary_path().clone(),
        state.proxy_manager.config_path().clone(),
    );
    
    let result = auth_service.authenticate(auth_provider).await;
    
    Ok(serde_json::json!({
        "success": result.success,
        "message": result.message,
        "deviceCode": result.device_code,
        "verificationUrl": result.verification_url,
        "completed": result.completed
    }))
}

#[tauri::command]
async fn start_oauth(state: State<'_, AppState>, provider: String, project_id: Option<String>) -> Result<serde_json::Value, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running. Start the proxy first.".to_string());
    };
    
    let oauth_provider = OAuthProvider::from_string(&provider)
        .ok_or_else(|| format!("Unknown OAuth provider: {}", provider))?;
    
    let result = client.start_oauth(oauth_provider, project_id.as_deref()).await
        .map_err(|e| format!("Failed to start OAuth: {}", e))?;
    
    Ok(serde_json::json!({
        "url": result.url,
        "state": result.state,
        "status": result.status
    }))
}

#[tauri::command]
async fn get_oauth_status(state: State<'_, AppState>, oauth_state: String) -> Result<serde_json::Value, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    
    let result = client.get_oauth_status(&oauth_state).await
        .map_err(|e| format!("Failed to get OAuth status: {}", e))?;
    
    Ok(serde_json::json!({
        "status": result.status,
        "error": result.error
    }))
}

#[tauri::command]
async fn submit_oauth_callback(state: State<'_, AppState>, provider: String, redirect_url: String) -> Result<serde_json::Value, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    
    let oauth_provider = OAuthProvider::from_string(&provider)
        .ok_or_else(|| format!("Unknown OAuth provider: {}", provider))?;
    
    let result = client.submit_oauth_callback(oauth_provider, &redirect_url).await
        .map_err(|e| format!("Failed to submit callback: {}", e))?;
    
    Ok(serde_json::json!({
        "status": result.status,
        "error": result.error
    }))
}

#[tauri::command]
async fn authenticate_kiro(state: State<'_, AppState>, method: String) -> Result<serde_json::Value, String> {
    let kiro_method = match method.as_str() {
        "google" => KiroAuthMethod::Google,
        "aws-login" => KiroAuthMethod::AwsLogin,
        "aws-auth-code" => KiroAuthMethod::AwsAuthCode,
        "import" => KiroAuthMethod::Import,
        _ => return Err(format!("Unknown Kiro auth method: {}", method)),
    };
    
    let auth_service = AuthService::new(
        state.proxy_manager.binary_path().clone(),
        state.proxy_manager.config_path().clone(),
    );
    
    let result = auth_service.authenticate_kiro(kiro_method).await;
    
    Ok(serde_json::json!({
        "success": result.success,
        "message": result.message,
        "deviceCode": result.device_code,
        "verificationUrl": result.verification_url,
        "completed": result.completed
    }))
}

#[tauri::command]
async fn fetch_logs(state: State<'_, AppState>, after: Option<i64>) -> Result<serde_json::Value, String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    
    let response = client.fetch_logs(after).await.map_err(|e| e.to_string())?;
    
    Ok(serde_json::json!({
        "lines": response.lines,
        "lineCount": response.line_count,
        "latestTimestamp": response.latest_timestamp
    }))
}

#[tauri::command]
async fn clear_logs(state: State<'_, AppState>) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.clear_logs().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_debug_mode(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_debug(enabled).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_request_history(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let Some(client) = state.get_api_client().await else {
        return Ok(serde_json::json!({
            "entries": [],
            "stats": {
                "totalRequests": 0,
                "successfulRequests": 0,
                "failedRequests": 0,
                "totalInputTokens": 0,
                "totalOutputTokens": 0,
                "averageDurationMs": 0
            }
        }));
    };
    
    let usage_stats = client.fetch_usage_stats().await.map_err(|e| e.to_string())?;
    
    let mut entries: Vec<serde_json::Value> = Vec::new();
    let mut total_input_tokens: i64 = 0;
    let mut total_output_tokens: i64 = 0;
    
    if let Some(ref usage) = usage_stats.usage {
        if let Some(ref apis) = usage.apis {
            for (api_key, api_snapshot) in apis {
                if let Some(ref models) = api_snapshot.models {
                    for (model_name, model_snapshot) in models {
                        if let Some(ref details) = model_snapshot.details {
                            for detail in details {
                                let input_tokens = detail.tokens.as_ref()
                                    .and_then(|t| t.input_tokens)
                                    .unwrap_or(0);
                                let output_tokens = detail.tokens.as_ref()
                                    .and_then(|t| t.output_tokens)
                                    .unwrap_or(0);
                                let reasoning_tokens = detail.tokens.as_ref()
                                    .and_then(|t| t.reasoning_tokens);
                                let cached_tokens = detail.tokens.as_ref()
                                    .and_then(|t| t.cached_tokens);
                                let total_tokens = detail.tokens.as_ref()
                                    .and_then(|t| t.total_tokens);
                                
                                total_input_tokens += input_tokens;
                                total_output_tokens += output_tokens;
                                
                                entries.push(serde_json::json!({
                                    "id": format!("{}-{}-{}", api_key, model_name, detail.timestamp.clone().unwrap_or_default()),
                                    "timestamp": detail.timestamp,
                                    "method": "POST",
                                    "endpoint": api_key,
                                    "provider": api_key,
                                    "model": model_name,
                                    "source": detail.source,
                                    "authIndex": detail.auth_index,
                                    "inputTokens": input_tokens,
                                    "outputTokens": output_tokens,
                                    "reasoningTokens": reasoning_tokens,
                                    "cachedTokens": cached_tokens,
                                    "totalTokens": total_tokens,
                                    "statusCode": if detail.failed.unwrap_or(false) { 500 } else { 200 },
                                    "failed": detail.failed,
                                    "errorMessage": if detail.failed.unwrap_or(false) { Some("Request failed") } else { None::<&str> }
                                }));
                            }
                        }
                    }
                }
            }
        }
    }
    
    entries.sort_by(|a, b| {
        let ts_a = a.get("timestamp").and_then(|v| v.as_str()).unwrap_or("");
        let ts_b = b.get("timestamp").and_then(|v| v.as_str()).unwrap_or("");
        ts_b.cmp(ts_a)
    });
    
    let total_requests = usage_stats.usage.as_ref()
        .and_then(|u| u.total_requests)
        .unwrap_or(0) as i64;
    let success_count = usage_stats.usage.as_ref()
        .and_then(|u| u.success_count)
        .unwrap_or(0) as i64;
    let failure_count = usage_stats.usage.as_ref()
        .and_then(|u| u.failure_count)
        .unwrap_or(0) as i64;
    
    Ok(serde_json::json!({
        "entries": entries,
        "stats": {
            "totalRequests": total_requests,
            "successfulRequests": success_count,
            "failedRequests": failure_count,
            "totalInputTokens": total_input_tokens,
            "totalOutputTokens": total_output_tokens
        }
    }))
}

#[tauri::command]
async fn clear_request_history(_state: State<'_, AppState>) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
async fn detect_agents(state: State<'_, AppState>) -> Result<Vec<AgentStatus>, String> {
    let port = state.proxy_manager.port();
    tokio::task::spawn_blocking(move || agent_detection::detect_all_agents_with_port(port))
        .await
        .map_err(|e| format!("Task join error: {}", e))
}

#[tauri::command]
async fn configure_agent(
    state: State<'_, AppState>,
    agent_id: String,
    _port: u16,
) -> Result<agent_config::ConfigurationResult, String> {
    let agent: CLIAgent = serde_json::from_value(serde_json::Value::String(agent_id.clone()))
        .map_err(|_| format!("Unknown agent: {}", agent_id))?;

    let api_keys = if let Some(client) = state.get_api_client().await {
        client.fetch_api_keys().await.unwrap_or_default()
    } else {
        vec![]
    };

    let api_key = api_keys.first().cloned().unwrap_or_default();
    let proxy_url = format!("http://localhost:{}/v1", state.proxy_manager.port());

    let input = agent_config::ConfigurationInput {
        proxy_url,
        api_key,
    };

    let result = tokio::task::spawn_blocking(move || agent_config::configure_agent(agent, &input))
        .await
        .map_err(|e| format!("Task join error: {}", e))?;

    Ok(result)
}

#[tauri::command]
async fn get_virtual_models(state: State<'_, AppState>) -> Result<FallbackConfiguration, String> {
    let config = state.fallback_config.read().await;
    Ok(config.clone())
}

#[tauri::command]
async fn set_virtual_models_enabled(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    {
        let mut config = state.fallback_config.write().await;
        config.is_enabled = enabled;
    }
    state.save_fallback_config().await;
    Ok(())
}

#[tauri::command]
async fn add_virtual_model(state: State<'_, AppState>, name: String) -> Result<Option<VirtualModel>, String> {
    let model = {
        let mut config = state.fallback_config.write().await;
        
        let trimmed_name = name.trim().to_string();
        if config.virtual_models.iter().any(|m| m.name.to_lowercase() == trimmed_name.to_lowercase()) {
            return Ok(None);
        }
        
        let model = VirtualModel {
            id: uuid::Uuid::new_v4().to_string(),
            name: trimmed_name,
            fallback_entries: vec![],
            is_enabled: true,
        };
        
        config.virtual_models.push(model.clone());
        model
    };
    state.save_fallback_config().await;
    Ok(Some(model))
}

#[tauri::command]
async fn remove_virtual_model(state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let mut config = state.fallback_config.write().await;
        config.virtual_models.retain(|m| m.id != id);
        
        let mut routes = state.route_states.write().await;
        routes.retain(|r| {
            !config.virtual_models.iter().all(|m| m.id != id || m.name != r.virtual_model_name)
        });
    }
    state.save_fallback_config().await;
    Ok(())
}

#[tauri::command]
async fn rename_virtual_model(state: State<'_, AppState>, id: String, new_name: String) -> Result<bool, String> {
    let renamed = {
        let mut config = state.fallback_config.write().await;
        
        let trimmed_name = new_name.trim().to_string();
        let is_duplicate = config.virtual_models.iter().any(|m| {
            m.id != id && m.name.to_lowercase() == trimmed_name.to_lowercase()
        });
        
        if is_duplicate {
            return Ok(false);
        }
        
        if let Some(model) = config.virtual_models.iter_mut().find(|m| m.id == id) {
            model.name = trimmed_name;
            true
        } else {
            false
        }
    };
    if renamed {
        state.save_fallback_config().await;
    }
    Ok(renamed)
}

#[tauri::command]
async fn toggle_virtual_model(state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let mut config = state.fallback_config.write().await;
        
        if let Some(model) = config.virtual_models.iter_mut().find(|m| m.id == id) {
            model.is_enabled = !model.is_enabled;
        }
    }
    state.save_fallback_config().await;
    Ok(())
}

#[tauri::command]
async fn add_fallback_entry(
    state: State<'_, AppState>,
    model_id: String,
    provider: String,
    target_model_id: String,
    fork: Option<bool>,
) -> Result<(), String> {
    {
        let mut config = state.fallback_config.write().await;
        
        if let Some(model) = config.virtual_models.iter_mut().find(|m| m.id == model_id) {
            let next_priority = model.fallback_entries.iter().map(|e| e.priority).max().unwrap_or(0) + 1;
            
            let entry = FallbackEntry {
                id: uuid::Uuid::new_v4().to_string(),
                provider,
                model_id: target_model_id,
                priority: next_priority,
                fork,
            };
            
            model.fallback_entries.push(entry);
        }
    }
    state.save_fallback_config().await;
    Ok(())
}

#[tauri::command]
async fn remove_fallback_entry(state: State<'_, AppState>, model_id: String, entry_id: String) -> Result<(), String> {
    {
        let mut config = state.fallback_config.write().await;
        
        if let Some(model) = config.virtual_models.iter_mut().find(|m| m.id == model_id) {
            model.fallback_entries.retain(|e| e.id != entry_id);
            
            let mut sorted: Vec<_> = model.fallback_entries.iter_mut().collect();
            sorted.sort_by_key(|e| e.priority);
            for (idx, entry) in sorted.into_iter().enumerate() {
                entry.priority = (idx + 1) as i32;
            }
        }
    }
    state.save_fallback_config().await;
    Ok(())
}

#[tauri::command]
async fn move_fallback_entry(
    state: State<'_, AppState>,
    model_id: String,
    from_index: usize,
    to_index: usize,
) -> Result<(), String> {
    {
        let mut config = state.fallback_config.write().await;
        
        if let Some(model) = config.virtual_models.iter_mut().find(|m| m.id == model_id) {
            model.fallback_entries.sort_by_key(|e| e.priority);
            
            if from_index < model.fallback_entries.len() && to_index <= model.fallback_entries.len() {
                let entry = model.fallback_entries.remove(from_index);
                let insert_idx = if to_index > from_index { to_index - 1 } else { to_index };
                model.fallback_entries.insert(insert_idx.min(model.fallback_entries.len()), entry);
                
                for (idx, entry) in model.fallback_entries.iter_mut().enumerate() {
                    entry.priority = (idx + 1) as i32;
                }
            }
        }
    }
    state.save_fallback_config().await;
    Ok(())
}

#[tauri::command]
async fn get_active_route_states(state: State<'_, AppState>) -> Result<Vec<FallbackRouteState>, String> {
    let routes = state.route_states.read().await;
    Ok(routes.clone())
}

#[tauri::command]
async fn clear_all_route_states(state: State<'_, AppState>) -> Result<(), String> {
    let mut routes = state.route_states.write().await;
    routes.clear();
    Ok(())
}

#[tauri::command]
async fn sync_virtual_models_to_proxy(state: State<'_, AppState>) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    
    let config = state.fallback_config.read().await;
    
    let mut mappings: std::collections::HashMap<String, Vec<services::management_api::OAuthModelMapping>> = 
        std::collections::HashMap::new();
    
    if !config.is_enabled {
        client.set_oauth_model_mappings(&mappings).await.map_err(|e| e.to_string())?;
        return Ok(());
    }
    
    for model in config.virtual_models.iter().filter(|m| m.is_enabled && !m.fallback_entries.is_empty()) {
        let sorted_entries: Vec<_> = {
            let mut entries = model.fallback_entries.clone();
            entries.sort_by_key(|e| e.priority);
            entries
        };
        
        for entry in sorted_entries {
            let provider_key = entry.provider.to_lowercase();
            
            let mapping = services::management_api::OAuthModelMapping {
                name: entry.model_id.clone(),
                alias: model.name.clone(),
                fork: entry.fork.unwrap_or(true),
            };
            
            mappings.entry(provider_key).or_default().push(mapping);
        }
    }
    
    client.set_oauth_model_mappings(&mappings).await.map_err(|e| e.to_string())?;
    
    Ok(())
}

#[tauri::command]
async fn get_available_models(state: State<'_, AppState>) -> Result<Vec<AvailableModel>, String> {
    let proxy_status = state.proxy_manager.status().await;
    if !proxy_status.running {
        return Ok(vec![]);
    }

    let base_url = state.proxy_manager.base_url();
    let management_key = state.proxy_manager.management_key_async().await;
    
    let client = ManagementAPIClient::new_local(
        format!("{}/v0/management", base_url),
        management_key.clone(),
    );
    
    let api_keys = client.fetch_api_keys().await.unwrap_or_default();
    let api_key = api_keys.first().cloned().unwrap_or(management_key);
    
    let http_client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let response = http_client
        .get(format!("{}/v1/models", base_url))
        .header("Authorization", format!("Bearer {}", api_key))
        .send()
        .await
        .map_err(|e| format!("Failed to fetch models: {}", e))?;

    if !response.status().is_success() {
        return Ok(vec![]);
    }

    let data: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
    
    let mut models: Vec<AvailableModel> = vec![];
    
    if let Some(models_array) = data.get("data").and_then(|v| v.as_array()) {
        for model in models_array {
            let model_id = model.get("id").and_then(|v| v.as_str()).unwrap_or_default();
            let source_account = model.get("owned_by").and_then(|v| v.as_str()).unwrap_or("unknown");
            
            if !model_id.is_empty() {
                // Determine the real provider based on model name pattern
                let provider = detect_model_provider(model_id, source_account);
                
                models.push(AvailableModel {
                    provider,
                    model_id: model_id.to_string(),
                    display_name: model_id.to_string(),
                });
            }
        }
    }
    
    Ok(models)
}

/// Detects the real model provider based on the model name pattern.
/// CLIProxy returns `owned_by` as the source account, not the model family.
/// For example, `claude-sonnet-4` might come with `owned_by: "github-copilot"`.
fn detect_model_provider(model_id: &str, fallback: &str) -> String {
    let model_lower = model_id.to_lowercase();
    
    // Claude models
    if model_lower.starts_with("claude-") || model_lower.contains("claude") {
        return "Claude".to_string();
    }
    
    // Gemini models
    if model_lower.starts_with("gemini-") || model_lower.contains("gemini") {
        return "Gemini".to_string();
    }
    
    // OpenAI/GPT models
    if model_lower.starts_with("gpt-") || model_lower.starts_with("o1-") || model_lower.starts_with("o3-") {
        return "OpenAI".to_string();
    }
    
    // Grok models (xAI)
    if model_lower.starts_with("grok-") {
        return "xAI".to_string();
    }
    
    // Qwen models
    if model_lower.starts_with("qwen") {
        return "Qwen".to_string();
    }
    
    // GLM models
    if model_lower.starts_with("glm-") {
        return "GLM".to_string();
    }
    
    // DeepSeek models
    if model_lower.starts_with("deepseek-") || model_lower.contains("deepseek") {
        return "DeepSeek".to_string();
    }
    
    // Kimi/Moonshot models
    if model_lower.starts_with("kimi-") || model_lower.contains("moonshot") {
        return "Moonshot".to_string();
    }
    
    // Llama models
    if model_lower.starts_with("llama-") || model_lower.contains("llama") {
        return "Meta".to_string();
    }
    
    // Mistral models
    if model_lower.starts_with("mistral-") || model_lower.contains("mistral") || model_lower.contains("mixtral") {
        return "Mistral".to_string();
    }
    
    // Codex specific models
    if model_lower.contains("-codex") {
        return "OpenAI".to_string();
    }
    
    // Fallback to source account with proper capitalization
    match fallback.to_lowercase().as_str() {
        "github-copilot" => "GitHub Copilot".to_string(),
        "antigravity" => "Antigravity".to_string(),
        "codex" => "OpenAI".to_string(),
        "openai" => "OpenAI".to_string(),
        "vertex" => "Vertex AI".to_string(),
        "gemini-cli" => "Gemini".to_string(),
        "aistudio" => "AI Studio".to_string(),
        "iflow" => "iFlow".to_string(),
        "qwen" => "Qwen".to_string(),
        _ => fallback.to_string(),
    }
}

#[tauri::command]
async fn get_management_key(state: State<'_, AppState>) -> Result<String, String> {
    Ok(state.proxy_manager.management_key_async().await)
}

#[tauri::command]
async fn regenerate_management_key(state: State<'_, AppState>) -> Result<String, String> {
    let new_key = state.proxy_manager.regenerate_management_key().await;
    Ok(new_key)
}

#[tauri::command]
async fn set_proxy_port(state: State<'_, AppState>, port: u16) -> Result<(), String> {
    state.proxy_manager.set_port(port).await;
    Ok(())
}

#[tauri::command]
async fn get_proxy_port(state: State<'_, AppState>) -> Result<u16, String> {
    let status = state.proxy_manager.status().await;
    Ok(status.port)
}

#[tauri::command]
async fn get_proxy_config(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let Some(client) = state.get_api_client().await else {
        return Ok(serde_json::json!(null));
    };
    
    let config = client.fetch_config().await.map_err(|e| e.to_string())?;
    
    Ok(serde_json::json!({
        "proxy_url": config.proxy_url,
        "request_retry": config.request_retry,
        "max_retry_interval": config.max_retry_interval,
        "logging_to_file": config.logging_to_file,
        "request_log": config.request_log,
        "debug": config.debug,
        "quota_exceeded": {
            "switch_project": config.quota_exceeded.as_ref().and_then(|q| q.switch_project),
            "switch_preview_model": config.quota_exceeded.as_ref().and_then(|q| q.switch_preview_model)
        }
    }))
}

#[tauri::command]
async fn set_proxy_url(state: State<'_, AppState>, url: String) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_proxy_url(&url).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn delete_proxy_url(state: State<'_, AppState>) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.delete_proxy_url().await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_quota_exceeded_switch_project(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_quota_exceeded_switch_project(enabled).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_quota_exceeded_switch_preview_model(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_quota_exceeded_switch_preview_model(enabled).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_request_retry(state: State<'_, AppState>, count: i32) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_request_retry(count).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_max_retry_interval(state: State<'_, AppState>, seconds: i32) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_max_retry_interval(seconds).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_logging_to_file(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_logging_to_file(enabled).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_request_log(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_request_log(enabled).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_streaming_keepalive(state: State<'_, AppState>, seconds: i32) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_streaming_keepalive(seconds).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_streaming_bootstrap_retries(state: State<'_, AppState>, retries: i32) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_streaming_bootstrap_retries(retries).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_force_model_prefix(state: State<'_, AppState>, enabled: bool) -> Result<(), String> {
    let Some(client) = state.get_api_client().await else {
        return Err("Proxy not running".to_string());
    };
    client.set_force_model_prefix(enabled).await.map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
struct TestConnectionResult {
    success: bool,
    message: String,
    #[serde(rename = "latencyMs")]
    latency_ms: Option<u64>,
}

#[tauri::command]
async fn test_upstream_proxy(url: String) -> Result<TestConnectionResult, String> {
    let start = std::time::Instant::now();
    
    if !url.starts_with("http://") && !url.starts_with("https://") && !url.starts_with("socks5://") && !url.starts_with("socks4://") {
        return Ok(TestConnectionResult {
            success: false,
            message: "Invalid URL: must start with http://, https://, socks4:// or socks5://".to_string(),
            latency_ms: None,
        });
    }
    
    let proxy = match reqwest::Proxy::all(&url) {
        Ok(p) => p,
        Err(e) => {
            return Ok(TestConnectionResult {
                success: false,
                message: format!("Invalid proxy URL: {}", e),
                latency_ms: None,
            });
        }
    };
    
    let client = match reqwest::Client::builder()
        .proxy(proxy)
        .timeout(std::time::Duration::from_secs(10))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return Ok(TestConnectionResult {
                success: false,
                message: format!("Failed to create client: {}", e),
                latency_ms: None,
            });
        }
    };
    
    match client.get("https://httpbin.org/ip").send().await {
        Ok(response) => {
            let latency = start.elapsed().as_millis() as u64;
            if response.status().is_success() {
                Ok(TestConnectionResult {
                    success: true,
                    message: format!("Proxy working ({}ms)", latency),
                    latency_ms: Some(latency),
                })
            } else {
                Ok(TestConnectionResult {
                    success: false,
                    message: format!("Proxy returned status: {}", response.status()),
                    latency_ms: Some(latency),
                })
            }
        }
        Err(e) => Ok(TestConnectionResult {
            success: false,
            message: format!("Connection failed: {}", e),
            latency_ms: None,
        }),
    }
}

#[tauri::command]
async fn test_proxy_connection(state: State<'_, AppState>) -> Result<TestConnectionResult, String> {
    let start = std::time::Instant::now();
    
    let Some(client) = state.get_api_client().await else {
        return Ok(TestConnectionResult {
            success: false,
            message: "Proxy not running".to_string(),
            latency_ms: None,
        });
    };
    
    match client.fetch_config().await {
        Ok(_) => {
            let latency = start.elapsed().as_millis() as u64;
            Ok(TestConnectionResult {
                success: true,
                message: "Connection successful".to_string(),
                latency_ms: Some(latency),
            })
        }
        Err(e) => Ok(TestConnectionResult {
            success: false,
            message: format!("Connection failed: {}", e),
            latency_ms: None,
        }),
    }
}

#[tauri::command]
fn get_agent_config_path(agent_id: String) -> Result<Option<String>, String> {
    let agent: CLIAgent = serde_json::from_value(serde_json::Value::String(agent_id.clone()))
        .map_err(|_| format!("Unknown agent: {}", agent_id))?;
    
    let config_paths = agent.config_paths();
    if config_paths.is_empty() {
        return Ok(None);
    }
    
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_else(|_| {
            dirs::home_dir()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| "/home".to_string())
        });
    
    let expanded_path = config_paths[0].replace("~", &home);
    
    if std::path::Path::new(&expanded_path).exists() {
        Ok(Some(expanded_path))
    } else {
        Ok(Some(expanded_path))
    }
}

#[tauri::command]
async fn open_agent_config(app: tauri::AppHandle, agent_id: String) -> Result<(), String> {
    let agent: CLIAgent = serde_json::from_value(serde_json::Value::String(agent_id.clone()))
        .map_err(|_| format!("Unknown agent: {}", agent_id))?;
    
    let config_paths = agent.config_paths();
    if config_paths.is_empty() {
        return Err(format!("{} doesn't have a config file (uses environment variables)", agent.display_name()));
    }
    
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .unwrap_or_else(|_| {
            dirs::home_dir()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|| "/home".to_string())
        });
    
    let expanded_path = config_paths[0].replace("~", &home);
    let path = std::path::Path::new(&expanded_path);
    
    if !path.exists() {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create config directory: {}", e))?;
        }
        std::fs::write(&expanded_path, "{}\n")
            .map_err(|e| format!("Failed to create config file: {}", e))?;
        log::info!("Created empty config file: {}", expanded_path);
    }
    
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(&expanded_path, None::<&str>)
        .map_err(|e| format!("Failed to open config: {}", e))?;
    
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::init();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(AppState::new())
        .setup(|app| {
            let state = app.state::<AppState>();
            let pm = state.proxy_manager.clone();
            tauri::async_runtime::spawn(async move {
                pm.cleanup_orphan_processes().await;
            });

            // Use embedded icon for reliable cross-platform tray icon loading
            let icon_bytes = include_bytes!("../icons/32x32.png");
            let tray_icon = match Image::from_bytes(icon_bytes) {
                Ok(img) => {
                    log::info!("Tray icon loaded successfully from embedded bytes");
                    img
                }
                Err(e) => {
                    log::error!("Failed to load tray icon from embedded bytes: {:?}", e);
                    Image::new_owned(vec![0u8; 32 * 32 * 4], 32, 32)
                }
            };
            
            let show_item = MenuItem::with_id(app, "show", "Open Quounter", true, None::<&str>)?;
            let toggle_proxy_item = MenuItem::with_id(app, "toggle_proxy", "Start Proxy", true, None::<&str>)?;
            let separator = PredefinedMenuItem::separator(app)?;
            let loading_item = MenuItem::with_id(app, "loading", "Loading quotas...", false, None::<&str>)?;
            let separator2 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&toggle_proxy_item, &separator, &loading_item, &separator2, &show_item, &quit_item])?;
            
            if app.tray_by_id(&TrayIconId::new(TRAY_ID)).is_some() {
                log::info!("Removing existing tray icon to prevent duplication");
                let _ = app.remove_tray_by_id(&TrayIconId::new(TRAY_ID));
            }
            
            let _tray = TrayIconBuilder::with_id(TRAY_ID)
                .icon(tray_icon)
                .menu(&tray_menu)
                .show_menu_on_left_click(true)
                .tooltip("Quounter - AI Proxy Manager")
                .on_menu_event(|app, event| {
                    match event.id.as_ref() {
                        "show" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                        "toggle_proxy" => {
                            let app_handle = app.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Some(state) = app_handle.try_state::<AppState>() {
                                    let pm = state.proxy_manager.clone();
                                    let status = pm.status().await;
                                    if status.running {
                                        let _ = pm.stop().await;
                                        log::info!("Proxy stopped via tray menu");
                                    } else {
                                        let _ = pm.start().await;
                                        log::info!("Proxy started via tray menu");
                                    }
                                    let new_status = pm.status().await;
                                    let _ = app_handle.emit("proxy-status-changed", &new_status);
                                    let _ = update_tray_menu_internal(&app_handle).await;
                                }
                            });
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    log::debug!("Tray icon event: {:?}", event);
                    match event {
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            position,
                            ..
                        } => {
                            log::info!("Left click on tray at position: {:?}", position);
                            let app = tray.app_handle();
                            
                            if let Some(tray_window) = app.get_webview_window("tray-menu") {
                                if tray_window.is_visible().unwrap_or(false) {
                                    log::info!("Hiding tray window");
                                    let _ = tray_window.hide();
                                } else {
                                    log::info!("Showing tray window, emitting tray-position event");
                                    let _ = app.emit("tray-position", serde_json::json!({
                                        "x": position.x,
                                        "y": position.y
                                    }));
                                }
                            } else {
                                log::warn!("tray-menu window not found");
                            }
                        }
                        TrayIconEvent::Click {
                            button: MouseButton::Right,
                            button_state: MouseButtonState::Up,
                            ..
                        } => {
                            let app = tray.app_handle();
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                        _ => {}
                    }
                })
                .build(app);
            
            match _tray {
                Ok(tray) => {
                    log::info!("Tray icon created successfully, id: {:?}", tray.id());
                }
                Err(e) => {
                    log::error!("Failed to create tray icon: {:?}", e);
                    return Err(e.into());
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_proxy_status,
            start_proxy,
            stop_proxy,
            toggle_proxy,
            restart_proxy,
            is_binary_installed,
            download_binary,
            check_binary_update,
            update_binary,
            fetch_auth_files,
            scan_local_auth_files,
            fetch_usage_stats,
            delete_auth_file,
            toggle_auth_file,
            set_auth_file_quota_out,
            fetch_api_keys,
            add_api_key,
            delete_api_key,
            update_api_key,
            set_routing_strategy,
            get_routing_strategy,
            get_fallback_config,
            set_fallback_config,
            get_all_providers,
            fetch_direct_quotas,
            authenticate,
            authenticate_kiro,
            start_oauth,
            get_oauth_status,
            submit_oauth_callback,
            fetch_logs,
            clear_logs,
            set_debug_mode,
            fetch_request_history,
            clear_request_history,
            detect_agents,
            configure_agent,
            get_management_key,
            regenerate_management_key,
            set_proxy_port,
            get_proxy_port,
            get_proxy_config,
            set_proxy_url,
            delete_proxy_url,
            set_quota_exceeded_switch_project,
            set_quota_exceeded_switch_preview_model,
            set_request_retry,
            set_max_retry_interval,
            set_logging_to_file,
            set_request_log,
            set_streaming_keepalive,
            set_streaming_bootstrap_retries,
            set_force_model_prefix,
            fetch_available_models,
            get_virtual_models,
            set_virtual_models_enabled,
            add_virtual_model,
            remove_virtual_model,
            rename_virtual_model,
            toggle_virtual_model,
            add_fallback_entry,
            remove_fallback_entry,
            move_fallback_entry,
            get_active_route_states,
            clear_all_route_states,
            sync_virtual_models_to_proxy,
            get_available_models,
            test_proxy_connection,
            test_upstream_proxy,
            open_agent_config,
            get_agent_config_path,
            update_tray_menu,
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let window_clone = window.clone();
                    tauri::async_runtime::spawn(async move {
                        use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
                        let app = window_clone.app_handle();
                        let answer = app.dialog()
                            .message("Do you want to minimize to tray or quit the application?")
                            .title("Close Quounter")
                            .kind(MessageDialogKind::Info)
                            .buttons(MessageDialogButtons::OkCancelCustom("Minimize to Tray".to_string(), "Quit".to_string()))
                            .blocking_show();
                        
                        if answer {
                            let _ = window_clone.hide();
                        } else {
                            std::process::exit(0);
                        }
                    });
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[tauri::command]
async fn fetch_available_models(state: State<'_, AppState>) -> Result<Vec<serde_json::Value>, String> {
    let proxy_status = state.proxy_manager.status().await;
    if !proxy_status.running {
        return Err("Proxy is not running".to_string());
    }

    let base_url = state.proxy_manager.base_url();
    let management_key = state.proxy_manager.management_key_async().await;
    
    let client = ManagementAPIClient::new_local(
        format!("{}/v0/management", base_url),
        management_key.clone(),
    );
    
    let api_keys = client.fetch_api_keys().await.map_err(|e| e.to_string())?;
    let api_key = api_keys.first().cloned().unwrap_or(management_key);
    
    let http_client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let response = http_client
        .get(format!("{}/v1/models", base_url))
        .header("Authorization", format!("Bearer {}", api_key))
        .send()
        .await
        .map_err(|e| format!("Failed to fetch models: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP {}: Failed to fetch models", response.status()));
    }

    let data: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
    
    if let Some(models_array) = data.get("data").and_then(|v| v.as_array()) {
        Ok(models_array.clone())
    } else {
        Err("Invalid response format".to_string())
    }
}
