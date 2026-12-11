const assert = require('node:assert/strict');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({channel: 'msedge'});
  try {
    for (const [width, height] of [[1440, 900], [1024, 768], [768, 1024], [390, 844]]) {
      if (process.argv[2] && width !== Number(process.argv[2])) continue;
      const page = await browser.newPage({viewport: {width, height}});
      const url = 'http://localhost/lcn/therapie_detail.php?treatment_id=346&demo=1#wirkung';
      const panel = page.locator('#wirkung');
      const footer = panel.locator('.therapy-experience-footer-nav');
      for (const mode of ['explore', 'review', 'off']) {
        await page.goto(url);
        await page.evaluate(mode => {
          sessionStorage.setItem('lcn_therapy_guide:346', JSON.stringify({mode: mode === 'off' ? 'review' : mode}));
          if (mode === 'off') localStorage.setItem('lcn_therapy_guide_disabled', '1');
          else localStorage.removeItem('lcn_therapy_guide_disabled');
        }, mode);
        await page.reload();
        await footer.waitFor();
        const structure = () => panel.locator('.therapy-guide-note details').evaluateAll(nodes => nodes.map(node => ({text: node.textContent, open: node.open})));
        const before = await structure();
        assert.equal(await panel.getByRole('button', {name: 'Orientierung zurückholen', exact: true}).count(), mode === 'off' ? 1 : 0);
        assert.ok(await footer.evaluate(element => element === element.parentElement.lastElementChild && element.getBoundingClientRect().right <= innerWidth));
        assert.deepEqual(await footer.getByRole('button').allInnerTexts(), width <= 750
          ? ['← Überblick', 'Weiter →']
          : ['← Zurück zum Überblick', 'Weiter zur Belastung →']);
        assert.ok(await footer.evaluate(element => {
          const row = element.getBoundingClientRect();
          const [back, next] = Array.from(element.children, button => button.getBoundingClientRect());
          return Math.abs(back.left - row.left) < 2 && Math.abs(next.right - row.right) < 2 && back.right < next.left;
        }));
        if (mode !== 'review') {
          await footer.evaluate(element => element.scrollIntoView({block: 'end', behavior: 'instant'}));
          const suffix = mode === 'off' ? '-ohne' : '';
          await page.screenshot({path: `output/therapie-erfahrung-orientierung-${width}${suffix}.png`});
        }
        await footer.getByRole('button', {name: /Weiter zu/}).click();
        await page.locator('#termin').waitFor();
        assert.equal(await footer.isVisible(), false);
        assert.equal(await page.getByRole('dialog').count(), 0);
        if (mode !== 'explore') {
          const completed = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lcn_therapy_guide:346')).finishedSections?.wirkung);
          assert.equal(Boolean(completed), mode === 'review');
        }
        await page.locator('[data-view="wirkung"]').first().click();
        await footer.waitFor();
        assert.deepEqual(await structure(), before);
        await footer.getByRole('button', {name: /Zurück zu/}).click();
        await page.locator('#ueberblick').waitFor();
        assert.equal(await footer.isVisible(), false);
      }
      console.log(`PASS ${width}×${height} Lesen, Beitragen und ohne Orientierung`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
