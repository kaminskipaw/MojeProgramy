import {
  addDays, chooseQuote, filterGames, gameDay, gameTime, localDateLabel, restoreProfile,
  reminderPayload, shortcutURL, upcomingGames, validQuotes, warsawDay
} from './core.js';
import { fetchTeamGames, mergeGames, refreshMs, sportSlug } from './sportscore.js';

const key = 'po-swojej-stronie-profil-v2';
const main = document.querySelector('#main');
const steps = [
  'Jeśli masz chwilę, nalej sobie wody.',
  'Wybierz jedną rzecz, którą chcesz mieć jutro pod ręką.',
  'Przez chwilę sprawdź, co słychać za oknem.',
  'Jeśli chcesz, przygotuj z listy jedną rzecz do torby.',
  'Pomyśl o podaniu, które dobrze byłoby powtórzyć.',
  'Zostaw sobie kartkę z jedną rzeczą na później.',
  'Przeciągnij się, jeśli masz na to ochotę.'
];
function readStorage(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
const state = restoreProfile(readStorage(key), readStorage('po-swojej-stronie-v1'));
const makeID = () => globalThis.crypto?.randomUUID?.() ??
  Date.now().toString(36) + Math.random().toString(36).slice(2);
const existingLists = Array.isArray(state.lists) && state.lists.filter(list =>
  typeof list?.id === 'string' && typeof list.title === 'string' && Array.isArray(list.items));
state.lists = existingLists?.length ? existingLists : [
  { ...state.shortlist, id: 'default', appleList: state.reminderList || '' }
];
const activeList = () => state.lists.find(list => list.id === state.activeList) || state.lists[0];
function selectList(id) {
  const list = state.lists.find(list => list.id === id);
  if (!list) return false;
  state.activeList = id;
  state.shortlist = list; // keep compatibility with older readers using this storage key
  return true;
}
selectList(activeList().id);
let storageOkay = true;
const profile = () => state;
const save = () => {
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
const [quotes, teamList, nba, plk] = await Promise.all([
  loadJSON('hasla.json', validQuotes, []),
  loadJSON('teams.json', Array.isArray, []),
  loadJSON('nba.json', data => Array.isArray(data?.games), fallbacks.nba),
  loadJSON('plk.json', data => Array.isArray(data?.games), fallbacks.plk)
]);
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
  for (const game of mergeGames(Object.values(feed))) games.set(game.id, game);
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
  const targetLeague = profile().filters.league;
  const ids = matchesPage
    ? teamList.filter(team => targetLeague === 'all' || team.league === targetLeague).map(team => team.id)
    : onlyTeam ? [onlyTeam.id] : !hash || hash === '#dzisiaj' ? profile().favorites : [];
  const wanted = [...new Set(ids)].map(id => teams.get(id)).filter(team =>
    team && sportSlug(team) && Date.now() - (feed[team.id]?.fetchedAt || 0) >= refreshMs &&
    Date.now() - (attempts.get(team.id) || 0) > 60_000 && !refreshes.has(team.id));
  if (!wanted.length || refreshes.size) return;
  const redraw = () => {
    if (location.hash !== hash) return;
    const focusID = document.activeElement?.closest('.filters') && document.activeElement.id;
    render();
    if (focusID) $(focusID)?.focus({ preventScroll: true });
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
    }
  };
  const jobs = Array.from({ length: Math.min(wanted.length, 4) }, drain);
  redraw();
  await Promise.all(jobs);
  redraw();
  if (location.hash !== hash || (matchesPage && profile().filters.league !== targetLeague))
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
  return `<article class="game">
    ${label ? `<span class="tag">${escape(leagues[game.league].name)}</span>` : ''}
    <time datetime="${escape(game.start || game.day)}">${escape(date)} · ${escape(gameTime(game))}</time>
    <p>${clubLink(game.home)} <span aria-hidden="true">–</span> ${clubLink(game.away)}${result}</p>
    ${status ? `<span class="tag">${status}</span>` : ''}
  </article>`;
}

function listPicker() {
  const list = activeList();
  return `<label>Moje listy <select id="active-list">${state.lists.map(entry =>
    `<option value="${escape(entry.id)}" ${selected(entry.id, list.id)}>${escape(entry.title)}</option>`).join('')}</select></label>`;
}
function todayChecklist() {
  const list = activeList();
  $('checklist').innerHTML = `<h2>${escape(list.title)}</h2>${listPicker()}
    <ul class="bare">${list.items.map(item => `<li><label class="check-row"><input type="checkbox" data-item="${escape(item.id)}" ${checked(item.done)}> ${escape(item.text)}</label> <a class="text-btn" aria-label="Przypomnij: ${escape(item.text)}" href="#ustawienia/przypomnienie/${encodeURIComponent(item.id)}">Przypomnij</a></li>`).join('')}</ul>
    ${list.items.length ? '' : '<p>Możesz dopisać pierwszą rzecz.</p>'}
    <a class="text-btn" href="#ustawienia/lista">Zarządzaj listami →</a> <a class="text-btn" href="#ustawienia/przypomnienie">Przypomnij mi</a>`;
}

function today() {
  main.append($('today').content.cloneNode(true));
  const day = warsawDay();
  const current = profile();
  $('today-date').textContent = localDateLabel(day);
  $('hero').hidden = current.hideQuotes;
  if (!current.hideQuotes) {
    $('quote').textContent = chooseQuote(current.quote, quotes, day);
    $('next-quote').disabled = quotes.length < 2;
    save();
  }
  $('step').textContent = current.hideStep ? '' : steps[Math.floor(Date.parse(day) / 86400000) % steps.length];
  $('step-toggle').textContent = current.hideStep ? 'Pokaż mały krok' : 'Ukryj na razie';
  todayChecklist();
  const upcoming = filterGames(upcomingGames(scheduleGames()), { onlyFavorites: true, favorites: current.favorites })[0];
  const favoriteLeagues = [...new Set(current.favorites.map(id => teams.get(id)?.league).filter(Boolean))];
  $('upcoming').innerHTML = upcoming ? renderGame(upcoming, true) :
    current.favorites.length ? `<p>${favoriteLeagues.some(id => !leagues[id].updatedAt) ?
      'Sprawdź oficjalny terminarz swojej drużyny.' : 'Brak nadchodzącego meczu w zapisanych danych.'}</p>
      ${favoriteLeagues.map(id => `<p>${leagueLink(leagues[id])}</p>`).join('')}` :
    `<p>Dodaj drużynę do ulubionych, żeby mieć jej terminarz pod ręką.</p>
      <a class="text-btn" href="#druzyny">Wybierz drużynę →</a>
      <div class="stack">${Object.values(leagues).map(league => leagueLink(league)).join('')}</div>`;
}

function matches() {
  const current = profile();
  const filters = current.filters;
  const day = warsawDay();
  const results = filters.period === 'results';
  const from = results ? addDays(day, -6) : day;
  const until = addDays(day, filters.period === 'week' ? 7 : 1);
  const items = filterGames(scheduleGames(), { from, until, league: filters.league,
    favorites: current.favorites, onlyFavorites: filters.favorites });
  const rows = results ? items.filter(game => game.status === 'final').reverse() : items;
  const visible = Object.values(leagues).filter(league => filters.league === 'all' || filters.league === league.league);
  main.innerHTML = title('Mecze', 'Terminarz · czas polski') + `
    <div class="filters">
      <label>Zakres <select id="period"><option value="today" ${selected('today', filters.period)}>Dziś</option><option value="week" ${selected('week', filters.period)}>Najbliższe 7 dni</option><option value="results" ${selected('results', filters.period)}>Wyniki z 7 dni</option></select></label>
      <label>Liga <select id="league"><option value="all">Obie ligi</option>${Object.values(leagues).map(league =>
        `<option value="${league.league}" ${selected(league.league, filters.league)}>${escape(league.name)}</option>`).join('')}</select></label>
      <label class="check-row"><input id="only-favorites" type="checkbox" ${checked(filters.favorites)}> Tylko ulubione</label>
    </div>
    ${rows.length ? `<section class="panel">${rows.map(game => renderGame(game, true)).join('')}</section>` :
      `<p class="notice">${filters.favorites && !current.favorites.length ?
        'Dodaj ulubioną drużynę na ekranie Drużyny.' : refreshes.size ?
        'Pobieram mecze…' : visible.every(league => !feedStatus(league).updatedAt) ?
        'Nie udało się jeszcze pobrać terminarza. Poniżej są oficjalne źródła.' :
        visible.some(league => { const s = feedStatus(league); return !league.updatedAt && s.available < s.total; }) ?
        'W pobranych danych nie ma meczów dla tych filtrów. Część terminarza może być niedostępna.' :
        'Brak meczów spełniających filtry w zapisanych danych.'}</p>`}
    <div class="grid settings-grid">${visible.map(league => {
      const status = feedStatus(league);
      return `<section class="panel">
      <h2>${escape(league.name)}</h2><p>${escape(league.season ? 'Sezon ' + league.season : '')}</p>
      ${status.updatedAt ? `<p>Ostatnie dane: ${escape(new Intl.DateTimeFormat('pl-PL',
        { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw' }).format(new Date(status.updatedAt)))}.
        ${status.stale ? ' Wyświetlam dane zapisane wcześniej.' : ''}
        ${status.available && status.available < status.total ? ` Niepełny import (${status.available}/${status.total} drużyn).` : ''}</p>` : ''}
      <p>${leagueLink(league)}</p>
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

function club(id) {
  const team = teams.get(id);
  if (!team) {
    main.innerHTML = title('Drużyny') + '<p>Nie znaleziono klubu. <a href="#druzyny">Wróć do listy drużyn</a>.</p>';
    return;
  }
  const league = leagues[team.league];
  const next = filterGames(upcomingGames(scheduleGames()), { team: team.id }).slice(0, 5);
  main.innerHTML = `<a class="text-btn" href="#druzyny">← Wszystkie drużyny</a>` +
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

function settings(focusPanel, reminderItem) {
  const current = profile();
  const list = activeList();
  const reminderTitle = list.items.find(item => item.id === reminderItem)?.text || list.title;
  const appleDestinations = [...new Set(state.lists.map(entry => entry.appleList).filter(Boolean))];
  main.innerHTML = title('Ustawienia', 'Na tym urządzeniu') + `
    <div class="grid settings-grid">
    <section class="panel"><h2>Mój profil</h2><p>Każda przeglądarka ma własny profil. Pseudonim i ustawienia zapisują się na tym urządzeniu.</p>
    <form id="names">
      <label>Pseudonim<input name="name" value="${escape(current.name)}" maxlength="24" required></label>
      <div><button class="button">Zapisz pseudonim</button></div><output id="names-status" role="status"></output>
    </form>
    <label class="check-row"><input id="hide-quotes" type="checkbox" ${checked(current.hideQuotes)}> Ukryj zdanie dnia</label>
    </section>
    <section class="panel" id="list-settings" tabindex="-1"><h2>Moje listy</h2>
      ${listPicker()}
      <form id="add-list">
        <label>Nazwa nowej listy<input name="title" maxlength="60" placeholder="np. Szkoła" required></label>
        <div><button class="button">Dodaj listę</button></div>
      </form>
      <form id="edit-list">
        <label>Tytuł listy<input name="title" value="${escape(list.title)}" maxlength="60" required></label>
        ${list.items.map(item => `<div class="edit-row"><input name="item-${escape(item.id)}" value="${escape(item.text)}"
          aria-label="Pozycja listy: ${escape(item.text)}" maxlength="80" required><button type="submit" class="button subtle"
          name="remove" value="${escape(item.id)}" aria-label="Usuń: ${escape(item.text)}" formnovalidate>×</button></div>`).join('')}
        <label>Nowa pozycja<input name="newItem" maxlength="80" placeholder="np. ręcznik"></label>
        <div class="row"><button class="button">Zapisz listę</button>
          ${state.lists.length > 1 ? '<button type="submit" class="button subtle" name="deleteList" value="yes" formnovalidate>Usuń listę</button>' : ''}</div>
      </form><p id="list-status" role="status"></p>
    </section>
    <section class="panel" id="reminder-settings" tabindex="-1"><h2>Przypomnij mi</h2><p>Opcjonalnie przekaż treść i termin do Skrótów Apple. Powiadomienia i stan wykonania są w aplikacji Przypomnienia.</p>
      <form id="reminder">
        <label>Treść<input name="title" required maxlength="120" value="${escape(reminderTitle)}"></label>
        <label>Termin (czas urządzenia)<input name="due" type="datetime-local" required></label>
        <label>Nazwa listy w Przypomnieniach Apple<input name="list" maxlength="80" value="${escape(list.appleList || '')}" list="apple-destinations" placeholder="np. Treningi"></label>
        <datalist id="apple-destinations">${appleDestinations.map(name => `<option value="${escape(name)}"></option>`).join('')}</datalist>
        <label>Nazwa zainstalowanego skrótu<input name="shortcut" maxlength="80" value="${escape(current.shortcut)}" placeholder="np. Moja aplikacja"></label>
        <div class="row"><button name="action" value="open" class="button">Uruchom Skrót</button>
        <button name="action" value="copy" class="button subtle" formnovalidate>Kopiuj treść</button></div>
        <output id="reminder-status" role="status"></output>
        <label id="manual-copy" hidden>Treść do ręcznego skopiowania<input readonly></label>
      </form>
      <details id="shortcut-guide"><summary>Jak ustawić Skrót Apple</summary>
      <ol><li>Na iPhonie otwórz Skróty i utwórz skrót, np. „Moja aplikacja”.</li>
      <li>Użyj akcji pobrania słownika z wejścia skrótu. Odczytaj pola <code>title</code>, <code>due</code> i <code>list</code>.</li>
      <li>Zamień <code>due</code> na datę. W akcji dodania przypomnienia ustaw tytuł i termin. Wybierz listę prywatną lub wspólną, lub zapytaj o listę podczas uruchomienia.</li>
      <li>Wpisz dokładną nazwę skrótu powyżej. Jeśli iPhone nie otworzy skrótu, użyj „Kopiuj treść”.</li></ol></details>
    </section>
    <section class="panel"><h2>Dodaj na ekran iPhone’a</h2><ol>
      <li>Otwórz adres aplikacji w Safari.</li><li>Stuknij Udostępnij, a potem „Do ekranu początkowego”.</li>
      <li>Jeśli zobaczysz „Otwórz jako aplikację internetową”, włącz tę opcję. Stuknij „Dodaj”.</li></ol>
      <p>Otwórz aplikację raz z internetem. Potem planer, profile i ostatnio zapisane dane działają offline.</p>
    </section></div>`;
  if (focusPanel === 'lista') $('list-settings').focus();
  if (focusPanel === 'przypomnienie') $('reminder-settings').focus();
}

function render() {
  $('profile-name').textContent = profile().name;
  const [page, sub, item] = location.hash.slice(1).split('/');
  document.querySelectorAll('nav a').forEach(link => {
    if (link.dataset.page === (page || 'dzisiaj')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  main.replaceChildren();
  if (page === 'mecze') matches();
  else if (page === 'druzyny' && sub) club(sub);
  else if (page === 'druzyny') clubs();
  else if (page === 'ustawienia') settings(sub, item);
  else today();
  connection();
}

window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render();
  void refreshSports();
});
window.addEventListener('online', () => { connection(); void refreshSports(); });
window.addEventListener('offline', connection);
let displayedDay = warsawDay();
function checkDay() {
  const day = warsawDay();
  if (displayedDay === day) return;
  displayedDay = day;
  if (!location.hash || location.hash === '#dzisiaj' || location.hash === '#mecze') render();
}
document.addEventListener('visibilitychange', () => { checkDay(); void refreshSports(); });
setInterval(refreshSports, refreshMs);
setInterval(checkDay, 30000);

main.addEventListener('change', event => {
  const target = event.target;
  const current = profile();
  if (target.id === 'active-list') {
    if (!selectList(target.value)) return;
    if (location.hash.startsWith('#ustawienia/przypomnienie/')) location.hash = '#ustawienia/lista';
    save();
    render();
    $('active-list')?.focus();
    return;
  } else if (target.dataset.item !== undefined) {
    const item = activeList().items.find(item => item.id === target.dataset.item);
    if (!item) return;
    item.done = target.checked;
  } else if (target.id === 'hide-quotes') current.hideQuotes = target.checked;
  else if (target.id === 'period') current.filters.period = target.value;
  else if (target.id === 'league') current.filters.league = target.value;
  else if (target.id === 'only-favorites') current.filters.favorites = target.checked;
  else return;
  save();
  if (['period', 'league', 'only-favorites'].includes(target.id)) {
    matches();
    $(target.id).focus();
    if (target.id === 'league') void refreshSports();
  }
});

main.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const current = profile();
  if (button.id === 'next-quote') {
    $('quote').textContent = chooseQuote(current.quote, quotes, warsawDay(), true);
  } else if (button.id === 'step-toggle') {
    current.hideStep = !current.hideStep;
    const day = warsawDay();
    $('step').textContent = current.hideStep ? '' : steps[Math.floor(Date.parse(day) / 86400000) % steps.length];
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
  if (form.id === 'names') {
    current.name = data.get('name').trim() || current.name;
    save();
    render();
    $('names-status').textContent = 'Zapisano pseudonim.';
  } else if (form.id === 'add-list') {
    const name = data.get('title').trim();
    if (!name) return;
    const id = makeID();
    state.lists.push({ id, title: name, items: [], appleList: '' });
    selectList(id);
    save();
    settings('lista');
    $('list-status').textContent = 'Dodano listę.';
  } else if (form.id === 'edit-list') {
    const list = activeList();
    if (event.submitter?.name === 'deleteList') {
      if (state.lists.length < 2 || !window.confirm('Usunąć listę „' + list.title + '” wraz z jej pozycjami?')) return;
      state.lists = state.lists.filter(entry => entry.id !== list.id);
      selectList(state.lists[0].id);
      save();
      settings('lista');
      $('list-status').textContent = 'Usunięto listę.';
      return;
    }
    const remove = event.submitter?.name === 'remove' ? event.submitter.value : null;
    list.title = data.get('title').trim() || list.title;
    list.items = list.items.filter(item => item.id !== remove).map(item =>
      ({ ...item, text: data.get('item-' + item.id).trim() || item.text }));
    if (!remove && data.get('newItem').trim()) {
      list.items.push({ id: makeID(), text: data.get('newItem').trim(), done: false });
    }
    save();
    settings('lista');
    $('list-status').textContent = 'Zapisano listę.';
  } else if (form.id === 'reminder') {
    current.shortcut = data.get('shortcut').trim();
    const destination = data.get('list').trim();
    activeList().appleList = destination;
    current.reminderList = destination;
    save();
    const status = $('reminder-status');
    const manual = $('manual-copy');
    manual.hidden = true;
    const payload = reminderPayload(data.get('title'), data.get('due'), destination);
    if (event.submitter?.value === 'copy') {
      const text = [data.get('title').trim() || activeList().title,
        payload ? 'Termin: ' + new Date(payload.due).toLocaleString('pl-PL') : '',
        destination ? 'Lista: ' + destination : ''].filter(Boolean).join(' · ');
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
void refreshSports();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    $('connection').textContent = 'Instalacja offline jest niedostępna.';
  });
}
