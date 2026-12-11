const assert = require('node:assert/strict');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({channel: 'msedge'});
  try {
    for (const [type, id, url] of [
      ['therapy', 346, 'therapie_detail.php?treatment_id=346&demo=1'],
      ['doctor', 613, 'arzt_detail.html?id=613&demo=1']
    ]) {
      for (const width of [1440, 1024, 768, 390]) {
        const page = await browser.newPage({viewport: {width, height: 900}});
        page.setDefaultTimeout(8000);
        try {
          for (const mode of ['off', 'explore', 'review', 'unset']) {
            await page.goto('http://localhost/lcn/' + url, {waitUntil: 'domcontentloaded'});
            await page.evaluate(({type, id, mode}) => {
              const key = `lcn_${type}_guide`;
              if (mode === 'unset') {
                sessionStorage.removeItem(`${key}:${id}`);
                localStorage.removeItem(`${key}_preferred_mode`);
              } else {
                sessionStorage.setItem(`${key}:${id}`, JSON.stringify({mode: mode === 'off' ? 'review' : mode}));
              }
              if (mode === 'off') localStorage.setItem(`${key}_disabled`, '1');
              else localStorage.removeItem(`${key}_disabled`);
            }, {type, id, mode});
            await page.reload({waitUntil: 'domcontentloaded'});
            await page.locator('#ueberblick .detail-tab-footer').waitFor();
            const tabs = await page.locator('.side-nav [data-view]:not([hidden])').evaluateAll(links => links.map(link => link.dataset.view));
            for (const [index, tab] of tabs.entries()) {
              const footer = page.locator(`#${tab} > .detail-tab-footer`);
              const back = footer.locator('.detail-tab-back');
              const next = footer.locator('.detail-tab-next');
              await footer.waitFor();
              assert.equal(await page.locator('dialog[open]').count(), 0);
              assert.equal(await back.count(), Number(index > 0));
              assert.equal(await next.count(), Number(index < tabs.length - 1));
              assert.ok(await footer.evaluate(node => {
                const row = node.getBoundingClientRect();
                return node === node.parentElement.lastElementChild && row.left >= -1 && row.right <= innerWidth + 1;
              }), `${type} ${width}px ${mode} ${tab}`);
              if (index > 0) {
                await back.click();
                await page.locator(`#${tabs[index - 1]} > .detail-tab-footer`).locator('.detail-tab-next').click();
                await footer.waitFor();
              }
              if (index < tabs.length - 1) await next.click();
            }
            console.log(type, width, mode, tabs.length);
          }
        } finally {
          await page.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
