const assert = require('node:assert/strict');
const { chromium, devices } = require(process.env.PSS_PLAYWRIGHT || 'playwright');
const origin = process.env.PSS_TEST_URL || 'http://localhost:3000/moj-pomocnik/';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PSS_CHROMIUM || undefined, args: ['--no-sandbox']
  });
  try {
    const context = await browser.newContext(devices['iPhone 13']);
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2026-12-10T10:00:00Z'));
    const requests = [];
    let fail = false;
    let releaseFirst;
    const first = new Promise(resolve => { releaseFirst = resolve; });
    await page.route('https://sportscore.com/api/**', route => route.abort());
    await page.route('https://geocoding-api.open-meteo.com/**', route => {
      const query = new URL(route.request().url()).searchParams;
      assert.equal(query.get('name'), 'Nowa Wieś');
      return route.fulfill({ json: { results: [
        { id: 1, name: 'Nowa Wieś', admin1: 'Lubelskie', country: 'Polska', latitude: 51, longitude: 22, timezone: 'Europe/Warsaw' },
        { id: 2, name: 'Nowa Wieś', admin1: 'Mazowieckie', country: 'Polska', latitude: 52, longitude: 21, timezone: 'Europe/Warsaw' }
      ] }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.route('https://api.open-meteo.com/**', async route => {
      const params = new URL(route.request().url()).searchParams;
      requests.push(Object.fromEntries(params));
      if (requests.length === 1) await first;
      if (fail) return route.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': '*' } });
      const value = Number(params.get('latitude')) === 52 ? 15 : 3;
      return route.fulfill({ json: { hourly: {
        time: ['2026-12-10T08:00', '2026-12-10T14:00', '2026-12-11T08:00', '2026-12-11T14:00'],
        temperature_2m: [value, value + 1, value + 4, value + 5], precipitation_probability: [0, 60, 0, 0],
        rain: [0, 2, 0, 0], snowfall: [0, 0, 0, 0], wind_speed_10m: [12, 35, 10, 10], wind_gusts_10m: [20, 51, 15, 15]
      } }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });

    await page.goto(origin);
    await page.getByText('Sprawdzam pogodę…', { exact: true }).waitFor();
    await page.getByRole('link', { name: 'Przypomnij mi' }).waitFor();
    const note = page.getByRole('textbox', { name: 'Moja notatka' });
    await note.fill('Weź strój na WF');
    releaseFirst();
    await page.getByText(/Rano: 3°C.*możliwy deszcz.*silny wiatr/s).waitFor();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].forecast_days, '2');
    const transport = await context.newCDPSession(page);
    async function swipe(from, to) {
      const area = page.locator('#weather-text');
      await area.scrollIntoViewIfNeeded();
      const box = await area.boundingBox();
      const y = Math.round(box.y + 12);
      const touch = (type, x) => transport.send('Input.dispatchTouchEvent', {
        type, touchPoints: x === undefined ? [] : [{ x, y }]
      });
      await touch('touchStart', from);
      await touch('touchMove', Math.round((from + to) / 2));
      await touch('touchMove', to);
      await touch('touchEnd');
    }
    await swipe(250, 90);
    await page.getByRole('heading', { name: 'Pogoda na jutro' }).waitFor();
    assert.match(await page.locator('#weather-city').textContent(), /piątek, 11 grudnia/);
    await page.getByText(/^Rano: 7°C/).waitFor();
    await swipe(90, 250);
    await page.getByRole('heading', { name: 'Pogoda na dziś' }).waitFor();

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise(resolve =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    });

    await page.reload();
    await page.getByText(/Rano: 3°C/).waitFor();
    await page.getByText(/^Dane pobrano o/).waitFor();
    assert.equal(await note.inputValue(), 'Weź strój na WF');
    assert.equal(requests.length, 2);
    await page.getByRole('link', { name: 'Ustawienia profilu' }).click();
    await page.getByRole('searchbox', { name: /Miasto dla pogody/ }).fill('Nowa Wieś');
    await page.getByRole('button', { name: 'Szukaj miasta' }).click();
    await page.getByRole('button', { name: 'Nowa Wieś, Lubelskie, Polska' }).waitFor();
    await page.getByRole('button', { name: 'Nowa Wieś, Mazowieckie, Polska' }).click();
    await page.getByRole('link', { name: 'Dzisiaj', exact: true }).click();
    await page.getByText(/Rano: 15°C/).waitFor();
    assert.equal(requests.length, 3);
    assert.equal(requests[2].latitude, '52');
    assert.ok(requests.every(params => Object.keys(params).length === 5));

    const toggleHidden = hidden => page.evaluate(hidden => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await toggleHidden(true);
    await page.clock.setFixedTime(new Date('2026-12-10T10:16:00Z'));
    fail = true;
    await toggleHidden(false);
    await page.getByText(/^Zapisana prognoza na dziś/).waitFor();
    assert.equal(requests.length, 4);
    await page.clock.setFixedTime(new Date('2026-12-10T22:15:00Z'));
    assert.equal(await page.locator('#weather-city').textContent(), 'Nowa Wieś · czwartek, 10 grudnia');
    assert.match(await page.locator('#weather-text').textContent(), /^Rano:.*\nPo południu:/);
    await context.setOffline(true);
    await page.reload();
    await page.getByText(/^Zapisana prognoza na dziś/).waitFor();
    assert.equal(await note.inputValue(), 'Weź strój na WF');
    await page.getByRole('button', { name: 'Jutro', exact: true }).click();
    await page.getByText(/^Rano: 19°C/).waitFor();
    await page.getByText(/^Zapisana prognoza na jutro/).waitFor();
    await page.clock.setFixedTime(new Date('2026-12-11T10:16:00Z'));
    await page.reload();
    await page.getByText(/^Rano: 19°C/).waitFor();
    assert.match(await page.locator('#weather-time').textContent(), /pobrana 10 grudnia/);
    await page.getByRole('button', { name: 'Jutro', exact: true }).click();
    await page.getByText('Pogoda chwilowo niedostępna', { exact: true }).waitFor();
    assert.equal(await note.inputValue(), 'Weź strój na WF');
    await note.fill('');
    await page.reload();
    assert.equal(await note.inputValue(), '');
    console.log('OK: notatka niezależna od prognozy, trwały zapis, miasta z regionem, świeże otwarcie i powrót po 16 min, awaria i offline bez wczorajszej pogody.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
