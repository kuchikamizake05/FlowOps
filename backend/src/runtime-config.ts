export function readRuntimeConfig(env: NodeJS.ProcessEnv) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT harus berupa bilangan bulat antara 1 dan 65535.');

  const value = env.DATABASE_URL;
  const hosted = env.NODE_ENV === 'production' || env.FLOWOPS_ENV === 'hosted';
  if (hosted && !value) throw new Error('DATABASE_URL wajib untuk mode hosted.');
  if (value) {
    try {
      const url = new URL(value);
      if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
        throw new Error();
      }
      if (hosted && (!url.username || !url.password || decodeURIComponent(url.password) === 'flowops_password')) {
        throw new Error();
      }
    } catch {
      throw new Error('DATABASE_URL tidak valid untuk mode ini.');
    }
  }

  return { port, databaseConfigured: Boolean(value) };
}
