const assert = require('node:assert/strict');
const {existsSync} = require('node:fs');
const {extname, resolve, sep} = require('node:path');
const {chromium} = require('playwright');

const base = 'http://localhost/lcn/';
const root = resolve(__dirname, '..');
const doctor = {
  dr_id: 627, dr_display_name: 'Testpraxis', dr_type: 'practice', loc_id: 627,
  loc_city: 'Berlin', loc_country: 'DE', loc_plz: '10117', loc_lat: 52.52, loc_lng: 13.405
};
const treatments = {Diagnostik: [{treat_id: 42, behandlung: 'Testdiagnostik'}]};
const answerTotal = total => ({total, options: []});

async function routeFixture(page, accessOnly = false) {
  let selected = false;
  let ownAnswers = {};
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (!url.startsWith(base)) return route.abort();
    const file = new URL(url).pathname.slice('/lcn/'.length);
    if (file.startsWith('api/')) {
      let json = {ok: true, items: [], pending: [], linked: []};
      if (file === 'api/doctor_detail.php') {
        json = {ok: true, item: doctor, research: {locations: [doctor]}, treatments_grouped: treatments};
      } else if (['api/doctor_community.php', 'api/doctor_community_answer.php'].includes(file)) {
        const query = new URL(url).searchParams;
        const skipComparisons = query.get('include_comparisons') === '0';
        if (route.request().method() === 'POST') {
          const {action, question, value} = route.request().postDataJSON();
          if (action === 'reset') ownAnswers = {};
          else if (action === 'clear') delete ownAnswers[question];
          else if (action === 'move_cost_context') {
            const previous = Object.keys(ownAnswers).find(key => key.startsWith('costs-'));
            if (previous) {
              const saved = ownAnswers[previous];
              delete ownAnswers[previous];
              ownAnswers[question] = saved;
            }
          }
          else ownAnswers[question] = value;
          if (query.get('response') === 'question') {
            const count = (ownAnswers[question] ? 1 : 0) + 3;
            return route.fulfill({json: {ok: true, own_answer: ownAnswers[question] ?? null,
              question: {total: count, options: [{count}, {count: 0}]}}});
          }
        }
        const gamechangerCounts = [2 + Number(ownAnswers.gamechanger === 1), 1 + Number(ownAnswers.gamechanger === 2)];
        const gamechangerTotal = gamechangerCounts[0] + gamechangerCounts[1];
        json = {ok: true, community: {include_dummy: false, questions: {
          effect: answerTotal(3),
          gamechanger: {total: gamechangerTotal, options: gamechangerCounts.map(count => ({count, percent: count * 100 / gamechangerTotal}))},
          'appointment-0-0': answerTotal(3), 'appointment-1-2': answerTotal(1),
          'costs-gkv': {total: 2, options: [{percent: 50}, {percent: 50}, {percent: 0}]},
          'costs-pkv': {total: 1, options: [100, 0, 0, 0, 0, 0, 0, 0].map(percent => ({percent}))},
          wait: {total: 3, options: [33.3, 66.7, 0, 0, 0].map(percent => ({percent}))},
          'wait-followup': {total: 1, options: [0, 0, 0, 0, 100].map(percent => ({percent}))},
          'costs-at-public': answerTotal(4)
        }}, own_answers: ownAnswers, has_own_symptom_answers: selected};
        if (!skipComparisons) json.community.comparison_profiles = [];
        if (accessOnly) {
          for (const [key, steps] of [['wait', 5], ['wait-followup', 5], ['costs-gkv', 8], ['costs-pkv', 8], ['costs-ch-basic-CHF', 8]]) {
            const own = ownAnswers[key];
            json.community.questions[key] = {total: Number(Boolean(own)), mode: own ?? null,
              options: Array.from({length: steps}, (_, i) => ({percent: own ? (own === i + 1 ? 100 : 0) : null}))};
          }
        }
      } else if (file === 'api/catalog_relation_feedback.php') {
        json = {ok: true, feedback: {}};
      } else if (file === 'api/exchange_rates.php') {
        json = {ok: true, date: '2026-12-01', cached: true, rates: {EUR: 1, CHF: 0.94, USD: 1.1, GBP: 0.86}};
      } else if (file === 'api/geocode_location.php') {
        json = {ok: true, result: {lat: 52.45, lng: 13.33, formatted: 'Steglitz', city: 'Berlin'}};
      } else if (file === 'api/doctor_symptom_help.php') {
        if (route.request().method() === 'POST') selected = route.request().postDataJSON().action === 'answer';
        json = {ok: true, symptom_help: {catalog: [], symptoms: [
          {id: 3, name: 'Test-Symptom', count: selected ? 2 : 1, selected},
          {id: 4, name: 'Gesamtzustand', count: 0, selected: false, pinned: true}
        ]}};
      }
      return route.fulfill({json});
    }
    const path = resolve(root, file);
    if (!path.startsWith(root + sep) || !existsSync(path)) return route.fulfill({status: 404});
    const type = {'.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html'}[extname(path)];
    return route.fulfill({path, contentType: type});
  });
}

async function checkIndependentDesktopScroll(page) {
  const rail = page.locator('.side-nav .nav-items');
  const pageBottom = await page.evaluate(() => {
    const bottom = document.scrollingElement.scrollHeight - innerHeight;
    window.scrollTo(0, bottom);
    return bottom;
  });
  assert.ok(pageBottom > 0);
  await page.waitForFunction(() => {
    const first = document.querySelector('.nav-items [data-view="ueberblick"]');
    const header = document.getElementById('header-placeholder');
    return first.getBoundingClientRect().top >= header.getBoundingClientRect().bottom;
  });
  const box = await rail.boundingBox();
  const railPosition = await rail.evaluate(node => {
    node.scrollTop = Math.floor((node.scrollHeight - node.clientHeight) / 2);
    return node.scrollTop;
  });
  assert.ok(railPosition > 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await rail.evaluate(node => node.scrollTop), railPosition);
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('view-content')).overflowY), 'visible');

  await page.evaluate(bottom => window.scrollTo(0, bottom), pageBottom);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 2000);
  await page.waitForFunction(() => {
    const rail = document.querySelector('.nav-items');
    return rail.scrollTop > 0 && rail.scrollHeight - rail.clientHeight - rail.scrollTop < 1;
  });
  await page.mouse.wheel(0, -2000);
  await page.waitForFunction(() => document.querySelector('.nav-items').scrollTop === 0);
  await page.mouse.wheel(0, -2000);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => scrollY), pageBottom);
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function check(browser, width) {
  const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: 'reduce'});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack));
  await routeFixture(page);
  const url = base + 'arzt_detail.html?id=627';
  const nav = page.locator('.side-nav');
  const go = view => nav.locator(`[data-view="${view}"]`).click();
  const active = view => nav.locator(`[data-view="${view}"][aria-current="page"]`).waitFor();
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const checkmark = view => nav.locator(`[data-view="${view}"].therapy-section-complete`);
  const answer = (question, value = 0) => page.locator(`[data-choice="${question}"][data-value="${value}"]:visible`).first();
  async function checkTopicDisclosure(view, title) {
    const guide = page.locator(`#${view} .therapy-guide-note`);
    const summary = guide.locator('details > summary').filter({hasText: title});
    const details = summary.locator('..');
    await summary.waitFor();
    assert.equal(await guide.locator('details :is(a[href], button)').count(), 0);
    assert.equal(await guide.getByRole('button', {name: /^(Zum Bereich|Zur Karte) ↓$/, includeHidden: true}).count(), 0);
    const wasOpen = await details.evaluate(node => node.open);
    const url = page.url();
    await summary.click();
    assert.equal(await details.evaluate(node => node.open), !wasOpen);
    assert.equal(await summary.evaluate(node => node === document.activeElement), true);
    assert.equal(page.url(), url);
    assert.equal(await noOverflow(), true);
    await summary.press('Space');
    assert.equal(await details.evaluate(node => node.open), wasOpen);
  }
  async function toggleAnswer(question, pressed, value = 0) {
    const option = answer(question, value);
    await option.click();
    await option.and(page.locator(`[aria-pressed="${pressed}"]:enabled:not([aria-disabled="true"])`)).waitFor();
  }

  try {
    await page.goto(base + 'index.html');
    await page.goto(url + '#ueberblick');
    const welcome = page.locator('[data-doctor-welcome]');
    await welcome.getByRole('heading', {name: 'Was führt dich hierher?'}).waitFor();
    await page.waitForFunction(() => {
      const overview = document.querySelector('#ueberblick .overview-structured');
      const header = document.getElementById('header-placeholder');
      return overview && overview.getBoundingClientRect().top >= header.getBoundingClientRect().bottom - 1;
    });
    const overviewPrecedesWelcome = () => welcome.evaluate(node =>
      node.previousElementSibling?.matches('.overview-structured') &&
      node.previousElementSibling.getBoundingClientRect().bottom <= node.getBoundingClientRect().top
    );
    assert.equal(await overviewPrecedesWelcome(), true);
    assert.deepEqual(await nav.locator('a:visible').evaluateAll(links => links.map(link => link.getAttribute('aria-label'))), [
      'Überblick', 'Erfahrungen aus der Community', 'Belastungseinschätzung',
      'Kosten und Verfügbarkeit', 'Therapien', 'Anreise', 'Symptome'
    ]);
    assert.equal(await noOverflow(), true);
    assert.equal(await page.locator('#ueberblick .effect-chart').count(), 0);
    assert.equal(await page.locator('#treatment-section').count(), 0);
    assert.deepEqual(await welcome.getByRole('option').locator('strong').allTextContents(), [
      'Meine Erfahrung teilen', 'Anreise', 'Bei welchem Symptom berichtet die Community von einer Linderung?',
      'Erfahrungen der Community ansehen', 'Therapien dieser Praxis'
    ]);
    const overviewWheel = welcome.getByRole('listbox');
    await overviewWheel.press('ArrowDown');
    await welcome.getByRole('option', {name: 'Anreise', selected: true}).waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('lcn-exchange-rates')));
    assert.equal(await overviewWheel.evaluate(wheel => document.activeElement === wheel), true);
    assert.equal(await overviewPrecedesWelcome(), true);
    await page.keyboard.press('ArrowDown');
    await welcome.getByRole('option', {name: 'Bei welchem Symptom berichtet die Community von einer Linderung?', selected: true}).waitFor();
    await overviewWheel.press('Home');
    await welcome.getByRole('option', {name: 'Meine Erfahrung teilen', exact: true}).click();
    await welcome.getByRole('button', {name: 'Erfahrung teilen →', exact: true}).click();
    await active('wirkung');
    await page.locator('#wirkung .effect-chart').waitFor();
    const ratingDescriptions = () => page.locator('#wirkung .therapy-guide-note [data-disclosure-key="effect"] li > span').allTextContents();
    const contributionDescriptions = await ratingDescriptions();
    assert.equal(contributionDescriptions.length, 4);
    if (width > 1100) await checkIndependentDesktopScroll(page);
    assert.equal(await page.locator('#treatment-section').count(), 0);
    assert.equal(await page.locator('[data-doctor-symptom-help]').count(), 0);
    assert.equal(await checkmark('wirkung').count(), 0);
    const gamechanger = page.locator('#wirkung .doctor-gamechanger-chart');
    const gamechangerHelp = page.locator('#wirkung .therapy-guide-note [data-disclosure-key="gamechanger"]');
    assert.equal(await gamechanger.evaluate(chart => {
      const card = chart.closest('.card');
      const previous = card.previousElementSibling;
      if (!previous.querySelector('.effect-chart')) return false;
      const effect = previous.getBoundingClientRect();
      const game = card.getBoundingClientRect();
      return card.parentElement.clientWidth >= 900
        ? effect.right < game.left && effect.top === game.top && effect.height === game.height && Math.abs(effect.width - 2 * game.width) < 1
        : effect.bottom < game.top && effect.width === game.width;
    }), true);
    await page.getByRole('button', {name: 'Information zu Gamechanger'}).focus();
    const gamechangerTooltip = page.getByRole('tooltip').filter({hasText: 'deinen Genesungsprozess'});
    await gamechangerTooltip.waitFor();
    assert.match(await gamechangerTooltip.innerText(), /Wähle Ja oder Nein/);
    assert.equal(await noOverflow(), true);
    await page.keyboard.press('Escape');
    assert.equal(await gamechanger.evaluate(chart => {
      const ring = chart.querySelector('svg').getBoundingClientRect();
      const [yes, no] = [...chart.querySelectorAll('button')].map(button => button.getBoundingClientRect());
      return ring.right <= yes.left && yes.left === no.left && yes.bottom <= no.top;
    }), true);
    await checkTopicDisclosure('wirkung', 'Gamechanger');
    assert.match(await gamechangerHelp.locator('p').first().textContent(), /deinen Genesungsprozess/);
    await toggleAnswer('gamechanger', true);
    assert.equal(await checkmark('wirkung').count(), 1);
    await answer('gamechanger', 1).click();
    await answer('gamechanger', 1).and(page.locator('[aria-pressed="true"]:enabled')).waitFor();
    assert.equal(await answer('gamechanger').getAttribute('aria-pressed'), 'false');
    await page.reload();
    await answer('gamechanger', 1).and(page.locator('[aria-pressed="true"]:enabled')).waitFor();
    assert.match(await gamechanger.innerText(), /50 %/);
    await answer('gamechanger', 1).click();
    await answer('gamechanger', 1).and(page.locator('[aria-pressed="false"]:enabled')).waitFor();
    assert.equal(await checkmark('wirkung').count(), 0);
    assert.equal(await noOverflow(), true);
    await toggleAnswer('effect', true);
    assert.equal(await answer('effect').locator('.doctor-effect-selected').isVisible(), true);
    await page.getByRole('button', {name: 'Weiter zu Belastungseinschätzung →'}).click();
    await active('termin');
    await page.locator('#termin .appointment-variant').waitFor();
    assert.equal(await page.locator('#doctor-detail-map').count(), 0);
    assert.equal(await checkmark('wirkung').count(), 1);
    await checkTopicDisclosure('termin', 'Long-Covid-gerechter Termin');

    await toggleAnswer('adaptation', true);
    await toggleAnswer('appointment-0-0', true);
    assert.equal(await checkmark('termin').count(), 1);
    await page.getByRole('button', {name: 'Weiter zu Kosten und Verfügbarkeit →'}).click();
    await active('zugang');
    const compactAccess = width <= 1100;
    const accessQuestions = [
      ['costs-gkv', 8, 'Bis 100 €'],
      ['wait', 5, 'Mehrere Wochen'],
      ['wait-followup', 5, 'Mehrere Wochen']
    ];
    for (const [key, steps, result] of accessQuestions) {
      if (!compactAccess) {
        assert.equal(await page.locator(`#zugang [data-choice="${key}"]`).count(), steps);
        assert.equal(await page.locator('#zugang').getByRole('button', {name: 'Angabe speichern'}).count(), 0);
        await toggleAnswer(key, true);
        assert.equal(await checkmark('zugang').count(), 1);
        await toggleAnswer(key, false);
        assert.equal(await checkmark('zugang').count(), 0);
        continue;
      }
      const scale = page.locator(`#zugang [data-answer-scale="${key}"]`);
      const slider = scale.getByRole('slider');
      const save = scale.getByRole('button', {name: 'Angabe speichern'});
      const clear = scale.getByRole('button', {name: 'Angabe zurücknehmen'});
      assert.equal(await scale.locator('.access-scale-ticks span').count(), steps);
      assert.equal(await scale.locator('.access-scale-dots span').count(), steps);
      assert.equal(await scale.evaluate(node => {
        const range = node.querySelector('input').getBoundingClientRect();
        const dots = node.querySelector('.access-scale-dots').getBoundingClientRect();
        const legend = node.querySelector('.access-scale-ends').getBoundingClientRect();
        const percentage = document.createRange();
        percentage.selectNodeContents(node.querySelector('.access-scale-ticks span'));
        return percentage.getBoundingClientRect().bottom <= range.top &&
          dots.top > range.top + range.height / 2 && dots.bottom <= legend.top;
      }), true);
      assert.equal(await scale.getByRole('button', {name: 'Komplett übernommen'}).count(), 0);
      assert.equal(await save.count(), 0);
      assert.equal(await clear.count(), 0);
      if (key === 'costs-gkv') {
        assert.equal(await slider.getAttribute('aria-valuetext'), 'Komplett übernommen');
        const firstResponse = page.waitForResponse(item => item.url().includes('doctor_community_answer.php'));
        const rangeBox = await slider.boundingBox();
        await slider.click({position: {x: 2, y: rangeBox.height / 2}});
        assert.equal((await firstResponse).request().postDataJSON().value, 1);
        await scale.and(page.locator('[data-guide-own-answer]')).waitFor();
      }
      const response = page.waitForResponse(item => item.url().includes('doctor_community_answer.php'));
      await slider.press('ArrowRight');
      assert.equal((await response).request().postDataJSON().value, 2);
      await scale.and(page.locator('[data-guide-own-answer]')).waitFor();
      await scale.getByText('Deine Angabe', {exact: true}).waitFor();
      assert.equal(await scale.locator('output').innerText(), result);
      assert.equal(await clear.count(), 0);
      assert.equal(await save.count(), 0);
      assert.equal(await scale.getByText(result, {exact: true}).count(), 1);
      assert.equal(await scale.locator('.access-scale-dots span').nth(1).getAttribute('class'), 'is-current');
      assert.equal(await checkmark('zugang').count(), 1);
    }
    if (compactAccess) {
      await page.setViewportSize({width: 1440, height: 900});
      for (const [key] of accessQuestions) await toggleAnswer(key, false, 1);
      assert.equal(await checkmark('zugang').count(), 0);
      await page.setViewportSize({width, height: 900});
      await page.locator('#zugang [data-answer-scale="wait"]').waitFor();
    }
    assert.equal(await noOverflow(), true);
    await page.getByRole('button', {name: '← Zurück zu Belastungseinschätzung'}).click();
    await toggleAnswer('adaptation', false);
    assert.equal(await checkmark('termin').count(), 1);
    await toggleAnswer('appointment-0-0', false);
    assert.equal(await checkmark('termin').count(), 0);
    assert.match(await page.locator('#termin .therapy-guide-progress').innerText(), /0 von 2/);
    await go('wirkung');
    await toggleAnswer('effect', false);
    assert.equal(await checkmark('wirkung').count(), 0);
    await page.getByRole('button', {name: 'Weiter zu Belastungseinschätzung →'}).click();
    await page.reload();
    await page.locator('#termin .therapy-guide-note').waitFor();
    assert.equal(await checkmark('wirkung').count(), 0);
    assert.equal(await checkmark('termin').count(), 0);

    await page.getByRole('button', {name: 'Weiter zu Kosten und Verfügbarkeit →'}).click();
    await page.getByRole('button', {name: 'Weiter zu Therapien →'}).click();
    await active('therapien');
    const offer = page.locator('#therapien #treatment-section');
    await offer.getByRole('link', {name: 'Testdiagnostik', exact: true}).waitFor();
    await checkTopicDisclosure('therapien', 'Therapien');
    const therapyGuide = page.locator('#therapien .therapy-guide-note');
    assert.equal(await therapyGuide.locator('details').count(), 1);
    assert.deepEqual(await therapyGuide.locator('.therapy-guide-annotation .therapy-guide-feedback-symbol').allTextContents(), ['✓', '×']);
    await offer.getByRole('searchbox', {name: 'Therapie suchen'}).fill('Kein Treffer');
    assert.match(await offer.getByRole('status').first().innerText(), /0 von 1/);
    await offer.getByRole('button', {name: 'Zurücksetzen'}).click();
    await offer.locator('.treatment-view-switch').getByRole('button', {name: 'Liste'}).click();
    await offer.locator('table:visible').getByRole('link', {name: 'Testdiagnostik', exact: true}).waitFor();
    await offer.locator('table:visible [data-relation-feedback]').waitFor();
    await offer.locator('.catalog-relation-add').waitFor();
    assert.equal(await noOverflow(), true);
    await page.reload();
    await active('therapien');
    await offer.locator('table:visible').getByRole('link', {name: 'Testdiagnostik', exact: true}).waitFor();

    await page.getByRole('button', {name: 'Weiter zu Anreise →'}).click();
    await active('anreise');
    const map = page.locator('#anreise #doctor-detail-map');
    await map.locator('.leaflet-marker-icon').first().waitFor();
    const travelGuide = page.locator('#anreise .therapy-guide-note');
    const travelInstruction = travelGuide.locator('details');
    assert.equal(await travelInstruction.count(), 1);
    assert.equal(await travelInstruction.locator('summary').innerText(), 'Anreiseaufwand');
    assert.deepEqual(await travelInstruction.locator('u').allTextContents(), [
      'Adresse, PLZ oder Ort', 'Standort übernehmen', 'Anreiseaufwand'
    ]);
    await page.locator('#own-location').fill('Steglitz');
    await page.locator('#location-form button[type=submit]').click();
    await page.waitForFunction(() => document.querySelector('#own-distance')?.textContent.includes('km'));
    const travelHeading = page.locator('#anreise .travel-estimate-heading');
    assert.equal(await travelHeading.locator('strong').innerText(), 'Anreiseaufwand');
    assert.match(await travelHeading.locator('span').innerText(), / km Luftlinie$/);
    assert.equal(await page.locator('#anreise .travel-scale [aria-current=true] b').innerText(), 'Deine Entfernung');
    assert.equal(await noOverflow(), true);
    await page.goBack();
    await page.waitForURL(base + 'index.html');
    await page.goForward();
    await active('anreise');
    await page.reload();
    await page.locator('#anreise .therapy-guide-note').waitFor();
    assert.equal(await page.locator('#own-location').inputValue(), 'Steglitz');
    await page.getByRole('button', {name: 'Weiter zu Symptome →'}).click();
    await active('symptome');
    const symptom = page.locator('#symptome [data-symptom-id="3"]:enabled');
    const completion = page.locator('#symptome .therapy-guide-progress');
    await symptom.waitFor();
    await checkTopicDisclosure('symptome', 'Bei welchen Symptomen hat dir die behandelnde Person geholfen?');
    assert.equal(await page.locator('#symptome [data-symptom-id]').first().getAttribute('data-symptom-id'), '4');
    await symptom.click();
    await page.waitForFunction(() => document.querySelector('#symptome [data-symptom-id="3"]')?.getAttribute('aria-pressed') === 'true');
    assert.match(await completion.innerText(), /Angaben sind gespeichert/);
    assert.equal(await checkmark('symptome').count(), 1);
    await go('anreise');
    await page.reload();
    await checkmark('symptome').waitFor();
    await go('symptome');
    await symptom.click();
    await page.waitForFunction(() => document.querySelector('#symptome [data-symptom-id="3"]')?.getAttribute('aria-pressed') === 'false');
    assert.match(await completion.innerText(), /0 von 1/);
    await page.getByRole('button', {name: 'Ich bin fertig', exact: true}).click();
    await page.getByRole('button', {name: 'Hier bleiben', exact: true}).click();
    assert.equal(await checkmark('symptome').count(), 0);
    assert.equal(await noOverflow(), true);
    await page.getByRole('button', {name: '← Zurück zu Anreise'}).click();
    await active('anreise');
    await page.getByRole('button', {name: 'Ich brauche keine Orientierung', exact: true}).click();
    await go('ueberblick');
    await page.getByRole('button', {name: 'Orientierung zurückholen'}).click();
    await welcome.getByRole('option', {name: 'Meine Erfahrung teilen', selected: true}).waitFor();
    assert.equal(await welcome.getByRole('button', {name: 'Erfahrung teilen →', exact: true}).isVisible(), false);

    await page.evaluate(() => sessionStorage.removeItem('lcn_doctor_guide:627'));
    await page.goto(url + '#anreise');
    await page.reload();
    const dialog = page.getByRole('dialog', {name: 'Was möchtest du tun?'});
    const choices = dialog.getByRole('listbox');
    await choices.press('Home');
    await choices.press('ArrowDown');
    await choices.press('Enter');
    await dialog.getByRole('button', {name: 'Anreise ansehen →'}).click();
    await active('anreise');
    await map.locator('.leaflet-marker-icon').first().waitFor();
    const travelReading = page.locator('#anreise .therapy-guide-note details');
    assert.equal(await travelReading.count(), 1);
    await travelReading.locator('summary').getByText('Anreiseaufwand', {exact: true}).click();
    assert.deepEqual(await travelReading.locator('u').allTextContents(), [
      'Anreiseaufwand', 'Adresse, PLZ oder Ort', 'Standort übernehmen', 'Belastungseinschätzung'
    ]);
    assert.equal(await travelReading.locator('li strong').innerText(), 'Erst- und Folgetermin online:');

    await go('ueberblick');
    const wheel = welcome.getByRole('listbox');
    await wheel.press('End');
    await wheel.press('ArrowUp');
    await wheel.press('Enter');
    await welcome.getByRole('button', {name: 'Erfahrungen ansehen →'}).click();
    await active('wirkung');
    const assessment = page.locator('#wirkung .therapy-guide-note [data-disclosure-key="effect"]');
    await assessment.getByText('(3 Angaben)', {exact: true}).waitFor();
    await assessment.locator('summary').press('Space');
    assert.match(await assessment.locator('p').first().innerText(), /wie sich der Gesundheitszustand während der Behandlung bei der ausgewählten Behandlerin oder dem ausgewählten Behandler verändert hat\. So siehst du, welchen Effekt die Behandlung aus Sicht der Community hatte\. Die Antworten werden in vier Kategorien erfasst:$/);
    assert.deepEqual(await assessment.locator('li strong').allTextContents(), ['Verschlechterung:', 'Neutral:', 'Verbesserung:', 'Heilung:']);
    assert.deepEqual(await ratingDescriptions(), contributionDescriptions);
    assert.equal(await assessment.locator('li u').count(), 4);
    await gamechangerHelp.getByText('(3 Angaben)', {exact: true}).waitFor();
    await checkTopicDisclosure('wirkung', 'Gamechanger');
    assert.match(await gamechangerHelp.locator('p').first().textContent(), /welcher Anteil der Betroffenen/);
    assert.deepEqual(await gamechangerHelp.locator('li strong').allTextContents(), ['Ja:', 'Nein:']);
    assert.equal(await noOverflow(), true);
    await page.reload();
    await assessment.and(page.locator('[open]')).waitFor();
    await page.locator('#wirkung .therapy-guide-sharing strong').getByText('Kennst du jemanden, der bei diesem Behandler oder bei dieser Behandlerin in Therapie war?', {exact: true}).waitFor();

    await go('termin');
    await page.locator('#termin .therapy-guide-note summary').getByText('(4 Einzelangaben)', {exact: true}).waitFor();
    await checkTopicDisclosure('termin', 'Terminform');
    await go('zugang');
    const costs = page.locator('#zugang .therapy-guide-note details').first();
    await costs.getByText('(2 Angaben)', {exact: true}).waitFor();
    if (compactAccess) {
      const insurance = page.getByRole('combobox', {name: 'Versicherungsart:', exact: true});
      const costCard = page.locator('#zugang .access-cost-compact');
      const settings = costCard.locator(':scope > .cost-preferences');
      assert.equal(await settings.locator(':is(.cost-country-flag, .cost-currency-symbol):visible').count(), 2);
      assert.deepEqual(await settings.locator('label > span:first-child').allTextContents(), ['Versicherungsart:', 'Land:', 'Währung:']);
      const country = settings.getByRole('combobox', {name: 'Land:', exact: true});
      await country.waitFor();
      const dropdowns = await settings.locator('select').evaluateAll(nodes =>
        nodes.map(node => {
          const {left, right, top, bottom} = node.getBoundingClientRect();
          const captionElement = node.closest('label').firstElementChild;
          const caption = captionElement.getBoundingClientRect();
          if (caption.right > left || caption.top < top || caption.bottom > bottom) {
            throw new Error('Beschriftung steht nicht links neben dem Dropdown');
          }
          if (parseFloat(getComputedStyle(captionElement).fontSize) <= parseFloat(getComputedStyle(node).fontSize)) {
            throw new Error('Dropdown-Schrift ist nicht kleiner als die Beschriftung');
          }
          return {left, right, top, bottom, fontSize: getComputedStyle(node).fontSize};
        })
      );
      assert.equal(dropdowns.length, 3);
      assert.ok(dropdowns.every(dropdown => dropdown.right - dropdown.left <= 149 && dropdown.fontSize === '13px'), JSON.stringify(dropdowns));
      assert.deepEqual(await settings.locator('select').evaluateAll(nodes => nodes.map(node => node.value)), ['gkv', 'DE', 'EUR']);
      assert.equal(await costCard.locator('.access-scale-share').count(), 0);
      const settingsBox = await settings.boundingBox();
      const legendBox = await costCard.locator('.access-scale-ends').boundingBox();
      assert.ok(dropdowns[0].top > legendBox.y + legendBox.height);
      assert.ok(Math.abs(dropdowns[0].right - settingsBox.x - settingsBox.width) < 1);
      for (let index = 1; index < dropdowns.length; index++) {
        assert.ok(dropdowns[index].top > dropdowns[index - 1].bottom);
        assert.ok(Math.abs(dropdowns[index].left - dropdowns[0].left) < 1);
        assert.ok(Math.abs(dropdowns[index].right - dropdowns[0].right) < 1);
      }
      assert.deepEqual(await insurance.locator('option').allTextContents(), ['GKV', 'PKV', 'Aus dem Ausland']);
      await insurance.focus();
      await insurance.selectOption('pkv');
      await page.locator('#zugang [data-answer-scale="costs-pkv"]').waitFor();
      assert.equal(await insurance.inputValue(), 'pkv');
      assert.equal(await insurance.evaluate(node => node === document.activeElement), true);
      const costsPkv = page.locator('#zugang [data-answer-scale="costs-pkv"] .access-scale-ticks span');
      assert.deepEqual(await costsPkv.allTextContents(), ['100 %', ...Array(7).fill('0 %')]);
      await page.setViewportSize({width: 320, height: 900});
      const labelsFit = await costsPkv.evaluateAll(nodes => {
        const bounds = nodes.map(node => {
          const text = document.createRange();
          text.selectNodeContents(node);
          return text.getBoundingClientRect();
        });
        return bounds[0].left >= 0 && bounds.at(-1).right <= innerWidth &&
          bounds.every((box, index) => !index || box.left >= bounds[index - 1].right);
      });
      assert.equal(labelsFit, true);
      await page.setViewportSize({width, height: 900});
      const costHeading = page.locator('#zugang .cost-heading');
      const count = costHeading.getByText('1 Angabe', {exact: true});
      await count.waitFor();
      const countBox = await count.boundingBox();
      const titleBox = await costHeading.getByRole('heading').boundingBox();
      const headingBox = await costHeading.boundingBox();
      assert.ok(countBox.x >= titleBox.x + titleBox.width - 1);
      assert.ok(Math.abs(countBox.y - titleBox.y) < 8);
      assert.ok(Math.abs(countBox.x + countBox.width - headingBox.x - headingBox.width) < 2);
      await insurance.selectOption('de-abroad');
      await page.locator('#zugang [data-answer-scale="costs-de-abroad"]').waitFor();
      await insurance.selectOption('gkv');
      await costs.getByText('(2 Angaben)', {exact: true}).waitFor();
      await costs.locator('summary').press('Space');
      await page.locator('#zugang select[data-cost-country]').selectOption('AT');
      await costs.getByText('(4 Angaben)', {exact: true}).waitFor();
      assert.deepEqual(await insurance.locator('option').allTextContents(), ['Kassenarzt', 'Wahlarzt', 'Aus dem Ausland']);
      await costs.getByText('Für Österreich stehen zur Auswahl:').waitFor();
      assert.match(await costs.innerText(), /Der Regler zeigt den Anteil der Angaben für die gewählte Kostenstufe/);
      await page.locator('#zugang select[data-cost-country]').selectOption('DE');
      await costs.getByText('(2 Angaben)', {exact: true}).waitFor();
      const costScale = page.locator('#zugang [data-answer-scale="costs-gkv"]');
      assert.equal(await page.locator('#zugang[data-access-scale-read-only]').count(), 1);
      await costScale.getByRole('slider').press('Home');
      assert.equal(await costScale.locator('[data-scale-share].sr-only').textContent(), '50 % der Angaben in dieser Stufe');
      assert.equal(await costScale.locator('.access-scale-ticks .is-current').innerText(), '50 %');
      assert.deepEqual(await page.locator('[data-answer-scale="wait"] .access-scale-ticks span').allTextContents(), ['33 %', '67 %', '0 %', '0 %', '0 %']);
      assert.deepEqual(await page.locator('[data-answer-scale="wait-followup"] .access-scale-ticks span').allTextContents(), ['0 %', '0 %', '0 %', '0 %', '100 %']);
      await costScale.getByRole('slider').press('End');
      assert.equal(await costScale.locator('output').innerText(), 'Über 25.000 €');
      assert.equal(await costScale.getAttribute('data-guide-own-answer'), null);
      const settingsLayout = () => settings.evaluate(node => {
        const card = node.closest('.card').getBoundingClientRect();
        return [card.height, ...[...node.querySelectorAll('select')].flatMap(select => {
          const box = select.getBoundingClientRect();
          return [box.x - card.x, box.y - card.y, box.width, box.height];
        })];
      });
      const initialLayout = await settingsLayout();
      await country.selectOption('CH');
      const swissScale = costCard.locator('[data-answer-scale="costs-ch-basic-CHF"]');
      const swissSlider = swissScale.getByRole('slider');
      const conversion = swissScale.locator('[data-scale-conversion]');
      await swissSlider.press('Home');
      assert.equal(await conversion.innerText(), '');
      await swissSlider.press('ArrowRight');
      assert.equal(await conversion.innerText(), '≈ Bis 106 €');
      await swissSlider.press('End');
      assert.equal(await swissScale.locator('output').innerText(), 'Über 25.000 CHF');
      assert.equal(await conversion.innerText(), '≈ Über 26.596 €');
      const amountBox = await swissScale.locator('output').boundingBox();
      const conversionBox = await conversion.boundingBox();
      assert.ok(conversionBox.y >= amountBox.y + amountBox.height - 1);
      assert.ok(Math.abs(conversionBox.x + conversionBox.width - amountBox.x - amountBox.width) < 1);
      assert.equal(await page.evaluate(() => window.LCNCost.converted('Bis 100 €', 'CHF')), '≈ Bis 106,38 €');
      assert.match(await settings.locator('small').innerText(), /EZB-Referenzkurs/);
      assert.deepEqual(await settingsLayout(), initialLayout);
      const currency = settings.locator('[data-cost-currency]');
      await currency.selectOption('CHF');
      assert.equal(await conversion.innerText(), '');
      assert.deepEqual(await settingsLayout(), initialLayout);
      await currency.selectOption('USD');
      assert.equal(await conversion.innerText(), '≈ Über 29.255 $');
      assert.deepEqual(await settingsLayout(), initialLayout);
      await currency.selectOption('EUR');
      await country.selectOption('DE');
      for (const title of ['Wartezeit auf den Ersttermin', 'Wartezeit auf Folgetermine']) {
        await checkTopicDisclosure('zugang', title);
        await page.getByRole('slider', {name: title, exact: true}).waitFor();
      }
      const waitHeaders = page.locator('#zugang .access-wait-compact > .assessment-header');
      for (const mobileWidth of [375, 320]) {
        await page.setViewportSize({width: mobileWidth, height: 900});
        const longestWait = page.locator('[data-answer-scale="wait-followup"]');
        const waitSlider = longestWait.getByRole('slider');
        await waitSlider.press('End');
        await waitSlider.press('ArrowLeft');
        assert.equal(await longestWait.locator('output').innerText(), 'Etwa ein Jahr');
        await waitSlider.press('End');
        assert.equal(await longestWait.locator('output').innerText(), 'Mehr als ein Jahr');
        assert.equal(await longestWait.locator('.access-scale-ends span:last-child').innerText(), 'Mehr als ein Jahr');
        assert.ok(await longestWait.locator('.access-scale-readout').evaluate(node => {
          const label = node.querySelector('label').getBoundingClientRect();
          const output = node.querySelector('output').getBoundingClientRect();
          return Math.abs(label.top - output.top) < 1 && label.right < output.left;
        }));
        assert.deepEqual(await waitHeaders.locator('.assessment-count').allTextContents(), ['3 Angaben', '1 Angabe']);
        const headersAligned = await waitHeaders.evaluateAll(headers => headers.every(header => {
          const divider = header.querySelector('h3 br');
          const textBox = node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return range.getBoundingClientRect();
          };
          const firstLine = textBox(divider.previousSibling);
          const secondLine = textBox(divider.nextSibling);
          const icon = divider.parentElement.querySelector('.heading-help-trigger').getBoundingClientRect();
          const count = header.querySelector('.assessment-count').getBoundingClientRect();
          return secondLine.top > firstLine.top && Math.abs(count.top - firstLine.top) < 8 &&
            Math.abs(count.right - header.getBoundingClientRect().right) < 1 &&
            icon.left >= secondLine.right - 1 && icon.right < count.left &&
            Math.abs(icon.top - secondLine.top) < 8;
        }));
        assert.equal(headersAligned, true, `Mobile Wartezeitüberschriften bei ${mobileWidth}px`);
      }
      for (const tabletWidth of [601, 768, 1024]) {
        await page.setViewportSize({width: tabletWidth, height: 1024});
        const headersOnOneLine = await waitHeaders.evaluateAll(headers => headers.every(header => {
          const divider = header.querySelector('h3 br');
          const first = document.createRange();
          const second = document.createRange();
          first.selectNodeContents(divider.previousSibling);
          second.selectNodeContents(divider.nextSibling);
          const icon = divider.parentElement.querySelector('.heading-help-trigger').getBoundingClientRect();
          const count = header.querySelector('.assessment-count').getBoundingClientRect();
          return Math.abs(first.getBoundingClientRect().top - second.getBoundingClientRect().top) < 1 &&
            Math.abs(icon.top - second.getBoundingClientRect().top) < 8 && icon.right < count.left &&
            Math.abs(count.right - header.getBoundingClientRect().right) < 1;
        }));
        assert.equal(headersOnOneLine, true, `Wartezeitüberschriften bei ${tabletWidth}px`);
        const dropdownsOnOneLine = await settings.evaluate(node => {
          const bounds = node.getBoundingClientRect();
          const selects = [...node.querySelectorAll('select')];
          const boxes = selects.map(select => select.getBoundingClientRect());
          return boxes.length === 3 && boxes.every((box, index) => {
            const caption = selects[index].closest('label').firstElementChild.getBoundingClientRect();
            return caption.bottom <= box.top && Math.abs(box.top - boxes[0].top) < 1 &&
              box.left >= bounds.left - 1 && box.right <= bounds.right + 1 &&
              (!index || box.left > boxes[index - 1].right);
          });
        });
        assert.equal(dropdownsOnOneLine, true, `Dropdowns bei ${tabletWidth}px`);
        assert.equal(await noOverflow(), true);
      }
      await page.setViewportSize({width: 1440, height: 900});
      await page.locator('#zugang .interactive-dot-scale').first().waitFor();
      assert.equal(await insurance.count(), 0);
      await page.setViewportSize({width, height: 900});
      await insurance.waitFor();
    } else {
      const insurance = page.locator('#zugang .cost-contexts.insurance-toggle button');
      assert.equal(await page.locator('#zugang .assessment-header h3 br').count(), 0);
      assert.equal(await page.locator('#zugang [data-choice="wait-followup"][data-value="3"]').getByText('Etwa ein Jahr', {exact: true}).count(), 1);
      assert.equal(await page.locator('#zugang [data-choice="wait-followup"][data-value="4"]').getByText('Mehr als ein Jahr', {exact: true}).count(), 1);
      assert.equal(await page.locator('#zugang .cost-preferences :is(.cost-country-flag, .cost-currency-symbol):visible').count(), 2);
      await page.getByRole('combobox', {name: 'Krankenversicherungssystem (Land)', exact: true}).waitFor();
      assert.deepEqual(await insurance.allTextContents(), ['GKV', 'PKV', 'Aus dem Ausland']);
      await insurance.filter({hasText: 'PKV'}).click();
      await page.locator('#zugang [data-choice="costs-pkv"]').first().waitFor();
      assert.equal(await page.locator('#zugang .cost-heading .assessment-count').innerText(), '1 Angabe');
      await insurance.filter({hasText: 'GKV'}).click();
      await costs.getByText('(2 Angaben)', {exact: true}).waitFor();
      await costs.locator('summary').press('Space');
      await page.locator('#zugang select[data-cost-country]').selectOption('AT');
      await costs.getByText('(4 Angaben)', {exact: true}).waitFor();
      assert.match(await costs.innerText(), /Die Auswertung zeigt die selbst getragenen Kosten für das gewählte Land/);
      assert.deepEqual(await insurance.allTextContents(), ['Kassenarzt', 'Wahlarzt', 'Aus dem Ausland']);
      await checkTopicDisclosure('zugang', 'Wartezeit auf den Ersttermin');
      await checkTopicDisclosure('zugang', 'Wartezeit auf Folgetermine');
    }
    assert.equal(await noOverflow(), true);

    await go('symptome');
    await page.locator('#symptome .therapy-guide-note summary').getByText('(bis zu 1 Angabe je Symptom)', {exact: true}).waitFor();
    await go('ueberblick');
    await wheel.press('End');
    await wheel.press('Enter');
    await welcome.getByRole('button', {name: 'Therapien ansehen →'}).click();
    await active('therapien');
    const assignments = therapyGuide.locator('details');
    assert.equal(await assignments.count(), 1);
    const annotation = therapyGuide.locator('.therapy-guide-annotation');
    assert.equal(await annotation.count(), 1);
    await assignments.locator('summary').getByText('Therapien', {exact: true}).click();
    assert.match(await annotation.innerText(), /Zustimmen .* und Widersprechen/);
    await page.getByRole('button', {name: 'Ich bin hier fertig', exact: true}).click();
    const finish = page.getByRole('dialog', {name: 'Danke, dass du dich umgesehen hast!'});
    await finish.getByRole('button', {name: 'Hier bleiben', exact: true}).click();
    assert.equal(await noOverflow(), true);
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: guided navigation, symptom voting, therapy tab, travel map, back/forward and reload`);
  } catch (error) {
    console.error(await page.locator('#view-content').innerText(), errors);
    throw error;
  } finally {
    await page.close();
  }
}

async function checkTabletRotation(browser, width, height) {
  const page = await browser.newPage({viewport: {width, height}, screen: {width, height}, hasTouch: true, isMobile: true});
  try {
    await routeFixture(page);
    await page.addInitScript(() => localStorage.setItem('lcn_doctor_guide_disabled', '1'));
    await page.goto(base + 'arzt_detail.html?id=627#zugang');
    const deskScale = width >= 834;
    const card = page.locator('#zugang[data-profile-loaded]');
    const navigation = page.locator('.side-nav .nav-items');
    const scale = card.locator(deskScale ? '.interactive-dot-scale' : '.access-scale');
    const settings = card.locator('[data-tablet-cost-preferences]');
    await scale.first().waitFor();
    assert.equal(await scale.count(), 3);
    assert.equal(await card.locator(deskScale ? '.access-scale' : '.interactive-dot-scale').count(), 0);
    await settings.getByRole('combobox', {name: 'Land:', exact: true}).waitFor();
    const countries = settings.locator('[data-cost-country] option');
    assert.deepEqual(await countries.allTextContents(), ['Deutschland', 'Österreich', 'Schweiz']);
    assert.equal(await countries.locator('svg').count(), 3);
    await settings.locator('selectedcontent svg').waitFor();
    assert.deepEqual(await settings.locator('[data-cost-currency] option').allTextContents(), ['Euro', 'Schweizer Franken', 'US-Dollar', 'Britisches Pfund']);
    assert.equal(await settings.locator('label > :is(.cost-country-flag, .cost-currency-symbol)').count(), 0);
    await settings.locator('[data-cost-country]').selectOption('CH');
    await card.locator(deskScale ? '[data-choice="costs-ch-basic-CHF"]' : '[data-answer-scale="costs-ch-basic-CHF"]').first().waitFor();
    const accessPanel = await card.elementHandle();
    const labels = await navigation.locator('a strong').allTextContents();
    const verify = async () => {
      assert.equal(await navigation.evaluate(node => getComputedStyle(node).display), 'flex');
      assert.equal(await navigation.evaluate(node => getComputedStyle(node.closest('.side-nav')).position), 'sticky');
      assert.deepEqual(await navigation.locator('a strong').allTextContents(), labels);
      assert.equal(await navigation.locator('a[aria-current="page"]').getAttribute('data-view'), 'zugang');
      assert.equal(await accessPanel.evaluate(node => node.isConnected), true);
      assert.equal(await scale.count(), 3);
      assert.equal(await settings.locator('[data-cost-country]').inputValue(), 'CH');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (deskScale) {
        assert.ok(await scale.evaluateAll(groups => groups.every(group => group.scrollWidth <= group.clientWidth &&
          [...group.children].every(button => button.scrollWidth <= button.clientWidth &&
            getComputedStyle(button.querySelector('.scale-percent')).order === '-1')
        )));
      }
    };
    await verify();
    const browserSession = await page.context().newCDPSession(page);
    async function rotate(landscape) {
      const screenWidth = landscape ? height : width;
      const screenHeight = landscape ? width : height;
      await browserSession.send('Emulation.setDeviceMetricsOverride', {
        width: screenWidth, height: screenHeight - 80, screenWidth, screenHeight,
        deviceScaleFactor: 1, mobile: true,
        screenOrientation: {type: landscape ? 'landscapePrimary' : 'portraitPrimary', angle: landscape ? 90 : 0}
      });
      await page.waitForFunction(expected => innerWidth === expected, screenWidth);
    }
    await rotate(true);
    await verify();
    await page.locator('.side-nav [data-view="ueberblick"]').click();
    const overview = page.locator('#ueberblick .overview-profile-grid');
    await overview.locator(':scope > [data-overview-group="contact"]').waitFor();
    assert.equal(await overview.getAttribute('data-tablet-layout'), 'portrait');
    await rotate(false);
    assert.equal(await overview.getAttribute('data-tablet-layout'), 'portrait');
    assert.equal(await overview.locator(':scope > [data-overview-group="contact"]').count(), 1);
    assert.equal(await navigation.evaluate(node => getComputedStyle(node).display), 'flex');
    console.log(`PASS ${width}×${height}: tablet rotation, navigation, overview and access layouts`);
  } finally {
    await page.close();
  }
}

async function checkSharedAccessAnswers(browser) {
  const page = await browser.newPage({viewport: {width: 375, height: 667}, screen: {width: 375, height: 667}, hasTouch: true, isMobile: true});
  page.setDefaultTimeout(8000);
  try {
    await routeFixture(page, true);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('lcn_doctor_guide:627')) {
        sessionStorage.setItem('lcn_doctor_guide:627', JSON.stringify({mode: 'explore', minimized: true}));
      }
    });
    const communityRequest = page.waitForRequest(request => new URL(request.url()).pathname.endsWith('/doctor_community.php'));
    await page.goto(base + 'arzt_detail.html?id=627&demo=0#zugang');
    assert.equal(new URL((await communityRequest).url()).searchParams.get('include_comparisons'), '0');
    await page.getByRole('button', {name: 'Orientierung zurückholen'}).waitFor();
    const scale = key => page.locator(`[data-answer-scale="${key}"]`);
    const count = key => page.locator(`.card:has([data-answer-scale="${key}"], [data-choice="${key}"]) .assessment-count`);
    const accessLayout = () => page.locator('#zugang :is(.access-cost-compact, .access-wait-compact, .access-scale-track, .cost-preferences)').evaluateAll(nodes =>
      nodes.map(node => {
        const {top, height} = node.getBoundingClientRect();
        return [Math.round(top + scrollY), Math.round(height)];
      }));
    async function tapStep(key, index, steps) {
      const slider = scale(key).getByRole('slider');
      await slider.waitFor();
      const {width, height} = await slider.boundingBox();
      await slider.tap({position: {x: 9 + (width - 18) * index / (steps - 1), y: height / 2}});
    }
    for (const [key, index, steps] of [['wait-followup', 1, 5], ['wait', 0, 5], ['costs-gkv', 0, 8]]) {
      await count(key).getByText('0 Angaben', {exact: true}).waitFor();
      const emptyLayout = await accessLayout();
      let releaseSave;
      const saveGate = new Promise(resolve => { releaseSave = resolve; });
      await page.route('**/api/doctor_community_answer.php?*', async route => {
        assert.equal(new URL(route.request().url()).searchParams.get('include_comparisons'), '0');
        await saveGate;
        await route.fallback();
      }, {times: 1});
      try {
        await tapStep(key, index, steps);
        await scale(key).getByText('Deine Angabe', {exact: true}).waitFor();
        assert.equal(await scale(key).getByText('Gewählte Stufe', {exact: true}).isVisible(), false);
        assert.equal(await count(key).innerText(), '0 Angaben');
        assert.deepEqual(await accessLayout(), emptyLayout);
        assert.equal(await scale(key).getByRole('slider').evaluate(input =>
          getComputedStyle(input).getPropertyValue('-webkit-tap-highlight-color')), 'rgba(0, 0, 0, 0)');
      } finally {
        releaseSave();
      }
      await count(key).getByText('1 Angabe', {exact: true}).waitFor();
      await scale(key).getByText('Deine Angabe', {exact: true}).waitFor();
      assert.deepEqual(await accessLayout(), emptyLayout);
      await tapStep(key, index, steps);
      await count(key).getByText('0 Angaben', {exact: true}).waitFor();
      await scale(key).getByText('Keine eigene Angabe', {exact: true}).waitFor();
      assert.deepEqual(await accessLayout(), emptyLayout);
    }
    await tapStep('costs-gkv', 2, 8);
    await count('costs-gkv').getByText('1 Angabe', {exact: true}).waitFor();
    await page.locator('[data-cost-insurance]').selectOption('pkv');
    await count('costs-pkv').getByText('1 Angabe', {exact: true}).waitFor();
    await page.locator('[data-cost-country]').selectOption('CH');
    await count('costs-ch-basic-CHF').getByText('1 Angabe', {exact: true}).waitFor();
    await tapStep('wait-followup', 1, 5);
    await count('wait-followup').getByText('1 Angabe', {exact: true}).waitFor();

    const browserSession = await page.context().newCDPSession(page);
    for (const [width, height] of [[768, 1024], [1440, 900]]) {
      await browserSession.send('Emulation.setDeviceMetricsOverride', {
        width, height, screenWidth: width, screenHeight: height, deviceScaleFactor: 1, mobile: width === 768
      });
      await count('wait-followup').getByText('1 Angabe', {exact: true}).waitFor();
      await count('costs-ch-basic-CHF').getByText('1 Angabe', {exact: true}).waitFor();
      if (width === 768) {
        assert.equal(await scale('wait-followup').getByRole('slider').inputValue(), '1');
        assert.equal(await scale('costs-ch-basic-CHF').getByRole('slider').inputValue(), '2');
      } else {
        const selected = page.locator('[data-choice="wait-followup"][data-value="1"][aria-pressed="true"]');
        await selected.waitFor();
        await page.locator('[data-choice="costs-ch-basic-CHF"][data-value="2"][aria-pressed="true"]').waitFor();
        await selected.click();
        await count('wait-followup').getByText('Noch keine Community-Angaben', {exact: true}).waitFor();
      }
    }
    await browserSession.send('Emulation.clearDeviceMetricsOverride');
    await page.setViewportSize({width: 375, height: 667});
    await page.reload();
    await count('wait-followup').getByText('0 Angaben', {exact: true}).waitFor();
    await scale('wait-followup').getByText('Keine eigene Angabe', {exact: true}).waitFor();

    await page.evaluate(() => sessionStorage.setItem('lcn_doctor_guide:627', JSON.stringify({mode: 'explore'})));
    await page.reload();
    await page.locator('#zugang[data-access-scale-read-only] details').first().waitFor();
    await scale('wait-followup').getByRole('slider').press('ArrowRight');
    await scale('wait-followup').getByText('Gewählte Stufe', {exact: true}).waitFor();
    await scale('wait-followup').getByText('Mehrere Wochen', {exact: true}).first().waitFor();
    await count('wait-followup').getByText('0 Angaben', {exact: true}).waitFor();

    await page.route('**/api/current_user.php', route => route.fulfill({json: {role: 'admin'}}));
    await page.reload();
    const dashboard = page.locator('.side-nav [data-view="dashboard"]');
    await dashboard.waitFor();
    await count('wait-followup').getByText('0 Angaben', {exact: true}).waitFor();
    const comparisonsRequest = page.waitForRequest(request => {
      const url = new URL(request.url());
      return url.pathname.endsWith('/doctor_community.php') && !url.searchParams.has('include_comparisons');
    });
    await dashboard.click();
    await comparisonsRequest;
    await page.locator('#dashboard [data-dashboard-question="wait-followup"]').waitFor();
    console.log('PASS 375px / 768px / 1440px: shared access answers, withdrawals, counts and insurance context');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try {
    await checkSharedAccessAnswers(browser);
    if (process.argv.includes('--shared-access')) return;
    for (const [width, height] of [[768, 1024], [834, 1194], [1024, 1366]]) {
      await checkTabletRotation(browser, width, height);
    }
    for (const width of [1440, 390]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
