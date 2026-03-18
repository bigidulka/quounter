use std::path::PathBuf;
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::Arc;
use std::io::Read;
use tokio::sync::RwLock;
use thiserror::Error;
use uuid::Uuid;
use std::fs::File;
use flate2::read::GzDecoder;
use tar::Archive;
use zip::ZipArchive;

use crate::models::{ProxyStatus, DEFAULT_PROXY_PORT};

#[derive(Error, Debug)]
pub enum ProxyError {
    #[error("Binary not found")]
    BinaryNotFound,
    #[error("Startup failed: {0}")]
    StartupFailed(String),
    #[error("Operation in progress")]
    OperationInProgress,
    #[error("Network error: {0}")]
    NetworkError(String),
    #[error("No compatible binary found")]
    NoCompatibleBinary,
    #[error("Extraction failed")]
    ExtractionFailed,
    #[error("Port {0} is already in use")]
    PortInUse(u16),
    #[error("IO error: {0}")]
    IoError(#[from] std::io::Error),
}

pub struct ProxyManager {
    binary_path: PathBuf,
    config_path: PathBuf,
    auth_dir: PathBuf,
    key_path: PathBuf,
    management_key: Arc<RwLock<String>>,
    status: Arc<RwLock<ProxyStatus>>,
    process: Arc<RwLock<Option<Child>>>,
    is_starting: Arc<RwLock<bool>>,
    is_downloading: Arc<RwLock<bool>>,
}

impl ProxyManager {
    pub fn new() -> Self {
        let home_dir = dirs::home_dir().expect("Failed to get home directory");
        
        let data_dir = home_dir.join(".local/share/quounter");
        std::fs::create_dir_all(&data_dir).ok();

        let auth_dir = home_dir.join(".cli-proxy-api");
        std::fs::create_dir_all(&auth_dir).ok();

        let binary_path = data_dir.join(Self::binary_name());
        let config_path = data_dir.join("config.yaml");
        let key_path = data_dir.join(".management_key");
        
        log::info!("ProxyManager initialized:");
        log::info!("  data_dir: {:?}", data_dir);
        log::info!("  binary_path: {:?}", binary_path);
        log::info!("  config_path: {:?}", config_path);
        log::info!("  binary exists: {}", binary_path.exists());
        log::info!("  config exists: {}", config_path.exists());

        let management_key = Self::get_or_create_management_key(&key_path, &config_path);

        let manager = Self {
            binary_path,
            config_path,
            auth_dir,
            key_path,
            management_key: Arc::new(RwLock::new(management_key)),
            status: Arc::new(RwLock::new(ProxyStatus::new())),
            process: Arc::new(RwLock::new(None)),
            is_starting: Arc::new(RwLock::new(false)),
            is_downloading: Arc::new(RwLock::new(false)),
        };

        manager.ensure_config_exists();
        manager
    }

    fn get_or_create_management_key(key_path: &PathBuf, _config_path: &PathBuf) -> String {
        if let Ok(saved_key) = std::fs::read_to_string(key_path) {
            let key = saved_key.trim();
            if !key.is_empty() {
                return key.to_string();
            }
        }

        let new_key = Uuid::new_v4().to_string();
        std::fs::write(key_path, &new_key).ok();
        
        log::info!("Generated new management key");
        new_key
    }

    fn update_config_secret_key(config_path: &PathBuf, content: &str, new_key: &str) {
        if let Some(updated) = Self::replace_config_value(content, "secret-key", new_key) {
            std::fs::write(config_path, updated).ok();
        }
    }

    fn yaml_safe_path(path: &PathBuf) -> String {
        path.to_string_lossy().replace('\\', "/")
    }

    fn replace_config_value(content: &str, key: &str, value: &str) -> Option<String> {
        let pattern = format!(r#"{}:\s*["']?[^"'\n]*["']?"#, regex::escape(key));
        let replacement = format!(r#"{}: "{}""#, key, value);
        let re = regex::Regex::new(&pattern).ok()?;

        if re.is_match(content) {
            return Some(re.replace(content, replacement.as_str()).into_owned());
        }

        let mut updated = content.trim_end().to_string();
        if !updated.ends_with('\n') {
            updated.push('\n');
        }
        updated.push_str(&replacement);
        updated.push('\n');
        Some(updated)
    }

    fn build_default_config(auth_dir: &PathBuf, key: &str) -> String {
        format!(
            r#"host: "127.0.0.1"
port: {}
auth-dir: "{}"
proxy-url: ""

api-keys:
  - "quounter-local-{}"

remote-management:
  allow-remote: false
  secret-key: "{}"

debug: false
logging-to-file: false
usage-statistics-enabled: true

routing:
  strategy: "round-robin"

quota-exceeded:
  switch-project: true
  switch-preview-model: true

request-retry: 3
max-retry-interval: 30
"#,
            DEFAULT_PROXY_PORT,
            Self::yaml_safe_path(auth_dir),
            Uuid::new_v4(),
            key
        )
    }

    fn collect_child_output(child: &mut Child) -> (String, String) {
        let mut stdout = String::new();
        let mut stderr = String::new();

        if let Some(mut pipe) = child.stdout.take() {
            let _ = pipe.read_to_string(&mut stdout);
        }

        if let Some(mut pipe) = child.stderr.take() {
            let _ = pipe.read_to_string(&mut stderr);
        }

        (stdout, stderr)
    }

    fn process_exit_detail(stdout: &str, stderr: &str) -> Option<String> {
        [stderr, stdout]
            .into_iter()
            .flat_map(|output| output.lines().rev())
            .map(str::trim)
            .find(|line| !line.is_empty())
            .map(ToOwned::to_owned)
    }

    fn startup_failure_message(exit_status: ExitStatus, stdout: &str, stderr: &str) -> String {
        if let Some(detail) = Self::process_exit_detail(stdout, stderr) {
            return format!("Process exited immediately with status {}: {}", exit_status, detail);
        }

        format!("Process exited immediately with status {}", exit_status)
    }

    #[cfg(target_os = "windows")]
    fn binary_name() -> &'static str {
        "CLIProxyAPI.exe"
    }

    #[cfg(not(target_os = "windows"))]
    fn binary_name() -> &'static str {
        "CLIProxyAPI"
    }

    pub fn is_binary_installed(&self) -> bool {
        self.binary_path.exists()
    }

    pub async fn status(&self) -> ProxyStatus {
        self.status.read().await.clone()
    }

    pub async fn is_starting(&self) -> bool {
        *self.is_starting.read().await
    }

    pub async fn is_downloading(&self) -> bool {
        *self.is_downloading.read().await
    }

    pub fn base_url(&self) -> String {
        format!("http://127.0.0.1:{}", DEFAULT_PROXY_PORT)
    }

    pub fn port(&self) -> u16 {
        DEFAULT_PROXY_PORT
    }

    pub fn management_url(&self) -> String {
        format!("{}/v0/management", self.base_url())
    }

    pub fn management_key(&self) -> String {
        self.management_key.blocking_read().clone()
    }

    pub async fn management_key_async(&self) -> String {
        self.management_key.read().await.clone()
    }

    pub async fn regenerate_management_key(&self) -> String {
        let new_key = Uuid::new_v4().to_string();
        
        {
            let mut key = self.management_key.write().await;
            *key = new_key.clone();
        }
        
        std::fs::write(&self.key_path, &new_key).ok();
        
        if self.config_path.exists() {
            if let Ok(content) = std::fs::read_to_string(&self.config_path) {
                Self::update_config_secret_key(&self.config_path, &content, &new_key);
            }
        }
        
        log::info!("Regenerated management key");
        new_key
    }

    pub async fn set_port(&self, port: u16) {
        let mut status = self.status.write().await;
        status.port = port;
    }

    pub async fn start(&self) -> Result<(), ProxyError> {
        if !self.is_binary_installed() {
            return Err(ProxyError::BinaryNotFound);
        }

        {
            let status = self.status.read().await;
            if status.running {
                return Ok(());
            }
        }

        {
            let mut starting = self.is_starting.write().await;
            if *starting {
                return Err(ProxyError::OperationInProgress);
            }
            *starting = true;
        }

        let port = self.status.read().await.port;
        
        self.kill_existing_proxy_processes().await;
        
        if self.is_port_in_use(port) {
            self.kill_processes_on_port(port).await;
        }
        
        if self.is_port_in_use(port) {
            let mut starting = self.is_starting.write().await;
            *starting = false;
            return Err(ProxyError::PortInUse(port));
        }

        let result = self.do_start().await;

        {
            let mut starting = self.is_starting.write().await;
            *starting = false;
        }

        result
    }

    async fn kill_existing_proxy_processes(&self) {
        log::info!("Killing existing CLIProxyAPI processes...");
        
        #[cfg(unix)]
        {
            let binary_name = Self::binary_name();
            let output = Command::new("pkill")
                .arg("-9")
                .arg("-f")
                .arg(binary_name)
                .output();
            
            if let Ok(out) = output {
                log::info!("pkill exit: {}, stdout: {}, stderr: {}", 
                    out.status, 
                    String::from_utf8_lossy(&out.stdout),
                    String::from_utf8_lossy(&out.stderr)
                );
            }
            
            tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
        }
        
        #[cfg(windows)]
        {
            let _ = Command::new("taskkill")
                .args(["/F", "/IM", "CLIProxyAPI.exe"])
                .output();
            
            tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
        }
    }

    async fn kill_processes_on_port(&self, port: u16) {
        log::warn!("Port {} is still in use, attempting cross-platform port cleanup", port);

        #[cfg(unix)]
        {
            if let Ok(output) = Command::new("sh")
                .arg("-c")
                .arg(format!("lsof -ti tcp:{port} | xargs -r kill -9"))
                .output()
            {
                log::info!(
                    "Port cleanup exit: {}, stdout: {}, stderr: {}",
                    output.status,
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                );
            }
        }

        #[cfg(windows)]
        {
            if let Ok(output) = Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-Command",
                    &format!(
                        "$pids = Get-NetTCPConnection -LocalPort {port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; foreach ($processId in $pids) {{ if ($processId) {{ Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue }} }}"
                    ),
                ])
                .output()
            {
                log::info!(
                    "Port cleanup exit: {}, stdout: {}, stderr: {}",
                    output.status,
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                );
            }
        }

        tokio::time::sleep(tokio::time::Duration::from_millis(1000)).await;
    }

    pub async fn cleanup_orphan_processes(&self) {
        self.kill_existing_proxy_processes().await;
    }

    fn is_port_in_use(&self, port: u16) -> bool {
        use std::net::TcpListener;
        TcpListener::bind(format!("127.0.0.1:{}", port)).is_err()
    }

    async fn do_start(&self) -> Result<(), ProxyError> {
        let status = self.status.read().await;
        let port = status.port;
        drop(status);

        self.update_config_port(port);
        self.sync_auth_dir_in_config();
        self.sync_secret_key_in_config().await;

        log::info!("Starting proxy with binary: {:?}, config: {:?}", self.binary_path, self.config_path);
        
        if !self.binary_path.exists() {
            log::error!("Binary not found at {:?}", self.binary_path);
            return Err(ProxyError::BinaryNotFound);
        }
        
        if !self.config_path.exists() {
            log::error!("Config not found at {:?}", self.config_path);
            return Err(ProxyError::StartupFailed("Config file not found".to_string()));
        }

        let mut child = Command::new(&self.binary_path)
            .arg("-config")
            .arg(&self.config_path)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| {
                log::error!("Failed to spawn process: {}", e);
                ProxyError::IoError(e)
            })?;

        let pid = child.id();
        log::info!("Proxy process spawned with PID: {}", pid);

        tokio::time::sleep(tokio::time::Duration::from_millis(2500)).await;

        match child.try_wait() {
            Ok(None) => {
                log::info!("Process {} is still running", pid);
            }
            Ok(Some(exit_status)) => {
                let (stdout, stderr) = Self::collect_child_output(&mut child);
                let failure_message = Self::startup_failure_message(exit_status, &stdout, &stderr);
                log::error!("{}", failure_message);
                return Err(ProxyError::StartupFailed(failure_message));
            }
            Err(e) => {
                log::error!("Error checking process status: {}", e);
                return Err(ProxyError::StartupFailed(format!("Failed to inspect process state: {}", e)));
            }
        }

        log::info!("Waiting for proxy health check on port {}", port);
        for i in 0..15 {
            log::info!("Health check attempt {}/15", i + 1);
            if self.check_proxy_health(port).await {
                let mut process = self.process.write().await;
                *process = Some(child);

                let mut status = self.status.write().await;
                status.running = true;
                log::info!("Proxy started successfully on port {}", port);
                return Ok(());
            }
            tokio::time::sleep(tokio::time::Duration::from_millis(500)).await;
        }

        log::error!("Health check failed after 15 attempts");
        let _ = child.kill();
        let _ = child.wait();
        
        Err(ProxyError::StartupFailed("Proxy did not respond to health check".to_string()))
    }

    async fn check_proxy_health(&self, port: u16) -> bool {
        let url = format!("http://127.0.0.1:{}/v0/management/config", port);
        let key = self.management_key.read().await.clone();
        
        log::debug!("Health check: {}", url);

        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(3))
            .build();
        
        if let Ok(client) = client {
            match client
                .get(&url)
                .header("Authorization", format!("Bearer {}", key))
                .send()
                .await
            {
                Ok(resp) => {
                    let success = resp.status().is_success();
                    log::info!("Health check response: {} (success={})", resp.status(), success);
                    return success;
                }
                Err(e) => {
                    log::debug!("Health check failed: {}", e);
                }
            }
        }
        false
    }

    async fn sync_secret_key_in_config(&self) {
        if !self.config_path.exists() {
            return;
        }
        
        let key = self.management_key.read().await.clone();
        if let Ok(content) = std::fs::read_to_string(&self.config_path) {
            let re = regex::Regex::new(r#"secret-key:\s*["']?[^\n"']*["']?"#).unwrap();
            
            if let Some(caps) = re.find(&content) {
                let current_value = caps.as_str();
                if current_value.contains("$2a$") || current_value.contains("$2b$") {
                    log::info!("Config has bcrypt hash, skipping sync");
                    return;
                }
            }
            
            if let Some(updated) = Self::replace_config_value(&content, "secret-key", &key) {
                if updated != content {
                    std::fs::write(&self.config_path, updated).ok();
                    log::info!("Synced secret-key to config before proxy start");
                }
            }
        }
    }

    fn sync_auth_dir_in_config(&self) {
        if !self.config_path.exists() {
            return;
        }

        let auth_dir = Self::yaml_safe_path(&self.auth_dir);

        if let Ok(content) = std::fs::read_to_string(&self.config_path) {
            if let Some(updated) = Self::replace_config_value(&content, "auth-dir", &auth_dir) {
                if updated != content {
                    std::fs::write(&self.config_path, updated).ok();
                    log::info!("Synced auth-dir to config before proxy start");
                }
            }
        }
    }

    pub async fn stop(&self) {
        {
            let mut process = self.process.write().await;
            if let Some(mut child) = process.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }

        self.kill_existing_proxy_processes().await;

        {
            let mut status = self.status.write().await;
            status.running = false;
        }

        log::info!("Proxy stopped");
    }

    pub async fn toggle(&self) -> Result<(), ProxyError> {
        let running = self.status.read().await.running;
        if running {
            self.stop().await;
            Ok(())
        } else {
            self.start().await
        }
    }

    pub async fn restart(&self) -> Result<(), ProxyError> {
        self.stop().await;
        tokio::time::sleep(tokio::time::Duration::from_millis(500)).await;
        self.start().await
    }

    pub async fn get_binary_version(&self) -> Option<String> {
        if !self.is_binary_installed() {
            return None;
        }
        
        let output = Command::new(&self.binary_path)
            .arg("--version")
            .output()
            .ok()?;
        
        let version_str = String::from_utf8_lossy(&output.stdout);
        let version = version_str
            .lines()
            .next()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        
        version.or_else(|| {
            let stderr = String::from_utf8_lossy(&output.stderr);
            stderr.lines().next().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
        })
    }

    pub async fn get_latest_version(&self) -> Result<String, ProxyError> {
        let release = self.fetch_latest_release().await?;
        Ok(release.tag_name)
    }

    pub async fn get_proxy_url(&self) -> Option<String> {
        if !self.config_path.exists() {
            return None;
        }
        
        if let Ok(content) = std::fs::read_to_string(&self.config_path) {
            for line in content.lines() {
                if line.starts_with("proxy-url:") {
                    let value = line.trim_start_matches("proxy-url:").trim();
                    let value = value.trim_matches('"').trim_matches('\'');
                    if !value.is_empty() {
                        return Some(value.to_string());
                    }
                }
            }
        }
        
        None
    }

    fn ensure_config_exists(&self) {
        if self.config_path.exists() {
            return;
        }

        let key = self.management_key.blocking_read().clone();
        let default_config = Self::build_default_config(&self.auth_dir, &key);

        std::fs::write(&self.config_path, default_config).ok();
    }

    fn update_config_port(&self, port: u16) {
        if !self.config_path.exists() {
            return;
        }

        if let Ok(content) = std::fs::read_to_string(&self.config_path) {
            let updated = regex::Regex::new(r"(?m)^port:\s*\d+")
                .unwrap()
                .replace(&content, format!("port: {}", port));
            std::fs::write(&self.config_path, updated.as_ref()).ok();
        }
    }

    pub async fn download_and_install(&self) -> Result<(), ProxyError> {
        {
            let mut downloading = self.is_downloading.write().await;
            if *downloading {
                return Err(ProxyError::OperationInProgress);
            }
            *downloading = true;
        }

        let result = self.do_download().await;

        {
            let mut downloading = self.is_downloading.write().await;
            *downloading = false;
        }

        result
    }

    async fn do_download(&self) -> Result<(), ProxyError> {
        let release_info = self.fetch_latest_release().await?;
        let asset = self.find_compatible_asset(&release_info)?;

        log::info!("Downloading: {}", asset.name);

        let client = reqwest::Client::new();
        let response = client
            .get(&asset.download_url)
            .header("User-Agent", "Quounter/1.0")
            .send()
            .await
            .map_err(|e| ProxyError::NetworkError(e.to_string()))?;

        let bytes = response
            .bytes()
            .await
            .map_err(|e| ProxyError::NetworkError(e.to_string()))?;

        self.extract_and_install(&bytes, &asset.name)?;

        log::info!("Binary installed successfully");
        Ok(())
    }

    async fn fetch_latest_release(&self) -> Result<ReleaseInfo, ProxyError> {
        let url = "https://api.github.com/repos/router-for-me/CLIProxyAPIPlus/releases/latest";
        let client = reqwest::Client::new();
        
        let response = client
            .get(url)
            .header("Accept", "application/vnd.github.v3+json")
            .header("User-Agent", "Quounter/1.0")
            .send()
            .await
            .map_err(|e| ProxyError::NetworkError(e.to_string()))?;

        let release: ReleaseInfo = response
            .json()
            .await
            .map_err(|e| ProxyError::NetworkError(e.to_string()))?;

        Ok(release)
    }

    fn find_compatible_asset(&self, release: &ReleaseInfo) -> Result<CompatibleAsset, ProxyError> {
        let (os, arch) = self.current_platform();
        let target_pattern = format!("{}_{}", os, arch);
        let skip_patterns = ["checksum"];

        for asset in &release.assets {
            let name_lower = asset.name.to_lowercase();
            
            if skip_patterns.iter().any(|p| name_lower.contains(p)) {
                continue;
            }

            if name_lower.contains(&target_pattern) {
                return Ok(CompatibleAsset {
                    name: asset.name.clone(),
                    download_url: asset.browser_download_url.clone(),
                });
            }
        }

        Err(ProxyError::NoCompatibleBinary)
    }

    fn current_platform(&self) -> (&'static str, &'static str) {
        #[cfg(target_os = "linux")]
        let os = "linux";
        #[cfg(target_os = "windows")]
        let os = "windows";
        #[cfg(target_os = "macos")]
        let os = "darwin";

        #[cfg(target_arch = "x86_64")]
        let arch = "amd64";
        #[cfg(target_arch = "aarch64")]
        let arch = "arm64";

        (os, arch)
    }

    fn extract_and_install(&self, data: &[u8], asset_name: &str) -> Result<(), ProxyError> {
        let temp_dir = std::env::temp_dir().join(Uuid::new_v4().to_string());
        std::fs::create_dir_all(&temp_dir)?;

        let downloaded_file = temp_dir.join(asset_name);
        std::fs::write(&downloaded_file, data)?;

        if asset_name.ends_with(".tar.gz") || asset_name.ends_with(".tgz") {
            self.extract_tar_gz(&downloaded_file, &temp_dir)?;
        } else if asset_name.ends_with(".zip") {
            self.extract_zip(&downloaded_file, &temp_dir)?;
        } else {
            if self.binary_path.exists() {
                std::fs::remove_file(&self.binary_path)?;
            }
            std::fs::copy(&downloaded_file, &self.binary_path)?;
        }

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mut perms = std::fs::metadata(&self.binary_path)?.permissions();
            perms.set_mode(0o755);
            std::fs::set_permissions(&self.binary_path, perms)?;
        }

        std::fs::remove_dir_all(&temp_dir).ok();
        Ok(())
    }

    fn extract_tar_gz(&self, archive: &PathBuf, dest: &PathBuf) -> Result<(), ProxyError> {
        let tar_gz = File::open(archive)?;
        let tar = GzDecoder::new(tar_gz);
        let mut archive = Archive::new(tar);
        archive.unpack(dest)?;
        self.find_and_copy_binary(dest)
    }

    fn extract_zip(&self, archive: &PathBuf, dest: &PathBuf) -> Result<(), ProxyError> {
        let file = File::open(archive)?;
        let mut zip = ZipArchive::new(file)
            .map_err(|_| ProxyError::ExtractionFailed)?;
        
        zip.extract(dest)
            .map_err(|_| ProxyError::ExtractionFailed)?;
        
        self.find_and_copy_binary(dest)
    }

    fn find_and_copy_binary(&self, dir: &PathBuf) -> Result<(), ProxyError> {
        let binary_names = ["CLIProxyAPI", "cli-proxy-api", "cli-proxy-api-plus"];
        
        for entry in walkdir::WalkDir::new(dir).into_iter().filter_map(|e| e.ok()) {
            let file_name = entry.file_name().to_string_lossy();
            for name in &binary_names {
                if file_name.eq_ignore_ascii_case(name) || file_name.eq_ignore_ascii_case(&format!("{}.exe", name)) {
                    if self.binary_path.exists() {
                        std::fs::remove_file(&self.binary_path)?;
                    }
                    std::fs::copy(entry.path(), &self.binary_path)?;
                    return Ok(());
                }
            }
        }

        Err(ProxyError::ExtractionFailed)
    }
}

impl Default for ProxyManager {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    fn failed_exit_status() -> ExitStatus {
        Command::new("cmd")
            .args(["/C", "exit 1"])
            .status()
            .unwrap()
    }

    #[cfg(not(windows))]
    fn failed_exit_status() -> ExitStatus {
        Command::new("sh")
            .args(["-c", "exit 1"])
            .status()
            .unwrap()
    }

    #[test]
    fn test_yaml_safe_path_normalizes_windows_separators() {
        let path = PathBuf::from(r"C:\Users\brainplusplus\.cli-proxy-api");

        assert_eq!(
            ProxyManager::yaml_safe_path(&path),
            "C:/Users/brainplusplus/.cli-proxy-api"
        );
    }

    #[test]
    fn test_build_default_config_uses_yaml_safe_auth_dir() {
        let config = ProxyManager::build_default_config(
            &PathBuf::from(r"C:\Users\brainplusplus\.cli-proxy-api"),
            "secret-key",
        );

        assert!(config.contains(r#"auth-dir: "C:/Users/brainplusplus/.cli-proxy-api""#));
        assert!(config.contains(r#"secret-key: "secret-key""#));
    }

    #[test]
    fn test_replace_config_value_updates_auth_dir() {
        let original = "auth-dir: \"C:\\\\Users\\\\brainplusplus\\\\.cli-proxy-api\"\nport: 8318\n";
        let updated = ProxyManager::replace_config_value(
            original,
            "auth-dir",
            "C:/Users/brainplusplus/.cli-proxy-api",
        )
        .unwrap();

        assert!(updated.contains(r#"auth-dir: "C:/Users/brainplusplus/.cli-proxy-api""#));
        assert!(updated.contains("port: 8318"));
    }

    #[test]
    fn test_startup_failure_message_prefers_last_process_error_line() {
        let message = ProxyManager::startup_failure_message(
            failed_exit_status(),
            concat!(
                "time=\"2026-03-18T21:55:06+07:00\" level=warning msg=\"qwen warning\"\n",
                "CLIProxyAPI Version: 6.8.55-0-plus\n",
                "[2026-03-18 21:55:06] [--------] [error] [main.go:435] failed to load config: failed to parse config file: yaml: line 3: did not find expected hexdecimal number\n"
            ),
            "",
        );

        assert!(message.contains("failed to parse config file"));
    }
}

#[derive(Debug, serde::Deserialize)]
#[allow(dead_code)]
struct ReleaseInfo {
    tag_name: String,
    assets: Vec<AssetInfo>,
}

#[derive(Debug, serde::Deserialize)]
struct AssetInfo {
    name: String,
    browser_download_url: String,
}

struct CompatibleAsset {
    name: String,
    download_url: String,
}

impl ProxyManager {
    pub fn binary_path(&self) -> &PathBuf {
        &self.binary_path
    }

    pub fn config_path(&self) -> &PathBuf {
        &self.config_path
    }
}
