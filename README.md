# BitRoute — Interactive Backend Builder & Live Simulator

An interactive 2D **backend builder game & live simulator** where you design, wire, stress-test, and debug real backend pipelines—no coding required—powered by **isolated per-node SQLite WebAssembly (`sql.js`) databases**, **Express.js**, and **procedural 8-bit Web Audio SFX**.

---

## Modes & Features

- **Landing Home Page & 4-Step Guided Tutorial**: Start with 4 clean computers (`User Device → Traffic Gate → Cloud Worker → Main Database`) and an auto-checking 4-step walkthrough (*Send a Read*, *Send a Save*, *Inspect Main Database*, *Add Fast Memory*).
- **Lab (Editable Ready-Made Demos)**: Explore 5 live backend scenarios (*Full Backend Demo*, *Waking Sleeping Workers*, *Database Copy & Outage*, *Traffic Spike & Fast Memory*, *Background Queue & Broken Job*) with full freedom to add parts, cut wires, or rewire live.
- **Builder (Free-Build Sandbox)**: Start on an open pannable & zoomable canvas, drag any of **15 backend parts** (`User Device`, `Auto Timer`, `Traffic Gate`, `Login Check`, `Fast Memory`, `Traffic Sorter`, `Traffic Splitter`, `Safety Switch`, `Cloud Worker`, `Always-On PC`, `Task Queue`, `Failed Jobs Bin`, `Main Database`, `Read-Only Copy`, `File Storage`), connect explicit typed ports (`READ`, `SAVE`, `JOB`, `FILE`, `MISS`, `SYNC`, `FAIL`), and watch realistic crashes & fixes whenever pipelines misbehave.
- **Challenges (6 Playable Missions with SLA & Budget Grading)**: Survive timed traffic waves and earn **1–3 Stars**:
  1. **Hello Backend** — Wire User Device → Worker → Main Database with real DB queries and 0 direct DB exposure.
  2. **Speed & Traffic Shield** — Survive a read-heavy spike with Fast Memory backed by a real database under budget.
  3. **Split Reads & Sync Copy** — Route reads to Read-Only Copy, saves to Main Database, and sync updates with 0 read-only crashes.
  4. **Block Intruders (401)** — Stop 40% unauthenticated traffic with Login Check while serving legit database queries.
  5. **Catch Broken Jobs** — Decouple background work with Task Queue and quarantine broken jobs into Failed Jobs Bin.
  6. **Full Production Chaos** — Survive mixed reads, saves, file uploads, broken jobs, and intruder attacks under budget.
- **Real SQLite Game Saves & Shareable Links**: Every browser gets its own cryptographically isolated **`ws_<id>.sqlite`** database (`game_saves` & `challenge_progress` tables), synced via Express (`/api/save-db`), with **Shareable `#bp=...` URLs**, JSON/`.sqlite` import/export, and a live read-only SQL table inspector.

---

## Engineering Realism & Multi-Platform UX

- **True Return-Path Call Stack**: Responses travel hop-by-hop back up the exact call stack so **Safety Switches (Circuit Breakers)** trip on real downstream 5xx failures and **Fast Memory (Caches)** populate only on paths they sit on.
- **Real SQLite Locking (`WAL` vs `DELETE` + `PRAGMA busy_timeout`)**: Rollback mode blocks concurrent reads during writes; `busy_timeout = 0ms` triggers immediate `500 SQLITE_BUSY` failures while `> 0ms` queues waiting queries.
- **Per-Node Isolated SQLite WASM Databases**: Every `Main Database` and `Read-Only Copy` runs its own independent in-browser `sql.js` instance with a live Table Viewer & SQL Console.
- **Multi-Platform Responsive Scaling**: Built with CSS Container Queries (`@container`), fluid `clamp()` sidebars, progressive **More Controls (`⋯`)** disclosure, and a live `ResizeObserver` camera that auto-refits the graph cleanly from `360px` phones and `768px` tablets up to ultrawide desktops with zero overlap or clipping.
- **Builder Ergonomics**: Pan & Zoom (`Fit`, scroll wheel, drag), `24px` Snap-to-Grid, **Undo / Redo (`Ctrl+Z` / `Ctrl+Y`)**, `Delete` key, `Space` pause/play, Zen Mode, `?` Shortcuts, p50/p95/p99 latency HUD, and live Cloud Cost Meter (`$/mo`).

---

## Security, Exploit & QA Hardening Audit

BitRoute underwent a full **Game Dev + QA Tester + Pen-Tester** audit to close gameplay exploits, security vulnerabilities, simulation bugs, and UI inconsistencies:

### Security & Pen-Test Hardening
- **Strict Blueprint Sanitizer (`src/utils/blueprintShare.ts`)**: All untrusted `#bp=` share URLs, imported JSON files, and loaded SQLite slots pass through `sanitizeBlueprint()`, capping size (`≤ 60` parts, `≤ 120` wires, `≤ 36KB` hash), allowlisting valid `NodeKind`/`PortName` values, stripping `__proto__`/`constructor`/`prototype` keys, clamping finite coordinates, and **recomputing canonical monthly costs** so tampered links cannot crash the renderer or inject negative cloud bills.
- **Read-Only Save SQL Inspector & Parameterized Queries (`src/engine/saveDb.ts`)**: Enforced a strict single-statement read-only SQL guard (`SELECT` / read-only `PRAGMA` only) blocking `UPDATE`/`DELETE`/`DROP`/multi-statement `;` injection in the Save DB SQL tab, parameterized `loadSlotBlueprint`/`deleteSlot`, escaped SQL literals in internal checkpoint/timer queries, and upgraded workspace tokens to 128-bit CSPRNG (`crypto.getRandomValues`).
- **Express API Hardening (`server/index.ts`)**: Added a WASM-safe `Content-Security-Policy` header, tightened CORS (blocking untrusted third-party origins), bounded the in-memory sliding-window rate limiter (`≤ 10,000` keys), enforced strict workspace ID validation (rejecting path-traversal headers with `400`), scoped `/api/telemetry` per workspace to prevent cross-tenant leakage, and capped `/api/layouts` node/link counts and `.sqlite` binary uploads (`4MB` + `SQLite format 3\0` magic-header check).

### Gameplay Anti-Cheat & Exploit Fixes
- **Closed Compute-Only Challenge Cheese**: Challenges 1, 2, 4, and 6 now verify real database operations (`sqlReads + sqlWrites`, `sqlWrites`, and `blobsStored`) so wiring `User Device → Cloud Worker` without a database or file storage can no longer pass waves.
- **Closed Peak-Budget & Wave-Manipulation Cheeses**: Challenge grading now tracks `peakWaveCostUsd` across the entire wave (preventing deleting/disabling expensive parts right before the timer ends), locks `Auto Traffic` / `Read Split` / `Intruder %` sliders and manual `Burst`/`Quick-Fire` triggers while a wave is active, blocks deleting the last `User Device` mid-wave, and ignores manual SQL console writes for Challenge replication goals.
- **Closed Broadcast Multiplication & Read-Replica Auth Bypasses**: `Traffic Sorter` Fan-Out mode caps fan-out and deduplicates `okResponses` on cloned branches; `Main Database` and `Read-Only Copy` both enforce `DIRECT_DB_EXPOSURE` and `UNAUTHORIZED_ACCESS` checks on unauthenticated reads as well as writes.

### Bug & Consistency Fixes
- **Accurate Per-Request Cloud Worker Concurrency**: Replaced single shared `execRemainingMs` countdown with per-request execution timers (`serverlessActiveTimers`) and enforced `maxConcurrency` when draining cold-boot queues.
- **Circuit Breaker `HALF-OPEN` Recovery**: Downstream `5xx` errors during a `HALF-OPEN` probe now immediately re-open the Safety Switch for a full cooldown.
- **Sticky Tutorial Step 3 & Clean Undo/Redo**: Latched Tutorial Step 3 (*Click Main Database*) so adding Fast Memory for Step 4 no longer unchecks Step 3; `Undo`/`Redo` now cleanly resets transient queues/timers and ensures restored SQLite nodes are initialized; `SaveManagerModal` resets file inputs for repeat imports, caps slot names to 48 chars, and displays simplified mode names (`Lab`, `Builder`, `Challenges`).

---

## Running Locally & Deploying to Northflank

```bash
npm install
npm run dev      # Vite (:5173) + Express API (:3001)
# Production build:
npm run build
npm start        # Express serves dist/ + /api/* on :3001
```

Pre-configured for **Northflank** via multi-stage `Dockerfile`, `0.0.0.0` binding, `PORT` env support, `application/wasm` headers, CSP + security headers, graceful `SIGTERM`, and `/api/health`.
