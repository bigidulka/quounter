use serde::{Deserialize, Serialize};
use std::fs::File;
use std::path::PathBuf;
use std::io::{Read, Write};
use std::time::{Duration, Instant};
use std::thread;
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::net::TcpListener;
use thiserror::Error;
use std::process::{Command, Stdio};

#[derive(Error, Debug)]
pub enum AuthError {
    #[error("Binary not found")]
    BinaryNotFound,
    #[error("Failed to start auth process: {0}")]
    ProcessError(String),
    #[error("Auth timeout")]
    Timeout,
    #[error("Auth failed: {0}")]
    AuthFailed(String),
    #[error("IO error: {0}")]
    IoError(#[from] std::io::Error),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AuthProvider {
    Gemini,
    Claude,
    Codex,
    Qwen,
    Iflow,
    Antigravity,
    Copilot,
    Kiro,
}

impl AuthProvider {
    pub fn cli_flag(&self) -> &'static str {
        match self {
            Self::Gemini => "-login",
            Self::Claude => "-claude-login",
            Self::Codex => "-codex-login",
            Self::Qwen => "-qwen-login",
            Self::Iflow => "-iflow-login",
            Self::Antigravity => "-antigravity-login",
            Self::Copilot => "-github-copilot-login",
            Self::Kiro => "-kiro-google-login",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Gemini => "Gemini CLI",
            Self::Claude => "Claude Code",
            Self::Codex => "Codex (OpenAI)",
            Self::Qwen => "Qwen Code",
            Self::Iflow => "iFlow",
            Self::Antigravity => "Antigravity",
            Self::Copilot => "GitHub Copilot",
            Self::Kiro => "Kiro",
        }
    }

    pub fn is_device_flow(&self) -> bool {
        matches!(self, Self::Copilot)
    }

    pub fn needs_callback_input(&self) -> bool {
        matches!(self, Self::Codex | Self::Claude | Self::Qwen | Self::Iflow)
    }

    pub fn auth_file_prefix(&self) -> &'static str {
        match self {
            Self::Gemini => "gemini",
            Self::Claude => "claude",
            Self::Codex => "codex",
            Self::Qwen => "qwen",
            Self::Iflow => "iflow",
            Self::Antigravity => "antigravity",
            Self::Copilot => "github-copilot",
            Self::Kiro => "kiro",
        }
    }

    pub fn all() -> &'static [AuthProvider] {
        &[
            Self::Gemini,
            Self::Claude,
            Self::Codex,
            Self::Qwen,
            Self::Iflow,
            Self::Antigravity,
            Self::Copilot,
            Self::Kiro,
        ]
    }

    pub fn from_string(s: &str) -> Option<Self> {
        match s.to_lowercase().as_str() {
            "gemini" | "gemini-cli" => Some(Self::Gemini),
            "claude" => Some(Self::Claude),
            "codex" => Some(Self::Codex),
            "qwen" => Some(Self::Qwen),
            "iflow" => Some(Self::Iflow),
            "antigravity" => Some(Self::Antigravity),
            "copilot" | "github-copilot" => Some(Self::Copilot),
            "kiro" => Some(Self::Kiro),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum KiroAuthMethod {
    Google,
    AwsLogin,
    AwsAuthCode,
    Import,
}

impl KiroAuthMethod {
    pub fn cli_flag(&self) -> &'static str {
        match self {
            Self::Google => "-kiro-google-login",
            Self::AwsLogin => "-kiro-aws-login",
            Self::AwsAuthCode => "-kiro-aws-authcode",
            Self::Import => "-kiro-import",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Google => "Google Login",
            Self::AwsLogin => "AWS Login",
            Self::AwsAuthCode => "AWS Auth Code",
            Self::Import => "Import from Kiro IDE",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthResult {
    pub success: bool,
    pub message: String,
    pub device_code: Option<String>,
    pub verification_url: Option<String>,
    pub completed: bool,
}

impl AuthResult {
    pub fn success(message: impl Into<String>) -> Self {
        Self {
            success: true,
            message: message.into(),
            device_code: None,
            verification_url: None,
            completed: false,
        }
    }

    pub fn completed(message: impl Into<String>) -> Self {
        Self {
            success: true,
            message: message.into(),
            device_code: None,
            verification_url: None,
            completed: true,
        }
    }

    pub fn failure(message: impl Into<String>) -> Self {
        Self {
            success: false,
            message: message.into(),
            device_code: None,
            verification_url: None,
            completed: false,
        }
    }

    pub fn with_device_flow(mut self, code: String, url: String) -> Self {
        self.device_code = Some(code);
        self.verification_url = Some(url);
        self
    }
}

fn get_auth_dir() -> PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(".cli-proxy-api")
}

fn get_existing_auth_files(prefix: &str) -> HashSet<String> {
    let auth_dir = get_auth_dir();
    let mut files = HashSet::new();
    
    if let Ok(entries) = std::fs::read_dir(&auth_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with(prefix) && name.ends_with(".json") {
                files.insert(name);
            }
        }
    }
    
    files
}

pub struct AuthService {
    binary_path: PathBuf,
    config_path: PathBuf,
}

impl AuthService {
    pub fn new(binary_path: PathBuf, config_path: PathBuf) -> Self {
        Self {
            binary_path,
            config_path,
        }
    }

    pub fn is_available(&self) -> bool {
        self.binary_path.exists()
    }

    pub async fn authenticate(&self, provider: AuthProvider) -> AuthResult {
        if !self.is_available() {
            return AuthResult::failure("CLIProxyAPI binary not found. Please download it first.");
        }

        let binary = self.binary_path.clone();
        let config = self.config_path.clone();
        let flag = provider.cli_flag().to_string();
        let is_device_flow = provider.is_device_flow();
        let file_prefix = provider.auth_file_prefix().to_string();

        if is_device_flow {
            tokio::task::spawn_blocking(move || {
                run_device_flow_auth(&binary, &config, &flag, &file_prefix)
            })
            .await
            .unwrap_or_else(|e| AuthResult::failure(format!("Task error: {}", e)))
        } else {
            tokio::task::spawn_blocking(move || {
                run_auth_process(&binary, &config, &flag, false, &file_prefix)
            })
            .await
            .unwrap_or_else(|e| AuthResult::failure(format!("Task error: {}", e)))
        }
    }

    pub async fn authenticate_kiro(&self, method: KiroAuthMethod) -> AuthResult {
        if !self.is_available() {
            return AuthResult::failure("CLIProxyAPI binary not found. Please download it first.");
        }

        let binary = self.binary_path.clone();
        let config = self.config_path.clone();
        let flag = method.cli_flag().to_string();
        let is_device_flow = matches!(method, KiroAuthMethod::AwsLogin);

        tokio::task::spawn_blocking(move || {
            run_auth_process(&binary, &config, &flag, is_device_flow, "kiro")
        })
        .await
        .unwrap_or_else(|e| AuthResult::failure(format!("Task error: {}", e)))
    }
}

fn run_auth_process(
    binary_path: &PathBuf,
    config_path: &PathBuf,
    auth_flag: &str,
    is_device_flow: bool,
    file_prefix: &str,
) -> AuthResult {
    use portable_pty::{CommandBuilder, PtySize, native_pty_system};

    log::info!("[AuthService] Starting auth with flag: {} (device_flow: {}, prefix: {})", 
               auth_flag, is_device_flow, file_prefix);

    let existing_files = get_existing_auth_files(file_prefix);
    log::info!("[AuthService] Existing auth files with prefix '{}': {:?}", file_prefix, existing_files);

    let callback_port = find_available_port().unwrap_or(19876);
    log::info!("[AuthService] Using callback port: {}", callback_port);

    let callback_received: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
    let callback_clone = callback_received.clone();

    let server_handle = if !is_device_flow {
        Some(start_callback_server(callback_port, callback_clone))
    } else {
        None
    };

    let mut cmd = CommandBuilder::new(binary_path);
    cmd.arg("-config");
    cmd.arg(config_path);
    cmd.arg(auth_flag);
    if !is_device_flow {
        cmd.arg("-oauth-callback-port");
        cmd.arg(callback_port.to_string());
    }

    log::info!("[AuthService] Running: {:?} -config {:?} {} (device_flow: {})", 
               binary_path, config_path, auth_flag, is_device_flow);

    let pty_system = native_pty_system();
    let pair = match pty_system.openpty(PtySize {
        rows: 24,
        cols: 80,
        pixel_width: 0,
        pixel_height: 0,
    }) {
        Ok(p) => p,
        Err(e) => {
            log::error!("[AuthService] Failed to create PTY: {}", e);
            drop(server_handle);
            return AuthResult::failure(format!("Failed to create PTY: {}", e));
        }
    };

    let mut child = match pair.slave.spawn_command(cmd) {
        Ok(c) => c,
        Err(e) => {
            log::error!("[AuthService] Failed to spawn command: {}", e);
            drop(server_handle);
            return AuthResult::failure(format!("Failed to start auth process: {}", e));
        }
    };

    drop(pair.slave);

    let mut reader = match pair.master.try_clone_reader() {
        Ok(r) => r,
        Err(e) => {
            log::error!("[AuthService] Failed to clone reader: {}", e);
            drop(server_handle);
            return AuthResult::failure(format!("Failed to read output: {}", e));
        }
    };

    let mut writer = match pair.master.take_writer() {
        Ok(w) => w,
        Err(e) => {
            log::error!("[AuthService] Failed to get writer: {}", e);
            drop(server_handle);
            return AuthResult::failure(format!("Failed to write to process: {}", e));
        }
    };

    let mut output = String::new();
    let mut buffer = [0u8; 1024];
    let start = Instant::now();
    let timeout = Duration::from_secs(300);
    let mut callback_sent = false;

    loop {
        if start.elapsed() > timeout {
            log::warn!("[AuthService] Timeout after {:?}", timeout);
            drop(server_handle);
            return AuthResult::failure("Authentication timeout. Please try again.");
        }

        match child.try_wait() {
            Ok(Some(status)) => {
                log::info!("[AuthService] Process exited with status: {:?}", status);
                while let Ok(n) = reader.read(&mut buffer) {
                    if n == 0 { break; }
                    output.push_str(&String::from_utf8_lossy(&buffer[..n]));
                }
                
                log::info!("[AuthService] Final output length: {} chars", output.len());
                
                let current_files = get_existing_auth_files(file_prefix);
                let new_files: Vec<_> = current_files.difference(&existing_files).collect();
                
                if !new_files.is_empty() {
                    log::info!("[AuthService] New auth file created: {:?}", new_files);
                    drop(server_handle);
                    return AuthResult::completed("Authentication successful!");
                }
                
                if status.success() {
                    log::info!("[AuthService] Process succeeded but no new auth file found");
                    drop(server_handle);
                    return AuthResult::completed("Authentication completed.");
                } else {
                    log::error!("[AuthService] Process failed");
                    if output.contains("Authentication failed") {
                        drop(server_handle);
                        return AuthResult::failure("Authentication failed. Please try again.");
                    }
                    drop(server_handle);
                    return AuthResult::failure("Authentication failed. Check the logs for details.");
                }
            }
            Ok(None) => {}
            Err(e) => {
                log::error!("[AuthService] Error checking process: {}", e);
                drop(server_handle);
                return AuthResult::failure(format!("Process error: {}", e));
            }
        }

        match reader.read(&mut buffer) {
            Ok(0) => {}
            Ok(n) => {
                let chunk = String::from_utf8_lossy(&buffer[..n]);
                log::info!("[AuthService] Read {} bytes: {}", n, chunk.replace('\n', "\\n"));
                output.push_str(&chunk);
            }
            Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(e) => {
                log::error!("[AuthService] Read error: {}", e);
            }
        }

        if !callback_sent {
            if let Ok(guard) = callback_received.lock() {
                if let Some(ref url) = *guard {
                    log::info!("[AuthService] Callback received, sending to process: {}", url);
                    if let Err(e) = writeln!(writer, "{}", url) {
                        log::error!("[AuthService] Failed to write callback URL: {}", e);
                    } else {
                        log::info!("[AuthService] Callback URL sent to stdin");
                        callback_sent = true;
                    }
                }
            }
        }

        let current_files = get_existing_auth_files(file_prefix);
        if current_files.len() > existing_files.len() {
            let new_files: Vec<_> = current_files.difference(&existing_files).collect();
            log::info!("[AuthService] New auth file detected during loop: {:?}", new_files);
            drop(server_handle);
            return AuthResult::completed("Authentication successful!");
        }

        thread::sleep(Duration::from_millis(100));
    }
}

fn find_available_port() -> Option<u16> {
    for port in 19870..19900 {
        if TcpListener::bind(("127.0.0.1", port)).is_ok() {
            return Some(port);
        }
    }
    None
}

fn start_callback_server(port: u16, callback_received: Arc<Mutex<Option<String>>>) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let listener = match TcpListener::bind(("127.0.0.1", port)) {
            Ok(l) => l,
            Err(e) => {
                log::error!("[AuthService] Failed to bind callback server: {}", e);
                return;
            }
        };

        listener.set_nonblocking(true).ok();
        log::info!("[AuthService] Callback server listening on port {}", port);

        let start = Instant::now();
        let timeout = Duration::from_secs(180);

        loop {
            if start.elapsed() > timeout {
                log::info!("[AuthService] Callback server timeout");
                break;
            }

            match listener.accept() {
                Ok((mut stream, addr)) => {
                    log::info!("[AuthService] Callback connection from: {}", addr);
                    
                    let mut request = vec![0u8; 4096];
                    if let Ok(n) = stream.read(&mut request) {
                        let request_str = String::from_utf8_lossy(&request[..n]);
                        log::info!("[AuthService] Callback request: {}", request_str.lines().next().unwrap_or(""));
                        
                        if let Some(path) = request_str.lines().next() {
                            if path.contains("/auth/callback") || path.contains("/success") {
                                let full_url = format!("http://localhost:{}{}", port, 
                                    path.split_whitespace().nth(1).unwrap_or("/"));
                                
                                log::info!("[AuthService] Captured callback URL: {}", full_url);
                                
                                if let Ok(mut guard) = callback_received.lock() {
                                    *guard = Some(full_url);
                                }

                                let response = "HTTP/1.1 200 OK\r\n\
                                    Content-Type: text/html\r\n\
                                    Connection: close\r\n\r\n\
                                    <html><body><h1>Authentication successful!</h1>\
                                    <p>You can close this window.</p></body></html>";
                                let _ = stream.write_all(response.as_bytes());
                                break;
                            }
                        }
                    }
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(100));
                }
                Err(e) => {
                    log::error!("[AuthService] Callback server error: {}", e);
                    break;
                }
            }
        }
    })
}

fn extract_device_code(output: &str) -> Option<String> {
    let patterns = ["enter the code:", "the code:", "code:"];

    for pattern in patterns {
        let lower_output = output.to_lowercase();
        if let Some(idx) = lower_output.find(pattern) {
            let after = &output[idx + pattern.len()..];
            let code = if let Some(end_idx) = after.find('\n') {
                after[..end_idx].trim()
            } else {
                after.trim()
            };
            if !code.is_empty() && code.len() <= 20 {
                return Some(code.to_string());
            }
        }
    }

    None
}

fn extract_url(output: &str) -> Option<String> {
    for line in output.lines() {
        for prefix in ["https://", "http://"] {
            if let Some(idx) = line.find(prefix) {
                let url_part = &line[idx..];
                let end = url_part
                    .find(|c: char| c.is_whitespace())
                    .unwrap_or(url_part.len());
                let url = &url_part[..end];
                if !url.is_empty() {
                    return Some(url.to_string());
                }
            }
        }
    }
    None
}

fn create_log_stdio(log_file: &File) -> Result<Stdio, std::io::Error> {
    log_file.try_clone().map(Stdio::from)
}

fn run_device_flow_auth(
    binary_path: &PathBuf,
    config_path: &PathBuf,
    auth_flag: &str,
    file_prefix: &str,
) -> AuthResult {
    log::info!("[AuthService] Starting device flow auth with flag: {}, prefix: {}", auth_flag, file_prefix);
    
    let existing_files = get_existing_auth_files(file_prefix);
    log::info!("[AuthService] Existing auth files: {:?}", existing_files);
    
    let output_file = std::env::temp_dir().join(format!("cliproxy_device_flow_{}.log", std::process::id()));
    let log_file = match std::fs::File::create(&output_file) {
        Ok(f) => f,
        Err(e) => {
            log::error!("[AuthService] Failed to create log file: {}", e);
            return AuthResult::failure(format!("Failed to create log file: {}", e));
        }
    };

    let stdout = match create_log_stdio(&log_file) {
        Ok(stdout) => stdout,
        Err(e) => {
            log::error!("[AuthService] Failed to prepare log redirection: {}", e);
            return AuthResult::failure(format!("Failed to prepare log redirection: {}", e));
        }
    };
    
    let mut child = match Command::new(binary_path)
        .arg("-config")
        .arg(config_path)
        .arg(auth_flag)
        .stdout(stdout)
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(c) => {
            log::info!("[AuthService] Process spawned with PID: {}, logging to: {:?}", c.id(), output_file);
            c
        },
        Err(e) => {
            log::error!("[AuthService] Failed to spawn process: {}", e);
            return AuthResult::failure(format!("Failed to start process: {}", e));
        }
    };

    drop(log_file);

    thread::spawn(move || {
        if let Err(e) = child.wait() {
            log::warn!("[AuthService] Failed to wait for device flow process: {}", e);
        }
    });
    
    let start = Instant::now();
    let code_timeout = Duration::from_secs(30);
    let mut device_code: Option<String> = None;
    let mut verification_url: Option<String> = None;
    let mut last_size = 0;
    
    while start.elapsed() < code_timeout {
        if let Ok(content) = std::fs::read_to_string(&output_file) {
            if content.len() > last_size {
                let new_content = &content[last_size..];
                for line in new_content.lines() {
                    log::info!("[AuthService] Device flow: {}", line);
                }
                last_size = content.len();
                
                if device_code.is_none() {
                    device_code = extract_device_code(&content);
                }
                if verification_url.is_none() {
                    verification_url = extract_url(&content);
                }
                
                if device_code.is_some() && verification_url.is_some() {
                    log::info!("[AuthService] Got device code: {:?}, URL: {:?}", device_code, verification_url);
                    log::info!("[AuthService] Process will continue in background, output in: {:?}", output_file);
                    
                    return AuthResult::success("Enter the code on GitHub")
                        .with_device_flow(
                            device_code.unwrap(),
                            verification_url.unwrap(),
                        );
                }
            }
        }
        
        thread::sleep(Duration::from_millis(100));
    }
    
    log::warn!("[AuthService] Timeout waiting for device code");
    AuthResult::failure("Timeout waiting for device code")
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOG_STDIO_TEST_OUTPUT: &str = "portable-stdio-check";

    #[cfg(windows)]
    fn log_stdio_test_command() -> Command {
        let mut command = Command::new("cmd");
        command.arg("/C").arg(format!("echo {LOG_STDIO_TEST_OUTPUT}"));
        command
    }

    #[cfg(not(windows))]
    fn log_stdio_test_command() -> Command {
        let mut command = Command::new("sh");
        command
            .arg("-c")
            .arg(format!("printf '%s\\n' {LOG_STDIO_TEST_OUTPUT}"));
        command
    }

    #[test]
    fn test_extract_device_code() {
        assert_eq!(
            extract_device_code("Please enter the code: ABCD-1234\n"),
            Some("ABCD-1234".to_string())
        );
        assert_eq!(
            extract_device_code("Code: XYZ123"),
            Some("XYZ123".to_string())
        );
    }

    #[test]
    fn test_extract_device_code_copilot() {
        let copilot_output = r#"Starting GitHub Copilot authentication...

To authenticate, please visit: https://github.com/login/device
And enter the code: 6F35-9511

Waiting for GitHub authorization...
(This will timeout in 899 seconds if not authorized)"#;
        
        assert_eq!(
            extract_device_code(copilot_output),
            Some("6F35-9511".to_string())
        );
        assert_eq!(
            extract_url(copilot_output),
            Some("https://github.com/login/device".to_string())
        );
    }

    #[test]
    fn test_extract_url() {
        assert_eq!(
            extract_url("Open https://github.com/login/device to continue"),
            Some("https://github.com/login/device".to_string())
        );
    }

    #[test]
    fn test_provider_from_string() {
        assert_eq!(AuthProvider::from_string("gemini"), Some(AuthProvider::Gemini));
        assert_eq!(AuthProvider::from_string("github-copilot"), Some(AuthProvider::Copilot));
        assert_eq!(AuthProvider::from_string("unknown"), None);
    }

    #[test]
    fn test_create_log_stdio_redirects_child_stdout() {
        let output_file = std::env::temp_dir().join(format!(
            "quounter-log-stdio-test-{}-{}.log",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));

        let log_file = File::create(&output_file).unwrap();

        let status = log_stdio_test_command()
            .stdout(create_log_stdio(&log_file).unwrap())
            .stderr(Stdio::null())
            .status()
            .unwrap();

        assert!(status.success());

        drop(log_file);

        let content = std::fs::read_to_string(&output_file).unwrap();
        assert_eq!(content.trim(), LOG_STDIO_TEST_OUTPUT);

        std::fs::remove_file(output_file).unwrap();
    }
}
