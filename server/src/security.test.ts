import { randomUUID } from 'node:crypto';
import { PRIVACY_VERSION } from '@pace/shared';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanupTestUsers, makeTestApp, newUser, registeredAgent } from '../test/helpers';
import { parseEnv } from './config/env';
import { upgradePhoneHashes } from './jobs/housekeeping';
import { phoneHash, sha256 } from './lib/crypto';
import { prisma } from './lib/prisma';

// Room for the many requests of these tests; the limits per account stay as in production.
const { app, mails, storage } = makeTestApp({ apiRateLimit: 100_000 });
afterAll(cleanupTestUsers);

const api = '/api/v1';
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const today = () => new Date().toISOString().slice(0, 10);

/** Every route of the API, read from the app itself, so a new route is tested automatically. */
function allRoutes(): { method: string; path: string }[] {
  interface Layer {
    route?: { path: string | string[]; methods: Record<string, boolean> };
    handle: { stack?: Layer[] };
    match: (path: string) => boolean;
  }
  const found: { method: string; path: string }[] = [];
  const mounts = ['/auth', '/me', '/users'];
  const walk = (stack: Layer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const path of [layer.route.path].flat())
          for (const method of Object.keys(layer.route.methods))
            found.push({ method, path: prefix + path });
      } else if (layer.handle.stack) {
        const mount = mounts.find((m) => layer.match(`${m}/x`) && !layer.match('/zzz'));
        walk(layer.handle.stack, prefix + (mount ?? ''));
      }
    }
  };
  const root = (app as unknown as { router: { stack: Layer[] } }).router.stack;
  const v1 = root.find((l) => l.handle.stack && l.match('/api/v1/x') && !l.match('/zzz'))!;
  walk(v1.handle.stack!, api);
  return found.map((r) => ({ ...r, path: r.path.replace(/:\w+/g, () => randomUUID()) }));
}

const PUBLIC = new Set([
  `get ${api}/legal`,
  `post ${api}/auth/register`,
  `post ${api}/auth/login`,
  `post ${api}/auth/logout`,
  `post ${api}/auth/forgot-password`,
  `post ${api}/auth/reset-password`,
]);
const send = (agent: ReturnType<typeof request.agent>, method: string, path: string) =>
  (agent as unknown as Record<string, (p: string) => request.Test>)[method]!(path);

describe('every route', () => {
  const routes = allRoutes();
  const closed = routes.filter((r) => !PUBLIC.has(`${r.method} ${r.path}`));

  it('is found by this test', () => {
    expect(closed.length).toBeGreaterThan(50);
    expect(routes.length - closed.length).toBe(PUBLIC.size);
  });

  it('needs a login, unless it is on the short public list', async () => {
    const anonymous = request.agent(app);
    for (const r of closed) {
      const res = await send(anonymous, r.method, r.path);
      expect(`${r.method} ${r.path} ${res.status}`).toBe(`${r.method} ${r.path} 401`);
    }
  });

  it('is closed until the user has agreed to the privacy policy', async () => {
    const { agent, me } = await registeredAgent(app);
    await prisma.user.update({ where: { id: me.id }, data: { consentVersion: null } });
    const open = new Set([
      `get ${api}/me/`,
      `get ${api}/me/export`,
      `post ${api}/me/consent`,
      `delete ${api}/me/`,
      `post ${api}/auth/logout-all`,
    ]);
    for (const r of closed.filter((r) => !open.has(`${r.method} ${r.path}`))) {
      const res = await send(agent, r.method, r.path);
      expect(`${r.method} ${r.path} ${res.body.error?.code}`).toBe(
        `${r.method} ${r.path} consent_required`,
      );
    }
    expect((await agent.get(`${api}/me`).expect(200)).body.consentRequired).toBe(true);
    await agent.post(`${api}/me/consent`).send({ ageAndPolicy: true }).expect(400);
    const res = await agent
      .post(`${api}/me/consent`)
      .send({ ageAndPolicy: true, healthData: true })
      .expect(200);
    expect(res.body.consentRequired).toBe(false);
    await agent.get(`${api}/weights`).expect(200);
  });

  it('is never cached', async () => {
    const { agent } = await registeredAgent(app);
    const res = await agent.get(`${api}/me`).expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });
});

describe("another user's data", () => {
  it('cannot be read, changed or deleted by its id', async () => {
    const owner = await registeredAgent(app);
    const thief = await registeredAgent(app);
    const sport = (await owner.agent.get(`${api}/sports`)).body[0].id as string;
    const own = (await owner.agent.post(`${api}/sports`).send({ name: 'Mine', color: '#C2413A' }))
      .body;
    const weight = (
      await owner.agent
        .post(`${api}/weights`)
        .field('weightKg', '80')
        .field('measuredOn', today())
        .field('note', '')
        .attach('evidence', PIXEL, 'scale.png')
    ).body;
    const goal = (
      await owner.agent
        .post(`${api}/goals`)
        .send({ type: 'training_days', target: 3, sportId: null })
    ).body;
    for (const item of [own, weight, goal]) expect(item.id, JSON.stringify(item)).toBeTruthy();
    expect(weight.evidenceUrl).toBeTruthy();

    const attempts: [string, string][] = [
      ['get', `/weights/${weight.id}/evidence`],
      ['delete', `/weights/${weight.id}`],
      ['delete', `/goals/${goal.id}`],
      ['delete', `/sports/${own.id}`],
    ];
    for (const [method, path] of attempts) {
      const res = await send(thief.agent, method, api + path);
      expect(`${method} ${path} ${res.status}`).toBe(`${method} ${path} 404`);
    }
    // Referring to someone else's sport is refused too.
    await thief.agent
      .post(`${api}/goals`)
      .send({ type: 'sport_sessions', target: 3, sportId: own.id })
      .expect(400);
    // Extra fields can't move data to another account.
    await thief.agent
      .post(`${api}/goals`)
      .send({ type: 'training_days', target: 2, sportId: null, userId: owner.me.id });
    expect((await owner.agent.get(`${api}/goals`)).body).toHaveLength(1);
    await owner.agent.get(`${api}/weights/${weight.id}/evidence`).expect(200);
    expect(sport).toBeTruthy();
  });

  it('gives away no reaction counts for an item the viewer may not see', async () => {
    const { agent } = await registeredAgent(app);
    const owner = await registeredAgent(app);
    const other = await registeredAgent(app);
    const targetId = randomUUID();
    await prisma.reaction.create({
      data: {
        fromUserId: other.me.id,
        toUserId: owner.me.id,
        targetType: 'SESSION',
        targetId,
        type: 'RESPECT',
      },
    });
    const res = await agent.delete(`${api}/reactions/session/${targetId}/respect`).expect(200);
    expect(res.body.counts.respect).toBe(0);
  });
});

describe('guessing', () => {
  it('stops after 20 wrong passwords for one account, whatever the address', async () => {
    const { user } = await registeredAgent(app);
    const attempt = (password: string) =>
      request(app).post(`${api}/auth/login`).send({ email: user.email, password });
    for (let i = 0; i < 20; i++) await attempt('wrong-password').expect(401);
    await attempt('wrong-password').expect(429);
    await attempt(user.password).expect(429);
    // Other accounts notice nothing.
    const other = await registeredAgent(app);
    await request(app)
      .post(`${api}/auth/login`)
      .send({ email: other.user.email, password: other.user.password })
      .expect(200);
  });

  it('stops wrong passwords inside a session', async () => {
    const { agent } = await registeredAgent(app);
    for (let i = 0; i < 10; i++)
      await agent.delete(`${api}/me`).send({ password: 'wrong-password' }).expect(403);
    await agent.delete(`${api}/me`).send({ password: 'wrong-password' }).expect(429);
  });

  it('counts per visitor in production, not per Railway server', async () => {
    const production = makeTestApp({ authRateLimit: 2 }, { production: true }).app;
    const attempt = (ip: string) =>
      request(production)
        .post(`${api}/auth/login`)
        .set('X-Real-IP', ip)
        // What Railway's own servers add; it changes and must not matter.
        .set('X-Forwarded-For', `10.0.0.${Math.floor(Math.random() * 250)}`)
        .send({ email: `${randomUUID()}@test.pace.invalid`, password: 'x' });
    await attempt('203.0.113.7').expect(401);
    await attempt('203.0.113.7').expect(401);
    await attempt('203.0.113.7').expect(429);
    await attempt('203.0.113.8').expect(401);
  });

  it('sends at most three reset emails an hour to one address', async () => {
    const { user } = await registeredAgent(app);
    mails.length = 0;
    for (let i = 0; i < 6; i++)
      await request(app)
        .post(`${api}/auth/forgot-password`)
        .send({ email: user.email })
        .expect(204);
    await expect.poll(() => mails.length).toBe(3);
    await new Promise((r) => setTimeout(r, 200));
    expect(mails).toHaveLength(3);
  });

  it('refuses very common passwords', async () => {
    for (const password of ['Password123', 'wachtwoord123', 'aaaaaaaaaaaa']) {
      const res = await request(app).post(`${api}/auth/register`).send(newUser({ password }));
      expect(res.body.error.fields).toEqual({ password: 'too_common' });
    }
  });
});

describe('password reset link', () => {
  it('keeps the token out of server logs and works once, also at the same moment', async () => {
    const { user } = await registeredAgent(app);
    mails.length = 0;
    await request(app).post(`${api}/auth/forgot-password`).send({ email: user.email });
    await expect.poll(() => mails.length).toBe(1);
    const link = new URL(/https?:\S+/.exec(mails[0]!.text)![0]);
    expect(link.search).toBe('');
    const token = new URLSearchParams(link.hash.slice(1)).get('token');
    const results = await Promise.all(
      [1, 2, 3, 4].map((i) =>
        request(app)
          .post(`${api}/auth/reset-password`)
          .send({ token, password: `a-brand-new-password-${i}` }),
      ),
    );
    expect(results.filter((r) => r.status === 204)).toHaveLength(1);
    // The owner is told.
    await expect.poll(() => mails.some((m) => /was changed/.test(m.subject))).toBe(true);
  });

  it('stops working when the email address changes, and the old address is told', async () => {
    const { agent, user, me } = await registeredAgent(app);
    await request(app).post(`${api}/auth/forgot-password`).send({ email: user.email });
    await expect.poll(() => prisma.passwordResetToken.count({ where: { userId: me.id } })).toBe(1);
    mails.length = 0;
    await agent
      .put(`${api}/me/email`)
      .send({ email: newUser().email, password: user.password })
      .expect(200);
    expect(await prisma.passwordResetToken.count({ where: { userId: me.id } })).toBe(0);
    await expect.poll(() => mails.find((m) => m.to === user.email)?.subject).toMatch(/changed/);
  });
});

describe('sessions', () => {
  it('end after 180 days, however active', async () => {
    const { agent, me } = await registeredAgent(app);
    await prisma.authSession.updateMany({
      where: { userId: me.id },
      data: { createdAt: new Date(Date.now() - 181 * 86_400_000) },
    });
    await agent.get(`${api}/me`).expect(401);
  });

  it('use a locked-down cookie in production', async () => {
    const production = makeTestApp({}, { production: true }).app;
    const res = await request(production).post(`${api}/auth/register`).send(newUser()).expect(201);
    const cookie = String(res.headers['set-cookie']);
    for (const part of ['__Host-pace_session=', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/'])
      expect(cookie).toContain(part);
  });
});

describe('uploads', () => {
  it.each([
    [
      'an SVG with a script',
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    ],
    ['HTML named .png', '<html><script>alert(1)</script></html>'],
    ['a PDF', '%PDF-1.4\n1 0 obj\n<<>>\nendobj'],
  ])('refuse %s', async (_name, content) => {
    const { agent } = await registeredAgent(app);
    const before = storage.files.size;
    await agent
      .post(`${api}/me/avatar`)
      .attach('avatar', Buffer.from(content), { filename: 'a.png', contentType: 'image/png' })
      .expect(415);
    expect(storage.files.size).toBe(before);
  });
});

describe('phone numbers', () => {
  it('are hashed with a secret key', () => {
    expect(phoneHash('+31612345678')).toMatch(/^h1[0-9a-f]{62}$/);
    expect(phoneHash('+31612345678')).not.toContain(sha256('grindlog-phone:+31612345678'));
  });

  it('hashed before the key existed are upgraded and still match', async () => {
    const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    const owner = await registeredAgent(app, { phone: `06${digits}` });
    const friend = await registeredAgent(app);
    const old = sha256(`grindlog-phone:+316${digits}`);
    await prisma.user.update({ where: { id: owner.me.id }, data: { phoneHash: old } });
    await prisma.phoneContact.create({ data: { userId: friend.me.id, hash: old } });

    await upgradePhoneHashes(prisma);
    const contact = await prisma.phoneContact.findFirstOrThrow({ where: { userId: friend.me.id } });
    expect(contact.hash).toBe(phoneHash(`+316${digits}`));
    const suggestions = (await friend.agent.get(`${api}/friends/suggestions`)).body;
    expect(suggestions.map((s: { id: string }) => s.id)).toContain(owner.me.id);
  });
});

describe('a new account', () => {
  it("can't be found, seen or asked by strangers until the user allows it", async () => {
    const fresh = await registeredAgent(app, { discoverable: false });
    const stranger = await registeredAgent(app);
    const search = async () =>
      (await stranger.agent.get(`${api}/users/search`).query({ q: fresh.user.username })).body;
    expect(await search()).toEqual([]);
    await stranger.agent.get(`${api}/users/by-username/${fresh.user.username}`).expect(404);
    await stranger.agent.post(`${api}/friends/requests`).send({ userId: fresh.me.id }).expect(404);
    await fresh.agent.patch(`${api}/me/privacy`).send({ discoverable: true }).expect(200);
    expect(await search()).toHaveLength(1);
  });
});

describe('many users at once', () => {
  it('can all save their plan without errors', async () => {
    const users = await Promise.all(Array.from({ length: 12 }, () => registeredAgent(app)));
    const sportId = (await users[0]!.agent.get(`${api}/sports`)).body[0].id as string;
    for (let round = 0; round < 3; round++) {
      const saved = await Promise.all(
        users.flatMap(({ agent }) => [
          agent.put(`${api}/plan/schedule`).send({
            slots: [
              { weekday: 1, start: '10:00', end: '11:00', sportId },
              { weekday: 3, start: '10:00', end: '11:00', sportId },
            ],
          }),
          agent
            .put(`${api}/plan/techniques`)
            .send({ items: [{ sportId, name: `Kick ${round}`, target: 10 }] }),
        ]),
      );
      expect(saved.map((r) => r.status)).toEqual(saved.map(() => 200));
    }
  });
});

describe('consent', () => {
  it('is required to register and is recorded', async () => {
    const res = await request(app)
      .post(`${api}/auth/register`)
      .send(newUser({ consent: { ageAndPolicy: true, healthData: false } }))
      .expect(400);
    expect(Object.keys(res.body.error.fields)).toEqual(['consent.healthData']);
    const { me } = await registeredAgent(app);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
    expect(row.consentVersion).toBe(PRIVACY_VERSION);
    expect(row.consentAt).toBeInstanceOf(Date);
  });
});

describe('data export', () => {
  it('has all of the user, no secrets, and nothing private of others', async () => {
    const { agent, user } = await registeredAgent(app, { firstName: 'Exporter' });
    const other = await registeredAgent(app);
    await agent.post(`${api}/friends/requests`).send({ userId: other.me.id }).expect(201);
    await agent
      .post(`${api}/weights`)
      .field('weightKg', '81.5')
      .field('measuredOn', today())
      .field('note', 'after breakfast');
    const res = await agent.get(`${api}/me/export`).expect(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body.account.email).toBe(user.email);
    expect(res.body.weights[0].note).toBe('after breakfast');
    expect(res.body.friendships).toHaveLength(1);
    expect(res.text).not.toMatch(/argon2|passwordHash|tokenHash|phoneHash|storageKey|avatarKey/);
    expect(res.text).not.toContain(other.user.email);
  });

  it('covers every table that belongs to a user', async () => {
    // Fails when a table is added without deciding whether it belongs in the export.
    const tables = await prisma.$queryRaw<{ t: string }[]>`
      SELECT DISTINCT TABLE_NAME AS t FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'User'`;
    expect(tables.map((r) => r.t).sort()).toEqual(
      [
        'AuthSession',
        'Competition',
        'DayLog',
        'Friendship',
        'Gym',
        'MissedTraining',
        'Notification',
        'PasswordResetToken',
        'PeriodReport',
        'PhoneContact',
        'PrivacySettings',
        'Reaction',
        'ScheduleSlot',
        'Sport',
        'Technique',
        'TrainingSession',
        'UserAchievement',
        'UserGym',
        'UserPreferences',
        'UserProfile',
        'UserSport',
        'WeeklyGoal',
        'WeeklyReport',
        'WeightCut',
        'WeightMeasurement',
      ].sort(),
    );
  });
});

describe('production settings', () => {
  it('refuses to start with the development defaults', () => {
    const env = {
      NODE_ENV: 'production',
      DATABASE_URL: 'mysql://u:p@localhost:3306/pace',
      APP_URL: 'https://grindlog.example',
      S3_ENDPOINT: 'https://s3.example.com',
      S3_BUCKET: 'b',
      S3_ACCESS_KEY_ID: 'i',
      S3_SECRET_ACCESS_KEY: 's',
    };
    expect(() => parseEnv(env)).toThrow(/PHONE_HASH_KEY[\s\S]*PRIVACY_CONTACT/);
    const complete = {
      ...env,
      PHONE_HASH_KEY: 'x'.repeat(40),
      PRIVACY_CONTROLLER: 'Someone',
      PRIVACY_CONTACT: 'privacy@grindlog.example',
    };
    expect(parseEnv(complete).NODE_ENV).toBe('production');
    expect(() => parseEnv({ ...complete, APP_URL: 'http://grindlog.example' })).toThrow(/APP_URL/);
  });
});
