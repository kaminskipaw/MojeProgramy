import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { addDays, warsawDay } from '../core.js';

const dataDir = new URL('../data/', import.meta.url);
const teams = JSON.parse(await readFile(new URL('teams.json', dataDir), 'utf8'));
const ids = new Map(teams.map(team => [team.id, team.league]));
const statuses = new Set(['scheduled', 'final', 'postponed', 'cancelled']);

function isDay(day) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

function isInstant(date) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/.test(date) &&
    isDay(date.slice(0, 10)) && Number.isFinite(Date.parse(date));
}

function validateGame(game, league) {
  return game && typeof game.id === 'string' && game.id.trim() &&
    game.league === league && game.home !== game.away &&
    ids.get(game.home) === league && ids.get(game.away) === league &&
    statuses.has(game.status) && isDay(game.day) &&
    (game.start === null || (isInstant(game.start) && warsawDay(game.start) === game.day)) &&
    (game.status === 'final'
      ? [game.homeScore, game.awayScore].every(score => Number.isInteger(score) && score >= 0)
      : game.homeScore === undefined && game.awayScore === undefined);
}

const nbaClubs = {
  ATL: 'hawks', BOS: 'celtics', BKN: 'nets', CHA: 'hornets', CHI: 'bulls', CLE: 'cavaliers',
  DAL: 'mavericks', DEN: 'nuggets', DET: 'pistons', GSW: 'warriors', HOU: 'rockets',
  IND: 'pacers', LAC: 'clippers', LAL: 'lakers', MEM: 'grizzlies', MIA: 'heat',
  MIL: 'bucks', MIN: 'timberwolves', NOP: 'pelicans', NYK: 'knicks', OKC: 'thunder',
  ORL: 'magic', PHI: 'sixers', PHX: 'suns', POR: 'blazers', SAC: 'kings',
  SAS: 'spurs', TOR: 'raptors', UTA: 'jazz', WAS: 'wizards'
};

function nbaGame(game) {
  const start = isInstant(game.datetime) ? game.datetime : null;
  const status = game.postponed ? 'postponed' :
    /^final(?:$|[ /])/i.test(game.status) ? 'final' : 'scheduled';
  const home = nbaClubs[game.home_team?.abbreviation];
  const away = nbaClubs[game.visitor_team?.abbreviation];
  return {
    id: Number.isSafeInteger(game.id) ? 'bdl-' + game.id : null, league: 'nba',
    day: start ? warsawDay(start) : game.date, start, status,
    home: home ? 'nba-' + home : null, away: away ? 'nba-' + away : null,
    ...(status === 'final' ? { homeScore: game.home_team_score, awayScore: game.visitor_team_score } : {})
  };
}

async function getJSON(url, headers) {
  const result = await fetch(url, { headers, signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!result.ok) throw Error(`Odpowiedź HTTP ${result.status}.`);
  return result.json();
}

async function nbaData(key, season) {
  const today = warsawDay();
  const url = new URL('https://api.balldontlie.io/v1/games');
  url.search = new URLSearchParams({
    start_date: addDays(today, -7), end_date: addDays(today, 7), per_page: '100',
    'seasons[]': season.split('/')[0]
  });
  const result = [];
  for (let page = 0; page < 10; page++) {
    const body = await getJSON(url, { Authorization: key });
    if (!Array.isArray(body?.data) || body.meta == null || typeof body.meta !== 'object') throw Error('Nieoczekiwany format BALLDONTLIE.');
    result.push(...body.data.map(nbaGame));
    if (body.meta.next_cursor == null) return { league: 'nba', season, games: result };
    if (!Number.isSafeInteger(body.meta.next_cursor)) throw Error('Nieprawidłowy kursor BALLDONTLIE.');
    url.searchParams.set('cursor', body.meta.next_cursor);
  }
  throw Error('Przekroczono limit stron BALLDONTLIE.');
}

async function feedData(providedURL) {
  const url = new URL(providedURL);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Wymagany jest adres HTTPS bez danych logowania.');
  return getJSON(url);
}

async function refresh(league, providedURL, nbaKey) {
  const destination = fileURLToPath(new URL(league + '.json', dataDir));
  const existing = JSON.parse(await readFile(destination, 'utf8'));
  const data = nbaKey ? await nbaData(nbaKey, existing.season) : await feedData(providedURL);
  if (!data || data.league !== league || data.season !== existing.season || !Array.isArray(data.games) ||
      (!nbaKey && !data.games.length) || !data.games.every(game => validateGame(game, league)) ||
      new Set(data.games.map(game => game.id)).size !== data.games.length) {
    throw Error('Format, sezon lub identyfikatory meczów nie odpowiadają danym aplikacji.');
  }
  const next = {
    ...existing,
    updatedAt: new Date().toISOString(),
    provider: nbaKey ? 'BALLDONTLIE' : null,
    providerURL: nbaKey ? 'https://nba.balldontlie.io/' : null,
    games: data.games.map(({ id, league, home, away, day, start, status, homeScore, awayScore }) =>
      ({ id, league, home, away, day, start, status, homeScore, awayScore }))
  };
  const temp = destination + '.' + process.pid + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' });
    await rename(temp, destination);
  } finally {
    await rm(temp, { force: true });
  }
}

for (const league of ['nba', 'plk']) {
  const url = process.env[`PSS_${league.toUpperCase()}_FEED_URL`];
  const nbaKey = league === 'nba' && process.env.PSS_NBA_API_KEY?.trim();
  if (!url && !nbaKey) {
    console.log(`${league}: pominięto, brak skonfigurowanego licencjonowanego źródła.`);
    continue;
  }
  try {
    await refresh(league, url, nbaKey);
    console.log(`${league}: zapisano terminarz.`);
  } catch (error) {
    console.error(`${league}: zachowano poprzednie dane (${error.message}).`);
    process.exitCode = 1;
  }
}
