import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test, { after, before, beforeEach } from 'node:test';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { SessionStore } from '../src/auth/session-store.js';
import { PostgresUserRepository } from '../src/auth/postgres-user-repository.js';
import { PostgresOrderRepository } from '../src/orders/postgres-order-repository.js';
import { readTriageConfig, type TriageConfig } from '../src/triage/config.js';
import { FAKE_OUTPUT, FakeTriageProvider } from '../src/triage/fake-provider.js';
import { PostgresTriage } from '../src/triage/postgres-triage.js';
import { callProvider, type TriageProvider } from '../src/triage/provider.js';
import { parseAiOutput } from '../src/triage/schema.js';
import { PostgresWorkflow } from '../src/workflow/postgres-workflow.js';

const url = process.env.TEST_DATABASE_URL;
const schema = `triage_${randomUUID().replaceAll('-', '')}`;
const config: TriageConfig = { timeoutMs: 200, maxAttempts: 2, dailyLimit: 1000 };
const options = { timeoutMs: 50, maxAttempts: 2, maxOutputTokens: 600 };
const manual = {
  category: 'wrong_item',
  summary: 'Barang yang dikirim salah.',
  urgency: 'medium',
  suggestedAction: 'Cek ulang pesanan.',
  note: 'Dicek operator.',
};
let admin: pg.Pool, db: pg.Pool;

before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}` });
  const sql = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
  await db.query(sql);
  await db.query(sql); // idempotent
  await db.query(`INSERT INTO users(id,email,role,password_hash) VALUES
    ('t-owner','owner@triage.test','owner','hash'),('t-op1','op1@triage.test','operator','hash'),('t-op2','op2@triage.test','operator','hash')`);
});
beforeEach(async () => {
  if (url) await db.query('TRUNCATE orders CASCADE');
});
after(async () => {
  if (!url) return;
  await db.end();
  await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin.end();
});

async function fixture(
  provider: TriageProvider | undefined = new FakeTriageProvider(),
  { complaint = 'Gelas pecah saat diterima.', rule = 'EX-05', limits = config } = {},
) {
  const orderId = `order-${randomUUID()}`;
  await db.query("INSERT INTO orders(id,marketplace_order_id,status) VALUES($1,$1,'return_pending')", [orderId]);
  await db.query(
    `INSERT INTO order_events(order_id,source,source_event_id,event_type,occurred_at,payload)
     VALUES($1,'webhook',$1,'complaint_received',now(),$2)`,
    [orderId, JSON.stringify({ complaintText: complaint })],
  );
  const id: string = String(
    (await db.query(
      "INSERT INTO exceptions(order_id,rule_code,priority,status,reason,assignee_id) VALUES($1,$2,'high','in_progress','complaint','t-op1') RETURNING id",
      [orderId, rule],
    )).rows[0].id,
  );
  const sessions = new SessionStore();
  const token = (name: string, role: 'owner' | 'operator') =>
    `Bearer ${sessions.create({ id: name, email: `${name}@triage.test`, role }).token}`;
  const workflow = new PostgresWorkflow(db);
  // `undefined` selects the default above, so "no provider" is passed as null.
  const triage = new PostgresTriage(db, workflow, limits, provider ?? undefined);
  const app = createApp({
    users: new PostgresUserRepository(db),
    sessions,
    orders: new PostgresOrderRepository(db),
    workflow,
    triage,
  });
  const owner = token('t-owner', 'owner');
  const op1 = token('t-op1', 'operator');
  const op2 = token('t-op2', 'operator');
  const path = `/api/exceptions/${id}`;
  const analyze = (auth = op1, expectedVersion = 1) =>
    request(app).post(`${path}/triage`).set('Authorization', auth).send({ expectedVersion });
  const correct = (expectedVersion: number, auth = op1) =>
    request(app).patch(`${path}/triage`).set('Authorization', auth).send({ ...manual, expectedVersion });
  const logs = async () =>
    (await db.query('SELECT action,actor_id,note,before_state,after_state FROM action_logs WHERE exception_id=$1 ORDER BY id', [id])).rows;
  return { app, id, path, owner, op1, op2, analyze, correct, logs };
}

const noProvider = null as unknown as TriageProvider;

test('output schema rejects broken, incomplete, extra and oversized answers', () => {
  assert.deepEqual(parseAiOutput(JSON.stringify(FAKE_OUTPUT)), FAKE_OUTPUT);
  for (const raw of [
    '{not json',
    '[]',
    JSON.stringify({ ...FAKE_OUTPUT, urgency: 'critical' }),
    JSON.stringify({ ...FAKE_OUTPUT, confidence: 1.1 }),
    JSON.stringify({ ...FAKE_OUTPUT, refund: true }),
    JSON.stringify({ ...FAKE_OUTPUT, summary: 'x'.repeat(501) }),
    ' '.repeat(5000) + JSON.stringify(FAKE_OUTPUT),
  ]) assert.equal(parseAiOutput(raw), null, raw.slice(0, 60));
});

test('provider calls time out, abort, and retry a bounded number of times', async () => {
  const hanging = new FakeTriageProvider(() => new Promise<string>(() => {}));
  assert.deepEqual(await callProvider(hanging, 'x', options), { ok: false, errorCode: 'timeout' });
  assert.equal(hanging.requests.length, 2);
  assert.ok(hanging.requests.every(r => r.signal.aborted));

  const down = new FakeTriageProvider(() => { throw new Error('secret-key'); });
  assert.deepEqual(await callProvider(down, 'x', options), { ok: false, errorCode: 'unavailable' });
  assert.equal(down.requests.length, 2);

  let calls = 0;
  const flaky = new FakeTriageProvider(() => (++calls === 1 ? 'oops' : JSON.stringify(FAKE_OUTPUT)));
  assert.equal((await callProvider(flaky, 'x', options)).ok, true);
});

test('config has safe defaults and rejects out-of-range values', () => {
  assert.deepEqual(readTriageConfig({}), { timeoutMs: 15000, maxAttempts: 2, dailyLimit: 200 });
  assert.throws(() => readTriageConfig({ AI_MAX_ATTEMPTS: '10' }));
});

test('successful analysis is stored, audited and leaves status and priority alone', { skip: !url }, async () => {
  const provider = new FakeTriageProvider();
  const f = await fixture(provider);
  const response = await f.analyze();
  assert.equal(response.status, 200);
  const { exception } = response.body;
  assert.deepEqual([exception.status, exception.priority, exception.assigneeId, exception.version], ['in_progress', 'high', 't-op1', 2]);
  assert.equal(exception.triage.source, 'ai');
  assert.equal(exception.triage.urgency, 'high');
  assert.equal(exception.triage.needsReview, false);
  assert.deepEqual(exception.triage.analysis, { status: 'succeeded', errorCode: null, provider: 'fake', model: 'fake-1' });
  const detail = await request(f.app).get(f.path).set('Authorization', f.owner);
  assert.deepEqual(detail.body.exception.triage, exception.triage);
  const [log] = await f.logs();
  assert.deepEqual([log.action, log.actor_id], ['triage_analyzed', 't-op1']);
  assert.equal(log.before_state.triage.source, null);
  assert.equal(log.after_state.triage.category, 'damaged_item');

  // Same complaint again: no second provider call.
  assert.equal((await f.analyze(f.op1, 2)).status, 200);
  assert.equal(provider.requests.length, 1);
});

test('low confidence is flagged for manual review', { skip: !url }, async () => {
  const f = await fixture(new FakeTriageProvider(() => JSON.stringify({ ...FAKE_OUTPUT, confidence: 0.2 })));
  assert.equal((await f.analyze()).body.exception.triage.needsReview, true);
});

for (const [name, respond, errorCode] of [
  ['provider failure', () => { throw new Error('key=secret'); }, 'unavailable'],
  ['timeout', () => new Promise<string>(() => {}), 'timeout'],
  ['invalid output', () => '{broken', 'invalid_output'],
] as const) {
  test(`${name} is persisted without blocking the manual workflow`, { skip: !url }, async () => {
    const f = await fixture(new FakeTriageProvider(respond));
    const response = await f.analyze();
    assert.equal(response.status, 200);
    assert.equal(response.body.exception.version, 1);
    assert.equal(response.body.exception.triage.source, null);
    assert.equal(response.body.exception.triage.analysis.errorCode, errorCode);
    const logs = await f.logs();
    assert.deepEqual(logs.map(l => l.action), ['triage_failed']);
    assert.ok(!JSON.stringify(logs).includes('secret'));
    const resolved = await request(f.app).patch(`${f.path}/status`).set('Authorization', f.op1)
      .send({ status: 'resolved', note: 'Ditangani manual.', expectedVersion: 1 });
    assert.equal(resolved.status, 200);
  });
}

test('key and complaint text never reach logs or error responses', { skip: !url }, async t => {
  const written: unknown[] = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    t.mock.method(console, method, (...args: unknown[]) => { written.push(args); });
  }
  const f = await fixture(new FakeTriageProvider(({ complaintText }) => {
    throw new Error(`api-key-123 ${complaintText}`);
  }), { complaint: 'rahasia-pembeli 08123' });
  const response = await f.analyze();
  const exposed = JSON.stringify([written, response.body, await f.logs()]);
  assert.ok(!exposed.includes('api-key-123'));
  assert.ok(!exposed.includes('rahasia-pembeli'));
});

test('an answer arriving after resolution is discarded', { skip: !url }, async () => {
  let f: Awaited<ReturnType<typeof fixture>>;
  f = await fixture(new FakeTriageProvider(async () => {
    await db.query("UPDATE exceptions SET status='resolved' WHERE id=$1", [f.id]);
    return JSON.stringify(FAKE_OUTPUT);
  }));
  const { triage } = (await f.analyze()).body.exception;
  assert.deepEqual([triage.source, triage.analysis], [null, null]);
});

test('access is limited to the owner and the assigned operator', { skip: !url }, async () => {
  const provider = new FakeTriageProvider();
  const f = await fixture(provider);
  assert.equal((await request(f.app).post(`${f.path}/triage`).send({ expectedVersion: 1 })).status, 401);
  assert.equal((await f.analyze(f.op2)).status, 403);
  assert.equal((await f.correct(1, f.op2)).status, 403);
  await db.query("UPDATE exceptions SET assignee_id=NULL,status='open' WHERE id=$1", [f.id]);
  assert.equal((await f.analyze(f.op1)).status, 403);
  assert.equal(provider.requests.length, 0);
  assert.equal((await f.analyze(f.owner)).status, 200);
});

test('stale version, resolved, non-complaint and missing text are rejected', { skip: !url }, async () => {
  const f = await fixture();
  assert.equal((await f.analyze(f.op1, 9)).status, 409);
  assert.equal((await f.correct(9)).status, 409);
  await db.query("UPDATE exceptions SET status='resolved' WHERE id=$1", [f.id]);
  assert.equal((await f.analyze()).status, 409);
  assert.equal((await f.correct(1)).status, 409);
  assert.equal((await (await fixture(undefined, { rule: 'EX-01' })).analyze()).status, 409);
  assert.equal((await (await fixture(undefined, { complaint: '' })).analyze()).status, 409);
});

test('manual correction works without a provider and AI never overwrites it', { skip: !url }, async () => {
  const f = await fixture(noProvider);
  assert.equal((await f.analyze()).status, 503);
  const response = await f.correct(1);
  assert.equal(response.status, 200);
  const { triage, version } = response.body.exception;
  assert.deepEqual([triage.source, triage.category, triage.correctedBy, triage.confidence, version], ['manual', 'wrong_item', 't-op1', null, 2]);
  const [log] = await f.logs();
  assert.deepEqual([log.action, log.note, log.before_state.triage], ['triage_corrected', manual.note, null]);

  const withProvider = new PostgresTriage(db, new PostgresWorkflow(db), config, new FakeTriageProvider());
  await assert.rejects(
    withProvider.analyze({ id: 't-op1', email: 'op1@triage.test', role: 'operator' }, f.id, 2),
    { status: 409 },
  );
});

test('duplicate request is refused and a late answer cannot replace a correction', { skip: !url }, async () => {
  let release!: (value: string) => void;
  let started!: () => void;
  const running = new Promise<void>(resolve => (started = resolve));
  const provider = new FakeTriageProvider(() => new Promise<string>(resolve => { release = resolve; started(); }));
  const f = await fixture(provider, { limits: { ...config, timeoutMs: 5000 } });
  const first = f.analyze().then(r => r);
  await running;
  assert.equal((await f.analyze()).status, 409);
  assert.equal((await f.correct(1)).status, 200);
  release(JSON.stringify(FAKE_OUTPUT));
  assert.equal((await first).body.exception.triage.source, 'manual');
  assert.equal(provider.requests.length, 1);
  assert.deepEqual((await f.logs()).map(l => l.action), ['triage_corrected']);
});

test('daily limit stops further provider calls', { skip: !url }, async () => {
  const provider = new FakeTriageProvider();
  const limits = { ...config, dailyLimit: 1 };
  assert.equal((await (await fixture(provider, { limits })).analyze()).status, 200);
  assert.equal((await (await fixture(provider, { limits })).analyze()).status, 429);
  assert.equal(provider.requests.length, 1);
});

test('correction input is validated strictly', { skip: !url }, async () => {
  const f = await fixture();
  for (const body of [{ ...manual }, { ...manual, expectedVersion: 1, priority: 'low' }, { ...manual, expectedVersion: 1, category: 'refund' }]) {
    const response = await request(f.app).patch(`${f.path}/triage`).set('Authorization', f.op1).send(body);
    assert.equal(response.status, 400);
  }
});

if (process.env.RUN_TRIAGE_EVAL === '1') {
  test('live OpenRouter evaluation through triage API', async () => {
    assert.ok(url && process.env.OPENROUTER_API_KEY);
    const { OpenRouterTriageProvider } = await import('../src/triage/openrouter-provider.js');
    const provider = new OpenRouterTriageProvider(process.env.OPENROUTER_API_KEY);
    const cases = JSON.parse(await readFile(new URL('../examples/triage-eval-v2.json', import.meta.url), 'utf8').then(s => s.replace(/^\uFEFF/, '')));
    for (const [id, complaint] of cases) {
      const f = await fixture(provider, { complaint, limits: { ...config, timeoutMs: 15000, maxAttempts: 1 } });
      const start = performance.now();
      const res = await f.analyze();
      const ms = Math.round(performance.now() - start);
      assert.equal(res.status, 200);
      const actual = res.body.exception.triage;
      const detail = await request(f.app).get(f.path).set('Authorization', f.owner);
      assert.deepEqual(detail.body.exception.triage, actual);
      console.log('EVAL46', JSON.stringify({ id, ms, actual }));
    }
  });
}
