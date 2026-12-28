import { mountNbaMap } from './nba-map.js';
import { smallStepForDay } from './steps.js';
import { cityLabel, defaultWeatherCity, fetchWeather, searchWeatherCities, weatherDay } from './weather.js';
import {
  addDays, chooseQuote, filterGames, gameDay, gameTime, localDateLabel, newList, restoreProfile,
  reminderPayload, shortcutURL, upcomingGames, validQuotes, warsawDay
} from './core.js';
import { fetchTeamGames, mergeGames, refreshMs, sportSlug } from './sportscore.js';

const key = 'po-swojej-stronie-profil-v2';
const main = document.querySelector('#main');
function readStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
let state = restoreProfile(readStorage(key), readStorage('po-swojej-stronie-v1'));
let storageOkay = true;
let account = null;
let cloudBeta = false;
try {
  const query = new URLSearchParams(location.search);
  if (query.get('konto') === 'test') sessionStorage.setItem('moj-pomocnik-google-beta','1');
  cloudBeta = sessionStorage.getItem('moj-pomocnik-google-beta') === '1';
} catch {}
const profile = () => state;
const save = () => {
  if (account?.signedIn) { account.persist(state); return; }
  try { localStorage.setItem(key, JSON.stringify(state)); }
  catch { storageOkay = false; connection(); }
};
const $ = id => document.getElementById(id);
const escape = (value = '') => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const checked = value => value ? 'checked' : '';
const selected = (value, current) => value === current ? 'selected' : '';
const safeURL = value => {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : ''; }
  catch { return ''; }
};
const external = (url, label) => {
  const href = safeURL(url);
  return href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>` : '';
};
const fallbacks = {
  nba: { league: 'nba', name: 'NBA', source: 'https://www.nba.com/schedule', games: [] },
  plk: { league: 'plk', name: 'PGE Basket Liga', source: 'https://plk.pl/terminarz', games: [] }
};

async function loadJSON(file, validate, fallback) {
  try {
    const response = await fetch('./data/' + file);
    if (!response.ok) return fallback;
    const data = await response.json();
    return validate(data) ? data : fallback;
  } catch { return fallback; }
}
const quotesKey = 'moj-pomocnik-hasla-v1';
const savedQuotes = readStorage(quotesKey);
const [initialQuotes, teamList, nba, plk] = await Promise.all([
  validQuotes(savedQuotes) ? savedQuotes : loadJSON('hasla-start.json', validQuotes, []),
  loadJSON('teams.json', Array.isArray, []),
  loadJSON('nba.json', data => Array.isArray(data?.games), fallbacks.nba),
  loadJSON('plk.json', data => Array.isArray(data?.games), fallbacks.plk)
]);
let quotes = initialQuotes;
let checkingQuotes = false;

async function refreshQuotes() {
  if (!navigator.onLine || checkingQuotes) return;
  checkingQuotes = true;
  try {
    const response = await fetch('./data/hasla.json', {
      cache: 'no-cache', signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) return;
    const updated = await response.json();
    if (!validQuotes(updated)) return;
    const hadQuotes = quotes.length > 0;
    quotes = updated;
    if (JSON.stringify(updated) !== JSON.stringify(savedQuotes)) {
      try { localStorage.setItem(quotesKey, JSON.stringify(updated)); } catch {}
    }
    if (!hadQuotes && $('quote') && !profile().hideQuotes) showQuote(warsawDay());
  } catch {
    // The last validated copy remains available.
  } finally { checkingQuotes = false; }
}

const leagues = { nba, plk };
const teams = new Map(teamList.map(team => [team.id, team]));
const feedKey = 'po-swojej-stronie-sportscore-v1';
const sportIds = new Map(teamList.map(team => [sportSlug(team), team.id]).filter(([slug]) => slug));
const savedFeed = readStorage(feedKey);
const feed = Object.fromEntries(Object.entries(savedFeed || {}).filter(([, value]) =>
  Array.isArray(value?.games) && Number.isFinite(value?.fetchedAt) &&
  Number.isFinite(Date.parse(value?.updatedAt))));
const refreshes = new Map();
const attempts = new Map();
function scheduleGames() {
  const games = new Map();
  for (const game of [...nba.games, ...plk.games]) games.set(
    [game.league, game.home, game.away, game.start || game.day].join(':'), game);
  for (const game of mergeGames(Object.values(feed))) {
    const previous = games.get(game.id);
    if (previous?.status === 'final' && !Number.isInteger(game.homeScore)) continue;
    games.set(game.id, game);
  }
  return [...games.values()];
}
function feedStatus(league) {
  const related = teamList.filter(team => team.league === league.league && sportSlug(team));
  const available = related.map(team => feed[team.id]).filter(Boolean);
  const updatedAt = available.map(record => record.updatedAt).sort().at(-1) || league.updatedAt;
  const stale = available.length && available.every(record => Date.now() - record.fetchedAt >= refreshMs);
  return { available: available.length, total: related.length, updatedAt, stale };
}
async function refreshSports() {
  if (!navigator.onLine || document.hidden) return;
  const hash = location.hash;
  const matchesPage = hash === '#mecze';
  const clubRoute = hash.startsWith('#druzyny/') ? hash.split('/')[1] : '';
  const onlyTeam = clubRoute ? teams.get(clubRoute) : undefined;
  const { league: targetLeague, favorites: onlyFavorites } = profile().filters;
  const ids = matchesPage
    ? teamList.filter(team => (targetLeague === 'all' || team.league === targetLeague) &&
        (!onlyFavorites || profile().favorites.includes(team.id))).map(team => team.id)
    : onlyTeam ? [onlyTeam.id] : (!hash || hash === '#dzisiaj') ? profile().favorites : [];
  const wanted = [...new Set(ids)].map(id => teams.get(id)).filter(team =>
    team && sportSlug(team) && Date.now() - (feed[team.id]?.fetchedAt || 0) >= refreshMs &&
    Date.now() - (attempts.get(team.id) || 0) > refreshMs && !refreshes.has(team.id));
  if (!wanted.length || refreshes.size) return;
  const redraw = () => {
    if (location.hash !== hash) return;
    if (matchesPage) renderMatchResults();
    else if (!hash || hash === '#dzisiaj') showUpcoming();
    else render();
  };
  const drain = async () => {
    while (wanted.length && location.hash === hash) {
      const team = wanted.shift();
      attempts.set(team.id, Date.now());
      const job = fetchTeamGames(team, sportIds).then(bundle => {
        feed[team.id] = bundle;
        try { localStorage.setItem(feedKey, JSON.stringify(feed)); } catch {}
      }).catch(() => {}).finally(() => refreshes.delete(team.id));
      refreshes.set(team.id, job);
      await job;
      if (wanted.length) await new Promise(resolve => setTimeout(resolve, 250));
    }
  };
  const jobs = Array.from({ length: Math.min(wanted.length, 4) }, drain);
  redraw();
  await Promise.all(jobs);
  redraw();
  if (location.hash !== hash || (matchesPage && (profile().filters.league !== targetLeague || profile().filters.favorites !== onlyFavorites)))
    void refreshSports();
}

function connection() {
  $('connection').textContent = storageOkay
    ? (navigator.onLine ? '' : 'Tryb offline')
    : 'Zapis na tym urządzeniu jest niedostępny';
}

function title(text, eyebrow = '') {
  return `<div class="intro">${eyebrow ? `<div class="eyebrow accent">${escape(eyebrow)}</div>` : ''}<h1>${escape(text)}<span class="dot">.</span></h1></div>`;
}

function clubLink(id) {
  const team = teams.get(id);
  return team ? `<a href="#druzyny/${encodeURIComponent(id)}">${escape(team.name)}</a>` : 'Drużyna do ustalenia';
}

function leagueLink(league, prefix = 'Oficjalny terminarz') {
  return external(league.source, `${prefix} · ${league.name}`);
}

function nbaCalendar() {
  return external('https://www.nba.com/calendar', 'Subskrybuj oficjalny kalendarz NBA');
}

function renderGame(game, label = false) {
  const date = localDateLabel(gameDay(game));
  const result = game.status === 'final' && Number.isInteger(game.homeScore) &&
    Number.isInteger(game.awayScore) ? ` · ${game.homeScore}:${game.awayScore}` : '';
  const status = ({ postponed: 'Przełożony', cancelled: 'Odwołany', final: 'Zakończony' })[game.status];
  return `<article class="game${label ? ` game--${escape(game.league)}` : ''}">
    ${label ? `<span class="tag league-tag">${escape(leagues[game.league].name)}</span>` : ''}
    <time datetime="${escape(game.start || game.day)}">${escape(date)} · ${escape(gameTime(game))}</time>
    <p>${clubLink(game.home)} <span aria-hidden="true">–</span> ${clubLink(game.away)}${result}</p>
    ${status ? `<span class="tag">${status}</span>` : ''}
  </article>`;
}

const listRoute = (panel, id) => `#ustawienia/${panel}/${encodeURIComponent(id)}`;
const findList = id => profile().lists.find(list => list.id === id);

const weatherCacheKey = 'moj-pomocnik-weather-v1';
const weatherCity = () => profile().weatherCity ?? defaultWeatherCity;
let weatherCache = readStorage(weatherCacheKey);
let weatherRequest;
let weatherLoading = true;
let weatherUpdatedAt;
let weatherOffset = 0;
let weatherDate = weatherDay(weatherCity().timezone);
let citySearch;

function cachedForecasts(city) {
  if (weatherCache?.cityId !== city.id) return [];
  return weatherCache.forecasts ?? [weatherCache];
}

function selectWeatherDay(offset) {
  weatherOffset = offset;
  showWeather();
}

function showWeather() {
  const text = $('weather-text');
  if (!text) return;
  const city = weatherCity();
  const today = weatherDay(city.timezone);
  const day = addDays(today, weatherOffset);
  const dayLabel = weatherOffset ? 'na jutro' : 'na dziś';
  const forecast = cachedForecasts(city).find(item => item.day === day);
  $('weather-heading').textContent = 'Pogoda ' + dayLabel;
  main.querySelectorAll('[data-weather-day]').forEach(button => {
    button.setAttribute('aria-pressed', Number(button.dataset.weatherDay) === weatherOffset);
  });
  $('weather-city').textContent = `${city.name} · ${localDateLabel(day)}`;
  text.textContent = forecast?.text ?? (weatherLoading ? 'Sprawdzam pogodę…' : 'Pogoda chwilowo niedostępna');
  const timestamp = $('weather-time');
  timestamp.hidden = !forecast;
  if (forecast) {
    const time = new Intl.DateTimeFormat('pl-PL', {
      hour: '2-digit', minute: '2-digit', timeZone: city.timezone
    }).format(new Date(forecast.updatedAt));
    const fetchedDay = weatherDay(city.timezone, new Date(forecast.updatedAt));
    const fetchedDate = new Intl.DateTimeFormat('pl-PL', {
      day: 'numeric', month: 'long', timeZone: city.timezone
    }).format(new Date(forecast.updatedAt));
    const when = fetchedDay === today ? `o ${time}` : `${fetchedDate} o ${time}`;
    timestamp.textContent = forecast.updatedAt === weatherUpdatedAt ?
      `Dane pobrano ${when}` : `Zapisana prognoza ${dayLabel} · pobrana ${when}`;
  }
}

async function refreshWeather() {
  const city = weatherCity();
  weatherDate = weatherDay(city.timezone);
  if (weatherRequest?.cityId === city.id && weatherRequest.day === weatherDate) return;
  weatherRequest?.controller.abort();
  const request = { cityId: city.id, day: weatherDate, controller: new AbortController() };
  weatherRequest = request;
  weatherUpdatedAt = undefined;
  weatherLoading = navigator.onLine;
  showWeather();
  try {
    if (!weatherLoading) return;
    const forecast = await fetchWeather(city, request.controller);
    if (weatherRequest !== request) return;
    const recent = new Map(cachedForecasts(city).map(item => [item.day, item]));
    for (const item of forecast.forecasts) recent.set(item.day, item);
    const day = weatherDay(city.timezone);
    weatherCache = { cityId: city.id, forecasts: [day, addDays(day, 1)].map(date =>
      recent.get(date)).filter(Boolean) };
    weatherUpdatedAt = forecast.forecasts[0].updatedAt;
    try { localStorage.setItem(weatherCacheKey, JSON.stringify(forecast)); } catch {}
  } catch {
    // The last valid forecast for this city and day remains available.
  } finally {
    if (weatherRequest === request) {
      weatherRequest = null;
      weatherLoading = false;
      showWeather();
    }
  }
}

function reminderPreview(list) {
  const reminder = list.reminder;
  if (!reminder?.due && !reminder?.title) return '';
  const due = reminder.due && new Date(reminder.due);
  const time = due && Number.isFinite(+due) ? new Intl.DateTimeFormat('pl-PL', {
    dateStyle: 'medium', timeStyle: 'short'
  }).format(due) : '';
  return `<p class="tag">${escape([reminder.title || list.title, time].filter(Boolean).join(' · '))}</p>`;
}

function todayChecklist() {
  const rows = profile().lists.map(list => `<section class="list-block"><h2>${escape(list.title)}</h2>
    <ul class="bare">${list.items.map(item => `<li><label class="check-row"><input type="checkbox" data-list="${escape(list.id)}" data-item="${escape(item.id)}" ${checked(item.done)}> ${escape(item.text)}</label></li>`).join('')}</ul>
    ${reminderPreview(list)}
    <div class="row"><a class="text-btn" href="${listRoute('lista', list.id)}">Edytuj listę →</a>
    <a class="text-btn" href="${listRoute('przypomnienie', list.id)}">Przypomnij mi</a></div></section>`).join('');
  $('checklist').innerHTML = rows + '<a class="button subtle" href="#ustawienia/listy">Dodaj listę +</a>';
}

function showQuote(day, another = false) {
  const state = profile().quote;
  const previous = state.current;
  $('quote').textContent = chooseQuote(state, quotes, day, another);
  // A sentence shown by the older app has a stable text but no metadata snapshot yet.
  const current = state.current;
  if (current && !current.explanation) {
    const match = quotes.find(item => item.id === current.id && item.text === current.text);
    if (match) state.current = { ...match, day: current.day };
  }
  const { explanation, source } = state.current ?? {};
  $('quote-author').textContent = source?.author ?? '';
  $('quote-author').hidden = !source?.author;
  $('quote-details').hidden = !explanation;
  if (previous !== state.current) $('quote-details').open = false;
  $('quote-explanation').textContent = explanation ?? '';
  $('quote-links').innerHTML = source ? [
    external(source.url, 'Źródło cytatu: ' + source.title),
    external(source.biography, 'Kim była ta osoba?')
  ].filter(Boolean).join('<br>') : '';
  $('next-quote').disabled = quotes.length < 2;
  save();
}

function today() {
  main.append($('today').content.cloneNode(true));
  const day = warsawDay();
  const current = profile();
  $('today-date').textContent = localDateLabel(day);
  $('tomorrow-note').value = current.tomorrowNote ?? '';
  if (account?.signedIn) $('note-example').textContent = 'Zapisuje się na Twoim koncie. Wersja testowa: używaj przykładowych danych.';
  showWeather();
  $('hero').hidden = current.hideQuotes;
  if (!current.hideQuotes) showQuote(day);
  $('step').textContent = current.hideStep ? '' : smallStepForDay(day);
  $('step-toggle').textContent = current.hideStep ? 'Pokaż mały krok' : 'Ukryj na razie';
  todayChecklist();
  showUpcoming();
}

function showUpcoming() {
  if (!$('upcoming')) return;
  const current = profile();
  const upcoming = filterGames(upcomingGames(scheduleGames()), { onlyFavorites: true, favorites: current.favorites })[0];
  const favoriteLeagues = [...new Set(current.favorites.map(id => teams.get(id)?.league).filter(Boolean))];
  $('upcoming').innerHTML = upcoming ? renderGame(upcoming, true) :
    current.favorites.length ? `<p>${favoriteLeagues.some(id => !feedStatus(leagues[id]).updatedAt) ?
      'Sprawdź oficjalny terminarz swojej drużyny.' : 'Brak nadchodzącego meczu w zapisanych danych.'}</p>
      ${favoriteLeagues.map(id => `<p>${leagueLink(leagues[id])}</p>`).join('')}` :
    `<p>Dodaj drużynę do ulubionych, żeby mieć jej terminarz pod ręką.</p>
      <a class="text-btn" href="#druzyny">Wybierz drużynę →</a>
      <div class="stack">${Object.values(leagues).map(league => leagueLink(league)).join('')}</div>`;
}

function matches() {
  const filters = profile().filters;
  main.innerHTML = title('Mecze', 'Terminarze i wyniki') + `
    <div class="filters">
      <label>Zakres <select id="period">
        <option value="today" ${selected('today', filters.period)}>Dziś</option>
        <option value="week" ${selected('week', filters.period)}>Najbliższe 7 dni</option>
        <option value="recent" ${selected('recent', filters.period)}>Wyniki · ostatnie 7 dni</option>
      </select></label>
      <label>Liga <select id="league"><option value="all">Obie ligi</option>${Object.values(leagues).map(league =>
        `<option value="${league.league}" ${selected(league.league, filters.league)}>${escape(league.name)}</option>`).join('')}</select></label>
      <label class="check-row"><input id="only-favorites" type="checkbox" ${checked(filters.favorites)}> Tylko ulubione</label>
    </div>
    <div id="match-results"></div>`;
  renderMatchResults();
}

function renderMatchResults() {
  const results = $('match-results');
  if (!results) return;
  const current = profile();
  const filters = current.filters;
  const from = warsawDay();
  const recent = filters.period === 'recent';
  const until = addDays(from, filters.period === 'week' ? 7 : 1);
  const items = filterGames(scheduleGames(), { from: recent ? addDays(from, -6) : from, until,
    league: filters.league, favorites: current.favorites, onlyFavorites: filters.favorites })
    .filter(game => !recent || game.status === 'final');
  if (recent) items.reverse();
  const visible = Object.values(leagues).filter(league => filters.league === 'all' || filters.league === league.league);
  results.innerHTML = `
    ${items.length ? `<section class="panel">${items.map(game => renderGame(game, true)).join('')}</section>` :
      `<p class="notice">${filters.favorites && !current.favorites.length ?
        'Dodaj ulubioną drużynę na ekranie Drużyny.' : refreshes.size ? 'Pobieram mecze…' :
        visible.every(league => !feedStatus(league).updatedAt) ? 'Brak zapisanych meczów. Możesz otworzyć oficjalne terminarze poniżej.' :
        'W pobranych danych brak meczów dla tych filtrów.'}</p>`}
    <div class="grid settings-grid">${visible.map(league => {
      const status = feedStatus(league);
      return `<section class="panel"><h2>${escape(league.name)}</h2>
      <p>${escape(league.season ? 'Sezon ' + league.season : '')}</p>
      ${status.updatedAt ? `<p>Ostatnie dane: ${new Intl.DateTimeFormat('pl-PL', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw'
      }).format(new Date(status.updatedAt))}.
      ${status.stale || !navigator.onLine ? ' Wyświetlam dane zapisane wcześniej.' : ''}
      ${status.available && status.available < status.total ? ` Dane dla ${status.available}/${status.total} drużyn.` : ''}</p>` : ''}
      ${league.providerURL ? `<p>Dane dodatkowe: ${external(league.providerURL, league.provider)}</p>` : ''}
      <p class="source-action">${leagueLink(league, 'Otwórz oficjalny terminarz')}</p>
      ${league.league === 'nba' ? `<p>${nbaCalendar()}</p>` : ''}</section>`;
    }).join('')}</div>`;
}

function favoriteButton(team) {
  const active = profile().favorites.includes(team.id);
  return `<button class="favorite" data-favorite="${escape(team.id)}" aria-pressed="${active}"
    aria-label="${active ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}: ${escape(team.name)}">${active ? '★' : '☆'}</button>`;
}

function clubs() {
  main.innerHTML = title('Drużyny', 'NBA i polska liga') + Object.values(leagues).map(league =>
    `<section class="details" style="max-width:none"><h2>${escape(league.name)} <span class="muted">${escape(league.season ?? '')}</span></h2>
      <div class="grid">${teamList.filter(team => team.league === league.league).map(team =>
        `<article class="panel club"><div>${clubLink(team.id)}<span class="tag">${escape(team.city)}</span></div>${favoriteButton(team)}</article>`).join('')}</div></section>`).join('');
}

function club(id, fromMap) {
  const team = teams.get(id);
  if (!team) {
    main.innerHTML = title('Drużyny') + '<p>Nie znaleziono klubu. <a href="#druzyny">Wróć do listy drużyn</a>.</p>';
    return;
  }
  const league = leagues[team.league];
  const next = filterGames(upcomingGames(scheduleGames()), { team: team.id }).slice(0, 5);
  main.innerHTML = (fromMap ? '<a class="text-btn" href="#mapa-nba">← Wróć do mapy NBA</a>' :
    '<a class="text-btn" href="#druzyny">← Wszystkie drużyny</a>') +
    title(team.name, `${league.name} · ${team.city}`) + `<div class="row">${favoriteButton(team)} <span>Ulubiona drużyna</span></div>
    <section class="panel details"><h2>Krótka historia</h2><p>${escape(team.history || 'Brak potwierdzonej historii.')}</p>
    <h2>Najważniejsze sukcesy</h2><p>${escape(team.honors || 'Brak potwierdzonych danych.')}</p>
    <h2>Ciekawostka</h2><p>${escape(team.fact || 'Brak potwierdzonej ciekawostki.')}</p></section>
    <section class="panel details"><h2>Najbliższe mecze</h2>
    ${next.length ? next.map(game => renderGame(game)).join('') :
      '<p>Brak nadchodzących meczów tej drużyny w zapisanych danych.</p>'}
    <p>${leagueLink(league)}</p>
    ${league.league === 'nba' ? `<p>${nbaCalendar()}</p>` : ''}</section>
    <section class="panel details"><h2>Źródła</h2><ul>${team.links.map((link, index) =>
      `<li>${external(link, index ? 'Oficjalna lista klubów' : 'Oficjalna karta klubu')}</li>`).join('')}</ul></section>`;
}

function settings(focusPanel, listId) {
  const current = profile();
  const list = findList(listId) ?? current.lists[0];
  main.innerHTML = title('Ustawienia', account?.signedIn ? 'Twoje konto' : 'Na tym urządzeniu') + `
    <div class="grid settings-grid">
    <section class="panel"><h2>Mój profil</h2><p>${cloudBeta ? 'Bez logowania profil zapisuje się na tym urządzeniu. Po zalogowaniu ustawienia są synchronizowane z kontem.' : 'Każda przeglądarka ma własny profil. Pseudonim i ustawienia zapisują się na tym urządzeniu.'}</p>
    <form id="names">
      <label>Pseudonim<input name="name" value="${escape(current.name)}" maxlength="24" required></label>
      <div><button class="button">Zapisz pseudonim</button></div><output id="names-status" role="status"></output>
    </form>
    <form id="weather-city-search">
      <label>Miasto dla pogody
        <span id="weather-city-current" class="muted">${escape(cityLabel(weatherCity()))}</span>
        <input type="search" name="city" minlength="2" maxlength="80" required placeholder="Wpisz nazwę miasta">
      </label>
      <div><button class="button subtle">Szukaj miasta</button></div>
      <output id="weather-city-status" role="status"></output>
      <ul id="weather-city-results" class="bare stack"></ul>
      <small>Wyszukiwanie: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a> przez <a href="https://open-meteo.com/en/docs/geocoding-api" target="_blank" rel="noopener noreferrer">Open-Meteo</a></small>
    </form>
    <label class="check-row"><input id="hide-quotes" type="checkbox" ${checked(current.hideQuotes)}> Ukryj zdanie dnia</label>
    </section>
    <section class="panel" id="lists-settings" tabindex="-1"><h2>Moje listy</h2>
      <ul class="bare stack">${current.lists.map(entry => `<li class="list-picker"><strong>${escape(entry.title)}</strong>
        <div class="row"><a href="${listRoute('lista', entry.id)}">Edytuj</a><a href="${listRoute('przypomnienie', entry.id)}">Przypomnij mi</a></div></li>`).join('')}</ul>
      <form id="create-list"><label>Nazwa nowej listy<input name="title" maxlength="60" required></label>
        <div><button class="button">Dodaj listę</button></div></form>
    </section>
    ${list ? `<section class="panel" id="list-settings" tabindex="-1"><h2>Edytuj · ${escape(list.title)}</h2>
      <form id="edit-list" data-list="${escape(list.id)}">
        <label>Tytuł listy<input name="title" value="${escape(list.title)}" maxlength="60" required></label>
        ${list.items.map(item => `<div class="edit-row"><input name="item-${escape(item.id)}" value="${escape(item.text)}"
          aria-label="Pozycja listy: ${escape(item.text)}" maxlength="80" required><button type="submit" class="button subtle"
          name="remove" value="${escape(item.id)}" aria-label="Usuń: ${escape(item.text)}" formnovalidate>×</button></div>`).join('')}
        <label>Nowa pozycja<input name="newItem" maxlength="80" placeholder="np. ręcznik"></label>
        <div><button class="button">Zapisz listę</button></div>
      </form><p id="list-status" role="status"></p>
      <details><summary>Usuń tę listę</summary><form id="delete-list" data-list="${escape(list.id)}">
        <p>Usuniesz pozycje i ustawienia przypomnienia tej listy z aplikacji.</p>
        <div><button class="button subtle">Usuń listę</button></div></form></details>
    </section>
    <section class="panel" id="reminder-settings" tabindex="-1"><h2>Przypomnij mi · ${escape(list.title)}</h2><p>Opcjonalnie przekaż treść i termin do Skrótów Apple. Powiadomienia i stan wykonania są w aplikacji Przypomnienia.</p>
      <form id="reminder" data-list="${escape(list.id)}">
        <label>Treść<input name="title" required maxlength="120" value="${escape(list.reminder.title || list.title)}"></label>
        <label>Termin (czas urządzenia)<input name="due" type="datetime-local" value="${escape(list.reminder.due)}" required></label>
        <label>Nazwa listy w Przypomnieniach<input name="list" maxlength="80" value="${escape(list.reminder.target)}" placeholder="np. Treningi"></label>
        <label>Nazwa zainstalowanego skrótu<input name="shortcut" maxlength="80" value="${escape(current.shortcut)}" placeholder="np. Mój pomocnik"></label>
        <div class="row"><button name="action" value="open" class="button">Uruchom Skrót</button>
        <button name="action" value="copy" class="button subtle" formnovalidate>Kopiuj treść</button>
        <button name="action" value="save" class="button subtle" formnovalidate>Zapisz ustawienia</button></div>
        <output id="reminder-status" role="status"></output>
        <label id="manual-copy" hidden>Treść do ręcznego skopiowania<input readonly></label>
      </form>
      <details id="shortcut-guide"><summary>Jak ustawić Skrót Apple</summary>
      <ol><li>Na iPhonie otwórz Skróty i utwórz skrót, np. „Mój pomocnik”.</li>
      <li>Użyj akcji pobrania słownika z wejścia skrótu. Odczytaj pola <code>title</code>, <code>due</code> i <code>list</code>.</li>
      <li>Zamień <code>due</code> na datę. W akcji dodania przypomnienia ustaw tytuł i termin. Wybierz listę prywatną lub wspólną, lub zapytaj o listę podczas uruchomienia.</li>
      <li>Wpisz dokładną nazwę skrótu powyżej. Jeśli iPhone nie otworzy skrótu, użyj „Kopiuj treść”.</li></ol></details>
    </section>` : ''}
    <section class="panel"><h2>Dodaj na ekran iPhone’a</h2><ol>
      <li>Otwórz adres aplikacji w Safari.</li><li>Stuknij Udostępnij, a potem „Do ekranu początkowego”.</li>
      <li>Jeśli zobaczysz „Otwórz jako aplikację internetową”, włącz tę opcję. Stuknij „Dodaj”.</li></ol>
      <p>Otwórz aplikację raz z internetem. Potem planer, profile i ostatnio zapisane dane działają offline.</p>
    </section></div>`;
  if (focusPanel === 'listy') $('lists-settings').focus();
  if (focusPanel === 'lista') $('list-settings')?.focus();
  if (focusPanel === 'przypomnienie') $('reminder-settings')?.focus();
}

let disposeNbaMap;
let nbaMapData;

async function showNbaMap() {
  main.innerHTML = title('Mapa NBA') + '<div id="nba-map"><p>Wczytuję mapę…</p></div>';
  const root = $('nba-map');
  nbaMapData ??= await loadJSON('nba-map.json', value =>
    Array.isArray(value?.teams) && value.teams.length === 30, null);
  if (!root.isConnected) return;
  if (nbaMapData) disposeNbaMap = mountNbaMap(root, nbaMapData, teams, escape, external);
  else root.textContent = 'Mapa NBA jest chwilowo niedostępna.';
}

function render() {
  $('profile-name').textContent = profile().name;
  const [page, sub, listId] = location.hash.slice(1).split('/');
  document.querySelectorAll('nav a').forEach(link => {
    if (link.dataset.page === (page || 'dzisiaj')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  disposeNbaMap?.();
  disposeNbaMap = null;
  main.replaceChildren();
  if (page === 'mecze') matches();
  else if (page === 'druzyny' && sub) club(sub, listId === 'mapa-nba');
  else if (page === 'druzyny') clubs();
  else if (page === 'mapa-nba') void showNbaMap();
  else if (page === 'ustawienia') settings(sub, listId);
  else today();
  connection();
}

window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render();
  void refreshSports();
});
window.addEventListener('online', () => { connection(); void refreshSports(); void refreshWeather(); void refreshQuotes(); });
window.addEventListener('offline', connection);
let displayedDay = warsawDay();
function checkDay() {
  if (weatherDay(weatherCity().timezone) !== weatherDate) void refreshWeather();
  const day = warsawDay();
  if (displayedDay === day) return;
  displayedDay = day;
  if (location.hash === '#mecze') renderMatchResults();
  else if (!location.hash || location.hash === '#dzisiaj') render();
}
let weatherHiddenAt = document.hidden ? Date.now() : null;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    weatherHiddenAt = Date.now();
    return;
  }
  if (weatherHiddenAt !== null && Date.now() - weatherHiddenAt > 15 * 60_000) void refreshWeather();
  weatherHiddenAt = null;
  checkDay();
  void refreshSports();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) { void refreshWeather(); void refreshQuotes(); }
});
setInterval(refreshSports, refreshMs);
setInterval(checkDay, 30000);

let weatherSwipe;
main.addEventListener('pointerdown', event => {
  weatherSwipe = null;
  if (event.pointerType !== 'touch' || !event.isPrimary ||
      !event.target.closest('.weather-panel') || event.target.closest('button, a')) return;
  weatherSwipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
main.addEventListener('pointerup', event => {
  if (weatherSwipe?.id !== event.pointerId) return;
  const dx = event.clientX - weatherSwipe.x;
  const dy = event.clientY - weatherSwipe.y;
  weatherSwipe = null;
  if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.5) selectWeatherDay(dx < 0 ? 1 : 0);
});
main.addEventListener('pointercancel', () => { weatherSwipe = null; });

main.addEventListener('input', event => {
  if (event.target.id !== 'tomorrow-note') return;
  profile().tomorrowNote = event.target.value;
  save();
});

main.addEventListener('change', event => {
  const target = event.target;
  const current = profile();
  if (target.dataset.item !== undefined) {
    const item = findList(target.dataset.list)?.items.find(item => item.id === target.dataset.item);
    if (!item) return;
    item.done = target.checked;
  } else if (target.id === 'hide-quotes') current.hideQuotes = target.checked;
  else if (target.id === 'period') current.filters.period = target.value;
  else if (target.id === 'league') current.filters.league = target.value;
  else if (target.id === 'only-favorites') current.filters.favorites = target.checked;
  else return;
  save();
  if (['period', 'league', 'only-favorites'].includes(target.id)) {
    renderMatchResults();
    if (target.id !== 'period') void refreshSports();
  }
});

main.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const current = profile();
  if (button.dataset.weatherDay !== undefined) {
    selectWeatherDay(Number(button.dataset.weatherDay));
    return;
  }
  if (button.dataset.weatherCity !== undefined) {
    const city = citySearch?.results?.[Number(button.dataset.weatherCity)];
    if (!city) return;
    current.weatherCity = city;
    save();
    $('weather-city-current').textContent = cityLabel(city);
    $('weather-city-search').reset();
    $('weather-city-results').replaceChildren();
    $('weather-city-status').textContent = 'Zapisano miasto dla pogody.';
    citySearch = null;
    void refreshWeather();
    return;
  }
  if (button.id === 'next-quote') {
    showQuote(warsawDay(), true);
    return;
  } else if (button.id === 'step-toggle') {
    current.hideStep = !current.hideStep;
    const day = warsawDay();
    $('step').textContent = current.hideStep ? '' : smallStepForDay(day);
    button.textContent = current.hideStep ? 'Pokaż mały krok' : 'Ukryj na razie';
  } else if (button.dataset.favorite) {
    const id = button.dataset.favorite;
    const index = current.favorites.indexOf(id);
    if (index >= 0) current.favorites.splice(index, 1);
    else current.favorites.push(id);
    const markup = document.createElement('template');
    markup.innerHTML = favoriteButton(teams.get(id));
    const replacement = markup.content.firstElementChild;
    button.replaceWith(replacement);
    replacement.focus();
  } else return;
  save();
});

main.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const current = profile();
  if (form.id === 'weather-city-search') {
    const query = data.get('city').trim();
    if (query.length < 2) return;
    citySearch?.controller.abort();
    const search = { controller: new AbortController() };
    citySearch = search;
    const status = $('weather-city-status');
    const list = $('weather-city-results');
    list.replaceChildren();
    status.textContent = 'Szukam miasta…';
    try {
      const results = await searchWeatherCities(query, search.controller);
      if (citySearch !== search || !list.isConnected) return;
      search.results = results;
      list.innerHTML = results.map((city, index) => `<li><button type="button" class="button subtle"
        data-weather-city="${index}">${escape(cityLabel(city))}</button></li>`).join('');
      status.textContent = results.length ? 'Wybierz miasto z listy.' : 'Nie znaleziono miasta.';
    } catch {
      if (citySearch === search && list.isConnected) status.textContent = 'Nie udało się wyszukać miasta. Spróbuj przy połączeniu z internetem.';
    }
    return;
  }
  if (form.id === 'names') {
    current.name = data.get('name').trim() || current.name;
    save();
    render();
    $('names-status').textContent = 'Zapisano pseudonim.';
  } else if (form.id === 'create-list') {
    const title = data.get('title').trim();
    if (!title) return;
    const list = newList(crypto.randomUUID(), title);
    current.lists.push(list);
    save();
    location.hash = listRoute('lista', list.id);
  } else if (form.id === 'delete-list') {
    current.lists = current.lists.filter(list => list.id !== form.dataset.list);
    save();
    location.hash = '#ustawienia/listy';
  } else if (form.id === 'edit-list') {
    const remove = event.submitter?.name === 'remove' ? event.submitter.value : null;
    const list = findList(form.dataset.list);
    if (!list) return;
    list.title = data.get('title').trim() || list.title;
    list.items = list.items.filter(item => item.id !== remove).map(item =>
      ({ ...item, text: data.get('item-' + item.id).trim() || item.text }));
    if (!remove && data.get('newItem').trim()) {
      list.items.push({ id: crypto.randomUUID(), text: data.get('newItem').trim(), done: false });
    }
    save();
    settings('lista', list.id);
    $('list-status').textContent = 'Zapisano listę.';
  } else if (form.id === 'reminder') {
    current.shortcut = data.get('shortcut').trim();
    const list = findList(form.dataset.list);
    if (!list) return;
    list.reminder = { title: data.get('title').trim(), due: data.get('due'), target: data.get('list').trim() };
    save();
    const status = $('reminder-status');
    const manual = $('manual-copy');
    manual.hidden = true;
    const payload = reminderPayload(list.reminder.title, list.reminder.due, list.reminder.target);
    if (event.submitter?.value === 'save') {
      status.textContent = 'Zapisano ustawienia przypomnienia dla tej listy.';
    } else if (event.submitter?.value === 'copy') {
      const text = [list.reminder.title || list.title,
        payload ? 'Termin: ' + new Date(payload.due).toLocaleString('pl-PL') : '',
        list.reminder.target ? 'Lista: ' + list.reminder.target : ''].filter(Boolean).join(' · ');
      try {
        await navigator.clipboard.writeText(text);
        status.textContent = 'Skopiowano treść.';
      } catch {
        manual.hidden = false;
        const field = manual.querySelector('input');
        field.value = text;
        field.focus();
        field.select();
        status.textContent = 'Skopiuj zaznaczoną treść.';
      }
    } else if (payload && current.shortcut) {
      status.textContent = 'Jeśli Skróty się nie otworzą, sprawdź nazwę i skorzystaj z instrukcji lub skopiuj treść.';
      $('shortcut-guide').open = true;
      location.href = shortcutURL(current.shortcut, payload);
    } else {
      status.textContent = 'Wpisz nazwę zainstalowanego skrótu i wybierz termin. Możesz też skopiować treść.';
      $('shortcut-guide').open = true;
    }
  }
});

save();
render();
if (cloudBeta) {
  document.querySelector('.cloud-bar').hidden = false;
  import('./account.js').then(({setupAccount}) => {
  account = setupAccount({
    getGuest: () => restoreProfile(readStorage(key), readStorage('po-swojej-stronie-v1')),
    onProfile: value => { state = restoreProfile(value, null); render(); void refreshWeather(); void refreshSports(); },
    onLoading: value => { main.inert = value; main.setAttribute('aria-busy',String(value)); },
    onStatus: text => { $('cloud-sync').textContent = text; }
  });
}).catch(() => {
  $('cloud-account').disabled = true;
  $('cloud-sync').textContent = 'Konto chwilowo niedostępne. Zapis lokalny działa.';
});
}
// Keep the existing page counter without third-party executable JavaScript.
if (location.hostname === 'programy.kaminskipawel.pl' &&
    navigator.doNotTrack !== '1' && document.visibilityState === 'visible' && !location.search && !cloudBeta) {
  const count = new Image(1,1);
  count.referrerPolicy = 'no-referrer';
  count.src = 'https://skrzydlaty.goatcounter.com/count?p=%2Fmoj-pomocnik%2F';
}
void refreshQuotes();
void refreshWeather();
void refreshSports();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    $('connection').textContent = 'Instalacja offline jest niedostępna.';
  });
}
