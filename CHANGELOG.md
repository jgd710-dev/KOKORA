# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.2.3-beta] - 2026-12-25

Open-source maintenance release introducing automated CI verification, expanded offline test coverage for built-in Godot modules and registry cryptography, and architectural/onboarding documentation.

### Added

- **GitHub Actions CI Workflow** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): Automated checks on every `push` and `pull_request` to `main` (plus `workflow_dispatch`) running Node.js 22 for JS syntax checking, offline unit tests, and `runtime-lock.json` schema verification.
- **Cross-Platform Syntax Checker** ([`scripts/check-syntax.mjs`](scripts/check-syntax.mjs)): Added `npm run check:syntax` to run `node --check` across all `.js`, `.mjs`, and `.cjs` source files (excluding `.git`, `node_modules`, `vendor`, and `apps/web/prebuilt`).
- **Expanded Offline Unit Test Suite (19 total tests)** ([`tests/`](tests/)):
  - Added [`tests/modules-and-registry.test.mjs`](tests/modules-and-registry.test.mjs) with 10 new offline tests covering:
    - Structural, manifest, entry, `runtimeFiles`, `README-AI.md`, and preview asset integrity for all **19 built-in Godot 4.7.2 modules** (`foundation` 7, `expansion` 6, `mechanisms` 6).
    - `packages/registry/` manifest contract validation (`validate-manifest.mjs`) including `safePackagePath`, `validateManifest`, `validateImportRequest`, and `validateUninstallRequest`.
    - Ed25519 signature verification (`review-catalog.mjs` and `review-policy.json`), including valid public-key parsing, tamper rejection, wrong-key rejection, duplicate/unsafe-starter rejection, anti-rollback protection, and sticky revocation retention.
  - Together with existing tests in `tests/core.test.mjs` and `tests/security-boundary.test.mjs`, the suite runs **19 offline tests** with zero API keys or network dependencies.
- **Architecture & Security Documentation** ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)): Added Mermaid diagrams for the four-layer communication architecture (Electron Desktop Shell, Infinite Canvas Frontend, Local Hub Service, OpenCode Executor & Godot 4.7.2 module layer), default local port allocation table, workspace path-isolation security model, and Ed25519 registry verification sequence.
- **Getting Started & Troubleshooting Guide** ([`docs/GETTING_STARTED.md`](docs/GETTING_STARTED.md)): Added Windows PowerShell setup instructions, environment variable reference, common troubleshooting (port conflicts, locked runtime binaries, Godot `4.7.2` path/version errors, workspace folder rules, SmartScreen beta warnings), and offline `npm test` verification steps.

## [1.2.2-beta] - 2026-12-14

Initial public open-source release of the KOKORA workbench repository.

### Added

- Reorganized source structure under `apps/desktop/`, `apps/web/`, `packages/` (`hub`, `executor-opencode`, `settings`, `diagnostics`, `registry`), `godot/` (`modules`, `skills`), `docs/`, `scripts/`, `tests/`, and `tools/`.
- Bundled 19 built-in Godot 4.7.2 modules across `foundation` (7), `expansion` (6), and `mechanisms` (6), plus standalone scene-planning `SKILL.md` definitions.
- Pinned runtime version and SHA-256 verification metadata in `runtime-lock.json` with `scripts/fetch-runtime.mjs --check`.
- Standard open-source governance and documentation files: `LICENSE` (MIT), `THIRD_PARTY_NOTICES.md`, `SECURITY.md`, `CONTRIBUTING.md`, `.env.example`, `.gitignore`, `README.md`, and `README.zh-CN.md`.
- Baseline offline `node:test` suites (`tests/core.test.mjs` and `tests/security-boundary.test.mjs`, 9 tests).

[Unreleased]: https://github.com/jgd710-dev/KOKORA/compare/v1.2.3-beta...HEAD
[1.2.3-beta]: https://github.com/jgd710-dev/KOKORA/compare/a1790ed362450faf0d909a4c4e1d559f8df2b8fb...v1.2.3-beta
[1.2.2-beta]: https://github.com/jgd710-dev/KOKORA/commit/a1790ed362450faf0d909a4c4e1d559f8df2b8fb
