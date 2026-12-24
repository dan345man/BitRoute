import type { ChallengeGoalCheck, SimulationSnapshot } from '../types/simulation';

export interface ChallengeDefinition {
  id: string;
  level: number;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  brief: string;
  hint: string;
  durationMs: number;
  trafficConfig: {
    rps: number;
    readRatio: number;
    unauthRate: number;
    blobRate: number;
    injectPoisonAtSec?: number[];
  };
  budgetTargetUsd: number;
  evaluate: (snap: SimulationSnapshot) => { checks: ChallengeGoalCheck[]; passed: boolean; stars: number };
}

export const CHALLENGE_LEVELS: ChallengeDefinition[] = [
  {
    id: 'lvl1_hello_api',
    level: 1,
    title: 'Hello Backend',
    difficulty: 'EASY',
    brief: 'Build your first working backend! Wire User Device → a Worker → Main Database (never wire users straight to the database!).',
    hint: 'Add a Cloud Worker + Main Database, wire User Device → Cloud Worker → Main Database, then hit Start Wave!',
    durationMs: 14000,
    trafficConfig: { rps: 1.5, readRatio: 0.6, unauthRate: 0, blobRate: 0 },
    budgetTargetUsd: 35,
    evaluate: (snap) => {
      const ok = snap.stats.okResponses;
      const breaches = snap.stats.securityBreaches;
      const crashes = snap.stats.crashes;
      const checks: ChallengeGoalCheck[] = [
        { label: 'Successful Responses', passed: ok >= 8, currentText: `${ok}`, targetText: '≥ 8' },
        { label: 'Zero Direct DB Exposure', passed: breaches === 0, currentText: `${breaches}`, targetText: '0' },
        { label: 'Zero Crashes', passed: crashes === 0, currentText: `${crashes}`, targetText: '0' },
      ];
      const passed = checks.every((c) => c.passed);
      const stars = !passed ? 0 : snap.cloudCost.totalMonthlyUsd <= 25 ? 3 : snap.cloudCost.totalMonthlyUsd <= 40 ? 2 : 1;
      return { checks, passed, stars };
    },
  },
  {
    id: 'lvl2_cache_shield',
    level: 2,
    title: 'Speed & Traffic Shield',
    difficulty: 'EASY',
    brief: 'A read-heavy spike (3.5 req/s) is hitting your app! Add Fast Memory so repeat reads answer in ~6ms under $50/mo.',
    hint: 'Wire User Device → Traffic Gate → Fast Memory → Cloud Worker → Main Database.',
    durationMs: 16000,
    trafficConfig: { rps: 3.5, readRatio: 0.85, unauthRate: 0, blobRate: 0 },
    budgetTargetUsd: 45,
    evaluate: (snap) => {
      const ok = snap.stats.okResponses;
      const hits = snap.stats.cacheHits;
      const cost = snap.cloudCost.totalMonthlyUsd;
      const checks: ChallengeGoalCheck[] = [
        { label: 'Successful Responses', passed: ok >= 18, currentText: `${ok}`, targetText: '≥ 18' },
        { label: 'Edge Cache Hits', passed: hits >= 6, currentText: `${hits}`, targetText: '≥ 6' },
        { label: 'Monthly Cloud Budget', passed: cost <= 50, currentText: `$${cost.toFixed(0)}`, targetText: '≤ $50/mo' },
      ];
      const passed = checks.every((c) => c.passed);
      const stars = !passed ? 0 : cost <= 38 && hits >= 10 ? 3 : cost <= 45 ? 2 : 1;
      return { checks, passed, stars };
    },
  },
  {
    id: 'lvl3_wal_replica',
    level: 3,
    title: 'Split Reads & Sync Copy',
    difficulty: 'MEDIUM',
    brief: 'Send Reads to a Read-Only Copy and Saves to Main Database—and wire Main Database SYNC → Read-Only Copy with zero errors!',
    hint: 'Use a Traffic Sorter (READ → Worker → Read-Only Copy, SAVE → Worker → Main Database) + wire Main Database SYNC → Read-Only Copy!',
    durationMs: 18000,
    trafficConfig: { rps: 2.5, readRatio: 0.6, unauthRate: 0, blobRate: 0 },
    budgetTargetUsd: 55,
    evaluate: (snap) => {
      const walSyncs = snap.stats.walFramesSynced;
      const repReads = snap.nodes
        .filter((n) => n.kind === 'sqlite_replica')
        .reduce((s, n) => s + (n.sqliteReplica?.totalReads ?? 0), 0);
      const roCrashes = snap.nodes
        .filter((n) => n.kind === 'sqlite_replica')
        .reduce((s, n) => s + (n.sqliteReplica?.readonlyCrashes ?? 0), 0);
      const checks: ChallengeGoalCheck[] = [
        { label: 'WAL Frames Replicated', passed: walSyncs >= 3, currentText: `${walSyncs}`, targetText: '≥ 3' },
        { label: 'Edge Replica Reads', passed: repReads >= 4, currentText: `${repReads}`, targetText: '≥ 4' },
        { label: 'Zero READONLY Crashes', passed: roCrashes === 0, currentText: `${roCrashes}`, targetText: '0' },
      ];
      const passed = checks.every((c) => c.passed);
      const stars = !passed ? 0 : snap.stats.crashes === 0 && snap.cloudCost.totalMonthlyUsd <= 45 ? 3 : 2;
      return { checks, passed, stars };
    },
  },
  {
    id: 'lvl4_lock_it_down',
    level: 4,
    title: 'Block Intruders (401)',
    difficulty: 'MEDIUM',
    brief: '40% of incoming traffic has NO valid login! Block intruders with Login Check while still serving real users.',
    hint: 'Place a Login Check before your Worker/Database so unverified users are stopped with 401!',
    durationMs: 16000,
    trafficConfig: { rps: 2.5, readRatio: 0.5, unauthRate: 0.4, blobRate: 0 },
    budgetTargetUsd: 55,
    evaluate: (snap) => {
      const blocked = snap.stats.authDenied;
      const ok = snap.stats.okResponses;
      const breaches = snap.stats.securityBreaches;
      const checks: ChallengeGoalCheck[] = [
        { label: 'Attackers Blocked (401)', passed: blocked >= 4, currentText: `${blocked}`, targetText: '≥ 4' },
        { label: 'Legit Requests Served', passed: ok >= 8, currentText: `${ok}`, targetText: '≥ 8' },
        { label: 'Zero Security Breaches', passed: breaches === 0, currentText: `${breaches}`, targetText: '0' },
      ];
      const passed = checks.every((c) => c.passed);
      const stars = !passed ? 0 : snap.stats.crashes === 0 ? 3 : 2;
      return { checks, passed, stars };
    },
  },
  {
    id: 'lvl5_poison_dlq',
    level: 5,
    title: 'Catch Broken Jobs',
    difficulty: 'HARD',
    brief: 'Background tasks + broken jobs are coming in! Send Jobs to a Task Queue, save healthy ones to Main Database, and catch broken ones in a Failed Jobs Bin.',
    hint: 'Wire User → Traffic Sorter (JOB → Task Queue; READ/SAVE → Worker → Main Database) and wire Task Queue FAIL → Failed Jobs Bin!',
    durationMs: 20000,
    trafficConfig: { rps: 2.5, readRatio: 0.35, unauthRate: 0, blobRate: 0, injectPoisonAtSec: [3, 8] },
    budgetTargetUsd: 65,
    evaluate: (snap) => {
      const dlqCaught = snap.stats.dlqQuarantined;
      const writes = snap.stats.sqlWrites;
      const overflows = snap.nodes
        .filter((n) => n.kind === 'queue')
        .reduce((s, n) => s + (n.queue?.droppedCount ?? 0), 0);
      const checks: ChallengeGoalCheck[] = [
        { label: 'Poison Pills Caught in DLQ', passed: dlqCaught >= 1, currentText: `${dlqCaught}`, targetText: '≥ 1' },
        { label: 'Healthy DB Writes', passed: writes >= 5, currentText: `${writes}`, targetText: '≥ 5' },
        { label: 'Zero Queue Overflows', passed: overflows === 0, currentText: `${overflows}`, targetText: '0' },
      ];
      const passed = checks.every((c) => c.passed);
      const stars = !passed ? 0 : dlqCaught >= 2 && snap.stats.crashes === 0 ? 3 : 2;
      return { checks, passed, stars };
    },
  },
  {
    id: 'lvl6_prod_chaos',
    level: 6,
    title: 'Full Production Chaos',
    difficulty: 'HARD',
    brief: 'Everything at once! Reads, saves, file uploads, background jobs, and 30% intruders at 4 req/s—under $95/mo with zero security breaches!',
    hint: 'Combine Traffic Gate + Login Check + Traffic Sorter (READ→Fast Memory, SAVE→Main Database, JOB→Task Queue, FILE→File Storage) + Sync Copy!',
    durationMs: 22000,
    trafficConfig: { rps: 4.0, readRatio: 0.5, unauthRate: 0.3, blobRate: 0.15, injectPoisonAtSec: [6] },
    budgetTargetUsd: 90,
    evaluate: (snap) => {
      const ok = snap.stats.okResponses;
      const blocked = snap.stats.authDenied;
      const breaches = snap.stats.securityBreaches;
      const cost = snap.cloudCost.totalMonthlyUsd;
      const checks: ChallengeGoalCheck[] = [
        { label: 'OK Responses', passed: ok >= 18, currentText: `${ok}`, targetText: '≥ 18' },
        { label: 'Auth Attacks Blocked', passed: blocked >= 4, currentText: `${blocked}`, targetText: '≥ 4' },
        { label: 'Zero Security Breaches', passed: breaches === 0, currentText: `${breaches}`, targetText: '0' },
        { label: 'Monthly Budget', passed: cost <= 95, currentText: `$${cost.toFixed(0)}`, targetText: '≤ $95/mo' },
      ];
      const passed = checks.every((c) => c.passed);
      const stars = !passed ? 0 : snap.stats.crashes === 0 && cost <= 75 ? 3 : cost <= 85 ? 2 : 1;
      return { checks, passed, stars };
    },
  },
];
