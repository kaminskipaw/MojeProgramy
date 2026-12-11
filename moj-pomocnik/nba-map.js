const divisions = {
  atlantic: { name: 'Atlantic', conference: 'east' },
  central: { name: 'Central', conference: 'east' },
  southeast: { name: 'Southeast', conference: 'east' },
  northwest: { name: 'Northwest', conference: 'west' },
  pacific: { name: 'Pacific', conference: 'west' },
  southwest: { name: 'Southwest', conference: 'west' }
};
const conferences = { all: 'Wszystkie', east: 'Wschód', west: 'Zachód' };
const zoomLevels = [1, 1.5, 2.25, 3.25, 4.5, 6];
const mapWidth = 900;
const mapHeight = 520;
const view = { conference: 'all', division: null, level: 0, selected: null, left: 0, top: 0 };

function groupPins(entries, width) {
  const scale = width / mapWidth;
  // Overlapping 44 px hit targets become one pin with a list of the teams at that spot.
  const groups = entries.map(team => ({
    x: team.x * scale, y: team.y * scale, teams: [team]
  }));
  for (let index = 0; index < groups.length; index++) {
    const group = groups[index];
    const otherIndex = groups.findIndex((other, next) => next > index &&
      Math.hypot(group.x - other.x, group.y - other.y) < 46);
    if (otherIndex < 0) continue;
    const [other] = groups.splice(otherIndex, 1);
    const total = group.teams.length + other.teams.length;
    group.x = (group.x * group.teams.length + other.x * other.teams.length) / total;
    group.y = (group.y * group.teams.length + other.y * other.teams.length) / total;
    group.teams.push(...other.teams);
    // Merging two centers can bring the new center closer to another group.
    index = -1;
  }
  return groups;
}

export function mountNbaMap(root, data, clubs, escape, external) {
  const entries = data.teams.flatMap(point => {
    const club = clubs.get(point.id);
    return club?.league === 'nba' && Object.hasOwn(divisions, point.division) &&
      Number.isFinite(point.x) && Number.isFinite(point.y) ? [{ ...point, club }] : [];
  });
  const byId = new Map(entries.map(point => [point.id, point]));
  const filter = () => entries.filter(item =>
    (view.conference === 'all' || divisions[item.division].conference === view.conference) &&
    (!view.division || item.division === view.division));
  const conferenceButtons = Object.entries(conferences).map(([id, name]) =>
    `<button class="button subtle" type="button" data-map-conference="${id}">${name}</button>`).join('');

  root.innerHTML = `
    <div class="nba-map-filters">
      <div class="row map-controls" role="group" aria-label="Konferencja">${conferenceButtons}</div>
      <div class="row map-controls" id="nba-map-divisions" role="group" aria-label="Dywizja" hidden></div>
    </div>
    <section class="panel nba-map-panel" aria-label="Interaktywna mapa NBA">
      <div class="nba-map-toolbar">
        <p>Wybierz punkt lub klub z listy.</p>
        <div class="row" role="group" aria-label="Powiększenie mapy">
          <button class="button subtle map-zoom" type="button" data-map-zoom="-1" aria-label="Pomniejsz mapę">−</button>
          <button class="button subtle map-zoom" type="button" data-map-zoom="1" aria-label="Przybliż mapę">+</button>
        </div>
      </div>
      <div class="nba-map-window" tabindex="0" role="region" aria-label="Mapa NBA do przewijania">
        <div class="nba-map-plot">
          <img src="./icons/nba-map.svg" alt="Kontynentalne USA i południowa Kanada" width="900" height="520" draggable="false">
          <div class="nba-map-markers"></div>
        </div>
      </div>
      <ul class="bare nba-map-legend" aria-label="Kolory dywizji NBA"></ul>
    </section>
    <section class="panel nba-map-selection" aria-live="polite" aria-label="Wybór z mapy" hidden></section>
    <section class="panel nba-map-list">
      <h2 tabindex="-1">Drużyny na mapie</h2>
      <ul class="bare nba-map-teams"></ul>
    </section>
    <p class="nba-map-sources">${external(data.source, 'Dywizje: NBA, sezon ' + data.season)}
      · ${external('https://www.naturalearthdata.com/about/terms-of-use/', 'Mapa: Natural Earth (domena publiczna)')}</p>`;

  const windowEl = root.querySelector('.nba-map-window');
  const plot = root.querySelector('.nba-map-plot');
  const markers = root.querySelector('.nba-map-markers');
  const detail = root.querySelector('.nba-map-selection');
  const divisionsEl = root.querySelector('#nba-map-divisions');
  const listEl = root.querySelector('.nba-map-teams');
  let active = [];
  let groups = [];
  let pickedGroup = [];

  const dot = division => `<span class="division-dot division-${division}" aria-hidden="true"></span>`;
  const teamButton = item => `<li><button type="button" class="button subtle map-team-button"
    data-map-team="${escape(item.id)}" aria-pressed="${view.selected === item.id}">
    ${dot(item.division)} ${escape(item.club.name)}</button></li>`;

  function drawDetail() {
    const team = byId.get(view.selected);
    detail.hidden = !team && !pickedGroup.length;
    if (team) {
      const division = divisions[team.division];
      detail.innerHTML = `<h2>${escape(team.club.name)}</h2>
        <p>${escape(team.club.city)} · ${conferences[division.conference]} · ${dot(team.division)} ${division.name}</p>
        <a class="button" href="#druzyny/${encodeURIComponent(team.id)}/mapa-nba">Zobacz drużynę</a>`;
    } else if (pickedGroup.length) {
      detail.innerHTML = `<h2>Drużyny blisko siebie</h2><ul class="bare nba-map-teams">${pickedGroup.map(teamButton).join('')}</ul>`;
    } else {
      detail.replaceChildren();
    }
  }

  function drawMarkers() {
    if (!root.isConnected) return;
    const width = plot.clientWidth;
    const height = width * mapHeight / mapWidth;
    groups = groupPins(active, width);
    markers.innerHTML = groups.map((group, index) => {
      const chosen = group.teams.some(team => team.id === view.selected);
      const x = Math.max(22, Math.min(width - 22, group.x));
      const y = Math.max(22, Math.min(height - 22, group.y));
      const label = group.teams.map(team => team.club.name).join(', ');
      const hues = [...new Set(group.teams.map(team => team.division))];
      const sectors = hues.map((division, part) =>
        `var(--division-${division}) ${part * 100 / hues.length}% ${(part + 1) * 100 / hues.length}%`).join(', ');
      return `<button type="button" class="map-pin" data-map-pin="${index}" style="left:${x}px;top:${y}px"
        aria-label="${escape(label)}" aria-pressed="${chosen}">${group.teams.length === 1 ?
          dot(group.teams[0].division) : `<span class="map-cluster" style="--map-cluster-colors:conic-gradient(${sectors})"><span>${group.teams.length}</span></span>`}</button>`;
    }).join('');
  }

  function applyFilters() {
    active = filter();
    if (!active.some(item => item.id === view.selected)) view.selected = null;
    pickedGroup = [];
    root.querySelectorAll('[data-map-conference]').forEach(button =>
      button.setAttribute('aria-pressed', button.dataset.mapConference === view.conference));
    const visibleDivisions = Object.entries(divisions).filter(([, division]) =>
      view.conference === 'all' || division.conference === view.conference);
    divisionsEl.hidden = view.conference === 'all';
    divisionsEl.innerHTML = divisionsEl.hidden ? '' : [
      `<button class="button subtle" type="button" data-map-division="" aria-pressed="${!view.division}">Wszystkie dywizje</button>`,
      ...visibleDivisions.map(([id, division]) => `<button class="button subtle" type="button"
        data-map-division="${id}" aria-pressed="${view.division === id}">${dot(id)} ${division.name}</button>`)
    ].join('');
    root.querySelector('.nba-map-legend').innerHTML = visibleDivisions.filter(([id]) => !view.division || view.division === id)
      .map(([id, division]) => `<li>${dot(id)} ${division.name}</li>`).join('');
    root.querySelector('.nba-map-list h2').textContent = `Drużyny na mapie (${active.length})`;
    listEl.innerHTML = active.map(teamButton).join('');
    drawMarkers();
    drawDetail();
  }

  function setZoom(level, preserveCenter = true) {
    const before = plot.getBoundingClientRect();
    const x = (windowEl.scrollLeft + windowEl.clientWidth / 2) / before.width;
    const y = (windowEl.scrollTop + windowEl.clientHeight / 2) / before.height;
    view.level = Math.max(0, Math.min(zoomLevels.length - 1, level));
    plot.style.width = `${zoomLevels[view.level] * 100}%`;
    root.querySelector('[data-map-zoom="-1"]').disabled = view.level === 0;
    root.querySelector('[data-map-zoom="1"]').disabled = view.level === zoomLevels.length - 1;
    if (preserveCenter) {
      windowEl.scrollLeft = x * plot.clientWidth - windowEl.clientWidth / 2;
      windowEl.scrollTop = y * plot.clientHeight - windowEl.clientHeight / 2;
    } else {
      windowEl.scrollLeft = view.left;
      windowEl.scrollTop = view.top;
    }
    drawMarkers();
  }

  function selectTeam(id, focusDetail = false) {
    view.selected = id;
    pickedGroup = [];
    root.querySelectorAll('[data-map-team]').forEach(button =>
      button.setAttribute('aria-pressed', button.dataset.mapTeam === id));
    markers.querySelectorAll('[data-map-pin]').forEach(button =>
      button.setAttribute('aria-pressed', groups[Number(button.dataset.mapPin)].teams.some(team => team.id === id)));
    drawDetail();
    if (focusDetail) detail.querySelector('a').focus({ preventScroll: true });
    detail.scrollIntoView({ block: 'nearest' });
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { mapConference, mapDivision, mapZoom, mapPin, mapTeam } = button.dataset;
    if (mapConference !== undefined) {
      view.conference = mapConference;
      view.division = null;
      applyFilters();
    } else if (mapDivision !== undefined) {
      view.division = mapDivision || null;
      applyFilters();
      [...divisionsEl.querySelectorAll('button')].find(item => item.dataset.mapDivision === mapDivision)?.focus();
    } else if (mapZoom !== undefined) {
      setZoom(view.level + Number(mapZoom));
    } else if (mapPin !== undefined) {
      const group = groups[Number(mapPin)].teams;
      if (group.length === 1) {
        selectTeam(group[0].id);
      } else {
        view.selected = null;
        pickedGroup = group;
        listEl.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        markers.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        drawDetail();
        detail.querySelector('button').focus({ preventScroll: true });
        detail.scrollIntoView({ block: 'nearest' });
      }
    } else if (mapTeam !== undefined) {
      selectTeam(mapTeam, detail.contains(button));
    }
  });
  windowEl.addEventListener('scroll', () => {
    view.left = windowEl.scrollLeft;
    view.top = windowEl.scrollTop;
  }, { passive: true });

  applyFilters();
  setZoom(view.level, false);
  const resizeObserver = new ResizeObserver(drawMarkers);
  resizeObserver.observe(windowEl);
  return () => resizeObserver.disconnect();
}
