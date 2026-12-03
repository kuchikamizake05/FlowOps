import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import argon2 from 'argon2';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { SessionStore } from '../src/auth/session-store.js';
import { UserRepository } from '../src/auth/user-repository.js';
import { PostgresIngestion } from '../src/ingestion/postgres-ingestion.js';
import { PostgresOrderRepository } from '../src/orders/postgres-order-repository.js';
import { OrderRepository, type OrderReader } from '../src/orders/order-repository.js';
import { PostgresWorkflow } from '../src/workflow/postgres-workflow.js';

const url = process.env.TEST_DATABASE_URL;
const NUL = String.fromCharCode(0);

async function setup(dependencies: Partial<Parameters<typeof createApp>[0]> = {}) {
  const users = new UserRepository([
    { id: 'owner-1', email: 'owner@flowops.test', role: 'owner', passwordHash: await argon2.hash('sandi-uji') },
  ]);
  const sessions = new SessionStore();
  const app = createApp({ users, sessions, orders: new OrderRepository([]), ...dependencies });
  const token = sessions.create({ id: 'owner-1', email: 'owner@flowops.test', role: 'owner' }).token;
  return { app, auth: `Bearer ${token}` };
}

test('kegagalan server dicatat dengan route dan kode, tanpa isi data', async () => {
  const orders: OrderReader = {
    findById: async () => { throw Object.assign(new Error('detail rahasia baris'), { code: '57P01' }); },
  };
  const { app, auth } = await setup({ orders });
  const log = mock.method(console, 'error', () => {});
  try {
    const response = await request(app).get('/api/orders/order-pembeli-123').set('Authorization', auth);
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { error: 'Terjadi kesalahan pada server.' });

    assert.equal(log.mock.callCount(), 1);
    const line = String(log.mock.calls[0].arguments[0]);
    assert.deepEqual(JSON.parse(line), { event: 'request_error', method: 'GET', route: '/api/orders/:id', errorCode: '57P01' });
    assert.doesNotMatch(line, /rahasia|pembeli-123|Bearer/);
  } finally {
    log.mock.restore();
  }
});

test('body dan URL yang tidak bisa dibaca dijawab 4xx tanpa log kegagalan server', async () => {
  const { app } = await setup();
  const log = mock.method(console, 'error', () => {});
  try {
    const login = () => request(app).post('/api/auth/login');
    assert.equal((await login().set('Content-Type', 'application/json; charset=tidak-ada').send('{}')).status, 415);
    assert.equal((await login().set('Content-Type', 'application/json').set('Content-Encoding', 'tidak-ada').send('{}')).status, 415);
    assert.equal((await login().set('Content-Type', 'application/json').set('Content-Encoding', 'gzip').send('{}')).status, 400);
    assert.equal((await request(app).get('/api/orders/%E0%A4%A')).status, 400);
    assert.equal(log.mock.callCount(), 0);
  } finally {
    log.mock.restore();
  }
});

test('karakter NUL ditolak sebagai input tidak valid dan tidak menyimpan apa pun', { skip: !url }, async () => {
  const pool = new pg.Pool({ connectionString: url });
  try {
    const { app, auth } = await setup({
      orders: new PostgresOrderRepository(pool),
      ingestion: new PostgresIngestion(pool),
      workflow: new PostgresWorkflow(pool),
    });
    const get = (path: string) => request(app).get(path).set('Authorization', auth);
    assert.equal((await get('/api/orders/%00')).status, 400);
    assert.equal((await get('/api/exceptions?assigneeId=%00')).status, 400);

    const event = {
      sourceEventId: `nul-${Date.now()}`, marketplaceOrderId: `NUL-${Date.now()}`, eventType: 'complaint_received',
      status: 'processing', occurredAt: '2026-10-10T10:00:00Z', complaintText: `rusak${NUL}`,
    };
    const webhook = await request(app).post('/api/ingestion/webhook').set('Authorization', auth).send(event);
    assert.equal(webhook.status, 400);
    assert.equal(webhook.body.fields[0].field, 'complaintText');

    // Preview CSV harus menandai baris yang sama, bukan baru gagal saat disimpan.
    const csv = `source_event_id,marketplace_order_id,event_type,status,occurred_at\nid${NUL},M1,order_created,new,2026-10-10T10:00:00Z`;
    const preview = await request(app).post('/api/ingestion/csv/preview').set('Authorization', auth).set('Content-Type', 'text/csv').send(csv);
    assert.equal(preview.body.invalid, 1);

    const stored = await pool.query('SELECT 1 FROM orders WHERE marketplace_order_id=$1', [event.marketplaceOrderId]);
    assert.equal(stored.rowCount, 0);
  } finally {
    await pool.end();
  }
});
