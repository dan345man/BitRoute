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
    name: 'Guided Tutorial (4 Parts)',
    badge: 'TUTORIAL',
    description:
      'Start here! A clean 4-computer backend (User Device → Traffic Gate → Cloud Worker → Main Database) with an interactive step checklist.',
    stepsHint: 'Follow the 4 tutorial steps: Read data, Save a row, inspect Main Database, and add Fast Memory!',
  },
  {
    id: 'sandbox',
    name: 'Full Backend Demo',
    badge: 'DEMO',
    description:
      'All 9 core computers active on the field. Drag parts, hover/click wires, and run live SQL queries.',
    stepsHint: 'Click any computer to inspect its settings or fire live traffic.',
  },
  {
    id: 'cold_start_storm',
    name: 'Waking Sleeping Workers',
    badge: 'WORKERS',
    description:
      'Puts Cloud Workers to sleep and fires a burst so you can watch wake-up delay vs warm pooling.',
    stepsHint: 'Watch sleeping workers wake up (~950ms) then handle follow-up calls fast.',
  },
  {
    id: 'sqlite_wal_sync',
    name: 'Database Copy & Outage',
    badge: 'DATABASE',
    description:
      'Breaks the sync wire to Read-Only Copy, saves real rows on Main Database, then lets you heal the outage.',
    stepsHint: 'Compare real row counts on Main Database vs Read-Only Copy, then heal the outage!',
  },
  {
    id: 'rate_limit_cache',
    name: 'Traffic Spike & Fast Memory',
    badge: 'SPEED',
    description:
      'Tightens Traffic Gate to 5 tokens and warms Fast Memory so repeat reads skip the database while spikes hit 429.',
    stepsHint: 'Inspect Fast Memory for countdown timers and Traffic Gate for blocked spikes.',
  },
  {
    id: 'queue_dlq_spike',
    name: 'Background Queue & Broken Job',
    badge: 'QUEUES',
    description:
      'Sends normal background jobs plus 1 broken job so you can watch retries fail into the Failed Jobs Bin.',
    stepsHint: 'Click Task Queue to inspect the failed job and click Fix & Replay.',
  },
];
