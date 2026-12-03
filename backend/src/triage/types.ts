import type { PublicUser } from '../auth/user-repository.js';
import type { ExceptionDto } from '../workflow/types.js';
import type { FailureCode } from './provider.js';
import type { TriageFields } from './schema.js';

export interface TriageDto {
  source: 'ai' | 'manual' | null;
  category: string | null;
  summary: string | null;
  urgency: string | null;
  suggestedAction: string | null;
  confidence: number | null;
  needsReview: boolean;
  correctedBy: string | null;
  updatedAt: string;
  analysis: { status: 'pending' | 'succeeded' | 'failed'; errorCode: FailureCode | null; provider: string; model: string } | null;
}
export type TriagedException = ExceptionDto & { triage: TriageDto | null };

export interface TriageStore {
  analyze(user: PublicUser, id: string, expectedVersion: number): Promise<TriagedException>;
  correct(user: PublicUser, id: string, fields: TriageFields, note: string, expectedVersion: number): Promise<TriagedException>;
}
