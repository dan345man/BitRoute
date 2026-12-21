import type { NodeKind, SimLink } from '../types/simulation';

export interface SpriteGuide {
  summary: string;
  analogy: string;
  realWorldExamples: string;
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

export const SPRITE_GUIDES: Record<NodeKind, SpriteGuide> = {
  client: {
    summary:
      'Represents users, mobile apps, or web browsers sending HTTP requests (reads, writes, and background jobs) to your backend.',
    analogy: 'Like customers walking up to a restaurant counter and placing orders.',
    realWorldExamples: 'Browser fetch(), Mobile App, Postman, curl',
  },
  gateway: {
    summary:
      'The front door of your backend. It inspects incoming traffic, enforces rate limits with a Token Bucket, and decides whether a request goes to Cache, Load Balancer, or the Async Queue.',
    analogy: 'Like a bouncer at the door checking tickets so a sudden crowd cannot crash the kitchen.',
    realWorldExamples: 'Cloudflare Gateway, AWS API Gateway, NGINX, Kong',
  },
  cache: {
    summary:
      'Stores recent read responses in ultra-fast memory for a limited time (TTL). If the requested data is already cached, it answers immediately without waking serverless workers or querying SQLite.',
    analogy: 'Like keeping the most popular snacks right on the counter instead of walking to the warehouse.',
    realWorldExamples: 'Redis, Cloudflare KV, Fastly CDN, Memcached',
  },
  loadbalancer: {
    summary:
      'Distributes incoming requests across multiple Serverless Function workers so no single worker gets overwhelmed, and skips any worker that is offline.',
    analogy: 'Like a host seating guests evenly across open tables.',
    realWorldExamples: 'AWS ALB, Cloudflare Load Balancer, HAProxy',
  },
  serverless: {
    summary:
      'Stateless micro-computers that run your backend code on demand. When idle, they sleep at zero cost; when a request arrives, they suffer a brief Cold Start boot, then stay Warm for fast follow-up calls.',
    analogy: 'Like pop-up food stalls that pack away when quiet and take a moment to fire up the grill when a rush starts.',
    realWorldExamples: 'Cloudflare Workers, AWS Lambda, Vercel Functions',
  },
  queue: {
    summary:
      'Decouples slow background tasks from the user request. It immediately replies "202 Queued", processes jobs steadily one by one, retries failures, and isolates broken "poison pill" jobs in a Dead-Letter Queue (DLQ).',
    analogy: 'Like a ticket rail in a kitchen so the cashier can take the next order immediately while cooks work through tickets.',
    realWorldExamples: 'Amazon SQS, Cloudflare Queues, RabbitMQ, BullMQ',
  },
  sqlite_primary: {
    summary:
      'The single source-of-truth SQLite database (running real SQLite WebAssembly here). All writes land here first, acquire a brief write lock, append to the Write-Ahead Log (WAL), and stream WAL frames to replicas.',
    analogy: 'Like the master ledger book where every new sale must be written first before copies are shared.',
    realWorldExamples: 'Turso / libSQL Primary, LiteFS Primary, Cloudflare D1',
  },
  sqlite_replica: {
    summary:
      'A read-only edge copy of the SQLite database (running its own separate real SQLite WASM instance) placed close to users. It offloads read queries and stays up to date by applying WAL frames synced from Primary.',
    analogy: 'Like a local branch copy of the catalog—super fast to read, but briefly out of date if the delivery truck is delayed.',
    realWorldExamples: 'Turso Embedded Replicas, LiteFS Edge Nodes, Read Replicas',
  },
};

export const SCENARIO_GUIDES: Record<string, ScenarioGuide> = {
  sandbox: {
    id: 'sandbox',
    title: 'Open Sandbox',
    whatItDemonstrates:
      'The full end-to-end serverless backend: HTTP ingress, rate limiting, edge caching, load balancing, serverless compute, async queues, and real SQLite WAL replication.',
    whatChangesAutomatically:
      'Resets rate limits (14 tokens), enables Edge Cache, heals any DB partition, and lets you fire any request manually or via Auto-Traffic.',
    whatToWatch: [
      'Fire GET Read twice: the 1st call misses cache & boots a worker; the 2nd hits Edge Cache in ~6ms.',
      'Fire POST Write: watch it insert a real row into SQLite Primary, invalidate Cache, and send a WAL frame to Replica.',
    ],
  },
  cold_start_storm: {
    id: 'cold_start_storm',
    title: 'Cold Start Storm',
    whatItDemonstrates:
      'How serverless functions behave when scaled to zero (SLEEPING): the first burst pays a boot penalty (Cold Start), while follow-up calls reuse WARM containers.',
    whatChangesAutomatically:
      'Forces all Serverless Workers to SLEEPING, bypasses Edge Cache so traffic hits compute, and fires a 6-request burst.',
    whatToWatch: [
      'Watch FN WORKER #1 & #2 flip from SLEEPING (zZz) → COLD BOOT (amber bar) → WARM (green).',
      'Notice subsequent calls finish fast while workers stay warm, then scale back to zero once the idle bar empties.',
    ],
  },
  sqlite_wal_sync: {
    id: 'sqlite_wal_sync',
    title: 'SQLite WAL & Edge Partition',
    whatItDemonstrates:
      'Eventual consistency & Write-Ahead Logging (WAL): Primary accepts writes while a network partition isolates the Edge Replica, causing stale reads until healed.',
    whatChangesAutomatically:
      'Cuts the WAL sync wire to SQLite Replica (PARTITIONED), fires 4 real SQL INSERTs into Primary, then sends a read to Replica.',
    whatToWatch: [
      'Click SQLite Primary vs SQLite Replica to compare real row counts—Replica is genuinely behind!',
      'Click "Heal Partition & Sync" on SQLite Replica and watch buffered WAL packets fly across and update the table.',
    ],
  },
  rate_limit_cache: {
    id: 'rate_limit_cache',
    title: 'Rate Limit & Cache Shield',
    whatItDemonstrates:
      'How API Gateway Token Buckets protect your backend from traffic spikes (returning HTTP 429) while Edge Cache shields your database from repeated reads.',
    whatChangesAutomatically:
      'Shrinks API Gateway bucket to 5 tokens (1.5 tok/s refill), turns Edge Cache ON, and fires 10 rapid GET reads.',
    whatToWatch: [
      'First ~5 requests pass; the rest bounce back as red 429 LIMIT packets once the token bucket empties.',
      'Click Edge Cache to watch cached keys serve hits directly to Client with shrinking TTL countdown bars.',
    ],
  },
  queue_dlq_spike: {
    id: 'queue_dlq_spike',
    title: 'Async Queue & Poison Pill',
    whatItDemonstrates:
      'How async queues decouple slow writes (instant 202 Accepted) and protect workers from bad payloads by moving failing jobs to a Dead-Letter Queue (DLQ) after retries.',
    whatChangesAutomatically:
      'Sends 3 healthy async jobs plus 1 corrupt "Poison Pill" job into the Async Queue.',
    whatToWatch: [
      'Notice the client immediately gets 202 QUEUED before SQLite even writes the rows.',
      'Click Async Queue to watch the Poison Pill fail 3 retries and land in the red DLQ—then click "Fix & Replay"!',
    ],
  },
};

export function describeLink(link: SimLink, fromLabel: string, toLabel: string): ConnectionGuide {
  switch (link.kind) {
    case 'http':
      if (link.from === 'client-1') {
        return {
          title: `${fromLabel} → ${toLabel} (Public HTTPS)`,
          plainEnglish:
            'Carries every user request (GET reads, POST writes, and Async Jobs) from the browser into your API Gateway, and returns final HTTP responses (200/201/202/429).',
          packetTypes: 'GET /orders, POST /orders, JOB events, 200 OK, 429 LIMIT',
        };
      }
      return {
        title: `${fromLabel} → ${toLabel} (Write / Cache-Bypass Route)`,
        plainEnglish:
          'Routes write requests (POST) and cache-bypassed reads directly from API Gateway to the Load Balancer, skipping Edge Cache because mutations must hit compute and SQLite Primary.',
        packetTypes: 'POST /orders, GET (no-cache)',
      };
    case 'cache':
      if (link.to === 'cache-1') {
        return {
          title: `${fromLabel} → ${toLabel} (Cache Lookup)`,
          plainEnglish:
            'Sends cacheable GET reads to Edge Cache first. On a Cache Hit, Edge Cache replies straight to the Client in ~6ms and skips the rest of the backend.',
          packetTypes: 'CHK /users, CHK /orders, 200 HIT',
        };
      }
      return {
        title: `${fromLabel} → ${toLabel} (Cache Miss Fallback)`,
        plainEnglish:
          'Only used when the requested key is missing or expired in Edge Cache. Forwards the read to Load Balancer so a Serverless Worker can fetch fresh rows from SQLite and refill the cache.',
        packetTypes: 'MISS /orders, MISS /users',
      };
    case 'compute':
      return {
        title: `${fromLabel} → ${toLabel} (Worker Dispatch)`,
        plainEnglish:
          'Dispatches traffic from the Load Balancer to a chosen Serverless Function worker using Round-Robin or Least-Busy routing. Wakes sleeping workers via Cold Start if needed.',
        packetTypes: 'Routed GET / POST compute invocations',
      };
    case 'queue':
      return {
        title: `${fromLabel} → ${toLabel} (Async Job Enqueue)`,
        plainEnglish:
          'Offloads background tasks (webhooks, receipts, audit logs) from API Gateway into the FIFO Message Queue so the user gets an instant 202 response without waiting for DB writes.',
        packetTypes: 'JOB order.receipt, JOB audit.log, POISON JOB',
      };
    case 'sql_write':
      if (link.from === 'queue-1') {
        return {
          title: `${fromLabel} → ${toLabel} (Background Queue Flush)`,
          plainEnglish:
            'Drains healthy queued jobs at a controlled pace from the Async Queue worker into SQLite Primary so traffic spikes never overload the database write lock.',
          packetTypes: 'FLUSH INSERT INTO events',
        };
      }
      return {
        title: `${fromLabel} → ${toLabel} (Primary SQL Mutation)`,
        plainEnglish:
          'Executes real SQL INSERT/UPDATE statements from the Serverless Worker on SQLite Primary (the only writable node), acquiring a write lock and creating a WAL frame.',
        packetTypes: 'SQL INSERT, SQL UPDATE (Primary writes)',
      };
    case 'sql_read':
      return {
        title: `${fromLabel} → ${toLabel} (Edge Read Offload)`,
        plainEnglish:
          'Routes read-only SELECT queries from the Serverless Worker to the nearby SQLite Edge Replica so reads stay ultra-fast and never compete with Primary write locks.',
        packetTypes: 'SQL SELECT (Edge read queries)',
      };
    case 'wal':
      return {
        title: `${fromLabel} → ${toLabel} (WAL Replication Stream)`,
        plainEnglish:
          'Streams committed Write-Ahead Log (WAL) frames from SQLite Primary to SQLite Edge Replica so the replica replays the exact same SQL mutations. Pausing this simulates a network partition.',
        packetTypes: 'WAL #1, WAL #2... (replicated SQL frames)',
      };
  }
}
