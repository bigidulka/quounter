pub mod agent_config;
pub mod agent_detection;
pub mod auth_file_scanner;
pub mod auth_service;
pub mod management_api;
pub mod proxy_manager;
pub mod quota_fetchers;

pub use agent_config::{configure_agent, ConfigurationInput, ConfigurationResult};
pub use agent_detection::{detect_all_agents, detect_agent};
pub use auth_file_scanner::{scan_auth_files, LocalAuthFile};
pub use auth_service::{AuthService, AuthProvider, KiroAuthMethod, AuthResult};
pub use management_api::{ManagementAPIClient, OAuthProvider};
pub use proxy_manager::ProxyManager;
pub use quota_fetchers::{ClaudeQuotaFetcher, GeminiQuotaFetcher, QuotaInfo};
