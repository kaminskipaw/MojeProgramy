const assert = require('node:assert/strict');
const { chromium, devices } = require(process.env.PSS_PLAYWRIGHT || 'playwright');
const origin = process.env.PSS_TEST_URL || 'http://localhost:3000/moj-pomocnik/';
const catalog = require('../data/teams.json').filter(team => team.league === 'nba');
const map = require('../data/nba-map.json');

(async () => {
  assert.equal(map.teams.length, 30);
  assert.deepEqual(new Set(map.teams.map(team => team.id)), new Set(catalog.map(team => team.id)));
  for (const division of ['atlantic', 'central', 'southeast', 'northwest', 'pacific', 'southwest']) {
    assert.equal(map.teams.filter(team => team.division === division).length, 5);
  }

  const browser = await chromium.launch({
    executablePath: process.env.PSS_CHROMIUM || undefined, args: ['--no-sandbox']
  });
  try {
    const context = await browser.newContext(devices['iPhone SE']);
    const page = await context.newPage();
    await page.route('https://api.open-meteo.com/**', route => route.abort());
    await page.route('https://sportscore.com/api/**', route => route.abort());
    await page.goto(origin);
    await page.getByRole('link', {name:'Mapa NBA', exact:true}).click();
    await page.getByRole('heading', {name:'Drużyny na mapie (30)'}).waitFor();
    assert.equal(await page.locator('.nba-map-legend li').count(), 6);
    assert.equal(await page.locator('header nav a').count(), 4);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    const teamCount = () => page.locator('.nba-map-list [data-map-team]').count();
    const detail = page.locator('.nba-map-selection');
    const filter = name => page.getByRole('button', {name, exact:true}).click();
    const nearby = name => page.locator('.map-pin').filter({ has: page.locator('.map-cluster') })
      .and(page.getByRole('button', {name})).first();
    const fromGroup = async (label, names) => {
      for (const name of names) {
        await nearby(label).click();
        await detail.getByRole('button', {name,exact:true}).click();
        await detail.getByRole('heading', {name, exact:true}).waitFor();
      }
    };
    await filter('Wschód');
    assert.equal(await teamCount(),15);
    await filter('Atlantic');
    assert.equal(await teamCount(),5);
    await fromGroup(/Brooklyn Nets.*New York Knicks/, ['Brooklyn Nets','New York Knicks']);
    assert.match(await detail.textContent(), /Manhattan.*Wschód.*Atlantic/s);
    await detail.getByRole('link', {name:'Zobacz drużynę'}).click();
    await page.getByRole('heading', {name:'New York Knicks.'}).waitFor();
    await page.getByRole('link', {name:/Wróć do mapy NBA/}).click();
    await detail.getByRole('heading', {name:'New York Knicks',exact:true}).waitFor();
    assert.equal(await teamCount(),5);
    await page.locator('.nba-map-list').getByRole('button', {name:'Toronto Raptors'}).click();
    assert.match(await detail.textContent(), /Toronto.*Wschód.*Atlantic/s);
    await filter('Zachód');
    assert.equal(await teamCount(),15);
    await filter('Pacific');
    assert.equal(await teamCount(),5);
    await fromGroup(/LA Clippers.*Los Angeles Lakers/, ['LA Clippers','Los Angeles Lakers']);
    assert.match(await detail.textContent(), /Los Angeles.*Zachód.*Pacific/s);
    const width = await page.locator('.nba-map-plot').evaluate(el=>el.clientWidth);
    await page.getByRole('button',{name:'Przybliż mapę'}).click();
    assert.ok(await page.locator('.nba-map-plot').evaluate(el=>el.clientWidth) > width);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await filter('Wszystkie');
    assert.equal(await teamCount(),30);
    await context.close();

    const offline = await browser.newContext(devices['iPhone SE']);
    const offlinePage = await offline.newPage();
    await offlinePage.route('https://api.open-meteo.com/**', route => route.abort());
    await offlinePage.goto(origin);
    await offlinePage.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise(resolve =>
        navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));
    });
    await offline.setOffline(true);
    await offlinePage.getByRole('link',{name:'Mapa NBA',exact:true}).click();
    await offlinePage.getByRole('heading',{name:'Drużyny na mapie (30)'}).waitFor();
    await offlinePage.waitForFunction(()=>document.querySelector('.nba-map-plot img')?.naturalWidth > 0);
    await offlinePage.locator('.nba-map-list').getByRole('button',{name:'Toronto Raptors'}).click();
    await offlinePage.locator('.nba-map-selection').getByRole('link',{name:'Zobacz drużynę'}).click();
    await offlinePage.getByRole('heading',{name:'Toronto Raptors.'}).waitFor();
    console.log('OK: 30 drużyn i 6 dywizji, filtry, Nowy Jork i Los Angeles, karta i powrót, zoom, szerokość 320 px, mapa i karta offline.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
