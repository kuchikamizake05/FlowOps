import { OpenRouterTriageProvider } from './triage/openrouter-provider.js';
import argon2 from 'argon2';
import { createApp } from './app.js';
import { SessionStore } from './auth/session-store.js';
import { UserRepository } from './auth/user-repository.js';
import { OrderRepository } from './orders/order-repository.js';
import { PostgresOrderRepository } from './orders/postgres-order-repository.js';
import { PostgresIngestion } from './ingestion/postgres-ingestion.js';
import { closePool, pool } from './database/pool.js';
import { PostgresUserRepository } from './auth/postgres-user-repository.js';
import { PostgresWorkflow } from './workflow/postgres-workflow.js';
import { readRuntimeConfig } from './runtime-config.js';
import { PostgresTriage } from './triage/postgres-triage.js';
import { readTriageConfig } from './triage/config.js';

let config, triageConfig;
try {
  config = readRuntimeConfig(process.env);
  triageConfig = readTriageConfig(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Konfigurasi server tidak valid.');
  process.exit(1);
}
const { databaseConfigured, port } = config;

const ownerPassword = process.env.DEMO_OWNER_PASSWORD ?? 'change-this-owner-password';
const operatorPassword = process.env.DEMO_OPERATOR_PASSWORD ?? 'change-this-operator-password';

const users = databaseConfigured ? new PostgresUserRepository(pool) : new UserRepository([
  { id: 'usr-owner', email: 'owner@flowops.local', role: 'owner', passwordHash: await argon2.hash(ownerPassword) },
  { id: 'usr-operator', email: 'operator@flowops.local', role: 'operator', passwordHash: await argon2.hash(operatorPassword) }
]);

const orders = databaseConfigured ? new PostgresOrderRepository(pool) : new OrderRepository([
  { id: 'ord-001', marketplaceOrderId: 'DEMO-001', assigneeId: 'usr-operator', status: 'needs_action' },
  { id: 'ord-002', marketplaceOrderId: 'DEMO-002', assigneeId: 'usr-owner', status: 'needs_action' }
]);

const workflow = databaseConfigured ? new PostgresWorkflow(pool) : undefined;

const provider = process.env.OPENROUTER_API_KEY ? new OpenRouterTriageProvider(process.env.OPENROUTER_API_KEY) : undefined;
const app = createApp({
  users, sessions: new SessionStore(), orders,
  ingestion: databaseConfigured ? new PostgresIngestion(pool) : undefined,
  workflow,
  triage: workflow ? new PostgresTriage(pool, workflow, triageConfig, provider) : undefined,
  checkDatabase: databaseConfigured ? async () => { await pool.query('SELECT 1 FROM users LIMIT 1'); } : undefined
});
const server = app.listen(port, () => console.log(`FlowOps API berjalan pada port ${port}`));
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  const deadline = setTimeout(() => server.closeAllConnections(), 10_000).unref();
  server.close(async () => {
    clearTimeout(deadline);
    try { await closePool(); }
    catch { process.exitCode = 1; }
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
