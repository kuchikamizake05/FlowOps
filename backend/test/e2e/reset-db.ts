// Mengosongkan database E2E lalu mengisi akun uji. Dipanggil oleh Playwright sebelum API dijalankan.
import { readFile } from 'node:fs/promises';
import argon2 from 'argon2';
import pg from 'pg';

const url = process.env.E2E_DATABASE_URL;
const password = process.env.E2E_PASSWORD;
if (!url || !password) throw new Error('E2E_DATABASE_URL dan E2E_PASSWORD wajib diisi.');
// Skrip ini menghapus data, jadi hanya mau berjalan pada database yang jelas untuk E2E.
if (!new URL(url).pathname.endsWith('_e2e')) throw new Error('Nama database E2E harus berakhiran "_e2e".');

const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  await db.query(await readFile(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
  await db.query('TRUNCATE users, orders RESTART IDENTITY CASCADE');
  const hash = await argon2.hash(password);
  for (const [id, role] of [['e2e-owner', 'owner'], ['e2e-op1', 'operator'], ['e2e-op2', 'operator']]) {
    await db.query('INSERT INTO users(id,email,role,password_hash) VALUES($1,$2,$3,$4)', [id, `${id}@flowops.test`, role, hash]);
  }
} finally {
  await db.end();
}
