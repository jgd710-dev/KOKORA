# Getting Started

This guide covers setting up KOKORA locally on Windows, configuring runtimes and Godot `4.7.2`, troubleshooting common issues, and running the offline verification suite.

> **Just want to use KOKORA without building from source?**  
> Download the latest Windows x64 Beta installer from [jgd710-dev/kokora-releases](https://github.com/jgd710-dev/kokora-releases/releases) and verify its SHA-256 checksum against `SHA256SUMS.txt`.

---

## Prerequisites

- **OS**: Windows 10 / 11 (x64) for full Electron desktop and Godot `4.7.2` runtime execution. (The offline `node:test` suite runs cross-platform on Windows, macOS, and Linux.)
- **Node.js**: `>= 22.0.0` (tested on `v24.20.0` and CI Node `22`)
- **Git**: `>= 2.40`
- **Optional (for full desktop launch)**:
  - Electron `44.7.0` (`npm` devDependency or staged under `vendor/locked/electron-44.7.0-win32-x64`)
  - Godot `4.7.2` stable (`win64`)
  - OpenCode `1.18.32` (`opencode.exe`)

---

## Local Setup (Windows PowerShell)

### 1. Clone the repository

```powershell
git clone https://github.com/jgd710-dev/KOKORA.git
cd KOKORA
```

### 2. Create your local environment file

Copy `.env.example` to `.env` if you want to customize local workspace paths, ports, or provider API keys for manual testing. **Never commit `.env` or real API keys.**

```powershell
Copy-Item .env.example .env
```

Relevant environment variables:

| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`, `GEMINI_API_KEY` | Optional BYOK model provider keys (not required for offline tests). |
| `KOKORA_WORKSPACE_ROOT` | Overrides the default workspace folder (must be separate from the install directory). |
| `KOKORA_GODOT_EXECUTABLE` | Full path to `Godot_v4.7.2-stable_win64.exe` when not using the bundled runtime path. |
| `KOKORA_GODOT_CONFIG` | Optional path to a custom Godot `runtime.local.json`. |
| `KOKORA_RUNTIME_CONFIG` | Optional path to a custom Hub `runtime.local.json`. |
| `KOKORA_DESKTOP_PORT_OFFSET` | Shifts loopback UI/API/agent ports (default `1200`). |
| `KOKORA_DIAGNOSTICS` | Set to `0` to disable local diagnostic trace output. |

### 3. Check locked runtime binaries

Large compiled runtimes are intentionally excluded from Git and pinned via SHA-256 in [`runtime-lock.json`](../runtime-lock.json):

```powershell
npm run runtime:check
```

Expected output when running from a fresh clone:

- `canvasAgent (0.6.0, MIT): VERIFIED`
- External binaries (`electron`, `godot`, `opencode`, `node`, `python`, `git`) report `MISSING` until placed under `vendor/locked/` or provided via the official Windows installer.

### 4. Run offline verification (no API key required)

```powershell
npm run check:syntax
npm test
```

Both commands run completely offline in CI and locally:

- `npm run check:syntax` executes `node --check` on every `.js`, `.mjs`, and `.cjs` source file (excluding `apps/web/prebuilt`).
- `npm test` runs `node --test tests/*.test.mjs`, verifying:
  - `tests/core.test.mjs`: stream projection coalescing, `AsyncLocalStorage` trace isolation, Ed25519 catalog verification, public-key-only policies, and `runtime-lock.json` verification.
  - `tests/security-boundary.test.mjs`: project file path-traversal & secret blocking, Godot `4.7.2` version gate, project identity checks, and desktop URL/workspace policies.
  - `tests/modules-and-registry.test.mjs`: structural & metadata validation of all 19 built-in Godot modules (`foundation`, `expansion`, `mechanisms`), `validate-manifest.mjs` contract rules, `review-policy.json` Ed25519 key parsing, and `createReviewCatalog` anti-rollback / sticky-revocation tests.

### 5. Launch the desktop shell (optional full Windows run)

To start the Electron desktop shell locally once Electron `44.7.0` and staged runtimes are available under `vendor/locked/` (or installed in `apps/desktop/node_modules`):

```powershell
# Using globally/locally installed Electron 44.7.0
npm run start:desktop
```

On first launch:

1. Select a **workspace folder** outside the KOKORA installation directory (and not a drive root such as `C:\`).
2. Select your **Godot `4.7.2` executable** (`Godot_v4.7.2-stable_win64.exe`).
3. Configure your own model provider API key inside the local application settings (BYOK).

---

## Troubleshooting (Windows)

### Port Conflicts (`端口 ... 已被占用` / `EADDRINUSE`)

KOKORA binds strictly to loopback (`127.0.0.1`) using base ports `19300` (UI), `19351` (Hub API), `19401+` (Canvas Agent), and `19411+` (OpenCode executor), plus `KOKORA_DESKTOP_PORT_OFFSET` (default `1200`, i.e., `20500` / `20551`).

- Check which process holds a port in PowerShell:
  ```powershell
  Get-NetTCPConnection -LocalPort 20500, 20551, 19300, 19351 -ErrorAction SilentlyContinue |
    Select-Object LocalPort, State, OwningProcess
  ```
- Close any previously running KOKORA instance cleanly (do **not** kill unknown system processes).
- Or start with a different offset:
  ```powershell
  $env:KOKORA_DESKTOP_PORT_OFFSET = "2200"
  npm run start:desktop
  ```

### Missing Dependencies or Locked Runtime Binaries

- Symptom: `安装文件不完整` or `runtime:check` reports `MISSING` for `electron`, `godot`, or `opencode`.
- Cause: Compiled binaries are excluded from the source repository by `.gitignore`.
- Fix:
  1. Run `npm run runtime:check` to list exact pinned versions, target folders under `vendor/locked/`, and upstream download URLs.
  2. Download the matching version (e.g., Godot `4.7.2-stable`, OpenCode `1.18.32`, Electron `44.7.0`) and place it under `vendor/locked/`.
  3. Re-run `npm run runtime:check` to confirm SHA-256 verification shows `VERIFIED` (not `HASH_MISMATCH`).
- If you see `HASH_MISMATCH`, replace the mismatched binary with the exact locked release—KOKORA refuses unverified executables.

### Godot Path & Version Configuration Errors

- Symptom: `尚未配置 Godot 程序和本地 MCP 路径` or `HUB_ENGINE_REQUIRED` or `当前 V1 需要 Godot 4.7.2`.
- Cause: Godot is missing, the path points to a non-`.exe` or symlinked file, or the executable version is not `4.7.2.x`.
- Fix:
  1. Download **Godot `4.7.2` Standard (64-bit Windows)** from `https://godotengine.org/download/archive/4.7.2-stable/`.
  2. Verify the version in PowerShell:
     ```powershell
     & "C:\path\to\Godot_v4.7.2-stable_win64.exe" --version
     ```
     Output must begin with `4.7.2.`.
  3. Select the exact `.exe` in Desktop Settings, or set `KOKORA_GODOT_EXECUTABLE` in your local environment.

### Workspace Folder Rejected

- Symptom: `工作空间必须与程序安装文件夹分开，且不能是磁盘根目录。`
- Fix: Create a dedicated folder such as `D:\KOKORA-Workspace` (not `D:\` and not inside the repository/install directory).

### Windows SmartScreen Warning on Beta Installers

- Official beta installers (`KOKORA_Setup.exe`) are currently unsigned. Before running, verify the download URL (`https://github.com/jgd710-dev/kokora-releases/releases`) and confirm the SHA-256 hash matches `SHA256SUMS.txt`:
  ```powershell
  Get-FileHash .\KOKORA_Setup.exe -Algorithm SHA256
  ```

---

## Next Steps

- Read [Architecture & Security Model](ARCHITECTURE.md) for the four-layer diagram, path isolation rules, and Ed25519 verification flow.
- Review [CONTRIBUTING.md](../CONTRIBUTING.md) before opening a pull request.
- Report vulnerabilities privately following [SECURITY.md](../SECURITY.md).
