import { isIP } from 'node:net';
import type { Request } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';

/**
 * The visitor a rate limit counts for. Behind Railway, req.ip is the address of one of
 * Railway's own edge servers, shared by everybody; the visitor's address is in X-Real-IP.
 * That header is only read in production: elsewhere there's no proxy that sets it.
 */
export function clientKey(production: boolean) {
  return (req: Request): string => {
    const real = production ? req.get('x-real-ip')?.trim() : undefined;
    const ip = real && isIP(real) ? real : (req.ip ?? '');
    // An IPv6 visitor owns a whole subnet, so the subnet is what counts.
    return ipKeyGenerator(ip);
  };
}
