# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in KOKORA (such as path traversal in the Hub file server, command execution bypasses, signature verification issues, or accidental credential exposure), **please do not open a public GitHub issue with exploit details**.

Instead, please report it privately via GitHub Security Advisories on the [jgd710-dev/KOKORA](https://github.com/jgd710-dev/KOKORA/security/advisories) repository.

We aim to acknowledge reports within 72 hours and provide a remediation timeline once reproduced.

## Security Architecture & Design Principles

1. **Bring Your Own Key (BYOK) Local Storage**:
   - Model provider API keys are configured locally by the user and passed directly to the local OpenCode / provider client.
   - KOKORA does not require a central cloud proxy for your model credentials.
   - Never commit `.env`, `providers.json`, `auth.json`, or `runtime.local.json` to version control.

2. **Project Workspace Boundary Enforcement**:
   - `packages/hub/access.mjs` (`projectFile`) rejects `..` path traversal, absolute escapes outside the active project root, symlink escapes, and access to sensitive files (`.git`, `.env`, `auth`, `credential`, `secret`, `provider`, `opencode.json`).
   - `apps/desktop/policy.cjs` prevents selecting a workspace overlapping the installation directory or drive root, and restricts renderer navigation to local loopback origins or HTTPS external URLs.

3. **Signed Toolkit & Update Verification**:
   - Toolkit catalogs (`packages/registry/review-catalog.mjs`) and release manifests (`apps/desktop/update-core.cjs`) use Ed25519 signature verification (`review-policy.json` and `update-policy.json` ship public keys only; signing keys are never stored in this repository).
   - Staged runtimes and built-in module archives are verified via SHA-256 checksums (`runtime-lock.json` and `godot/modules/catalog.json`).
