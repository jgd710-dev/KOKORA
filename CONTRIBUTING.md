# Contributing to KOKORA

Thank you for your interest in contributing to KOKORA!

## Development Prerequisites

- **OS**: Windows 10 / 11 (x64) for desktop & Godot integration; core Node.js Hub/package tests run cross-platform.
- **Node.js**: v22+ (tested on v24.20.0)
- **Git**: v2.40+

## Getting Started

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/jgd710-dev/KOKORA.git
   cd KOKORA
   ```
2. Copy `.env.example` to `.env` if you need custom local paths or API keys for manual integration testing (unit tests require **no** API keys).
3. Verify the runtime lock configuration:
   ```bash
   npm run runtime:check
   ```
4. Run the test suite:
   ```bash
   npm test
   ```

## Repository Conventions

- **No secrets or local paths**: Never commit API keys, private keys (`.pem`, `.key`), `.env` files, personal workspace paths, or large compiled binaries (`*.exe`, `*.dll`).
- **Keep modules scoped**:
  - Electron shell & lifecycle code belongs in `apps/desktop/`.
  - Frontend React UI & Infinite Canvas integration belongs in `apps/web/`.
  - Hub server, asset/scene services, and Godot bridges belong in `packages/hub/`.
  - OpenCode adapter & streaming logic belongs in `packages/executor-opencode/`.
  - Built-in Godot modules and skills belong in `godot/modules/` and `godot/skills/`.
- **Testing**: Add or update `node:test` coverage in `tests/` for any bug fix or new capability, ensuring tests remain offline and deterministic.

## Pull Requests

1. Create a focused branch (`fix/...` or `feat/...`).
2. Ensure `npm test` passes cleanly.
3. Describe the problem, your approach, and how you verified the change in your PR description.
