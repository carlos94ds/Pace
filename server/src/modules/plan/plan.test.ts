import { addDays, localNow, type Plan, type Today, type TrainingSession } from '@pace/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma';
import { cleanupTestUsers, makeTestApp, registeredAgent } from '../../../test/helpers';

const { app } = makeTestApp();
let builtIn: Record<string, string> = {};

beforeAll(async () => {
  const sports = await prisma.sport.findMany({ where: { ownerId: null } });
  builtIn = Object.fromEntries(sports.map((s) => [s.slug!, s.id]));
});
afterAll(cleanupTestUsers);

describe('training plan', () => {
  it('requires a session cookie', async () => {
    await request(app).get('/api/v1/plan').expect(401);
    await request(app).get('/api/v1/plan/today').expect(401);
  });

  it('starts new accounts in the guided setup', async () => {
    const { agent } = await registeredAgent(app);
    expect((await agent.get('/api/v1/me')).body.profile.onboarded).toBe(false);
    const plan = (await agent.post('/api/v1/plan/onboarded').expect(200)).body as Plan;
    expect(plan.onboarded).toBe(true);
    expect((await agent.get('/api/v1/me')).body.profile.onboarded).toBe(true);
  });

  it('saves a week with several trainings a day and keeps slot ids on edit', async () => {
    const { agent } = await registeredAgent(app);
    const week = {
      slots: [
        { weekday: 1, start: '09:00', end: '10:00', sportId: builtIn.kickboxing },
        { weekday: 1, start: '18:00', end: '19:30', sportId: builtIn.wrestling },
        { weekday: 3, start: '19:00', end: '20:00', sportId: builtIn.mma },
      ],
    };
    const plan = (await agent.put('/api/v1/plan/schedule').send(week).expect(200)).body as Plan;
    expect(plan.schedule.map((s) => [s.weekday, s.start, s.end, s.sport.slug])).toEqual([
      [1, '09:00', '10:00', 'kickboxing'],
      [1, '18:00', '19:30', 'wrestling'],
      [3, '19:00', '20:00', 'mma'],
    ]);
    const [first] = plan.schedule;
    const edited = (
      await agent
        .put('/api/v1/plan/schedule')
        .send({ slots: [{ ...week.slots[0], id: first!.id, start: '08:30' }] })
        .expect(200)
    ).body as Plan;
    expect(edited.schedule).toHaveLength(1);
    expect(edited.schedule[0]).toMatchObject({ id: first!.id, start: '08:30' });
  });

  it('rejects overlapping trainings and an end before the start', async () => {
    const { agent } = await registeredAgent(app);
    const overlap = await agent.put('/api/v1/plan/schedule').send({
      slots: [
        { weekday: 2, start: '09:00', end: '10:30', sportId: builtIn.mma },
        { weekday: 2, start: '10:00', end: '11:00', sportId: builtIn.mma },
      ],
    });
    expect(overlap.status).toBe(400);
    expect(overlap.body.error.fields).toEqual({ 'slots.1.start': 'overlaps' });
    const backwards = await agent.put('/api/v1/plan/schedule').send({
      slots: [{ weekday: 2, start: '10:00', end: '09:00', sportId: builtIn.mma }],
    });
    expect(backwards.body.error.fields).toEqual({ 'slots.0.end': 'before_start' });
  });

  it('asks about a planned training, logs techniques and a missed training', async () => {
    const { agent } = await registeredAgent(app);
    const now = localNow('Europe/Amsterdam');
    const yesterday = addDays(now.date, -1);
    const weekday = ((now.weekday + 5) % 7) + 1; // yesterday's weekday
    await agent.put('/api/v1/plan/schedule').send({
      slots: [
        { weekday, start: '09:00', end: '10:00', sportId: builtIn.kickboxing },
        { weekday, start: '18:00', end: '19:00', sportId: builtIn.kickboxing },
      ],
    });
    // Slots added today only count from today on; pretend they existed for a week.
    await prisma.scheduleSlot.updateMany({
      where: {
        user: { profile: { username: (await agent.get('/api/v1/me')).body.profile.username } },
      },
      data: { createdAt: new Date(Date.now() - 7 * 86_400_000) },
    });
    const plan = (
      await agent
        .put('/api/v1/plan/techniques')
        .send({
          items: [
            { sportId: builtIn.kickboxing, name: 'Spinning kick to the body', target: 10 },
            { sportId: builtIn.kickboxing, name: 'Low kick', target: null },
          ],
        })
        .expect(200)
    ).body as Plan;
    expect(plan.techniques.map((x) => x.name)).toEqual(['Spinning kick to the body', 'Low kick']);

    let today = (await agent.get('/api/v1/plan/today').expect(200)).body as Today;
    const due = today.due.filter((d) => d.date === yesterday);
    expect(due.map((d) => d.start)).toEqual(['09:00', '18:00']);

    // Yes: the check-in answers the morning training.
    const res = await agent.post('/api/v1/sessions').send({
      date: yesterday,
      sportId: builtIn.kickboxing,
      gymId: null,
      durationMinutes: 60,
      punctuality: 'on_time',
      rating: 4,
      energy: 2,
      injured: true,
      injuryContinued: false,
      reflection: '',
      shareDetails: false,
      slotId: due[0]!.slotId,
      techniques: [{ techniqueId: plan.techniques[0]!.id, reps: 12 }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const session = res.body as TrainingSession;
    expect(session).toMatchObject({ slotId: due[0]!.slotId, injuryContinued: false });
    expect(session.techniques).toEqual([
      expect.objectContaining({ name: 'Spinning kick to the body', reps: 12, target: 10 }),
    ]);

    // No: the evening training was missed, with a reason. It was the day's last training, so
    // how the body feels is asked there and lands on the morning's session too.
    await agent
      .post('/api/v1/plan/missed')
      .send({
        date: yesterday,
        slotId: due[1]!.slotId,
        reason: 'overslept',
        note: null,
        body: 2,
        bodyReason: 'Sore shins',
      })
      .expect(204);
    const withBody = (await agent.get(`/api/v1/sessions/${session.id}`)).body as TrainingSession;
    expect(withBody).toMatchObject({ body: 2, bodyReason: 'Sore shins' });

    today = (await agent.get('/api/v1/plan/today').expect(200)).body as Today;
    expect(today.due.filter((d) => d.date === yesterday)).toEqual([]);

    // Removing a technique keeps it on the training that logged it.
    await agent.put('/api/v1/plan/techniques').send({ items: [] }).expect(200);
    const again = (await agent.get(`/api/v1/sessions/${session.id}`)).body as TrainingSession;
    expect(again.techniques).toHaveLength(1);
  });

  it('adds up techniques of any sport over trainings', async () => {
    const { agent } = await registeredAgent(app);
    // Added on the fly; the same name again is not a second technique.
    await agent
      .post('/api/v1/plan/techniques')
      .send({ sportId: builtIn.striking, name: 'No-look body shot' })
      .expect(200);
    const plan = (
      await agent
        .post('/api/v1/plan/techniques')
        .send({ sportId: builtIn.striking, name: 'no-look body shot' })
        .expect(200)
    ).body as Plan;
    expect(plan.techniques).toEqual([
      expect.objectContaining({ name: 'No-look body shot', total: 0 }),
    ]);
    const shot = plan.techniques[0]!.id;
    // Two Muay Thai trainings, each with a striking technique.
    for (const date of ['2026-11-02', '2026-11-09']) {
      await agent
        .post('/api/v1/sessions')
        .send({
          date,
          sportId: builtIn['muay-thai'],
          gymId: null,
          durationMinutes: 60,
          punctuality: 'on_time',
          rating: 4,
          energy: 4,
          injured: false,
          reflection: '',
          shareDetails: false,
          techniques: [{ techniqueId: shot, reps: 2 }],
        })
        .expect(201);
    }
    const after = (await agent.get('/api/v1/plan').expect(200)).body as Plan;
    expect(after.techniques[0]).toMatchObject({ id: shot, total: 4 });

    // Forgotten in a check-in: counted later from the overview, and corrected.
    let counted = (
      await agent
        .post(`/api/v1/plan/techniques/${shot}/entries`)
        .send({ date: '2026-11-10', reps: 3 })
        .expect(200)
    ).body as Plan;
    expect(counted.techniques[0]!.total).toBe(7);
    counted = (
      await agent
        .post(`/api/v1/plan/techniques/${shot}/entries`)
        .send({ date: '2026-11-10', reps: -1 })
        .expect(200)
    ).body as Plan;
    expect(counted.techniques[0]!.total).toBe(6);
    const below = await agent
      .post(`/api/v1/plan/techniques/${shot}/entries`)
      .send({ date: '2026-11-10', reps: -7 });
    expect(below.body.error.fields).toEqual({ reps: 'below_zero' });
    const future = await agent
      .post(`/api/v1/plan/techniques/${shot}/entries`)
      .send({ date: '2999-01-01', reps: 1 });
    expect(future.body.error.fields).toEqual({ date: 'in_future' });
    // Someone else's technique can't be counted.
    const other = await registeredAgent(app);
    await other.agent
      .post(`/api/v1/plan/techniques/${shot}/entries`)
      .send({ date: '2026-11-10', reps: 1 })
      .expect(404);
  });

  it('rejects techniques and slots of another user', async () => {
    const a = await registeredAgent(app);
    const b = await registeredAgent(app);
    const plan = (
      await a.agent
        .put('/api/v1/plan/techniques')
        .send({ items: [{ sportId: builtIn.boxing, name: 'Jab', target: null }] })
    ).body as Plan;
    const res = await b.agent.post('/api/v1/sessions').send({
      date: '2026-11-02',
      sportId: builtIn.boxing,
      gymId: null,
      durationMinutes: 60,
      punctuality: 'on_time',
      rating: 3,
      energy: 3,
      injured: false,
      reflection: '',
      shareDetails: false,
      techniques: [{ techniqueId: plan.techniques[0]!.id, reps: 3 }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toEqual({ techniques: 'not_found' });
  });

  it('saves competitions and a weight cut', async () => {
    const { agent } = await registeredAgent(app);
    const date = addDays(localNow('Europe/Amsterdam').date, 30);
    const withCompetition = (
      await agent
        .post('/api/v1/plan/competitions')
        .send({
          name: 'Fight night',
          date,
          sportId: builtIn.kickboxing,
          kind: 'Amateur, 3 x 2 min',
          weightClassKg: 75,
        })
        .expect(201)
    ).body as Plan;
    const competition = withCompetition.competitions[0]!;
    expect(competition).toMatchObject({ name: 'Fight night', date, weightClassKg: 75 });

    const bad = await agent
      .put('/api/v1/plan/weight-cut')
      .send({ startKg: 80, targetKg: 82, deadline: date });
    expect(bad.body.error.fields).toEqual({ targetKg: 'not_lower' });

    const plan = (
      await agent
        .put('/api/v1/plan/weight-cut')
        .send({ startKg: 80, targetKg: 75, deadline: date, competitionId: competition.id })
        .expect(200)
    ).body as Plan;
    expect(plan.weightCut).toMatchObject({ startKg: 80, targetKg: 75, deadline: date });

    const today = (await agent.get('/api/v1/plan/today')).body as Today;
    expect(today.nextCompetition?.name).toBe('Fight night');
    expect(today.weightCut?.targetKg).toBe(75);

    const stopped = (await agent.delete('/api/v1/plan/weight-cut').expect(200)).body as Plan;
    expect(stopped.weightCut).toBeNull();
  });
});
