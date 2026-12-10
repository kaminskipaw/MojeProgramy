import { warsawDay } from './core.js';

const competition = { nba: 'national-basketball-association', plk: 'polska-liga-koszykowk' };
const polish = {
  'plk-121': 'asseco-arka-gdynia', 'plk-33': 'anwil-wloclawek', 'plk-101': 'siden-torun',
  'plk-11257': 'dziki-warszawa', 'plk-4162': 'artego-bydgoszcz', 'plk-8607': 'energa-czarni-slupsk',
  'plk-112': 'especially-in-sopot', 'plk-2310': 'gtk-gliwice', 'plk-11296': 'victoria-gornik-walbrzych',
  'plk-943': 'wilki-morskie-szczecin', 'plk-11': 'sk-legia-warszawa', 'plk-1490': 'dabrowa-gornicza',
  'plk-22': 'wikana-start-sa-lublin', 'plk-11309': 'stal-ostrow-wielkopolski',
  'plk-110': 'slask-wroclaw', 'plk-769': 'stelmet-enea-bc-zielona-gora'
};
const states = { upcoming: 'scheduled', finished: 'final', postponed: 'postponed',
  canceled: 'cancelled', cancelled: 'cancelled' };
const points = value => /^\d{1,3}$/.test(String(value)) ? Number(value) : null;
export const refreshMs = 15 * 60_000;
export const reportSource = 'https://sportscore.com/';
export const sportSlug = team => team.league === 'plk' ? polish[team.id] :
  team.league === 'nba' ? (team.id === 'nba-clippers' ? 'los-angeles-clippers' :
    team.name.toLowerCase().replace(/ +/g, '-')) : undefined;

export function convertGames(rows, league, ids, expectedSlug) {
  return rows.flatMap(row => {
    const home = ids.get(row?.home_slug);
    const away = ids.get(row?.away_slug);
    const status = Object.hasOwn(states, row?.status) ? states[row.status] : null;
    const time = typeof row?.time === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(row.time)
      ? Date.parse(row.time) : NaN;
    if (row?.competition_slug !== competition[league] || !home || !away || home === away ||
        !status || !Number.isFinite(time) || (expectedSlug && expectedSlug !== row.home_slug &&
        expectedSlug !== row.away_slug)) return [];
    const start = new Date(time).toISOString();
    const game = { id: [league, home, away, start].join(':'), home, away, league,
      start, day: warsawDay(start), status };
    if (status === 'final') {
      const homeScore = points(row.home_score);
      const awayScore = points(row.away_score);
      if (homeScore !== null && awayScore !== null) Object.assign(game, { homeScore, awayScore });
    }
    return [game];
  });
}

export async function fetchTeamGames(team, ids, request = fetch) {
  const slug = sportSlug(team);
  if (!slug) throw Error('Brak mapowania drużyny');
  const url = new URL('/api/widget/team/', reportSource);
  url.search = new URLSearchParams({ sport: 'basketball', slug, limit: '10' });
  const result = await request(url, { credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(8000) });
  if (!result.ok) throw Error('Brak odpowiedzi dostawcy');
  const json = await result.json();
  if (json?.team?.slug !== slug || !Array.isArray(json?.matches) || !json.matches.length)
    throw Error('Pusta lub niepoprawna odpowiedź');
  const games = convertGames(json.matches, team.league, ids, slug);
  if (!games.length) throw Error('Brak pasujących meczów');
  return { games, fetchedAt: Date.now(), updatedAt: Number.isFinite(Date.parse(json.updated))
    ? new Date(json.updated).toISOString() : new Date().toISOString() };
}

export function mergeGames(bundles) {
  const unique = new Map();
  for (const bundle of [...bundles].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
    for (const game of bundle.games) {
      const previous = unique.get(game.id);
      if (previous?.status === 'final' && game.status === 'scheduled') continue;
      unique.set(game.id, game);
    }
  }
  return [...unique.values()];
}
