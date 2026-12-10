export const zone = 'Europe/Warsaw';
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'
});
const clock = new Intl.DateTimeFormat('pl-PL', {
  timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
export const warsawDay = (date = new Date()) => dateFormat.format(new Date(date));
export function addDays(day, amount) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
export function localDateLabel(day) {
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: zone, weekday: 'long', day: 'numeric', month: 'long'
  }).format(new Date(day + 'T12:00:00Z'));
}

export function validQuotes(pool) {
  return Array.isArray(pool) && pool.length > 0 &&
    pool.every(item => typeof item?.id === 'string' && item.id.trim() &&
      typeof item.text === 'string' && item.text.trim()) &&
    new Set(pool.map(item => item.id)).size === pool.length &&
    new Set(pool.map(item => item.text.trim())).size === pool.length;
}

export function chooseQuote(state, pool, day, another = false, random = Math.random) {
  if (state.current?.day === day && !another) return state.current.text;
  if (!pool.length) return 'Pula zdań jest teraz niedostępna.';
  const used = new Set(state.used ?? []);
  let remaining = pool.filter(item => !used.has(item.id));
  if (!remaining.length) {
    used.clear();
    remaining = pool.length === 1 ? pool : pool.filter(item =>
      item.id !== state.current?.id && item.text !== state.current?.text);
    if (!remaining.length) remaining = pool.filter(item => item.id !== state.current?.id);
  }
  const picked = remaining[Math.floor(random() * remaining.length)];
  used.add(picked.id);
  state.used = [...used];
  state.current = { ...picked, day };
  return picked.text;
}

export function newList(id, title, items = []) {
  return { id, title, items, reminder: { title: '', due: '', target: '' } };
}

export function newProfile() {
  const items = ['Buty', 'Strój', 'Bidon'].map((text, id) => ({ id: String(id), text, done: false }));
  return {
    name: 'Mój profil', hideQuotes: false, hideStep: false, favorites: [], quote: {},
    lists: [newList('trening', 'Torba na trening', items)],
    shortcut: '', filters: { period: 'today', league: 'all', favorites: false }
  };
}

export function restoreProfile(current, legacy) {
  if (Array.isArray(current?.lists) && current?.quote && current?.filters && Array.isArray(current.favorites)) return current;
  const previous = current ?? legacy?.profiles?.[legacy.active] ?? legacy?.profiles?.[0];
  const profile = { ...newProfile(), ...previous };
  if (previous?.shortlist) {
    const { title, items } = previous.shortlist;
    const list = newList('trening', title, items);
    list.reminder.target = previous.reminderList ?? '';
    profile.lists = [list];
  }
  delete profile.shortlist;
  delete profile.reminderList;
  return profile;
}

export const gameDay = game => game.start ? warsawDay(game.start) : game.day;
export const gameTime = game => game.start ? clock.format(new Date(game.start)) : 'Godzina do ustalenia';

export function filterGames(games, { from, until, league = 'all', favorites = [], onlyFavorites = false, team }) {
  return games.filter(game => {
    const day = gameDay(game);
    const clubs = [game.home, game.away];
    return (!from || day >= from) && (!until || day < until) &&
      (league === 'all' || game.league === league) &&
      (!team || clubs.includes(team)) && (!onlyFavorites || clubs.some(id => favorites.includes(id)));
  }).sort((a, b) => gameDay(a).localeCompare(gameDay(b)) ||
    (a.start ? Date.parse(a.start) : Infinity) - (b.start ? Date.parse(b.start) : Infinity));
}

export function upcomingGames(games, now = new Date()) {
  return games.filter(game => (!game.status || game.status === 'scheduled') &&
    (game.start ? Date.parse(game.start) >= +now : game.day >= warsawDay(now)));
}

export function reminderPayload(title, localDue, list) {
  const parsed = new Date(localDue);
  if (!title.trim() || !localDue || !Number.isFinite(+parsed)) return null;
  return { title: title.trim(), due: parsed.toISOString(), list: list.trim() };
}

export function shortcutURL(name, payload) {
  const query = new URLSearchParams({ name, input: 'text', text: JSON.stringify(payload) });
  return 'shortcuts://run-shortcut?' + query.toString().replaceAll('+', '%20');
}
