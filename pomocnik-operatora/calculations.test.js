'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const math = require('./calculations.js');

test('zapis dziesiętny z przecinkiem i kropką oraz odrzucanie niepoprawnych danych', () => {
  for (const value of ['0,6', '0.6', ',6', ' .6 ']) assert.equal(math.decimal(value), 0.6);
  for (const value of ['', '1,2.3', '2 m', 'Infinity', '0x10', '1e3']) assert.equal(math.decimal(value), null);
});

test('wykop prostokątny, kubatura ręczna i kursy według paki', () => {
  const values = math.excavation([20, 0.6, 1], null, 25);
  assert.deepEqual(values, { bank: 12, loose: 15 });
  assert.deepEqual(math.excavation(null, 12, 25), values);
  assert.deepEqual(math.trips(values.loose, 5, null, null), { allowed: 5, count: 3, checked: false });
  assert.deepEqual(math.trips(values.loose, 5, 6, null), { allowed: 5, count: 3, checked: false });
  assert.equal(math.trips(15.001, 5, null, null).count, 4);
  assert.equal(math.trips(0.14, 0.01, null, null).count, 14);
});

test('liczy według mniejszego z limitów paki i ładowności', () => {
  assert.deepEqual(math.trips(15, 5, 6, 2), { allowed: 3, count: 5, checked: true });
  assert.deepEqual(math.trips(15, 5, 22, 2), { allowed: 5, count: 3, checked: true });
  assert.equal(math.trips(10, 5, 5, 3).count, 6);
});

test('hałda 15 m³ przy 35° i powrót z pełnej średnicy', () => {
  const cone = math.pile(15, 35, false);
  assert.equal(cone.height.toFixed(2), '1.92');
  assert.equal(cone.diameter.toFixed(2), '5.47');
  assert.equal(cone.area.toFixed(2), '23.50');
  const reverse = math.pile(cone.diameter, 35, true);
  assert.ok(Math.abs(reverse.volume - 15) < 1e-12);
  assert.equal(reverse.height, cone.height);
});

test('domknięte górne granice przedziałów § 55', () => {
  for (const [kv, meters] of [[0.4, 3], [1, 3], [1.01, 5], [15, 5], [15.01, 10], [30, 10], [30.01, 15], [110, 15], [110.01, 30]]) {
    assert.equal(math.lineMinimum(kv), meters);
  }
  for (const value of [null, 0, -1, Infinity]) assert.equal(math.lineMinimum(value), null);
});

test('brak danych i odstęp klina; próg liczony od granicy klina', () => {
  assert.equal(math.wedgeCheck(null, null).state, 'missing');
  assert.deepEqual(math.wedgeCheck(2, null), { state: 'missing', minimum: 2.6 });
  assert.equal(math.wedgeCheck(2, 0.6).state, 'short');
  assert.equal(math.wedgeCheck(2, 2.599).state, 'short');
  assert.equal(math.wedgeCheck(2, 2.6).state, 'recorded');
  assert.equal(math.wedgeCheck(0.54, 1.14).state, 'recorded');
  assert.equal(math.wedgeCheck(0.06, 0.6599999999999999).state, 'short');
});

test('linia bez danych, za mały odstęp, praca pod linią i brak sygnalizatora', () => {
  assert.equal(math.lineCheck(null, '', null, '').issues.length, 4);
  assert.match(math.lineCheck(110, 'no', 14.99, 'yes').issues[0], /Za mały odstęp/);
  assert.match(math.lineCheck(110, 'yes', 40, 'yes').issues[0], /użytkownikiem linii/);
  assert.match(math.lineCheck(110, 'no', 15, 'no').issues[0], /sygnalizator/);
  assert.deepEqual(math.lineCheck(110, 'no', 15, 'yes').issues, []);
});

test('kabel wymaga danych z ustaleń lokalnych i porównania z pomiarem', () => {
  assert.equal(math.cableCheck({ route: '', limit: null, distance: null, method: '', confirmed: false }).length, 3);
  const local = { route: 'projekt', limit: 1.2, distance: 1.2, method: 'ręcznie', confirmed: true };
  assert.deepEqual(math.cableCheck(local), []);
  assert.match(math.cableCheck({ ...local, distance: 1.1 })[0], /poniżej/);
});
