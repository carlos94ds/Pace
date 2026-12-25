import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

// Opening the app after a planned training asks right away whether you trained.
test('check-in question when the app opens', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('status of 401')) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  const id = randomUUID().slice(0, 8);
  const email = `e2e-${id}@test.pace.invalid`;
  await page.goto('/register');
  await page.getByLabel('First name').fill('Carlos');
  await page.getByLabel('Username').fill(`e2e_${id}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct-horse-battery');
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Finish later' }).click();
  await expect(page).toHaveURL(/\/$/);

  // Two trainings yesterday (always over, whatever time the test runs), set up "a week ago".
  const sports = (await (await page.request.get('/api/v1/sports')).json()) as {
    id: string;
    slug: string | null;
  }[];
  const kickboxing = sports.find((s) => s.slug === 'kickboxing')!.id;
  const yesterday = new Date(Date.now() - 86_400_000);
  const weekday = ((yesterday.getDay() + 6) % 7) + 1;
  const yesterdayIso = [
    yesterday.getFullYear(),
    String(yesterday.getMonth() + 1).padStart(2, '0'),
    String(yesterday.getDate()).padStart(2, '0'),
  ].join('-');
  const res = await page.request.put('/api/v1/plan/schedule', {
    data: {
      slots: [
        { weekday, start: '00:00', end: '00:20', sportId: kickboxing },
        { weekday, start: '00:20', end: '00:40', sportId: kickboxing },
      ],
    },
  });
  expect(res.ok()).toBe(true);
  const list = await page.request.put('/api/v1/plan/techniques', {
    data: { items: [{ sportId: kickboxing, name: 'Low kick', target: 10 }] },
  });
  expect(list.ok()).toBe(true);
  execFileSync('npm', ['run', 'schedule:backdate', '-w', 'server', '--', email], {
    stdio: 'ignore',
  });

  // Opening the app: the question is there at once, and can be closed or skipped.
  await page.reload();
  const prompt = page.getByRole('dialog', { name: 'Your training' });
  await expect(prompt.getByText('Did you train then?')).toBeVisible();
  await expect(prompt.getByText('1 more training after this')).toBeVisible();
  await prompt.getByRole('button', { name: 'Close' }).click();
  await expect(prompt).toBeHidden();
  // Closed means: not again while the app stays open.
  await page.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(prompt).toBeHidden();

  // The next time the app opens it asks again.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(prompt.getByText('Did you train then?')).toBeVisible();

  // Yes: straight into the check-in, without asking for the sport or the time.
  await prompt.getByRole('button', { name: 'Yes', exact: true }).click();
  const checkIn = page.getByRole('dialog', { name: 'Add training' });
  // The day's first training starts with sleep. The body isn't asked: another training follows.
  await expect(checkIn.getByText('Question 1 of 5')).toBeVisible();
  await expect(checkIn.getByText('How did you sleep?')).toBeVisible();
  await checkIn.getByRole('button', { name: /Okay/ }).click(); // sleep
  await expect(checkIn.getByText('Were you on time?')).toBeVisible();
  await checkIn.getByRole('button', { name: 'Late' }).click();
  await checkIn.getByLabel('Why were you late?').fill('Traffic');
  await checkIn.getByRole('button', { name: 'Next' }).click();
  await expect(checkIn.getByText('How was your training?')).toBeVisible();
  await checkIn.getByRole('button', { name: /Okay/ }).click();
  await checkIn.getByRole('button', { name: /Normal/ }).click();
  await checkIn.getByRole('button', { name: 'No', exact: true }).click(); // injury
  await expect(checkIn.getByText('How does your body feel?')).toBeHidden();
  await expect(checkIn.getByText('Traffic')).toBeVisible();
  await expect(checkIn.getByRole('heading', { name: 'Check your answers' })).toBeVisible();
  // The duration comes from the schedule: 20 minutes.
  await expect(checkIn.getByText('20 min')).toBeVisible();
  await checkIn.getByRole('button', { name: 'Save training' }).click();
  // Then Grindlog asks which techniques were done, from any sport.
  await expect(checkIn.getByText(/which techniques you did/)).toBeVisible();
  await checkIn.getByRole('button', { name: 'Yes, fill in techniques' }).click();
  await checkIn.getByRole('button', { name: 'More: Low kick' }).click();
  await checkIn.getByRole('button', { name: 'More: Low kick' }).click();
  await expect(checkIn.getByText('Total: 2×')).toBeVisible();
  // Something from another sport, added on the spot.
  await checkIn.getByLabel('Sport of the technique').selectOption({ label: 'Striking' });
  await checkIn.getByLabel('Technique', { exact: true }).fill('No-look body shot');
  await checkIn.getByLabel('Times', { exact: true }).last().fill('2');
  await checkIn.getByRole('button', { name: 'Add' }).click();
  await expect(checkIn.getByLabel('Times: No-look body shot')).toHaveValue('2');
  await checkIn.getByRole('button', { name: 'Save' }).click();
  await expect(checkIn).toBeHidden();

  // No: the second training asks why. It was the day's last one, so how the body feels is
  // still asked; then nothing is left to ask.
  await expect(prompt.getByText('Did you train then?')).toBeVisible();
  await prompt.getByRole('button', { name: 'No', exact: true }).click();
  const missed = page.getByRole('dialog', { name: "Didn't train" });
  await expect(missed.getByRole('button', { name: 'No motivation' })).toBeVisible();
  await missed.getByRole('button', { name: 'Overslept' }).click();
  await missed.getByRole('button', { name: 'Next' }).click();
  await expect(missed.getByText('How does your body feel?')).toBeVisible();
  await missed.getByRole('button', { name: /Not good/ }).click();
  await missed.getByLabel('What do you feel in your body?').fill('Tired legs');
  await missed.getByRole('button', { name: 'Save' }).click();
  await expect(missed).toBeHidden();
  await expect(prompt).toBeHidden();
  await page.reload();
  await expect(prompt).toBeHidden();

  // The overview counts every technique over all trainings.
  await page.goto('/plan#techniques');
  const overview = page.locator('#techniques');
  await overview
    .getByRole('button', { name: /^Striking/ })
    .first()
    .click();
  await expect(overview.getByText('No-look body shot').first()).toBeVisible();
  await expect(overview.getByText('2× in total').first()).toBeVisible();
  // Forgot one: tap + in the overview, and it stays after a reload.
  const counted = page.waitForResponse((r) => r.url().includes('/entries') && r.ok());
  await overview.getByRole('button', { name: 'More: No-look body shot' }).first().click();
  await counted;
  await expect(overview.getByText('3× in total').first()).toBeVisible();
  await page.reload();
  await page
    .locator('#techniques')
    .getByRole('button', { name: /^Striking/ })
    .first()
    .click();
  await expect(page.locator('#techniques').getByText('3× in total').first()).toBeVisible();

  // The calendar tells the same story: the training as a session, the other one missed.
  await page.goto(`/calendar?view=week&date=${yesterdayIso}`);
  await expect(page.getByText(/Missed · Overslept/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Kickboxing.*20 min/ }).first()).toBeVisible();
  expect(errors).toEqual([]);

  // Leave no test account behind.
  const removed = await page.request.delete('/api/v1/me', {
    data: { password: 'correct-horse-battery' },
  });
  expect(removed.ok()).toBe(true);
});
