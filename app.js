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
  const genColor = (i) => `hsl(${Math.round((i * 137.508) % 360)}, ${i % 2 ? 42 : 52}%, ${[38, 48, 56][i % 3]}%)`;
  const niceStep = (maxV) => {
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
    return steps.find((s) => maxV / s <= 5) || 1000;
  };
  const STATE_ABBR = {
    Alabama:'AL', Alaska:'AK', Arizona:'AZ', Arkansas:'AR', California:'CA', Colorado:'CO',
    Connecticut:'CT', Delaware:'DE', 'District of Columbia':'DC', Florida:'FL', Georgia:'GA',
    Hawaii:'HI', Idaho:'ID', Illinois:'IL', Indiana:'IN', Iowa:'IA', Kansas:'KS', Kentucky:'KY',
    Louisiana:'LA', Maine:'ME', Maryland:'MD', Massachusetts:'MA', Michigan:'MI', Minnesota:'MN',
    Mississippi:'MS', Missouri:'MO', Montana:'MT', Nebraska:'NE', Nevada:'NV', 'New Hampshire':'NH',
    'New Jersey':'NJ', 'New Mexico':'NM', 'New York':'NY', 'North Carolina':'NC', 'North Dakota':'ND',
    Ohio:'OH', Oklahoma:'OK', Oregon:'OR', Pennsylvania:'PA', 'Rhode Island':'RI', 'South Carolina':'SC',
    'South Dakota':'SD', Tennessee:'TN', Texas:'TX', Utah:'UT', Vermont:'VT', Virginia:'VA',
    Washington:'WA', 'West Virginia':'WV', Wisconsin:'WI', Wyoming:'WY',
  };
  const shortCounty = (name) => name.replace(/\s+(County|Parish|Borough|Census Area|Municipality)$/i, '');

  // ---- Tooltip ----
  const tip = $('ch-tip');
  function showTip(html, ev) {
    tip.innerHTML = html;
    tip.style.display = 'block';
    const r = tip.getBoundingClientRect();
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - 14;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }
  const hideTip = () => { tip.style.display = 'none'; };

  // ---- Load JSON from repo root ----
  const [geomData, dateData, flightData] = await Promise.all([
    fetch('counties_geom.json').then((r) => r.json()),
    fetch('counties_dates.json').then((r) => r.json()),
    fetch('flights.json').then((r) => r.json()),
  ]);

  $('updated').textContent = `Updated ${dateData.updated}`;

  // ---- Tab switching ----
  let sumCountyMap = null, sumFlightMap = null, countyMap = null, flightMap = null;
  function switchTab(name) {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
    if (name === 'summary') {
      setTimeout(() => {
        if (sumCountyMap) sumCountyMap.invalidateSize();
        if (sumFlightMap) sumFlightMap.invalidateSize();
      }, 50);
    }
    if (name === 'counties' && countyMap) {
      setTimeout(() => { countyMap.invalidateSize(); drawCountyTime(); drawCountyStates(); }, 50);
    }
    if (name === 'flights' && flightMap) {
      setTimeout(() => { flightMap.invalidateSize(); renderFlights(); }, 50);
    }
  }
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  // =========================================================================
  // COUNTIES
  // =========================================================================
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
  const firstCountyYear = (rec) => {
    let minYM = Infinity;
    LEVELS.forEach((L) => { if (rec[L.key] != null && rec[L.key] < minYM) minYM = rec[L.key]; });
    return minYM === Infinity ? null : Math.floor(minYM / 100);
  };

  let cIdx = STEPS.length - 1, cTimer = null, cMetric = 'c';
  countyMap = L.map('county-map', { preferCanvas: true, minZoom: 4, maxBounds: [[20, -170], [55, -57]] }).setView([39.5, -96], 4);
  L.tileLayer(TILES, { attribution: ATTR }).addTo(countyMap);

  const countyLayer = L.geoJSON(geomData.geo, {
    style: (f) => {
      const rec = C_MAP[f.properties.id];
      const lv = rec ? cLevel(rec, STEPS[cIdx].ym) : -1;
      return lv < 0 ? { fillOpacity: 0, opacity: 0, weight: 0 } : { fillColor: LEVELS[lv].color, fillOpacity: 0.82, color: '#5b6475', weight: 0.45 };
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
  }).addTo(countyMap);

  $('c-slider').max = STEPS.length - 1;
  $('c-slider').value = cIdx;
  $('c-legend').innerHTML = LEVELS.map((L, i) => `<div class="lg-row"><i style="background:${L.color}"></i><span>${L.label}</span><em id="clg-${i}">0</em></div>`).join('');

  const allCounties = Object.values(C_MAP);
  const totalPop = allCounties.reduce((a, r) => a + r.p, 0);

  const cByStep = STEPS.map((st) => {
    const rec = { c: LEVELS.map(() => 0), p: LEVELS.map(() => 0) };
    allCounties.forEach((r) => {
      const lv = cLevel(r, st.ym);
      if (lv >= 0) { rec.c[lv]++; rec.p[lv] += r.p; }
    });
    return rec;
  });

  let cSelLine = null, cTimeX = null;
  function placeCountySel() {
    if (!cSelLine || !cTimeX) return;
    const x = cTimeX(cIdx);
    cSelLine.setAttribute('x1', x);
    cSelLine.setAttribute('x2', x);
  }

  function drawCountyTime() {
    const svg = $('ch-c-time');
    if (!svg) return;
    clear(svg);
    const W = svg.parentNode.clientWidth || 960, H = 300, m = { l: 44, r: 14, t: 14, b: 28 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b, n = STEPS.length;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const natTot = cMetric === 'c' ? allCounties.length : totalPop;
    const data = cByStep.map((rec) => rec[cMetric].map((v) => (natTot ? (v / natTot) * 100 : 0)));
    const tops = data.map((row) => row.reduce((a, b) => a + b, 0));
    const maxV = Math.max(1, ...tops), step = niceStep(maxV), top = Math.max(step, Math.ceil(maxV / step) * step);
    const X = (i) => m.l + (n > 1 ? i / (n - 1) : 0) * iw;
    const Y = (v) => m.t + ih - (v / top) * ih;
    cTimeX = X;

    for (let v = 0; v <= top + 1e-9; v += step) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: '#e8e7e2' }, svg);
      el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = `${v}%`;
    }
    const every = W < 520 ? 4 : 2;
    let shown = 0;
    STEPS.forEach((st, i) => {
      const lbl = i === 0 ? `\u2264${dateData.baselineYear}` : (st.ym % 100 === 1 ? String(Math.floor(st.ym / 100)) : null);
      if (lbl && shown++ % every === 0) el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle' }, svg).textContent = lbl;
    });

    let lower = data.map(() => 0);
    LEVELS.forEach((L, k) => {
      const upper = lower.map((lo, j) => lo + data[j][k]);
      let d = `M${X(0)},${Y(upper[0])}`;
      for (let i = 1; i < n; i++) d += `L${X(i)},${Y(upper[i])}`;
      for (let i = n - 1; i >= 0; i--) d += `L${X(i)},${Y(lower[i])}`;
      el('path', { d: `${d}Z`, fill: L.color, 'fill-opacity': 0.9, stroke: '#fff', 'stroke-width': 0.5 }, svg);
      lower = upper;
    });

    let edge = `M${X(0)},${Y(tops[0])}`;
    for (let i = 1; i < n; i++) edge += `L${X(i)},${Y(tops[i])}`;
    el('path', { d: edge, fill: 'none', stroke: '#1a1a1a', 'stroke-width': 1.3 }, svg);

    cSelLine = el('line', { y1: m.t, y2: m.t + ih, stroke: '#1a1a1a', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }, svg);
    placeCountySel();

    const guide = el('line', { y1: m.t, y2: m.t + ih, stroke: '#1a1a1a', 'stroke-opacity': 0.35, visibility: 'hidden' }, svg);
    const dot = el('circle', { r: 4, fill: '#fff', stroke: '#1a1a1a', 'stroke-width': 1.8, visibility: 'hidden' }, svg);
    const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent', style: 'cursor:pointer' }, svg);

    const idxAt = (ev) => {
      const r = svg.getBoundingClientRect();
      const vx = (ev.clientX - r.left) * (W / (r.width || W));
      return Math.max(0, Math.min(n - 1, Math.round(((vx - m.l) / iw) * (n - 1))));
    };
    hit.addEventListener('mousemove', (ev) => {
      const j = idxAt(ev), rec = cByStep[j], sh = data[j];
      guide.setAttribute('x1', X(j)); guide.setAttribute('x2', X(j)); guide.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', X(j)); dot.setAttribute('cy', Y(tops[j])); dot.setAttribute('visibility', 'visible');
      const rows = LEVELS.map((L, k) =>
        `<div class="tip-row"><span><span class="dot" style="background:${L.color}"></span>${L.label}</span><span>${sh[k].toFixed(1)}% (${nf(rec[cMetric][k])})</span></div>`
      ).join('');
      const totVal = rec[cMetric].reduce((a, b) => a + b, 0);
      showTip(`<div class="tip-title">${STEPS[j].label}</div><div style="margin-bottom:4px"><b>${tops[j].toFixed(1)}%</b> · ${nf(totVal)} of ${nf(natTot)} ${cMetric === 'c' ? 'counties' : 'people'}</div>${rows}`, ev);
    });
    hit.addEventListener('mouseleave', () => {
      guide.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip();
    });
    hit.addEventListener('click', (ev) => {
      clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '▶';
      updateCounties(idxAt(ev));
    });
  }

  function drawCountyStates() {
    const svg = $('ch-c-states'); clear(svg);
    const W = svg.parentNode.clientWidth || 960;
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
    const rowH = 22, m = { l: W < 560 ? 110 : 145, r: 52, t: 22, b: 8 }, iw = W - m.l - m.r;
    const H = m.t + m.b + rows.length * rowH;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    [0, 25, 50, 75, 100].forEach((v) => {
      const x = m.l + (v / 100) * iw;
      el('line', { x1: x, x2: x, y1: m.t - 4, y2: H - m.b, stroke: '#e8e7e2' }, svg);
      el('text', { x, y: m.t - 8, 'text-anchor': 'middle' }, svg).textContent = `${v}%`;
    });
    rows.forEach((r, i) => {
      const y = m.t + i * rowH;
      const bg = el('rect', { x: 0, y, width: W, height: rowH, fill: 'none' }, svg);
      el('text', { x: m.l - 10, y: y + 15, 'text-anchor': 'end', class: 'lbl' }, svg).textContent = r.st;
      let x = m.l;
      r.lv.forEach((v, k) => {
        const w = (v / r.tot) * iw;
        if (w > 0) { el('rect', { x, y: y + 5, width: w, height: 12, fill: LEVELS[k].color }, svg); x += w; }
      });
      el('text', { x: x + 6, y: y + 15, class: 'lbl' }, svg).textContent = `${r.pct.toFixed(1)}%`;
      const hit = el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent', style: 'cursor:pointer' }, svg);
      hit.addEventListener('mouseenter', () => bg.setAttribute('fill', '#f4f4f4'));
      hit.addEventListener('mouseleave', () => { bg.setAttribute('fill', 'none'); hideTip(); });
      hit.addEventListener('mousemove', (ev) => {
        showTip(`<div class="tip-title">${esc(r.st)}</div><div><b>${r.pct.toFixed(1)}%</b> (${nf(r.vis)} of ${nf(r.tot)} ${cMetric === 'c' ? 'counties' : 'people'})</div>`, ev);
      });
      hit.addEventListener('click', () => {
        hideTip();
        if (BOUNDS[r.st]) countyMap.fitBounds(BOUNDS[r.st], { padding: [20, 20] });
        $('county-map').scrollIntoView({ behavior: 'smooth' });
      });
    });
  }

  function updateCounties(i) {
    cIdx = i;
    const ym = STEPS[i].ym;
    countyLayer.setStyle((f) => {
      const rec = C_MAP[f.properties.id];
      const lv = rec ? cLevel(rec, ym) : -1;
      return lv < 0 ? { fillOpacity: 0, opacity: 0, weight: 0 } : { fillColor: LEVELS[lv].color, fillOpacity: 0.82, color: '#5b6475', weight: 0.45 };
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
    placeCountySel();
    drawCountyStates();
  }

  $('c-slider').addEventListener('input', (e) => { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '▶'; updateCounties(+e.target.value); });
  $('c-play').addEventListener('click', () => {
    if (cTimer) { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '▶'; return; }
    if (cIdx >= STEPS.length - 1) updateCounties(0);
    $('c-play').innerHTML = '❚❚';
    cTimer = setInterval(() => {
      if (cIdx >= STEPS.length - 1) { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '▶'; return; }
      updateCounties(cIdx + 1);
    }, 90);
  });
  document.querySelectorAll('#c-metric button').forEach((b) => b.addEventListener('click', () => {
    cMetric = b.dataset.m;
    document.querySelectorAll('#c-metric button').forEach((x) => x.classList.toggle('on', x === b));
    if ($('c-time-title')) $('c-time-title').textContent = cMetric === 'c' ? 'Share of counties reached, by year' : 'Share of U.S. population reached, by year';
    $('c-states-title').textContent = cMetric === 'c' ? 'Share of counties reached, by state' : 'Share of population reached, by state';
    drawCountyTime();
    drawCountyStates();
  }));
  updateCounties(cIdx);
  drawCountyTime();

  // =========================================================================
  // FLIGHTS
  // =========================================================================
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

  function drawFlightYear(FL) {
    const svg = $('ch-f-year'); clear(svg);
    const YEARS = [];
    for (let y = fState.y1; y <= fState.y2; y++) YEARS.push(y);

    const tot = {}, cell = {};
    FL.forEach((f) => {
      const k = fMode === 'airline' ? f[1] : (AP[f[2]]?.l || f[2]);
      tot[k] = (tot[k] || 0) + 1;
      (cell[k] || (cell[k] = {}))[f[0]] = ((cell[k] || {})[f[0]] || 0) + 1;
    });
    const names = Object.keys(tot).sort((a, b) => tot[b] - tot[a] || (a < b ? -1 : 1));
    const big = names.filter((n) => tot[n] > 1), small = names.filter((n) => tot[n] <= 1);
    const series = big.map((n, i) => ({
      name: n,
      color: fMode === 'airline' ? (AC[n] || genColor(i)) : genColor(i),
      vals: YEARS.map((y) => cell[n][y] || 0),
    }));
    if (small.length) {
      series.push({ name: 'Other', color: '#a8a7a1', vals: YEARS.map((y) => small.reduce((a, n) => a + (cell[n][y] || 0), 0)) });
    }
    $('lg-year').innerHTML = series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');

    const W = svg.parentNode.clientWidth || 960, H = 300, m = { l: 38, r: 12, t: 18, b: 28 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const tots = YEARS.map((_, i) => series.reduce((a, s) => a + s.vals[i], 0));
    const maxV = Math.max(1, ...tots), step = niceStep(maxV), top = Math.max(step, Math.ceil(maxV / step) * step);
    const band = iw / YEARS.length, bw = Math.min(44, band * 0.72);
    const X = (i) => m.l + band * (i + 0.5);
    const Y = (v) => m.t + ih - (v / top) * ih;

    for (let v = 0; v <= top; v += step) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: '#e8e7e2' }, svg);
      el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v;
    }
    const every = band >= 32 ? 1 : (band >= 18 ? 2 : 4);
    YEARS.forEach((y, i) => {
      if (i % every === 0) el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle' }, svg).textContent = y;
      let acc = 0;
      series.forEach((s) => {
        const v = s.vals[i]; if (!v) return;
        const r = el('rect', { x: X(i) - bw / 2, y: Y(acc + v), width: bw, height: Y(acc) - Y(acc + v), fill: s.color, stroke: '#fff', 'stroke-width': 0.6 }, svg);
        acc += v;
        r.addEventListener('mousemove', (ev) => {
          const rows = series.filter((x) => x.vals[i] > 0).sort((a, b) => b.vals[i] - a.vals[i])
            .map((x) => `<div class="tip-row"><span><span class="dot" style="background:${x.color}"></span>${esc(x.name)}</span><b>${x.vals[i]}</b></div>`).join('');
          showTip(`<div class="tip-title">${y} — ${tots[i]} flights</div>${rows}`, ev);
        });
        r.addEventListener('mouseleave', hideTip);
      });
      if (band >= 26 && tots[i]) el('text', { x: X(i), y: Y(tots[i]) - 5, 'text-anchor': 'middle' }, svg).textContent = tots[i];
    });
  }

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
      L.circleMarker([a.lat, a.lon], { radius: Math.min(10, 3.5 + 1.2 * Math.log1p(n)), color: '#fff', weight: 1.5, fillColor: fState.apt === code ? '#1b4b8a' : '#1a1a1a', fillOpacity: 0.95 })
        .bindTooltip(`<b>${esc(a.n)} (${code})</b><br>${esc(a.c)} · ${n} visits`)
        .on('click', () => { fState.apt = fState.apt === code ? '' : code; $('flt-apt').value = fState.apt; renderFlights(); })
        .addTo(airportLayer);
    });

    drawFlightYear(FL);

    const cnt = {};
    FL.forEach((f) => { const k = fMode === 'airline' ? f[1] : (AP[f[2]]?.l || f[2]); cnt[k] = (cnt[k] || 0) + 1; });
    const rows = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
    const maxN = rows[0]?.[1] || 1;
    $('f-top-table').innerHTML = `<thead><tr><th>#</th><th>${fMode === 'airline' ? 'Airline' : 'Departure city'}</th><th>Flights</th></tr></thead><tbody>` +
      rows.slice(0, fTopShown).map(([k, n], i) => `<tr><td class="rk">${i + 1}</td><td><b>${esc(k)}</b></td><td><b>${n}</b><span class="rt-bar" style="width:${Math.max(3, Math.round(n / maxN * 90))}px"></span></td></tr>`).join('') + '</tbody>';
    $('f-top-more').style.display = rows.length > 10 ? 'block' : 'none';
    $('f-top-more').textContent = rows.length > fTopShown ? `Show more (${rows.length - fTopShown} left)` : 'Show fewer';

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

  // =========================================================================
  // SUMMARY (one-page overview)
  // =========================================================================
  const latestYM = STEPS[STEPS.length - 1].ym;
  const curY = now.getFullYear(), prevY = curY - 1;

  // County summary stats
  const visCounties = allCounties.filter((r) => cLevel(r, latestYM) >= 0);
  const unvisCounties = allCounties.filter((r) => cLevel(r, latestYM) < 0);
  const popPct = (visCounties.reduce((a, r) => a + r.p, 0) / totalPop * 100).toFixed(1);

  const big500Tot = allCounties.filter((r) => r.p >= 500000).length;
  const big500Vis = visCounties.filter((r) => r.p >= 500000).length;
  const washTot = allCounties.filter((r) => /^Washington(\s|$)/i.test(r.n)).length;
  const washVis = visCounties.filter((r) => /^Washington(\s|$)/i.test(r.n)).length;
  const nyTot = allCounties.filter((r) => r.st === 'New York').length;
  const nyVis = visCounties.filter((r) => r.st === 'New York').length;

  const cYTD = allCounties.filter((r) => firstCountyYear(r) === curY).length;
  const cPrev = allCounties.filter((r) => firstCountyYear(r) === prevY).length;
  const largestRem = unvisCounties
    .slice().sort((a, b) => b.p - a.p).slice(0, 3)
    .map((r) => `${shortCounty(r.n)} (${STATE_ABBR[r.st] || r.st})`).join(', ');

  $('sum-counties-text').innerHTML =
    `<h2><a data-jump="counties">${nf(visCounties.length)} of ${nf(allCounties.length)} visited (${(visCounties.length / allCounties.length * 100).toFixed(1)}%)</a></h2>` +
    `<p><b>${big500Vis}/${big500Tot}</b> counties over 500k people. <b>${washVis}/${washTot}</b> “Washington Counties”. <b>${nyVis}/${nyTot}</b> counties in New York.</p>` +
    `<p><b>+${cYTD} YTD (${cPrev} in ${prevY}). ${popPct}%</b> of the US population. <b>Largest remaining:</b> ${esc(largestRem)}.</p>`;

  // Flight summary stats
  const apCounts = {}, airCounts = {};
  F.forEach((f) => {
    apCounts[f[2]] = (apCounts[f[2]] || 0) + 1;
    apCounts[f[3]] = (apCounts[f[3]] || 0) + 1;
    airCounts[f[1]] = (airCounts[f[1]] || 0) + 1;
  });
  const topAps = Object.entries(apCounts).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, n]) => `${k}: ${n}`).join(', ');
  const topAirs = Object.entries(airCounts).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, n]) => `${k}: ${n}`).join(', ');
  const fYTD = F.filter((f) => f[0] === curY).length;
  const fPrev = F.filter((f) => f[0] === prevY).length;
  const remHubs = (flightData.hubs || [])
    .filter((h) => !AP[h.c])
    .sort((a, b) => b.e - a.e).slice(0, 3)
    .map((h) => h.c).join(', ');

  $('sum-flights-text').innerHTML =
    `<h2><a data-jump="flights">Flights (Charts)</a></h2>` +
    `<div class="sum-sub">${nf(F.length)} flight segments</div>` +
    `<p><b>${Object.keys(AP).length}</b> Airports [${esc(topAps)}]<br>` +
    `<b>${Object.keys(AC).length}</b> Airlines [${esc(topAirs)}]</p>` +
    `<p><b>+${fYTD} YTD (${fPrev} in ${prevY}).</b>` +
    (remHubs ? ` <b>Largest U.S. Airports Remaining:</b> ${esc(remHubs)}` : '') + `</p>`;

  document.querySelectorAll('[data-jump]').forEach((a) => a.addEventListener('click', () => switchTab(a.dataset.jump)));

  // Summary County Map (static all-time, interactive hover/pan)
  sumCountyMap = L.map('sum-county-map', {
    preferCanvas: true, minZoom: 3, maxZoom: 8, scrollWheelZoom: false,
    maxBounds: [[20, -170], [55, -57]],
  }).setView([40.8, -79.5], 5);
  L.tileLayer(TILES, { attribution: ATTR }).addTo(sumCountyMap);
  L.geoJSON(geomData.geo, {
    style: (f) => {
      const rec = C_MAP[f.properties.id];
      const lv = rec ? cLevel(rec, latestYM) : -1;
      return lv < 0 ? { fillOpacity: 0, opacity: 0, weight: 0 } : { fillColor: LEVELS[lv].color, fillOpacity: 0.82, color: '#5b6475', weight: 0.45 };
    },
    onEachFeature: (f, layer) => {
      const rec = C_MAP[f.properties.id];
      if (!rec || cLevel(rec, latestYM) < 0) return;
      layer.bindTooltip(`<div class="tip-title">${esc(rec.n)}, ${esc(rec.st)}</div><div>${LEVELS[cLevel(rec, latestYM)].label}</div>`, { sticky: true });
    },
  }).addTo(sumCountyMap);

  // Summary Flight Map (static all-time, interactive hover/pan)
  sumFlightMap = L.map('sum-flight-map', {
    preferCanvas: true, minZoom: 2, maxZoom: 8, scrollWheelZoom: false,
  }).setView([40.0, -78.0], 4);
  L.tileLayer(TILES, { attribution: ATTR }).addTo(sumFlightMap);
  const allRoutes = {};
  F.forEach((f) => {
    const k = `${f[6]}|${f[7]}`;
    const r = allRoutes[k] || (allRoutes[k] = { a1: f[6], a2: f[7], n: 0, code: f[8] });
    r.n++; r.code = f[8];
  });
  Object.values(allRoutes).sort((a, b) => a.n - b.n).forEach((r) => {
    const arc = ARCS[`${r.a1}|${r.a2}`]; if (!arc) return;
    L.geoJSON({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: arc.s } },
      { style: { color: flightData.codeColors[r.code] || flightData.defaultColor, weight: Math.min(4, 1.3 + 0.4 * Math.log2(r.n)), opacity: 0.78 } })
      .bindTooltip(`<b>${r.a1} – ${r.a2}</b> · ${r.n} flights`, { sticky: true })
      .addTo(sumFlightMap);
  });

  let rt = null;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { drawCountyTime(); drawCountyStates(); renderFlights(); }, 150);
  });
})();
