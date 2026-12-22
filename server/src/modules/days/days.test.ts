import { addDays, todayIn, type DayLog, type Readiness, type TrainingSession } from '@pace/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma';
import { cleanupTestUsers, makeTestApp, registeredAgent } from '../../../test/helpers';
import { buildReadiness } from './readiness';

const { app } = makeTestApp();
let mma = '';
beforeAll(async () => {
  mma = (await prisma.sport.findFirstOrThrow({ where: { slug: 'mma', ownerId: null } })).id;
});
afterAll(cleanupTestUsers);

const session = (date: string, extra: Record<string, unknown> = {}) => ({
  date,
  sportId: mma,
  gymId: null,
  durationMinutes: 60,
  punctuality: 'on_time',
  rating: 4,
  energy: 4,
  injured: false,
  reflection: '',
  shareDetails: false,
  slotId: null,
  techniques: [],
  ...extra,
});

describe('day log', () => {
  it('stores the night once a day, also from a check-in, and feeds the recovery card', async () => {
    const { agent } = await registeredAgent(app);
    const today = todayIn('Europe/Amsterdam');
    expect((await agent.get(`/api/v1/days/${today}`).expect(200)).body).toBeNull();
    let readiness = (await agent.get('/api/v1/stats/readiness').expect(200)).body as Readiness;
    expect(readiness).toMatchObject({ date: today, sleepToday: false, advice: null });
    expect(readiness.days).toHaveLength(14);

    // The morning question on a rest day.
    const saved = (
      await agent
        .put(`/api/v1/days/${today}`)
        .send({ sleep: 4, sleepHours: 7.5, sleepReason: 'Early night' })
        .expect(200)
    ).body as DayLog;
    expect(saved).toEqual({ date: today, sleep: 4, sleepHours: 7.5, sleepReason: 'Early night' });
    readiness = (await agent.get('/api/v1/stats/readiness')).body as Readiness;
    expect(readiness.sleepToday).toBe(true);
    // Sleep 4 (75) and 7.5 hours (83): (0.3 × 75 + 0.2 × 83) / 0.5.
    expect(readiness.days.at(-1)).toMatchObject({ sleep: 4, sleepHours: 7.5, score: 78 });
    expect(readiness.averageSleepHours).toBe(7.5);

    // Hours in quarters only, and not in the future.
    await agent.put(`/api/v1/days/${today}`).send({ sleep: 4, sleepHours: 7.3 }).expect(400);
    await agent
      .put(`/api/v1/days/${addDays(today, 1)}`)
      .send({ sleep: 4, sleepHours: null })
      .expect(400);

    // A check-in yesterday with sleep and hours becomes yesterday's day log.
    const yesterday = addDays(today, -1);
    const res = await agent
      .post('/api/v1/sessions')
      .send(session(yesterday, { sleep: 2, sleepHours: 5.5, sleepReason: 'Stress', body: 2 }))
      .expect(201);
    expect((res.body as TrainingSession).sleepHours).toBe(5.5);
    const log = (await agent.get(`/api/v1/days/${yesterday}`)).body as DayLog;
    expect(log).toMatchObject({ sleep: 2, sleepHours: 5.5, sleepReason: 'Stress' });
    readiness = (await agent.get('/api/v1/stats/readiness')).body as Readiness;
    expect(readiness.days.at(-2)).toMatchObject({ sleep: 2, body: 2, energy: 4 });
    expect(readiness.load.weekMinutes).toBe(60);
  });

  it('gives a session logged before the morning answer the same night', async () => {
    const { agent } = await registeredAgent(app);
    const today = todayIn('Europe/Amsterdam');
    const res = await agent.post('/api/v1/sessions').send(session(today)).expect(201);
    await agent.put(`/api/v1/days/${today}`).send({ sleep: 5, sleepHours: 8 }).expect(200);
    const again = (await agent.get(`/api/v1/sessions/${res.body.id}`)).body as TrainingSession;
    expect(again).toMatchObject({ sleep: 5, sleepHours: 8 });
  });
});

describe('buildReadiness', () => {
  const today = '2026-12-21';
  it('takes the body from the last session, or a missed last training', () => {
    const r = buildReadiness({
      today,
      sessions: [
        { date: today, durationMinutes: 60, energy: 2, body: null, sleep: 3, sleepMinutes: null },
        { date: today, durationMinutes: 60, energy: 4, body: 4, sleep: 3, sleepMinutes: null },
      ],
      missed: [{ date: '2026-12-20', body: 1 }],
      days: [],
      competition: { id: 'c', name: 'Gala', date: '2026-12-26' },
    });
    expect(r.days.at(-1)).toMatchObject({ sleep: 3, body: 4, energy: 3 });
    expect(r.days.at(-2)).toMatchObject({ body: 1, score: 0 });
    expect(r.taper).toMatchObject({ daysLeft: 5, phase: 'taper', targetMinutes: null });
  });
});
