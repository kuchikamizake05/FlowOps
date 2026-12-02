import assert from 'node:assert/strict';
import test from 'node:test';
import { readRuntimeConfig } from '../src/runtime-config.js';

test('hosted memerlukan URL PostgreSQL eksplisit, non-default, dan aman pada pesan error', () => {
  assert.throws(() => readRuntimeConfig({ NODE_ENV: 'production' }), /DATABASE_URL wajib/);
  assert.throws(() => readRuntimeConfig({ FLOWOPS_ENV: 'hosted', DATABASE_URL: 'postgres://user:flowops_password@db/test' }), /tidak valid/);
  assert.throws(() => readRuntimeConfig({ DATABASE_URL: 'https://sensitive-value' }), { message: 'DATABASE_URL tidak valid untuk mode ini.' });
  assert.deepEqual(readRuntimeConfig({}), { port: 3000, databaseConfigured: false });
  assert.deepEqual(readRuntimeConfig({ NODE_ENV: 'production', DATABASE_URL: 'postgres://user:example-only@db/test', PORT: '4000' }), { port: 4000, databaseConfigured: true });
  assert.throws(() => readRuntimeConfig({ PORT: '0' }), /PORT/);
});
