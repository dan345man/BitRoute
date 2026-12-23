import type { NodeKind, SimLink } from '../types/simulation';

export interface SpriteGuide {
  name: string;
  shortDesc: string;
  category: 'traffic' | 'edge' | 'routing' | 'compute' | 'async' | 'data';
  summary: string;
  analogy: string;
  realWorldExamples: string;
  baseCostNote: string;
}

export interface ScenarioGuide {
  id: string;
  title: string;
  whatItDemonstrates: string;
  whatChangesAutomatically: string;
  whatToWatch: string[];
}

export interface ConnectionGuide {
  title: string;
  plainEnglish: string;
  packetTypes: string;
}

export const CATEGORY_LABELS: Record<SpriteGuide['category'], string> = {
  traffic: 'Traffic & Triggers',
  edge: 'Edge & Security',
  routing: 'Routing & Resilience',
  compute: 'Compute',
  async: 'Async & Queues',
  data: 'Databases & Storage',
};

export const SPRITE_GUIDES: Record<NodeKind, SpriteGuide> = {
  client: {
    name: 'Client Traffic',
    shortDesc: 'Sends GET/POST/Jobs & bursts',
    category: 'traffic',
    summary:
      'Represents users, browsers, or mobile apps sending HTTP requests (reads, writes, file uploads, and background jobs) into your backend.',
    analogy: 'Like customers walking up to a restaurant counter and placing orders.',
    realWorldExamples: 'Browser fetch(), Mobile App, curl',
    baseCostNote: '$0/mo (external users)',
  },
  cron: {
    name: 'Cron Scheduler',
    shortDesc: 'Fires timed background jobs',
    category: 'traffic',
    summary:
      'Automatically triggers a scheduled request every few seconds—used for cleanups, billing runs, email digests, or periodic syncs.',
    analogy: 'Like an alarm clock that automatically starts a chore on schedule.',
    realWorldExamples: 'Vercel Cron, GitHub Actions, AWS EventBridge',
    baseCostNote: '$1/mo + per trigger',
  },
  gateway: {
    name: 'API Gateway',
    shortDesc: 'Token Bucket rate limiter',
    category: 'edge',
    summary:
      'The front door of your backend. Uses a Token Bucket rate limiter to block sudden traffic spikes with HTTP 429 before they overload downstream servers.',
    analogy: 'Like a bouncer checking tickets at the door so a sudden crowd cannot crash the kitchen.',
    realWorldExamples: 'Cloudflare Gateway, AWS API Gateway, Kong, NGINX',
    baseCostNote: '$4/mo + per 1M req',
  },
  auth: {
    name: 'Auth / JWT Verifier',
    shortDesc: 'Blocks unauthenticated 401s',
    category: 'edge',
    summary:
      'Inspects JWT auth tokens on every request. Rejects missing or expired tokens immediately with HTTP 401 so hackers cannot write to your database.',
    analogy: 'Like checking ID badges before letting anyone into the back office.',
    realWorldExamples: 'Clerk, Auth0, Supabase Auth, JWT Middleware',
    baseCostNote: '$5/mo + per verify',
  },
  cache: {
    name: 'Edge Cache',
    shortDesc: 'Fast KV memory with TTL',
    category: 'edge',
    summary:
      'Stores recent read responses in ultra-fast memory for a limited time (TTL). Cache Hits reply immediately (~6ms) without waking compute or hitting SQLite.',
    analogy: 'Like keeping the most popular snacks right on the counter instead of walking to the warehouse.',
    realWorldExamples: 'Redis, Upstash, Cloudflare KV, Fastly CDN',
    baseCostNote: '$12/mo fixed + lookups',
  },
  router: {
    name: 'Method / Path Router',
    shortDesc: 'Splits GET, POST & Jobs',
    category: 'routing',
    summary:
      'Inspects each request type and routes GET reads, POST writes, Async jobs, and Blob uploads down different wired paths automatically.',
    analogy: 'Like a mailroom sorter sending letters, packages, and urgent memos down separate chutes.',
    realWorldExamples: 'Express Router, Cloudflare Workers Router, Envoy',
    baseCostNote: '$2/mo + routing',
  },
  loadbalancer: {
    name: 'Load Balancer',
    shortDesc: 'Balances across workers',
    category: 'routing',
    summary:
      'Spreads incoming traffic evenly across multiple wired Compute nodes (Round-Robin or Least-Busy) and automatically skips offline or crashed machines.',
    analogy: 'Like a host seating guests evenly across open tables.',
    realWorldExamples: 'AWS ALB, Cloudflare Load Balancer, HAProxy',
    baseCostNote: '$8/mo fixed',
  },
  breaker: {
    name: 'Circuit Breaker',
    shortDesc: 'Trips OPEN on failures',
    category: 'routing',
    summary:
      'Monitors downstream errors and retries transient glitches. If a downstream server crashes repeatedly, it trips OPEN to fail fast and give the server time to recover.',
    analogy: 'Like a home electrical breaker that flips off before overloaded wires catch fire.',
    realWorldExamples: 'Envoy Circuit Breaking, Resilience4j, Polly',
    baseCostNote: '$2/mo',
  },
  serverless: {
    name: 'Serverless Worker',
    shortDesc: '$0 idle · Cold Start boot',
    category: 'compute',
    summary:
      'Stateless micro-computer that runs backend code on demand. Sleeps at $0/mo when idle, pays a brief Cold Start boot delay when waking, then stays Warm.',
    analogy: 'Like a pop-up stall that packs away when quiet and takes a moment to heat the grill.',
    realWorldExamples: 'Cloudflare Workers, AWS Lambda, Vercel Functions',
    baseCostNote: '$0/mo idle · pay-per-call',
  },
  server: {
    name: 'Always-On Server',
    shortDesc: '0ms boot · Fixed cost · Can OOM',
    category: 'compute',
    summary:
      'A dedicated container/VM running 24/7. Zero cold starts and higher concurrency, but costs a fixed monthly fee even when idle—and OOM-crashes if overloaded past 100% CPU!',
    analogy: 'Like a full-time kitchen always open—instant service, fixed rent, but gets overwhelmed if too many orders hit at once.',
    realWorldExamples: 'Northflank Container, Fly.io VM, EC2, Express Node',
    baseCostNote: '$28/mo fixed (always on)',
  },
  queue: {
    name: 'Message Queue',
    shortDesc: 'FIFO buffer + retries',
    category: 'async',
    summary:
      'Buffers background jobs, immediately replies "202 Queued", drains work steadily to downstream consumers, and forwards poison pills to a wired DLQ. Overflows if nothing drains it!',
    analogy: 'Like a ticket rail in a kitchen so the cashier can keep taking orders while cooks work steadily.',
    realWorldExamples: 'Amazon SQS, Cloudflare Queues, RabbitMQ, BullMQ',
    baseCostNote: '$4/mo + per message',
  },
  dlq: {
    name: 'Dead-Letter Queue',
    shortDesc: 'Quarantines poison pills',
    category: 'async',
    summary:
      'A dedicated holding queue for failed "poison pill" jobs that exceeded max retries, letting you inspect, fix, and replay them safely without blocking healthy traffic.',
    analogy: 'Like a "problem packages" bin at the post office so one unreadable address does not halt the whole conveyor.',
    realWorldExamples: 'SQS DLQ, Kafka Dead-Letter Topic, BullMQ Failed Set',
    baseCostNote: '$2/mo',
  },
  sqlite_primary: {
    name: 'SQLite Primary',
    shortDesc: 'Real WASM DB · WAL writes',
    category: 'data',
    summary:
      'Your real in-browser SQLite WebAssembly source-of-truth database. Executes real SQL, acquires write locks, appends Write-Ahead Log (WAL) frames, and streams WAL syncs to wired replicas.',
    analogy: 'Like the master ledger book where every sale must be written first before copies go out.',
    realWorldExamples: 'Turso / libSQL Primary, LiteFS Primary, Cloudflare D1',
    baseCostNote: '$15/mo + writes',
  },
  sqlite_replica: {
    name: 'SQLite Edge Replica',
    shortDesc: 'Real WASM DB · Read-Only',
    category: 'data',
    summary:
      'A separate real SQLite WASM read-only copy placed at the edge. Fast for SELECT reads—but crashes with SQLITE_READONLY if you wire POST writes into it, and goes stale without a WAL Sync wire!',
    analogy: 'Like a local branch copy of a catalog: fast to read, cannot be edited directly.',
    realWorldExamples: 'Turso Embedded Replicas, LiteFS Edge, Read Replicas',
    baseCostNote: '$9/mo per edge node',
  },
  blob: {
    name: 'Object / Blob Store',
    shortDesc: 'Stores heavy media files',
    category: 'data',
    summary:
      'Cheap, durable storage for large files (images, PDFs, videos). Handles file uploads without bloating SQLite—but rejects raw SQL queries.',
    analogy: 'Like a warehouse for bulky boxes so your office filing cabinet stays clean.',
    realWorldExamples: 'Cloudflare R2, Amazon S3, Vercel Blob',
    baseCostNote: '$3/mo + GB stored',
  },
};

export const SCENARIO_GUIDES: Record<string, ScenarioGuide> = {
  tutorial_simple: {
    id: 'tutorial_simple',
    title: 'Simple Backend Tutorial (4 Parts)',
    whatItDemonstrates:
      'A clean, uncluttered 4-piece backend so you can clearly see how a real request travels from User → Gateway → Compute → SQLite and back!',
    whatChangesAutomatically:
      'Places just 4 computers in a straight line: Client App → API Gateway → Serverless Worker → SQLite Primary.',
    whatToWatch: [
      'Complete the 4 interactive Tutorial Steps at the top of the canvas to learn reads, writes, real SQL, and caching!',
      'Once done, try dragging a new part from the Toolbox or jump into v2 Builder / v3 Challenges.',
    ],
  },
  sandbox: {
    id: 'sandbox',
    title: 'v1 Classic Lab (Editable)',
    whatItDemonstrates:
      'The complete pre-wired serverless backend. You can still drag new parts from the toolbox, cut wires, or rewire anything to experiment!',
    whatChangesAutomatically:
      'Loads all 9 classic backend computers wired end-to-end with healthy defaults.',
    whatToWatch: [
      'Try cutting a wire (click a wire → Cut) or dragging an Auth/JWT node into the pipeline!',
      'Fire POST Write to watch real SQLite rows insert & WAL frames replicate to Edge Replica.',
    ],
  },
  blank_builder: {
    id: 'blank_builder',
    title: 'v2 Blank Canvas Builder',
    whatItDemonstrates:
      'Build a backend completely from scratch! Drag parts from the left Toolbox, connect OUT → IN ports, hit Fire/Burst, and see what works or crashes.',
    whatChangesAutomatically:
      'Clears the canvas to a single Client Traffic node (or add your own) so you design every single hop yourself.',
    whatToWatch: [
      'Try a bad wiring first! Wire Client directly → SQLite Primary (or POST → Replica) to see real backend crash diagnostics.',
      'Then build a clean pipeline: Client → Gateway → Auth → Router → Compute → SQLite Primary + Replica!',
    ],
  },
  cold_start_storm: {
    id: 'cold_start_storm',
    title: 'Cold Start Storm',
    whatItDemonstrates:
      'Serverless functions scaled to zero (SLEEPING): compare their $0 idle cost + boot penalty against adding an Always-On Server ($28/mo, 0ms boot).',
    whatChangesAutomatically:
      'Forces all Serverless Workers to SLEEPING, bypasses Edge Cache, and fires a 6-request burst.',
    whatToWatch: [
      'Watch FN WORKER #1 & #2 boot (COLD BOOT amber bar) then handle follow-up calls fast.',
      'Drag an Always-On Server from the Toolbox & wire it to Load Balancer to see instant 0ms response vs higher cloud cost!',
    ],
  },
  sqlite_wal_sync: {
    id: 'sqlite_wal_sync',
    title: 'SQLite WAL & Edge Partition',
    whatItDemonstrates:
      'Eventual consistency & Write-Ahead Logging: Primary takes real SQL writes while Replica is partitioned, creating real stale reads until healed.',
    whatChangesAutomatically:
      'Partitions SQLite Edge Replica, runs 4 real SQL INSERTs on Primary, then sends a read to Replica.',
    whatToWatch: [
      'Compare real table row counts on SQLite Primary vs SQLite Replica.',
      'Click "Heal Partition & Sync" on Replica and watch buffered WAL frames catch up!',
    ],
  },
  rate_limit_cache: {
    id: 'rate_limit_cache',
    title: 'Rate Limit & Cache Shield',
    whatItDemonstrates:
      'Token Bucket rate limiting (429 drops) paired with Edge Cache (6ms hits) protecting SQLite from burst traffic.',
    whatChangesAutomatically:
      'Tightens API Gateway to 5 tokens (1.5/s refill), turns Edge Cache ON, and fires 10 rapid reads.',
    whatToWatch: [
      'Watch excess requests bounce back as red 429 LIMIT packets.',
      'Inspect Edge Cache to watch live TTL bars count down.',
    ],
  },
  queue_dlq_spike: {
    id: 'queue_dlq_spike',
    title: 'Async Queue & Poison Pill',
    whatItDemonstrates:
      'Decoupling background work (instant 202 Accepted) and isolating failing poison pills into a Dead-Letter Queue (DLQ).',
    whatChangesAutomatically:
      'Sends 3 normal async jobs + 1 corrupt Poison Pill into the Async Queue.',
    whatToWatch: [
      'Watch the client immediately get 202 QUEUED before SQLite writes.',
      'Inspect Async Queue (or wire a standalone DLQ piece!) and click Fix & Replay.',
    ],
  },
};

export function describeLink(link: SimLink, fromLabel: string, toLabel: string): ConnectionGuide {
  switch (link.kind) {
    case 'http':
      return {
        title: `${fromLabel} → ${toLabel} (HTTP Traffic)`,
        plainEnglish:
          'Carries incoming HTTP requests (GET, POST, Async, Blob) forward through edge, auth, or routing layers.',
        packetTypes: 'GET, POST, JOB, UPLOAD',
      };
    case 'cache':
      return {
        title: `${fromLabel} → ${toLabel} (Cache Path)`,
        plainEnglish:
          'Checks Edge Cache for fast ~6ms hits, or forwards Cache Misses downstream to compute and databases.',
        packetTypes: 'CHK Cache, MISS Fallback, 200 HIT',
      };
    case 'compute':
      return {
        title: `${fromLabel} → ${toLabel} (Compute Dispatch)`,
        plainEnglish:
          'Routes application requests into a Serverless Function or Always-On Server to run business logic.',
        packetTypes: 'Routed GET / POST compute invocations',
      };
    case 'queue':
      return {
        title: `${fromLabel} → ${toLabel} (Async Queue Path)`,
        plainEnglish:
          'Enqueues background jobs into a FIFO queue so users get an instant 202 reply while work drains safely.',
        packetTypes: 'JOB events, POISON pills',
      };
    case 'dlq':
      return {
        title: `${fromLabel} → ${toLabel} (Dead-Letter Overflow)`,
        plainEnglish:
          'Forwards failed poison-pill messages that exceeded max retries into a dedicated Dead-Letter Queue for inspection & replay.',
        packetTypes: 'DLQ failed jobs',
      };
    case 'sql_write':
      return {
        title: `${fromLabel} → ${toLabel} (SQLite Write / Mutation)`,
        plainEnglish:
          'Sends real SQL INSERT/UPDATE statements into SQLite Primary (acquires write lock + creates WAL frame). Wiring writes into a Read Replica will crash with SQLITE_READONLY!',
        packetTypes: 'SQL INSERT, SQL UPDATE',
      };
    case 'sql_read':
      return {
        title: `${fromLabel} → ${toLabel} (SQLite Read Query)`,
        plainEnglish:
          'Executes real SQL SELECT queries against SQLite (offloading reads onto an Edge Replica keeps Primary write locks free).',
        packetTypes: 'SQL SELECT',
      };
    case 'wal':
      return {
        title: `${fromLabel} → ${toLabel} (WAL Replication Stream)`,
        plainEnglish:
          'Streams committed Write-Ahead Log (WAL) frames from SQLite Primary to SQLite Edge Replica so both real SQLite databases stay in sync.',
        packetTypes: 'WAL #1, WAL #2... frames',
      };
    default:
      return {
        title: `${fromLabel} → ${toLabel} (Custom Pipeline Wire)`,
        plainEnglish:
          'Player-wired connection carrying packets from source to destination. Incompatible combinations will trigger live backend crash diagnostics!',
        packetTypes: 'All routed packets',
      };
  }
}
