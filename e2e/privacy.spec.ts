import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('privacy policy, consent and data download', async ({ page }, testInfo) => {
  const id = randomUUID().slice(0, 8);
  const password = 'correct-horse-battery';
  const shot = (name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });

  // Readable without an account, in the visitor's language.
  await page.goto('/login');
  await page.getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your rights' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('{{');
  await shot('policy');

  // Registering without ticking the boxes is refused; they are never ticked in advance.
  await page.goto('/register');
  await page.getByLabel('First name').fill('Privacy');
  await page.getByLabel('Username').fill(`e2e_${id}`);
  await page.getByLabel('Email').fill(`e2e-${id}@test.pace.invalid`);
  await page.getByLabel('Password').fill(password);
  const boxes = page.getByRole('checkbox');
  await expect(boxes).toHaveCount(2);
  for (const box of await boxes.all()) await expect(box).not.toBeChecked();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText("You can't use Grindlog without ticking this box.")).toHaveCount(2);
  await shot('register');
  for (const box of await boxes.all()) await box.check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('button', { name: 'Finish later' }).click();
  await expect(page).toHaveURL(/\/$/);

  // The download holds the user's own data.
  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my data' }).click();
  const file = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
  expect(file.account.profile.username).toBe(`e2e_${id}`);

  // Someone who hasn't agreed to the current policy sees only the question.
  await page.route('**/api/v1/me', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), consentRequired: true } });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your consent, please' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Calendar' })).toHaveCount(0);
  await shot('consent');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('the reset token leaves the address bar', async ({ page }) => {
  await page.goto(`/reset-password#token=${'x'.repeat(43)}`);
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
  expect(page.url()).not.toContain('xxx');
  await page.getByLabel('New password').fill('a-brand-new-password');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('This link is invalid or has expired')).toBeVisible();
});
