# Simulate Backend (LSSLSI — Live Serverless SQLite Simulation)

An interactive 2D retro pixel-art website that shows **what actually happens inside a modern serverless backend**—complete with draggable computer sprites, animated network packets, clickable wires, plain-English explanations, and **two real SQLite databases running live in your browser (WebAssembly)**.

---

## What Does This Do? (In Simple Terms)

When you click a button on a website, a lot happens behind the scenes before data comes back. Instead of reading dry diagrams, this app puts all the core backend pieces on an open field as **pixel-art computers** so you can watch requests fly through them in real time, break things on purpose, tweak sliders, and immediately see what every change does.

### The Computer Sprites on the Field

| Computer Sprite | Simple Explanation | What You Can Play With |
| --- | --- | --- |
| **Client Browser** | Represents users sending requests (reads, writes, and background jobs). | Fire single reads/writes/jobs, trigger traffic bursts, adjust auto-traffic speed, or bridge through the real Express API. |
| **API Gateway** | The front door & bouncer. Uses a **Token Bucket** to block traffic spikes with HTTP `429 Too Many Requests`. | Change bucket size & refill speed to see requests get accepted vs rate-limited. |
| **Edge Cache** | Fast short-term memory. Answers repeated reads in ~6ms without touching compute or SQLite. | Watch live key TTL countdown bars, flush cache, bypass cache, or toggle write invalidation. |
| **Load Balancer** | Distributes traffic evenly across Serverless Workers and skips offline ones. | Switch between **Round-Robin** and **Least-Busy**, or scale out more workers. |
| **Serverless Workers (#1–#4)** | On-demand micro-computers that sleep at zero cost when idle, pay a **Cold Start** boot time when waking up, and stay **Warm** for fast follow-ups. | Force Cold, Pre-Warm, tune cold-start latency & scale-to-zero idle timeout, or spawn up to 4 workers. |
| **Async Message Queue** | Accepts slow background work immediately (`202 Queued`) and drains it safely to the database. | Inject a broken **Poison Pill** job, watch retries fail into the **Dead-Letter Queue (DLQ)**, then click **Fix & Replay**. |
| **SQLite Primary** *(Real WASM SQLite)* | The main writable SQLite database. Acquires write locks, records **WAL (Write-Ahead Log)** frames, and streams changes to replicas. | Toggle `WAL` vs `Rollback Journal`, run `PRAGMA wal_checkpoint`, inspect live tables, and execute real SQL queries. |
| **SQLite Edge Replica** *(Real WASM SQLite)* | A separate real SQLite database copy placed close to users for fast reads, kept in sync by WAL frames. | Toggle **Simulate Network Partition** to see real stale reads, then click **Heal Partition** and watch WAL frames catch up! |

---

## Built-In Interactive Scenarios

Switch scenarios from the top bar to watch core backend concepts play out automatically:

1. **Open Sandbox** — Free-play mode with all computers active; drag sprites, hover/click wires, and fire traffic freely.
2. **Cold Start Storm** — Puts all Serverless Workers to sleep, bypasses cache, and fires a burst so you can watch cold-start boot latency vs warm pooling.
3. **SQLite WAL & Edge Partition** — Cuts the WAL sync wire to the Edge Replica, writes real rows into SQLite Primary, and lets you compare stale replica rows before healing the partition.
4. **Rate Limit & Cache Shield** — Tightens the API Gateway Token Bucket to 5 tokens and fires 10 rapid reads so you can watch `429` drops alongside fast Edge Cache hits.
5. **Async Queue & Poison Pill** — Enqueues normal background jobs plus a corrupt job so you can watch retries fail into the DLQ and replay it after fixing.

---

## Built-In Learning Helpers

- **Every Sprite Explained**: Click any computer to read a plain-English explanation, everyday analogy, and real-world equivalents (Cloudflare Workers, Redis, AWS SQS, Turso/SQLite, etc.).
- **Every Wire Explained**: Hover or click any cable on the field (or check the **Connections** list inside any sprite) to see what flows across it and why.
- **Every Change Explained**: Every slider, toggle, and button includes a quick hint, and a live **"What Your Last Change Did"** banner explains the effect of every tweak you make.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite
- **In-Browser SQLite**: `sql.js` (WebAssembly SQLite running two independent live DBs: Primary + Edge Replica)
- **Backend**: Express.js (`server/index.ts`) providing `/api/health`, `/api/scenarios`, `/api/layouts` (saves custom sprite layouts), `/api/echo` (optional real HTTP bridge), and `/api/telemetry`

---

## Running Locally

```bash
# 1. Install dependencies (automatically copies sql-wasm.wasm into public/)
npm install

# 2. Start Vite frontend (:5173) + Express API (:3001) together
npm run dev

# 3. Or build and run the single production Express server (:3001)
npm run build
npm start
```

Open `http://localhost:5173` in dev mode (or `http://127.0.0.1:3001` in production mode).

---

## Deploying to Northflank

This repo is pre-configured for **Northflank** with a multi-stage `Dockerfile`, `0.0.0.0` binding, `PORT` env support, graceful `SIGTERM` shutdown, and a built-in `/api/health` endpoint:

1. In Northflank, click **Create New → Service → Combined Service** (Build + Deploy from Git).
2. Connect GitHub repository `dan345man/Simulate-Backend` (branch: `main`).
3. Under **Build Options**, choose **Dockerfile** (uses `/Dockerfile` automatically).
4. Under **Networking / Ports**, expose port **`3001`** (`HTTP`) with **Publicly expose this port** enabled.
5. *(Optional)* Under **Health Checks**, set an HTTP readiness/liveness probe to path **`/api/health`** on port **`3001`**.
6. Click **Create Service** — Express serves both the compiled React + SQLite WASM frontend and all `/api/*` endpoints from the same URL!
