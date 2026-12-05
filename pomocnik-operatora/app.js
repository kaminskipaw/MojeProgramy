'use strict';

const byId = id => document.getElementById(id);
const choice = name => document.querySelector(`input[name="${name}"]:checked`).value;
const format = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat('pl-PL', { maximumSignificantDigits: 15 });
const display = value => {
  if (!Number.isFinite(value)) return '–';
  return value !== 0 && Math.abs(value) < 0.01 ? precise.format(value) : format.format(value);
};
const field = id => byId(id).value;
const set = (id, value) => {
  const element = byId(id);
  if (element.textContent !== value) element.textContent = value;
};
const show = (id, visible) => byId(id).toggleAttribute('hidden', !visible);
const status = (id, text, warning = false) => {
  set(id, text);
  byId(id).classList.toggle('warning', warning);
  show(id, Boolean(text));
};

function number(id, min = 0, max = Infinity, inclusive = false) {
  const element = byId(id);
  const text = element.value.trim();
  const value = OperatorMath.decimal(text);
  const valid = value !== null && (inclusive ? value >= min : value > min) && value < max;
  if (text && !valid) element.setAttribute('aria-invalid', 'true');
  else element.removeAttribute('aria-invalid');
  return valid ? value : null;
}

function route(focus = false) {
  const id = ['wykop', 'halda', 'bhp'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'wykop';
  document.querySelectorAll('.page').forEach(section => {
    section.hidden = section.id !== id;
  });
  document.querySelectorAll('.tabs a').forEach(link => {
    if (link.hash === '#' + id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (focus) byId(id).querySelector('h2').focus();
}

let looseVolume = null;

const swellReferences = {
  sand: { range: [5, 15], example: 'Piasek suchy bez spoiwa' },
  gravel: { range: [15, 25], example: 'Żwir bez spoiwa lub małospoisty' },
  aggregate: { range: [20, 30], example: 'Rumosz skalny zwietrzelinowy z otoczakami do 40 mm' },
  clay: { range: [25, 35], example: 'Glina małowilgotna, zwarta' },
  marl: { range: [30, 45], example: 'Margiel miękki lub średnio twardy, słabo spękany' }
};

function updateDigSwell(applySuggestion = false) {
  const material = field('dig-material');
  const reference = swellReferences[material];
  if (reference) {
    const [min, max] = reference.range;
    const midpoint = (min + max) / 2;
    if (applySuggestion) byId('swell').value = String(midpoint);
    const aggregateNote = material === 'aggregate' ? ' Zakres dotyczy tego materiału przy przejściu ze stanu naturalnego do luźnego.' : '';
    set('swell-help', `Przykład: ${reference.example}. Zakres ${min}–${max}%, podpowiedź ${midpoint}%. Możesz zmienić wartość.${aggregateNote}`);
  } else {
    if (applySuggestion) byId('swell').value = '';
    set('swell-help', applySuggestion
      ? 'Wpisz spulchnienie dla swojego gruntu.'
      : 'Początkowe 25% to przykład. Wpisz wartość dla swojego gruntu.');
  }
  show('swell-source', Boolean(reference));
}

function updateDig() {
  const manual = choice('dig-mode') === 'volume';
  show('dimensions', !manual);
  show('manual-volume', manual);
  const dimensions = manual ? null : ['length', 'width', 'depth'].map(id => number(id));
  const known = manual ? number('known') : null;
  const swell = number('swell', 0, Infinity, true);
  const geometryValid = manual ? known !== null : dimensions.every(value => value !== null);
  const bank = geometryValid ? OperatorMath.excavation(dimensions, known, 0).bank : null;
  const loose = bank > 0 && swell !== null ? OperatorMath.excavation(null, bank, swell).loose : null;
  looseVolume = Number.isFinite(loose) && loose > 0 ? loose : null;
  set('bank-result', display(bank > 0 ? bank : null));
  set('loose-result', display(looseVolume));
  const materials = byId('dig-material');
  set('dig-assumption', swell === null ? 'Spulchnienie wymaga uzupełnienia.' :
    `Materiał: ${materials.selectedOptions[0].text}. Założenie: +${precise.format(swell)}% objętości. Wartość szacunkowa.`);
  const error = !geometryValid ? 'Wpisz dodatnie wymiary lub dodatnią kubaturę w gruncie.' :
    swell === null ? 'Wpisz spulchnienie jako liczbę od 0% wzwyż.' :
      looseVolume === null ? 'Wynik wykracza poza zakres obliczeń.' : '';
  status('dig-error', error, true);
  byId('transfer').disabled = looseVolume === null;

  const bed = number('bed');
  const payload = number('payload');
  const density = number('density');
  const invalidOptional = (field('payload').trim() && payload === null) || (field('density').trim() && density === null);
  const result = looseVolume !== null && bed !== null && !invalidOptional
    ? OperatorMath.trips(looseVolume, bed, payload, density) : null;
  const validCount = result && Number.isSafeInteger(result.count) && result.count > 0;
  set('trip-count', validCount ? display(result.count) : '–');
  let note = 'Uzupełnij dane wykopu i pojemność paki.';
  if (invalidOptional) note = 'Podana ładowność i gęstość muszą być dodatnimi liczbami.';
  else if (result && !validCount) note = 'Liczba kursów wykracza poza zakres obliczeń.';
  else if (validCount) note = result.checked
    ? `Limit na kurs: ok. ${display(result.allowed)} m³. Uwzględniono pojemność paki i ładowność.`
    : 'tylko wg objętości, nie sprawdzono ładowności';
  set('trip-note', note);
}

const usbrAngleSource = 'https://www.usbr.gov/tsc/techreferences/hydraulics_lab/pubs/HYD/HYD-299.pdf#page=19';
const angleReferences = {
  sand: {
    angle: 34, range: [32, 35],
    description: 'Suchy piasek, próbki 0,15–4,7 mm usypywane w powietrzu.',
    source: usbrAngleSource, sourceName: 'USBR, HYD-299'
  },
  gravel: {
    angle: 28, range: [24, 32],
    description: 'Suchy żwir obtoczony, próbki 4,7–38 mm. Podpowiedź 28° to środek zakresu pomiarów.',
    source: usbrAngleSource, sourceName: 'USBR, HYD-299'
  },
  aggregate: {
    angle: 30.4, range: [26.4, 33.1],
    description: 'Przykładowe kruszywa o nieciągłym uziarnieniu z badania FHWA. Podpowiedź to wynik próbki nr 6. Zakres obejmuje średnie dla badanych próbek.',
    source: 'https://www.fhwa.dot.gov/publications/research/infrastructure/structures/bridge/15034/003.cfm',
    sourceName: 'FHWA-HRT-15-034, tabela 8'
  },
  clay: {
    angle: 35.54,
    description: 'Czerwona gleba gliniasta w doświadczeniu, wilgotność 12,5 ± 1%. Podpowiedź dotyczy tej próbki.',
    source: 'https://www.sciencedirect.com/science/article/pii/S0022489823000873',
    sourceName: 'Journal of Terramechanics, badanie czerwonej gleby gliniastej'
  }
};
const ranges = new Map();

function updateRange() {
  const reference = angleReferences[field('pile-material')];
  const range = reference?.range;
  show('range', Boolean(range));
  show('angle-source-wrap', Boolean(reference));
  set('angle-reference', reference
    ? `Podpowiedź: ${display(reference.angle)}° dla warunków z badania. Możesz wpisać własny kąt.`
    : 'Wpisz własny kąt usypu dla tego materiału.');
  set('reference', reference
    ? reference.description + (range ? ` Zakres wyników: ${range.map(display).join('–')}°.` : '')
    : 'Brak wartości domyślnej dla ogólnej kategorii gruntu.');
  if (reference) {
    byId('angle-source').href = reference.source;
    set('angle-source', reference.sourceName);
  }
}

function updatePile() {
  const reverse = choice('pile-mode') === 'diameter';
  show('pile-volume-field', !reverse);
  show('pile-diameter-field', reverse);
  const input = number(reverse ? 'pile-diameter' : 'pile-volume');
  const angle = number('angle', 0, 90);
  const result = input !== null && angle !== null ? OperatorMath.pile(input, angle, reverse) : null;
  const valid = result && Object.values(result).every(value => Number.isFinite(value) && value > 0);
  set('pile-height', display(valid ? result.height : null));
  set('pile-width', display(valid ? result.diameter : null));
  set('pile-area', display(valid ? result.area : null));
  set('pile-result', display(valid ? result.volume : null));
  status('pile-error', valid ? '' : result ? 'Wynik wykracza poza zakres obliczeń.' :
    'Wpisz dodatnią objętość lub szerokość oraz kąt większy od 0° i mniejszy od 90°.', true);

  const top = valid ? Math.tan(angle * Math.PI / 180) : 0.7;
  const radius = Math.min(148, 143 / top);
  const left = 200 - radius;
  const right = 200 + radius;
  const peak = 174 - radius * top;
  byId('cone').setAttribute('d', `M${left} 174L200 ${peak} ${right} 174Z`);
  byId('cone-height').setAttribute('d', `M200 ${peak}V174`);
  byId('cone-height-label').setAttribute('x', 207);
  byId('cone-height-label').setAttribute('y', Math.min(159, (peak + 174) / 2));
  byId('cone-angle-label').setAttribute('x', Math.max(12, left - 12));
  byId('cone-angle-label').setAttribute('y', 165);
  byId('cone-width').setAttribute('d', `M${left} 191H${right}M${left} 186v10M${right} 186v10`);
  set('cone-width-label', valid ? `Średnica ${display(result.diameter)} m` : 'Średnica');
  byId('pile-diagram').setAttribute('aria-label', valid ?
    `Przekrój hałdy. Wysokość ${display(result.height)} m, średnica ${display(result.diameter)} m, kąt ${precise.format(angle)}° od poziomu.` :
    'Schemat przekroju hałdy bez danych obliczeniowych.');

  if (!angleReferences[field('pile-material')]?.range) {
    set('range-note', '');
    return;
  }
  const min = number('range-min', 0, 90);
  const max = number('range-max', 0, 90);
  const validRange = min !== null && max !== null && min <= max;
  set('range-note', !validRange ? 'Podaj uporządkowany zakres między 0° a 90°.' :
    angle === null ? '' : angle >= min && angle <= max
      ? 'Wpisany kąt mieści się w Twoim zakresie porównawczym.'
      : 'Wpisany kąt jest poza Twoim zakresem porównawczym.');
}

function loadRange(applyAngle = false) {
  const material = field('pile-material');
  const reference = angleReferences[material];
  if (applyAngle) byId('angle').value = reference ? display(reference.angle) : '';
  if (reference?.range) {
    const range = ranges.get(material) ?? reference.range;
    byId('range-min').value = range[0];
    byId('range-max').value = range[1];
  }
  updateRange();
}

function updateWedge() {
  const depth = number('training-depth');
  const length = number('training-length');
  const width = number('training-width');
  const soil = field('training-soil');
  const water = field('training-water');
  const result = OperatorMath.trainingWedge({ depth, soil, water });
  const errors = [];
  if (depth === null) errors.push('Podaj dodatnią głębokość wykopu.');
  if ((field('training-length').trim() && length === null) || (field('training-width').trim() && width === null)) {
    errors.push('Długość i szerokość, jeśli wpisane, muszą być dodatnie.');
  }
  if (result.ratio === null) errors.push('Wybierz rodzaj gruntu opisany w tabeli ćwiczenia.');
  if (water !== 'dry') errors.push('Nawodnienie lub sączenie wykracza poza model.');
  if (errors.length === 0 && result.distance === null) errors.push('Głębokość wykracza poza zakres obliczeń.');
  const valid = errors.length === 0;

  set('training-type', result.ratio === null ? 'Brak pozycji porównawczej w tabeli WIT.' :
    `${{ sand: 'Piasek suchy bez spoiwa', low: 'Grunt mało spoisty w przykładzie WIT', rock: 'Skały spękane w przykładzie WIT', clay: 'Glina małowilgotna, zwarta' }[soil]}. Proporcja w ćwiczeniu WIT h:a = 1:${display(result.ratio)}.`);
  updateWedgeDiagram({ depth, length, width, soil, water, result, valid });
  status('training-result', valid
    ? `Wynik ćwiczenia od krawędzi: ${display(result.distance)} m. Zasięg modelowy: ${display(result.reach)} m (głębokość × ${display(result.ratio)}). Dodano 0,6 m poza zasięgiem. Do wykorzystania wyłącznie w ćwiczeniu.`
    : `Brak wyniku ćwiczenia. ${errors.join(' ')}`, true);
}

function updateWedgeDiagram({ depth, length, width, soil, water, result, valid }) {
  const plan = choice('training-view') === 'plan';
  show('training-cross', !plan);
  show('training-plan', plan);

  const edge = 94;
  const ground = 68;
  const height = depth === null ? 88 : Math.min(110, Math.max(34, 49 * depth));
  const bottom = ground + height;
  const wet = water === 'wet';
  byId('training-ground').setAttribute('d', `M${edge} ${ground}H342V${bottom}H${edge}Z`);
  byId('training-wall').setAttribute('d', `M18 ${bottom}H${edge}V${ground}H342`);
  byId('training-depth-dim').setAttribute('d', `M63 ${ground}V${bottom}m-5 0h10M58 ${ground}h10`);
  byId('training-depth-label').setAttribute('y', ground + height / 2 + 5);
  show('training-water-mark', wet);
  byId('training-water-wave').setAttribute('d', `M110 ${ground + height * 0.62}q14 -9 28 0t28 0 28 0 28 0 28 0 28 0 28 0 28 0`);
  show('training-wedge-mark', valid);
  if (valid) {
    const boundary = edge + height * result.ratio;
    const point = boundary + Math.max(14, Math.min(56, height / depth * 0.6));
    byId('training-wedge-area').setAttribute('d', `M${edge} ${bottom}V${ground}H${boundary}Z`);
    byId('training-wedge-dim').setAttribute('d', `M${edge} 37H${point}M${edge} 31v12M${boundary} 31V${ground}M${point} 31V${ground}`);
    byId('training-reach-label').setAttribute('x', (edge + boundary) / 2);
    byId('training-margin-label').setAttribute('x', Math.max(boundary + 20, (boundary + point) / 2));
    byId('training-position-mark').setAttribute('cx', point);
  }

  const completePlan = length !== null && width !== null;
  const showSlopes = completePlan && valid;
  const run = showSlopes ? result.reach : 0;
  const size = completePlan ? Math.max(length, width, run) : 1;
  const floorWidth = completePlan ? length / size : 176;
  const floorHeight = completePlan ? width / size : 75;
  const inset = run / size;
  const scale = completePlan ? Math.min(202 / (floorWidth + 2 * inset), 146 / (floorHeight + 2 * inset)) : 1;
  const frameWidth = Math.max(5, floorWidth * scale);
  const frameHeight = Math.max(5, floorHeight * scale);
  const slopeWidth = inset * scale;
  const left = 120 - frameWidth / 2;
  const top = 93 - frameHeight / 2;
  const right = left + frameWidth;
  const planBottom = top + frameHeight;
  const floor = byId('training-plan-floor');
  floor.setAttribute('x', left);
  floor.setAttribute('y', top);
  floor.setAttribute('width', frameWidth);
  floor.setAttribute('height', frameHeight);
  show('training-plan-slopes', showSlopes);
  show('training-plan-run', showSlopes);
  if (showSlopes) {
    const outerLeft = left - slopeWidth;
    const outerTop = top - slopeWidth;
    const outerRight = right + slopeWidth;
    const outerBottom = planBottom + slopeWidth;
    const opening = byId('training-plan-opening');
    opening.setAttribute('x', outerLeft);
    opening.setAttribute('y', outerTop);
    opening.setAttribute('width', outerRight - outerLeft);
    opening.setAttribute('height', outerBottom - outerTop);
    byId('training-plan-corners').setAttribute('d',
      `M${outerLeft} ${outerTop}L${left} ${top}M${outerRight} ${outerTop}L${right} ${top}` +
      `M${outerRight} ${outerBottom}L${right} ${planBottom}M${outerLeft} ${outerBottom}L${left} ${planBottom}`);
  }

  const meters = value => value === null ? '–' : `${display(value)} m`;
  set('diagram-depth', meters(depth));
  set('diagram-reach', meters(valid ? result.reach : null));
  set('diagram-distance', meters(valid ? result.distance : null));
  set('diagram-length', meters(showSlopes ? length + 2 * run : null));
  set('diagram-width', meters(showSlopes ? width + 2 * run : null));
  set('diagram-slope-run', meters(showSlopes ? run : null));
  updatePlanVolume({ length, width, depth, run, soil, showSlopes });
  set('training-plan-note', showSlopes
    ? 'Jasny prostokąt to dno. Ciemny pas pokazuje cztery skarpy modelowe. Wymiary u góry uwzględniają wysięg skarpy po obu stronach. Rzut szkoleniowy.'
    : !completePlan ? 'Wpisz długość i szerokość dna. Do rysowania skarp podaj też głębokość.'
      : wet ? 'Rzut dna. Przy nawodnieniu lub sączeniu model nie rysuje skarp.'
        : 'Rzut dna. Uzupełnij poprawną głębokość, aby zobaczyć skarpy modelowe.');
  const material = byId('training-soil').selectedOptions[0].text;
  set('training-visual-note', `${material} · ${wet ? 'nawodnienie lub sączenie — bez linii klina' : 'sucho'}${!plan && valid ? ' · kropka oznacza punkt modelowy w ćwiczeniu' : ''}.`);
}

function updatePlanVolume({ length, width, depth, run, soil, showSlopes }) {
  const rock = soil === 'rock';
  show('training-rock-field', rock);
  const material = rock ? field('training-rock-swell') : soil === 'low' ? 'gravel' : soil;
  const reference = swellReferences[material];
  const volume = showSlopes ? OperatorMath.slopedVolume({ length, width, depth, run, swell: reference?.range }) : null;
  set('diagram-bank-volume', volume?.bank ? `${display(volume.bank)} m³` : '–');
  set('diagram-loose-volume', volume?.loose ? `${volume.loose.map(display).join('–')} m³` : '–');
  const angle = volume?.bank ? ` Kąt skarpy od poziomu: ${display(volume.slopeAngle)}°.` : '';
  set('diagram-swell', (reference
    ? `${reference.example} · spulchnienie ${reference.range.join('–')}%.`
    : 'Spulchnienie skały zależy od jej rodzaju. Kategoria III według WIT opisuje tu model skarpy.') + angle);
}

function updateLine() {
  const result = OperatorMath.lineCheck(number('voltage'), field('under-line'),
    number('line-distance', 0, Infinity, true), field('detector'));
  set('line-svg-distance', result.minimum === null ? 'Odstęp' : `Min. ${result.minimum} m`);
  const minimum = result.minimum === null ? '' : `Minimum § 55 ust. 1: ${result.minimum} m. `;
  status('line-status', minimum + (result.issues.join(' ') ||
    'Wprowadzony pomiar osiąga minimum liczbowe. Omów warunki pracy z kierownikiem.'), result.issues.length > 0);
}

window.addEventListener('hashchange', () => route(true));
byId('transfer').addEventListener('click', () => {
  if (looseVolume === null) return;
  byId('pile-volume').value = looseVolume.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 17 });
  const materialChanged = field('pile-material') !== field('dig-material');
  byId('pile-material').value = field('dig-material');
  document.querySelector('input[name="pile-mode"][value="volume"]').checked = true;
  set('pile-transfer', `Przeniesiono ${display(looseVolume)} m³ luźnego urobku z wykopu.`);
  show('pile-transfer', true);
  loadRange(materialChanged);
  updatePile();
  location.hash = 'halda';
});

document.addEventListener('input', ({ target }) => {
  const page = target.closest('.page')?.id;
  if (page === 'wykop') {
    if (target.id === 'dig-material') updateDigSwell(true);
    updateDig();
  }
  if (page === 'halda') {
    if (target.id === 'pile-material') loadRange(true);
    if (['pile-mode', 'pile-volume'].includes(target.name || target.id)) show('pile-transfer', false);
    if (['range-min', 'range-max'].includes(target.id)) {
      ranges.set(field('pile-material'), [field('range-min'), field('range-max')]);
    }
    updatePile();
  }
  if (page === 'bhp') {
    if (target.id.startsWith('training-')) {
      updateWedge();
    } else {
      updateLine();
    }
  }
});

route();
loadRange();
updateDigSwell();
updateDig();
updatePile();
updateWedge();
updateLine();

if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => set('offline', 'Gotowa do pracy offline'))
    .catch(() => set('offline', 'Tryb offline niedostępny'));
}
