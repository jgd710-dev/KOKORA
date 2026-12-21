# KOKORA Architecture

This document describes KOKORA's four-layer local-first architecture, workspace path-isolation model, and Ed25519 signature verification pipeline for toolkit catalogs and desktop updates.

---

## Four-Layer Communication Architecture

KOKORA runs entirely on the user's machine across four isolated layers communicating over loopback HTTP/SSE (`127.0.0.1`), Electron IPC, and Godot runtime bridges:

```mermaid
flowchart TB
    subgraph L1["Layer 1: Electron Desktop Shell (apps/desktop)"]
        Main["main.cjs\nSingle-instance lock & lifecycle"]
        Policy["policy.cjs\nWorkspace & navigation guards"]
        Updater["update-core.cjs\nEd25519 manifest & SHA-256 check"]
        LiveCtrl["live-preview/controller.cjs\nTour & playtest window control"]
        StaticSrv["static-server.mjs\nLoopback UI server + CSP"]
    end

    subgraph L2["Layer 2: Infinite Canvas Frontend (apps/web)"]
        HubUI["src/hub/*.jsx\nLibrary, Modules, Planner & Settings UI"]
        CanvasCtx["src/canvas-context/\nCanonical canvas sync & bootstrap"]
        Prebuilt["prebuilt/\nBundled Infinite Canvas host"]
        CanvasAgent["canvas-agent/\nMIT bridge (0.6.0)"]
    end

    subgraph L3["Layer 3: Local Hub Service (packages/hub & siblings)"]
        HubSrv["hub/server.mjs\nOrigin-checked loopback HTTP API"]
        Access["hub/access.mjs\nProject boundary & secret guards"]
        WorkQ["hub/project-work.mjs\nCancellable index & asset tasks"]
        Registry["packages/registry/\nEd25519 catalog & manifest validator"]
        Settings["packages/settings/\nBYOK provider & ownership checks"]
        Diag["packages/diagnostics/trace.cjs\nAllow-listed AsyncLocalStorage trace"]
    end

    subgraph L4["Layer 4: OpenCode Executor & Godot 4.7.2 Layer"]
        OCClient["packages/executor-opencode/\nclient.mjs & stream-projection.mjs"]
        PermGuard["opencode/permission-guard.mjs\nTool & scope enforcement"]
        OCProc["opencode.exe (1.18.32)\nLocal HTTP/SSE agent runtime"]
        Godot["Godot 4.7.2 Runtime\nEditor, live preview & Win64 export"]
        Modules["godot/modules/ & godot/skills/\n19 built-in modules & SKILL.md specs"]
    end

    Main -->|"spawns & verifies PID/ledger"| StaticSrv
    Main -->|"IPC (contextIsolation + sandbox)"| HubUI
    Policy -->|"guards folder & URL origins"| Main
    Updater -->|"verifies update-policy.json"| Main
    LiveCtrl -->|"x-kokora-live-token POST"| HubSrv

    StaticSrv -->|"serves HTML/JS/CSS & proxies /desktop-api/*"| HubUI
    Prebuilt --> HubUI
    HubUI --> CanvasCtx
    CanvasCtx -->|"loopback HTTP (agentPort)"| CanvasAgent
    HubUI -->|"HTTP/SSE (apiPort)"| HubSrv

    HubSrv --> Access
    HubSrv --> WorkQ
    HubSrv --> Registry
    HubSrv --> Settings
    HubSrv --> Diag
    HubSrv -->|"dispatches scoped tasks"| OCClient

    OCClient --> PermGuard
    OCClient -->|"prompt_async / /event SSE (executorPort)"| OCProc
    OCClient -->|"reads modules & skills"| Modules
    HubSrv -->|"scene edit, capture & export"| Godot
    LiveCtrl <-->|"preview bridge"| Godot
```

### Layer Responsibilities

| Layer | Directory | Primary Role |
|---|---|---|
| **Desktop Shell** | `apps/desktop/` | Manages single-instance locking, process-ownership ledgers, graceful drain-on-exit, sandboxed Electron IPC, loopback static serving with strict CSP headers, live-preview window management, and signed update verification. |
| **Infinite Canvas Frontend** | `apps/web/` | Provides the visual infinite-canvas workspace, asset library with 8-direction animation preview, built-in module browser, AI planner dialog, and the MIT-licensed `canvas-agent` (`0.6.0`) host bridge. |
| **Local Hub Service** | `packages/hub/`, `packages/settings/`, `packages/diagnostics/`, `packages/registry/` | Serves the origin-checked local HTTP API, manages project bindings, enforces workspace path isolation, validates BYOK model settings, verifies toolkit manifests and Ed25519 signatures, and records redacted numeric/identity traces. |
| **OpenCode Executor & Godot Layer** | `packages/executor-opencode/`, `godot/` | Runs single-submission OpenCode sessions (`1.18.32`) with coalesced streaming reply projection (`stream-projection.mjs`), enforces tool-level permissions, and connects to Godot `4.7.2` with 19 modular building blocks (`foundation`, `expansion`, `mechanisms`) and `SKILL.md` planning guides. |

### Default Local Port Allocation

Port slots are computed deterministically by `packages/hub/project/ports.mjs`:

| Service | Base Port | Desktop Offset (`KOKORA_DESKTOP_PORT_OFFSET`, default `1200`) |
|---|---:|---:|
| Frontend UI (`static-server.mjs`) | `19300` | `20500` |
| Hub API (`server.mjs`) | `19351` | `20551` |
| Canvas Agent (project slots `0..9`) | `19401 + index` | `20601 + index` |
| OpenCode Executor (project slots `0..9`) | `19411 + index` | `20611 + index` |
| Additional projects (`index >= 10`) | `19501 + (index - 10) * 2` (agent), `+1` (executor) | Same offset applied |

---

## Local Workspace Path Isolation & Security Model

KOKORA enforces defense-in-depth at both the Electron shell and Hub service boundaries so neither renderer pages nor AI tool calls can escape the active game project:

1. **Workspace & Navigation Guards (`apps/desktop/policy.cjs`)**:
   - `workspaceAllowed(folder, installRoot)` requires an absolute path that neither contains nor sits inside the application installation directory, and rejects drive roots (e.g., `C:\`).
   - `localNavigation(url, ports)` restricts in-app navigation to `http://127.0.0.1` on the allowed UI/API ports under `/hub/` or `/desktop-api/hub/open`.
   - `externalNavigation(url)` restricts external links opened in the system browser strictly to `https:`.
   - Browser windows run with `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true`.

2. **Project File Boundary Enforcement (`packages/hub/access.mjs`)**:
   - `projectFile(root, value)` resolves both the project root and target path via `fs.realpathSync` and rejects:
     - Any `..` path traversal segment.
     - Any resolved path outside the active project root (`HUB_OUTSIDE_PROJECT_DENIED`).
     - Any symlink whose nearest existing ancestor resolves outside the project root (`HUB_LINK_ESCAPE_DENIED`).
     - Access to sensitive filenames/directories matching `.git`, `.env`, `auth`, `credential`, `secret`, `provider`, or `opencode.json` (`HUB_PRIVATE_FILE_DENIED`).
   - `engineAccess(action, context)` blocks engine operations unless Godot `4.7.2` is available and compatible.
   - `assertProjectIdentity(actual, expected)` verifies `projectId`, `rootPath`, `canvasId`, `executorSessionId`, and `status === 'ACTIVE'` before executing scoped operations.

3. **Package Path Validation (`packages/registry/tools/validate-manifest.mjs`)**:
   - `safePackagePath()` rejects absolute paths, backslashes, control characters, traversal segments (`.`, `..`), trailing dots/spaces, and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`).

4. **Redacted Diagnostics & BYOK Credentials**:
   - `packages/diagnostics/trace.cjs` logs only allow-listed numeric and identity fields (`traceId`, `stage`, `durationMs`, `code`, etc.) via `AsyncLocalStorage`, never payloads, URL query strings, or secrets.
   - Model API keys follow a **Bring Your Own Key (BYOK)** model configured locally; the repository contains zero API keys or signing private keys.

---

## Ed25519 Registry & Update Signature Verification

Both the toolkit review catalog (`packages/registry/review-catalog.mjs`) and the desktop auto-updater (`apps/desktop/update-core.cjs`) use **public-key-only Ed25519 verification**. Only SPKI public keys are shipped in this repository (`packages/registry/review-policy.json` and `apps/desktop/update-policy.json`).

```mermaid
sequenceDiagram
    participant Client as KOKORA Client (Hub / Desktop)
    participant Policy as review-policy.json<br/>(Ed25519 Public Key Only)
    participant Remote as HTTPS Catalog Endpoint<br/>(kokorahub.com/updates/toolkits.json)
    participant Cache as Local Verified Cache

    Client->>Policy: Load Ed25519 SPKI public key & HTTPS URL
    Client->>Remote: GET (redirect: error, timeout: 8s, max 2 MiB)
    Remote-->>Client: Signed JSON catalog + base64 signature
    Client->>Client: Validate schemaVersion, fields & unique toolkitId@version
    Client->>Client: Validate starter paths (no traversal / backslashes)
    Client->>Client: Canonicalize payload ("KOKORA_TOOLKIT_REVIEW_V1\\n" + sorted JSON)
    Client->>Client: crypto.verify(null, payload, publicKey, signature)
    alt Invalid signature or malformed schema
        Client-->>Client: Throw CATALOG_SIGNATURE_INVALID / reject update
    else Valid signature
        Client->>Cache: Check revision >= current.revision (anti-rollback)
        Client->>Cache: Confirm no previously revoked entry was removed
        Client->>Cache: Atomic write (temp file + rename)
        Cache-->>Client: lookup() returns approved / revoked / incompatible
    end
```

### Verification Guarantees

- **Canonical Signed Payload**: `signingPayload(document)` strips the `signature` field, serializes plain JSON with sorted object keys, and prefixes `KOKORA_TOOLKIT_REVIEW_V1\n`.
- **Tamper Rejection**: Any modification to `zipSha256`, `reviewStatus`, `minimumClientVersion`, `revision`, or any other field invalidates the Ed25519 signature.
- **Anti-Rollback**: `createReviewCatalog` rejects any catalog whose `revision` is lower than the cached revision, or whose payload conflicts at the same revision (`CATALOG_ROLLBACK_OR_CONFLICT`).
- **Sticky Revocations**: Once an entry is marked `revoked`, later revisions cannot silently drop that entry (`CATALOG_REVOCATION_REMOVED`).
- **Runtime Binary Pins**: Local binaries in `vendor/locked/` are verified independently via SHA-256 checksums declared in `runtime-lock.json` (`node scripts/fetch-runtime.mjs --check`).

---

## Related Documentation

- [Getting Started Guide (Windows & Offline Tests)](GETTING_STARTED.md)
- [Security Policy](../SECURITY.md)
- [Third-Party Software Notices](../THIRD_PARTY_NOTICES.md)
- [Skills Index](../godot/skills/README.md)
