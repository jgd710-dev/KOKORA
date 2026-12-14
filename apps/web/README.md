# KOKORA Web Workbench (`apps/web`)

This directory contains KOKORA's frontend UI and Infinite Canvas integration:

- `src/hub/` — KOKORA React (`.jsx`) and stylesheet (`.css`) sources for the workbench views (Home, Asset Library, Game Modules, Workflows, Live Preview, AI Status, Planner Window, Onboarding, Settings, Feedback).
- `src/canvas-context/` — Bootstrap, canonical canvas storage synchronization, and Vite configuration integrating the Infinite Canvas host.
- `src/ui/` & `src/ui-web/` — Creator workspace models, task error formatters, and UI helpers.
- `design/` — Design specification (`DESIGN.md`), token references (`design-resources.json`), and bundled web fonts/assets.
- `canvas-agent/` — Compiled Infinite Canvas Agent bridge (`0.6.0`, MIT License — `Copyright (c) 2026 basketikun`).
- `prebuilt/` — Prebuilt production web bundle extracted from `KOKORA v1.2.2-beta` (`index.html` + bundled Vite assets, with personal contact details scrubbed), served directly by `apps/desktop/static-server.mjs` when running standalone without rebuilding the upstream Infinite Canvas host.
