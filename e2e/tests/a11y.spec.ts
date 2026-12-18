import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Accessibility baseline (T43): the public pages and the signed-in shell
 * have no serious or critical axe violations (WCAG 2.1 A/AA, which includes
 * 4.5:1 text contrast) in either theme.
 */
const THEMES = ['light', 'dark'] as const;

async function expectNoSeriousViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  );
  const summary = serious.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(summary, `${label}\n${summary.join('\n')}`).toEqual([]);
}

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.use({ colorScheme: theme });

    test('landing and sign-in pages', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('html')).toHaveClass(new RegExp(theme === 'dark' ? 'dark' : 'light'));
      await expectNoSeriousViolations(page, `/ (${theme})`);

      await page.goto('/sign-in');
      await expect(page.locator('#email')).toBeVisible();
      await expectNoSeriousViolations(page, `/sign-in (${theme})`);
    });

    test('the signed-in shell on /home', async ({ page }) => {
      const email = `a11y-${theme}+${Date.now()}@e2e.luxa.app`;
      const password = 'Smoke-test-pass-2026';
      await page.goto('/auth/signup');
      await page.locator('#firstName').fill('Ada');
      await page.locator('#lastName').fill('Axe');
      await page.locator('#businessName').fill('Axe Test Store');
      await page.locator('#email').fill(email);
      await page.locator('#password').fill(password);
      await page.locator('#confirm').fill(password);
      await page.locator('button[type="submit"]').click();
      await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

      await page.goto('/home');
      await expect(page.getByRole('heading', { level: 1, name: /Ada/ })).toBeVisible();
      await expect(page.getByRole('complementary', { name: 'Main' })).toBeVisible();
      await expectNoSeriousViolations(page, `/home (${theme})`);
    });
  });
}
