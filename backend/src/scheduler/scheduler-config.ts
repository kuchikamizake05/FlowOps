function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const value = Number(env[name] ?? fallback);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} harus berupa bilangan bulat antara ${min} dan ${max}.`);
  }
  return value;
}

export function readSchedulerConfig(env: NodeJS.ProcessEnv) {
  return {
    intervalMs: integer(env, 'SCHEDULER_INTERVAL_MS', 60_000, 1_000, 3_600_000),
    batchSize: integer(env, 'SCHEDULER_BATCH_SIZE', 100, 1, 1_000),
  };
}
