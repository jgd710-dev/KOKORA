# Third-Party Software Notices

KOKORA integrates and interoperates with the following open-source projects and runtime components. All third-party software retains its respective copyrights and licenses.

## Core Platform & Bundled Runtime Dependencies (Locked in `runtime-lock.json`)

| Component | Version | License | Source / Notes |
|---|---|---|---|
| **Godot Engine** | 4.7.2 (`win64`) | MIT License | Godot Engine editor/runtime & export templates. Full upstream license and copyright notices are included in [docs/licenses/GODOT-LICENSE.txt](docs/licenses/GODOT-LICENSE.txt) and [docs/licenses/GODOT-COPYRIGHT.txt](docs/licenses/GODOT-COPYRIGHT.txt). |
| **Electron** | 44.7.0 | MIT License | Cross-platform desktop shell. See [docs/licenses/ELECTRON-LICENSE.txt](docs/licenses/ELECTRON-LICENSE.txt). |
| **Chromium** | Bundled with Electron 44.7.0 | BSD-3-Clause & Multiple OSS | Chromium third-party notices (`LICENSES.chromium.html`) ship with the Windows binary distribution. |
| **Infinite Canvas & Canvas Agent** | 0.6.0 (`dab19adc0847e32e39b7fc8ff90cb392561fb826`) | MIT License | Copyright (c) 2026 basketikun. Upstream license preserved at [apps/web/canvas-agent/LICENSE](apps/web/canvas-agent/LICENSE) and [docs/licenses/INFINITE-CANVAS-LICENSE.txt](docs/licenses/INFINITE-CANVAS-LICENSE.txt). |
| **OpenCode** (`opencode` & `@opencode-ai/plugin`) | 1.18.32 | MIT License | Agent execution runtime (`https://github.com/anomalyco/opencode`). |
| **Node.js** | 24.20.0 | MIT License | JavaScript runtime for the local Hub service and tooling. |
| **Python** | 3.12.10 | PSF License | Portable standard-library Python used by Windows process & preview helpers. |
| **Git for Windows** | 2.56.0.2 | GPL-2.0-only | Portable Git runtime distributed alongside Windows installers (`KOKORA-1.0.11-Sources-Git.zip` corresponding source archive available on `kokora-releases`). |

## Built-In Godot Modules (`godot/modules/`)

The 19 built-in Godot modules in `godot/modules/` (`foundation`, `expansion`, `mechanisms`) include per-module `LICENSE*.txt`, `NOTICE.txt`, and `SOURCE.json` attribution files inside each module directory.

## Frontend & Runtime Libraries

The compiled workbench frontend and agent bridge depend on standard open-source libraries including React, React DOM, React Router, Ant Design, Zustand, Vite, Zod, and Streamdown under their respective MIT / Apache-2.0 licenses.

## Corresponding Source Archives

For GPL/LGPL components redistributed in compiled Windows beta installers (such as Git for Windows and Chromium LGPL supplements), complete corresponding source archives and license bundles are published on the [kokora-releases](https://github.com/jgd710-dev/kokora-releases/releases/tag/v1.0.11-beta) repository.
