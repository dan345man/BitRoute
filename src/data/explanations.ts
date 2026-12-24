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
  traffic: 'Users & Timers',
  edge: 'Security & Speed',
  routing: 'Traffic Control',
  compute: 'App Workers',
  async: 'Background Jobs',
  data: 'Databases & Files',
};

export const SPRITE_GUIDES: Record<NodeKind, SpriteGuide> = {
  client: {
    name: 'User Device',
    shortDesc: 'Sends Read, Save & Upload traffic',
    category: 'traffic',
    summary:
      'Represents real people using your app on phones or browsers—asking to read data (GET), save new data (POST), upload files, or start background tasks.',
    analogy: 'Like customers walking up to a restaurant counter and placing orders.',
    realWorldExamples: 'Web Browser, Mobile App, API Client',
    baseCostNote: '$0/mo (your users)',
  },
  cron: {
    name: 'Auto Timer',
    shortDesc: 'Runs scheduled jobs automatically',
    category: 'traffic',
    summary:
      'Automatically triggers a task every few seconds—used for nightly cleanups, billing runs, or periodic reports. (Engineers call this a "Cron Job".)',
    analogy: 'Like an alarm clock that automatically starts a chore on schedule.',
    realWorldExamples: 'Cron Scheduler, GitHub Actions, AWS EventBridge',
    baseCostNote: '$1/mo + per run',
  },
  gateway: {
    name: 'Traffic Gate',
    shortDesc: 'Blocks spam & traffic spikes',
    category: 'edge',
    summary:
      'The front door of your backend (an "API Gateway"). Uses a token limit to block sudden traffic spikes with a "429 Too Busy" message so your app does not crash.',
    analogy: 'Like a bouncer checking tickets at the door so a sudden crowd cannot overwhelm the kitchen.',
    realWorldExamples: 'API Gateway, Cloudflare, NGINX, Kong',
    baseCostNote: '$4/mo + traffic',
  },
  auth: {
    name: 'Login Check',
    shortDesc: 'Blocks unverified users (401)',
    category: 'edge',
    summary:
      'Checks whether each request has a valid login pass (a "JWT token"). Rejects intruders immediately with "401 Unauthorized" before they can touch your database.',
    analogy: 'Like checking ID badges before letting anyone into the back office.',
    realWorldExamples: 'Auth / JWT Middleware, Clerk, Auth0',
    baseCostNote: '$5/mo + checks',
  },
  cache: {
    name: 'Fast Memory',
    shortDesc: 'Remembers repeat reads (~6ms)',
    category: 'edge',
    summary:
      'A super-fast short-term memory layer ("Cache"). If someone asks for the same data again before it expires, it answers right away without waking workers or touching the database.',
    analogy: 'Like keeping the most popular snacks right on the counter instead of walking to the warehouse.',
    realWorldExamples: 'Redis Cache, Cloudflare KV, CDN Edge Cache',
    baseCostNote: '$12/mo fixed + lookups',
  },
  router: {
    name: 'Traffic Sorter',
    shortDesc: 'Sends Reads, Saves & Jobs apart',
    category: 'routing',
    summary:
      'Looks at what each request wants to do and sends Reads (GET), Saves (POST), Jobs, and File Uploads down different wires automatically.',
    analogy: 'Like a mailroom sorter sending letters, packages, and urgent memos down separate chutes.',
    realWorldExamples: 'HTTP Router, Express Router, Envoy',
    baseCostNote: '$2/mo + routing',
  },
  loadbalancer: {
    name: 'Traffic Splitter',
    shortDesc: 'Shares traffic across workers',
    category: 'routing',
    summary:
      'Spreads incoming requests evenly across multiple connected Workers ("Load Balancer") and automatically skips any worker that is offline or crashed.',
    analogy: 'Like a host seating guests evenly across open tables.',
    realWorldExamples: 'Load Balancer (ALB), HAProxy, Cloudflare LB',
    baseCostNote: '$8/mo fixed',
  },
  breaker: {
    name: 'Safety Switch',
    shortDesc: 'Trips open if servers crash',
    category: 'routing',
    summary:
      'Watches for errors from servers behind it (a "Circuit Breaker"). If a server crashes repeatedly, it flips OPEN to fail fast and give that server time to recover.',
    analogy: 'Like a home electrical breaker that flips off before overloaded wires catch fire.',
    realWorldExamples: 'Circuit Breaker, Envoy, Resilience4j',
    baseCostNote: '$2/mo',
  },
  serverless: {
    name: 'Cloud Worker',
    shortDesc: '$0 when idle · Wakes on demand',
    category: 'compute',
    summary:
      'An on-demand mini-computer ("Serverless Function") that runs your app code. It sleeps at $0/mo when quiet, takes a moment to wake up ("Cold Start"), then stays fast while warm.',
    analogy: 'Like a pop-up food stall that packs away when quiet and takes a moment to heat the grill.',
    realWorldExamples: 'Serverless Functions (AWS Lambda, Cloudflare Workers)',
    baseCostNote: '$0/mo idle · pay-per-use',
  },
  server: {
    name: 'Always-On PC',
    shortDesc: 'Instant response · Fixed $28/mo',
    category: 'compute',
    summary:
      'A dedicated computer running 24/7. Zero wake-up delay and handles more traffic at once, but costs a fixed monthly bill even when idle—and crashes if overloaded past 100% CPU!',
    analogy: 'Like a full-time kitchen always open—instant service, fixed rent, but gets overwhelmed if too many orders hit at once.',
    realWorldExamples: 'Always-On Server, Northflank Container, AWS EC2',
    baseCostNote: '$28/mo fixed (always on)',
  },
  queue: {
    name: 'Task Queue',
    shortDesc: 'Buffers slow background jobs',
    category: 'async',
    summary:
      'Holds slow background tasks in a line (a "Message Queue"). Replies "202 Queued" right away so users never wait, then drains tasks steadily—and sends broken jobs to the Failed Jobs Bin.',
    analogy: 'Like a ticket rail in a kitchen so the cashier can keep taking orders while cooks work steadily.',
    realWorldExamples: 'Message Queue (Amazon SQS, RabbitMQ, BullMQ)',
    baseCostNote: '$4/mo + per job',
  },
  dlq: {
    name: 'Failed Jobs Bin',
    shortDesc: 'Catches broken jobs for retry',
    category: 'async',
    summary:
      'A safe quarantine bin (a "Dead-Letter Queue") for broken jobs that failed all retries, so they do not clog healthy tasks—and you can fix and replay them later.',
    analogy: 'Like a "problem packages" bin at the post office so one unreadable address does not stop the conveyor.',
    realWorldExamples: 'Dead-Letter Queue (DLQ), SQS DLQ',
    baseCostNote: '$2/mo',
  },
  sqlite_primary: {
    name: 'Main Database',
    shortDesc: 'Real live SQLite · Saves data',
    category: 'data',
    summary:
      'Your real live SQL database (powered by in-browser SQLite). Every Save (POST) lands here first, acquires a brief safety lock, logs the change, and syncs updates to any connected Read-Only Copy.',
    analogy: 'Like the master ledger book where every sale must be written first before copies go out.',
    realWorldExamples: 'SQLite Primary, Turso, PostgreSQL Primary',
    baseCostNote: '$15/mo + saves',
  },
  sqlite_replica: {
    name: 'Read-Only Copy',
    shortDesc: 'Fast database copy · Reads only',
    category: 'data',
    summary:
      'A separate real live SQLite copy kept close to users for fast Reads ("Read Replica"). Cannot accept Saves directly (crashes with READONLY!) and needs a SYNC wire from Main Database to stay fresh.',
    analogy: 'Like a local branch copy of a catalog: super fast to read, cannot be edited directly.',
    realWorldExamples: 'SQLite Read Replica, Turso Edge Replica',
    baseCostNote: '$9/mo per copy',
  },
  blob: {
    name: 'File Storage',
    shortDesc: 'Stores large photos & videos',
    category: 'data',
    summary:
      'Cheap storage built for big files like images, PDFs, and videos ("Object / Blob Storage"). Keeps heavy files out of your database—and rejects regular database queries.',
    analogy: 'Like a warehouse for bulky boxes so your office filing cabinet stays clean.',
    realWorldExamples: 'Amazon S3, Cloudflare R2, Vercel Blob',
    baseCostNote: '$3/mo + GB stored',
  },
};

export const SCENARIO_GUIDES: Record<string, ScenarioGuide> = {
  tutorial_simple: {
    id: 'tutorial_simple',
    title: 'Guided Tutorial (4 Parts)',
    whatItDemonstrates:
      'A clean 4-computer starter backend so you can see how a request travels from User Device → Traffic Gate → Cloud Worker → Main Database and back!',
    whatChangesAutomatically:
      'Places 4 computers in a straight line so everything is easy to follow.',
    whatToWatch: [
      'Follow the 4 quick steps at the top: Read data, Save a real row, inspect the live database, and add Fast Memory!',
      'Once done, jump into Builder to create your own backend or test yourself in Challenges.',
    ],
  },
  sandbox: {
    id: 'sandbox',
    title: 'Full Backend Demo (Editable)',
    whatItDemonstrates:
      'A complete production backend with rate limiting, fast memory caching, traffic splitting, cloud workers, background queues, and live database replication.',
    whatChangesAutomatically:
      'Loads all 9 core computers wired together—and you can freely add parts, cut wires, or rewire anything!',
    whatToWatch: [
      'Try cutting any wire (click a wire → Cut) or dragging a Login Check into the path!',
      'Click Save (POST) to insert a real database row and watch the sync packet update the Read-Only Copy.',
    ],
  },
  blank_builder: {
    id: 'blank_builder',
    title: 'Free-Build Sandbox',
    whatItDemonstrates:
      'Design a backend completely from scratch! Drag parts from the left toolbox, wire ports together, fire traffic, and learn from real-world crashes.',
    whatChangesAutomatically:
      'Starts with just a User Device on a blank field so you design every step yourself.',
    whatToWatch: [
      'Try wiring something "wrong" on purpose (like User Device straight to Main Database) to see the live crash diagnosis!',
      'Then build a clean pipeline: User → Traffic Gate → Login Check → Cloud Worker → Main Database!',
    ],
  },
  cold_start_storm: {
    id: 'cold_start_storm',
    title: 'Waking Sleeping Workers',
    whatItDemonstrates:
      'Cloud Workers sleep at $0/mo when quiet, so the first traffic burst pays a short wake-up delay ("Cold Start")—unlike an Always-On PC ($28/mo, 0ms delay).',
    whatChangesAutomatically:
      'Puts all Cloud Workers to sleep, turns off Fast Memory, and fires a 6-request burst.',
    whatToWatch: [
      'Watch Cloud Worker #1 & #2 wake up (amber bar) then handle follow-up calls fast while warm.',
      'Try dragging an Always-On PC from the toolbox to compare instant speed vs higher monthly cost!',
    ],
  },
  sqlite_wal_sync: {
    id: 'sqlite_wal_sync',
    title: 'Database Copy & Outage',
    whatItDemonstrates:
      'How a Main Database keeps a Read-Only Copy in sync—and what happens ("stale data") when the network link between them breaks!',
    whatChangesAutomatically:
      'Breaks the Sync wire to the Read-Only Copy, saves 4 real rows on Main Database, then reads from the out-of-date copy.',
    whatToWatch: [
      'Click Main Database vs Read-Only Copy to compare their real row counts!',
      'Click "Heal Outage & Sync" on the Read-Only Copy to watch queued updates fly across and catch up.',
    ],
  },
  rate_limit_cache: {
    id: 'rate_limit_cache',
    title: 'Traffic Spike & Fast Memory',
    whatItDemonstrates:
      'How a Traffic Gate blocks overwhelming spikes ("429 Too Busy") while Fast Memory serves repeat reads in ~6ms without touching the database.',
    whatChangesAutomatically:
      'Lowers Traffic Gate to 5 tokens, turns Fast Memory ON, and fires 10 rapid reads.',
    whatToWatch: [
      'Watch extra requests bounce back as red 429 blocks once the tokens run out.',
      'Click Fast Memory to see saved items with live countdown timers.',
    ],
  },
  queue_dlq_spike: {
    id: 'queue_dlq_spike',
    title: 'Background Queue & Broken Job',
    whatItDemonstrates:
      'How a Task Queue replies instantly ("202 Queued") for slow work and isolates corrupt "broken jobs" into a Failed Jobs Bin so healthy jobs keep moving.',
    whatChangesAutomatically:
      'Sends 3 healthy background jobs plus 1 broken job into the Task Queue.',
    whatToWatch: [
      'Notice the User Device gets an instant 202 reply before the database even saves the row.',
      'Click Task Queue (or wire a Failed Jobs Bin) to watch retries fail and hit "Fix & Replay"!',
    ],
  },
};

export function describeLink(link: SimLink, fromLabel: string, toLabel: string): ConnectionGuide {
  switch (link.kind) {
    case 'http':
      return {
        title: `${fromLabel} → ${toLabel} (App Traffic)`,
        plainEnglish:
          'Carries user requests (Reads, Saves, Jobs, and File Uploads) forward through security and routing layers.',
        packetTypes: 'Read (GET), Save (POST), Job, File Upload',
      };
    case 'cache':
      return {
        title: `${fromLabel} → ${toLabel} (Fast Memory Path)`,
        plainEnglish:
          'Checks Fast Memory for an instant ~6ms answer, or forwards misses to fetch fresh data from the database.',
        packetTypes: 'Memory Check, Cache Miss, 200 Instant Hit',
      };
    case 'compute':
      return {
        title: `${fromLabel} → ${toLabel} (Worker Call)`,
        plainEnglish:
          'Sends work to a Cloud Worker or Always-On PC so your backend code can process the request.',
        packetTypes: 'App Read / Save requests',
      };
    case 'queue':
      return {
        title: `${fromLabel} → ${toLabel} (Background Job Path)`,
        plainEnglish:
          'Drops background tasks into a Task Queue so users get an instant "202 Queued" reply while work drains safely.',
        packetTypes: 'Background Jobs, Broken Jobs',
      };
    case 'dlq':
      return {
        title: `${fromLabel} → ${toLabel} (Failed Jobs Route)`,
        plainEnglish:
          'Moves broken jobs that failed all retries into the Failed Jobs Bin so they do not clog healthy tasks.',
        packetTypes: 'Failed / Broken Jobs',
      };
    case 'sql_write':
      return {
        title: `${fromLabel} → ${toLabel} (Database Save)`,
        plainEnglish:
          'Saves real rows into Main Database (acquires a brief write lock & logs the update). Sending saves to a Read-Only Copy will crash!',
        packetTypes: 'SQL Save (INSERT / UPDATE)',
      };
    case 'sql_read':
      return {
        title: `${fromLabel} → ${toLabel} (Database Read)`,
        plainEnglish:
          'Fetches live rows from a database (reading from a Read-Only Copy keeps Main Database free for saves).',
        packetTypes: 'SQL Read (SELECT)',
      };
    case 'wal':
      return {
        title: `${fromLabel} → ${toLabel} (Database Sync Stream)`,
        plainEnglish:
          'Streams every saved change (WAL log frames) from Main Database to Read-Only Copy so both live databases stay identical.',
        packetTypes: 'Sync #1, Sync #2... updates',
      };
    default:
      return {
        title: `${fromLabel} → ${toLabel} (Custom Wire)`,
        plainEnglish:
          'Custom wire connecting two parts. Incompatible links trigger realistic backend crash diagnostics so you learn why!',
        packetTypes: 'Routed traffic',
      };
  }
}
