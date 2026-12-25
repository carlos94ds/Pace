import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const localIso = (daysFromNow: number) => {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
};

// Recovery on the home page: the morning sleep question, the score, the load and tapering, and
// a check-in that doesn't ask about sleep again.
test('recovery card, sleep once a day and tapering', async ({ page }, testInfo) => {
  const shot = (name: string) => card.screenshot({ path: testInfo.outputPath(`${name}.png`) });
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('status of 401')) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  const id = randomUUID().slice(0, 8);
  await page.goto('/register');
  await page.getByLabel('First name').fill('Carlos');
  await page.getByLabel('Username').fill(`e2e_${id}`);
  await page.getByLabel('Email').fill(`e2e-${id}@test.pace.invalid`);
  await page.getByLabel('Password').fill('correct-horse-battery');
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: 'Finish later' }).click();
  await expect(page).toHaveURL(/\/$/);

  // First thing in the day: how did you sleep? Also without any training or schedule.
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Recovery' }) });
  const form = card.getByRole('form', { name: 'Sleep last night' });
  await expect(form.getByText('How did you sleep?')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled();
  // Hours: the first tap starts at 7, then half hours.
  await form.getByRole('button', { name: 'More sleep' }).click();
  await form.getByRole('button', { name: 'More sleep' }).click();
  await form.getByRole('button', { name: 'More sleep' }).click();
  await expect(form.getByText('8 h')).toBeVisible();
  await shot('sleep-question');
  await form.getByRole('button', { name: /Good/ }).first().click();
  await form.getByLabel('What made you sleep well?').fill('Early night');
  await form.getByRole('button', { name: 'Save' }).click();

  // Sleep "good" (75) and 8 hours (100): 85, well recovered.
  await expect(form).toBeHidden();
  await expect(card.getByText('85', { exact: true })).toBeVisible();
  await expect(card.getByText('Well recovered', { exact: true })).toBeVisible();
  await expect(card.getByText('Well recovered. A good day to train hard.')).toBeVisible();
  await expect(card.getByText('Still learning your usual week')).toBeVisible();
  await expect(card.getByText('Last 14 days').first()).toBeVisible();

  // Changing the night: the form comes back with the answer, and cancel keeps it.
  await card.getByRole('button', { name: 'Change sleep' }).click();
  await expect(form.getByRole('button', { name: /Good/ }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(card.getByText('85', { exact: true })).toBeVisible();

  // A competition in five days: the card shows how to taper.
  const res = await page.request.post('/api/v1/plan/competitions', {
    data: { name: 'Winter Gala', date: localIso(5), sportId: null, kind: null },
  });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(card.getByText('Tapering for Winter Gala')).toBeVisible();
  await expect(card.getByText('5 days left')).toBeVisible();
  await expect(card.getByText(/about 60% of your usual week/)).toBeVisible();
  await shot('recovery-taper');

  // A check-in today doesn't ask about sleep again: the morning answer is used.
  await page.getByRole('button', { name: 'Add training' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Training', { exact: true }).fill('MMA');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Were you on time?')).toBeVisible();
  await dialog.getByRole('button', { name: 'On time' }).click();
  await dialog.getByRole('button', { name: /Okay/ }).click();
  await dialog.getByRole('button', { name: /Normal/ }).click();
  await dialog.getByRole('button', { name: 'No', exact: true }).click(); // injury
  // Nothing planned later today: how the body feels comes last.
  await expect(dialog.getByText('How does your body feel?')).toBeVisible();
  await dialog.getByRole('button', { name: /Okay/ }).click();
  await expect(dialog.getByRole('heading', { name: 'Check your answers' })).toBeVisible();
  await expect(dialog.getByText('Good · 8 h')).toBeVisible();
  await expect(dialog.getByText('Early night')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save training' }).click();
  await dialog.getByRole('button', { name: 'No, done' }).click();
  await expect(dialog).toBeHidden();

  // The training counts in the load: an hour in the last seven days.
  await expect(card.getByText('1 h', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
