import nodemailer from 'nodemailer';
import type { Logger } from 'pino';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Fail quickly instead of leaving a request hanging for minutes. */
const TIMEOUT_MS = 15_000;

/** "Name <address>" or a bare address, as Brevo wants it. */
function parseSender(from: string): { name?: string; email: string } {
  const match = /^\s*(.*?)\s*<([^<>]+)>\s*$/.exec(from);
  if (!match) return { email: from.trim() };
  return match[1] ? { name: match[1], email: match[2]! } : { email: match[2]! };
}

function brevoMailer(from: string, apiKey: string): Mailer {
  const sender = parseSender(from);
  return {
    async send(mail) {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender,
          to: [{ email: mail.to }],
          subject: mail.subject,
          textContent: mail.text,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return;
      // Only the code: the message can repeat the address.
      const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
      const reason = typeof body?.code === 'string' ? body.code : 'unknown';
      throw Object.assign(new Error('Brevo refused the email'), {
        code: `BREVO_${res.status}_${reason}`,
      });
    },
  };
}

export function createMailer(
  config: {
    from: string;
    brevoApiKey?: string;
    host?: string;
    port: number;
    user?: string;
    password?: string;
  },
  logger: Logger,
  production: boolean,
): Mailer {
  if (config.brevoApiKey) return brevoMailer(config.from, config.brevoApiKey);

  if (config.host && config.user && config.password) {
    const transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: { user: config.user, pass: config.password },
      connectionTimeout: TIMEOUT_MS,
    });
    return {
      async send(mail) {
        await transport.sendMail({ from: config.from, ...mail });
      },
    };
  }

  // Without mail settings, development prints the mail (including links) to the log.
  // Production never logs mail contents, since they contain single-use tokens.
  return {
    async send(mail) {
      if (production) {
        logger.error(
          { to: '[redacted]', subject: mail.subject },
          'Email not sent: mail is not configured',
        );
        return;
      }
      logger.info(`\n--- Email to ${mail.to} ---\nSubject: ${mail.subject}\n\n${mail.text}\n---`);
    },
  };
}
