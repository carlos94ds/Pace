import { z } from 'zod';

/** Country calling code used for numbers typed without one, such as "06 12345678". */
export const DEFAULT_CALLING_CODE = '31';

/**
 * A phone number in international form ("+31612345678"), or null when it can't be one.
 * Accepts spaces, dashes, dots, brackets, "00" instead of "+", and a national number with a
 * leading 0 ("06 1234 5678" becomes "+31612345678"). "+31 (0)6…" drops the "(0)".
 */
export function normalizePhone(
  input: string,
  callingCode: string = DEFAULT_CALLING_CODE,
): string | null {
  let s = input.trim().replace(/\(0\)/g, '');
  s = s.replace(/[\s\-./()]/g, '');
  let digits: string;
  if (s.startsWith('+')) digits = s.slice(1);
  else if (s.startsWith('00')) digits = s.slice(2);
  else if (s.startsWith('0')) digits = callingCode + s.slice(1);
  else return null;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

/** Optional phone number: empty means "none" (null). Invalid numbers fail with 'invalid_phone'. */
export const phoneSchema = z
  .string()
  .max(40)
  .transform((value, ctx) => {
    if (value.trim() === '') return null;
    const phone = normalizePhone(value);
    if (!phone) {
      ctx.addIssue({ code: 'custom', message: 'invalid_phone' });
      return z.NEVER;
    }
    return phone;
  })
  .nullable();

export const updatePhoneSchema = z.object({ phone: phoneSchema });
export type UpdatePhoneInput = z.input<typeof updatePhoneSchema>;

/** How many numbers one upload may contain. */
export const MAX_CONTACTS = 2000;

/** Numbers from the address book (or typed in). Unreadable numbers are skipped, not refused. */
export const contactsUploadSchema = z.object({
  phones: z.array(z.string().max(40)).min(1).max(MAX_CONTACTS),
});
export type ContactsUpload = z.infer<typeof contactsUploadSchema>;
