import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

/** Weekday name in English, as the schedule editor shows it. */
const weekdayName = (date: Date) => date.toLocaleDateString('en', { weekday: 'long' });

// The guided setup after registering and the plan page. The "did you train?" question itself
// needs a schedule from before today, so the API tests cover it (server/src/modules/plan).
test('guided setup and plan page', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('status of 401')) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  const shot = (name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });

  const id = randomUUID().slice(0, 8);
  await page.goto('/register');
  await page.getByLabel('First name').fill('Carlos');
  await page.getByLabel('Username').fill(`e2e_${id}`);
  await page.getByLabel('Email').fill(`e2e-${id}@test.pace.invalid`);
  await page.getByLabel('Password').fill('correct-horse-battery');
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/welcome$/);

  // 1. Sports: at least one is required, several can be picked.
  await expect(
    page.getByRole('heading', { name: 'Welcome, Carlos! Which sports do you do?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Pick at least one sport.')).toBeVisible();
  await page.getByRole('button', { name: 'Kickboxing' }).click();
  await page.getByRole('button', { name: 'Wrestling' }).click();
  await page.getByRole('button', { name: 'Next' }).click();

  // 2. Schedule: two trainings on one day.
  await expect(page.getByRole('heading', { name: 'When do you train?' })).toBeVisible();
  const today = page.getByRole('group', { name: weekdayName(new Date()), exact: true });
  await today.getByRole('button', { name: 'Training' }).click();
  await page.getByRole('button', { name: 'Another training on this day' }).first().click();
  await shot('setup-schedule');
  await page.getByRole('button', { name: 'Next' }).click();

  // 3. Techniques for kickboxing.
  await expect(
    page.getByRole('heading', { name: 'Which techniques do you want to keep count of?' }),
  ).toBeVisible();
  await page.getByLabel('Add a technique for Kickboxing').fill('Spinning kick to the body');
  await page.getByLabel('Add a technique for Kickboxing').press('Enter');
  await page.getByRole('button', { name: 'Next' }).click();

  // 4. Competition: no. 5. Weight cut: no → dashboard.
  await expect(
    page.getByRole('heading', { name: 'Do you have a competition planned?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Are you losing weight?' })).toBeVisible();
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: 'Edit schedule' })).toBeVisible();

  // The plan page shows everything from the setup.
  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'My plan', level: 1 })).toBeVisible();
  // Every day and every list starts folded in; a tap opens it.
  const day = page
    .locator('#schedule')
    .getByRole('button', { name: new RegExp(`^${weekdayName(new Date())}`, 'i') });
  await expect(day).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Another training on this day' })).toBeHidden();
  await day.click();
  await expect(day).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Another training on this day' })).toBeVisible();
  const lists = page.locator('#techniques').getByRole('button', { name: /^Kickboxing/ });
  await expect(lists).toHaveCount(2);
  await lists.last().click();
  await expect(
    page.locator('#techniques').getByLabel('Technique', { exact: true }).first(),
  ).toHaveValue('Spinning kick to the body');
  await shot('plan');
  expect(errors).toEqual([]);

  // Leave no test account behind.
  const removed = await page.request.delete('/api/v1/me', {
    data: { password: 'correct-horse-battery' },
  });
  expect(removed.ok()).toBe(true);
});
