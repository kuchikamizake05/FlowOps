import { createHash, randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { PublicUser } from '../auth/user-repository.js';
import { InputError } from '../ingestion/input.js';
import type { WorkflowStore } from '../workflow/types.js';
import type { TriageConfig } from './config.js';
import { callProvider, type ProviderOutcome, type TriageProvider } from './provider.js';
import { readTriage } from './read-triage.js';
import { MAX_INPUT_CHARS, MAX_OUTPUT_TOKENS, type TriageFields } from './schema.js';
import type { TriagedException, TriageStore } from './types.js';

interface LockedException {
  status: string;
  assigneeId: string | null;
  version: number;
  ruleCode: string;
  orderId: string;
}

async function lock(client: pg.PoolClient, id: string): Promise<LockedException> {
  const result = await client.query(
    'SELECT status,assignee_id AS "assigneeId",version,rule_code AS "ruleCode",order_id AS "orderId" FROM exceptions WHERE id=$1 FOR UPDATE',
    [id],
  );
  if (!result.rowCount) throw new InputError('Exception not found.', 404);
  return result.rows[0];
}

function assertWritable(user: PublicUser, row: LockedException, expectedVersion: number) {
  if (user.role === 'operator' && row.assigneeId !== user.id)
    throw new InputError(row.assigneeId ? 'Access denied.' : 'Claim before triage.', 403);
  if (row.version !== expectedVersion) throw new InputError('Exception has changed.', 409);
  if (row.status === 'resolved') throw new InputError('Resolved exception is immutable.', 409);
  if (row.ruleCode !== 'EX-05') throw new InputError('Triage is only available for complaint exceptions.', 409);
}

async function snapshot(client: pg.PoolClient, id: string, row: LockedException) {
  const triage = await readTriage(client, id);
  return {
    status: row.status,
    assigneeId: row.assigneeId,
    version: row.version,
    triage: triage && {
      source: triage.source,
      category: triage.category,
      summary: triage.summary,
      urgency: triage.urgency,
      suggestedAction: triage.suggestedAction,
      confidence: triage.confidence,
      analysis: triage.analysis,
    },
  };
}

async function audit(client: pg.PoolClient, id: string, actorId: string, action: string, note: string | null, before: object, after: object) {
  await client.query(
    'INSERT INTO action_logs(exception_id,actor_id,action,note,before_state,after_state) VALUES ($1,$2,$3,$4,$5,$6)',
    [id, actorId, action, note, JSON.stringify(before), JSON.stringify(after)],
  );
}

async function bumpVersion(client: pg.PoolClient, id: string) {
  await client.query('UPDATE exceptions SET version=version+1,updated_at=now() WHERE id=$1', [id]);
}

export class PostgresTriage implements TriageStore {
  constructor(
    private readonly pool: pg.Pool,
    private readonly workflow: Pick<WorkflowStore, 'detail'>,
    private readonly config: TriageConfig,
    private readonly provider?: TriageProvider,
  ) {}

  private async transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private async response(user: PublicUser, id: string) {
    return (await this.workflow.detail(user, id)) as TriagedException;
  }

  async analyze(user: PublicUser, id: string, expectedVersion: number) {
    const provider = this.provider;
    // A crashed process leaves 'pending' behind; allow a takeover once it cannot still be running.
    const staleMs = this.config.timeoutMs * this.config.maxAttempts + 30_000;
    const job = await this.transaction(async client => {
      const row = await lock(client, id);
      assertWritable(user, row, expectedVersion);
      if (!provider) throw new InputError('AI belum dikonfigurasi. Isi triage secara manual.', 503);
      const complaint = await client.query(
        `SELECT payload->>'complaintText' AS text FROM order_events
         WHERE order_id=$1 AND coalesce(payload->>'complaintText','') <> ''
         ORDER BY occurred_at DESC,id DESC LIMIT 1`,
        [row.orderId],
      );
      if (!complaint.rowCount) throw new InputError('No complaint text to analyze.', 409);
      const text = String(complaint.rows[0].text).slice(0, MAX_INPUT_CHARS);
      const hash = createHash('sha256').update(text).digest('hex');
      const current = (await client.query('SELECT * FROM exception_triage WHERE exception_id=$1', [id])).rows[0];
      if (current?.source === 'manual') throw new InputError('Triage was already corrected manually.', 409);
      if (current?.analysis_status === 'pending' && Date.now() - current.started_at.getTime() < staleMs)
        throw new InputError('Analysis is already running.', 409);
      if (current?.analysis_status === 'succeeded' && current.input_hash === hash) return null;
      // Serialize the quota check across exceptions.
      await client.query('SELECT pg_advisory_xact_lock(150015)');
      const used = await client.query(
        `SELECT (SELECT count(*) FROM action_logs WHERE action IN ('triage_analyzed','triage_failed') AND created_at > now() - interval '24 hours')
              + (SELECT count(*) FROM exception_triage WHERE analysis_status='pending' AND started_at > now() - interval '24 hours' AND exception_id <> $1) AS n`,
        [id],
      );
      if (Number(used.rows[0].n) >= this.config.dailyLimit) throw new InputError('Daily analysis limit reached.', 429);
      const requestId = randomUUID();
      await client.query(
        `INSERT INTO exception_triage(exception_id,analysis_status,provider,model,request_id,started_at)
         VALUES ($1,'pending',$2,$3,$4,now())
         ON CONFLICT(exception_id) DO UPDATE SET analysis_status='pending',error_code=NULL,provider=$2,model=$3,
           request_id=$4,started_at=now(),updated_at=now()`,
        [id, provider.name, provider.model, requestId],
      );
      return { requestId, text, hash, provider };
    });
    if (!job) return this.response(user, id);

    const outcome = await callProvider(job.provider, job.text, { ...this.config, maxOutputTokens: MAX_OUTPUT_TOKENS });
    await this.save(user, id, job.requestId, job.hash, outcome);
    return this.response(user, id);
  }

  private async save(user: PublicUser, id: string, requestId: string, hash: string, outcome: ProviderOutcome) {
    await this.transaction(async client => {
      const row = await lock(client, id);
      const owned = await client.query('SELECT 1 FROM exception_triage WHERE exception_id=$1 AND request_id=$2', [id, requestId]);
      // A manual correction or a takeover happened while waiting: discard this answer.
      if (!owned.rowCount) return;
      if (row.status === 'resolved') {
        await client.query("UPDATE exception_triage SET analysis_status=NULL,request_id=NULL,updated_at=now() WHERE exception_id=$1", [id]);
        return;
      }
      const before = await snapshot(client, id, row);
      if (outcome.ok) {
        const { category, summary, urgency, suggestedAction, confidence } = outcome.output;
        await client.query(
          `UPDATE exception_triage SET source='ai',category=$2,summary=$3,urgency=$4,suggested_action=$5,confidence=$6,
             input_hash=$7,analysis_status='succeeded',error_code=NULL,request_id=NULL,updated_at=now() WHERE exception_id=$1`,
          [id, category, summary, urgency, suggestedAction, confidence, hash],
        );
        await bumpVersion(client, id);
      } else {
        // Keep any earlier result and the version, so manual work is not interrupted.
        await client.query(
          "UPDATE exception_triage SET analysis_status='failed',error_code=$2,request_id=NULL,updated_at=now() WHERE exception_id=$1",
          [id, outcome.errorCode],
        );
      }
      const after = await snapshot(client, id, await lock(client, id));
      await audit(client, id, user.id, outcome.ok ? 'triage_analyzed' : 'triage_failed', null, before, after);
    });
  }

  async correct(user: PublicUser, id: string, fields: TriageFields, note: string, expectedVersion: number) {
    await this.transaction(async client => {
      const row = await lock(client, id);
      assertWritable(user, row, expectedVersion);
      const before = await snapshot(client, id, row);
      // Clearing request_id makes any in-flight AI answer be discarded.
      await client.query(
        `INSERT INTO exception_triage(exception_id,source,category,summary,urgency,suggested_action,corrected_by)
         VALUES ($1,'manual',$2,$3,$4,$5,$6)
         ON CONFLICT(exception_id) DO UPDATE SET source='manual',category=$2,summary=$3,urgency=$4,suggested_action=$5,
           corrected_by=$6,confidence=NULL,request_id=NULL,error_code=NULL,
           analysis_status=CASE WHEN exception_triage.analysis_status='pending' THEN NULL ELSE exception_triage.analysis_status END,
           updated_at=now()`,
        [id, fields.category, fields.summary, fields.urgency, fields.suggestedAction, user.id],
      );
      await bumpVersion(client, id);
      const after = await snapshot(client, id, await lock(client, id));
      await audit(client, id, user.id, 'triage_corrected', note, before, after);
    });
    return this.response(user, id);
  }
}
