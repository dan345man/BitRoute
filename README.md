# Simulate Backend (LSSLSI v3 — Interactive Backend Builder Game)

An interactive 2D retro pixel-art **backend builder game & live simulator** where you design, wire, stress-test, and debug real backend pipelines—no coding required—powered by **isolated per-node SQLite WebAssembly (`sql.js`) databases**, **Express.js**, and **procedural 8-bit Web Audio SFX**.

---

## Landing Home Page, Simple Tutorial & Real SQLite Game Saves

- **Game Landing Home Page**: Choose between the **4-Step Simple Backend Tutorial**, **v1 Classic Lab**, **v2 Blank Builder**, **v3 Challenges**, or **Continue Latest Save** directly from the retro pixel-art title screen (or jump back anytime via the **Home** button).
- **Simple Backend Tutorial (4 Parts)**: Starts with just 4 clean computers (`Client App → API Gateway → Serverless Worker → SQLite Primary`) and an auto-checking 4-step walkthrough (*GET Read*, *POST Write*, *Inspect SQLite Primary*, *Add an Edge Cache*).
- **Game Saves Powered by SQLite Itself**: Every browser gets its own isolated **`ws_<id>.sqlite`** SQLite database using actual SQL (`game_saves` & `challenge_progress` tables), synced cleanly via Express (`/api/save-db` with SQLite magic-header verification, rate limiting, and disk LRU cap). Open **Saves** to inspect raw SQL tables, copy a **Shareable URL (`#bp=...`)**, import/export `.json` or `.sqlite` files, or press `?` for keyboard shortcuts!

## Three Modes

1. **v1 Lab (Editable Scenarios)** — Explore 5 classic backend scenarios (*Open Sandbox*, *Cold Start Storm*, *SQLite WAL & Edge Partition*, *Rate Limit & Cache Shield*, *Async Queue & Poison Pill*) with full freedom to add parts, cut wires, or rewire them live.
2. **v2 Blank Builder (Free-Build Sandbox)** — Start from an open pannable & zoomable canvas, drag any of **15 core backend parts** from the Toolbox, connect **explicit typed ports** (`GET`, `POST`, `JOB`, `BLOB`, `MISS`, `WAL`, `DLQ`, `OUT → IN`), and watch realistic crashes & fixes whenever pipelines misbehave.
3. **v3 Challenges (6 Playable Missions with SLA & Budget Grading)** — Build architectures from scratch to survive timed traffic waves and earn **1–3 Stars**:
   - **Lvl 1: Hello Backend** — Wire Client → Compute → SQLite Primary with 0 direct DB exposure.
   - **Lvl 2: Cache & Rate Shield** — Survive a read-heavy spike using Edge Cache under budget.
   - **Lvl 3: Split Reads & WAL Sync** — Route reads to Edge Replica, writes to Primary, and sync WAL frames with 0 `SQLITE_READONLY` crashes.
   - **Lvl 4: Lock Down Auth (401)** — Block 40% unauthenticated attacker traffic with 0 security breaches.
   - **Lvl 5: Tame Poison Pills** — Decouple jobs with a Message Queue and quarantine poison pills into a wired DLQ.
   - **Lvl 6: Production Chaos** — Survive mixed reads, writes, file uploads, poison pills, and auth attacks under budget!

---

## v3 Engineering Realism & Game Upgrades

- **True Return-Path Call Stack**: Responses walk hop-by-hop back up the exact pipeline (`SQLite → Compute → LB → Breaker → Cache → Gateway → Client`)—so **Circuit Breakers** trip on real downstream 5xx failures and **Edge Caches** only populate on paths they actually sit on.
- **Real SQLite Locking (`WAL` vs `DELETE` + `PRAGMA busy_timeout`)**: In `DELETE` (Rollback) mode, writes block both writes AND concurrent reads; setting `busy_timeout = 0ms` triggers immediate `500 SQLITE_BUSY` failures while `>0ms` queues waiting queries and adds real tail latency.
- **Per-Node Isolated SQLite WASM Databases**: Every `SQLite Primary` and `SQLite Edge Replica` placed on the canvas runs its own independent in-browser `sql.js` database instance with its own live Table Viewer & SQL Console.
- **Explicit Typed Output Ports & Curved Bézier Circuit Traces**: `GET / POST / JOB / BLOB` on Method Router, `MISS` on Edge Cache, `WAL` on SQLite Primary, `OUT / DLQ` on Message Queue.
- **Builder Ergonomics**: Pan & Zoom canvas (`Fit`, scroll wheel, background drag), `24px` Snap-to-Grid, **Undo / Redo (`Ctrl+Z` / `Ctrl+Y`)**, **`Delete` key** to remove selected nodes/wires, **`Space`** to pause/play, **Zen Mode**, and **Full Blueprint Save / Load** (persists all custom v2/v3 nodes, wires, and settings via Express `/api/layouts` + `localStorage`).
- **Live Telemetry & Game Juice**: Real **p50 / p95 / p99 tail latency HUD**, live **Est. Cloud Bill ($/mo)** breakdown popover, floating pixel popups (`6ms HIT!`, `201 WRITTEN`, `OOM CRASH!`, `401 BLOCKED!`), and toggleable procedural 8-bit Web Audio SFX.

---

## Running Locally & Deploying to Northflank

```bash
npm install
npm run dev      # Vite (:5173) + Express API (:3001)
# Production build:
npm run build
npm start        # Express serves dist/ + /api/* on :3001
```

Pre-configured for **Northflank** via multi-stage `Dockerfile`, `0.0.0.0` binding, `PORT` env support, `application/wasm` headers, graceful `SIGTERM`, and `/api/health`.
