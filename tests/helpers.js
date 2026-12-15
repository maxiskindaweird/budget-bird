import { test as base, expect } from '@playwright/test';

const MODULES = ['money', 'dates', 'budgetMonth', 'categories', 'ledger', 'alerts', 'bills', 'goals', 'state', 'actions', 'backup', 'csv', 'store', 'insights', 'habits', 'suggest', 'overspend', 'owed', 'meter', 'search', 'webauthn', 'reminders', 'currency', 'review'];

/**
 * `run(fn, arg)` runs fn(M, arg) inside a real page on localhost, where M holds every logic
 * module imported from /budget-bird/js/logic/. Results come back as JSON.
 */
export const test = base.extend({
  run: async ({ page }, use) => {
    await page.goto('/__test__/');
    await use((fn, arg) =>
      page.evaluate(
        async ([src, arg, names]) => {
          const M = {};
          for (const n of names) M[n] = await import(`/budget-bird/js/logic/${n}.js`);
          // eslint-disable-next-line no-eval
          return (0, eval)(`(${src})`)(M, arg);
        },
        [fn.toString(), arg, MODULES],
      ),
    );
  },
});

export { expect };
