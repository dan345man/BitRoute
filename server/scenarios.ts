export interface ServerScenarioPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  stepsHint: string;
}

export const SERVER_SCENARIOS: ServerScenarioPreset[] = [
  {
    id: 'tutorial_simple',
    name: 'Simple Backend Tutorial (4 Parts)',
    badge: 'TUTORIAL',
    description:
      'Start here! A clean 4-computer backend (Client → API Gateway → Serverless Worker → SQLite Primary) with an interactive step-by-step checklist.',
    stepsHint: 'Follow the 4 tutorial steps on screen: fire GET, fire POST, inspect SQLite, and add an Edge Cache!',
  },
  {
    id: 'sandbox',
    name: 'Open Sandbox',
    badge: 'FREE PLAY',
    description:
      'All computer sprites active on the blank field. Drag sprites freely, inspect individual simulations, and run real SQLite WASM queries.',
    stepsHint: 'Click any computer sprite to inspect its backend rules or fire live traffic.',
  },
  {
    id: 'cold_start_storm',
    name: 'Cold Start Storm',
    badge: 'SERVERLESS',
    description:
      'Forces all serverless workers to SLEEP, bypasses cache, and sends a burst so you can watch cold-start boot latency vs warm pooling.',
    stepsHint: 'Watch sleeping Zzz pods boot (~950ms cold start) then execute follow-up warm hits.',
  },
  {
    id: 'sqlite_wal_sync',
    name: 'SQLite WAL & Edge Partition',
    badge: 'SQLITE WASM',
    description:
      'Partitions the Edge Replica, executes real writes on SQLite Primary (queuing WAL frames), then lets you heal and observe catch-up.',
    stepsHint: 'Compare real table rows on Primary vs Replica, then click Heal Partition on Replica!',
  },
  {
    id: 'rate_limit_cache',
    name: 'Rate Limit & Cache Shield',
    badge: 'EDGE + CACHE',
    description:
      'Tightens the API Gateway token bucket and warms Edge Cache. Watch cache hits short-circuit SQLite reads while excess hits 429.',
    stepsHint: 'Inspect Edge Cache for shrinking TTL bars and API Gateway for token bucket drops.',
  },
  {
    id: 'queue_dlq_spike',
    name: 'Async Queue & Poison Pill',
    badge: 'MESSAGING',
    description:
      'Enqueues async jobs alongside a poison-pill event. Watch automatic retries fail into the Dead-Letter Queue (DLQ).',
    stepsHint: 'Click Async Queue to inspect the failed message in DLQ and click Fix & Replay.',
  },
];
