import { expect, test } from '@playwright/test';

// The card's Unread label and Mark as read follow the same rule as the server's unreadCount:
// unread Activity, or an unread invitation that is still pending. A cancelled or expired invitation
// stays visible as history but is not presented as unread. The Inbox response is mocked so the
// rule is checked independently of runner timing.
const base = { readAt: null, projectId: 'p3-old-paused', projectTitle: 'Study Room Finder Pilot', questionId: null, href: '/projects/p3-old-paused' };
const invitation = (id: string, status: string, actionable: boolean) => ({
  ...base, id, kind: 'invitation', createdAt: '2026-11-20T15:00:00.000Z', invitationKind: 'pickup', status,
  expiresAt: '2026-11-27T15:00:00.000Z', respondedAt: null, actionable, matchedTags: ['maps'],
  evidence: [{ projectId: 'p4-mia-finished', projectTitle: 'Campus Map Kiosk', kind: 'shared_experience' }],
  reason: 'You shared a finished project about maps. This project uses maps too.',
});
const page1 = {
  items: [
    invitation('mock-pending', 'pending', true),
    invitation('mock-cancelled', 'cancelled', false),
    invitation('mock-expired', 'expired', false),
  ],
  nextCursor: null, unreadCount: 1, asOf: '2026-11-21T15:00:00.000Z',
};

test('cancelled and expired invitations are not shown as unread; pending ones are', async ({ page }) => {
  const patches: string[] = [];
  await page.route(url => url.pathname === '/api/inbox', route => route.fulfill({ json: { data: page1 } }));
  await page.route(url => url.pathname.startsWith('/api/inbox/mock-'), route => {
    patches.push(route.request().url());
    return route.fulfill({ json: { data: { ...page1.items[1], readAt: '2026-11-21T15:01:00.000Z' } } });
  });
  await page.goto('/');
  await page.getByLabel('Exploring as').selectOption('student-mia');
  await page.goto('/inbox');

  const cards = page.locator('li.inbox-item');
  await expect(cards).toHaveCount(3);
  const [pending, cancelled, expired] = [cards.nth(0), cards.nth(1), cards.nth(2)];

  await expect(pending.getByText('Status: Pending')).toBeVisible();
  await expect(pending.locator('.inbox-unread')).toHaveText('Unread');
  await expect(pending.getByRole('button', { name: 'Mark as read' })).toBeVisible();
  await expect(pending).toHaveClass(/\bunread\b/);

  for (const [card, label] of [[cancelled, 'Cancelled'], [expired, 'Expired']] as const) {
    await expect(card.getByText(`Status: ${label}`)).toBeVisible();
    await expect(card.locator('.inbox-unread')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Mark as read' })).toHaveCount(0);
    await expect(card).not.toHaveClass(/\bunread\b/);
  }
  await expect(page.getByText('1 unread')).toBeVisible();

  // Opening a cancelled invitation does not send a read request.
  await cancelled.getByRole('link', { name: 'View project' }).click();
  await expect(page).toHaveURL(/\/projects\/p3-old-paused$/);
  expect(patches).toEqual([]);
});
