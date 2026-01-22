# Quounter

[![GitHub](https://img.shields.io/badge/GitHub-bigidulka%2Fquounter-blue?logo=github)](https://github.com/bigidulka/quounter)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Cross-platform desktop app for managing AI coding assistant accounts and proxying requests.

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

## Prerequisites

### Required Software

- **Node.js** (v18 or higher) - [Download](https://nodejs.org/)
- **Rust** (latest stable) - [Install via rustup](https://rustup.rs/)
- **npm** (comes with Node.js)

> **Note:** Tauri CLI is installed automatically as a dev dependency via `npm install`.

### System Dependencies

#### Linux (Ubuntu/Debian)

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libssl-dev \
  libgtk-3-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  patchelf
```

#### macOS

```bash
# Install Xcode Command Line Tools
xcode-select --install
```

#### Windows

- Install [Microsoft Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- Install [WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (usually pre-installed on Windows 10/11)

## Quick Start

```bash
# Clone the repository
git clone https://github.com/bigidulka/quounter.git
cd quounter

# Install dependencies
npm install

# Run in development mode
npm run tauri:dev

# Build for production
npm run tauri:build
```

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
