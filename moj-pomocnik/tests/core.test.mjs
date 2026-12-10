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
test('365 wpisów, 5 cytatów, różne tematy i bez powtórek w cyklu', async () => {
  assert.equal(pool.length, 365);
  assert.equal(pool.filter(item => item.source).length, 5);
  assert.ok(validQuotes(pool));
  assert.equal(validQuotes([...pool.slice(1), pool[1]]), false);
  assert.equal(validQuotes([{ ...pool[0], explanation: '' }, ...pool.slice(1)]), false);
  const starter = JSON.parse(await readFile(new URL('../data/hasla-start.json', import.meta.url), 'utf8'));
  assert.ok(validQuotes(starter));
  const state = {};
  const pick = () => chooseQuote(state, pool, '2026-12-10', true, () => 0.99999);
  const seen = new Set();
  let topic;
  for (const _ of pool) {
    const text = pick();
    assert.ok(!seen.has(text));
    seen.add(text);
    assert.notEqual(state.current.topic, topic);
    topic = state.current.topic;
  }
  assert.notEqual(pick(), [...seen].at(-1));
});

test('migracja aktywnego profilu, stabilny dzień i zmodyfikowana pula', () => {
  const profiles = [newProfile(), newProfile()];
  const day = '2026-12-10';
  chooseQuote(profiles[0].quote, pool, day, false, () => 0);
  chooseQuote(profiles[1].quote, pool, day, false, () => .5);
  profiles[0].lists[0].items[0].done = true;
  const migrated = restoreProfile(null, JSON.parse(JSON.stringify({ active: 0, profiles })));
  const second = restoreProfile(null, { active: 1, profiles });
  const previous = second.quote.current;
  const changed = [...pool.slice(1).reverse(),
    { id: 'later', text: 'Nowe zdanie.', topic: 'nowy', explanation: 'Przykład.' }];
  assert.equal(chooseQuote(migrated.quote, changed, day), pool[0].text);
  assert.equal(chooseQuote(second.quote, changed, day), previous.text);
  assert.equal(migrated.lists[0].items[0].done, true);
  assert.equal(second.lists[0].items[0].done, false);
  assert.equal(chooseQuote(migrated.quote, [...pool, ...changed.slice(-1)], addDays(day, 1), false, () => 0), pool[1].text);
  assert.equal(restoreProfile(migrated, { active: 1, profiles }), migrated);
  assert.deepEqual(second.quote.used, [previous.id]);
  const exhausted = { used: pool.map(item => item.id), current: migrated.quote.current };
  assert.equal(chooseQuote(exhausted, [...pool, changed.at(-1)], day, true), 'Nowe zdanie.');
  const { lists, ...older } = migrated;
  const legacyList = restoreProfile({ ...older, shortlist: lists[0], reminderList: 'Treningi' });
  assert.equal(legacyList.lists[0].reminder.target, 'Treningi');
  assert.equal(legacyList.lists[0].items[0].done, true);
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
    const run = async (handler, extra = {}) => {
      await writeFile(preload, handler);
      return spawnSync(process.execPath, ['--import', preload, script], {
        env: { ...process.env, PSS_NBA_FEED_URL: 'https://example.test/games.json', PSS_PLK_FEED_URL: '', PSS_NBA_API_KEY: '', ...extra }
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
    const providerGame = { id: 445, datetime: '2026-12-10T23:30:00Z', date: '2026-12-10',
      status: 'Final', postponed: false, home_team: { abbreviation: 'CHI' },
      visitor_team: { abbreviation: 'NYK' }, home_team_score: 97, visitor_team_score: 90 };
    const mockProvider = `globalThis.fetch = async (url, opts) => {
      if (url.hostname !== 'api.balldontlie.io' || opts.headers.Authorization !== 'simulated-key') throw Error('Bad config');
      return Response.json({data: [${JSON.stringify(providerGame)}], meta: {per_page: 100}});
    };`;
    assert.equal((await run(mockProvider, { PSS_NBA_API_KEY: 'simulated-key' })).status, 0);
    const provider = JSON.parse(await readFile(data, 'utf8'));
    assert.equal(provider.provider, 'BALLDONTLIE');
    assert.equal(provider.games[0].day, '2026-12-11');
    assert.equal(provider.games[0].status, 'final');
    assert.equal(provider.games[0].homeScore, 97);

  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
