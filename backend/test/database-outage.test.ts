import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL;

/** Terputus seperti saat PostgreSQL di-restart: server mengakhiri backend milik aplikasi. */
async function terminate(applicationName: string): Promise<number> {
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  try {
    const result = await admin.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name=$1',
      [applicationName],
    );
    return result.rowCount ?? 0;
  } finally {
    await admin.end();
  }
}

function tagged(applicationName: string): string {
  const target = new URL(url!);
  target.searchParams.set('application_name', applicationName);
  return target.href;
}

async function freePort(): Promise<number> {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  return port;
}

test('API tetap hidup dan pulih setelah koneksi database idle diputus', { skip: !url }, async () => {
  const name = `outage-${randomUUID()}`;
  const port = await freePort();
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: tagged(name), PORT: String(port), OPENROUTER_API_KEY: '' },
    timeout: 30_000,
  });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  const closed = once(child, 'close');
  const ready = () => fetch(`http://127.0.0.1:${port}/ready`).then(response => response.status, () => 0);

  try {
    while (await ready() !== 200) {
      assert.equal(child.exitCode, null, output);
      await sleep(50);
    }
    assert.ok(await terminate(name) > 0);
    await sleep(500);

    assert.equal(child.exitCode, null, output);
    assert.equal(await ready(), 200, output);
    assert.match(output, /"event":"db_pool_error","errorCode":"57P01"/);
    assert.ok(!output.includes(new URL(url!).password), 'log tidak boleh memuat password database');
  } finally {
    child.kill('SIGTERM');
    await closed;
  }
});

test('koneksi yang putus di tengah transaksi gagal sebagai error biasa, pool tetap dipakai', { skip: !url }, async () => {
  const name = `outage-${randomUUID()}`;
  process.env.DATABASE_URL = tagged(name);
  const { pool, closePool } = await import('../src/database/pool.js');
  try {
    const client = await pool.connect();
    await client.query('BEGIN');
    assert.equal(await terminate(name), 1);
    await sleep(500);
    await assert.rejects(client.query('SELECT 1'));
    client.release();

    assert.equal((await pool.query('SELECT 1 AS n')).rows[0].n, 1);
  } finally {
    await closePool();
  }
});
