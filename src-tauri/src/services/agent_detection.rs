use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

use crate::models::{AgentConfigType, AgentStatus, CLIAgent};

const COMMON_BINARY_PATHS: &[&str] = &[
    "/usr/local/bin",
    "/opt/homebrew/bin",
    "/usr/bin",
    "~/.local/bin",
    "~/.cargo/bin",
    "~/.bun/bin",
    "~/.deno/bin",
    "~/.npm-global/bin",
    "~/.opencode/bin",
    "~/.warp/bin",
    "~/.volta/bin",
    "~/.asdf/shims",
    "~/.local/share/mise/shims",
];

const DEFAULT_PROXY_PORT: u16 = 8318;

pub fn detect_all_agents() -> Vec<AgentStatus> {
    detect_all_agents_with_port(DEFAULT_PROXY_PORT)
}

pub fn detect_all_agents_with_port(port: u16) -> Vec<AgentStatus> {
    CLIAgent::all()
        .iter()
        .map(|agent| detect_agent_with_port(*agent, port))
        .collect()
}

pub fn detect_agent(agent: CLIAgent) -> AgentStatus {
    detect_agent_with_port(agent, DEFAULT_PROXY_PORT)
}

pub fn detect_agent_with_port(agent: CLIAgent, port: u16) -> AgentStatus {
    let (installed, binary_path) = find_binary(agent.binary_names());
    let version = if installed {
        binary_path.as_ref().and_then(|p| get_version(p))
    } else {
        None
    };
    let configured = if installed {
        check_configuration_with_port(agent, port)
    } else {
        false
    };

    AgentStatus {
        agent,
        installed,
        configured,
        binary_path,
        version,
        last_configured: None,
    }
}

fn find_binary(names: &[&str]) -> (bool, Option<String>) {
    let home = get_home_dir();

    for name in names {
        if let Some(path) = which_command(name) {
            return (true, Some(path));
        }

        for base_path in COMMON_BINARY_PATHS {
            let expanded_base = expand_home(base_path, &home);
            let full_path = format!("{}/{}", expanded_base, name);
            if is_executable(&full_path) {
                return (true, Some(full_path));
            }
        }

        for path in get_version_manager_paths(name, &home) {
            if is_executable(&path) {
                return (true, Some(path));
            }
        }
    }

    (false, None)
}

fn which_command(name: &str) -> Option<String> {
    let output = Command::new("which").arg(name).output().ok()?;

    if output.status.success() {
        let path = String::from_utf8(output.stdout).ok()?;
        let path = path.trim();
        if !path.is_empty() {
            return Some(path.to_string());
        }
    }
    None
}

fn get_version(binary_path: &str) -> Option<String> {
    let output = Command::new(binary_path).arg("--version").output().ok()?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = if !stdout.is_empty() { stdout } else { stderr };

    combined
        .lines()
        .next()
        .map(|line| extract_version_number(line.trim()))
}

fn extract_version_number(line: &str) -> String {
    let version_pattern = regex::Regex::new(r"(\d+\.\d+(?:\.\d+)?)").ok();
    if let Some(re) = version_pattern {
        if let Some(caps) = re.captures(line) {
            return caps
                .get(1)
                .map(|m| m.as_str().to_string())
                .unwrap_or_else(|| line.to_string());
        }
    }
    line.to_string()
}

fn check_configuration_with_port(agent: CLIAgent, port: u16) -> bool {
    match agent.config_type() {
        AgentConfigType::File | AgentConfigType::Both => check_config_files_with_port(agent, port),
        AgentConfigType::Environment => check_env_configured(agent),
    }
}

fn check_config_files_with_port(agent: CLIAgent, port: u16) -> bool {
    let home = get_home_dir();
    let port_str = port.to_string();

    for config_path in agent.config_paths() {
        let expanded_path = expand_home(config_path, &home);
        if let Ok(content) = fs::read_to_string(&expanded_path) {
            let has_proxy_host = content.contains("127.0.0.1")
                || content.contains("localhost")
                || content.contains("cliproxyapi");

            let has_correct_port = content.contains(&port_str)
                || content.contains(&format!(":{}", port))
                || content.contains(&format!(":{}/", port));

            if has_proxy_host && has_correct_port {
                return true;
            }
        }
    }
    false
}

fn check_env_configured(agent: CLIAgent) -> bool {
    let key = format!(
        "QUOTIO_AGENT_{}_CONFIGURED",
        agent.id().to_uppercase().replace('-', "_")
    );
    env::var(&key)
        .map(|v| v == "1" || v == "true")
        .unwrap_or(false)
}

fn get_version_manager_paths(name: &str, home: &str) -> Vec<String> {
    let mut paths = Vec::new();

    let nvm_base = format!("{}/.nvm/versions/node", home);
    if let Ok(versions) = fs::read_dir(&nvm_base) {
        let mut version_dirs: Vec<_> = versions
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.is_dir())
            .collect();
        version_dirs.sort();
        version_dirs.reverse();
        for version_dir in version_dirs {
            let bin_path = version_dir.join("bin").join(name);
            paths.push(bin_path.to_string_lossy().to_string());
        }
    }

    let xdg_data_home =
        env::var("XDG_DATA_HOME").unwrap_or_else(|_| format!("{}/.local/share", home));

    let fnm_paths = [
        format!("{}/fnm/node-versions", xdg_data_home),
        format!("{}/.fnm/node-versions", home),
    ];

    for fnm_base in &fnm_paths {
        if let Ok(versions) = fs::read_dir(fnm_base) {
            let version_dirs: Vec<_> = versions
                .filter_map(|e| e.ok())
                .map(|e| e.path())
                .filter(|p| p.is_dir())
                .collect();
            if !version_dirs.is_empty() {
                let mut sorted = version_dirs;
                sorted.sort();
                sorted.reverse();
                for version_dir in sorted {
                    let bin_path = version_dir.join("installation").join("bin").join(name);
                    paths.push(bin_path.to_string_lossy().to_string());
                }
                break;
            }
        }
    }

    paths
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

fn expand_home(path: &str, home: &str) -> String {
    if path.starts_with("~/") {
        path.replacen("~", home, 1)
    } else {
        path.to_string()
    }
}

fn is_executable(path: &str) -> bool {
    let path_buf = PathBuf::from(path);
    if !path_buf.exists() {
        return false;
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(metadata) = fs::metadata(&path_buf) {
            let mode = metadata.permissions().mode();
            return mode & 0o111 != 0;
        }
        false
    }

    #[cfg(windows)]
    {
        path_buf
            .extension()
            .map(|ext| {
                let ext = ext.to_string_lossy().to_lowercase();
                ext == "exe" || ext == "cmd" || ext == "bat"
            })
            .unwrap_or(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_expand_home() {
        let home = "/home/user";
        assert_eq!(expand_home("~/.config", home), "/home/user/.config");
        assert_eq!(expand_home("/usr/bin", home), "/usr/bin");
    }

    #[test]
    fn test_extract_version_number() {
        assert_eq!(extract_version_number("claude 1.2.3"), "1.2.3");
        assert_eq!(extract_version_number("version 2.0.1-beta"), "2.0.1");
        assert_eq!(extract_version_number("v3.5"), "3.5");
    }
}
