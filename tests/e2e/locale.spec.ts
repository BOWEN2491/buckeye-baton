import { expect, test, type Locator } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test.use({ locale: 'zh-CN' });

const englishMonth = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;
const cjk = /[\u3040-\u30ff\u3400-\u9fff]/;

async function expectEnglishDate(date: Locator) {
  await expect(date).toBeVisible();
  await expect(date).toHaveText(englishMonth);
  await expect(date).not.toHaveText(cjk);
}

test('Inbox and project dates render in English in a zh-CN browser', async ({ page, request }) => {
  const projectPath = '/projects/p4-mia-finished';
  const title = `Date locale regression ${randomUUID()}`;
  const response = await request.post(`/api${projectPath}/questions`, {
    headers: { 'x-demo-user-id': 'student-alex' },
    data: { title, body: '', wantsMentor: false, dueAt: null },
  });
  expect(response.status()).toBe(201);

  await page.goto('/');
  expect(await page.evaluate(() => navigator.language)).toBe('zh-CN');
  const identity = page.getByLabel('Exploring as');
  await identity.selectOption('student-mia');
  await expect(identity).toHaveValue('student-mia');

  await page.goto('/inbox');
  const activity = page.getByRole('listitem', {
    name: 'Alex Chen asked a question on your project',
    exact: true,
  }).filter({ hasText: title });
  await expectEnglishDate(activity.locator('.inbox-meta .metadata'));

  await page.goto(projectPath);
  const question = page.getByRole('article', { name: title, exact: true });
  await expectEnglishDate(question.getByText(/^Asked by Alex Chen ·/));

  const referredQuestion = page.getByRole('article', {
    name: 'How should the kiosk show stale data?',
    exact: true,
  });
  const referral = referredQuestion.locator('.referral-row > p').filter({
    hasText: 'referred',
  });
  await expectEnglishDate(referral);
});
