import { z } from 'zod';

export const CATEGORIES = ['damaged_item', 'wrong_item', 'missing_item', 'not_as_described', 'delivery_problem', 'other'] as const;
export const URGENCIES = ['low', 'medium', 'high'] as const;
export const LOW_CONFIDENCE = 0.6;
export const MAX_INPUT_CHARS = 4000;
export const MAX_OUTPUT_CHARS = 4000;
export const MAX_OUTPUT_TOKENS = 600;

export const triageFields = z.object({
  category: z.enum(CATEGORIES),
  summary: z.string().trim().min(1).max(500),
  urgency: z.enum(URGENCIES),
  suggestedAction: z.string().trim().min(1).max(500),
}).strict();

export const aiOutput = triageFields.extend({ confidence: z.number().min(0).max(1) });
export type TriageFields = z.infer<typeof triageFields>;
export type AiOutput = z.infer<typeof aiOutput>;

/** Returns null for anything that is not exactly the expected JSON object. */
export function parseAiOutput(raw: unknown): AiOutput | null {
  if (typeof raw !== 'string' || raw.length > MAX_OUTPUT_CHARS) return null;
  try {
    const parsed = aiOutput.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
