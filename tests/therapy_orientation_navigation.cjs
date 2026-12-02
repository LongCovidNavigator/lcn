const assert = require('node:assert/strict');
const {chromium} = require('playwright');

const base = 'http://localhost/lcn/';
const therapy = id => `${base}therapie_detail.php?treatment_id=${id}#alternativen`;

async function checkEmptyReading(page, guideState) {
  const id = 869;
  await page.route('**/api/treatment_answer.php?*', route => route.fulfill({json: {
    ok: true,
    counts: {effect: [], gamechanger: [], setting: [], pem: [], access: []},
    symptom_help: {symptoms: [], catalog: []}
  }}));
  await page.evaluate(id => {
    localStorage.setItem('lcn_dummy_data_enabled', '0');
    sessionStorage.setItem('lcn_therapy_guide:' + id, JSON.stringify({mode: 'alternatives'}));
  }, id);
  await page.goto(`${base}therapie_detail.php?treatment_id=${id}&demo=0#ueberblick`);

  const welcome = page.locator('[data-therapy-welcome]');
  const wheel = welcome.getByRole('listbox');
  const continueReading = welcome.getByRole('button', {name: 'Erfahrungen ansehen →', exact: true});
  const emptyState = page.getByRole('dialog', {name: 'Noch keine Erfahrungsberichte'});
  async function requestReading() {
    await wheel.press('End');
    await wheel.press('ArrowUp');
    await wheel.press('Enter');
    await continueReading.click();
    await emptyState.waitFor();
  }

  await requestReading();
  await page.keyboard.press('Escape');
  assert.equal(await emptyState.isVisible(), true);
  assert.equal((await guideState(id)).mode, 'alternatives');
  await emptyState.getByRole('button', {name: 'Zurück zum vorherigen Orientierungsmodus'}).click();
  await emptyState.waitFor({state: 'hidden'});
  assert.equal((await guideState(id)).mode, 'alternatives');

  await requestReading();
  await emptyState.getByRole('button', {name: 'Trotzdem wechseln', exact: true}).click();
  await emptyState.waitFor({state: 'hidden'});
  assert.equal((await guideState(id)).mode, 'explore');
  await page.reload();
  const reading = welcome.getByRole('option', {name: 'Erfahrungen der Community ansehen', selected: true});
  await reading.getByText('(Noch keine Angabe vorhanden)', {exact: true}).waitFor();
  assert.ok(await reading.evaluate(option => {
    const row = option.getBoundingClientRect();
    const label = option.querySelector('.therapy-wheel-label').getBoundingClientRect();
    return label.top >= row.top && label.bottom <= row.bottom;
  }));
  assert.equal(await continueReading.isVisible(), false);
  await wheel.press('Enter');
  await continueReading.click();

  for (const [view, expectedCharts] of [['wirkung', 2], ['termin', 2], ['zugang', 3]]) {
    const panel = page.locator('#' + view);
    await panel.locator('.therapy-guide-note').waitFor();
    const charts = panel.locator('.ux-chart:visible, .therapy-cost-slider:visible');
    assert.equal(await charts.count(), expectedCharts);
    for (const chart of await charts.all()) assert.equal(await chart.isVisible(), true);
    for (const note of await panel.locator('[data-community-note]').allTextContents()) {
      assert.match(note, /Noch keine\s+Community-Angaben/);
    }
    await panel.locator('.therapy-guide-next').click();
  }
  await page.locator('#symptome .ux-symptom-help').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
}

async function testOverviewWheel(browser, width) {
  const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: 'reduce'});
  page.setDefaultTimeout(10000);
  try {
    const overview = `${base}therapie_detail.php?treatment_id=869#ueberblick`;
    await page.goto(`${base}therapie_detail.php?treatment_id=869&anliegen=erfahrung#ueberblick`);
    const welcome = page.locator('[data-therapy-welcome]');
    const wheel = welcome.getByRole('listbox');
    const selected = name => welcome.getByRole('option', {name, selected: true});
    const reviewButton = welcome.getByRole('button', {name: 'Erfahrung teilen →', exact: true});

    await welcome.getByRole('heading', {name: 'Was führt dich hierher?'}).waitFor();
    await selected('Meine Erfahrung teilen').waitFor();
    assert.equal(await reviewButton.isVisible(), false);
    await wheel.press('Enter');
    await reviewButton.click();
    await page.locator('#wirkung .therapy-guide-note').waitFor();

    await page.locator('.side-nav [data-view="ueberblick"]').click();
    await selected('Meine Erfahrung teilen').waitFor();
    await page.goto(overview);
    await selected('Meine Erfahrung teilen').waitFor();
    await wheel.press('ArrowDown');
    await selected('Behandler:innen finden (Karte)').waitFor();

    for (const [mode, name] of [
      ['providers', 'Behandler:innen finden (Karte)'],
      ['symptoms', 'Bei welchem Symptom berichtet die Community von einer Linderung?']
    ]) {
      await page.evaluate(mode => sessionStorage.setItem('lcn_therapy_guide:869', JSON.stringify({mode})), mode);
      await page.reload();
      await selected(name).waitFor();
      assert.equal(await welcome.getByRole('heading', {name: 'Orientierung fortsetzen'}).count(), 0);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    console.log(`PASS ${width}px: overview wheel restores contribution, provider and symptom choices`);
  } finally {
    await page.close();
  }
}

async function testNavigation(browser, width) {
  const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: 'reduce'});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort());

  try {
    const dialog = page.locator('dialog.therapy-orientation[open]');
    const current = dialog.locator('[role="option"][aria-selected="true"]');
    const dismissOrientation = dialog.getByRole('button', {name: 'Ich brauche keine Orientierung', exact: true});
    const restoreOrientation = page.getByRole('button', {name: 'Orientierung zurückholen', exact: true});
    const guideState = id => page.evaluate(id => JSON.parse(sessionStorage.getItem('lcn_therapy_guide:' + id)), id);

    await page.goto(therapy(169));
    await current.getByText('Meine Erfahrung teilen', {exact: true}).waitFor();
    await dialog.getByRole('listbox').press('Escape');
    await restoreOrientation.click();
    await current.getByText('Meine Erfahrung teilen', {exact: true}).waitFor();
    await dismissOrientation.click();
    await restoreOrientation.click();
    await current.getByText('Meine Erfahrung teilen', {exact: true}).waitFor();
    await dialog.getByRole('listbox').press('End');
    await current.getByText('Therapiealternativen', {exact: true}).waitFor();
    await dialog.getByRole('listbox').press('Enter');
    await dialog.getByRole('button', {name: 'Alternativen ansehen →', exact: true}).click();
    await page.locator('#alternativen .therapy-guide-note').waitFor();

    await page.evaluate(() => {
      sessionStorage.setItem('lcn_therapy_guide:84', JSON.stringify({
        mode: 'review', minimized: true, finishedSections: {termin: true}
      }));
    });
    await page.locator('[data-stage-node="84"] a.ux-stage-name').click();
    await page.waitForURL(therapy(84));
    await page.locator('#alternativen .therapy-guide-note').waitFor();
    assert.equal(await dialog.count(), 0);
    const inherited = await guideState(84);
    assert.equal(inherited.mode, 'alternatives');
    assert.equal(inherited.minimized, false);
    assert.deepEqual(inherited.finishedSections, {termin: true});

    await page.evaluate(() => sessionStorage.setItem('lcn_therapy_guide:169', JSON.stringify({mode: 'review'})));
    await page.reload();
    await page.locator('#alternativen .therapy-guide-note').waitFor();
    assert.equal((await guideState(84)).mode, 'alternatives');
    await page.goBack();
    await page.waitForURL(therapy(169));
    await page.locator('#alternativen .therapy-guide-note').waitFor();
    assert.equal((await guideState(169)).mode, 'review');
    await page.goForward();
    await page.waitForURL(therapy(84));
    await page.locator('#alternativen .therapy-guide-note').waitFor();
    assert.equal((await guideState(84)).mode, 'alternatives');

    await page.locator('.side-nav [data-view="ueberblick"]').click();
    const welcome = page.locator('[data-therapy-welcome]');
    const alternatives = welcome.getByRole('option', {name: 'Therapiealternativen', selected: true});
    await alternatives.waitFor();
    assert.equal(await dialog.count(), 0);

    await page.goto(base + 'therapien_suche.html');
    const link = page.locator(':is(.treatment-table-detail-link, .treatment-card-title-link)'
      + '[href^="therapie_detail.php?treatment_id="]:not([href$="=169"], [href$="=84"], [href$="=346"]):visible').first();
    const resultUrl = new URL(await link.getAttribute('href'), base);
    const resultId = resultUrl.searchParams.get('treatment_id');
    await link.click();
    await page.waitForURL(resultUrl.href);
    await page.locator('[data-therapy-welcome] [role="option"][aria-selected="true"]')
      .getByText('Therapiealternativen', {exact: true}).waitFor();
    assert.equal(await guideState(resultId), null);
    await page.locator('.side-nav [data-view="alternativen"]').click();
    await current.getByText('Therapiealternativen', {exact: true}).waitFor();
    assert.equal(await guideState(resultId), null);

    await dismissOrientation.click();
    await restoreOrientation.waitFor();
    await page.goto(therapy(84));
    await restoreOrientation.waitFor();
    await page.locator('[data-stage-node="169"] a.ux-stage-name').click();
    await page.waitForURL(therapy(169));
    await restoreOrientation.waitFor();
    assert.equal(await dialog.count(), 0);

    await page.goto(therapy(346));
    await restoreOrientation.waitFor();
    assert.equal(await dialog.count(), 0);
    await page.goto(base + 'therapien_suche.html');
    await link.click();
    await page.waitForURL(resultUrl.href);
    await restoreOrientation.waitFor();
    assert.equal(await page.locator('[data-therapy-welcome] [role="listbox"]').count(), 0);
    await restoreOrientation.click();
    await alternatives.waitFor();
    assert.equal((await guideState(resultId)).mode, 'alternatives');

    await page.goto(therapy(346));
    await current.getByText('Therapiealternativen', {exact: true}).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await checkEmptyReading(page, guideState);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: orientation navigation, explicit mode changes and visible charts with no answers`);
  } finally {
    await page.close();
  }
}

async function checkCostLayouts(browser, width, height, tablet) {
  const page = await browser.newPage({viewport: {width, height}, screen: {width, height}, hasTouch: true, isMobile: true});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const id = 869;
  const url = `${base}therapie_detail.php?treatment_id=${id}&demo=0#zugang`;
  const writes = [];
  const own = {};
  const counts = {
    'unit_cost:GKV': [0, 3, 0, 0, 0, 0, 0, 0, 1, 0],
    'total_cost:GKV': [0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
    'unit_cost:CH-BASIC-CHF': [0, 3, 0, 0, 0, 0, 0, 0, 1, 0]
  };
  await page.route('**/api/treatment_answer.php*', route => {
    if (route.request().method() === 'POST') {
      const request = route.request().postDataJSON();
      assert.equal(request.include_comparison, '0');
      writes.push(request);
      const answer = request.question + ':' + request.context;
      if (request.action === 'answer') own[answer] = {value: request.value};
      if (request.action === 'clear') delete own[answer];
      if (request.action === 'move_cost_context') {
        for (const [field, selection] of Object.entries(own)) {
          delete own[field];
          own[field.split(':')[0] + ':' + request.context] = selection;
        }
      }
    } else {
      assert.equal(new URL(route.request().url()).searchParams.get('include_comparison'), '0');
    }
    const updated = structuredClone(counts);
    for (const [field, {value}] of Object.entries(own)) {
      const options = updated[field] ??= Array(10).fill(0);
      const index = {'komplett übernommen': 0, 'bis 100 €': field.startsWith('unit_cost:') ? 2 : 1, 'nicht anwendbar': 8, kostenlos: 9}[value];
      options[index]++;
    }
    return route.fulfill({json: {ok: true, counts: updated, own_answers: own}});
  });
  await page.route('**/api/exchange_rates.php', route => route.fulfill({
    json: {ok: true, date: '2026-12-01', rates: {EUR: 1, CHF: 0.94, USD: 1.1, GBP: 0.86}}
  }));
  await page.addInitScript(id => {
    const key = 'lcn_therapy_guide:' + id;
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, JSON.stringify({mode: 'explore'}));
  }, id);
  try {
    await page.goto(url);
    const compact = width < 834;
    const panel = page.locator('#zugang');
    const unit = panel.locator('[data-question="unit_cost"]');
    const total = panel.locator('[data-question="total_cost"]');
    const rail = page.locator('.side-nav .nav-items');
    const chart = compact ? '.therapy-cost-slider' : '.interactive-dot-scale';
    await unit.locator(chart + ':visible').waitFor();
    await total.locator(chart + ':visible').waitFor();
    await page.evaluate(() => document.querySelector('.ux-detail').lcnInitialAnswers);
    assert.equal(await panel.locator('.therapy-cost-special button:visible').count(), 4);
    assert.equal(await panel.getByRole('button', {name: 'Angabe speichern'}).count(), 0);
    assert.ok(await unit.locator('.cost-question-heading').evaluate(heading => {
      const title = heading.querySelector('h3').getBoundingClientRect();
      const count = heading.querySelector('[data-community-note]').getBoundingClientRect();
      return count.left >= title.right - 1 && Math.abs(count.top - title.top) < 8 &&
        count.height < parseFloat(getComputedStyle(heading.querySelector('[data-community-note]')).lineHeight) * 1.5;
    }));
    if (compact) {
      const slider = unit.getByRole('slider');
      assert.equal(await slider.inputValue(), '1');
      assert.equal(await unit.locator('.therapy-cost-ticks span').nth(1).innerText(), '75 %');
      assert.equal(await unit.locator('.therapy-cost-special [data-option="8"] [data-percent]').innerText(), '25 %');
      assert.ok(await unit.locator('.therapy-cost-track').evaluate(track => {
        const range = track.querySelector('input').getBoundingClientRect();
        return track.querySelector('.therapy-cost-ticks').getBoundingClientRect().bottom <= range.top &&
          track.querySelector('.therapy-cost-dots').getBoundingClientRect().top > range.top + range.height / 2;
      }));
      await slider.press('ArrowRight');
      assert.equal(await unit.locator('output').innerText(), 'Bis 100 €');
      assert.equal(await unit.getByText('Gewählte Stufe', {exact: true}).isVisible(), true);
      assert.equal(writes.length, 0);
    }
    if (tablet) {
      assert.equal(await rail.evaluate(node => getComputedStyle(node).display), 'flex');
      const labels = await rail.locator('a strong').allTextContents();
      const control = unit.getByRole('combobox', {name: 'Land:', exact: true});
      assert.equal(await control.locator('option svg').count(), 3);
      assert.equal(await unit.locator('[data-cost-currency] option').first().innerText(), 'Euro');
      const client = await page.context().newCDPSession(page);
      const before = await unit.elementHandle();
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: height, height: width - 80, screenWidth: height, screenHeight: width, mobile: true, deviceScaleFactor: 1,
        screenOrientation: {type: 'landscapePrimary', angle: 90}
      });
      await page.waitForFunction(expected => innerWidth === expected, height);
      await unit.locator(chart + ':visible').waitFor();
      assert.equal(await before.evaluate(card => card.isConnected), true);
      assert.equal(await rail.evaluate(node => getComputedStyle(node).display), 'flex');
      assert.deepEqual(await rail.locator('a strong').allTextContents(), labels);
      assert.equal(await rail.locator('a[aria-current="page"]').getAttribute('data-view'), 'zugang');
      if (!compact) {
        assert.equal(await unit.locator('.interactive-dot-scale').evaluate(node => node.scrollWidth <= node.clientWidth), true);
      }
    } else {
      const country = unit.getByRole('combobox', {name: 'Land:', exact: true});
      await country.selectOption('CH');
      const slider = unit.getByRole('slider');
      await slider.press('Home');
      await slider.press('ArrowRight');
      assert.equal(await unit.locator('[data-cost-conversion]').innerText(), '≈ bis 53 €');
      await country.selectOption('DE');
      await page.evaluate(id => sessionStorage.setItem('lcn_therapy_guide:' + id, JSON.stringify({mode: 'review'})), id);
      await page.reload();
      await page.evaluate(() => document.querySelector('.ux-detail').lcnInitialAnswers);
      const saved = page.waitForResponse(response => response.url().includes('treatment_answer.php') && response.request().method() === 'POST');
      await unit.getByRole('slider').press('ArrowRight');
      await saved;
      await unit.getByText('Deine Angabe', {exact: true}).waitFor();
      assert.equal(writes.at(-1).value, 'bis 100 €');
      await total.locator('.therapy-cost-special [data-option="9"]').click();
      await total.locator('.therapy-cost-special [data-option="9"][aria-pressed="true"]').waitFor();
      assert.equal(writes.at(-1).value, 'kostenlos');

      await unit.getByRole('combobox', {name: 'Versicherungsart:'}).selectOption('PKV');
      await unit.getByText('1 Angabe', {exact: true}).waitFor();
      await unit.getByRole('combobox', {name: 'Land:', exact: true}).selectOption('CH');
      await unit.getByText('5 Angaben', {exact: true}).waitFor();
      assert.equal(await unit.getByRole('slider').inputValue(), '2');
      assert.equal(await total.locator('[data-option="9"]').getAttribute('aria-pressed'), 'true');

      await page.evaluate(id => sessionStorage.setItem('lcn_therapy_guide:' + id, JSON.stringify({mode: 'explore', minimized: true})), id);
      await page.reload();
      await page.evaluate(() => document.querySelector('.ux-detail').lcnInitialAnswers);
      const tapStage = async (card, index) => {
        const range = card.getByRole('slider');
        const size = await range.boundingBox();
        await range.tap({position: {x: 9 + (size.width - 18) * index / 7, y: size.height / 2}});
      };
      await tapStage(unit, 2);
      await unit.getByText('Keine eigene Angabe', {exact: true}).waitFor();
      await unit.getByRole('combobox', {name: 'Versicherungsart:'}).selectOption('CH-EXTRA');
      await unit.locator('[data-therapy-cost-range]:enabled').waitFor();
      const layout = () => panel.locator('[data-kind="cost"], .therapy-cost-track, .cost-preferences').evaluateAll(nodes => nodes.map(node => {
        const {top, height} = node.getBoundingClientRect();
        return [Math.round(top + scrollY), Math.round(height)];
      }));
      const emptyLayout = await layout();
      let releaseSave;
      const saveGate = new Promise(resolve => { releaseSave = resolve; });
      await page.route('**/api/treatment_answer.php', async route => { await saveGate; await route.fallback(); }, {times: 1});
      try {
        await tapStage(unit, 0);
        await unit.getByText('Deine Angabe', {exact: true}).waitFor();
        assert.deepEqual(await layout(), emptyLayout);
        assert.equal(await unit.getByRole('slider').evaluate(input => getComputedStyle(input).webkitTapHighlightColor), 'rgba(0, 0, 0, 0)');
      } finally {
        releaseSave();
      }
      await unit.getByText('1 Angabe', {exact: true}).waitFor();
      assert.deepEqual(await layout(), emptyLayout);
      const client = await page.context().newCDPSession(page);
      for (const [viewWidth, viewHeight] of [[768, 1024], [1440, 900]]) {
        await client.send('Emulation.setDeviceMetricsOverride', {width: viewWidth, height: viewHeight,
          screenWidth: viewWidth, screenHeight: viewHeight, mobile: viewWidth === 768, deviceScaleFactor: 1});
        await unit.locator('[data-option="0"][aria-pressed="true"]').waitFor({state: viewWidth === 768 ? 'attached' : 'visible'});
        assert.equal(await unit.locator('[data-community-note]').innerText(), '1 Angabe');
      }
      await unit.locator('[data-option="0"]').click();
      await unit.locator('[data-option="0"][aria-pressed="false"]').waitFor();
      assert.equal(writes.at(-1).action, 'clear');
      await total.locator('[data-option="8"]').click();
      await total.locator('[data-option="8"][aria-pressed="true"]').waitFor();
      assert.equal(writes.at(-1).value, 'nicht anwendbar');
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}×${height}: therapy cost controls, answer modes and tablet layout`);
  } finally {
    await page.close();
  }
}

async function checkComparisonLoading(browser) {
  const page = await browser.newPage();
  try {
    await page.context().addCookies([{name: 'lcn_local_view', value: 'admin', url: base}]);
    await page.addInitScript(() => localStorage.setItem('lcn_therapy_guide_disabled', '1'));
    const isAnswers = request => new URL(request.url()).pathname.endsWith('/api/treatment_answer.php');
    const initialRequest = page.waitForRequest(isAnswers);
    await page.goto(`${base}therapie_detail.php?treatment_id=869&demo=0#zugang`);
    assert.equal(new URL((await initialRequest).url()).searchParams.get('include_comparison'), '0');
    await page.evaluate(() => document.querySelector('.ux-detail').lcnInitialAnswers);
    const dashboard = page.locator('.side-nav [data-view="dashboard"]');
    await dashboard.waitFor();
    const comparisonsRequest = page.waitForRequest(isAnswers);
    await dashboard.click();
    assert.equal(new URL((await comparisonsRequest).url()).searchParams.has('include_comparison'), false);
    await page.locator('#dashboard [data-dashboard-question="unit_cost"]').waitFor();
    console.log('PASS therapy comparisons load on demand');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try {
    for (const [width, height, tablet] of [[390, 844, false], [768, 1024, true], [834, 1194, true], [1024, 1366, true]]) {
      await checkCostLayouts(browser, width, height, tablet);
    }
    await checkComparisonLoading(browser);
    for (const width of [1440, 390]) {
      await testOverviewWheel(browser, width);
      await testNavigation(browser, width);
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
