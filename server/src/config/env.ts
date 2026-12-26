import 'dotenv/config';
import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v === '' ? undefined : v));

const DEV_PHONE_KEY = 'development-only-phone-hash-key-000';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.url({ protocol: /^mysql$/ }),
    /** Public address of the app, used in links inside emails. */
    APP_URL: z.url(),

    S3_ENDPOINT: z.url(),
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: z.stringbool().default(false),
    /** Keeps development files apart from production files in the same bucket. */
    STORAGE_PREFIX: z.string().default(''),

    MAIL_FROM: z.string().default('Grindlog <no-reply@localhost>'),
    /** Sends mail through Brevo's web API; Railway blocks SMTP on the Hobby plan. */
    BREVO_API_KEY: optional,
    SMTP_HOST: optional,
    SMTP_PORT: z.coerce.number().int().positive().default(465),
    SMTP_USER: optional,
    SMTP_PASSWORD: optional,

    /**
     * Secret for hashing phone numbers. Changing it makes stored contacts unmatchable, so set it
     * once and keep a copy: `openssl rand -base64 48`.
     */
    PHONE_HASH_KEY: z.string().min(32).default(DEV_PHONE_KEY),

    /** Who is responsible for the data and where to reach them; shown in the privacy policy. */
    PRIVACY_CONTROLLER: z.string().min(2).default('Grindlog'),
    PRIVACY_CONTACT: z.email().default('privacy@localhost.invalid'),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== 'production') return;
    // The defaults are for development; a release must not go live with them.
    if (v.PHONE_HASH_KEY === DEV_PHONE_KEY)
      ctx.addIssue({ code: 'custom', path: ['PHONE_HASH_KEY'], message: 'required in production' });
    if (v.PRIVACY_CONTROLLER === 'Grindlog')
      ctx.addIssue({
        code: 'custom',
        path: ['PRIVACY_CONTROLLER'],
        message: 'required in production',
      });
    if (v.PRIVACY_CONTACT.endsWith('.invalid'))
      ctx.addIssue({
        code: 'custom',
        path: ['PRIVACY_CONTACT'],
        message: 'required in production',
      });
    if (!v.APP_URL.startsWith('https://'))
      ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'must use https in production' });
  });

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Only variable names are printed, never their values.
    const problems = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
  }
  return result.data;
}

export const env = parseEnv(process.env);
