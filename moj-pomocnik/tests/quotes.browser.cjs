const assert = require('node:assert/strict');
const { chromium, devices } = require(process.env.PSS_PLAYWRIGHT || 'playwright');
const origin = process.env.PSS_TEST_URL || 'http://localhost:3000/moj-pomocnik/';
const starter = require('../data/hasla-start.json');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PSS_CHROMIUM || undefined, args: ['--no-sandbox']
  });
  try {
    const context = await browser.newContext(devices['iPhone 13']);
    const page = await context.newPage();
    await page.route('https://api.open-meteo.com/**', route => route.abort());
    await page.route('https://sportscore.com/api/**', route => route.abort());
    const date = '2026-12-10';
    const original = starter[0];
    const added = {
      id: 'h361', text: 'Nowe zdanie w poprawnej puli.', topic: 'pomoc',
      explanation: 'To wyjaśnienie pochodzi z nowego pliku.'
    };
    const pool = [{ ...original, text: 'Poprawione zdanie na przyszłe dni.' }, ...starter.slice(1), added];
    await page.clock.setFixedTime(new Date(date + 'T09:00:00Z'));
    await page.addInitScript(({ date, original, used }) => {
      const key = 'po-swojej-stronie-profil-v2';
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify({
        name: 'Koziołek', lists: [], favorites: [], filters: {},
        quote: { used, current: { id: original.id, day: date, text: original.text } }
      }));
    }, { date, original, used: starter.map(item => item.id) });
    let unblock;
    const blocking = new Promise(resolve => { unblock = resolve; });
    let mode = 'valid';
    await page.route('**/data/hasla.json', async route => {
      await blocking;
      if (mode === 'malformed') return route.fulfill({ contentType: 'application/json', body: '[' });
      return route.fulfill({ json: pool });
    });

    await page.goto(origin);
    await page.locator('#quote').waitFor();
    assert.equal(await page.locator('#quote').textContent(), original.text);
    await page.getByText('Co to znaczy? →', { exact: true }).click();
    assert.equal(await page.locator('#quote-explanation').textContent(), original.explanation);
    unblock();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('moj-pomocnik-hasla-v1'))?.length === 366);
    assert.equal(await page.locator('#quote').textContent(), original.text);
    await page.getByRole('button', { name: 'Pokaż inne' }).click();
    assert.equal(await page.locator('#quote').textContent(), added.text);
    await page.getByText('Co to znaczy? →', { exact: true }).click();
    assert.equal(await page.locator('#quote-explanation').textContent(), added.explanation);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise(resolve =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    });

    mode = 'malformed';
    const failed = page.waitForResponse(response => response.url().endsWith('/data/hasla.json'));
    await page.reload();
    await failed;
    assert.equal(await page.locator('#quote').textContent(), added.text);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('moj-pomocnik-hasla-v1')).length), 366);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('po-swojej-stronie-profil-v2')).quote.used.length), 366);

    await context.setOffline(true);
    await page.clock.setFixedTime(new Date('2026-12-11T09:00:00Z'));
    await page.reload();
    await page.locator('#quote').waitFor();
    const next = await page.locator('#quote').textContent();
    assert.notEqual(next, added.text);
    assert.equal(await page.getByText('Tryb offline', { exact: true }).count(), 1);
    await page.evaluate(entry => {
      const key = 'po-swojej-stronie-profil-v2';
      const profile = JSON.parse(localStorage.getItem(key));
      profile.quote.current = { ...entry, day: '2026-12-11' };
      localStorage.setItem(key, JSON.stringify(profile));
    }, starter.find(item => item.id === 'c001'));
    await page.reload();
    await page.getByText('Adam Mickiewicz', { exact: true }).waitFor();
    await page.getByText('Co to znaczy? →', { exact: true }).click();
    assert.match(await page.getByRole('link', { name: /Źródło cytatu/ }).getAttribute('href'), /wolnelektury\.pl/);
    assert.match(await page.getByRole('link', { name: /Kim była ta osoba/ }).getAttribute('href'), /pl\.wikipedia\.org/);
    console.log('OK: migracja zdania, nieblokująca aktualizacja, nowy identyfikator, błędny JSON, odświeżenie, następny dzień offline, autor i rozwijane źródła.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
