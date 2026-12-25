import { createHash, createHmac, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { env } from '../config/env';

/** A random token for cookies and email links; only its hash is stored. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * The hash a phone number (international form, see normalizePhone) is compared by. Contacts are
 * only ever stored like this, so the database holds no readable numbers of people without an
 * account.
 *
 * There are few enough phone numbers to hash them all, so a plain hash can be reversed. The
 * secret key prevents that: whoever steals only the database can't test any number.
 */
export function phoneHash(phone: string): string {
  return keyedPhoneHash(sha256(`grindlog-phone:${phone}`));
}

/** Marks keyed hashes; a plain SHA-256 (hex) can never start with it. */
export const PHONE_HASH_PREFIX = 'h1';

/** Adds the key to a plain hash from before keys were used. Same length as before: 64. */
export function keyedPhoneHash(plainHash: string): string {
  const mac = createHmac('sha256', env.PHONE_HASH_KEY).update(plainHash).digest('hex');
  return PHONE_HASH_PREFIX + mac.slice(0, 62);
}

// OWASP-recommended argon2id settings (19 MiB, 2 iterations).
const ARGON2 = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password).catch(() => false);
}
