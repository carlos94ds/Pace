import type { ContactsMatch, Me, Suggestion, UserCard } from '@pace/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma';
import { cleanupTestUsers, makeTestApp, registeredAgent } from '../../../test/helpers';

const { app } = makeTestApp();
afterAll(cleanupTestUsers);

/** A random Dutch mobile number, typed the way people do: "06 12345678". */
const randomMobile = () => `06 ${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const international = (mobile: string) => `+316${mobile.slice(3)}`;

describe('phone number', () => {
  it('can be given when registering, and is only shown to the user', async () => {
    const mobile = randomMobile();
    const a = await registeredAgent(app, { phone: mobile });
    const me = (await a.agent.get('/api/v1/me').expect(200)).body as Me;
    expect(me.phone).toBe(international(mobile));
    expect(me.privacy.findableByPhone).toBe(true);

    // Nobody else ever sees it, not even through search by number.
    const b = await registeredAgent(app);
    const found = (await b.agent.get('/api/v1/users/search').query({ q: mobile }).expect(200))
      .body as UserCard[];
    expect(found.map((u) => u.id)).toEqual([a.me.id]);
    expect(JSON.stringify(found)).not.toContain(international(mobile).slice(3));
  });

  it('is refused when it belongs to someone else or is not a number', async () => {
    const mobile = randomMobile();
    await registeredAgent(app, { phone: mobile });
    const res = await (
      await registeredAgent(app)
    ).agent
      .put('/api/v1/me/phone')
      .send({ phone: international(mobile) })
      .expect(409);
    expect(res.body.error.fields).toEqual({ phone: 'taken' });

    const b = await registeredAgent(app);
    const bad = await b.agent.put('/api/v1/me/phone').send({ phone: 'call me' }).expect(400);
    expect(bad.body.error.fields).toEqual({ phone: 'invalid_phone' });

    const taken = await b.agent
      .post('/api/v1/auth/register')
      .send({
        email: `x-${Date.now()}@test.pace.invalid`,
        password: 'correct-horse-battery',
        firstName: 'X',
        username: `x_${Date.now()}`,
        timezone: 'Europe/Amsterdam',
        language: 'nl',
        phone: mobile,
        consent: { ageAndPolicy: true, healthData: true },
      })
      .expect(409);
    expect(taken.body.error.fields).toEqual({ phone: 'taken' });
  });

  it('can be changed and removed in the settings', async () => {
    const a = await registeredAgent(app);
    const mobile = randomMobile();
    const set = (await a.agent.put('/api/v1/me/phone').send({ phone: mobile }).expect(200))
      .body as Me;
    expect(set.phone).toBe(international(mobile));
    const removed = (await a.agent.put('/api/v1/me/phone').send({ phone: '' }).expect(200))
      .body as Me;
    expect(removed.phone).toBeNull();
    const row = await prisma.user.findUniqueOrThrow({
      where: { id: a.me.id },
      select: { phone: true, phoneHash: true },
    });
    expect(row).toEqual({ phone: null, phoneHash: null });
  });
});

describe('contacts', () => {
  it('finds people by the numbers in your contacts and remembers only hashes', async () => {
    const mobile = randomMobile();
    // Not discoverable by name, but may be found by phone number.
    const known = await registeredAgent(app, { phone: mobile });
    await known.agent.patch('/api/v1/me/privacy').send({ discoverable: false }).expect(200);
    const hidden = await registeredAgent(app, { phone: randomMobile() });
    await hidden.agent
      .patch('/api/v1/me/privacy')
      .send({ findableByPhone: false, discoverable: false })
      .expect(200);
    const hiddenPhone = (await hidden.agent.get('/api/v1/me')).body.phone as string;

    const me = await registeredAgent(app);
    const res = (
      await me.agent
        .post('/api/v1/friends/contacts')
        .send({ phones: [international(mobile), mobile, hiddenPhone, 'not a number'] })
        .expect(200)
    ).body as ContactsMatch;
    expect(res.saved).toBe(2);
    expect(res.matches.map((u) => u.id)).toEqual([known.me.id]);
    expect(res.matches[0]).toMatchObject({ relation: 'none' });

    const stored = await prisma.phoneContact.findMany({ where: { userId: me.me.id } });
    expect(stored).toHaveLength(2);
    expect(stored.every((c) => /^h1[0-9a-f]{62}$/.test(c.hash))).toBe(true);
    expect((await me.agent.get('/api/v1/friends/contacts')).body).toEqual({ saved: 2 });

    // The contact is suggested, and a request can be sent although they aren't discoverable.
    const suggestions = (await me.agent.get('/api/v1/friends/suggestions')).body as Suggestion[];
    expect(suggestions.find((s) => s.id === known.me.id)).toMatchObject({ inContacts: true });
    expect(suggestions.some((s) => s.id === hidden.me.id)).toBe(false);
    await me.agent.post('/api/v1/friends/requests').send({ userId: known.me.id }).expect(201);
    await me.agent.post('/api/v1/friends/requests').send({ userId: hidden.me.id }).expect(404);
  });

  it('suggests people who have your number, and stops after removing your contacts', async () => {
    const mobile = randomMobile();
    const a = await registeredAgent(app, { phone: mobile });
    const b = await registeredAgent(app);
    await b.agent.patch('/api/v1/me/privacy').send({ discoverable: false }).expect(200);
    await b.agent
      .post('/api/v1/friends/contacts')
      .send({ phones: [mobile] })
      .expect(200);

    // b has a's number, so a gets b as a suggestion (b may be found by phone by default).
    let forA = (await a.agent.get('/api/v1/friends/suggestions')).body as Suggestion[];
    expect(forA.find((s) => s.id === b.me.id)).toMatchObject({ inContacts: true });

    await b.agent.delete('/api/v1/friends/contacts').expect(204);
    expect((await b.agent.get('/api/v1/friends/contacts')).body).toEqual({ saved: 0 });
    forA = (await a.agent.get('/api/v1/friends/suggestions')).body as Suggestion[];
    expect(forA.some((s) => s.id === b.me.id)).toBe(false);
  });

  it("never reveals a contact who doesn't want to be found by phone number", async () => {
    const mobile = randomMobile();
    // Discoverable by name, but not by number.
    const a = await registeredAgent(app, { phone: mobile });
    await a.agent.patch('/api/v1/me/privacy').send({ findableByPhone: false }).expect(200);
    const b = await registeredAgent(app);
    const res = (await b.agent.post('/api/v1/friends/contacts').send({ phones: [mobile] }))
      .body as ContactsMatch;
    expect(res.matches).toEqual([]);
    const search = (await b.agent.get('/api/v1/users/search').query({ q: mobile }))
      .body as UserCard[];
    expect(search).toEqual([]);
    const suggestions = (await b.agent.get('/api/v1/friends/suggestions')).body as Suggestion[];
    expect(suggestions.find((s) => s.id === a.me.id)?.inContacts ?? false).toBe(false);
  });

  it('leaves out people you are already connected to', async () => {
    const mobile = randomMobile();
    const a = await registeredAgent(app, { phone: mobile });
    const b = await registeredAgent(app);
    await b.agent.post('/api/v1/friends/requests').send({ userId: a.me.id }).expect(201);
    const res = (await b.agent.post('/api/v1/friends/contacts').send({ phones: [mobile] }))
      .body as ContactsMatch;
    expect(res.matches[0]).toMatchObject({ id: a.me.id, relation: 'outgoing' });
    const suggestions = (await b.agent.get('/api/v1/friends/suggestions')).body as Suggestion[];
    expect(suggestions.some((s) => s.id === a.me.id)).toBe(false);
  });
});
