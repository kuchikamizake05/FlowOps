import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test, { after, before, beforeEach } from 'node:test';
import pg from 'pg';
import { runSchedulerCycle, startScheduler, type CycleResult } from '../src/scheduler/rules-scheduler.js';
import { readSchedulerConfig } from '../src/scheduler/scheduler-config.js';

const url = process.env.TEST_DATABASE_URL;
const schema = `sched_${randomUUID().replaceAll('-', '')}`;
const options = `-c search_path=${schema}`;
let admin: pg.Pool, db: pg.Pool, other: pg.Pool;

before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = new pg.Pool({ connectionString: url, options });
  other = new pg.Pool({ connectionString: url, options });
  await db.query(await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'));
  await db.query(`INSERT INTO users(id,email,role,password_hash) VALUES ('o','owner@sched.test','owner','hash'),('a','a@sched.test','operator','hash')`);
});
beforeEach(async () => {
  if (url) await db.query('TRUNCATE orders CASCADE');
});
after(async () => {
  if (!url) return;
  await db.end();
  await other.end();
  await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin.end();
});

const deadline = new Date('2026-10-10T12:00:00Z');
const minutesBefore = (minutes: number) => () => new Date(deadline.getTime() - minutes * 60_000);
const addOrder = (id: string, status = 'processing', at: Date | null = deadline) =>
  db.query('INSERT INTO orders(id,marketplace_order_id,status,processing_deadline) VALUES($1,$1,$2,$3)', [id, status, at]);
const count = async (table: 'exceptions' | 'notifications' | 'action_logs') =>
  (await db.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n as number;
const cycle = (clock: () => Date, batchSize = 100) => runSchedulerCycle(db, { batchSize, clock });
const empty: CycleResult = { scanned: 0, evaluated: 0, skipped: 0, failed: 0, errorCodes: [] };

test('advancing the clock without ingestion raises, then escalates, at the exact boundaries', { skip: !url }, async () => {
  await addOrder('boundary');
  assert.deepEqual(await cycle(minutesBefore(121)), empty);
  assert.equal(await count('exceptions'), 0);

  assert.equal((await cycle(minutesBefore(120))).evaluated, 1);
  const read = async () => (await db.query('SELECT rule_code,priority,version FROM exceptions')).rows;
  assert.deepEqual(await read(), [{ rule_code: 'EX-01', priority: 'high', version: 1 }]);

  await cycle(minutesBefore(1));
  assert.deepEqual(await read(), [{ rule_code: 'EX-01', priority: 'high', version: 1 }]);
  assert.equal(await count('notifications'), 2);

  await cycle(minutesBefore(0));
  await cycle(minutesBefore(-60));
  assert.deepEqual(await read(), [{ rule_code: 'EX-01', priority: 'critical', version: 2 }]);
  assert.equal(await count('notifications'), 4);
  assert.equal(await count('action_logs'), 0);
});

test('terminal and deadline-free orders are not candidates; handoff deadline is', { skip: !url }, async () => {
  await addOrder('done', 'completed');
  await addOrder('cancelled', 'CANCELLED');
  await addOrder('no-deadline', 'processing', null);
  await addOrder('handoff', 'ready_to_ship', null);
  await db.query(`UPDATE orders SET handoff_deadline=$1 WHERE id='handoff'`, [deadline]);
  assert.equal((await cycle(minutesBefore(30))).scanned, 1);
  assert.deepEqual((await db.query('SELECT order_id,rule_code FROM exceptions')).rows, [{ order_id: 'handoff', rule_code: 'EX-02' }]);
});

test('two workers and a retry create one finding and one notification per recipient', { skip: !url }, async () => {
  for (let i = 0; i < 25; i++) await addOrder(`dup-${String(i).padStart(2, '0')}`);
  const clock = minutesBefore(30);
  const results = await Promise.all([db, other].map(pool => runSchedulerCycle(pool, { batchSize: 4, clock })));
  assert.deepEqual(results.map(r => r.failed), [0, 0]);
  assert.equal((await cycle(clock, 4)).evaluated, 25);
  assert.equal(await count('exceptions'), 25);
  assert.equal(await count('notifications'), 50);
  assert.equal(await count('action_logs'), 0);
  assert.equal((await db.query('SELECT max(version) v FROM exceptions')).rows[0].v, 1);
});

test('an order locked elsewhere is skipped without waiting and picked up later', { skip: !url }, async () => {
  await addOrder('busy');
  await addOrder('free');
  const holder = await other.connect();
  try {
    await holder.query('BEGIN');
    await holder.query(`SELECT 1 FROM orders WHERE id='busy' FOR UPDATE`);
    assert.deepEqual(await cycle(minutesBefore(30)), { ...empty, scanned: 2, evaluated: 1, skipped: 1 });
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
  assert.equal((await cycle(minutesBefore(30))).evaluated, 2);
  assert.equal(await count('exceptions'), 2);
});

test('a failing order rolls back alone, reports only its code, and recovers next cycle', { skip: !url }, async () => {
  for (const id of ['f-1', 'f-2', 'f-3']) await addOrder(id);
  // Gagal saat insert notifikasi, yaitu setelah exception sudah ditulis dalam transaksi.
  await db.query(`CREATE FUNCTION fail_f2() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF (SELECT order_id FROM exceptions WHERE id = NEW.exception_id) = 'f-2' THEN RAISE EXCEPTION 'secret detail'; END IF;
    RETURN NEW; END $$`);
  await db.query('CREATE TRIGGER fail_f2 BEFORE INSERT ON notifications FOR EACH ROW EXECUTE FUNCTION fail_f2()');
  try {
    assert.deepEqual(await cycle(minutesBefore(30), 1), { scanned: 3, evaluated: 2, skipped: 0, failed: 1, errorCodes: ['P0001'] });
    assert.equal(await count('exceptions'), 2);
    assert.equal(await count('notifications'), 4);
  } finally {
    await db.query('DROP TRIGGER fail_f2 ON notifications');
    await db.query('DROP FUNCTION fail_f2');
  }
  assert.equal((await cycle(minutesBefore(30))).failed, 0);
  assert.equal(await count('exceptions'), 3);
  assert.equal(await count('notifications'), 6);
});

test('stop request ends the cycle after the order in progress', { skip: !url }, async () => {
  for (const id of ['s-1', 's-2', 's-3']) await addOrder(id);
  let checks = 0;
  const result = await runSchedulerCycle(db, { batchSize: 10, clock: minutesBefore(30), shouldStop: () => ++checks > 2 });
  assert.equal(result.evaluated, 1);
  assert.equal(await count('exceptions'), 1);
});

test('loop recovers after a failed cycle, never overlaps, and stop waits for work in progress', async () => {
  const logs: Record<string, unknown>[] = [];
  let calls = 0, active = 0, release!: () => void, entered!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const third = new Promise<void>(resolve => { entered = resolve; });
  const scheduler = startScheduler({
    intervalMs: 1,
    log: entry => logs.push(entry),
    runCycle: async () => {
      assert.equal(++active, 1);
      try {
        if (++calls === 1) throw Object.assign(new Error('password=hunter2'), { code: 'ECONNREFUSED' });
        if (calls === 3) { entered(); await blocked; }
        return empty;
      } finally { active--; }
    },
  });
  await third;
  let stopped = false;
  const stopping = scheduler.stop().then(() => { stopped = true; });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(stopped, false);
  release();
  await stopping;
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(calls, 3);
  assert.deepEqual(logs.map(l => l.event), ['scheduler_cycle_failed', 'scheduler_cycle', 'scheduler_cycle']);
  assert.equal(logs[0]!.errorCode, 'ECONNREFUSED');
  assert.ok(!JSON.stringify(logs).includes('hunter2'));
});

test('scheduler configuration has defaults and rejects invalid values', () => {
  assert.deepEqual(readSchedulerConfig({}), { intervalMs: 60_000, batchSize: 100 });
  assert.deepEqual(readSchedulerConfig({ SCHEDULER_INTERVAL_MS: '5000', SCHEDULER_BATCH_SIZE: '7' }), { intervalMs: 5000, batchSize: 7 });
  for (const value of ['', '0', '1.5', 'abc']) {
    assert.throws(() => readSchedulerConfig({ SCHEDULER_INTERVAL_MS: value }), /SCHEDULER_INTERVAL_MS/);
    assert.throws(() => readSchedulerConfig({ SCHEDULER_BATCH_SIZE: value }), /SCHEDULER_BATCH_SIZE/);
  }
});

function startWorker(args: string[]) {
  const target = new URL(url!);
  target.searchParams.set('options', options);
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/worker.ts', ...args], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: target.href, SCHEDULER_INTERVAL_MS: '60000' },
    timeout: 20_000,
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  return { child, closed: once(child, 'close'), output: () => output };
}

test('worker --once evaluates due orders and exits cleanly', { skip: !url }, async () => {
  await addOrder('once-order', 'processing', new Date(Date.now() - 60_000));
  const worker = startWorker(['--once']);
  const [code] = await worker.closed;
  assert.equal(code, 0, worker.output());
  assert.equal(await count('exceptions'), 1);
  assert.ok(!worker.output().includes('once-order'));
});

test('long-running worker stops cleanly on SIGTERM', { skip: !url }, async () => {
  const worker = startWorker([]);
  while (!worker.output().includes('"scheduler_cycle"')) {
    assert.equal(worker.child.exitCode, null, worker.output());
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  worker.child.kill('SIGTERM');
  const [code] = await worker.closed;
  assert.equal(code, 0, worker.output());
  assert.match(worker.output(), /scheduler_stopped/);
});
