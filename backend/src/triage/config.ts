function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const value = Number(env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} harus berupa bilangan bulat antara ${min} dan ${max}.`);
  }
  return value;
}

export function readTriageConfig(env: NodeJS.ProcessEnv) {
  return {
    timeoutMs: integer(env, 'AI_TIMEOUT_MS', 15_000, 100, 60_000),
    maxAttempts: integer(env, 'AI_MAX_ATTEMPTS', 2, 1, 3),
    /** Cost guard: analyses per rolling 24 hours. */
    dailyLimit: integer(env, 'AI_DAILY_LIMIT', 200, 1, 100_000),
  };
}
export type TriageConfig = ReturnType<typeof readTriageConfig>;
