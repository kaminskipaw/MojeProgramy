import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { warsawDay } from '../core.js';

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

async function refresh(league, providedURL) {
  const url = new URL(providedURL);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Wymagany jest adres HTTPS bez danych logowania.');
  const result = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!result.ok) throw Error(`Odpowiedź HTTP ${result.status}.`);
  const data = await result.json();
  const destination = fileURLToPath(new URL(league + '.json', dataDir));
  const existing = JSON.parse(await readFile(destination, 'utf8'));
  if (!data || data.league !== league || data.season !== existing.season || !Array.isArray(data.games) ||
      !data.games.length || !data.games.every(game => validateGame(game, league)) ||
      new Set(data.games.map(game => game.id)).size !== data.games.length) {
    throw Error('Format, sezon lub identyfikatory meczów nie odpowiadają danym aplikacji.');
  }
  const next = {
    ...existing,
    updatedAt: new Date().toISOString(),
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
  if (!url) {
    console.log(`${league}: pominięto, brak skonfigurowanego licencjonowanego źródła.`);
    continue;
  }
  try {
    await refresh(league, url);
    console.log(`${league}: zapisano terminarz.`);
  } catch (error) {
    console.error(`${league}: zachowano poprzednie dane (${error.message}).`);
    process.exitCode = 1;
  }
}
