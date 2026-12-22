# Simulate Backend (LSSLSI — Backend Builder & Live Serverless SQLite Simulator)

An interactive 2D retro pixel-art **backend builder sandbox & simulator** that lets you build, wire, break, and understand real backend pipelines—no coding required—powered by **two real SQLite databases running live in your browser (WebAssembly)** and an **Express.js** backend.

---

## Two Ways to Play

1. **v1 Scenarios (Editable Full-Stack Lab)** — Explore 5 guided backend scenarios (*Open Sandbox*, *Cold Start Storm*, *SQLite WAL & Edge Partition*, *Rate Limit & Cache Shield*, *Async Queue & Poison Pill*) with full freedom to **add new parts, cut wires, or rewire them live**.
2. **v2 Blank Builder (Free-Build Sandbox)** — Start from a blank field, drag any of the **15 core backend building blocks** from the left **Backend Parts Toolbox**, connect **OUT → IN** ports manually, fire real traffic, monitor your **Est. Cloud Bill ($/mo)**, and see realistic crashes & fixes whenever incompatible parts are chained together!

---

## All 15 Drag-and-Drop Backend Parts

| Category | Parts | Key Tunable Knobs |
| --- | --- | --- |
| **Traffic & Triggers** | **Client Traffic**, **Cron Scheduler** | Auto RPS, Read/Write split, Unauthenticated attack %, Cron interval |
| **Edge & Security** | **API Gateway**, **Auth / JWT Verifier**, **Edge Cache** | Token bucket limit & refill rate, Strict JWT toggle (`401`), TTL & write invalidation |
| **Routing & Resilience** | **Method / Path Router**, **Load Balancer**, **Circuit Breaker** | Smart Split vs Fan-Out, Round-Robin vs Least-Busy, Failure threshold & cooldown |
| **Compute** | **Serverless Worker**, **Always-On Server** | Cold Start ms & idle sleep (`$0` idle) vs Fixed `$28–$112/mo` 0ms boot & OOM CPU cap |
| **Async & Messaging** | **Message Queue**, **Dead-Letter Queue (DLQ)** | Max buffer capacity, Drain speed, Poison Pill injection, Fix & Replay |
| **Databases & Storage** | **SQLite Primary** *(WASM)*, **SQLite Edge Replica** *(WASM)*, **Object / Blob Store** | `WAL` vs `Rollback`, `PRAGMA wal_checkpoint`, Network Partition toggle, real SQL Console |

---

## Real-World Crash & Bad-Wiring Physics

You can wire **anything to anything**—and the simulator runs realistic failure diagnostics when a pipeline breaks:
- **POST Write → SQLite Read Replica**: Triggers **`SQLITE_READONLY` Crash** (`500 READONLY`).
- **Client → SQLite Primary directly**: Flags **`DIRECT_DB_EXPOSURE`** Security Breach + write-lock contention.
- **Unauthenticated POST without Auth/JWT**: Flags **`UNAUTHORIZED_ACCESS`** Security Breach.
- **Circular wiring** (`A → B → A`): Triggers **`508 LOOP_DETECTED`** storm protection.
- **Sync GET Read → Message Queue**: Triggers **`PROTOCOL_MISMATCH`** (`504 NO SYNC`).
- **Message Queue with no downstream consumer**: Hits 100% buffer → **`QUEUE_OVERFLOW`** crash (`503 Q FULL`).
- **Always-On Server overloaded**: Hits 100% CPU → **`SERVER_OOM`** crash + 4.2s reboot.
- **Read Replica with no WAL Sync wire**: Flags **`UNSYNCED_REPLICA`** permanent stale data warning.
- **File Upload → SQLite** or **SQL → Blob Storage**: Flags **`PROTOCOL_MISMATCH`**.

Clicking the red **Backend Problems** badge opens plain-English root-cause diagnosis & fix instructions for every crash.

---

## Live Cloud Cost Meter

Click the **$XX.XX/mo** pill in the top bar to see a live breakdown of **Fixed Monthly Base** vs **Live Usage Cost**—letting you compare `$0`-idle Serverless workers against `$28–$112/mo` Always-On Servers, Edge Caches, Load Balancers, and Replicas.

---

## Running Locally

```bash
npm install
npm run dev      # Vite frontend (:5173) + Express API (:3001)
# or production single-server build:
npm run build
npm start        # Express serves dist/ + /api/* on :3001
```

## Deploying to Northflank

Pre-configured with a multi-stage `Dockerfile`, `0.0.0.0` binding, `PORT` env support, graceful `SIGTERM` shutdown, and `/api/health`:
1. **Create New → Service → Combined Service** from `dan345man/Simulate-Backend` (`main`).
2. **Build Options**: **Dockerfile** (`/Dockerfile`).
3. **Ports**: Expose port **`3001`** (`HTTP`, public).
4. **Health Check** *(optional)*: HTTP **`/api/health`** on port **`3001`**.
