const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const home = 'http://localhost/lcn/';
const groups = {
  identity: [
    ['Name', 'name', dialog => dialog.getByRole('textbox').fill('Dr. Testentwurf')],
    ['Praxis / Organisation', 'organization', dialog => dialog.getByRole('textbox').fill('Praxis Testentwurf')],
    ['Einordnung der behandelnden Person', 'type', dialog => dialog.locator('input[value="coach"]').check()]
  ],
  medical: [
    ['Fachrichtungen', 'specialty', dialog => dialog.getByRole('combobox').fill('Testfachrichtung')],
    ['Spezialisierungen', 'specializations', dialog => dialog.getByRole('combobox').fill('Testspezialisierung')],
    ['Zusatzqualifikationen', 'qualifications', dialog => dialog.getByRole('combobox').fill('Testqualifikation')]
  ],
  location: [
    ['Adresse', 'address', dialog => dialog.getByRole('textbox', { name: 'Stadt', exact: true }).fill('Teststadt')],
    ['Land', 'country', dialog => dialog.getByRole('combobox').fill('Österreich')],
    ['Weitere Standorte', 'additional', dialog => dialog.getByRole('textbox').fill('Standort Eins\nStandort Zwei')]
  ],
  contact: [
    ['Telefon', 'phone', dialog => dialog.getByRole('textbox').fill('0123456789')],
    ['E-Mail', 'email', dialog => dialog.getByRole('textbox').fill('praxis@example.org')],
    ['Website', 'website', dialog => dialog.getByRole('textbox').fill('https://praxis.example.org')]
  ]
};

async function openDoctor(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: width < 600 ? 667 : 1150 }, isMobile: width < 1100, hasTouch: width < 1100 });
  page.setDefaultTimeout(10000);
  const writes = [];
  const state = { ok: true, own: {}, proposals: [], country_codes: ['DE', 'AT'] };
  await page.route('**/api/doctor_profile_feedback.php*', route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      writes.push(body);
      const current = state.own[body.section]?.corrections ?? {};
      state.own[body.section] = { stance: -1, corrections: { ...current, ...body.corrections } };
    }
    return route.fulfill({ json: state });
  });
  await page.goto(home + 'arzt_detail.html?id=542&demo=0#ueberblick', { waitUntil: 'domcontentloaded' });
  return { page, writes };
}

function choose(dialog, label) {
  return dialog.locator('.ux-taxonomy-community-fields').getByRole('button', { name: label, exact: true }).click();
}

async function checkSections(section) {
  assert.deepEqual(await section.locator('.ux-taxonomy-proposals h5').allTextContents(), ['Aktuelle Angabe', 'Vorschläge aus der Community']);
  await section.getByText('Keine vorhanden.', { exact: true }).waitFor();
}

async function checkFooter(dialog) {
  const footer = dialog.locator('.ux-taxonomy-dialog-footer');
  assert.deepEqual(await footer.locator('button:visible').allTextContents(), ['Zurück zur Übersicht', 'Schließen']);
  const rightAligned = await footer.evaluate(node =>
    Math.abs(node.lastElementChild.getBoundingClientRect().right - node.getBoundingClientRect().right) <= 1
  );
  assert(rightAligned);
}

async function doctorDrafts(browser) {
  const { page, writes } = await openDoctor(browser, 375);
  const dialog = page.locator('.doctor-profile-dialog[open]');
  const section = dialog.locator('[data-profile-field]');
  const back = dialog.getByRole('button', { name: 'Zurück zur Übersicht', exact: true });
  for (const [group, fields] of Object.entries(groups)) {
    await page.locator(`[data-profile-oppose="${group}"]`).click();
    for (const [label, field, edit] of fields) {
      await choose(dialog, label);
      assert.equal(await section.getAttribute('data-profile-field'), field);
      assert(await section.locator('.ux-taxonomy-editor').isVisible());
      const confirm = section.locator('[data-draft-confirm]');
      assert(await confirm.isVisible());
      await checkFooter(dialog);
      await checkSections(section);
      assert(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth));
      const before = writes.length;
      await edit(section);
      await back.click();
      assert.equal(writes.length, before);
      assert.deepEqual(await dialog.locator('.ux-taxonomy-dialog-footer button:visible').allTextContents(), ['Schließen']);
      await choose(dialog, label);
      assert(await confirm.isEnabled());
      await confirm.click();
      await dialog.getByRole('status').filter({ hasText: 'Dein Vorschlag wurde zur Prüfung gespeichert.' }).waitFor();
      const saved = writes.at(-1);
      assert.equal(writes.length, before + 1);
      assert.equal(saved.section, group);
      assert.deepEqual(Object.keys(saved.corrections), [field]);
      if (field === 'country') assert.equal(saved.corrections.country, 'AT');
      if (field === 'additional') assert.equal(saved.corrections.additional, 'Standort Eins\nStandort Zwei');
      assert(await confirm.isDisabled());
      await back.click();
    }
    await dialog.getByRole('button', { name: 'Schließen', exact: true }).click();
  }
  await page.close();
  for (const width of [1032, 1440]) {
    const { page } = await openDoctor(browser, width);
    await page.locator('[data-profile-oppose="identity"]').click();
    const fields = page.locator('.doctor-profile-dialog[open] [data-profile-field]');
    await fields.first().waitFor();
    assert.equal(await fields.count(), 3);
    for (const field of await fields.all()) await checkSections(field);
    await page.close();
  }
}

async function therapyDrafts(browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
  const endpoint = home + 'api/treatment_taxonomy_feedback.php';
  const category = 'Nahrungsergänzungsmittel';
  const get = async (field = 'overview', category) => (await context.request.get(endpoint, {
    params: { id: 693, field, ...(category ? { category } : {}) }
  })).json();
  const post = data => context.request.post(endpoint, {
    headers: { Origin: 'http://localhost' },
    data: { id: 693, field: 'overview', ...data }
  });
  try {
    assert.deepEqual((await get()).own_choices, {});
    assert.equal((await post({ stance: -1, corrections: { treatmentname: 'Aerius Prüfentwurf', typ: 'x' } })).status(), 400);
    assert.deepEqual((await get()).own_choices, {});
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(home + 'therapie_detail.php?treatment_id=693#ueberblick', { waitUntil: 'domcontentloaded' });
    await page.locator('.ux-taxonomy-feedback [data-stance="-1"]').click();
    const dialog = page.locator('.ux-correction-therapy[open]');
    const section = dialog.locator('[data-taxonomy-field]');
    const confirm = section.locator('[data-draft-confirm]');
    const back = dialog.getByRole('button', { name: 'Zurück zur Übersicht', exact: true });
    await choose(dialog, 'Name');
    await checkFooter(dialog);
    assert.equal(await section.getByRole('textbox').inputValue(), 'Aerius');
    await section.getByRole('textbox').fill('Aerius Prüfentwurf');
    await back.click();
    await choose(dialog, 'Kategorie');
    await section.getByRole('combobox').fill(category);
    await back.click();
    const options = page.waitForRequest(request => {
      const params = new URL(request.url()).searchParams;
      return params.get('field') === 'unterkategorie' && params.get('category') === category;
    });
    await choose(dialog, 'Unterkategorie');
    await options;
    assert((await get('unterkategorie', category)).options.length);
    await section.getByRole('combobox', { name: 'Unterkategorie für ' + category, exact: true }).fill('Prüfung Unterkategorie');
    assert.deepEqual((await get()).own_choices, {});
    await confirm.click();
    await dialog.getByRole('status').filter({ hasText: 'Deine Vorschläge wurden zur Prüfung gespeichert.' }).waitFor();
    assert.deepEqual((await get()).own_choices, { typ: category, unterkategorie: 'Prüfung Unterkategorie' });
    await back.click();
    await choose(dialog, 'Name');
    assert.equal(await section.getByRole('textbox').inputValue(), 'Aerius Prüfentwurf');
    await confirm.click();
    await dialog.getByRole('status').filter({ hasText: 'Dein Vorschlag wurde zur Prüfung gespeichert.' }).waitFor();
    const saved = await get();
    assert.deepEqual(saved.own_choices, { treatmentname: 'Aerius Prüfentwurf', typ: category, unterkategorie: 'Prüfung Unterkategorie' });
    assert.equal(saved.suggestions.find(suggestion => suggestion.field === 'unterkategorie' && suggestion.own).category, category);
    await section.getByRole('button', { name: 'Bestätigung zurücknehmen: Aerius Prüfentwurf', exact: true }).click();
    await page.locator('.ux-taxonomy-withdraw').getByRole('button', { name: 'Ja, zurücknehmen', exact: true }).click();
    await dialog.getByRole('status').filter({ hasText: 'Deine Stimme wurde zurückgenommen.' }).waitFor();
    assert.equal((await get()).own_choices.treatmentname, undefined);
    assert.equal((await get()).own_choices.unterkategorie, 'Prüfung Unterkategorie');
    await back.click();
    await choose(dialog, 'Kategorie');
    await section.getByRole('combobox').fill('Neue Prüfkategorie');
    await confirm.click();
    await dialog.getByRole('status').filter({ hasText: 'Dein Vorschlag wurde zur Prüfung gespeichert.' }).waitFor();
    assert.deepEqual((await get()).own_choices, { typ: 'Neue Prüfkategorie' });
  } finally {
    assert.equal((await post({ stance: 0 })).status(), 200);
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    await doctorDrafts(browser);
    await therapyDrafts(browser);
    console.log('PASS: mobile profile drafts, shared headings, therapy category dependencies and vote withdrawal');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
