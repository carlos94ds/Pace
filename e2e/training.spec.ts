import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

/**
 * Walks through the check-in questions of a second training on the same day: sleep and the
 * body were answered with the first one, so they aren't asked again.
 */
async function checkIn(
  page: Page,
  a: {
    training: string;
    late?: boolean;
    rating: string;
    energy: string;
    /** The injury from the previous training, to answer "still the same". */
    sameInjury?: string;
  },
) {
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Question 1 of 5')).toBeVisible();
  await dialog.getByLabel('Training', { exact: true }).fill(a.training);
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Were you on time?')).toBeVisible();
  await dialog.getByRole('button', { name: a.late ? 'Late' : 'On time' }).click();
  if (a.late) {
    await dialog.getByLabel('Why were you late?').fill('Traffic');
    await dialog.getByRole('button', { name: 'Next' }).click();
  }
  await dialog.getByRole('button', { name: new RegExp(a.rating) }).click();
  await dialog.getByLabel('What made it go badly?').fill('Slept badly');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: new RegExp(a.energy) }).click();
  await dialog.getByLabel('Why was your energy low?').fill('Short night');
  await dialog.getByRole('button', { name: 'Next' }).click();
  if (a.sameInjury) {
    // The last training had an injury: Grindlog asks if it's still the same one, and then
    // doesn't ask where it hurts or why again.
    await expect(dialog.getByText('Do you still have your injury?')).toBeVisible();
    await expect(
      dialog.getByText(`Last training you had an injury: ${a.sameInjury}`),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Yes, still the same injury' }).click();
    await expect(dialog.getByLabel(/Where does it hurt/)).toBeHidden();
    await dialog.getByRole('button', { name: 'Yes, I could keep training' }).click();
    await dialog.getByRole('button', { name: 'Next' }).click();
  } else {
    await dialog.getByRole('button', { name: 'No', exact: true }).click();
  }
  await expect(dialog.getByRole('heading', { name: 'Check your answers' })).toBeVisible();
}

/** After saving, Grindlog offers to fill in techniques; this test says no. */
async function finish(page: Page) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save training' }).click();
  await expect(dialog.getByText('Training saved.')).toBeVisible();
  await dialog.getByRole('button', { name: 'No, done' }).click();
  await expect(dialog).toBeHidden();
}

// Logging, editing and deleting trainings through the calendar, history and settings.
test('training calendar', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('status of 401')) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  const shot = (name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });

  const id = randomUUID().slice(0, 8);
  const password = 'correct-horse-battery';
  await page.goto('/register');
  await page.getByLabel('First name').fill('Carlos');
  await page.getByLabel('Username').fill(`e2e_${id}`);
  await page.getByLabel('Email').fill(`e2e-${id}@test.pace.invalid`);
  await page.getByLabel('Password').fill(password);
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await page.getByRole('button', { name: 'Create account' }).click();
  // New accounts start in the guided setup; these tests skip it.
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('button', { name: 'Finish later' }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();

  // The check-in asks one question at a time, in the order of the day; empty answers are
  // not accepted, and the duration isn't asked (it is changed in the summary).
  await page.getByRole('button', { name: 'Add training' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Type at least 2 letters.')).toBeVisible();
  await dialog.getByLabel('Training', { exact: true }).fill('MMA');
  await dialog.getByRole('button', { name: 'Next' }).click();
  // The day's first training starts with sleep, with a reason when it's bad.
  await expect(dialog.getByText('How did you sleep?')).toBeVisible();
  await dialog.getByRole('button', { name: /Very bad/ }).click();
  await dialog.getByLabel('Why did you sleep badly?').fill('Noisy street');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'On time' }).click();
  await dialog.getByRole('button', { name: /Good/ }).first().click();
  await dialog.getByLabel('What made it go well?').fill('Great sparring partner');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: /High/ }).first().click();
  await dialog.getByRole('button', { name: 'Next' }).click(); // the reason is optional
  await dialog.getByRole('button', { name: 'Yes', exact: true }).click();
  // With an injury Grindlog asks whether the user could keep training.
  await dialog.getByLabel(/Where does it hurt/).fill('Left knee');
  await dialog.getByLabel(/Why do you think/).fill('Landed wrong');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByText('Choose whether you could keep training.')).toBeVisible();
  await dialog.getByRole('button', { name: 'No, I had to stop' }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  // Nothing else is planned today, so last: how the body feels.
  await dialog.getByRole('button', { name: /Not good/ }).click();
  await dialog.getByLabel('What do you feel in your body?').fill('Sore knee');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByRole('heading', { name: 'Check your answers' })).toBeVisible();
  await expect(dialog.getByText('Noisy street')).toBeVisible();
  await expect(dialog.getByText('Left knee')).toBeVisible();
  await expect(dialog.getByText('Sore knee')).toBeVisible();
  await expect(dialog.getByText('Landed wrong')).toBeVisible();
  await expect(dialog.getByText('Great sparring partner')).toBeVisible();
  // Without a schedule the duration is an hour; change it here.
  await dialog.getByRole('button', { name: 'Change: Time' }).click();
  await dialog.getByRole('button', { name: '1:30 h', exact: true }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByLabel(/Anything else to add/).fill('Good sparring, slow start.');
  await shot('form');
  // After saving Grindlog offers to fill in the techniques.
  await dialog.getByRole('button', { name: 'Save training' }).click();
  await expect(dialog.getByText(/which techniques you did/)).toBeVisible();
  await dialog.getByRole('button', { name: 'No, done' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText('1:30 h').filter({ visible: true }).first()).toBeVisible();
  const stats = page.locator('section', { has: page.getByRole('heading', { name: 'This month' }) });
  await expect(stats.getByText('Training days').locator('..')).toContainText('1');
  await expect(stats.getByText('Hours', { exact: true }).locator('..')).toContainText('1.5');
  await shot('calendar-month');

  // Edit it from the day panel: the summary opens, one answer is changed.
  await page
    .getByRole('button', { name: /MMA.*1:30 h/ })
    .last()
    .click();
  await expect(dialog.getByRole('heading', { name: 'Check your answers' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Change: Time' }).click();
  await expect(dialog.getByLabel('Hours')).toHaveValue('1');
  await expect(dialog.getByLabel('Minutes')).toHaveValue('30');
  await dialog.getByRole('button', { name: '1:00 h', exact: true }).click();
  await dialog.getByRole('button', { name: 'Next' }).click();
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('1:00 h').filter({ visible: true }).first()).toBeVisible();

  // A second training with a name the user types: it becomes a sport of their own.
  await page.getByRole('button', { name: 'Add training' }).first().click();
  await checkIn(page, {
    training: 'Sambo',
    late: true,
    rating: 'Not great',
    energy: 'Low',
    sameInjury: 'Left knee',
  });
  // The injury text from last time is kept.
  await expect(dialog.getByText('Left knee')).toBeVisible();
  await finish(page);
  await expect(stats.getByText('Trainings', { exact: true }).locator('..')).toContainText('2');

  await page.getByText('Week', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Sambo/ })).toBeVisible();
  await shot('calendar-week');

  // History with a filter, then delete the Sambo training.
  await page.getByRole('link', { name: 'All sessions' }).first().click();
  await expect(page.getByRole('button', { name: /MMA|Sambo/ })).toHaveCount(2);
  await page.getByLabel('Sport').selectOption({ label: 'Sambo' });
  await expect(page).toHaveURL(/sportId=/);
  await expect(page.getByRole('button', { name: /Sambo/ })).toHaveCount(1);
  await shot('history');
  await page.getByRole('button', { name: /Sambo/ }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No trainings match these filters')).toBeVisible();

  // The now unused sport can be removed in settings.
  await page.goto('/settings#sports');
  await page.getByRole('button', { name: 'Delete: Sambo' }).click();
  await expect(page.getByText("You haven't added any sports of your own yet.")).toBeVisible();

  await page.goto('/settings#delete');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByRole('dialog').getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page).toHaveURL(/\/login$/);

  expect(errors).toEqual([]);
});
