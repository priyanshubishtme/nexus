import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { existsSync } from 'node:fs';
import type { DB } from './db.ts';
import type { Config } from './config.ts';
import { createAuth } from './auth.ts';
import { resourceRouter } from './routes/resources.ts';
import { singletonRouter, searchRouter, filesRouter, vaultRouter, dataRouter } from './routes/system.ts';
import { errorHandler, HttpError } from './lib/http.ts';

export function createApp(db: DB, cfg: Config) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // Animation libraries set inline style attributes; no inline <style>/<script> from user data.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'blob:', 'data:'],
          fontSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          mediaSrc: ["'self'", 'blob:'],
          workerSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(cfg.secureCookies ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      crossOriginEmbedderPolicy: false,
      hsts: cfg.secureCookies,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use((_req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)');
    next();
  });

  // Reject cross-origin state-changing requests (defence in depth on top of SameSite + CSRF token).
  app.use('/api', (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin) {
      const host = req.get('host');
      const allowed = new Set([`http://${host}`, `https://${host}`, ...cfg.allowedOrigins]);
      if (!allowed.has(origin)) return next(new HttpError(403, 'Cross-origin request rejected'));
    }
    if (req.method !== 'DELETE' && req.path !== '/files' && !req.is('application/json')) {
      return next(new HttpError(415, 'Expected application/json'));
    }
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', (req, res, next) => {
    // Larger body only for restore; everything else stays small.
    if (req.path === '/data/restore') return next();
    return express.json({ limit: '2mb' })(req, res, next);
  });

  const auth = createAuth(db, cfg);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', auth.router);

  const guarded = express.Router();
  guarded.use(auth.requireAuth, auth.requireCsrf);
  guarded.use('/r', resourceRouter(db));
  guarded.use('/s', singletonRouter(db));
  guarded.use('/search', searchRouter(db));
  guarded.use('/files', filesRouter(db));
  guarded.use('/vault', vaultRouter(db, auth.confirmPassword));
  guarded.use('/data', dataRouter(db, cfg, auth.confirmPassword));
  app.use('/api', guarded);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Unknown endpoint')));

  const dist = path.resolve('dist');
  if (existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: cfg.production ? '1h' : 0 }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
