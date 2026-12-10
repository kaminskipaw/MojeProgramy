const assert = require('node:assert/strict');
const { chromium } = require(process.env.PSS_PLAYWRIGHT || 'playwright');
const quoteCount = require('../data/hasla-start.json').length;
const origin = process.env.PSS_TEST_URL || 'http://localhost:3000/moj-pomocnik/';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PSS_CHROMIUM || undefined,
    args: ['--no-sandbox']
  });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Warsaw' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://sportscore.com/api/**', route => route.abort());
    await page.route('**/data/hasla.json', route => route.abort());
    await page.goto(origin);
    await page.locator('#quote').waitFor();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise(resolve =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    });
    const quote = () => page.locator('#quote').textContent();
    const initial = await quote();
    await page.getByText('Co to znaczy? →', {exact:true}).click();
    assert.ok(await page.locator('#quote-explanation').isVisible());
    assert.ok((await page.locator('#quote-explanation').textContent()).trim());
    await page.reload();
    assert.equal(await quote(), initial);
    const seen = new Set([await quote()]);
    for (let index = 1; index < quoteCount; index++) {
      await page.getByRole('button', { name: 'Pokaż inne' }).click();
      const current = await quote();
      assert.ok(!seen.has(current));
      seen.add(current);
    }
    const last = await quote();
    await page.getByRole('button', { name: 'Pokaż inne' }).click();
    assert.notEqual(await quote(), last);
    const firstProfileQuote = await quote();
    await page.getByLabel('Buty', { exact: true }).check();
    await page.getByRole('link', { name: 'Edytuj listę' }).click();
    await page.getByLabel('Nowa pozycja').fill('Ręcznik');
    await page.getByRole('button', { name: 'Zapisz listę' }).click();
    await page.getByRole('link', { name: 'Dzisiaj', exact: true }).click();
    await page.getByLabel('Ręcznik', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Ustawienia profilu' }).click();
    await page.getByLabel('Pseudonim').fill('Orbit');
    await page.getByRole('button', { name: 'Zapisz pseudonim' }).click();
    assert.equal(await page.locator('#profile-name').textContent(), 'Orbit');
    await page.getByLabel('Nazwa nowej listy').fill('Plecak na wycieczkę');
    await page.getByRole('button', { name: 'Dodaj listę' }).click();
    await page.getByRole('heading', { name: 'Edytuj · Plecak na wycieczkę' }).waitFor();
    await page.getByLabel('Nowa pozycja').fill('Kanapki');
    await page.getByRole('button', { name: 'Zapisz listę' }).click();
    await page.locator('#reminder [name=due]').fill('2026-12-12T08:15');
    await page.getByLabel('Nazwa listy w Przypomnieniach').fill('Wycieczki');
    await page.getByRole('button', { name: 'Zapisz ustawienia' }).click();

    await page.getByLabel('Ukryj zdanie dnia').check();
    await page.getByRole('link', { name: 'Dzisiaj', exact: true }).click();
    await page.locator('#hero').waitFor({ state: 'attached' });
    assert.equal(await page.locator('#hero').isVisible(), false);
    await page.getByRole('link', { name: 'Ustawienia profilu' }).click();
    await page.getByLabel('Ukryj zdanie dnia').uncheck();
    await page.getByRole('link', { name: 'Dzisiaj', exact: true }).click();
    assert.equal(await quote(), firstProfileQuote);
    await page.getByRole('link', { name: 'Drużyny', exact: true }).click();
    await page.locator('.club').first().waitFor();
    assert.equal(await page.locator('.club').count(), 46);
    await page.getByRole('link', { name: 'PGE Start Lublin', exact: true }).click();
    await page.getByRole('button', { name: 'Dodaj do ulubionych: PGE Start Lublin' }).click();
    await page.getByRole('link', { name: 'Dzisiaj', exact: true }).click();
    assert.match(await page.locator('#upcoming').textContent(), /PGE Basket Liga/);
    await context.setOffline(true);
    await page.reload();
    assert.equal(await quote(), firstProfileQuote);
    await page.getByText('Co to znaczy? →', {exact:true}).click();
    assert.ok(await page.locator('#quote-explanation').isVisible());
    assert.equal(await page.getByLabel('Buty', { exact: true }).isChecked(), true);
    await page.getByLabel('Kanapki', { exact: true }).check();
    const trip = page.locator('.list-block').filter({ hasText: 'Plecak na wycieczkę' });
    await trip.getByRole('link', { name: 'Przypomnij mi' }).click();
    assert.equal(await page.locator('#reminder [name=due]').inputValue(), '2026-12-12T08:15');
    assert.equal(await page.getByLabel('Nazwa listy w Przypomnieniach').inputValue(), 'Wycieczki');
    assert.equal(await page.getByText('Tryb offline', { exact: true }).count(), 1);
    await page.getByRole('link', { name: 'Mecze', exact: true }).click();
    await page.getByRole('link', { name: /Otwórz oficjalny terminarz · PGE Basket Liga/ }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
    await context.close();

    const fixture = await browser.newContext({ serviceWorkers: 'block' });
    const testPage = await fixture.newPage();
    await testPage.clock.setFixedTime(new Date('2026-12-10T22:45:00Z'));
    await testPage.route('https://sportscore.com/api/widget/team/**', route => {
      const slug = new URL(route.request().url()).searchParams.get('slug');
      const nba = { competition_slug: 'national-basketball-association',
        home_slug: 'chicago-bulls', away_slug: 'new-york-knicks',
        time: '2026-12-10T23:30:00+00:00', status: 'upcoming' };
      const plk = { competition_slug: 'polska-liga-koszykowk',
        home_slug: 'wikana-start-sa-lublin', away_slug: 'slask-wroclaw',
        time: '2026-12-06T11:30:00+00:00', status: 'finished', home_score: '100', away_score: '95' };
      const matches = [nba, plk].filter(row => [row.home_slug, row.away_slug].includes(slug));
      return route.fulfill({ json: { team: { slug }, matches, updated: '2026-12-10T22:40:00Z' },
        headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await testPage.goto(origin);
    await testPage.getByLabel('Buty', { exact: true }).waitFor();
    assert.equal(await testPage.locator('#profile-name').textContent(), 'Mój profil');
    assert.equal(await testPage.getByLabel('Buty', { exact: true }).isChecked(), false);
    await testPage.getByRole('link', { name: 'Mecze', exact: true }).click();
    await testPage.getByRole('link', { name: 'Subskrybuj oficjalny kalendarz NBA' }).waitFor();
    await testPage.locator('#period').waitFor();
    await testPage.evaluate(() => {
      window.matchInputs = ['period', 'league', 'only-favorites'].map(id => document.getElementById(id));
    });
    assert.equal(await testPage.locator('.game').count(), 0);
    await testPage.locator('#period').selectOption('week');
    assert.match(await testPage.locator('.game').textContent(), /piątek, 11 grudnia · 00:30/);
    await testPage.locator('#period').selectOption('recent');
    assert.match(await testPage.locator('.game').textContent(), /PGE Start Lublin.*100:95/s);
    await testPage.locator('#period').selectOption('week');
    await testPage.getByRole('link', { name: 'Powered by SportScore' }).waitFor();
    await testPage.locator('#league').selectOption('nba');
    await testPage.locator('#only-favorites').check();
    await testPage.locator('#only-favorites').uncheck();
    assert.equal(await testPage.evaluate(() => window.matchInputs.every(input =>
      input === document.getElementById(input.id))), true);
    await testPage.getByRole('link', { name: 'Chicago Bulls', exact: true }).click();
    await testPage.getByRole('heading', { name: 'Chicago Bulls.' }).waitFor();
    await fixture.close();
    console.log('OK: profil lokalny, niezależne przeglądarki, checklista, pełny cykl zdań, ulubione, offline i mecz po północy w Chromium.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
