import { closePool, pool } from './database/pool.js';
import { readRuntimeConfig } from './runtime-config.js';
import { errorCode, runSchedulerCycle, startScheduler } from './scheduler/rules-scheduler.js';
import { readSchedulerConfig } from './scheduler/scheduler-config.js';

const log = (entry: Record<string, unknown>) => console.log(JSON.stringify({ time: new Date().toISOString(), ...entry }));
const args = process.argv.slice(2);
const once = args.includes('--once');

let config;
try {
  if (args.some(arg => arg !== '--once')) throw new Error('Argumen tidak dikenal. Satu-satunya opsi adalah --once.');
  if (!readRuntimeConfig(process.env).databaseConfigured) throw new Error('DATABASE_URL wajib untuk scheduler.');
  config = readSchedulerConfig(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Konfigurasi scheduler tidak valid.');
  process.exit(1);
}
const { intervalMs, batchSize } = config;
pool.on('error', error => log({ event: 'scheduler_pool_error', errorCode: errorCode(error) }));

let stopping = false;
let stopLoop: (() => Promise<void>) | undefined;
const runCycle = (shouldStop: () => boolean) => runSchedulerCycle(pool, { batchSize, shouldStop });

async function shutdown() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 10_000).unref();
  if (!stopLoop) return; // mode --once: siklus berhenti sendiri lalu menutup pool
  await stopLoop();
  await closePool().catch(() => { process.exitCode = 1; });
  log({ event: 'scheduler_stopped' });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

if (once) {
  try {
    const result = await runCycle(() => stopping);
    log({ event: 'scheduler_cycle', ...result });
    if (result.failed) process.exitCode = 1;
  } catch (error) {
    log({ event: 'scheduler_cycle_failed', errorCode: errorCode(error) });
    process.exitCode = 1;
  } finally {
    await closePool();
  }
} else {
  log({ event: 'scheduler_started', intervalMs, batchSize });
  stopLoop = startScheduler({ intervalMs, runCycle, log }).stop;
}
