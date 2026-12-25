import { z } from 'zod';
import { consentSchema } from './legal';
import { phoneSchema } from './phone';
import { languageSchema } from './preferences';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(191));

export const PASSWORD_MIN = 10;

/** Long enough, but among the first things an attacker tries. */
const COMMON_PASSWORDS = new Set([
  '1234567890',
  '0123456789',
  '0987654321',
  '9876543210',
  '12345678910',
  '123456789a',
  '1q2w3e4r5t',
  '1qaz2wsx3edc',
  'qwertyuiop',
  'qwerty1234',
  'qwerty12345',
  'qwerty123456',
  'azertyuiop',
  'password12',
  'password123',
  'password1234',
  'password12345',
  'passw0rd123',
  'wachtwoord',
  'wachtwoord1',
  'wachtwoord12',
  'wachtwoord123',
  'welkom1234',
  'welkom12345',
  'welcome123',
  'welcome1234',
  'iloveyou12',
  'iloveyou123',
  'letmein123',
  'letmein1234',
  'administrator',
  'admin12345',
  'abcdefghij',
  'abcd123456',
  'abc1234567',
  'grindlog123',
  'grindlog1234',
  'football123',
  'voetbal123',
  'changeme123',
]);
const tooCommon = (password: string) =>
  COMMON_PASSWORDS.has(password.toLowerCase()) || new Set(password).size < 3;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN)
  .max(128)
  .refine((password) => !tooCommon(password), 'too_common');

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_][a-z0-9._]{2,29}$/);

export const firstNameSchema = z.string().trim().min(1).max(60);

export const timezoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
});

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  firstName: firstNameSchema,
  username: usernameSchema,
  timezone: timezoneSchema,
  language: languageSchema,
  /** Optional; lets people who have this number in their contacts find the account. */
  phone: phoneSchema.optional(),
  consent: consentSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

export const changeEmailSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(128),
});
