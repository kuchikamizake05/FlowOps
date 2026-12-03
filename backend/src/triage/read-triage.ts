import type pg from 'pg';
import { LOW_CONFIDENCE } from './schema.js';
import type { TriageDto } from './types.js';

export async function readTriage(query: pg.Pool | pg.PoolClient, exceptionId: string): Promise<TriageDto | null> {
  const row = (await query.query('SELECT * FROM exception_triage WHERE exception_id=$1', [exceptionId])).rows[0];
  if (!row) return null;
  return {
    source: row.source,
    category: row.category,
    summary: row.summary,
    urgency: row.urgency,
    suggestedAction: row.suggested_action,
    confidence: row.confidence,
    needsReview: row.source === 'ai' && row.confidence < LOW_CONFIDENCE,
    correctedBy: row.corrected_by,
    updatedAt: row.updated_at.toISOString(),
    analysis: row.analysis_status
      ? { status: row.analysis_status, errorCode: row.error_code, provider: row.provider, model: row.model }
      : null,
  };
}
