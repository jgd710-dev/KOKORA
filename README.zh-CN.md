# KOKORA — AI 原生 2D 游戏创作工作台

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform: Windows x64](https://img.shields.io/badge/Platform-Windows%20x64-0078D6.svg)](#安装与使用)
[![Godot 4.7.2](https://img.shields.io/badge/Godot-4.7.2-478CBF.svg)](runtime-lock.json)
[![Release](https://img.shields.io/github/v/release/jgd710-dev/kokora-releases?include_prereleases&label=Latest%20Beta)](https://github.com/jgd710-dev/kokora-releases/releases)

> **让想法成为可玩的游戏。**  
> KOKORA 是一个面向 Windows 的开源、本地优先（Local-First）AI 游戏创作工作台，基于 **Godot 4.7.2**、**Electron**、**Infinite Canvas** 与 **OpenCode** Agent 执行运行时构建。

[官网](https://kokorahub.com/zh/) · [Windows 安装包下载 (Releases)](https://github.com/jgd710-dev/kokora-releases/releases) · [安全策略](SECURITY.md) · [English README](README.md)

---

## 项目简介

KOKORA 将可视化无限画布工作台、结构化的 Godot 功能模块与素材包管理，以及权限受控的本地 AI Agent 运行时结合在一起，帮助创作者从创意构思直接走向可试玩、可导出的 Godot 2D 游戏。

### 核心特性

- **19 个内置 Godot 功能模块（`godot/modules/`）**：分为 `foundation`（7 个）、`expansion`（6 个）和 `mechanisms`（6 个），涵盖打击反馈、角色控制、HUD 血条、世界地图、任务系统、对话、光照、地形与相机跟随等，每个模块均附带 `README-AI.md` 与上游许可声明。
- **多品类创作规划契约（`packages/hub/`、`godot/skills/`）**：内置横版平台跳跃（Platformer）、类银河恶魔城（Metroidvania）与幸存者（Survivor）工程模板及 `SKILL.md` 场景规划规范。
- **OpenCode 执行桥接层（`packages/executor-opencode/`）**：支持单次提交语义、断线回执恢复、流式文本合并投影（`stream-projection.mjs`）与权限拦截（`permission-guard.mjs`）。
- **交互式画布前端（`apps/web/`）**：基于 React 与 Infinite Canvas 的创作界面，支持素材库筛选、八方向动作预览、实时创作巡览与 AI 策划窗。
- **实时试玩与 Windows 导出**：内置实时预览桥接器与 Godot 4.7.2 Windows x64 导出流水线。
- **自带密钥（BYOK）本地运行**：在本地配置自己的 AI 模型 API Key，凭据不经第三方云代理中转。

---

## 目录结构

```text
KOKORA/
├── apps/
│   ├── desktop/                # Electron 44.7.0 桌面主进程、生命周期管理、签名更新客户端、实时预览
│   └── web/                    # React Hub 前端源码 (src/)、Canvas Agent 桥 (canvas-agent/) 与预构建产物
├── packages/
│   ├── hub/                    # Node 本地 Hub HTTP 服务、路径隔离、素材索引、创作与导出服务
│   ├── executor-opencode/      # OpenCode 1.18.32 原生客户端、流式投影与 Canvas Facade
│   ├── settings/               # 模型供应商目录校验、工作区归属检查与锁恢复
│   ├── diagnostics/            # 基于 AsyncLocalStorage 与白名单脱敏的受限诊断日志
│   └── registry/               # Ed25519 签名工具包目录验签与清单校验器
├── godot/
│   ├── modules/                # 19 个内置 Godot 4 模块（foundation / expansion / mechanisms）
│   └── skills/                 # 场景规划 SKILL.md 规范与技能索引
├── docs/
│   ├── licenses/               # Godot、Electron 与 Infinite Canvas 上游许可文本
│   └── schemas/                # 模块包与素材包清单 JSON Schema
├── scripts/
│   └── fetch-runtime.mjs       # 根据 runtime-lock.json 校验本地锁定运行时 SHA-256
├── tests/                      # 离线 node:test 单元测试与安全边界测试
├── runtime-lock.json           # Electron、Godot、OpenCode、Node、Python、Git 的锁定版本与 SHA-256 清单
├── LICENSE                     # MIT 开源协议
└── THIRD_PARTY_NOTICES.md      # 第三方开源组件版权与许可说明
```

---

## 安装与使用

### 方式一：直接下载 Windows Beta 安装包（普通用户）

普通用户无需配置开发环境，可直接从发布仓库下载打包好 Godot 4.7.2 与运行时的 `KOKORA_Setup.exe`：

- **下载地址**：[https://github.com/jgd710-dev/kokora-releases/releases](https://github.com/jgd710-dev/kokora-releases/releases)

> **提示**：当前 Beta 安装包暂未进行代码签名，安装前请对照发布页的 `SHA256SUMS.txt` 校验文件哈希。

### 方式二：从源码克隆与本地测试（开发者）

#### 环境要求
- **Node.js**：v22+（已在 `v24.20.0` 验证）
- **Git**：v2.40+
- **操作系统**：完整桌面壳与 Godot 导出需 Windows 10 / 11（x64）；核心 `packages/*` 单元测试可在任意 Node.js 环境下运行

#### 快速开始

```bash
# 1. 克隆仓库
git clone https://github.com/jgd710-dev/KOKORA.git
cd KOKORA

# 2. 复制环境变量模板（切勿提交包含真实密钥的 .env）
cp .env.example .env

# 3. 检查运行时锁定清单（runtime-lock.json）
node scripts/fetch-runtime.mjs --check

# 4. 运行离线单元测试与安全边界测试（无需真实 API Key）
npm test
```

> **关于大体积二进制文件**：仓库不直接提交数百 MB 的编译后运行时（`Godot 4.7.2`、`opencode.exe`、`Electron`、`Node`/`Python`/`Git`），而是通过 `runtime-lock.json` 锁定版本与 `SHA-256` 校验和。本地完整运行桌面端时，请将对应文件放入 `vendor/locked/` 并通过 `fetch-runtime.mjs --check` 校验。

---

## 安全与 BYOK 凭据说明

- **本地 BYOK 密钥模型**：API Key 仅由用户在本地设置中配置并保存于本地环境，仓库中**不包含**任何 API Key、签名私钥或个人运行数据。
- **工程目录边界隔离**：`packages/hub/access.mjs` 严格拦截 `..` 路径穿越、符号链接逃逸以及对 `.git`、`.env`、凭据文件的访问。
- **仅含验签公钥**：`packages/registry/review-policy.json` 与 `apps/desktop/update-policy.json` 仅包含用于校验工具包和更新清单的 Ed25519 公钥。
- **漏洞反馈**：请参阅 [SECURITY.md](SECURITY.md)。

---

## 开源协议与第三方声明

本项目自有源码采用 **[MIT License](LICENSE)** 开源（`Copyright (c) 2026 jgd710-dev`）。

同时集成并遵守 **Godot Engine 4.7.2**（MIT）、**Electron 44.7.0**（MIT）、**Infinite Canvas & Canvas Agent**（MIT，`Copyright (c) 2026 basketikun`）、**OpenCode 1.18.32**（MIT）、**Node.js**（MIT）、**Python**（PSF）及 **Git for Windows**（GPL-2.0-only）等上游项目的开源许可。详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 `docs/licenses/`。
