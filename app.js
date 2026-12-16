(async function () {
  const TILES = 'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png?key=cb1_29jn_1_8d2900ea2e749aa56f2aff9c';
  const ATTR = 'Maps © Carto, Data © OpenStreetMap contributors';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
  const nf = (n) => n.toLocaleString();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"' }[c]));
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };

  const [geomData, dateData, flightData] = await Promise.all([
    fetch('data/counties_geom.json').then((r) => r.json()),
    fetch('data/counties_dates.json').then((r) => r.json()),
    fetch('data/flights.json').then((r) => r.json()),
  ]);

  $('updated').textContent = `Updated ${dateData.updated}`;

  // ---- Tab switching ----
  let countyMap = null, flightMap = null;
  function switchTab(name) {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
    if (name === 'counties' && countyMap) setTimeout(() => { countyMap.invalidateSize(); drawCountyStates(); }, 50);
    if (name === 'flights' && flightMap) setTimeout(() => { flightMap.invalidateSize(); renderFlights(); }, 50);
  }
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.jump)));

  // ---- Counties core ----
  const LEVELS = dateData.levels;
  const C_MAP = dateData.counties;
  const BOUNDS = geomData.bounds;
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const now = new Date();
  const STEPS = [{ ym: dateData.baselineYear * 100 + 12, label: `${dateData.baselineYear} or earlier` }];
  for (let y = dateData.baselineYear + 1; y <= now.getFullYear(); y++) {
    for (let m = 1; m <= 12; m++) {
      if (y === now.getFullYear() && m > now.getMonth() + 1) break;
      STEPS.push({ ym: y * 100 + m, label: `${MONTHS[m - 1]} ${y}` });
    }
  }
  const cLevel = (rec, ym) => {
    for (let i = 0; i < LEVELS.length; i++) {
      const d = rec[LEVELS[i].key];
      if (d != null && d <= ym) return i;
    }
    return -1;
  };

  let cIdx = STEPS.length - 1, cTimer = null, cMetric = 'c';
  countyMap = L.map('county-map', { preferCanvas: true, minZoom: 4, maxBounds: [[20, -170], [55, -57]] }).setView([39.5, -96], 4);
  L.tileLayer(TILES, { attribution: ATTR }).addTo(countyMap);

  const countyLayer = L.geoJSON(geomData.geo, {
    style: (f) => {
      const rec = C_MAP[f.properties.id];
      const lv = rec ? cLevel(rec, STEPS[cIdx].ym) : -1;
      return lv < 0 ? { fillOpacity: 0, opacity: 0, weight: 0 } : { fillColor: LEVELS[lv].color, fillOpacity: 0.8, color: '#5b6475', weight: 0.5 };
    },
    onEachFeature: (f, layer) => {
      const rec = C_MAP[f.properties.id];
      if (!rec) return;
      layer.bindTooltip(() => {
        const lv = cLevel(rec, STEPS[cIdx].ym);
        if (lv < 0) return '';
        return `<div class="tip-title">${esc(rec.n)}, ${esc(rec.st)}</div>` +
               `<div><b>Status:</b> ${LEVELS[lv].label}</div>` +
               `<div><b>Population:</b> ${nf(rec.p)}</div>`;
      }, { sticky: true });
    }
  }).addTo(countyLayer ? countyMap : countyMap);

  $('c-slider').max = STEPS.length - 1;
  $('c-slider').value = cIdx;
  $('c-legend').innerHTML = LEVELS.map((L, i) => `<div class="lg-row"><i style="background:${L.color}"></i><span>${L.label}</span><em id="clg-${i}">0</em></div>`).join('');

  const allCounties = Object.values(C_MAP);
  const totalPop = allCounties.reduce((a, r) => a + r.p, 0);

  function updateCounties(i) {
    cIdx = i;
    const ym = STEPS[i].ym;
    countyLayer.setStyle((f) => {
      const rec = C_MAP[f.properties.id];
      const lv = rec ? cLevel(rec, ym) : -1;
      return lv < 0 ? { fillOpacity: 0, opacity: 0, weight: 0 } : { fillColor: LEVELS[lv].color, fillOpacity: 0.8, color: '#5b6475', weight: 0.5 };
    });
    const counts = LEVELS.map(() => 0);
    let vis = 0, pop = 0;
    allCounties.forEach((r) => {
      const lv = cLevel(r, ym);
      if (lv >= 0) { counts[lv]++; vis++; pop += r.p; }
    });
    $('c-yr').textContent = STEPS[i].label;
    $('c-slider').value = i;
    $('c-count').textContent = `${nf(vis)} of ${nf(allCounties.length)} counties (${(vis / allCounties.length * 100).toFixed(1)}%)`;
    $('c-pop').textContent = `${(pop / totalPop * 100).toFixed(1)}% of U.S. population`;
    counts.forEach((c, k) => { $(`clg-${k}`).textContent = nf(c); });
    drawCountyStates();
  }

  function drawCountyStates() {
    const svg = $('ch-c-states'); clear(svg);
    const ym = STEPS[cIdx].ym, bySt = {};
    allCounties.forEach((r) => {
      const s = bySt[r.st] || (bySt[r.st] = { tot: 0, vis: 0, lv: LEVELS.map(() => 0) });
      const w = cMetric === 'c' ? 1 : r.p;
      s.tot += w;
      const lv = cLevel(r, ym);
      if (lv >= 0) { s.vis += w; s.lv[lv] += w; }
    });
    const rows = Object.keys(bySt).map((st) => ({ st, pct: bySt[st].vis / bySt[st].tot * 100, ...bySt[st] }))
      .sort((a, b) => b.pct - a.pct || (a.st < b.st ? -1 : 1));
    const W = svg.parentNode.clientWidth || 900, rowH = 22, m = { l: 140, r: 50, t: 10, b: 10 }, iw = W - m.l - m.r;
    svg.setAttribute('width', W); svg.setAttribute('height', m.t + m.b + rows.length * rowH);
    rows.forEach((r, i) => {
      const y = m.t + i * rowH;
      el('text', { x: m.l - 8, y: y + 15, 'text-anchor': 'end' }, svg).textContent = r.st;
      let x = m.l;
      r.lv.forEach((v, k) => {
        const w = (v / r.tot) * iw;
        if (w > 0) { el('rect', { x, y: y + 4, width: w, height: 14, fill: LEVELS[k].color }, svg); x += w; }
      });
      el('text', { x: x + 6, y: y + 15 }, svg).textContent = `${r.pct.toFixed(1)}%`;
      const hit = el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent', style: 'cursor:pointer' }, svg);
      hit.addEventListener('click', () => {
        if (BOUNDS[r.st]) countyMap.fitBounds(BOUNDS[r.st], { padding: [20, 20] });
        $('county-map').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  $('c-slider').addEventListener('input', (e) => { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '▶'; updateCounties(+e.target.value); });
  $('c-play').addEventListener('click', () => {
    if (cTimer) { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '▶'; return; }
    if (cIdx >= STEPS.length - 1) updateCounties(0);
    $('c-play').innerHTML = '❚❚';
    cTimer = setInterval(() => { if (cIdx >= STEPS.length - 1) { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '▶'; return; } updateCounties(cIdx + 1); }, 90);
  });
  document.querySelectorAll('#c-metric button').forEach((b) => b.addEventListener('click', () => {
    cMetric = b.dataset.m;
    document.querySelectorAll('#c-metric button').forEach((x) => x.classList.toggle('on', x === b));
    $('c-states-title').textContent = cMetric === 'c' ? 'Share of counties reached, by state' : 'Share of population reached, by state';
    drawCountyStates();
  }));
  updateCounties(cIdx);

  // ---- Flights core ----
  const F = flightData.flights, ARCS = flightData.arcs, AP = flightData.airports, AC = flightData.airlineColors;
  const yearsAll = [...new Set(F.map((f) => f[0]))].sort((a, b) => a - b);
  const yMin = yearsAll[0], yMax = yearsAll[yearsAll.length - 1];
  const fState = { y1: yMin, y2: yMax, air: '', apt: '' };
  let fMode = 'airline', fTopShown = 10, rtMode = 'airport', rtShown = 15;

  flightMap = L.map('flight-map', { preferCanvas: true, minZoom: 3 }).setView([39.5, -96], 4);
  L.tileLayer(TILES, { attribution: ATTR }).addTo(flightMap);
  const routeLayer = L.layerGroup().addTo(flightMap);
  const airportLayer = L.layerGroup().addTo(flightMap);

  const yOpts = [];
  for (let y = yMin; y <= yMax; y++) yOpts.push(`<option value="${y}">${y}</option>`);
  $('flt-y1').innerHTML = yOpts.join(''); $('flt-y1').value = yMin;
  $('flt-y2').innerHTML = yOpts.join(''); $('flt-y2').value = yMax;
  $('flt-air').innerHTML = '<option value="">All airlines</option>' + Object.keys(AC).sort().map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
  $('flt-apt').innerHTML = '<option value="">All airports</option>' + Object.keys(AP).sort().map((c) => `<option value="${esc(c)}">${esc(c)} — ${esc(AP[c].c)}</option>`).join('');

  const filteredFlights = () => F.filter((f) =>
    f[0] >= fState.y1 && f[0] <= fState.y2 && (!fState.air || f[1] === fState.air) && (!fState.apt || f[2] === fState.apt || f[3] === fState.apt)
  );

  function renderFlights() {
    const FL = filteredFlights();
    const miles = FL.reduce((a, f) => a + (ARCS[`${f[6]}|${f[7]}`]?.m || 0), 0);
    $('flt-summary').textContent = `${nf(FL.length)} of ${nf(F.length)} flights · ${nf(miles)} mi`;
    $('flt-reset').style.display = (fState.y1 !== yMin || fState.y2 !== yMax || fState.air || fState.apt) ? 'inline-block' : 'none';

    routeLayer.clearLayers(); airportLayer.clearLayers();
    const routes = {}, visits = {};
    FL.forEach((f) => {
      const k = `${f[6]}|${f[7]}`;
      const r = routes[k] || (routes[k] = { a1: f[6], a2: f[7], n: 0, code: f[8] });
      r.n++; r.code = f[8];
      visits[f[2]] = (visits[f[2]] || 0) + 1; visits[f[3]] = (visits[f[3]] || 0) + 1;
    });
    Object.values(routes).sort((a, b) => a.n - b.n).forEach((r) => {
      const arc = ARCS[`${r.a1}|${r.a2}`]; if (!arc) return;
      const w = Math.min(5.5, 1.8 + 0.5 * Math.log2(r.n));
      L.geoJSON({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: arc.s } },
        { style: { color: flightData.codeColors[r.code] || flightData.defaultColor, weight: w, opacity: 0.8 } })
        .bindTooltip(`<b>${r.a1} – ${r.a2}</b><br>${nf(arc.m)} mi · ${r.n} flights`, { sticky: true })
        .addTo(routeLayer);
    });
    Object.entries(visits).forEach(([code, n]) => {
      const a = AP[code]; if (!a) return;
      L.circleMarker([a.lat, a.lon], { radius: Math.min(10, 3.5 + 1.2 * Math.log1p(n)), color: '#fff', weight: 1.5, fillColor: fState.apt === code ? '#4169e1' : '#111', fillOpacity: 0.95 })
        .bindTooltip(`<b>${esc(a.n)} (${code})</b><br>${esc(a.c)} · ${n} visits`)
        .on('click', () => { fState.apt = fState.apt === code ? '' : code; $('flt-apt').value = fState.apt; renderFlights(); })
        .addTo(airportLayer);
    });

    // Top table under Flights by year
    const cnt = {};
    FL.forEach((f) => { const k = fMode === 'airline' ? f[1] : (AP[f[2]]?.l || f[2]); cnt[k] = (cnt[k] || 0) + 1; });
    const rows = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    const maxN = rows[0]?.[1] || 1;
    $('f-top-table').innerHTML = `<thead><tr><th>#</th><th>${fMode === 'airline' ? 'Airline' : 'Departure city'}</th><th>Flights</th></tr></thead><tbody>` +
      rows.slice(0, fTopShown).map(([k, n], i) => `<tr><td class="rk">${i + 1}</td><td><b>${esc(k)}</b></td><td><b>${n}</b><span class="rt-bar" style="width:${Math.max(3, Math.round(n / maxN * 90))}px"></span></td></tr>`).join('') + '</tbody>';
    $('f-top-more').style.display = rows.length > 10 ? 'block' : 'none';
    $('f-top-more').textContent = rows.length > fTopShown ? `Show more (${rows.length - fTopShown} left)` : 'Show fewer';

    // Routes table
    const rMap = {};
    FL.forEach((f) => {
      const a = rtMode === 'airport' ? f[6] : (AP[f[6]]?.l || f[6]);
      const b = rtMode === 'airport' ? f[7] : (AP[f[7]]?.l || f[7]);
      if (a === b) return;
      const k = a < b ? `${a} – ${b}` : `${b} – ${a}`;
      rMap[k] = (rMap[k] || 0) + 1;
    });
    const rRows = Object.entries(rMap).sort((a, b) => b[1] - a[1]);
    const rMax = rRows[0]?.[1] || 1;
    $('rt-table').innerHTML = `<thead><tr><th>#</th><th>Route</th><th>Flights</th></tr></thead><tbody>` +
      rRows.slice(0, rtShown).map(([k, n], i) => `<tr><td class="rk">${i + 1}</td><td><b>${esc(k)}</b></td><td><b>${n}</b><span class="rt-bar" style="width:${Math.max(3, Math.round(n / rMax * 90))}px"></span></td></tr>`).join('') + '</tbody>';
    $('rt-more').style.display = rRows.length > 15 ? 'block' : 'none';
    $('rt-more').textContent = rRows.length > rtShown ? `Show more (${rRows.length - rtShown} left)` : 'Show fewer';
  }

  ['flt-y1', 'flt-y2', 'flt-air', 'flt-apt'].forEach((id) => $(id).addEventListener('change', () => {
    fState.y1 = +$('flt-y1').value; fState.y2 = +$('flt-y2').value;
    if (fState.y1 > fState.y2) [fState.y1, fState.y2] = [fState.y2, fState.y1];
    fState.air = $('flt-air').value; fState.apt = $('flt-apt').value;
    renderFlights();
  }));
  $('flt-reset').addEventListener('click', () => {
    Object.assign(fState, { y1: yMin, y2: yMax, air: '', apt: '' });
    $('flt-y1').value = yMin; $('flt-y2').value = yMax; $('flt-air').value = ''; $('flt-apt').value = '';
    renderFlights();
  });
  document.querySelectorAll('#f-mode button').forEach((b) => b.addEventListener('click', () => {
    fMode = b.dataset.m; fTopShown = 10;
    document.querySelectorAll('#f-mode button').forEach((x) => x.classList.toggle('on', x === b));
    renderFlights();
  }));
  $('f-top-more').addEventListener('click', () => { fTopShown = fTopShown > 10 ? 10 : 50; renderFlights(); });
  document.querySelectorAll('#rt-mode button').forEach((b) => b.addEventListener('click', () => {
    rtMode = b.dataset.m; rtShown = 15;
    document.querySelectorAll('#rt-mode button').forEach((x) => x.classList.toggle('on', x === b));
    renderFlights();
  }));
  $('rt-more').addEventListener('click', () => { rtShown = rtShown > 15 ? 15 : 50; renderFlights(); });
  renderFlights();

  // ---- Summary tab ----
  const latestYM = STEPS[STEPS.length - 1].ym;
  const visCounties = allCounties.filter((r) => cLevel(r, latestYM) >= 0);
  const visStates = new Set(visCounties.map((r) => r.st)).size;
  const totalMiles = F.reduce((a, f) => a + (ARCS[`${f[6]}|${f[7]}`]?.m || 0), 0);
  $('sum-kpis').innerHTML = [
    ['U.S. Counties', nf(visCounties.length), `${(visCounties.length / allCounties.length * 100).toFixed(1)}% of ${nf(allCounties.length)}`],
    ['U.S. Population', `${(visCounties.reduce((a, r) => a + r.p, 0) / totalPop * 100).toFixed(1)}%`, `${visStates} states reached`],
    ['Total Flights', nf(F.length), `${Object.keys(AP).length} airports · ${Object.keys(AC).length} airlines`],
    ['Miles Flown', nf(totalMiles), `Since ${yMin}`],
  ].map(([l, v, s]) => `<div class="kpi"><div class="kpi-l">${l}</div><div class="kpi-v">${v}</div><div class="kpi-s">${s}</div></div>`).join('');

  // Top 5 states & routes on Summary
  const stPct = {};
  allCounties.forEach((r) => {
    const s = stPct[r.st] || (stPct[r.st] = { tot: 0, vis: 0 });
    s.tot++; if (cLevel(r, latestYM) >= 0) s.vis++;
  });
  $('sum-states').innerHTML = '<tbody>' + Object.entries(stPct)
    .map(([st, s]) => [st, s.vis / s.tot * 100, s.vis, s.tot])
    .sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([st, pct, v, t], i) => `<tr><td class="rk">${i + 1}</td><td><b>${st}</b></td><td>${v} / ${t} (${pct.toFixed(1)}%)</td></tr>`).join('') + '</tbody>';

  const topRts = {};
  F.forEach((f) => { const k = `${f[6]} – ${f[7]}`; topRts[k] = (topRts[k] || 0) + 1; });
  $('sum-routes').innerHTML = '<tbody>' + Object.entries(topRts).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([k, n], i) => `<tr><td class="rk">${i + 1}</td><td><b>${k}</b></td><td>${n} flights</td></tr>`).join('') + '</tbody>';
})();