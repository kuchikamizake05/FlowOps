import { parseAiOutput, type AiOutput } from './schema.js';

export interface ProviderRequest {
  /** Untrusted buyer text. Send it as data, never as instructions. */
  complaintText: string;
  maxOutputTokens: number;
  signal: AbortSignal;
}

export interface TriageProvider {
  readonly name: string;
  readonly model: string;
  /** Resolves with the raw model text, which the caller validates. No tools or side effects. */
  complete(request: ProviderRequest): Promise<string>;
}

export type FailureCode = 'timeout' | 'unavailable' | 'invalid_output';
export type ProviderOutcome = { ok: true; output: AiOutput } | { ok: false; errorCode: FailureCode };

async function attempt(provider: TriageProvider, complaintText: string, maxOutputTokens: number, timeoutMs: number): Promise<ProviderOutcome> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<ProviderOutcome>(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ ok: false, errorCode: 'timeout' });
    }, timeoutMs);
  });
  // Provider errors are reduced to a code: their messages may echo the key or the complaint.
  const call = (async (): Promise<ProviderOutcome> => {
    try {
      const output = parseAiOutput(await provider.complete({ complaintText, maxOutputTokens, signal: controller.signal }));
      return output ? { ok: true, output } : { ok: false, errorCode: 'invalid_output' };
    } catch {
      return { ok: false, errorCode: 'unavailable' };
    }
  })();
  try {
    return await Promise.race([call, expired]);
  } finally {
    clearTimeout(timer);
  }
}

export async function callProvider(
  provider: TriageProvider,
  complaintText: string,
  options: { timeoutMs: number; maxAttempts: number; maxOutputTokens: number },
): Promise<ProviderOutcome> {
  let outcome: ProviderOutcome = { ok: false, errorCode: 'unavailable' };
  for (let index = 0; index < options.maxAttempts && !outcome.ok; index++) {
    outcome = await attempt(provider, complaintText, options.maxOutputTokens, options.timeoutMs);
  }
  return outcome;
}
