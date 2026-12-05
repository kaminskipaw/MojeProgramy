'use strict';

const OperatorMath = (() => {
  function decimal(raw) {
    const value = String(raw).trim();
    if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) return null;
    const number = Number(value.replace(',', '.'));
    return Number.isFinite(number) ? number : null;
  }

  function excavation(dimensions, knownVolume, swell) {
    const bank = dimensions ? dimensions.reduce((product, side) => product * side, 1) : knownVolume;
    return { bank, loose: bank * (1 + swell / 100) };
  }

  function trips(loose, bed, payload, density) {
    const checked = payload !== null && density !== null;
    const allowed = checked ? Math.min(bed, payload / density) : bed;
    const ratio = loose / allowed;
    const nearest = Math.round(ratio);
    // Correct only the numerical noise around a whole load.
    const count = nearest > 0 && Math.abs(ratio - nearest) <= Number.EPSILON * ratio * 2
      ? nearest : Math.ceil(ratio);
    return { allowed, count, checked };
  }

  function pile(input, degrees, fromDiameter) {
    const slope = Math.tan(degrees * Math.PI / 180);
    const radius = fromDiameter ? input / 2 : Math.cbrt(3 * input / (Math.PI * slope));
    const height = radius * slope;
    const area = Math.PI * radius ** 2;
    return { height, diameter: 2 * radius, area, volume: fromDiameter ? area * height / 3 : input };
  }

  function lineMinimum(kv) {
    if (!Number.isFinite(kv) || kv <= 0) return null;
    if (kv <= 1) return 3;
    if (kv <= 15) return 5;
    if (kv <= 30) return 10;
    if (kv <= 110) return 15;
    return 30;
  }

  function wedgeCheck(limit, position) {
    if (limit === null) return { state: 'missing', minimum: null };
    // Compare decimal measurements at their original precision at the legal threshold.
    const parts = [limit, 0.6, position ?? 0].map(value =>
      value.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 17 }).split('.'));
    const places = Math.max(...parts.map(([, fraction]) => fraction?.length ?? 0));
    const [edge, margin, machine] = parts.map(([whole, fraction = '']) =>
      BigInt(whole + fraction.padEnd(places, '0')));
    const required = edge + margin;
    const digits = required.toString().padStart(places + 1, '0');
    const minimum = Number(digits.slice(0, -places) + '.' + digits.slice(-places));
    if (position === null) return { state: 'missing', minimum };
    return { state: machine < required ? 'short' : 'recorded', minimum };
  }

  function lineCheck(voltage, position, distance, detector) {
    const minimum = lineMinimum(voltage);
    const issues = [];
    if (minimum === null) issues.push('Potwierdź napięcie znamionowe linii.');
    if (!position) issues.push('Potwierdź położenie względem linii.');
    if (position === 'yes') issues.push('Bezpośrednio pod linią: zgłoś położenie kierownikowi. Przy linii wysokiego napięcia warunki pracy maszyn uzgodnij z użytkownikiem linii.');
    if (distance === null) issues.push('Potwierdź najmniejszy odstęp poziomy z uwzględnieniem zasięgu maszyny.');
    if (distance !== null && minimum !== null && distance < minimum) issues.push('Za mały odstęp. Zgłoś wynik kierownikowi i potwierdź zmianę stanowiska lub zakresu ruchu.');
    if (!detector || detector === 'no' || (detector === 'na' && (position === 'yes' || (distance !== null && minimum !== null && distance < minimum)))) {
      issues.push('Potwierdź wymagane wyposażenie w sygnalizator napięcia przy ryzyku zbliżenia.');
    }
    return { minimum, issues };
  }

  function cableCheck({ route, limit, distance, method, confirmed }) {
    const issues = [];
    if (!route) issues.push('Potwierdź przebieg kabla.');
    if (limit === null || !method || !confirmed) issues.push('Potwierdź ustaloną odległość i sposób pracy z kierownikiem budowy.');
    if (distance === null) issues.push('Potwierdź zmierzoną odległość.');
    if (limit !== null && distance !== null && distance < limit) issues.push('Odstęp poniżej ustalonej odległości. Zgłoś pomiar kierownikowi.');
    return issues;
  }

  return { decimal, excavation, trips, pile, lineMinimum, wedgeCheck, lineCheck, cableCheck };
})();

if (typeof module !== 'undefined') module.exports = OperatorMath;
