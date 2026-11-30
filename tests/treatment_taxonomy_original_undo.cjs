const {chromium} = require('playwright');
const {expect} = require('playwright/test');
const assert = require('node:assert/strict');

const base = 'http://localhost/lcn/';
const api = base + 'api/treatment_taxonomy_feedback.php';
const fields = ['treatmentname', 'typ', 'unterkategorie'];

(async () => {
  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try {
    for (const [width, height, touch] of [[1440, 900, false], [768, 1024, true], [390, 844, true]]) {
      const context = await browser.newContext({viewport: {width, height}, hasTouch: touch, isMobile: touch});
      const setOverviewVote = async stance => {
        const response = await context.request.post(api, {
          headers: {Origin: 'http://localhost'}, data: {id: 693, field: 'overview', stance}
        });
        assert.equal((await response.json()).ok, true);
      };
      try {
        await setOverviewVote(1);
        const page = await context.newPage();
        await page.goto(base + 'therapie_detail.php?treatment_id=693#ueberblick');
        await page.locator('.ux-taxonomy-feedback [data-stance="-1"]').click();
        const dialog = page.locator('.ux-taxonomy-community[open]');
        for (const [index, field] of fields.entries()) {
          const button = dialog.locator(`[data-taxonomy-field="${field}"] .ux-taxonomy-current-option`).getByRole('button');
          await expect(button).toHaveCount(1);
          await expect(button).toHaveAttribute('aria-pressed', 'true');
          await expect(button).toHaveAccessibleName(/^Bestätigung zurücknehmen:/);
          await button.click();
          await expect(button).toHaveAttribute('aria-pressed', 'false');
          await expect(page.locator('.ux-taxonomy-withdraw')).toHaveCount(0);

          const response = await context.request.get(api + '?id=693&field=overview');
          const state = await response.json();
          assert.deepEqual(fields.map(key => state.field_votes[key].own), fields.map((_, i) => Number(i > index)));

          await button.click();
          await expect(button).toHaveAttribute('aria-pressed', 'true');
          await expect(button).toHaveCount(1);
          await button.click();
          await expect(button).toHaveAttribute('aria-pressed', 'false');
        }
        console.log(`PASS ${width}×${height}: one button per field, toggling and independent votes`);
      } finally {
        try { await setOverviewVote(0); } finally { await context.close(); }
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
