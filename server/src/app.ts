import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { AppContext } from './context';
import { clientKey } from './lib/client-ip';
import { errorHandler, notFound } from './middleware/errors';
import { accountLimits, limiter } from './middleware/limits';
import { requireSameOrigin } from './middleware/same-origin';
import { loadSession, requireConsent } from './middleware/session';
import { authRouter } from './modules/auth/auth.routes';
import { catalogRouter } from './modules/catalog/catalog.routes';
import { healthRouter } from './modules/health/health.routes';
import { meRouter } from './modules/me/me.routes';
import { goalsRouter } from './modules/goals/goals.routes';
import { planRouter } from './modules/plan/plan.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { feedRouter } from './modules/social/feed.routes';
import { friendsRouter } from './modules/social/friends.routes';
import { statsRouter } from './modules/stats/stats.routes';
import { daysRouter } from './modules/days/days.routes';
import { trainingRouter } from './modules/training/training.routes';
import { weightsRouter } from './modules/weights/weights.routes';
import { usersRouter } from './modules/users/users.routes';

export interface AppOptions {
  checkDatabase: () => Promise<boolean>;
  version: string;
  /** Requests per 15 minutes per IP on login, registration and password reset. */
  authRateLimit?: number;
  /** API requests per minute per IP. */
  apiRateLimit?: number;
  /** Multiplies the limits per account; for local end-to-end runs. */
  accountLimitScale?: number;
  /** Built React app to serve; skipped when the folder doesn't exist (e.g. in development). */
  clientDist?: string;
}

const defaultClientDist = fileURLToPath(new URL('../../client/dist', import.meta.url));

export function createApp(
  ctx: AppContext,
  {
    checkDatabase,
    version,
    authRateLimit = 20,
    apiRateLimit = 300,
    accountLimitScale = 1,
    clientDist = defaultClientDist,
  }: AppOptions,
): Express {
  const app = express();

  // Railway terminates TLS in front of the app; needed for secure cookies. Rate limits don't use
  // req.ip, because that is Railway's address and not the visitor's: see lib/client-ip.ts.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Fonts and styles are bundled with the app; nothing loads from other sites.
          'font-src': ["'self'", 'data:'],
          'style-src': ["'self'", "'unsafe-inline'"],
          // Grindlog is never meant to be shown inside another site's frame.
          'frame-ancestors': ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
    }),
  );
  app.use(
    pinoHttp({
      logger: ctx.logger,
      autoLogging: { ignore: (req) => req.url === '/api/health' },
      // Log only what's needed to trace a request; headers can carry cookies and tokens.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          // Reset tokens never appear in API URLs, but strip query strings anyway.
          url: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  app.use('/api/health', healthRouter(checkDatabase, version));

  const api = express.Router();
  api.use(
    limiter({
      windowMs: 60_000,
      limit: apiRateLimit,
      key: clientKey(ctx.config.production),
    }),
  );
  // Personal data: never kept by the browser or anything in between. Avatars set their own.
  api.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  api.use(requireSameOrigin(ctx.config.appUrl));
  api.use(express.json({ limit: '100kb' }));
  api.use(cookieParser());
  api.use(loadSession(ctx));
  const limits = accountLimits(accountLimitScale);
  api.get('/legal', (_req, res) => {
    res.json(ctx.config.legal);
  });
  api.use('/auth', authRouter(ctx, { rateLimit: authRateLimit, limits }));
  // Agreeing, downloading your data and deleting your account are under /me.
  api.use('/me', meRouter(ctx, limits));
  api.use(requireConsent);
  api.use('/users', usersRouter(ctx, limits));
  api.use(catalogRouter(ctx, limits));
  api.use(trainingRouter(ctx));
  api.use(planRouter(ctx));
  api.use(statsRouter(ctx));
  api.use(daysRouter(ctx));
  api.use(goalsRouter(ctx));
  api.use(reportsRouter(ctx));
  api.use(friendsRouter(ctx, limits));
  api.use(feedRouter(ctx));
  api.use(weightsRouter(ctx));
  api.use(notificationsRouter(ctx));
  app.use('/api/v1', api);
  app.use('/api', notFound);

  if (existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: false, maxAge: '1y', immutable: true }));
    // Missing assets and probes for hidden files (/.env, /.git/config) aren't pages.
    app.get(/^\/(assets\/|(.*\/)?\.)/, notFound);
    // Every other GET is a client-side route of the React app.
    app.get('/{*path}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile('index.html', { root: clientDist });
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
