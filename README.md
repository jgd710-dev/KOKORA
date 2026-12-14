# KOKORA — AI-Native Game Creation Workbench

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform: Windows x64](https://img.shields.io/badge/Platform-Windows%20x64-0078D6.svg)](#installation)
[![Godot 4.7.2](https://img.shields.io/badge/Godot-4.7.2-478CBF.svg)](runtime-lock.json)
[![Release](https://img.shields.io/github/v/release/jgd710-dev/kokora-releases?include_prereleases&label=Latest%20Beta)](https://github.com/jgd710-dev/kokora-releases/releases)

> **Turn ideas into playable 2D games.**  
> KOKORA is an open-source, local-first AI game creation workbench for Windows built on **Godot 4.7.2**, **Electron**, **Infinite Canvas**, and an **OpenCode** agent execution runtime.

[Website](https://kokorahub.com/en/) · [Windows Installers (Releases)](https://github.com/jgd710-dev/kokora-releases/releases) · [Security Policy](SECURITY.md) · [中文文档](README.zh-CN.md)

---

## Overview

KOKORA combines a visual infinite-canvas workbench, structured Godot module & asset pack management, and a permission-scoped AI agent runtime so creators can go from initial concept to playable Windows builds without juggling disconnected tools.

### Key Features

- **19 Built-in Godot Modules (`godot/modules/`)**: Ships across `foundation` (7 modules), `expansion` (6 modules), and `mechanisms` (6 modules) covering combat feedback, controllers, HUD bars, world maps, quests, dialogue, lighting, terrain, and camera behaviors—each with `README-AI.md` and upstream license metadata.
- **Genre & Scene Planning Workflows (`packages/hub/`, `godot/skills/`)**: Dedicated planning contracts, starter templates, and `SKILL.md` specifications for 2D Platformer, Metroidvania, and Survivor-style projects.
- **AI Execution Bridge (`packages/executor-opencode/`)**: Local OpenCode HTTP/SSE client with single-submission semantics, receipt recovery, streaming reply projection (`stream-projection.mjs`), and permission guards (`permission-guard.mjs`).
- **Interactive Workbench UI (`apps/web/`)**: React + Infinite Canvas interface for asset library browsing, 8-direction animation preview, live scene inspection, and AI planner conversations.
- **Standalone Playtesting & Windows Export**: Embedded live-preview bridge and Godot 4.7.2 Windows x64 export pipeline.
- **Bring Your Own Key (BYOK)**: Connect your own model provider API key locally. Credentials remain on your machine.

---

## Architecture & Directory Structure

```text
KOKORA/
├── apps/
│   ├── desktop/                # Electron 44.7.0 main process, lifecycle, signed update client, live preview
│   └── web/                    # React Hub UI (src/), Canvas Agent bridge (canvas-agent/), prebuilt bundle
├── packages/
│   ├── hub/                    # Local Node HTTP Hub, project isolation, asset/scene/creator/delivery services
│   ├── executor-opencode/      # OpenCode 1.18.32 client, stream projection, Infinite Canvas facade
│   ├── settings/               # Local provider catalog validation, workspace ownership, lock recovery
│   ├── diagnostics/            # Bounded AsyncLocalStorage trace logging with strict allow-list redaction
│   └── registry/               # Ed25519 signed toolkit catalog verification & manifest validator
├── godot/
│   ├── modules/                # 19 built-in Godot 4 modules (foundation, expansion, mechanisms)
│   └── skills/                 # Scene-planning SKILL.md specs & skill catalog index
├── docs/
│   ├── licenses/               # Upstream Godot, Electron, and Infinite Canvas license texts
│   └── schemas/                # JSON schemas for package & asset-pack manifests
├── scripts/
│   └── fetch-runtime.mjs       # Verifies locked local binaries against runtime-lock.json (SHA-256)
├── tests/                      # Offline node:test unit & security boundary test suites
├── runtime-lock.json           # Pinned versions and SHA-256 hashes for Electron, Godot, OpenCode, Node, Python, Git
├── LICENSE                     # MIT License
└── THIRD_PARTY_NOTICES.md      # Full third-party copyright and license attributions
```

---

## Installation

### Option 1: Windows x64 Beta Installer (End Users)

Download the pre-packaged Windows installer (`KOKORA_Setup.exe`, bundling Godot 4.7.2, OpenCode, Electron, and export templates) from the official releases repository:

- **Releases**: [https://github.com/jgd710-dev/kokora-releases/releases](https://github.com/jgd710-dev/kokora-releases/releases)

> **Note:** Beta installers are currently unsigned. Verify the `SHA-256` checksum published alongside each release (`SHA256SUMS.txt`) before running.

### Option 2: Local Development & Testing (Developers)

#### Prerequisites

- **Node.js**: v22+ (tested on `v24.20.0`)
- **Git**: v2.40+
- **OS**: Windows 10 / 11 (x64) for full Electron desktop & Godot 4.7.2 runtime execution (core `packages/*` unit tests run anywhere with Node.js)

#### Setup

```bash
# 1. Clone the repository
git clone https://github.com/jgd710-dev/KOKORA.git
cd KOKORA

# 2. Copy the environment template (never commit your real .env)
cp .env.example .env

# 3. Inspect / verify locked runtime binaries against runtime-lock.json
node scripts/fetch-runtime.mjs --check

# 4. Run offline unit & security boundary tests (no API key required)
npm test
```

> **Note on Large Binaries:** Compiled runtime binaries (`Godot 4.7.2`, `opencode.exe`, `Electron`, portable `Node`/`Python`/`Git`) are intentionally excluded from Git and tracked via `runtime-lock.json` (`SHA-256` pinned). Place verified binaries under `vendor/locked/` or extract them from an official release when running the full desktop app locally.

---

## Security & BYOK Policy

- **Bring Your Own Key (BYOK)**: Configure your LLM provider API key inside the local application settings or local environment. KOKORA never requires sending your keys through a central proxy, and this repository contains **zero** hardcoded keys or signing private keys.
- **Workspace Isolation**: `packages/hub/access.mjs` enforces strict project-root boundary checks—blocking `..` traversal, symlink escapes, and reads of `.git`, `.env`, or credential files.
- **Public-Key Verification Only**: `packages/registry/review-policy.json` and `apps/desktop/update-policy.json` ship Ed25519 **public keys only** for verifying signed toolkit catalogs and update manifests.
- **Reporting Vulnerabilities**: See [SECURITY.md](SECURITY.md).

---

## Contributing

Contributions, bug reports, Godot module additions, and skill improvements are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

---

## License & Third-Party Notices

KOKORA's source code is licensed under the **[MIT License](LICENSE)** (`Copyright (c) 2026 jgd710-dev`).

KOKORA builds upon open-source software including **Godot Engine 4.7.2** (MIT), **Electron 44.7.0** (MIT), **Infinite Canvas & Canvas Agent** (MIT, `Copyright (c) 2026 basketikun`), **OpenCode 1.18.32** (MIT), **Node.js** (MIT), **Python** (PSF), and **Git for Windows** (GPL-2.0-only). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and `docs/licenses/` for full details.
