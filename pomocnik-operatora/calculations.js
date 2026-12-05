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

  const trainingRatios = { sand: 1.5, low: 1.25, rock: 1, clay: 0.5 };

  function trainingWedge({ depth, soil, water }) {
    const ratio = Object.hasOwn(trainingRatios, soil) ? trainingRatios[soil] : null;
    const applicable = ratio !== null && water === 'dry';
    const reach = applicable && depth > 0 ? depth * ratio : null;
    if (!Number.isFinite(reach) || reach <= 0) return { ratio, applicable, reach: null, distance: null };
    return { ratio, applicable, reach, distance: reach + 0.6 };
  }

  function slopedVolume({ length, width, depth, run, swell }) {
    // At height z each side of the floor grows by 2 × run × z / depth.
    const bank = depth * (length * width + run * (length + width) + 4 * run ** 2 / 3);
    const slopeAngle = Math.atan2(depth, run) * 180 / Math.PI;
    const loose = swell ? swell.map(percent => excavation(null, bank, percent).loose) : null;
    return {
      bank: Number.isFinite(bank) && bank > 0 ? bank : null,
      slopeAngle,
      loose: loose?.every(Number.isFinite) && bank > 0 ? loose : null
    };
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

  return { decimal, excavation, trips, pile, lineMinimum, trainingWedge, slopedVolume, lineCheck };
})();

if (typeof module !== 'undefined') module.exports = OperatorMath;
