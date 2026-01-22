# Quounter

Cross-platform desktop app for managing AI coding assistant accounts and proxying requests.

## Prerequisites

### Required Software

- **Node.js** (v18 or higher) - [Download](https://nodejs.org/)
- **Rust** (latest stable) - [Install via rustup](https://rustup.rs/)
- **npm** (comes with Node.js)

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
# Clone the repository (if not already done)
git clone <repository-url>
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
| Gemini         | ⬜     | OAuth flow            |
| Claude         | ⬜     | OAuth flow            |
| Codex (OpenAI) | ✅     | OAuth flow            |
| Copilot        | ⬜     | Device code flow      |
| Antigravity    | ✅     | OAuth flow            |
| Qwen           | ⬜     | OAuth flow            |
| iFlow          | ⬜     | OAuth flow            |
| Kiro           | ⬜     | Multiple auth methods |

### Quota Management

| Provider          | Status | Notes             |
| ----------------- | ------ | ----------------- |
| Gemini quota      | ⬜     | Models normalized |
| Claude quota      | ⬜     | Models normalized |
| Codex quota       | ⬜     | Models normalized |
| Copilot quota     | ⬜     | Models normalized |
| Antigravity quota | ✅     | Models normalized |

### Virtual Models

| Feature                | Status | Notes |
| ---------------------- | ------ | ----- |
| Create virtual model   | ⬜     |       |
| Add providers to model | ⬜     |       |
| Edit virtual model     | ⬜     |       |
| Delete virtual model   | ⬜     |       |
| Test virtual model     | ⬜     |       |

### CLIProxyAPI Integration

| Feature                    | Status | Notes                  |
| -------------------------- | ------ | ---------------------- |
| Binary auto-download       | ⬜     | Linux/macOS/Windows    |
| Binary extraction          | ⬜     | Pure Rust (no tar/zip) |
| Config generation          | ⬜     |                        |
| Proxy start/stop           | ⬜     |                        |
| Proxy status monitoring    | ⬜     |                        |
| Multi-account support      | ⬜     |                        |
| Round-robin strategy       | ⬜     |                        |
| Priority-based strategy    | ⬜     |                        |
| Fallback on quota exceeded | ⬜     |                        |
| Request logging            | ⬜     |                        |

## License

MIT
