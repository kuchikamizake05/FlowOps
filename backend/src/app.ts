import { randomBytes } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import argon2 from 'argon2';
import { z } from 'zod';
import type { SessionStore } from './auth/session-store.js';
import type { PublicUser } from './auth/user-repository.js';
import { UserRepository } from './auth/user-repository.js';
import type { OrderReader } from './orders/order-repository.js';
import type { IngestionStore } from './ingestion/postgres-ingestion.js';
import { InputError, MAX_CSV_BYTES, normalizeWebhook, previewCsv } from './ingestion/input.js';
import { workflowRouter } from './workflow/router.js';
import type { WorkflowStore } from './workflow/types.js';
import type { TriageStore } from './triage/types.js';
import { errorCode } from './scheduler/rules-scheduler.js';

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(1024)
});

// Dipakai saat email tidak terdaftar, supaya lama respons tidak membedakannya dari sandi salah.
const unknownUserHash = argon2.hash(randomBytes(32));

interface AppDependencies {
  users: UserRepository;
  sessions: SessionStore;
  orders: OrderReader;
  ingestion?: IngestionStore;
  workflow?: WorkflowStore;
  triage?: TriageStore;
  checkDatabase?: () => Promise<void>;
}

function publicUser(user: PublicUser): PublicUser {
  return { id: user.id, email: user.email, role: user.role };
}

function bearerToken(header: string | undefined): string | null {
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length);
}

export function createApp({ users, sessions, orders, ingestion, workflow, triage, checkDatabase }: AppDependencies) {
  const app = express();
  app.use(helmet());
  app.use(express.json({ limit: '32kb' }));

  app.use((req: Request, _res: Response, next: NextFunction) => {
    const token = bearerToken(req.get('authorization'));
    req.user = token ? sessions.find(token) : null;
    next();
  });

  // Hanya kredensial yang ditolak (401) yang menghabiskan kuota.
  const failedLogins = {
    windowMs: 15 * 60 * 1000,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req: Request, res: Response) => res.statusCode !== 401
  };
  // Frontend meneruskan semua login dari satu alamat, jadi batas per alamat dibuat longgar.
  const addressLimiter = rateLimit({ ...failedLogins, limit: 100 });
  // Batas ketat per akun, supaya tebakan pada satu email tidak mengunci pengguna lain.
  const accountLimiter = rateLimit({
    ...failedLogins,
    limit: 10,
    keyGenerator: req => {
      const email = loginSchema.shape.email.safeParse(req.body?.email);
      return email.success ? email.data.toLowerCase() : 'invalid';
    }
  });

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/ready', async (_req, res) => {
    if (!checkDatabase) return res.status(503).json({ status: 'unavailable' });
    try {
      await checkDatabase();
      return res.json({ status: 'ready' });
    } catch {
      return res.status(503).json({ status: 'unavailable' });
    }
  });

  app.post('/api/auth/login', addressLimiter, accountLimiter, async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Input login tidak valid.' });

      const user = await users.findByEmail(parsed.data.email.toLowerCase());
      const passwordValid = await argon2.verify(user?.passwordHash ?? await unknownUserHash, parsed.data.password);
      if (!user || !passwordValid) return res.status(401).json({ error: 'Email atau password salah.' });

      const session = sessions.create(publicUser(user));
      return res.status(200).json({
        token: session.token,
        expiresAt: new Date(session.expiresAt).toISOString(),
        user: publicUser(user)
      });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/auth/me', (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    return res.json({ user: req.user });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = bearerToken(req.get('authorization'));
    if (!req.user || !token) return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    sessions.revoke(token);
    return res.status(204).end();
  });

  const requireOwner = (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    if (req.user.role !== 'owner') return res.status(403).json({ error: 'Hanya owner yang dapat memeriksa data impor.' });
    return next();
  };

  app.post('/api/ingestion/csv/preview', requireOwner, express.text({ type: 'text/csv', limit: MAX_CSV_BYTES }), (req, res) => {
    if (!req.is('text/csv')) return res.status(415).json({ error: 'Gunakan Content-Type: text/csv.' });
    return res.json(previewCsv(req.body ?? ''));
  });

  app.post('/api/ingestion/webhook/preview', requireOwner, (req, res) => {
    if (!req.is('application/json')) return res.status(415).json({ error: 'Gunakan Content-Type: application/json.' });
    return res.json({ persisted: false, event: normalizeWebhook(req.body) });
  });

  app.post('/api/ingestion/csv', requireOwner, express.text({ type: 'text/csv', limit: MAX_CSV_BYTES }), async (req, res) => {
    if (!ingestion) return res.status(503).json({ error: 'Penyimpanan database belum dikonfigurasi.' });
    if (!req.is('text/csv')) return res.status(415).json({ error: 'Gunakan Content-Type: text/csv.' });
    const preview = previewCsv(req.body ?? '');
    const result = await ingestion.ingest(preview.events);
    return res.json({ ...preview, events: undefined, persisted: true, ...result });
  });

  app.post('/api/ingestion/webhook', requireOwner, async (req, res) => {
    if (!ingestion) return res.status(503).json({ error: 'Penyimpanan database belum dikonfigurasi.' });
    if (!req.is('application/json')) return res.status(415).json({ error: 'Gunakan Content-Type: application/json.' });
    const result = await ingestion.ingest([normalizeWebhook(req.body)]);
    return res.json({ persisted: true, total: 1, valid: 1, invalid: 0, errors: [], ...result });
  });

  app.get('/api/orders/:id', async (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Autentikasi diperlukan.' });
    const order = await orders.findById(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' });

    const canAccess = req.user.role === 'owner' || order.assigneeId === req.user.id || Boolean(workflow && await workflow.canAccessOrder(req.user, order.id));
    if (!canAccess) return res.status(403).json({ error: 'Anda tidak memiliki akses ke order ini.' });
    return res.json({ order, ...(workflow ? await workflow.orderTimeline(req.user,order.id) : {}) });
  });

  app.use('/api', workflowRouter(workflow, triage));

  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof InputError) return res.status(error.status).json({ error: error.message, fields: error.fields });
    if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Ukuran input melebihi batas.' });
    }
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: 'JSON tidak valid.' });
    }
    // Error dari Express dan body parser membawa status 4xx sendiri (charset, encoding, URL rusak).
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 415) return res.status(415).json({ error: 'Format atau encoding input tidak didukung.' });
    if (typeof status === 'number' && status >= 400 && status < 500) return res.status(status).json({ error: 'Permintaan tidak valid.' });
    // PostgreSQL menolak karakter yang tidak bisa disimpan, misalnya NUL (22021 untuk text, 22P05 untuk jsonb).
    const code = errorCode(error);
    if (code === '22021' || code === '22P05') return res.status(400).json({ error: 'Input memuat karakter yang tidak valid.' });
    // Hanya pola route dan kode: pesan error, URL asli, dan body dapat memuat data pengguna.
    const path = typeof req.route?.path === 'string' ? req.route.path : 'unmatched';
    const mount = path !== 'unmatched' && !path.startsWith('/api') && req.originalUrl.startsWith('/api/') ? '/api' : '';
    console.error(JSON.stringify({ event: 'request_error', method: req.method, route: mount + path, errorCode: code }));
    return res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  });

  return app;
}
