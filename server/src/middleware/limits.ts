import type { Request, RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { sha256 } from '../lib/crypto';
import { currentUserId } from './session';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface LimitOptions {
  windowMs: number;
  limit: number;
  key: (req: Request) => string;
  /** Count only answers with this status, e.g. 401 for wrong passwords. */
  onlyStatus?: number;
  skip?: (req: Request) => boolean;
  /** Answer this instead of a 429. */
  handler?: RequestHandler;
}

export function limiter({ windowMs, limit, key, onlyStatus, skip, handler }: LimitOptions) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator: key,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(skip && { skip }),
    ...(onlyStatus && {
      skipSuccessfulRequests: true,
      requestWasSuccessful: (_req: Request, res: { statusCode: number }) =>
        res.statusCode !== onlyStatus,
    }),
    // Same error format as every other API error, so the client can show a message.
    handler:
      handler ??
      ((_req, res) => {
        res.status(429).json({ error: { code: 'too_many_requests' } });
      }),
  });
}

/** The email address a request is about; hashed, so the counters hold no addresses. */
const emailKey = (req: Request) => {
  const email: unknown = req.body?.email;
  return typeof email === 'string' ? sha256(email.trim().toLowerCase()) : 'none';
};

/**
 * Limits per account, on top of the limits per visitor: they also hold when someone uses many
 * addresses at once. Counted in memory, which fits the single replica the app runs on.
 */
export function accountLimits(scale = 1) {
  const perUser = (windowMs: number, limit: number, extra: Partial<LimitOptions> = {}) =>
    limiter({ windowMs, limit: limit * scale, key: currentUserId, ...extra });
  return {
    /** Wrong passwords for one email address. */
    login: limiter({
      windowMs: 15 * MINUTE,
      limit: 20 * scale,
      key: emailKey,
      onlyStatus: 401,
    }),
    /** Reset emails to one address; over the limit it answers as usual but sends nothing. */
    forgotPassword: limiter({
      windowMs: 60 * MINUTE,
      limit: 3 * scale,
      key: emailKey,
      handler: (_req, res) => void res.status(204).end(),
    }),
    /** Wrong passwords when confirming a change, with a stolen or borrowed session. */
    confirmPassword: perUser(15 * MINUTE, 10, { onlyStatus: 403 }),
    /** Uploading numbers tells which ones have an account, so guessing whole ranges must not pay. */
    contacts: perUser(DAY, 20),
    phoneSearch: (skip: (req: Request) => boolean) => perUser(60 * MINUTE, 30, { skip }),
    /** Gyms are shared by everyone. */
    newGym: perUser(DAY, 20),
    exportData: perUser(60 * MINUTE, 5),
  };
}
export type AccountLimits = ReturnType<typeof accountLimits>;
