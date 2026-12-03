// Alur bisnis MVP lewat HTTP: login asli, ingestion, rules, antrean, workflow, audit, inbox, triage.
// Kasus rinci per modul ada di berkas tes lain; di sini yang diuji adalah sambungannya.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test, { after, before, beforeEach } from 'node:test';
import argon2 from 'argon2';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { SessionStore } from '../src/auth/session-store.js';
import { PostgresUserRepository } from '../src/auth/postgres-user-repository.js';
import { PostgresOrderRepository } from '../src/orders/postgres-order-repository.js';
import { PostgresIngestion } from '../src/ingestion/postgres-ingestion.js';
import { PostgresWorkflow } from '../src/workflow/postgres-workflow.js';
import { PostgresTriage } from '../src/triage/postgres-triage.js';
import { FakeTriageProvider } from '../src/triage/fake-provider.js';
import { runSchedulerCycle } from '../src/scheduler/rules-scheduler.js';

const url = process.env.TEST_DATABASE_URL;
const schema = `mvp_flow_${randomUUID().replaceAll('-', '')}`;
const password = 'integration-only-password';
let admin: pg.Pool, db: pg.Pool;

before(async () => {
  if (!url) return;
  admin = new pg.Pool({ connectionString: url });
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, application_name: schema });
  await db.query(await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'));
  const hash = await argon2.hash(password);
  for (const [id, role] of [['owner', 'owner'], ['op1', 'operator'], ['op2', 'operator']]) {
    await db.query('INSERT INTO users(id,email,role,password_hash) VALUES($1,$2,$3,$4)', [id, `${id}@flow.test`, role, hash]);
  }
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

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const webhook = (order: string, extra: Record<string, unknown> = {}) => ({
  sourceEventId: `evt-${order}`, marketplaceOrderId: order, eventType: 'order_updated',
  status: 'processing', occurredAt: minutesFromNow(-5), ...extra,
});
const count = async (table: 'orders' | 'order_events' | 'exceptions' | 'action_logs' | 'notifications') =>
  (await db.query(`SELECT count(*)::int n FROM ${table}`)).rows[0].n as number;

async function start() {
  const workflow = new PostgresWorkflow(db);
  const failing = new FakeTriageProvider(() => { throw new Error('provider down'); });
  const app = createApp({
    users: new PostgresUserRepository(db),
    sessions: new SessionStore(),
    orders: new PostgresOrderRepository(db),
    ingestion: new PostgresIngestion(db),
    workflow,
    triage: new PostgresTriage(db, workflow, { timeoutMs: 200, maxAttempts: 2, dailyLimit: 100 }, failing),
  });

  const login = async (name: string) => {
    const response = await request(app).post('/api/auth/login').send({ email: `${name}@flow.test`, password });
    assert.equal(response.status, 200, `login ${name}`);
    const auth = `Bearer ${response.body.token}`;
    return {
      get: (path: string) => request(app).get(path).set('Authorization', auth),
      post: (path: string, body: object) => request(app).post(path).set('Authorization', auth).send(body),
      patch: (path: string, body: object) => request(app).patch(path).set('Authorization', auth).send(body),
      csv: (body: string) => request(app).post('/api/ingestion/csv').set('Authorization', auth).set('Content-Type', 'text/csv').send(body),
    };
  };

  return { app, owner: await login('owner'), op1: await login('op1'), op2: await login('op2') };
}

type Client = Awaited<ReturnType<typeof start>>['owner'];

async function queue(client: Client) {
  const response = await client.get('/api/exceptions?pageSize=100');
  assert.equal(response.status, 200);
  return response.body.items as { id: string; orderId: string; marketplaceOrderId: string; ruleCode: string; status: string; version: number; assigneeId: string | null }[];
}

async function find(client: Client, order: string) {
  const item = (await queue(client)).find(e => e.marketplaceOrderId === order);
  assert.ok(item, `exception untuk ${order} ada di antrean`);
  return item;
}

const inbox = async (client: Client) => (await client.get('/api/notifications?pageSize=100')).body.items as { id: string; exceptionId: string; kind: string }[];

test('CSV dan webhook sampai resolved, dengan audit, inbox, dan penolakan akses silang', { skip: !url }, async () => {
  const { app, owner, op1, op2 } = await start();

  assert.equal((await request(app).post('/api/auth/login').send({ email: 'op1@flow.test', password: 'salah' })).status, 401);
  assert.equal((await request(app).get('/api/exceptions')).status, 401);

  const csv = [
    'source_event_id,marketplace_order_id,event_type,status,occurred_at,processing_deadline',
    `csv-1,FLOW-CSV,order_updated,processing,${minutesFromNow(-5)},${minutesFromNow(45)}`,
  ].join('\n');
  assert.equal((await op1.csv(csv)).status, 403);
  assert.equal((await op1.post('/api/ingestion/webhook', webhook('FLOW-HOOK'))).status, 403);
  assert.equal(await count('orders'), 0);

  assert.equal((await owner.csv(csv)).body.accepted, 1);
  const hook = webhook('FLOW-HOOK', { status: 'cancellation_pending' });
  assert.equal((await owner.post('/api/ingestion/webhook', hook)).body.accepted, 1);

  assert.deepEqual((await queue(owner)).map(e => [e.marketplaceOrderId, e.ruleCode]).sort(), [['FLOW-CSV', 'EX-01'], ['FLOW-HOOK', 'EX-03']]);
  const first = await find(op1, 'FLOW-CSV');
  const second = await find(owner, 'FLOW-HOOK');

  // Dua operator berebut exception yang sama: tepat satu menang.
  const claims = await Promise.all([op1, op2].map(c => c.post(`/api/exceptions/${first.id}/claim`, { expectedVersion: 1 })));
  assert.deepEqual(claims.map(r => r.status).sort(), [200, 409]);
  const won = claims[0].status === 200 ? 0 : 1;
  const [winner, loser] = won === 0 ? [op1, op2] : [op2, op1];
  const [winnerId, loserId] = won === 0 ? ['op1', 'op2'] : ['op2', 'op1'];
  const claimed = claims[won].body.exception;
  assert.deepEqual([claimed.status, claimed.assigneeId, claimed.version], ['in_progress', winnerId, 2]);

  // Owner menugaskan exception kedua ke operator yang kalah.
  assert.equal((await winner.patch(`/api/exceptions/${second.id}/assignee`, { assigneeId: winnerId, expectedVersion: 1 })).status, 403);
  const assigned = await owner.patch(`/api/exceptions/${second.id}/assignee`, { assigneeId: loserId, expectedVersion: 1 });
  assert.equal(assigned.status, 200);

  // Akses silang: operator lain tidak boleh membaca atau mengubah, dan tidak melihatnya di antrean.
  const path = `/api/exceptions/${first.id}`;
  // Thunk: supertest membuka server saat request dibuat, jadi buat satu per satu agar kegagalan tidak menggantung.
  for (const [name, send] of [
    ['detail', () => loser.get(path)],
    ['audit', () => loser.get(`${path}/actions`)],
    ['order', () => loser.get(`/api/orders/${first.orderId}`)],
    ['status', () => loser.patch(`${path}/status`, { status: 'resolved', note: 'bukan tugas saya', expectedVersion: 2 })],
    ['triage', () => loser.patch(`${path}/triage`, { category: 'other', summary: 'x', urgency: 'low', suggestedAction: 'x', note: 'x', expectedVersion: 2 })],
  ] as const) {
    assert.equal((await send()).status, 403, name);
  }
  assert.deepEqual((await queue(loser)).map(e => e.id), [second.id]);

  // Versi basi ditolak; versi terbaru berhasil.
  assert.equal((await winner.patch(`${path}/status`, { status: 'resolved', note: 'Paket sudah dikemas.', expectedVersion: 1 })).status, 409);
  const resolved = await winner.patch(`${path}/status`, { status: 'resolved', note: 'Paket sudah dikemas.', expectedVersion: 2 });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.exception.status, 'resolved');

  const audit = (await owner.get(`${path}/actions`)).body.items;
  assert.deepEqual(audit.map((a: any) => [a.action, a.actorId, a.note]), [
    ['claim', winnerId, null],
    ['status_change', winnerId, 'Paket sudah dikemas.'],
  ]);

  // Inbox hanya berisi milik penerima.
  const loserInbox = await inbox(loser);
  assert.ok(loserInbox.some(n => n.exceptionId === second.id && n.kind === 'assign'));
  const winnerInbox = await inbox(winner);
  assert.ok(winnerInbox.some(n => n.exceptionId === first.id && n.kind === 'claim'));
  assert.ok((await inbox(owner)).some(n => n.exceptionId === first.id && n.kind === 'new'));
  assert.equal((await winner.patch(`/api/notifications/${loserInbox[0].id}/read`, {})).status, 404);
  assert.equal((await loser.patch(`/api/notifications/${loserInbox[0].id}/read`, {})).status, 200);
});

// Promise.all saja tidak menjamin kedua claim tumpang tindih. Di sini baris ditahan dari koneksi lain
// sampai keduanya antre, sehingga hilangnya FOR UPDATE selalu terdeteksi.
test('dua claim yang benar-benar bersamaan tetap hanya satu yang menang', { skip: !url }, async () => {
  const { owner, op1, op2 } = await start();
  await owner.post('/api/ingestion/webhook', webhook('FLOW-RACE', { status: 'cancellation_pending' }));
  const { id } = await find(owner, 'FLOW-RACE');

  const holder = await db.connect();
  let claims: Promise<request.Response[]>;
  try {
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM exceptions WHERE id=$1 FOR UPDATE', [id]);
    claims = Promise.all([op1, op2].map(c => c.post(`/api/exceptions/${id}/claim`, { expectedVersion: 1 })));
    const waiting = async () => (await admin.query(
      "SELECT count(*)::int n FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'", [schema],
    )).rows[0].n as number;
    const deadline = Date.now() + 3000;
    while (await waiting() < 2) {
      assert.ok(Date.now() < deadline, 'kedua claim harus antre pada kunci baris');
      await new Promise(resolve => setTimeout(resolve, 20));
    }
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }

  assert.deepEqual((await claims).map(r => r.status).sort(), [200, 409]);
  assert.equal(await count('action_logs'), 1);
});

test('replay dan event terlambat tidak menggandakan kerja atau membuka lagi yang sudah resolved', { skip: !url }, async () => {
  const { owner, op1 } = await start();
  const event = webhook('FLOW-REPLAY', { status: 'cancellation_pending' });
  await owner.post('/api/ingestion/webhook', event);
  const found = await find(op1, 'FLOW-REPLAY');
  await op1.post(`/api/exceptions/${found.id}/claim`, { expectedVersion: 1 });
  assert.equal((await op1.patch(`/api/exceptions/${found.id}/status`, { status: 'resolved', note: 'Pembatalan disetujui.', expectedVersion: 2 })).status, 200);

  const totals = () => Promise.all((['order_events', 'exceptions', 'action_logs', 'notifications'] as const).map(count));
  const before = await totals();

  const replay = await owner.post('/api/ingestion/webhook', event);
  assert.deepEqual([replay.status, replay.body.accepted, replay.body.duplicates], [200, 0, 1]);
  assert.deepEqual(await totals(), before);

  assert.equal((await owner.post('/api/ingestion/webhook', { ...event, status: 'shipped' })).status, 409);
  assert.deepEqual(await totals(), before);

  const late = await owner.post('/api/ingestion/webhook', webhook('FLOW-REPLAY', { sourceEventId: 'evt-late', occurredAt: minutesFromNow(-60) }));
  assert.deepEqual([late.body.accepted, late.body.stale], [1, 1]);
  const detail = await owner.get(`/api/orders/${found.orderId}`);
  assert.equal(detail.body.order.status, 'cancellation_pending');
  assert.deepEqual((await queue(owner)).map(e => [e.id, e.status]), [[found.id, 'resolved']]);
});

test('tenggat yang mendekat tanpa event baru masuk antrean lewat scheduler', { skip: !url }, async () => {
  const { owner, op1 } = await start();
  await owner.post('/api/ingestion/webhook', webhook('FLOW-CLOCK', { processingDeadline: minutesFromNow(180) }));
  assert.deepEqual(await queue(op1), []);

  const cycle = () => runSchedulerCycle(db, { batchSize: 100, clock: () => new Date(minutesFromNow(120)) });
  assert.equal((await cycle()).failed, 0);
  const found = await find(op1, 'FLOW-CLOCK');
  assert.equal(found.ruleCode, 'EX-01');
  assert.ok((await inbox(op1)).some(n => n.exceptionId === found.id && n.kind === 'new'));

  const notifications = await count('notifications');
  await cycle();
  assert.equal(await count('exceptions'), 1);
  assert.equal(await count('notifications'), notifications);
});

test('AI gagal tidak menghalangi koreksi manual dan penyelesaian komplain', { skip: !url }, async () => {
  const { owner, op1 } = await start();
  await owner.post('/api/ingestion/webhook', webhook('FLOW-AI', {
    eventType: 'complaint_received', status: 'shipped', complaintText: 'Barang pecah saat diterima.',
  }));
  const found = await find(op1, 'FLOW-AI');
  assert.equal(found.ruleCode, 'EX-05');
  const path = `/api/exceptions/${found.id}`;
  await op1.post(`${path}/claim`, { expectedVersion: 1 });

  const analyzed = await op1.post(`${path}/triage`, { expectedVersion: 2 });
  assert.equal(analyzed.status, 200);
  assert.equal(analyzed.body.exception.version, 2);
  assert.equal(analyzed.body.exception.triage.source, null);
  assert.equal(analyzed.body.exception.triage.analysis.status, 'failed');

  const corrected = await op1.patch(`${path}/triage`, {
    category: 'damaged_item', summary: 'Barang pecah.', urgency: 'high',
    suggestedAction: 'Minta foto bukti.', note: 'Diisi manual.', expectedVersion: 2,
  });
  assert.equal(corrected.status, 200);
  assert.equal(corrected.body.exception.triage.source, 'manual');

  assert.equal((await op1.patch(`${path}/status`, { status: 'resolved', note: 'Pembeli sudah dibalas.', expectedVersion: 3 })).status, 200);
  const audit = (await owner.get(`${path}/actions`)).body.items;
  assert.deepEqual(audit.map((a: any) => a.action), ['claim', 'triage_failed', 'triage_corrected', 'status_change']);
});
