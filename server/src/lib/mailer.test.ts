import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMailer } from './mailer';

const logger = pino({ level: 'silent' });
const mail = { to: 'user@example.com', subject: 'Reset', text: 'https://app.test/#token=abc' };

function brevo(from = 'Grindlog <sender@example.com>') {
  return createMailer({ from, brevoApiKey: 'key', port: 465 }, logger, true);
}

afterEach(() => vi.unstubAllGlobals());

describe('Brevo mailer', () => {
  it('sends the mail through the web API', async () => {
    const fetchMock = vi.fn(async () => Response.json({ messageId: '1' }, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await brevo().send(mail);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(new Headers(init.headers).get('api-key')).toBe('key');
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: 'Grindlog', email: 'sender@example.com' },
      to: [{ email: mail.to }],
      subject: mail.subject,
      textContent: mail.text,
    });
  });

  it('accepts a sender without a name', async () => {
    const fetchMock = vi.fn(async () => Response.json({}, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await brevo('sender@example.com').send(mail);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).sender).toEqual({ email: 'sender@example.com' });
  });

  it('reports a refusal with a code and without personal data', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ code: 'unauthorized', message: `bad ${mail.to}` }, { status: 401 }),
    );
    const error = await brevo()
      .send(mail)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: 'BREVO_401_unauthorized' });
    expect(String(error)).not.toContain(mail.to);
  });
});
