# Quounter

[![GitHub](https://img.shields.io/badge/GitHub-brainplusplus%2Fquounter-blue?logo=github)](https://github.com/brainplusplus/quounter)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Quounter is a cross-platform desktop application for managing CLIProxyAPI, a local proxy server that powers AI coding agents. It lets you manage multiple AI accounts, monitor usage quotas, and configure CLI tools from a single interface. Inspired by the open-source project Quotio.

## Screenshots

<p align="center">
  <img src="screenshots/2026-01-22_21-08.png" alt="Dashboard" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-09.png" alt="Accounts" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-10.png" alt="Quota Overview" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-10_1.png" alt="Models" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-10_2.png" alt="Virtual Models" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-11.png" alt="Agents" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-12.png" alt="API Keys" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-12_1.png" alt="Logs" width="700"/>
</p>

<p align="center">
  <img src="screenshots/2026-01-22_21-12_2.png" alt="Settings" width="700"/>
</p>

## 📦 Installation

Quounter is distributed as a ready-to-use installer. Manual compilation is **not required**.

### 👉 Download

- Go to the **GitHub Releases** page:  
  https://github.com/brainplusplus/quounter/releases

- Download the installer for your operating system:
  - **Linux**: `.AppImage` / `.deb`
  - **Windows**: `.exe`
  - **macOS**: `.dmg`

### 👉 Install

1. Download the latest release for your OS
2. Run the installer:
   - **Windows**: double-click the `.exe`
   - **macOS**: open the `.dmg` and drag Quounter to Applications
   - **Linux**:
     - AppImage: make executable and run  
       `chmod +x Quounter.AppImage && ./Quounter.AppImage`
     - deb: install via package manager  
       `sudo dpkg -i quounter.deb`
3. Launch Quounter and start configuring your AI accounts

No build steps, no dependencies, no CLI setup required.

## 🤝 Contributing

- Fork the repository
- Create a new feature branch  
  `git checkout -b feature/your-feature-name`
- Commit your changes  
  `git commit -m "Add new feature"`
- Push the branch to your fork  
  `git push origin feature/your-feature-name`
- Open a Pull Request

## Testing Checklist

### Cross-Platform Testing

| Platform                | Build | Run | Notes            |
| ----------------------- | ----- | --- | ---------------- |
| **Linux (x86_64)**      | ✅    | ✅  | Tested on Ubuntu |
| **Linux (ARM64)**       | ⬜    | ⬜  | Not tested       |
| **macOS (Intel)**       | ⬜    | ⬜  | Not tested       |
| **macOS (Apple M1/M2)** | ⬜    | ⬜  | Not tested       |
| **Windows 10**          | ⬜    | ⬜  | Not tested       |
| **Windows 11**          | ⬜    | ⬜  | Not tested       |

### Authentication Features

| Provider       | Status | Notes                 |
| -------------- | ------ | --------------------- |
| Gemini         | ✅     | OAuth flow            |
| Claude         | ⬜     | OAuth flow            |
| Codex (OpenAI) | ✅     | OAuth flow            |
| Copilot        | ✅     | Device code flow      |
| Antigravity    | ✅     | OAuth flow            |
| Qwen           | ⬜     | OAuth flow            |
| iFlow          | ⬜     | OAuth flow            |
| Kiro           | ⬜     | Multiple auth methods |

### Quota Management

| Provider          | Status | Notes             |
| ----------------- | ------ | ----------------- |
| Gemini quota      | ⬜     | Models normalized |
| Claude quota      | ⬜     | Models normalized |
| Codex quota       | ✅     | Models normalized |
| Copilot quota     | ✅     | Models normalized |
| Antigravity quota | ✅     | Models normalized |

### Virtual Models

| Feature                | Status | Notes |
| ---------------------- | ------ | ----- |
| Create virtual model   | ⬜     |       |
| Add providers to model | ⬜     |       |
| Edit virtual model     | ⬜     |       |
| Delete virtual model   | ⬜     |       |
| Test virtual model     | ⬜     |       |

## License

MIT

---
