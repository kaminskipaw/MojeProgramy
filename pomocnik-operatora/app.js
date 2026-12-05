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

const rangeReferences = {
  sand: { min: 32, max: 35, description: 'Piasek, próbki o frakcjach 0,15–0,42 mm, 1,2–2,4 mm i 2,4–4,7 mm, usypywane na sucho w powietrzu.' },
  gravel: { min: 24, max: 32, description: 'Żwir obtoczony, próbki o frakcjach 4,7–38 mm, usypywane na sucho w powietrzu.' }
};
const ranges = new Map();

function updateRange() {
  const reference = rangeReferences[field('pile-material')];
  show('range', Boolean(reference));
  set('reference', reference
    ? `${reference.description} Zakres wyników badań: ${reference.min}–${reference.max}°.`
    : 'Wpisz własny kąt dla tego materiału.');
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

  if (!rangeReferences[field('pile-material')]) {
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

function loadRange() {
  const material = field('pile-material');
  const reference = rangeReferences[material];
  if (reference) {
    const range = ranges.get(material) ?? [reference.min, reference.max];
    byId('range-min').value = range[0];
    byId('range-max').value = range[1];
  }
  updateRange();
}

function updateWedge() {
  const training = choice('wedge-mode') === 'training';
  show('wedge-work', !training);
  show('wedge-training', training);
  if (training) {
    const wet = field('training-water') === 'wet';
    const layers = field('training-layers') === 'many';
    const load = field('training-load') === 'loaded';
    show('training-water-mark', wet);
    show('training-layer-mark', layers);
    show('training-load-mark', load);
    const notes = [
      field('training-soil') === 'sand'
        ? 'Piasek: zachowanie zależy m.in. od tarcia ziaren i zagęszczenia.'
        : 'Glina: spójność może chwilowo utrzymać ścianę. Spękania i rozmiękanie mogą osłabić grunt.',
      wet ? 'Sączenie i nawodnienie mogą osłabić grunt lub wypłukiwać ziarna.' :
        'Brak widocznej wody to założenie ćwiczenia. Po opadach warunki mogą się zmienić.',
      layers ? 'Słabsza warstwa lub styk warstw może zmienić przebieg powierzchni odłamu.' :
        'Jednorodny profil upraszcza schemat. Porównaj go z profilem warstwowym.',
      load ? 'Sprzęt i urobek zwiększają obciążenie przy krawędzi i mogą pogorszyć stateczność.' :
        'W tym scenariuszu przy krawędzi nie doliczono obciążenia sprzętem ani urobkiem.'
    ];
    byId('training-notes').replaceChildren(...notes.map(text => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }));
    return;
  }
  const limit = number('wedge-limit', 0, Infinity, true);
  const position = number('wedge-position', 0, Infinity, true);
  const { minimum, state } = OperatorMath.wedgeCheck(limit, position);
  const required = minimum === null ? 'Minimum to 0,6 m poza granicą klina.' :
    `Minimum od krawędzi: ${precise.format(minimum)} m (granica klina + 0,6 m).`;
  const message = state === 'missing' ? [
    limit === null ? 'Potwierdź i wpisz odległość do granicy klina.' : '',
    position === null ? 'Zmierz i wpisz odległość do stanowiska.' : ''
  ].filter(Boolean).join(' ') : state === 'short' ?
    'Za mały odstęp. Zgłoś pomiar i potwierdź ustawienie stanowiska.' :
    'Wprowadzony pomiar osiąga minimum liczbowe § 158. Omów stanowisko i strefę niebezpieczną na odprawie.';
  status('wedge-status', `${message} ${required}`, state !== 'recorded');
}

function updateLine() {
  const result = OperatorMath.lineCheck(number('voltage'), field('under-line'),
    number('line-distance', 0, Infinity, true), field('detector'));
  set('line-svg-distance', result.minimum === null ? 'Odstęp' : `Min. ${result.minimum} m`);
  const minimum = result.minimum === null ? '' : `Minimum § 55 ust. 1: ${result.minimum} m. `;
  status('line-status', minimum + (result.issues.join(' ') ||
    'Wprowadzony pomiar osiąga minimum liczbowe. Omów warunki pracy z kierownikiem.'), result.issues.length > 0);
}

const cableFields = ['cable-route', 'cable-limit', 'cable-distance', 'cable-method', 'cable-confirmed'];
const cableKey = 'pomocnik-operatora.kabel.v1';

function updateCable() {
  const issues = OperatorMath.cableCheck({
    route: field('cable-route').trim(),
    limit: number('cable-limit', 0, Infinity, true),
    distance: number('cable-distance', 0, Infinity, true),
    method: field('cable-method').trim(),
    confirmed: byId('cable-confirmed').checked
  });
  status('cable-status', issues.join(' ') ||
    'Zapisano dane do odprawy. Porównaj pomiar i zapisany sposób pracy z ustaleniami kierownika.', issues.length > 0);
  show('clear-cable', cableFields.some(id => id === 'cable-confirmed' ? byId(id).checked : field(id).trim()));
}

function storeCable() {
  const saved = Object.fromEntries(cableFields.map(id => [id, id === 'cable-confirmed' ? byId(id).checked : field(id)]));
  try {
    if (Object.values(saved).some(Boolean)) localStorage.setItem(cableKey, JSON.stringify(saved));
    else localStorage.removeItem(cableKey);
    set('cable-storage', 'Notatka zapisuje się w tej przeglądarce.');
  } catch {
    set('cable-storage', 'Brak dostępu do zapisu. Dane są widoczne do zamknięcia strony.');
  }
}

function restoreCable() {
  try {
    const saved = JSON.parse(localStorage.getItem(cableKey));
    if (!saved) return;
    cableFields.forEach(id => {
      if (id === 'cable-confirmed') byId(id).checked = saved[id] === true;
      else if (typeof saved[id] === 'string') byId(id).value = saved[id];
    });
  } catch {
    set('cable-storage', 'Lokalny zapis jest niedostępny.');
  }
}

window.addEventListener('hashchange', () => route(true));
byId('clear-cable').addEventListener('click', () => {
  cableFields.forEach(id => {
    if (id === 'cable-confirmed') byId(id).checked = false;
    else byId(id).value = '';
  });
  storeCable();
  updateCable();
  byId('cable-route').focus();
});
byId('transfer').addEventListener('click', () => {
  if (looseVolume === null) return;
  byId('pile-volume').value = looseVolume.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 17 });
  byId('pile-material').value = field('dig-material');
  document.querySelector('input[name="pile-mode"][value="volume"]').checked = true;
  set('pile-transfer', `Przeniesiono ${display(looseVolume)} m³ luźnego urobku z wykopu.`);
  show('pile-transfer', true);
  loadRange();
  updatePile();
  location.hash = 'halda';
});

document.addEventListener('input', ({ target }) => {
  const page = target.closest('.page')?.id;
  if (page === 'wykop') updateDig();
  if (page === 'halda') {
    if (target.id === 'pile-material') loadRange();
    if (['pile-mode', 'pile-volume'].includes(target.name || target.id)) show('pile-transfer', false);
    if (['range-min', 'range-max'].includes(target.id)) {
      ranges.set(field('pile-material'), [field('range-min'), field('range-max')]);
    }
    updatePile();
  }
  if (page === 'bhp') {
    if (cableFields.includes(target.id)) {
      if (['cable-route', 'cable-limit', 'cable-method'].includes(target.id)) byId('cable-confirmed').checked = false;
      storeCable();
      updateCable();
    } else if (target.id.startsWith('wedge-') || target.id.startsWith('training-') || target.name === 'wedge-mode') {
      updateWedge();
    } else {
      updateLine();
    }
  }
});

restoreCable();
route();
loadRange();
updateDig();
updatePile();
updateWedge();
updateLine();
updateCable();

if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => set('offline', 'Gotowa do pracy offline'))
    .catch(() => set('offline', 'Tryb offline niedostępny'));
}
