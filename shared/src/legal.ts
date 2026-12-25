import { z } from 'zod';

/**
 * Version of the privacy policy (its date). Raise it when the policy changes in a way people
 * must agree to again: everyone is then asked once, the next time they open the app.
 */
export const PRIVACY_VERSION = '2026-12-24';

/** Minimum age to agree to the use of your own data in the Netherlands (GDPR art. 8). */
export const MINIMUM_AGE = 16;

/** Both boxes must be ticked; health data needs its own, explicit yes (GDPR art. 9). */
export const consentSchema = z.object({
  ageAndPolicy: z.literal(true),
  healthData: z.literal(true),
});
export type ConsentInput = z.infer<typeof consentSchema>;

/** Who is responsible for the data, shown in the privacy policy. */
export interface LegalInfo {
  controller: string;
  contact: string;
}
