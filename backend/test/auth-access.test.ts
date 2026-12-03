import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import argon2 from 'argon2';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { SessionStore } from '../src/auth/session-store.js';
import { UserRepository } from '../src/auth/user-repository.js';
import { OrderRepository } from '../src/orders/order-repository.js';

async function testApp() {
  const passwordHash = await argon2.hash('password-yang-cukup-panjang');
  return createApp({
    users: new UserRepository([
      { id: 'owner-1', email: 'owner@flowops.test', role: 'owner', passwordHash },
      { id: 'operator-1', email: 'operator@flowops.test', role: 'operator', passwordHash },
      { id: 'operator-2', email: 'operator2@flowops.test', role: 'operator', passwordHash }
    ]),
    sessions: new SessionStore(),
    orders: new OrderRepository([
      { id: 'order-owner', assigneeId: 'owner-1' },
      { id: 'order-operator', assigneeId: 'operator-1' }
    ])
  });
}

async function login(app: Awaited<ReturnType<typeof testApp>>, email: string): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ email, password: 'password-yang-cukup-panjang' });
  assert.equal(response.status, 200);
  return response.body.token as string;
}

test('login mengembalikan sesi tanpa password hash', async () => {
  const app = await testApp();
  const response = await request(app).post('/api/auth/login').send({
    email: 'owner@flowops.test', password: 'password-yang-cukup-panjang'
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.user.role, 'owner');
  assert.equal('passwordHash' in response.body.user, false);
});

test('operator tidak dapat membaca order milik pengguna lain', async () => {
  const app = await testApp();
  const token = await login(app, 'operator@flowops.test');
  const response = await request(app).get('/api/orders/order-owner').set('Authorization', `Bearer ${token}`);
  assert.equal(response.status, 403);
});

test('owner dapat membaca seluruh order, operator dapat membaca tugasnya sendiri', async () => {
  const app = await testApp();
  const ownerToken = await login(app, 'owner@flowops.test');
  const operatorToken = await login(app, 'operator@flowops.test');

  const ownerResponse = await request(app).get('/api/orders/order-operator').set('Authorization', `Bearer ${ownerToken}`);
  const operatorResponse = await request(app).get('/api/orders/order-operator').set('Authorization', `Bearer ${operatorToken}`);
  assert.equal(ownerResponse.status, 200);
  assert.equal(operatorResponse.status, 200);
});

test('liveness tetap hidup ketika database gagal dan readiness tidak bocorkan detail', async () => {
  let unavailable = false;
  const app = createApp({
    users: new UserRepository([]), sessions: new SessionStore(), orders: new OrderRepository([]),
    checkDatabase: async () => { if (unavailable) throw new Error('private connection details'); }
  });
  await request(app).get('/ready').expect(200, { status: 'ready' });
  unavailable = true;
  await request(app).get('/health').expect(200, { status: 'ok' });
  await request(app).get('/ready').expect(503, { status: 'unavailable' });
});

test('sesi kedaluwarsa dan tidak persisten lintas instance', (t) => {
  const now = Date.now();
  const clock = t.mock.method(Date, 'now', () => now);
  const store = new SessionStore();
  const user = { id: 'demo', email: 'demo@flowops.test', role: 'owner' as const };
  const { token, expiresAt } = store.create(user);
  assert.deepEqual(store.find(token), user);
  assert.equal(new SessionStore().find(token), null);
  clock.mock.mockImplementation(() => expiresAt);
  assert.equal(store.find(token), null);
});

const PASSWORD = 'password-yang-cukup-panjang';
const attempt = (app: Awaited<ReturnType<typeof testApp>>, email: string, password = 'sandi-salah') =>
  request(app).post('/api/auth/login').send({ email, password }).then(response => response.status);

test('login gagal dibatasi per email tanpa mengunci pengguna lain', async () => {
  const app = await testApp();
  for (let i = 0; i < 10; i++) assert.equal(await attempt(app, 'operator@flowops.test'), 401);

  // Akun yang diserang terkunci, juga dengan sandi benar dan huruf besar berbeda.
  assert.equal(await attempt(app, 'operator@flowops.test'), 429);
  assert.equal(await attempt(app, 'Operator@FlowOps.test', PASSWORD), 429);
  // Pengguna lain di balik alamat IP yang sama tetap bisa masuk.
  assert.equal(await attempt(app, 'owner@flowops.test', PASSWORD), 200);
});

test('login berhasil tidak menghabiskan kuota', async () => {
  const app = await testApp();
  for (let i = 0; i < 12; i++) assert.equal(await attempt(app, 'owner@flowops.test', PASSWORD), 200);
});

test('total login gagal dari satu alamat tetap dibatasi', async () => {
  const app = await testApp();
  for (let i = 0; i < 100; i++) assert.equal(await attempt(app, `tebakan${i}@flowops.test`), 401);
  assert.equal(await attempt(app, 'tebakan-baru@flowops.test'), 429);
});

test('email tidak terdaftar tetap membayar verifikasi Argon2 yang setara', async () => {
  const app = await testApp();
  const verify = mock.method(argon2, 'verify');
  try {
    assert.equal(await attempt(app, 'operator@flowops.test'), 401);
    assert.equal(await attempt(app, 'tidak-ada@flowops.test'), 401);

    assert.equal(verify.mock.callCount(), 2);
    // Parameter biaya hash pengganti harus sama dengan hash akun asli.
    const [known, unknown] = verify.mock.calls.map(call => String(call.arguments[0]).split('$').slice(0, 4).join('$'));
    assert.equal(unknown, known);
  } finally {
    verify.mock.restore();
  }
});
