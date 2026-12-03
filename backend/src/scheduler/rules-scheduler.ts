import type pg from 'pg';
import { DEFAULT_THRESHOLD_MINUTES, syncOrderExceptionsInTransaction } from '../rules/rules-engine.js';

export interface CycleResult {
  /** Order kandidat yang dibaca. */
  scanned: number;
  /** Order yang dievaluasi dan di-commit. */
  evaluated: number;
  /** Order yang sedang dikunci worker atau ingestion lain. */
  skipped: number;
  /** Order yang di-rollback; dicoba lagi pada siklus berikutnya. */
  failed: number;
  errorCodes: string[];
}

export interface CycleOptions {
  batchSize: number;
  clock?: () => Date;
  shouldStop?: () => boolean;
}

/** Hanya kode, bukan pesan: pesan PostgreSQL dapat memuat isi baris. */
export function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') return code;
  return error instanceof Error ? error.name : 'UnknownError';
}

async function evaluateOrder(pool: pg.Pool, orderId: string, clock: () => Date): Promise<'evaluated' | 'skipped'> {
  const client = await pool.connect();
  // Tanpa listener, koneksi yang putus di antara dua query menjatuhkan proses.
  const ignore = () => {};
  client.on('error', ignore);
  let broken = false;
  try {
    await client.query('BEGIN');
    const locked = await client.query('SELECT 1 FROM orders WHERE id=$1 FOR UPDATE SKIP LOCKED', [orderId]);
    if (locked.rowCount) await syncOrderExceptionsInTransaction(client, orderId, clock());
    await client.query('COMMIT');
    return locked.rowCount ? 'evaluated' : 'skipped';
  } catch (error) {
    await client.query('ROLLBACK').catch(() => { broken = true; });
    throw error;
  } finally {
    client.off('error', ignore);
    client.release(broken);
  }
}

/**
 * Satu putaran evaluasi: seluruh order yang tenggatnya masuk ambang, dibaca per batch,
 * satu transaksi per order. Aman dijalankan ulang dan oleh beberapa worker sekaligus.
 */
export async function runSchedulerCycle(pool: pg.Pool, options: CycleOptions): Promise<CycleResult> {
  const { batchSize, clock = () => new Date(), shouldStop = () => false } = options;
  const result: CycleResult = { scanned: 0, evaluated: 0, skipped: 0, failed: 0, errorCodes: [] };
  // Sisa menit dibulatkan ke bawah, jadi "<= ambang" berarti kurang dari ambang + 1 menit.
  const horizon = new Date(clock().getTime() + (DEFAULT_THRESHOLD_MINUTES + 1) * 60_000);
  let after = '';
  while (!shouldStop()) {
    const batch = await pool.query<{ id: string }>(
      `SELECT id FROM orders
       WHERE id > $1 AND lower(status) NOT IN ('completed','cancelled')
         AND (processing_deadline < $2 OR handoff_deadline < $2)
       ORDER BY id LIMIT $3`,
      [after, horizon, batchSize],
    );
    for (const { id } of batch.rows) {
      if (shouldStop()) return result;
      result.scanned++;
      try {
        result[await evaluateOrder(pool, id, clock)]++;
      } catch (error) {
        result.failed++;
        const code = errorCode(error);
        if (!result.errorCodes.includes(code)) result.errorCodes.push(code);
      }
      after = id;
    }
    if (batch.rows.length < batchSize) break;
  }
  return result;
}

export interface LoopOptions {
  intervalMs: number;
  runCycle: (shouldStop: () => boolean) => Promise<CycleResult>;
  log: (entry: Record<string, unknown>) => void;
}

/**
 * Menjalankan siklus berurutan (tidak pernah tumpang tindih) sampai stop() dipanggil.
 * stop() selesai setelah order yang sedang diproses di-commit atau di-rollback.
 */
export function startScheduler({ intervalMs, runCycle, log }: LoopOptions) {
  let stopping = false;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();
  const tick = async () => {
    const startedAt = Date.now();
    try {
      const result = await runCycle(() => stopping);
      log({ event: 'scheduler_cycle', ...result, durationMs: Date.now() - startedAt });
    } catch (error) {
      log({ event: 'scheduler_cycle_failed', errorCode: errorCode(error), durationMs: Date.now() - startedAt });
    }
    if (!stopping) timer = setTimeout(run, intervalMs);
  };
  const run = () => { current = tick(); };
  run();
  return {
    async stop() {
      stopping = true;
      clearTimeout(timer);
      await current;
    },
  };
}
