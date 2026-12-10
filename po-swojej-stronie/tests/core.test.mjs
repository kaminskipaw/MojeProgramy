import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, cp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  addDays, chooseQuote, filterGames, gameDay, gameTime, newProfile,
  reminderPayload, restoreProfile, shortcutURL, validQuotes, warsawDay
} from '../core.js';

const pool = JSON.parse(await readFile(new URL('../data/hasla.json', import.meta.url), 'utf8'));
test('120 unikalnych zdań, bez powtórki w puli i na styku cykli', () => {
  assert.ok(pool.length >= 120 && validQuotes(pool));
  const state = {};
  const pick = () => chooseQuote(state, pool, '2026-12-10', true, () => 0.99999);
  const seen = new Set(Array.from({ length: pool.length }, pick));
  assert.equal(seen.size, pool.length);
  assert.notEqual(pick(), [...seen].at(-1));
});

test('migracja aktywnego profilu, stabilny dzień i zmodyfikowana pula', () => {
  const profiles = [newProfile(), newProfile()];
  const day = '2026-12-10';
  chooseQuote(profiles[0].quote, pool, day, false, () => 0);
  chooseQuote(profiles[1].quote, pool, day, false, () => .5);
  profiles[0].shortlist.items[0].done = true;
  const migrated = restoreProfile(null, JSON.parse(JSON.stringify({ active: 0, profiles })));
  const second = restoreProfile(null, { active: 1, profiles });
  const changed = [...pool.slice(1).reverse(), { id: 'later', text: 'Nowe zdanie.' }];
  assert.equal(chooseQuote(migrated.quote, changed, day), pool[0].text);
  assert.equal(chooseQuote(second.quote, changed, day), pool[60].text);
  assert.equal(migrated.shortlist.items[0].done, true);
  assert.equal(second.shortlist.items[0].done, false);
  assert.equal(chooseQuote(migrated.quote, [...pool, ...changed.slice(-1)], addDays(day, 1), false, () => 0), pool[1].text);
  assert.equal(restoreProfile(migrated, { active: 1, profiles }), migrated);
  assert.deepEqual(second.quote.used, [pool[60].id]);
});

test('mecz NBA przechodzi na następny dzień w Polsce, latem i zimą', () => {
  const match = { league: 'nba', home: 'nba-bulls', away: 'nba-knicks', start: '2026-12-10T23:30:00Z' };
  const unknown = { ...match, start: null, day: '2026-12-11' };
  assert.equal(gameDay(match), '2026-12-11');
  assert.equal(gameTime(match), '00:30');
  assert.equal(gameTime(unknown), 'Godzina do ustalenia');
  assert.equal(warsawDay('2026-07-12T22:30:00Z'), '2026-07-13');
  assert.equal(filterGames([match], { from: '2026-12-10', until: '2026-12-11' }).length, 0);
  assert.deepEqual(filterGames([unknown, match], { from: '2026-12-11', until: '2026-12-12' }), [match, unknown]);
});

test('Skrót dostaje treść, termin z oznaczeniem strefy i wybraną listę', () => {
  const payload = reminderPayload('Torba & buty', '2026-12-10T17:00', 'Treningi 🏀');
  const url = new URL(shortcutURL('Po swojej stronie', payload));
  assert.equal(url.searchParams.get('name'), 'Po swojej stronie');
  assert.deepEqual(JSON.parse(url.searchParams.get('text')), payload);
  assert.equal(payload.list, 'Treningi 🏀');
  assert.match(payload.due, /Z$/);
});

test('import zapisuje sprawdzone dane, a przy awarii zachowuje ostatni udany plik', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'pss-refresh-'));
  try {
    await cp(new URL('../', import.meta.url), temp, { recursive: true });
    const data = join(temp, 'data/nba.json');
    const script = join(temp, 'scripts/refresh-schedule.mjs');
    const preload = join(temp, 'mock.mjs');
    const valid = { league: 'nba', season: '2026/27', games: [{
      id: 'sample', league: 'nba', home: 'nba-bulls', away: 'nba-knicks',
      day: '2026-12-11', start: '2026-12-10T23:30:00Z', status: 'scheduled'
    }] };
    const run = async handler => {
      await writeFile(preload, handler);
      return spawnSync(process.execPath, ['--import', preload, script], {
        env: { ...process.env, PSS_NBA_FEED_URL: 'https://example.test/games.json', PSS_PLK_FEED_URL: '' }
      });
    };
    assert.equal((await run(`globalThis.fetch = async () => Response.json(${JSON.stringify(valid)});`)).status, 0);
    const good = await readFile(data, 'utf8');
    assert.ok(JSON.parse(good).updatedAt);
    for (const mock of [
      'globalThis.fetch = async () => { throw Error("offline"); };',
      'globalThis.fetch = async () => new Response("", {status:503});',
      'globalThis.fetch = async () => Response.json({games: []});'
    ]) {
      assert.equal((await run(mock)).status, 1);
      assert.equal(await readFile(data, 'utf8'), good);
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('SportScore: czas polski, ukończone spotkania, filtr ligi i brak powtórek', async () => {
  const { convertGames, fetchTeamGames, mergeGames, sportSlug } = await import('../sportscore.js');
  const ids = new Map([['wikana-start-sa-lublin', 'plk-22'], ['slask-wroclaw', 'plk-110']]);
  const game = { home_slug:'wikana-start-sa-lublin', away_slug:'slask-wroclaw',
    time:'2026-12-10T23:30:00+00:00', competition_slug:'polska-liga-koszykowk',
    home_score:'100', away_score:95, status:'finished' };
  const games = convertGames([game, { ...game, competition_slug:'friendly' },
    { ...game, time:'2026-12-10T23:30:00' }], 'plk', ids);
  assert.equal(games.length, 1);
  assert.equal(games[0].day, '2026-12-11');
  assert.equal(games[0].status, 'final');
  assert.deepEqual([games[0].homeScore, games[0].awayScore], [100, 95]);
  const earlier = { updatedAt:'2026-12-10T10:00:00Z', games };
  const later = { updatedAt:'2026-12-10T11:00:00Z', games: [{ ...games[0], status:'scheduled' }] };
  assert.deepEqual(mergeGames([later, earlier]), games);
  const team = { league:'plk', id:'plk-22' };
  assert.equal(sportSlug(team), 'wikana-start-sa-lublin');
  const result = await fetchTeamGames(team, ids, async (url, opts) => {
    assert.equal(url.searchParams.get('slug'), 'wikana-start-sa-lublin');
    assert.equal(opts.credentials, 'omit');
    return Response.json({ team:{slug:'wikana-start-sa-lublin'},matches:[game] });
  });
  assert.deepEqual(result.games, games);
  await assert.rejects(() => fetchTeamGames(team, ids, async () =>
    new Response('temporary network failure',{status:503})));
});
