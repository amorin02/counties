(async function () {
  const TILES = 'https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png?key=cb1_29jn_1_8d2900ea2e749aa56f2aff9c';
  const ATTR = 'Maps &copy; Carto, Data &copy; OpenStreetMap contributors';
  const LOWER_48 = [[24.4, -125.0], [49.4, -66.5]];
  const MAX_TIP_ROWS = 15;
  const OTHER_MAX_YEAR = 1;
  const OTHER_MAX_PERIOD = 2;
  const MAX_OTHER_LIST = 35;
  const SVGNS = 'http://www.w3.org/2000/svg';

  const $ = (id) => document.getElementById(id);
  const nf = (n) => n.toLocaleString();
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const fmtDate = (iso) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };
  const genColor = (i) => `hsl(${Math.round((i * 137.508) % 360)}, ${i % 2 ? 42 : 52}%, ${[38, 48, 56][i % 3]}%)`;
  const niceStep = (maxV) => {
    const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 200000];
    return steps.find((s) => maxV / s <= 5) || Math.ceil(maxV / 5);
  };
  const fmtCompact = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v));
  const topKey = (obj) => {
    let best = null;
    for (const k in obj) {
      if (best === null || obj[k] > obj[best] || (obj[k] === obj[best] && k < best)) best = k;
    }
    return best || '—';
  };
  const rankedStr = (obj, limit) => {
    const entries = Object.entries(obj).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    if (!entries.length) return 'None';
    const shown = limit ? entries.slice(0, limit) : entries;
    const extra = entries.length - shown.length;
    return shown.map(([k, n]) => `${k} (${n})`).join(', ') + (extra > 0 ? ` + ${extra} more` : '');
  };
  const listNames = (names, limit) => {
    const shown = names.slice(0, limit), more = names.length - shown.length;
    return esc(shown.join(', ')) + (more > 0 ? ` + ${more} more` : '');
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


  // ---- Generic table sorter helper ----
  function makeSortable(tableEl, columns, getRows, renderBody, initialKey, initialDir) {
    let sortKey = initialKey, sortDir = initialDir || 'desc';
    function draw() {
      const rows = getRows().slice();
      const col = columns.find((c) => c.key === sortKey) || columns[0];
      const mult = sortDir === 'asc' ? 1 : -1;
      rows.sort((a, b) => {
        const va = col.val(a), vb = col.val(b);
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mult;
        return String(va).localeCompare(String(vb)) * mult;
      });
      const ths = columns.map((c) => {
        if (!c.sortable) return `<th class="${c.num ? 'num' : ''}">${c.label}</th>`;
        const cls = ['sortable', c.num ? 'num' : '', sortKey === c.key ? `sort-${sortDir}` : ''].filter(Boolean).join(' ');
        return `<th class="${cls}" data-skey="${c.key}">${c.label}</th>`;
      }).join('');
      renderBody(rows, ths);
      tableEl.querySelectorAll('th.sortable').forEach((th) => {
        th.addEventListener('click', () => {
          const k = th.dataset.skey;
          if (sortKey === k) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
          else { sortKey = k; sortDir = th.classList.contains('num') ? 'desc' : 'asc'; }
          draw();
        });
      });
    }
    return { draw, reset: (k, d) => { if (k) sortKey = k; if (d) sortDir = d; draw(); } };
  }

  // ---- Tooltip ----
  const tip = $('ch-tip');
  function showTip(html, ev) {
    if (!tip || !ev) return;
    tip.innerHTML = html;
    tip.style.display = 'block';
    const r = tip.getBoundingClientRect();
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - 14;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }
  const hideTip = () => { if (tip) tip.style.display = 'none'; };
  const tipRow = (color, name, val, extra, hov) =>
    `<div class="tip-row${hov ? ' hov' : ''}"><span><span class="dot" style="background:${color}"></span>${esc(name)}</span><span>${val}${extra ? ` <span class="mut">${extra}</span>` : ''}</span></div>`;

  // ---- Load JSON from repo root ----
  const [geomData, statesGeom, dateData, flightData, railData] = await Promise.all([
    fetch('counties_geom.json').then((r) => r.json()),
    fetch('states_geom.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('counties_dates.json').then((r) => r.json()),
    fetch('flights.json').then((r) => r.json()),
    fetch('rail.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  $('updated').textContent = `Updated ${dateData.updated}`;

  // ---- Tab switching ----
  let sumMap = null, countyMap = null, flightMap = null, railMap = null, nydcMap = null, renderNydc = null;
  let countyMapFitted = false;
  function switchTab(name, skipCountyFit) {
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
    if (name === 'summary') setTimeout(() => { if (sumMap) sumMap.invalidateSize(); drawSummaryYear(); }, 30);
    if (name === 'counties' && countyMap) {
      setTimeout(() => {
        countyMap.invalidateSize();
        if (!countyMapFitted && !skipCountyFit) {
          countyMap.fitBounds(LOWER_48, { padding: [10, 10] });
          countyMapFitted = true;
        }
        drawCountyTime();
        drawCountyStates();
      }, 50);
    }
    if (name === 'flights' && flightMap) {
      setTimeout(() => { flightMap.invalidateSize(); renderFlights(); }, 50);
    }
    if (name === 'rail' && railMap) {
      setTimeout(() => { railMap.invalidateSize(); renderRail(); }, 50);
    }
    if (name === 'nydc' && nydcMap) {
      setTimeout(() => { if (renderNydc) renderNydc(); }, 80);
    }
  }
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  document.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.jump)));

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
  const fmtYM = (ym) => {
    if (!ym || !isFinite(ym)) return null;
    if (ym <= dateData.baselineYear * 100 + 12) return `${dateData.baselineYear} or earlier`;
    return `${MONTHS[(ym % 100) - 1]} ${Math.floor(ym / 100)}`;
  };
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
  countyMap = L.map('county-map', {
    preferCanvas: true,
    zoomSnap: 0.25,
    minZoom: 3,
    maxBounds: [[18, -172], [72, -62]],
  }).setView([38.5, -96.5], 4);
  L.tileLayer(TILES, { attribution: ATTR }).addTo(countyMap);
  const closeAllCountyTips = () => {
    countyLayer.eachLayer((l) => l.closeTooltip());
    hideTip();
  };
  countyMap.on('mouseout dragstart zoomstart', closeAllCountyTips);

  const countyLayer = L.geoJSON(geomData.geo, {
    style: (f) => {
      const rec = C_MAP[f.properties.id];
      const lv = rec ? cLevel(rec, STEPS[cIdx].ym) : -1;
      return lv < 0 ? { fillOpacity: 0, opacity: 0, weight: 0 } : { fillColor: LEVELS[lv].color, fillOpacity: 0.82, color: '#5b6475', weight: 0.45, opacity: 0.6 };
    },
    onEachFeature: (f, layer) => {
      const rec = C_MAP[f.properties.id];
      if (!rec) return;
      layer.bindTooltip(() => {
        const lv = cLevel(rec, STEPS[cIdx].ym);
        if (lv < 0) return '';
        const firstYM = LEVELS.reduce((min, L) => (rec[L.key] != null && rec[L.key] < min ? rec[L.key] : min), Infinity);
        const firstStr = fmtYM(firstYM);
        const statusDates = LEVELS
          .filter((L) => rec[L.key] != null)
          .map((L) => `<div><b>${esc(L.label)}:</b> ${fmtYM(rec[L.key])}</div>`)
          .join('');
        return `<div class="tip-title">${esc(rec.n)}, ${esc(rec.st)}</div>` +
               `<div><b>Status:</b> ${LEVELS[lv].label}</div>` +
               (firstStr ? `<div><b>First entered:</b> ${firstStr}</div>` : '') +
               statusDates +
               `<div><b>Population:</b> ${nf(rec.p)}</div>`;
      }, { sticky: true });
      layer.on('tooltipopen', () => {
        if (cLevel(rec, STEPS[cIdx].ym) < 0) layer.closeTooltip();
      });
      layer.on('mouseover mousemove', () => {
        hideTip();
        if (cLevel(rec, STEPS[cIdx].ym) < 0) layer.closeTooltip();
      });
      layer.on('mouseout', () => {
        layer.closeTooltip();
        hideTip();
      });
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
    const tops = data.map((row) => sum(row));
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
      el('path', { d: `${d}Z`, fill: L.color, 'fill-opacity': 0.9, stroke: '#fcfcfa', 'stroke-width': 0.5 }, svg);
      lower = upper;
    });

    let edge = `M${X(0)},${Y(tops[0])}`;
    for (let i = 1; i < n; i++) edge += `L${X(i)},${Y(tops[i])}`;
    el('path', { d: edge, fill: 'none', stroke: '#161614', 'stroke-width': 1.3 }, svg);

    cSelLine = el('line', { y1: m.t, y2: m.t + ih, stroke: '#161614', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }, svg);
    placeCountySel();

    const guide = el('line', { y1: m.t, y2: m.t + ih, stroke: '#161614', 'stroke-opacity': 0.35, visibility: 'hidden' }, svg);
    const dot = el('circle', { r: 4, fill: '#fff', stroke: '#161614', 'stroke-width': 1.8, visibility: 'hidden' }, svg);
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
        tipRow(L.color, L.label, `${sh[k].toFixed(1)}%`, `(${nf(rec[cMetric][k])})`, false)
      ).join('');
      const totVal = sum(rec[cMetric]);
      showTip(`<div class="tip-title">${STEPS[j].label}</div><div style="margin-bottom:4px"><b>${tops[j].toFixed(1)}%</b> &middot; ${nf(totVal)} of ${nf(natTot)} ${cMetric === 'c' ? 'counties' : 'people'}</div>${rows}`, ev);
    });
    hit.addEventListener('mouseleave', () => {
      guide.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip();
    });
    hit.addEventListener('click', (ev) => {
      clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '&#9654;';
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
      .sort((a, b) => (cMetric === 'c' ? (b.vis - a.vis || b.pct - a.pct) : (b.pct - a.pct || b.vis - a.vis)) || (a.st < b.st ? -1 : 1));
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
      hit.addEventListener('mouseenter', () => bg.setAttribute('fill', '#f4f3ee'));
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
      return lv < 0 ? { fillOpacity: 0, opacity: 0, weight: 0 } : { fillColor: LEVELS[lv].color, fillOpacity: 0.82, color: '#5b6475', weight: 0.45, opacity: 0.6 };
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

  $('c-slider').addEventListener('input', (e) => { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '&#9654;'; updateCounties(+e.target.value); });
  $('c-play').addEventListener('click', () => {
    if (cTimer) { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '&#9654;'; return; }
    if (cIdx >= STEPS.length - 1) updateCounties(0);
    $('c-play').innerHTML = '&#10074;&#10074;';
    cTimer = setInterval(() => {
      if (cIdx >= STEPS.length - 1) { clearInterval(cTimer); cTimer = null; $('c-play').innerHTML = '&#9654;'; return; }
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
  const F = flightData.flights.slice().sort((a, b) => (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0));
  const ARCS = flightData.arcs;
  const AP = flightData.airports;
  const AC = flightData.airlineColors;
  const PER = flightData.periods || [];
  const HUBS = flightData.hubs || [];

  const cityOf = (code) => (AP[code] ? AP[code].l : code);
  const realCity = (code) => (AP[code] ? AP[code].c : code);
  const perIdx = (y) => PER.findIndex((p) => y >= p.lo && y <= p.hi);
  const parseDateUTC = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };

  // Client-side great-circle arc + haversine distance for itinerary O&D pairs not in ARCS
  const dynArcCache = {};
  function getArc(a, b) {
    if (ARCS[`${a}|${b}`]) return ARCS[`${a}|${b}`];
    if (ARCS[`${b}|${a}`]) return ARCS[`${b}|${a}`];
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (dynArcCache[k]) return dynArcCache[k];
    const p1 = AP[a], p2 = AP[b];
    if (!p1 || !p2) return null;
    const toR = Math.PI / 180, toD = 180 / Math.PI;
    const la1 = p1.lat * toR, lo1 = p1.lon * toR, la2 = p2.lat * toR, lo2 = p2.lon * toR;
    const d = 2 * Math.asin(Math.sqrt(
      Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2
    ));
    const miles = Math.round(d * 3958.756);
    const steps = Math.max(16, Math.min(72, Math.round(miles / 120)));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      if (d < 1e-6) { pts.push([p1.lon, p1.lat]); continue; }
      const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
      const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
      const z = A * Math.sin(la1) + B * Math.sin(la2);
      pts.push([Math.atan2(y, x) * toD, Math.atan2(z, Math.hypot(x, y)) * toD]);
    }
    const segs = [[]];
    for (let i = 0; i < pts.length; i++) {
      if (i > 0 && Math.abs(pts[i][0] - pts[i - 1][0]) > 180) segs.push([]);
      segs[segs.length - 1].push(pts[i]);
    }
    return (dynArcCache[k] = { s: segs, m: miles });
  }

  // Orient an arc's [lat, lon] segments strictly from `fromCode` -> `toCode`
  const orientedArcCache = {};
  function orientedArcLatLngs(fromCode, toCode) {
    const ck = `${fromCode}>${toCode}`;
    if (orientedArcCache[ck]) return orientedArcCache[ck];
    const arc = getArc(fromCode, toCode);
    if (!arc || !arc.s || !arc.s.length) return null;
    let segs = arc.s.map((seg) => seg.map(([lon, lat]) => [lat, lon]));
    const pFrom = AP[fromCode], pTo = AP[toCode];
    if (pFrom && pTo && segs[0].length) {
      const s0 = segs[0][0];
      const dFrom = (s0[0] - pFrom.lat) ** 2 + (s0[1] - pFrom.lon) ** 2;
      const dTo = (s0[0] - pTo.lat) ** 2 + (s0[1] - pTo.lon) ** 2;
      if (dTo < dFrom) {
        segs = segs.slice().reverse().map((seg) => seg.slice().reverse());
      }
    }
    return (orientedArcCache[ck] = segs);
  }

  // Smoothly slice a multi-segment polyline (handles antimeridian splits)
  function sliceMultiSeg(segs, frac) {
    if (!segs || !segs.length || frac <= 0) return { segs: [], head: null };
    if (frac >= 1) {
      const lastSeg = segs[segs.length - 1];
      return { segs, head: lastSeg[lastSeg.length - 1] };
    }
    let totalSteps = 0;
    segs.forEach((s) => { totalSteps += Math.max(0, s.length - 1); });
    if (totalSteps <= 0) return { segs, head: segs[0][0] || null };
    let target = frac * totalSteps;
    const out = [];
    let head = segs[0][0];
    for (let si = 0; si < segs.length; si++) {
      const s = segs[si];
      const steps = Math.max(0, s.length - 1);
      if (target >= steps) {
        out.push(s);
        head = s[s.length - 1];
        target -= steps;
        if (target <= 1e-9) break;
      } else {
        const idx = Math.floor(target), rem = target - idx;
        const part = s.slice(0, idx + 1);
        if (idx < s.length - 1 && rem > 0) {
          const a = s[idx], b = s[idx + 1];
          head = [a[0] + (b[0] - a[0]) * rem, a[1] + (b[1] - a[1]) * rem];
          part.push(head);
        } else {
          head = part[part.length - 1];
        }
        out.push(part);
        break;
      }
    }
    return { segs: out, head };
  }

  // Approved 1-stop connections: date1|from1|to1>date2|from2|to2
  const ITIN_PAIRS = new Set([
    '2009-06-13|HKG|JFK>2009-06-13|JFK|PWM',
    '2013-12-24|EWR|SEA>2013-12-24|SEA|OGG',
    '2015-02-14|EWR|IAH>2015-02-15|IAH|CUN',
    '2017-02-15|JFK|LAX>2017-02-15|LAX|MEL',
    '2017-02-24|SYD|LAX>2017-02-24|LAX|JFK',
    '2022-01-09|MSY|ATL>2022-01-09|ATL|EWR',
    '2022-03-05|IAD|JFK>2022-03-05|JFK|DUB',
    '2022-03-14|CPH|CDG>2022-03-14|CDG|IAD',
    '2024-05-24|PHX|DEN>2024-05-24|DEN|IAD',
    '2024-05-30|JFK|LHR>2024-05-31|LGW|BOD',
    '2024-06-26|DUB|BOS>2024-06-26|BOS|LGA',
    '2024-07-04|JFK|DFW>2024-07-04|DFW|PHX',
    '2024-11-25|LGA|DFW>2024-11-25|DFW|PHX',
    '2024-12-24|JFK|BOS>2024-12-24|BOS|PHX',
    '2025-02-17|ORD|IAD>2025-02-17|IAD|LGA',
    '2025-03-04|PHX|IAD>2025-03-04|IAD|LGA',
    '2025-07-19|JFK|RDU>2025-07-19|RDU|FLL',
    '2025-09-07|BNA|JFK>2025-09-07|JFK|PWM',
    '2025-09-27|ACK|JFK>2025-09-27|JFK|PHX',
    '2025-10-20|DUB|JFK>2025-10-20|JFK|DCA',
    '2025-11-23|LGA|STL>2025-11-23|STL|PHX',
    '2025-11-28|PHX|BOS>2025-11-28|BOS|LGA',
    '2026-05-23|LGA|BOS>2026-05-23|BOS|SFO',
    '2026-08-15|SCF|SMO>2026-08-15|LAX|EWR',
    '2026-08-28|LGA|CLT>2026-08-28|CLT|MSP',
    '2026-08-30|MSP|STL>2026-08-30|STL|LGA',
    '2026-09-06|LGW|BOS>2026-09-06|BOS|JFK',
    '2026-10-27|JFK|BOS>2026-10-27|BOS|CDG',
    '2026-11-08|DCA|BOS>2026-11-08|BOS|JFK',
    '2026-11-27|PHX|FLL>2026-11-28|FLL|BDL',
    '2026-12-22|LGA|FLL>2026-12-22|FLL|PHX',
    '2027-02-07|JFK|SFO>2027-02-07|SFO|OGG',
  ]);

  const segMiles = (f) => (getArc(f[6], f[7])?.m || 0);
  const flightMiles = segMiles;

  // Build normalized records for both Segments and Itineraries
  const SEG_ITEMS = F.map((f, idx) => ({
    id: `s-${idx}`,
    year: f[0],
    ms: parseDateUTC(f[4]),
    date: f[4],
    from: f[2],
    to: f[3],
    arcA: f[6],
    arcB: f[7],
    airline: f[1],
    code: f[8],
    eq: f[5] || '—',
    miles: segMiles(f),
    via: null,
    legs: [f],
  }));

  const ITIN_ITEMS = [];
  for (let i = 0; i < F.length; i++) {
    const f1 = F[i], f2 = F[i + 1];
    const pairKey = f2 ? `${f1[4]}|${f1[2]}|${f1[3]}>${f2[4]}|${f2[2]}|${f2[3]}` : '';
    if (f2 && ITIN_PAIRS.has(pairKey)) {
      const m1 = segMiles(f1), m2 = segMiles(f2);
      const main = m2 > m1 ? f2 : f1;
      const via = f1[3] === f2[2] ? f1[3] : `${f1[3]}/${f2[2]}`;
      const a1 = f1[2] < f2[3] ? f1[2] : f2[3];
      const a2 = f1[2] < f2[3] ? f2[3] : f1[2];
      ITIN_ITEMS.push({
        id: `i-${ITIN_ITEMS.length}`,
        year: f1[0],
        ms: parseDateUTC(f1[4]),
        date: f1[4],
        from: f1[2],
        to: f2[3],
        arcA: a1,
        arcB: a2,
        airline: main[1],
        code: main[8],
        eq: main[5] || '—',
        miles: m1 + m2,
        via,
        legs: [f1, f2],
      });
      i++;
    } else {
      ITIN_ITEMS.push({ ...SEG_ITEMS[i], id: `i-${ITIN_ITEMS.length}` });
    }
  }

  // Timeline bounds & variable-speed pacing
  const yearsAll = [...new Set(F.map((f) => f[0]))].sort((a, b) => a - b);
  const yMin = yearsAll[0], yMax = yearsAll[yearsAll.length - 1];
  const F_MS_PER_DAY = 86400000;
  const F_START_MS = parseDateUTC(F[0][4]);
  const F_END_MS = parseDateUTC(F[F.length - 1][4]);
  const F_TOTAL_MS = Math.max(1, F_END_MS - F_START_MS);
  const F_SPLIT_2016 = Date.UTC(2016, 0, 1);
  const F_SPLIT_2024 = Date.UTC(2024, 0, 1);
  const F_FADE_MS = 450;
  const F_CONN_GAP_MS = 35;
  const fTravelMs = (miles, simMs) => {
    const base = Math.max(280, minMax(240 + Math.sqrt(miles || 500) * 4.5, 280, 580));
    if (simMs < F_SPLIT_2016) return base * 0.62;
    if (simMs < F_SPLIT_2024) return base * 0.82;
    return base;
  };
  const minMax = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const sameFlightArea = (a, b) => a === b || cityOf(a) === cityOf(b);

  let fView = 'segments'; // 'segments' (default) | 'itineraries'
  let fYearMetric = 'count'; // 'count' | 'miles'
  let fSimMs = F_END_MS;
  let fPlaying = false;
  let fLastFrame = null;
  let fLaunchIdx = -1;
  let fPulses = [];
  let fArrivedIds = null; // non-null only while actively animating
  let fLastArrWall = 0;
  let fLastLaunchedItem = null;
  let fLastChartsWall = 0;

  const fState = { air: '', apt: '', eq: '' };
  let fMode = 'airline', fTopShown = 10;
  let rtMode = 'airport', rtShown = 15;
  let hubMode = 'a';
  let perMode = 'airline';

  const activeItems = () => (fView === 'itineraries' ? ITIN_ITEMS : SEG_ITEMS);
  const unitLabel = (n, cap) => {
    const w = fView === 'itineraries' ? (n === 1 ? 'itinerary' : 'itineraries') : (n === 1 ? 'segment' : 'segments');
    return cap ? w[0].toUpperCase() + w.slice(1) : w;
  };

  // Global airport/city popularity for consistent route orientation
  const popA = {}, popC = {};
  F.forEach((f) => {
    [f[2], f[3]].forEach((code) => {
      popA[code] = (popA[code] || 0) + 1;
      const c = cityOf(code);
      popC[c] = (popC[c] || 0) + 1;
    });
  });

  flightMap = L.map('flight-map', { preferCanvas: true, minZoom: 2 }).setView([39.5, -96], 4);
  L.tileLayer(TILES, { attribution: ATTR }).addTo(flightMap);

  // Dedicated high-z panes for animated flight pulses & leading dots
  const fPulsePane = flightMap.createPane('fPulsePane');
  fPulsePane.style.zIndex = '640';
  fPulsePane.style.pointerEvents = 'none';
  const fDotPane = flightMap.createPane('fDotPane');
  fDotPane.style.zIndex = '660';
  fDotPane.style.pointerEvents = 'none';

  const routeLayer = L.layerGroup().addTo(flightMap);
  const airportLayer = L.layerGroup().addTo(flightMap);
  const fPulseLayer = L.layerGroup().addTo(flightMap);
  const fDotLayer = L.layerGroup().addTo(flightMap);

  const LEGEND_MAJOR = [
    ['American', 'AAL'], ['JetBlue', 'JBU'], ['United', 'UAL'], ['Delta', 'DAL'], ['Southwest', 'SWA'],
  ];
  $('f-map-legend').innerHTML = '<b>Carriers</b>' + LEGEND_MAJOR
    .filter(([, c]) => flightData.codeColors[c])
    .map(([name, c]) => `<div><i style="background:${flightData.codeColors[c]}"></i>${name}</div>`).join('');

  // Populate filter dropdowns
  $('flt-air').innerHTML = '<option value="">All airlines</option>' +
    Object.keys(AC).sort().map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
  const METRO_GROUPS = {
    NYC: { label: 'New York Area', codes: ['JFK', 'LGA', 'EWR'] },
    WAS: { label: 'Washington, D.C. Area', codes: ['DCA', 'IAD', 'BWI'] },
    LON: { label: 'London Area', codes: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'] },
    PAR: { label: 'Paris Area', codes: ['CDG', 'ORY', 'BVA'] },
  };
  const metroOpts = Object.entries(METRO_GROUPS)
    .map(([k, g]) => `<option value="${k}">${k} — ${g.label}</option>`).join('');
  const aptOpts = Object.keys(AP).sort()
    .map((c) => `<option value="${esc(c)}">${esc(c)} — ${esc(AP[c].c)}</option>`).join('');
  $('flt-apt').innerHTML = `<option value="">All airports</option><optgroup label="Metro areas">${metroOpts}</optgroup><optgroup label="Airports">${aptOpts}</optgroup>`;
  const eqList = [...new Set(F.map((f) => f[5]).filter((e) => e && e !== '—'))].sort();
  $('flt-eq').innerHTML = '<option value="">All aircraft</option>' +
    eqList.map((e) => `<option value="${esc(e)}">${esc(e)}</option>`).join('');

  if (PER.length) {
    $('lg-period').innerHTML = PER.map((p) => `<span><i style="background:${p.color}"></i>${esc(p.label)}</span>`).join('');
  }
  if (HUBS.length) $('hub-card').style.display = 'block';

  const matchesApt = (item) => {
    if (!fState.apt) return true;
    const grp = METRO_GROUPS[fState.apt];
    if (grp) return grp.codes.includes(item.from) || grp.codes.includes(item.to);
    return item.from === fState.apt || item.to === fState.apt;
  };
  const filteredFlightsAllTime = () => activeItems().filter((it) =>
    (!fState.air || it.legs.some((l) => l[1] === fState.air)) &&
    matchesApt(it) &&
    (!fState.eq || it.legs.some((l) => l[5] === fState.eq))
  );
  const filteredFlights = () => {
    const base = filteredFlightsAllTime();
    if (fArrivedIds !== null) return base.filter((it) => fArrivedIds.has(it.id));
    return base.filter((it) => it.ms <= fSimMs);
  };

  function clearFlightPulses() {
    fPulseLayer.clearLayers();
    fDotLayer.clearLayers();
    fPulses = [];
    fLastArrWall = 0;
    fLastLaunchedItem = null;
  }

  function stopFlightPlay() {
    fPlaying = false;
    fArrivedIds = null;
    clearFlightPulses();
    $('f-play').innerHTML = '&#9654;';
  }

  function setFlightFilter(patch) {
    stopFlightPlay();
    Object.assign(fState, patch);
    $('flt-air').value = fState.air;
    $('flt-apt').value = fState.apt;
    $('flt-eq').value = fState.eq;
    fTopShown = 10;
    rtShown = 15;
    renderFlights();
  }

  function routeHistoryTable(hist) {
    const sorted = hist.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const shown = sorted.slice(0, MAX_TIP_ROWS);
    let body = shown.map((it) => {
      const rt = it.via ? `${esc(it.from)} &rarr; ${esc(it.via)} &rarr; ${esc(it.to)}` : `${esc(it.from)} &rarr; ${esc(it.to)}`;
      const carriers = [...new Set(it.legs.map((l) => l[1]))].join(' / ');
      const eqs = [...new Set(it.legs.map((l) => l[5]).filter((e) => e && e !== '—'))].join(' / ') || '—';
      return `<tr><td>${fmtDate(it.date)}</td><td>${rt}</td><td>${esc(carriers)}</td><td>${esc(eqs)}</td></tr>`;
    }).join('');
    const extra = sorted.length - shown.length;
    if (extra > 0) body += `<tr><td colspan="4" class="tip-more">+ ${extra} earlier ${unitLabel(extra)}</td></tr>`;
    return `<table class="tip-table"><tr><th>Date</th><th>Route</th><th>Carrier</th><th>Equipment</th></tr>${body}</table>`;
  }

  function airportDonutHtml(code, airShares) {
    let entries = Object.entries(airShares).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    if (entries.length > 6) {
      const otherSum = entries.slice(6).reduce((a, [, n]) => a + n, 0);
      entries = entries.slice(0, 6);
      entries.push(['Other', otherSum]);
    }
    const total = entries.reduce((a, [, n]) => a + n, 0) || 1;
    let acc = 0;
    const stops = [], legend = [];
    entries.forEach(([name, n], i) => {
      const col = name === 'Other' ? '#9aa0a6' : (AC[name] || genColor(i));
      const a = (acc / total) * 100, b = ((acc + n) / total) * 100;
      stops.push(`${col} ${a.toFixed(2)}% ${b.toFixed(2)}%`);
      legend.push(`<div><span class="dot" style="background:${col}"></span>${esc(name)} <span class="mut">${n}</span></div>`);
      acc += n;
    });
    const isActive = fState.apt === code;
    return `<div class="donut-title">Airline share at ${esc(code)}</div>` +
           `<div class="donut-wrap"><div class="donut" style="background:conic-gradient(${stops.join(', ')})"></div>` +
           `<div class="donut-legend">${legend.join('')}</div></div>` +
           `<button class="popup-filter-btn" data-ap-filter="${esc(code)}">${isActive ? `Clear ${esc(code)} filter` : `Filter to ${esc(code)}`}</button>`;
  }

  function drawFlightMap(FL) {
    routeLayer.clearLayers();
    airportLayer.clearLayers();

    const routes = {}, apStats = {};
    FL.forEach((it) => {
      const k = `${it.arcA}|${it.arcB}`;
      const r = routes[k] || (routes[k] = { a1: it.arcA, a2: it.arcB, n: 0, lastDate: '', lastCode: it.code, hist: [] });
      r.n++;
      if (it.date >= r.lastDate) { r.lastDate = it.date; r.lastCode = it.code; }
      r.hist.push(it);

      [it.from, it.to].forEach((code) => {
        const s = apStats[code] || (apStats[code] = { n: 0, first: it.date, last: it.date, arr: {}, dep: {}, air: {}, eq: {} });
        s.n++;
        if (it.date < s.first) s.first = it.date;
        if (it.date > s.last) s.last = it.date;
        s.air[it.airline] = (s.air[it.airline] || 0) + 1;
        if (it.eq && it.eq !== '—') s.eq[it.eq] = (s.eq[it.eq] || 0) + 1;
      });
      apStats[it.to].arr[it.from] = (apStats[it.to].arr[it.from] || 0) + 1;
      apStats[it.from].dep[it.to] = (apStats[it.from].dep[it.to] || 0) + 1;
    });

    Object.values(routes).sort((a, b) => a.n - b.n).forEach((r) => {
      const arc = getArc(r.a1, r.a2);
      if (!arc) return;
      const color = flightData.codeColors[r.lastCode] || flightData.defaultColor;
      const weight = Math.min(5.5, 1.8 + 0.5 * Math.log2(r.n));
      const latlngs = arc.s.map((seg) => seg.map(([lon, lat]) => [lat, lon]));
      const vis = L.polyline(latlngs, { color, weight, opacity: 0.78, interactive: false }).addTo(routeLayer);
      const hit = L.polyline(latlngs, { color, weight: Math.max(16, weight + 12), opacity: 0, interactive: true }).addTo(routeLayer);
      hit.on('mouseover', () => { vis.setStyle({ weight: weight + 2.5, opacity: 1 }); vis.bringToFront(); airportLayer.eachLayer((m) => m.bringToFront()); });
      hit.on('mouseout', () => vis.setStyle({ weight, opacity: 0.78 }));
      hit.bindTooltip(
        `<div class="tip-title">${esc(r.a1)} &ndash; ${esc(r.a2)}</div>` +
        `<div class="tip-sub">${esc(realCity(r.a1))} &ndash; ${esc(realCity(r.a2))}</div>` +
        `<div class="tip-line"><b>Direct distance:</b> ${nf(arc.m)} miles &middot; <b>Times flown:</b> ${r.n}</div>` +
        routeHistoryTable(r.hist),
        { sticky: true }
      );
    });

    Object.entries(apStats).forEach(([code, s]) => {
      const a = AP[code];
      if (!a) return;
      const active = fState.apt === code || Boolean(METRO_GROUPS[fState.apt]?.codes.includes(code));
      const marker = L.circleMarker([a.lat, a.lon], {
        radius: Math.min(10, 3.5 + 1.2 * Math.log1p(s.n)),
        color: active ? '#1b4b8a' : '#fff',
        weight: active ? 2.5 : 1.5,
        fillColor: active ? '#1b4b8a' : '#161614',
        fillOpacity: 0.95,
      });
      marker.bindTooltip(
        `<div class="tip-title">${esc(a.n)} (${esc(code)})</div>` +
        `<div class="tip-sub">${esc(a.c)}</div>` +
        `<div class="tip-line"><b>Times visited:</b> ${s.n}</div>` +
        `<div class="tip-line"><b>First visited:</b> ${fmtDate(s.first)} &middot; <b>Last:</b> ${fmtDate(s.last)}</div>` +
        `<div class="tip-line"><b>Arriving from:</b> ${esc(rankedStr(s.arr, 12))}</div>` +
        `<div class="tip-line"><b>Departing to:</b> ${esc(rankedStr(s.dep, 12))}</div>` +
        (Object.keys(s.eq).length ? `<div class="tip-line"><b>Top aircraft:</b> ${esc(rankedStr(s.eq, 3))}</div>` : ''),
        { sticky: false }
      );
      marker.bindPopup(() => airportDonutHtml(code, s.air), { maxWidth: 300 });
      marker.on('popupopen', (ev) => {
        const btn = ev.popup.getElement()?.querySelector('[data-ap-filter]');
        if (btn) {
          btn.addEventListener('click', () => {
            flightMap.closePopup();
            setFlightFilter({ apt: fState.apt === code ? '' : code });
          });
        }
      });
      marker.addTo(airportLayer);
    });
  }

  function yearKey(it) {
    if (fMode === 'airline') return it.airline;
    if (fMode === 'city') return cityOf(it.from);
    return it.eq || '—';
  }

  function drawFlightYear(FL) {
    const svg = $('ch-f-year'); clear(svg);
    const curMaxY = new Date(fSimMs).getUTCFullYear();
    const YEARS = [];
    for (let y = yMin; y <= curMaxY; y++) YEARS.push(y);
    const isMiles = fYearMetric === 'miles';

    const tot = {}, cnt = {}, cell = {};
    FL.forEach((it) => {
      const k = yearKey(it);
      const v = isMiles ? it.miles : 1;
      tot[k] = (tot[k] || 0) + v;
      cnt[k] = (cnt[k] || 0) + 1;
      (cell[k] || (cell[k] = {}))[it.year] = ((cell[k] || {})[it.year] || 0) + v;
    });
    const names = Object.keys(tot).sort((a, b) => tot[b] - tot[a] || (a < b ? -1 : 1));
    const big = names.filter((n) => cnt[n] > OTHER_MAX_YEAR);
    const small = names.filter((n) => cnt[n] <= OTHER_MAX_YEAR);
    const series = big.map((n, i) => ({
      name: n,
      color: fMode === 'airline' ? (AC[n] || genColor(i)) : genColor(i),
      vals: YEARS.map((y) => cell[n][y] || 0),
    }));
    if (small.length) {
      series.push({
        name: 'Other', color: '#a8a7a1', other: true,
        vals: YEARS.map((y) => small.reduce((a, n) => a + (cell[n][y] || 0), 0)),
        members: (y) => small.filter((n) => cell[n][y]).map((n) => (
          isMiles ? `${n} (${nf(cell[n][y])} mi)` : n + (cell[n][y] > 1 ? ` ×${cell[n][y]}` : '')
        )),
      });
    }
    $('lg-year').innerHTML = series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');

    const W = svg.parentNode.clientWidth || 960, H = 300, m = { l: isMiles ? 44 : 38, r: 12, t: 18, b: 28 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const tots = YEARS.map((_, i) => series.reduce((a, s) => a + s.vals[i], 0));
    const maxV = Math.max(1, ...tots), step = niceStep(maxV), top = Math.max(step, Math.ceil(maxV / step) * step);
    const band = iw / YEARS.length, bw = Math.min(44, band * 0.72);
    const X = (i) => m.l + band * (i + 0.5);
    const Y = (v) => m.t + ih - (v / top) * ih;

    for (let v = 0; v <= top; v += step) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: '#e8e7e2' }, svg);
      el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = isMiles ? (v === 0 ? '0' : fmtCompact(v)) : v;
    }
    const every = band >= 32 ? 1 : (band >= 18 ? 2 : 4);
    YEARS.forEach((y, i) => {
      if (i % every === 0) el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle' }, svg).textContent = y;
      let acc = 0;
      series.forEach((s) => {
        const v = s.vals[i]; if (!v) return;
        const r = el('rect', { x: X(i) - bw / 2, y: Y(acc + v), width: bw, height: Y(acc) - Y(acc + v), fill: s.color, stroke: '#fcfcfa', 'stroke-width': 0.6 }, svg);
        acc += v;
        r.addEventListener('mouseenter', () => { r.setAttribute('stroke', '#161614'); r.setAttribute('stroke-width', 1.4); });
        r.addEventListener('mouseleave', () => { r.setAttribute('stroke', '#fcfcfa'); r.setAttribute('stroke-width', 0.6); hideTip(); });
        r.addEventListener('mousemove', (ev) => {
          const total = tots[i];
          const rows = series.filter((x) => x.vals[i] > 0).sort((a, b) => (a.other ? 1 : b.other ? -1 : b.vals[i] - a.vals[i]));
          let h = `<div class="tip-title">${y} &mdash; ${nf(total)} ${isMiles ? 'mi' : unitLabel(total)}</div>`;
          rows.forEach((x) => {
            const mem = x.other ? x.members(y) : null;
            const valStr = isMiles ? `${nf(x.vals[i])} mi` : nf(x.vals[i]);
            h += tipRow(x.color, x.other ? `Other (${mem.length})` : x.name, valStr, `(${Math.round(x.vals[i] / total * 100)}%)`, x.name === s.name);
            if (x.other) h += `<div class="tip-note">${listNames(mem, MAX_OTHER_LIST)}</div>`;
          });
          showTip(h, ev);
        });
      });
      if (band >= 26 && tots[i]) el('text', { x: X(i), y: Y(tots[i]) - 5, 'text-anchor': 'middle' }, svg).textContent = isMiles ? fmtCompact(tots[i]) : tots[i];
    });
  }

  function topItems(FL) {
    const mapObj = {};
    FL.forEach((it) => {
      const k = yearKey(it);
      const r = mapObj[k] || (mapObj[k] = { key: k, n: 0, mi: 0, first: it.date, last: it.date, air: {}, codes: {}, depCodes: {} });
      r.n++;
      r.mi += it.miles;
      if (it.date < r.first) r.first = it.date;
      if (it.date > r.last) r.last = it.date;
      r.air[it.airline] = (r.air[it.airline] || 0) + 1;
      r.codes[it.from] = (r.codes[it.from] || 0) + 1;
      r.codes[it.to] = (r.codes[it.to] || 0) + 1;
      r.depCodes[it.from] = 1;
    });
    return Object.values(mapObj).sort((a, b) => (
      fYearMetric === 'miles'
        ? (b.mi - a.mi || b.n - a.n || (a.key < b.key ? -1 : 1))
        : (b.n - a.n || b.mi - a.mi || (a.key < b.key ? -1 : 1))
    ));
  }

  function drawFlightTopTable(FL) {
    const rows = topItems(FL), shown = rows.slice(0, fTopShown);
    const isMiles = fYearMetric === 'miles';
    const maxV = isMiles ? (rows[0]?.mi || 1) : (rows[0]?.n || 1);
    if (!rows.length) {
      $('f-top-table').innerHTML = `<tbody><tr><td class="empty">No ${unitLabel(2)} match the current filters.</td></tr></tbody>`;
      $('f-top-more').style.display = 'none';
      return;
    }
    const col1 = fMode === 'airline' ? 'Airline' : (fMode === 'city' ? 'Departure city' : 'Aircraft');
    const colExtra = fMode === 'airline' ? 'Top airport' : 'Top airline';
    const colCnt = unitLabel(2, true);
    let h = `<thead><tr><th>#</th><th>${col1}</th>` +
            (isMiles ? `<th>Miles</th><th class="num">${colCnt}</th>` : `<th>${colCnt}</th><th class="num">Miles</th>`) +
            `<th>First</th><th>Last</th><th>${colExtra}</th></tr></thead><tbody>`;
    shown.forEach((r, i) => {
      const color = fMode === 'airline' ? (AC[r.key] || genColor(i)) : genColor(i);
      const sub = fMode === 'city' ? `<div class="sub">${esc(Object.keys(r.depCodes).sort().join(', '))}</div>` : '';
      const extra = fMode === 'airline' ? topKey(r.codes) : topKey(r.air);
      const canClick = fMode === 'airline' || (fMode === 'aircraft' && r.key !== '—');
      const barW = Math.max(3, Math.round((isMiles ? r.mi : r.n) / maxV * 80));
      const metricCells = isMiles
        ? `<td class="flights"><b>${nf(r.mi)}</b><span class="rt-bar" style="width:${barW}px"></span></td><td class="num">${nf(r.n)}</td>`
        : `<td class="flights"><b>${r.n}</b><span class="rt-bar" style="width:${barW}px"></span></td><td class="num">${nf(r.mi)}</td>`;
      h += `<tr class="${canClick ? 'clickable' : ''}" data-top-key="${esc(r.key)}">` +
           `<td class="rk">${i + 1}</td>` +
           `<td><span class="dot" style="background:${color}"></span><b>${esc(r.key)}</b>${sub}</td>` +
           metricCells +
           `<td>${fmtDate(r.first)}</td><td>${fmtDate(r.last)}</td>` +
           `<td>${esc(extra)}</td></tr>`;
    });
    $('f-top-table').innerHTML = h + '</tbody>';
    if (fMode === 'airline' || fMode === 'aircraft') {
      $('f-top-table').querySelectorAll('tr.clickable').forEach((tr) => {
        tr.addEventListener('click', () => {
          const k = tr.dataset.topKey;
          if (fMode === 'airline') setFlightFilter({ air: fState.air === k ? '' : k });
          else setFlightFilter({ eq: fState.eq === k ? '' : k });
        });
      });
    }
    const left = rows.length - shown.length;
    $('f-top-more').style.display = rows.length > 10 ? 'block' : 'none';
    $('f-top-more').textContent = left > 0 ? `Show ${Math.min(left, 10)} more (${left} left)` : 'Show fewer';
  }

  function routePairs(FL) {
    const keyOf = rtMode === 'airport' ? (c) => c : cityOf;
    const pop = rtMode === 'airport' ? popA : popC;
    const mapObj = {};
    FL.forEach((it) => {
      const a = keyOf(it.from), b = keyOf(it.to);
      if (a === b) return;
      const first = (pop[a] > pop[b] || (pop[a] === pop[b] && a < b)) ? a : b;
      const second = first === a ? b : a;
      const k = `${first} ${second}`;
      const r = mapObj[k] || (mapObj[k] = { a: first, b: second, n: 0, ab: 0, ba: 0, mi: getArc(it.from, it.to)?.m || 0, first: it.date, last: it.date, air: {}, eq: {}, codes: {} });
      r.n++;
      if (a === first) r.ab++; else r.ba++;
      if (it.date < r.first) r.first = it.date;
      if (it.date > r.last) r.last = it.date;
      r.air[it.airline] = (r.air[it.airline] || 0) + 1;
      if (it.eq && it.eq !== '—') r.eq[it.eq] = (r.eq[it.eq] || 0) + 1;
      r.codes[it.from] = 1; r.codes[it.to] = 1;
    });
    return Object.values(mapObj).sort((x, y) => y.n - x.n || ((x.a + x.b) < (y.a + y.b) ? -1 : 1));
  }

  function drawRoutesTable(FL) {
    const rows = routePairs(FL), shown = rows.slice(0, rtShown), maxN = rows[0]?.n || 1;
    if (!rows.length) {
      $('rt-table').innerHTML = '<tbody><tr><td class="empty">No routes match the current filters.</td></tr></tbody>';
      $('rt-more').style.display = 'none';
      return;
    }
    const colCnt = unitLabel(2, true);
    let h = `<thead><tr><th>#</th><th>Route</th><th>${colCnt}</th><th class="num" title="first-to-second / second-to-first">Split</th>` +
            '<th class="num">Distance</th><th>First</th><th>Last</th><th>Top airline</th><th>Top aircraft</th></tr></thead><tbody>';
    shown.forEach((r, i) => {
      const sub = rtMode === 'airport' ? `${realCity(r.a)} – ${realCity(r.b)}` : Object.keys(r.codes).sort().join(', ');
      const splitTip = `${r.a} → ${r.b}: ${r.ab} · ${r.b} → ${r.a}: ${r.ba}`;
      h += `<tr><td class="rk">${i + 1}</td>` +
           `<td><b>${esc(r.a)} &ndash; ${esc(r.b)}</b><div class="sub">${esc(sub)}</div></td>` +
           `<td class="flights"><b>${r.n}</b><span class="rt-bar" style="width:${Math.max(3, Math.round(r.n / maxN * 75))}px"></span></td>` +
           `<td class="num" title="${esc(splitTip)}">${r.ab} / ${r.ba}</td>` +
           `<td class="num">${r.mi ? `${nf(r.mi)} mi` : '—'}</td>` +
           `<td>${fmtDate(r.first)}</td><td>${fmtDate(r.last)}</td>` +
           `<td>${esc(topKey(r.air))}</td><td>${esc(topKey(r.eq))}</td></tr>`;
    });
    $('rt-table').innerHTML = h + '</tbody>';
    const left = rows.length - shown.length;
    $('rt-more').style.display = rows.length > 15 ? 'block' : 'none';
    $('rt-more').textContent = left > 0 ? `Show ${Math.min(left, 15)} more (${left} left)` : 'Show fewer';
  }

  const HUB_GROUPS = [
    { k: 'L', label: 'Large hubs', color: '#0a2f6b' },
    { k: 'M', label: 'Medium hubs', color: '#2f7de1' },
    { k: 'S', label: 'Small hubs', color: '#6cc0f5' },
    { k: 'ALL', label: 'All hubs', color: '#161614', dashed: true },
  ];
  const mil = (n) => `${(n / 1e6).toFixed(1)}M`;

  function drawHubs(FL) {
    if (!HUBS.length || !$('ch-hub')) return;
    const curMaxY = new Date(fSimMs).getUTCFullYear();
    const YEARS = [];
    for (let y = yMin; y <= curMaxY; y++) YEARS.push(y);

    const hubTot = {}, hubCum = {}, hubNew = YEARS.map(() => []), firstYear = {};
    HUB_GROUPS.forEach((g) => {
      hubTot[g.k] = { a: 0, e: 0 };
      hubCum[g.k] = YEARS.map(() => ({ a: 0, e: 0 }));
    });
    FL.forEach((it) => {
      [it.from, it.to].forEach((c) => { if (!(c in firstYear) || it.year < firstYear[c]) firstYear[c] = it.year; });
    });
    HUBS.forEach((h) => {
      const fy = firstYear[h.c];
      [h.h, 'ALL'].forEach((k) => {
        hubTot[k].a++; hubTot[k].e += h.e;
        if (fy === undefined) return;
        YEARS.forEach((y, i) => { if (y >= fy) { hubCum[k][i].a++; hubCum[k][i].e += h.e; } });
      });
      if (fy !== undefined) {
        const idx = YEARS.indexOf(fy);
        if (idx >= 0) hubNew[idx].push(h);
      }
    });
    hubNew.forEach((a) => a.sort((x, y) => y.e - x.e));
    const hubPct = (k, i, m) => (hubTot[k][m] ? (hubCum[k][i][m] / hubTot[k][m]) * 100 : 0);

    const last = YEARS.length - 1;
    $('hub-kpis').innerHTML = HUB_GROUPS.map((g) => {
      const t = hubTot[g.k], c = hubCum[g.k][last], pa = hubPct(g.k, last, 'a'), pe = hubPct(g.k, last, 'e');
      const big = hubMode === 'a' ? pa : pe;
      const l1 = hubMode === 'a' ? `${c.a} of ${t.a} airports` : `${mil(c.e)} of ${mil(t.e)} enplanements`;
      const l2 = hubMode === 'a' ? `${pe.toFixed(1)}% of CY23 enplanements` : `${pa.toFixed(1)}% of airports (${c.a} of ${t.a})`;
      return `<div class="kpi"><div class="kpi-l"><i style="background:${g.color}"></i>${g.label}</div>` +
             `<div class="kpi-v">${big.toFixed(1)}%</div><div class="kpi-s">${l1}<br>${l2}</div></div>`;
    }).join('');

    const svg = $('ch-hub'); clear(svg);
    const W = svg.parentNode.clientWidth || 960, H = 290, m = { l: 42, r: W < 560 ? 14 : 108, t: 14, b: 26 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b, n = YEARS.length;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const X = (i) => m.l + (n > 1 ? i / (n - 1) : 0.5) * iw;
    const Y = (v) => m.t + ih - (v / 100) * ih;

    [0, 25, 50, 75, 100].forEach((v) => {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: '#e8e7e2' }, svg);
      el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = `${v}%`;
    });
    const every = W < 520 ? 4 : 2;
    YEARS.forEach((y, i) => { if (i % every === 0) el('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, svg).textContent = y; });

    HUB_GROUPS.forEach((g) => {
      let d = '';
      YEARS.forEach((_, i) => { d += `${i ? 'L' : 'M'}${X(i)},${Y(hubPct(g.k, i, hubMode))}`; });
      const attrs = { d, fill: 'none', stroke: g.color, 'stroke-width': g.dashed ? 1.8 : 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
      if (g.dashed) attrs['stroke-dasharray'] = '5 4';
      el('path', attrs, svg);
    });

    if (m.r > 50) {
      const ends = HUB_GROUPS.map((g) => ({ g, y: Y(hubPct(g.k, n - 1, hubMode)) })).sort((a, b) => a.y - b.y);
      for (let q = 1; q < ends.length; q++) if (ends[q].y < ends[q - 1].y + 14) ends[q].y = ends[q - 1].y + 14;
      ends.forEach((e) => {
        const t = el('text', { x: W - m.r + 8, y: e.y + 4 }, svg);
        t.style.fill = e.g.color; t.style.fontWeight = 600;
        t.textContent = `${e.g.label.replace(' hubs', '')} ${hubPct(e.g.k, n - 1, hubMode).toFixed(0)}%`;
      });
    }

    const guide = el('line', { y1: m.t, y2: m.t + ih, stroke: '#161614', 'stroke-opacity': 0.35, visibility: 'hidden' }, svg);
    const dots = HUB_GROUPS.map((g) => el('circle', { r: 4, fill: '#fff', stroke: g.color, 'stroke-width': 2, visibility: 'hidden' }, svg));
    const hit = el('rect', { x: m.l, y: m.t, width: iw, height: ih, fill: 'transparent' }, svg);
    hit.addEventListener('mousemove', (ev) => {
      const r = svg.getBoundingClientRect();
      const vx = (ev.clientX - r.left) * (W / (r.width || W));
      const i = n > 1 ? Math.max(0, Math.min(n - 1, Math.round(((vx - m.l) / iw) * (n - 1)))) : 0;
      guide.setAttribute('x1', X(i)); guide.setAttribute('x2', X(i)); guide.setAttribute('visibility', 'visible');
      HUB_GROUPS.forEach((g, k) => {
        dots[k].setAttribute('cx', X(i)); dots[k].setAttribute('cy', Y(hubPct(g.k, i, hubMode)));
        dots[k].setAttribute('visibility', 'visible');
      });
      let h = `<div class="tip-title">${YEARS[i]}</div>`;
      HUB_GROUPS.forEach((g) => {
        const t = hubTot[g.k], c = hubCum[g.k][i];
        h += tipRow(g.color, g.label, `${hubPct(g.k, i, hubMode).toFixed(1)}%`,
          `(${hubMode === 'a' ? `${c.a} of ${t.a}` : `${mil(c.e)} of ${mil(t.e)}`})`, false);
      });
      if (hubNew[i].length) {
        h += `<div class="tip-note"><b>New:</b> ${listNames(hubNew[i].map((x) => `${x.c} (${x.h})`), MAX_OTHER_LIST)}</div>`;
      }
      showTip(h, ev);
    });
    hit.addEventListener('mouseleave', () => {
      guide.setAttribute('visibility', 'hidden');
      dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
      hideTip();
    });
  }

  function drawByPeriod(FL) {
    const svg = $('ch-period'); clear(svg);
    if (!PER.length) return;

    const cnt = {};
    FL.forEach((it) => {
      const p = perIdx(it.year);
      if (p < 0) return;
      if (perMode === 'airport') {
        [it.from, it.to].forEach((code) => {
          (cnt[code] || (cnt[code] = PER.map(() => 0)))[p]++;
        });
      } else {
        const k = perMode === 'airline' ? it.airline : (it.eq || '—');
        (cnt[k] || (cnt[k] = PER.map(() => 0)))[p]++;
      }
    });

    let cats = Object.keys(cnt).map((k) => ({ key: k, label: k, vals: cnt[k], total: sum(cnt[k]) }))
      .sort((a, b) => b.total - a.total || (a.key < b.key ? -1 : 1));

    if (perMode !== 'airline') {
      const big = cats.filter((c) => c.total > OTHER_MAX_PERIOD);
      const small = cats.filter((c) => c.total <= OTHER_MAX_PERIOD);
      if (small.length) {
        const vals = PER.map((_, p) => small.reduce((a, s) => a + s.vals[p], 0));
        big.push({ key: 'Other', label: 'Other', other: true, vals, total: sum(vals), members: small });
      }
      cats = big;
    }

    const W = svg.parentNode.clientWidth || 960, n = cats.length;
    if (!n) { svg.setAttribute('height', 40); return; }
    const m = { l: 40, r: 14, t: 14, b: 30 }, ih = 270;
    const iw = W - m.l - m.r, band = iw / n, bw = Math.min(58, band * 0.76);
    const maxLab = Math.max(...cats.map((c) => c.label.length));
    const rot = band < maxLab * 6.4 + 8;
    m.b = rot ? Math.min(125, Math.round(maxLab * 6.2 * 0.72) + 18) : 30;
    const H = m.t + ih + m.b;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const maxV = Math.max(1, ...cats.map((c) => c.total));
    const step = niceStep(maxV), top = Math.max(step, Math.ceil(maxV / step) * step);
    const X = (i) => m.l + band * (i + 0.5);
    const Y = (v) => m.t + ih - (v / top) * ih;

    for (let v = 0; v <= top; v += step) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: '#e8e7e2' }, svg);
      el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v;
    }

    const unitWord = perMode === 'airport' ? 'visits' : unitLabel(2);
    cats.forEach((c, i) => {
      let acc = 0;
      c.vals.forEach((v, p) => {
        if (!v) return;
        const r = el('rect', { x: X(i) - bw / 2, y: Y(acc + v), width: bw, height: Y(acc) - Y(acc + v), fill: PER[p].color, stroke: '#fcfcfa', 'stroke-width': 0.6 }, svg);
        acc += v;
        if (!c.other) r.style.cursor = 'pointer';
        r.addEventListener('mouseenter', () => { r.setAttribute('stroke', '#161614'); r.setAttribute('stroke-width', 1.4); });
        r.addEventListener('mouseleave', () => { r.setAttribute('stroke', '#fcfcfa'); r.setAttribute('stroke-width', 0.6); hideTip(); });
        r.addEventListener('mousemove', (ev) => {
          let title = c.label, sub = '';
          if (c.other) {
            title = `Other (${c.members.length})`;
          } else if (perMode === 'airport' && AP[c.key]) {
            title = `${AP[c.key].n} (${c.key})`;
            sub = AP[c.key].c;
          }
          let h = `<div class="tip-title">${esc(title)}</div>` +
                  (sub ? `<div class="tip-sub">${esc(sub)}</div>` : '') +
                  `<div class="tip-line"><b>${nf(c.total)}</b> ${unitWord}</div>`;
          for (let q = PER.length - 1; q >= 0; q--) {
            if (c.vals[q]) h += tipRow(PER[q].color, PER[q].label, c.vals[q], '', q === p);
          }
          if (c.other) {
            const mem = c.members.filter((a) => a.vals[p]).sort((a, b) => b.vals[p] - a.vals[p] || (a.key < b.key ? -1 : 1))
              .map((a) => `${a.key} (${a.vals[p]})`);
            h += `<div class="tip-note"><b>${PER[p].label}:</b> ${listNames(mem, MAX_OTHER_LIST)}</div>`;
          }
          showTip(h, ev);
        });
        if (!c.other) {
          r.addEventListener('click', () => {
            hideTip();
            if (perMode === 'airport' && AP[c.key]) {
              flightMap.setView([AP[c.key].lat, AP[c.key].lon], 8);
              $('flight-map').scrollIntoView({ behavior: 'smooth' });
            } else if (perMode === 'airline') {
              setFlightFilter({ air: fState.air === c.key ? '' : c.key });
            } else if (perMode === 'aircraft' && c.key !== '—') {
              setFlightFilter({ eq: fState.eq === c.key ? '' : c.key });
            }
          });
        }
      });
      const ty = m.t + ih + (rot ? 12 : 18), tx = X(i) + (rot ? 4 : 0);
      const t = el('text', rot ? { x: tx, y: ty, 'text-anchor': 'end', transform: `rotate(-45 ${tx} ${ty})` }
                               : { x: tx, y: ty, 'text-anchor': 'middle' }, svg);
      t.textContent = c.label;
    });
  }

  function updateFlightTimelineUI(FL) {
    const d = new Date(fSimMs);
    const allN = filteredFlightsAllTime().length;
    const miles = FL.reduce((a, it) => a + it.miles, 0);
    const apSet = new Set();
    const airSet = new Set();
    FL.forEach((it) => { apSet.add(it.from); apSet.add(it.to); airSet.add(it.airline); });

    $('f-yr').textContent = `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    $('f-slider').value = Math.max(0, Math.min(1, (fSimMs - F_START_MS) / F_TOTAL_MS));
    $('f-count').textContent = `${nf(FL.length)} of ${nf(allN)} ${unitLabel(allN)}`;
    $('f-sub').textContent = `${nf(miles)} mi · ${apSet.size} airports · ${airSet.size} airlines`;
    $('flt-summary').textContent = `${nf(FL.length)} ${unitLabel(FL.length)} · ${nf(miles)} mi`;
    $('f-ym-count').textContent = unitLabel(2, true);
    $('f-year-title').textContent = fYearMetric === 'miles' ? 'Miles by year' : `${unitLabel(2, true)} by year`;

    const dirty = fSimMs < F_END_MS - 1 || fState.air || fState.apt || fState.eq;
    $('flt-reset').style.display = dirty ? 'inline-block' : 'none';
  }

  function renderFlights(skipCharts) {
    const FL = filteredFlights();
    updateFlightTimelineUI(FL);
    drawFlightMap(FL);
    if (!skipCharts) {
      drawFlightYear(FL);
      drawFlightTopTable(FL);
      drawRoutesTable(FL);
      drawHubs(FL);
      drawByPeriod(FL);
    }
  }

  // Check whether `it` must wait for any in-flight pulse (connecting leg, same-day/next-day chain, or return trip)
  function isFlightBlocked(it, wallNow) {
    for (let i = 0; i < fPulses.length; i++) {
      const p = fPulses[i];
      if (p.arrived && wallNow >= p.startWall + p.travelMs + F_CONN_GAP_MS) continue;
      if (wallNow < p.startWall + p.travelMs + F_CONN_GAP_MS) {
        const dtDays = (it.ms - p.item.ms) / F_MS_PER_DAY;
        const pairKey = `${p.item.date}|${p.item.from}|${p.item.to}>${it.date}|${it.from}|${it.to}`;
        const connects = ITIN_PAIRS.has(pairKey) || dtDays <= 1.01;
        const returnsOrContinues = sameFlightArea(p.item.to, it.from) || sameFlightArea(p.item.from, it.to);
        if (connects || returnsOrContinues) return true;
      }
    }
    return false;
  }

  // Launch an animated path pulse + moving dot for a flight/itinerary
  function launchFlightItem(it, wallNow) {
    const color = flightData.codeColors[it.code] || AC[it.airline] || flightData.defaultColor;
    const segs = orientedArcLatLngs(it.from, it.to);
    if (!segs || !segs.length) {
      if (fArrivedIds) fArrivedIds.add(it.id);
      return;
    }
    const travelMs = fTravelMs(it.miles, it.ms);
    const line = L.polyline([], {
      pane: 'fPulsePane', color, weight: 3.2, opacity: 0.92, lineCap: 'round', interactive: false,
    }).addTo(fPulseLayer);
    const dot = L.circleMarker(segs[0][0], {
      pane: 'fDotPane', radius: 4, color: '#0f172a', weight: 1.2,
      fillColor: color, fillOpacity: 1, opacity: 0, interactive: false,
    }).addTo(fDotLayer);

    fPulses.push({
      item: it, segs, startWall: wallNow, travelMs, fadeMs: F_FADE_MS,
      line, dot, arrived: false,
    });
    fLastArrWall = wallNow + travelMs;
    fLastLaunchedItem = it;
  }

  function flightTick(wallNow) {
    if (fLastFrame === null) fLastFrame = wallNow;
    const dt = Math.min(0.05, (wallNow - fLastFrame) / 1000);
    fLastFrame = wallNow;

    if (fPlaying || fPulses.length) {
      const list = filteredFlightsAllTime();

      if (fPlaying) {
        // Fast early years, moderate slowdown in 2016, slower in 2024+
        const rate = fSimMs < F_SPLIT_2016 ? 1500 : (fSimMs < F_SPLIT_2024 ? 440 : 130);
        const nextSim = Math.min(F_END_MS, fSimMs + dt * rate * F_MS_PER_DAY);

        // Hold timeline right before the next flight if its inbound/outbound is still in flight
        const nextIt = fLaunchIdx + 1 < list.length ? list[fLaunchIdx + 1] : null;
        if (!(nextIt && nextIt.ms <= nextSim && isFlightBlocked(nextIt, wallNow))) {
          fSimMs = nextSim;
          while (fLaunchIdx + 1 < list.length && list[fLaunchIdx + 1].ms <= fSimMs) {
            const cand = list[fLaunchIdx + 1];
            if (isFlightBlocked(cand, wallNow)) {
              fSimMs = Math.min(fSimMs, cand.ms - 1);
              break;
            }
            fLaunchIdx++;
            launchFlightItem(cand, wallNow);
          }
        }

        const d = new Date(fSimMs);
        $('f-yr').textContent = `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
        $('f-slider').value = Math.max(0, Math.min(1, (fSimMs - F_START_MS) / F_TOTAL_MS));

        if (fSimMs >= F_END_MS && fLaunchIdx >= list.length - 1 && !fPulses.length) {
          fPlaying = false;
          fArrivedIds = null;
          $('f-play').innerHTML = '&#9654;';
          renderFlights(false);
        }
      }

      let newlyArrived = false;
      fPulses = fPulses.filter((p) => {
        const e = wallNow - p.startWall;
        if (e < 0) return true;
        if (e < p.travelMs) {
          const t = e / p.travelMs;
          const ease = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
          const sl = sliceMultiSeg(p.segs, ease);
          p.line.setLatLngs(sl.segs);
          if (sl.head) {
            p.dot.setLatLng(sl.head);
            p.dot.setStyle({ opacity: 1, fillOpacity: 1 });
          }
          return true;
        }
        if (!p.arrived) {
          p.arrived = true;
          if (fArrivedIds) fArrivedIds.add(p.item.id);
          newlyArrived = true;
        }
        if (e - p.travelMs < p.fadeMs) {
          p.line.setLatLngs(p.segs);
          p.line.setStyle({ opacity: (1 - (e - p.travelMs) / p.fadeMs) * 0.92 });
          p.dot.setStyle({ opacity: 0, fillOpacity: 0 });
          return true;
        }
        fPulseLayer.removeLayer(p.line);
        fDotLayer.removeLayer(p.dot);
        return false;
      });

      if (newlyArrived) {
        const doCharts = wallNow - fLastChartsWall > 260;
        if (doCharts) fLastChartsWall = wallNow;
        renderFlights(!doCharts);
      }

      if (fPlaying && fSimMs >= F_END_MS && !fPulses.length) {
        fPlaying = false;
        fArrivedIds = null;
        $('f-play').innerHTML = '&#9654;';
        renderFlights(false);
      }
    }

    requestAnimationFrame(flightTick);
  }
  requestAnimationFrame(flightTick);

  // Timeline controls
  $('f-slider').addEventListener('input', (e) => {
    stopFlightPlay();
    fSimMs = F_START_MS + parseFloat(e.target.value) * F_TOTAL_MS;
    renderFlights();
  });
  $('f-play').addEventListener('click', () => {
    if (fPlaying) {
      stopFlightPlay();
      renderFlights();
      return;
    }
    clearFlightPulses();
    const list = filteredFlightsAllTime();
    if (fSimMs >= F_END_MS - F_MS_PER_DAY) {
      fSimMs = F_START_MS - F_MS_PER_DAY;
    }
    fArrivedIds = new Set();
    fLaunchIdx = -1;
    while (fLaunchIdx + 1 < list.length && list[fLaunchIdx + 1].ms <= fSimMs) {
      fLaunchIdx++;
      fArrivedIds.add(list[fLaunchIdx].id);
    }
    fPlaying = true;
    fLastFrame = null;
    fLastChartsWall = 0;
    $('f-play').innerHTML = '&#10074;&#10074;';
    renderFlights();
  });

  // Mode toggle (Segments vs Itineraries)
  document.querySelectorAll('#flt-view button').forEach((b) => b.addEventListener('click', () => {
    stopFlightPlay();
    fView = b.dataset.v;
    fTopShown = 10; rtShown = 15;
    document.querySelectorAll('#flt-view button').forEach((x) => x.classList.toggle('on', x === b));
    renderFlights();
  }));

  // First chart metric toggle (Count vs Miles)
  document.querySelectorAll('#f-ymetric button').forEach((b) => b.addEventListener('click', () => {
    fYearMetric = b.dataset.ym;
    fTopShown = 10;
    document.querySelectorAll('#f-ymetric button').forEach((x) => x.classList.toggle('on', x === b));
    $('f-year-title').textContent = fYearMetric === 'miles' ? 'Miles by year' : `${unitLabel(2, true)} by year`;
    const FL = filteredFlights(); drawFlightYear(FL); drawFlightTopTable(FL);
  }));

  ['flt-air', 'flt-apt', 'flt-eq'].forEach((id) => $(id).addEventListener('change', () => {
    setFlightFilter({ air: $('flt-air').value, apt: $('flt-apt').value, eq: $('flt-eq').value });
  }));
  $('flt-reset').addEventListener('click', () => {
    stopFlightPlay();
    fSimMs = F_END_MS;
    setFlightFilter({ air: '', apt: '', eq: '' });
  });
  document.querySelectorAll('#f-mode button').forEach((b) => b.addEventListener('click', () => {
    fMode = b.dataset.m; fTopShown = 10;
    document.querySelectorAll('#f-mode button').forEach((x) => x.classList.toggle('on', x === b));
    const FL = filteredFlights(); drawFlightYear(FL); drawFlightTopTable(FL);
  }));
  $('f-top-more').addEventListener('click', () => {
    const FL = filteredFlights(), total = topItems(FL).length;
    fTopShown = fTopShown >= total ? 10 : fTopShown + 10;
    drawFlightTopTable(FL);
  });
  document.querySelectorAll('#rt-mode button').forEach((b) => b.addEventListener('click', () => {
    rtMode = b.dataset.m; rtShown = 15;
    document.querySelectorAll('#rt-mode button').forEach((x) => x.classList.toggle('on', x === b));
    drawRoutesTable(filteredFlights());
  }));
  $('rt-more').addEventListener('click', () => {
    const FL = filteredFlights(), total = routePairs(FL).length;
    rtShown = rtShown >= total ? 15 : rtShown + 15;
    drawRoutesTable(filteredFlights());
  });
  document.querySelectorAll('#hub-mode button').forEach((b) => b.addEventListener('click', () => {
    hubMode = b.dataset.m;
    document.querySelectorAll('#hub-mode button').forEach((x) => x.classList.toggle('on', x === b));
    drawHubs(filteredFlights());
  }));
  document.querySelectorAll('#per-mode button').forEach((b) => b.addEventListener('click', () => {
    perMode = b.dataset.m;
    document.querySelectorAll('#per-mode button').forEach((x) => x.classList.toggle('on', x === b));
    $('per-title').textContent = perMode === 'airline' ? 'Airlines by period' : (perMode === 'airport' ? 'Airports by period' : 'Aircraft by period');
    drawByPeriod(filteredFlights());
  }));
  renderFlights();

  // =========================================================================
  // SUMMARY
  // =========================================================================
  const latestYM = STEPS[STEPS.length - 1].ym;
  const curY = now.getFullYear(), prevY = curY - 1;
  const visCounties = allCounties.filter((r) => cLevel(r, latestYM) >= 0);
  const unvisCounties = allCounties.filter((r) => cLevel(r, latestYM) < 0);
  const visStates = new Set(visCounties.map((r) => r.st).filter((st) => st !== 'District of Columbia')).size;
  const totalMiles = F.reduce((a, f) => a + flightMiles(f), 0);


  const stInfo = {};
  allCounties.forEach((r) => {
    const s = stInfo[r.st] || (stInfo[r.st] = { tot: 0, vis: 0, popTot: 0, popVis: 0, best: 99, firstYM: Infinity });
    s.tot++; s.popTot += r.p;
    const lv = cLevel(r, latestYM);
    if (lv >= 0) {
      s.vis++; s.popVis += r.p;
      if (lv < s.best) s.best = lv;
      LEVELS.forEach((L) => {
        if (r[L.key] != null && r[L.key] < s.firstYM) s.firstYM = r[L.key];
      });
    }
  });

  const cYTD = allCounties.filter((r) => firstCountyYear(r) === curY).length;
  const cPrev = allCounties.filter((r) => firstCountyYear(r) === prevY).length;
  const big500Tot = allCounties.filter((r) => r.p >= 500000).length;
  const big500Vis = visCounties.filter((r) => r.p >= 500000).length;
  const largestRemCounties = unvisCounties
    .slice().sort((a, b) => b.p - a.p).slice(0, 3)
    .map((r) => `${shortCounty(r.n)} (${STATE_ABBR[r.st] || r.st})`).join(', ');

  const fYTD = F.filter((f) => f[0] === curY).length;
  const fPrev = F.filter((f) => f[0] === prevY).length;
  const apCounts = {}, airCounts = {};
  F.forEach((f) => {
    apCounts[f[2]] = (apCounts[f[2]] || 0) + 1;
    apCounts[f[3]] = (apCounts[f[3]] || 0) + 1;
    airCounts[f[1]] = (airCounts[f[1]] || 0) + 1;
  });
  const topAps = Object.entries(apCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} (${n})`).join(', ');
  const topAirs = Object.entries(airCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} (${n})`).join(', ');
  const remHubs = HUBS
    .filter((h) => !AP[h.c])
    .sort((a, b) => b.e - a.e).slice(0, 3)
    .map((h) => h.c).join(', ');

  const totalStates = new Set(allCounties.map((r) => r.st).filter((st) => st !== 'District of Columbia')).size;
  $('sum-kpis').innerHTML = [
    ['U.S. Counties', `${(visCounties.length / allCounties.length * 100).toFixed(1)}%`, `${nf(visCounties.length)} of ${nf(allCounties.length)}`],
    ['U.S. States', nf(visStates), `of ${nf(totalStates)}`],
    ['U.S. Population', `${(visCounties.reduce((a, r) => a + r.p, 0) / totalPop * 100).toFixed(1)}%`, `of U.S. total`],
    ['Total Flights', nf(F.length), `${Object.keys(AP).length} airports · ${Object.keys(AC).length} airlines`],
    ['Miles Flown', nf(totalMiles), `Since ${yMin}`],
  ].map(([l, v, s]) => `<div class="kpi"><div class="kpi-l">${l}</div><div class="kpi-v">${v}</div><div class="kpi-s">${s}</div></div>`).join('');

  const statesComplete = Object.entries(stInfo)
    .filter(([st, s]) => st !== 'District of Columbia' && s.tot > 0 && s.vis === s.tot)
    .map(([st]) => st)
    .sort();
  const statesCompleteStr = statesComplete.length
    ? `${statesComplete.length} (${statesComplete.map((st) => STATE_ABBR[st] || st).join(', ')})`
    : '0';

  $('sum-highlights').innerHTML =
    `<div class="hl-col">` +
      `<div class="hl-title">Counties</div>` +
      `<div class="hl-items">` +
        `<span><b>YTD:</b> +${cYTD} (${cPrev} in ${prevY})</span>` +
        `<span><b>Over 500k:</b> ${big500Vis}/${big500Tot}</span>` +
        `<span><b>States complete:</b> ${esc(statesCompleteStr)}</span>` +
        `<span><b>Largest remaining:</b> ${esc(largestRemCounties)}</span>` +
      `</div>` +
    `</div>` +
    `<div class="hl-col">` +
      `<div class="hl-title">Flights</div>` +
      `<div class="hl-items">` +
        `<span><b>YTD:</b> +${fYTD} (${fPrev} in ${prevY})</span>` +
        `<span><b>Top airports:</b> ${esc(topAps)}</span>` +
        `<span><b>Top airlines:</b> ${esc(topAirs)}</span>` +
        (remHubs ? `<span><b>Largest remaining:</b> ${esc(remHubs)}</span>` : '') +
      `</div>` +
    `</div>`;

  // Interactive static-time State Map tightly cropped to the Lower 48
  if ($('sum-state-map')) {
    $('sum-state-legend').innerHTML =
      LEVELS.map((L) => `<span><i style="background:${L.color}"></i>${L.label}</span>`).join('') +
      '<span><i style="background:#e7e6e0;border:1px solid #ccc"></i>Unvisited</span>';

    sumMap = L.map('sum-state-map', {
      preferCanvas: true,
      zoomSnap: 0.25,
      minZoom: 3,
      maxZoom: 6,
      scrollWheelZoom: false,
      maxBounds: [[18, -172], [72, -62]],
    }).setView([38.5, -96.5], 4);
    if ($('sum-state-map').clientWidth > 0) sumMap.fitBounds(LOWER_48, { padding: [6, 6] });
    L.tileLayer(TILES, { attribution: ATTR }).addTo(sumMap);

    if (statesGeom) {
      const stateStyle = (st, hover) => {
        const s = stInfo[st];
        const visited = s && s.best < LEVELS.length;
        const fill = visited ? LEVELS[s.best].color : '#e7e6e0';
        return {
          fillColor: fill,
          color: hover ? '#161614' : '#ffffff',
          weight: hover ? 1.8 : 1,
          opacity: 1,
          fillOpacity: visited ? (hover ? 0.96 : 0.86) : (hover ? 0.85 : 0.65),
        };
      };

      L.geoJSON(statesGeom, {
        style: (f) => stateStyle(f.properties.st, false),
        onEachFeature: (f, layer) => {
          const st = f.properties.st;
          layer.on('mouseover', () => { layer.setStyle(stateStyle(st, true)); layer.bringToFront(); });
          layer.on('mouseout', () => layer.setStyle(stateStyle(st, false)));
          layer.on('click', () => {
            countyMapFitted = true;
            switchTab('counties', true);
            if (BOUNDS[st]) setTimeout(() => countyMap.fitBounds(BOUNDS[st], { padding: [20, 20] }), 80);
          });
          layer.bindTooltip(() => {
            const s = stInfo[st];
            if (!s) return `<div class="tip-title">${esc(st)}</div>`;
            const status = s.best < LEVELS.length
              ? `<span class="dot" style="background:${LEVELS[s.best].color}"></span>${LEVELS[s.best].label}`
              : 'Unvisited';
            const firstStr = fmtYM(s.firstYM);
            return `<div class="tip-title">${esc(st)}</div>` +
                   `<div><b>Status:</b> ${status}</div>` +
                   (firstStr ? `<div><b>First entered:</b> ${firstStr}</div>` : '') +
                   `<div><b>Counties:</b> ${nf(s.vis)} of ${nf(s.tot)} (${(s.vis / s.tot * 100).toFixed(1)}%)</div>` +
                   `<div><b>Population:</b> ${(s.popVis / s.popTot * 100).toFixed(1)}%</div>`;
          }, { sticky: true });
        },
      }).addTo(sumMap);
    } else {
      $('sum-state-map').innerHTML = '<div style="padding:24px;color:#666560;font-size:13px">Run <code>python build_data.py --geom</code> and upload <code>states_geom.json</code> to display state polygons.</div>';
    }
  }

  function drawSummaryYear() {
    const svg = $('ch-sum-year'); clear(svg);
    const startY = Math.max(dateData.baselineYear + 1, yMin);
    const YEARS = [];
    for (let y = startY; y <= Math.max(yMax, now.getFullYear()); y++) YEARS.push(y);

    const flByY = {}, ctByY = {};
    F.forEach((f) => { flByY[f[0]] = (flByY[f[0]] || 0) + 1; });
    allCounties.forEach((r) => { const fy = firstCountyYear(r); if (fy && fy >= startY) ctByY[fy] = (ctByY[fy] || 0) + 1; });

    const W = svg.parentNode.clientWidth || 460, H = 310, m = { l: 34, r: 10, t: 22, b: 26 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const maxV = Math.max(1, ...YEARS.map((y) => Math.max(flByY[y] || 0, ctByY[y] || 0)));
    const step = niceStep(maxV), top = Math.max(step, Math.ceil(maxV / step) * step);
    const band = iw / YEARS.length, bw = Math.min(16, band * 0.38);
    const X = (i) => m.l + band * (i + 0.5);
    const Y = (v) => m.t + ih - (v / top) * ih;

    for (let v = 0; v <= top; v += step) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: '#e8e7e2' }, svg);
      el('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = v;
    }
    el('rect', { x: W - 168, y: 2, width: 9, height: 9, fill: '#161614' }, svg);
    el('text', { x: W - 155, y: 10 }, svg).textContent = 'Flights';
    el('rect', { x: W - 102, y: 2, width: 9, height: 9, fill: '#6bc3e6' }, svg);
    el('text', { x: W - 89, y: 10 }, svg).textContent = 'New counties';

    const every = band >= 32 ? 1 : 2;
    YEARS.forEach((y, i) => {
      if (i % every === 0) el('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, svg).textContent = y;
      const fl = flByY[y] || 0, ct = ctByY[y] || 0;
      const r1 = el('rect', { x: X(i) - bw - 1, y: Y(fl), width: bw, height: ih - (Y(fl) - m.t), fill: '#161614' }, svg);
      const r2 = el('rect', { x: X(i) + 1, y: Y(ct), width: bw, height: ih - (Y(ct) - m.t), fill: '#6bc3e6' }, svg);
      [r1, r2].forEach((r) => {
        r.addEventListener('mousemove', (ev) => showTip(`<div class="tip-title">${y}</div><div><b>${fl}</b> flights · <b>${ct}</b> new counties</div>`, ev));
        r.addEventListener('mouseleave', hideTip);
      });
    });
  }
  drawSummaryYear();

  $('sum-states').innerHTML = '<tbody>' + Object.entries(stInfo)
    .filter(([st, s]) => st !== 'District of Columbia' && s.vis > 0)
    .map(([st, s]) => [st, s.vis, s.tot, s.vis / s.tot * 100])
    .sort((a, b) => b[1] - a[1] || b[3] - a[3] || a[0].localeCompare(b[0])).slice(0, 5)
    .map(([st, v, t, pct], i) => `<tr><td class="rk">${i + 1}</td><td><b>${st}</b></td><td>${v} counties <span class="mut">(${pct.toFixed(1)}%)</span></td></tr>`).join('') + '</tbody>';

  const topRts = {};
  F.forEach((f) => { const k = `${f[6]} – ${f[7]}`; topRts[k] = (topRts[k] || 0) + 1; });
  $('sum-routes').innerHTML = '<tbody>' + Object.entries(topRts).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([k, n], i) => `<tr><td class="rk">${i + 1}</td><td><b>${k}</b></td><td>${n} flights</td></tr>`).join('') + '</tbody>';


  // =========================================================================
  // RAIL
  // =========================================================================
  const RAIL_COLORS = { Intercity: '#000080', Regional: '#cc2929' };
  const RAIL_WEIGHTS = { Intercity: 4, Regional: 2.5 };
  const CITY_RADII = {
    'Intercity and Local': 4,
    Local: 4,
    Intercity: 4,
    'Regional Only': 3,
  };

  if ($('rail-map') && !railData) {
    $('rail-map').innerHTML = '<div style="padding:24px;color:#666560;font-size:13px">Run <code>python build_rail_data.py</code> and upload <code>rail.json</code> to display rail routes.</div>';
  }
  if ($('rail-map') && railData) {
    const segDistMi = (coordsList) => {
      let tot = 0;
      (coordsList || []).forEach((seg) => {
        for (let i = 1; i < seg.length; i++) {
          const [lo1, la1] = seg[i - 1], [lo2, la2] = seg[i];
          const toR = (x) => (x * Math.PI) / 180;
          const dLat = toR(la2 - la1), dLon = toR(lo2 - lo1);
          const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(la1)) * Math.cos(toR(la2)) * Math.sin(dLon / 2) ** 2;
          tot += 2 * 3958.756 * Math.asin(Math.min(1, Math.sqrt(a)));
        }
      });
      return Math.round(tot * 10) / 10;
    };
    const R_ROUTES = (railData.routes || []).map((r) => ({
      ...r,
      miles: typeof r.miles === 'number' ? r.miles : segDistMi(r.coords),
    }));
    const R_CITIES = railData.cities || [];
    const rState = { type: '', op: '', yr: 0 };

    railMap = L.map('rail-map', {
      preferCanvas: true,
      minZoom: 2,
      maxBounds: [[15, -170], [72, 45]],
    }).setView([45.0, -30.0], 3);
    L.tileLayer(TILES, { attribution: ATTR }).addTo(railMap);
    const rLineLayer = L.layerGroup().addTo(railMap);
    const rCityLayer = L.layerGroup().addTo(railMap);

    const ops = [...new Set(R_ROUTES.map((r) => r.operator).filter(Boolean))].sort();
    $('rail-op').innerHTML = '<option value="">All operators</option>' +
      ops.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('');

    const rYears = [...new Set(R_ROUTES.map((r) => r.year).filter(Boolean))].sort((a, b) => a - b);
    $('rail-yr').innerHTML = '<option value="0">All years</option>' +
      rYears.map((y) => `<option value="${y}">${y}+</option>`).join('');

    const filteredRail = () => R_ROUTES.filter((r) =>
      (!rState.type || r.type === rState.type) &&
      (!rState.op || r.operator === rState.op) &&
      (!rState.yr || (r.year && r.year >= rState.yr))
    );

    window.renderRail = function renderRail() {
      const RR = filteredRail();
      $('rail-summary').textContent = `${nf(RR.length)} of ${nf(R_ROUTES.length)} routes · ${nf(R_CITIES.length)} cities`;
      $('rail-reset').style.display = (rState.type || rState.op || rState.yr) ? 'inline-block' : 'none';

      rLineLayer.clearLayers();
      rCityLayer.clearLayers();

      RR.forEach((r) => {
        const color = RAIL_COLORS[r.type] || '#666560';
        const weight = RAIL_WEIGHTS[r.type] || 2.5;
        const latlngs = r.coords.map((seg) => seg.map(([lon, lat]) => [lat, lon]));
        const lines = [`<div class="tip-title"><b>Operator:</b> ${esc(r.operator)}</div>`];
        if (r.type === 'Intercity') {
          if (r.line) lines.push(`<div><b>Route:</b> ${esc(r.line)}</div>`);
          if (r.segment) lines.push(`<div><b>Segment:</b> ${esc(r.segment)}</div>`);
        }
        if (r.year) lines.push(`<div><b>Year First Taken:</b> ${r.year}</div>`);

        const pl = L.polyline(latlngs, { color, weight, opacity: 0.85 });
        pl.on('mouseover', () => pl.setStyle({ weight: weight + 2, opacity: 1 }));
        pl.on('mouseout', () => pl.setStyle({ weight, opacity: 0.85 }));
        pl.bindTooltip(lines.join(''), { sticky: true });
        pl.addTo(rLineLayer);
      });

      R_CITIES.forEach((c) => {
        const tipLines = [
          `<div class="tip-title">${esc(c.city)}, ${esc(c.state)}</div>`,
          `<div><b>Rail Type:</b> ${esc(c.type)}</div>`,
        ];
        if (c.type !== 'Regional Only' && c.year) {
          tipLines.push(`<div><b>First Year:</b> ${c.year}</div>`);
        }
        L.circleMarker([c.lat, c.lon], {
          radius: CITY_RADII[c.type] || 3.5,
          color: '#161614',
          weight: 0,
          fillColor: '#161614',
          fillOpacity: 1,
        }).bindTooltip(tipLines.join(''), { sticky: false }).addTo(rCityLayer);
      });

      // Country inference helpers for stations & cities
      const CODE_TO_COUNTRY = {
        UK: 'United Kingdom', IE: 'Ireland', FR: 'France', IT: 'Italy',
        NL: 'Netherlands', DE: 'Germany', CH: 'Switzerland', AT: 'Austria',
        BE: 'Belgium', SK: 'Slovakia', MC: 'Monaco', DK: 'Denmark', CZ: 'Czechia',
        QC: 'Canada',
      };
      const US_STATES = new Set([
        'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA',
        'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY',
        'NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY',
      ]);
      const stationCountry = (name, lon) => {
        const m = String(name || '').match(/,\s*([A-Z]{2})\s*$/);
        if (m) {
          const code = m[1];
          if (CODE_TO_COUNTRY[code]) return CODE_TO_COUNTRY[code];
          if (US_STATES.has(code)) return 'United States';
        }
        return (typeof lon === 'number' && lon < -30) ? 'United States' : 'Other';
      };
      const cityCountry = (state, lon) => {
        const code = String(state || '').trim().toUpperCase();
        if (CODE_TO_COUNTRY[code]) return CODE_TO_COUNTRY[code];
        if (US_STATES.has(code)) return 'United States';
        return (typeof lon === 'number' && lon < -30) ? 'United States' : 'Other';
      };
      const fmtYearSpan = (minY, maxY) => {
        if (!minY && !maxY) return '—';
        if (minY === maxY) return String(minY);
        return `${minY}–${maxY}`;
      };

      // Roll up by country: stations, cities, years, operators, miles
      const ctryMap = {};
      const ensureCountry = (name) => (ctryMap[name] || (ctryMap[name] = {
        country: name,
        stations: new Set(),
        cities: new Set(),
        operators: new Set(),
        miles: 0,
        minYear: null,
        maxYear: null,
      }));
      R_CITIES.forEach((c) => {
        const g = ensureCountry(cityCountry(c.state, c.lon));
        g.cities.add(`${c.city}, ${c.state}`);
        if (c.year) {
          if (g.minYear === null || c.year < g.minYear) g.minYear = c.year;
          if (g.maxYear === null || c.year > g.maxYear) g.maxYear = c.year;
        }
      });
      RR.forEach((r) => {
        const segs = r.coords || [];
        const c1 = segs[0]?.[0]?.[0];
        const c2 = segs[segs.length - 1]?.[segs[segs.length - 1]?.length - 1]?.[0];
        const g1 = ensureCountry(stationCountry(r.orig, c1));
        const g2 = ensureCountry(stationCountry(r.dest, c2));
        g1.stations.add(r.orig);
        g2.stations.add(r.dest);
        if (r.operator && r.operator !== '—') {
          g1.operators.add(r.operator);
          if (g2 !== g1) g2.operators.add(r.operator);
        }
        const share = g1 === g2 ? (r.miles || 0) : (r.miles || 0) / 2;
        g1.miles += share;
        if (g2 !== g1) g2.miles += share;
        [g1, g2].forEach((g) => {
          if (r.year) {
            if (g.minYear === null || r.year < g.minYear) g.minYear = r.year;
            if (g.maxYear === null || r.year > g.maxYear) g.maxYear = r.year;
          }
        });
      });
      const ctryRows = Object.values(ctryMap).map((g) => ({
        country: g.country,
        stations: g.stations.size,
        cities: g.cities.size,
        minYear: g.minYear,
        maxYear: g.maxYear,
        yearSpan: fmtYearSpan(g.minYear, g.maxYear),
        operators: [...g.operators].sort(),
        miles: Math.round(g.miles * 10) / 10,
      }));

      const countriesSorter = makeSortable(
        $('rail-countries-table'),
        [
          { key: 'rk', label: '#', val: (_, i) => i },
          { key: 'country', label: 'Country', sortable: true, val: (g) => g.country },
          { key: 'stations', label: 'Stations', sortable: true, num: true, val: (g) => g.stations },
          { key: 'cities', label: 'Cities', sortable: true, num: true, val: (g) => g.cities },
          { key: 'minYear', label: 'Years', sortable: true, val: (g) => g.minYear ?? 9999 },
          { key: 'operators', label: 'Operators', sortable: true, val: (g) => g.operators.join(', ') },
          { key: 'miles', label: 'Miles', sortable: true, num: true, val: (g) => g.miles },
        ],
        () => ctryRows,
        (rows, ths) => {
          $('rail-countries-table').innerHTML = `<thead><tr>${ths}</tr></thead><tbody>` +
            rows.map((g, i) =>
              `<tr><td class="rk">${i + 1}</td>` +
              `<td><b>${esc(g.country)}</b></td>` +
              `<td class="num">${nf(g.stations)}</td>` +
              `<td class="num">${nf(g.cities)}</td>` +
              `<td>${esc(g.yearSpan)}</td>` +
              `<td>${esc(g.operators.join(', ') || '—')}</td>` +
              `<td class="num"><b>${nf(g.miles)} mi</b></td></tr>`
            ).join('') + '</tbody>';
        },
        'miles',
        'desc'
      );
      countriesSorter.draw();

      // Roll up unique mileage, route count, first year, and types per operator
      const opMap = {};
      RR.forEach((r) => {
        const key = r.operator || '—';
        const o = opMap[key] || (opMap[key] = {
          operator: key,
          routes: 0,
          miles: 0,
          firstYear: null,
          lastYear: null,
          types: new Set(),
        });
        o.routes++;
        o.miles += r.miles || 0;
        if (r.year) {
          if (o.firstYear === null || r.year < o.firstYear) o.firstYear = r.year;
          if (o.lastYear === null || r.year > o.lastYear) o.lastYear = r.year;
        }
        if (r.type) o.types.add(r.type);
      });
      const opRows = Object.values(opMap).map((o) => ({ ...o, miles: Math.round(o.miles * 10) / 10 }));

      const opsSorter = makeSortable(
        $('rail-ops-table'),
        [
          { key: 'rk', label: '#', val: (_, i) => i },
          { key: 'operator', label: 'Operator', sortable: true, val: (o) => o.operator },
          { key: 'types', label: 'Service', sortable: true, val: (o) => [...o.types].sort().join(', ') },
          { key: 'routes', label: 'Routes', sortable: true, num: true, val: (o) => o.routes },
          { key: 'miles', label: 'Miles', sortable: true, num: true, val: (o) => o.miles },
          { key: 'firstYear', label: 'First Year', sortable: true, num: true, val: (o) => o.firstYear },
          { key: 'lastYear', label: 'Latest Year', sortable: true, num: true, val: (o) => o.lastYear },
        ],
        () => opRows,
        (rows, ths) => {
          $('rail-ops-table').innerHTML = `<thead><tr>${ths}</tr></thead><tbody>` +
            rows.map((o, i) =>
              `<tr class="clickable" data-op="${esc(o.operator)}">` +
              `<td class="rk">${i + 1}</td>` +
              `<td><b>${esc(o.operator)}</b></td>` +
              `<td>${esc([...o.types].sort().join(', ') || '—')}</td>` +
              `<td class="num"><b>${nf(o.routes)}</b></td>` +
              `<td class="num"><b>${nf(o.miles)} mi</b></td>` +
              `<td class="num">${o.firstYear || '—'}</td>` +
              `<td class="num">${o.lastYear || '—'}</td></tr>`
            ).join('') + '</tbody>';
          $('rail-ops-table').querySelectorAll('tr.clickable').forEach((tr) => {
            tr.addEventListener('click', () => {
              const opVal = tr.dataset.op;
              rState.op = rState.op === opVal ? '' : opVal;
              $('rail-op').value = rState.op;
              renderRail();
            });
          });
        },
        'miles',
        'desc'
      );
      opsSorter.draw();

      const routesSorter = makeSortable(
        $('rail-routes-table'),
        [
          { key: 'rk', label: '#', val: (_, i) => i },
          { key: 'operator', label: 'Operator', sortable: true, val: (r) => r.operator },
          { key: 'desc', label: 'Route / Segment', sortable: true, val: (r) => r.line || r.segment || `${r.orig} – ${r.dest}` },
          { key: 'type', label: 'Type', sortable: true, val: (r) => r.type },
          { key: 'miles', label: 'Miles', sortable: true, num: true, val: (r) => r.miles || 0 },
          { key: 'year', label: 'First Year', sortable: true, num: true, val: (r) => r.year },
        ],
        () => RR,
        (rows, ths) => {
          $('rail-routes-table').innerHTML = `<thead><tr>${ths}</tr></thead><tbody>` +
            rows.map((r, i) => {
              const desc = r.line || r.segment || `${r.orig} – ${r.dest}`;
              return `<tr><td class="rk">${i + 1}</td>` +
                     `<td><b>${esc(r.operator)}</b></td>` +
                     `<td>${esc(desc)}<div class="sub">${esc(r.orig)} &rarr; ${esc(r.dest)}</div></td>` +
                     `<td>${esc(r.type)}</td>` +
                     `<td class="num">${r.miles ? `${nf(r.miles)} mi` : '—'}</td>` +
                     `<td class="num">${r.year || '—'}</td></tr>`;
            }).join('') + '</tbody>';
        },
        'year',
        'desc'
      );
      routesSorter.draw();

      const citiesSorter = makeSortable(
        $('rail-cities-table'),
        [
          { key: 'rk', label: '#', val: (_, i) => i },
          { key: 'city', label: 'City', sortable: true, val: (c) => `${c.city}, ${c.state}` },
          { key: 'type', label: 'Type', sortable: true, val: (c) => c.type },
          { key: 'year', label: 'First Year', sortable: true, num: true, val: (c) => c.year },
        ],
        () => R_CITIES,
        (rows, ths) => {
          $('rail-cities-table').innerHTML = `<thead><tr>${ths}</tr></thead><tbody>` +
            rows.map((c, i) =>
              `<tr><td class="rk">${i + 1}</td><td><b>${esc(c.city)}, ${esc(c.state)}</b></td><td>${esc(c.type)}</td><td class="num">${c.year || '—'}</td></tr>`
            ).join('') + '</tbody>';
        },
        'year',
        'asc'
      );
      citiesSorter.draw();
    };

    ['rail-type', 'rail-op', 'rail-yr'].forEach((id) => $(id).addEventListener('change', () => {
      rState.type = $('rail-type').value;
      rState.op = $('rail-op').value;
      rState.yr = +$('rail-yr').value;
      renderRail();
    }));
    $('rail-reset').addEventListener('click', () => {
      rState.type = ''; rState.op = ''; rState.yr = 0;
      $('rail-type').value = ''; $('rail-op').value = ''; $('rail-yr').value = '0';
      renderRail();
    });
    document.querySelectorAll('#rail-view-jump button').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#rail-view-jump button').forEach((x) => x.classList.toggle('on', x === b));
      if (b.dataset.rview === 'world') railMap.flyTo([45.0, -30.0], 3);
      else if (b.dataset.rview === 'na') railMap.flyTo([40.7, -74.0], 6);
      else if (b.dataset.rview === 'eu') railMap.flyTo([48.8, 10.0], 5);
    }));
    renderRail();
  }


  // =========================================================================
  // NY–DC CORRIDOR (LOCAL, NO EXCEL LOADER)
  // =========================================================================
  if ($('nydc-map')) {
    const NYDC_START_MS = Date.UTC(2018, 0, 1);
    const NYDC_SPLIT_MS = Date.UTC(2021, 0, 1);
    const NYDC_MS_PER_DAY = 86400000;
    const NYDC_TRAVEL_MS = 1400, NYDC_CONN_TRAVEL_MS = 2600, NYDC_FADE_MS = 700, NYDC_CONN_FADE_MS = 3200;
    const NYDC_NOTE_HOLD_MS = 2800, NYDC_NOTE_FADE_MS = 500;
    const NYDC_MODE_COLORS = { Train: '#1b4b8a', Car: '#c0392b', Bus: '#0f766e' };
    const NYDC_CARRIER_COLORS = { American: '#007a33', JetBlue: '#0052cc', United: '#00a3ff', Delta: '#b0003a' };
    const NYDC_RAMPS = {
      Train: ['#b8d0ff', '#4f86f7', '#1b4b8a', '#091e42'],
      Car: ['#ffd1c9', '#f06553', '#c0392b', '#6e140f'],
      Bus: ['#b7f0e6', '#2ec4b6', '#0f766e', '#06423d'],
    };
    const NYDC_HUBS = {
      NYC: [40.7506, -73.9936], DC: [38.8974, -77.0063], ORD: [41.9742, -87.9073],
      PHX: [33.4373, -112.0078], DUB: [53.4264, -6.2499],
    };
    const NYDC_BOUNDS = L.latLngBounds([[38.4, -77.6], [41.1, -73.4]]);

    const lerpHex = (a, b, t) => {
      const A = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
      const B = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
      return `rgb(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)})`;
    };
    const sampleRamp = (mode, count, maxCount) => {
      const s = NYDC_RAMPS[mode] || NYDC_RAMPS.Train;
      const t = Math.max(0, Math.min(1, maxCount <= 1 ? 0.5 : (count - 1) / (maxCount - 1)));
      const pos = t * (s.length - 1), i = Math.min(s.length - 2, Math.floor(pos));
      return lerpHex(s[i], s[i + 1], pos - i);
    };
    const buildTrunk = (p0, p1, lonOff, latOff, segs = 48) => Array.from({ length: segs + 1 }, (_, i) => {
      const t = i / segs, tap = Math.sin(Math.PI * t);
      return [p0[0] + (p1[0] - p0[0]) * t + latOff * tap, p0[1] + (p1[1] - p0[1]) * t + lonOff * tap];
    });
    const buildArc = (p0, p1, lonOff, latOff, segs = 48) => Array.from({ length: segs + 1 }, (_, i) => {
      const t = i / segs, u = 1 - t;
      return [
        u * u * p0[0] + 2 * u * t * ((p0[0] + p1[0]) / 2 + latOff) + t * t * p1[0],
        u * u * p0[1] + 2 * u * t * ((p0[1] + p1[1]) / 2 + lonOff) + t * t * p1[1],
      ];
    });
    const buildGC = (p0, p1, segs = 48) => {
      const toR = Math.PI / 180, toD = 180 / Math.PI;
      const la1 = p0[0] * toR, lo1 = p0[1] * toR, la2 = p1[0] * toR, lo2 = p1[1] * toR;
      const d = 2 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2));
      if (d < 1e-6) return [p0, p1];
      return Array.from({ length: segs + 1 }, (_, i) => {
        const f = i / segs, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
        const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
        const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
        const z = A * Math.sin(la1) + B * Math.sin(la2);
        return [Math.atan2(z, Math.hypot(x, y)) * toD, Math.atan2(y, x) * toD];
      });
    };
    const slicePts = (pts, frac) => {
      if (frac <= 0) return [];
      if (frac >= 1) return pts;
      const pos = frac * (pts.length - 1), idx = Math.floor(pos), rem = pos - idx;
      const out = pts.slice(0, idx + 1);
      if (idx < pts.length - 1 && rem > 0) {
        const a = pts[idx], b = pts[idx + 1];
        out.push([a[0] + (b[0] - a[0]) * rem, a[1] + (b[1] - a[1]) * rem]);
      }
      return out;
    };

    const TRUNKS = {
      Train: buildTrunk(NYDC_HUBS.NYC, NYDC_HUBS.DC, -0.14, 0.04),
      Car: buildTrunk(NYDC_HUBS.NYC, NYDC_HUBS.DC, 0, 0),
      Bus: buildTrunk(NYDC_HUBS.NYC, NYDC_HUBS.DC, 0.14, -0.04),
      'Plane:American': buildArc(NYDC_HUBS.NYC, NYDC_HUBS.DC, 0.55, -0.28),
      'Plane:JetBlue': buildArc(NYDC_HUBS.NYC, NYDC_HUBS.DC, 1.1, -0.56),
      'Plane:United': buildArc(NYDC_HUBS.NYC, NYDC_HUBS.DC, -0.55, 0.28),
      'Plane:Delta': buildArc(NYDC_HUBS.NYC, NYDC_HUBS.DC, -1.1, 0.56),
    };

    const RAW_TRIPS = [
      { d: '2018-01-04', m: 'Train', dir: 'S', note: 'AHA Conference' },
      { d: '2018-01-07', m: 'Train', dir: 'N' },
      { d: '2018-09-08', m: 'Car', dir: 'S', note: 'Georgetown Tour #1' },
      { d: '2018-09-11', m: 'Car', dir: 'N' },
      { d: '2019-08-08', m: 'Car', dir: 'S', note: 'Georgetown Tour #2' },
      { d: '2019-10-12', m: 'Car', dir: 'S' },
      { d: '2019-10-15', m: 'Car', dir: 'N' },
      { d: '2021-01-01', m: 'Car', dir: 'S', note: 'First Move to DC' },
      { d: '2021-01-04', m: 'Car', dir: 'N' },
      { d: '2021-01-10', m: 'Car', dir: 'S' },
      { d: '2021-01-29', m: 'Train', dir: 'N' },
      { d: '2021-02-03', m: 'Train', dir: 'S' },
      { d: '2021-02-26', m: 'Train', dir: 'N', note: 'Birthday' },
      { d: '2021-03-01', m: 'Train', dir: 'S' },
      { d: '2021-03-28', m: 'Car', dir: 'N' },
      { d: '2021-04-01', m: 'Train', dir: 'S' },
      { d: '2021-05-28', m: 'Car', dir: 'N', note: 'Summer \'21' },
      { d: '2021-06-04', m: 'Car', dir: 'S', note: 'SHIP' },
      { d: '2021-07-10', m: 'Train', dir: 'N' },
      { d: '2021-08-22', m: 'Car', dir: 'S', note: 'Start of Sophomore Year' },
      { d: '2021-11-23', m: 'Car', dir: 'N', note: 'Thanksgiving \'21' },
      { d: '2021-11-28', m: 'Car', dir: 'S' },
      { d: '2021-12-18', m: 'Train', dir: 'N' },
      { d: '2022-01-23', m: 'Car', dir: 'S', note: 'Sophomore Spring' },
      { d: '2022-03-05', m: 'Plane', dir: 'N', c: 'Delta', note: 'To Dublin (Spring Break)', connAfter: ['NYC', 'DUB', '#b0003a'] },
      { d: '2022-04-14', m: 'Car', dir: 'N', note: 'Easter \'22' },
      { d: '2022-04-18', m: 'Car', dir: 'S' },
      { d: '2022-05-22', m: 'Car', dir: 'N', note: 'Summer \'22' },
      { d: '2022-08-19', m: 'Train', dir: 'S', note: 'Start of Junior Year' },
      { d: '2022-10-06', m: 'Train', dir: 'N', note: 'Met Opera' },
      { d: '2022-10-11', m: 'Train', dir: 'S' },
      { d: '2022-11-23', m: 'Car', dir: 'N', note: 'Thanksgiving \'22' },
      { d: '2022-11-27', m: 'Car', dir: 'S' },
      { d: '2022-12-16', m: 'Train', dir: 'N' },
      { d: '2023-01-09', m: 'Car', dir: 'S', note: 'Junior Spring' },
      { d: '2023-02-17', m: 'Train', dir: 'N' },
      { d: '2023-02-21', m: 'Train', dir: 'S' },
      { d: '2023-03-08', m: 'Train', dir: 'N', note: 'Spring Break \'23' },
      { d: '2023-03-13', m: 'Train', dir: 'S' },
      { d: '2023-05-13', m: 'Car', dir: 'N', note: 'Summer \'23' },
      { d: '2023-08-18', m: 'Car', dir: 'S', note: 'Start of Senior Year' },
      { d: '2023-09-01', m: 'Train', dir: 'N' },
      { d: '2023-09-04', m: 'Train', dir: 'S' },
      { d: '2023-12-02', m: 'Train', dir: 'N' },
      { d: '2023-12-03', m: 'Train', dir: 'S' },
      { d: '2023-12-17', m: 'Car', dir: 'N', note: 'Pennsylvania Counties' },
      { d: '2024-01-07', m: 'Car', dir: 'S', note: 'Irish Visitors' },
      { d: '2024-01-12', m: 'Train', dir: 'N' },
      { d: '2024-01-15', m: 'Train', dir: 'S' },
      { d: '2024-02-14', m: 'Train', dir: 'N', note: 'Valentine\'s Day Trip' },
      { d: '2024-02-14', m: 'Train', dir: 'S' },
      { d: '2024-02-22', m: 'Train', dir: 'N' },
      { d: '2024-02-25', m: 'Train', dir: 'S' },
      { d: '2024-03-02', m: 'Train', dir: 'N', note: 'Spring Break \'24' },
      { d: '2024-04-06', m: 'Train', dir: 'N', note: 'Olivia Rodrigo Concert' },
      { d: '2024-04-09', m: 'Train', dir: 'S' },
      { d: '2024-05-13', m: 'Car', dir: 'N' },
      { d: '2024-05-15', m: 'Car', dir: 'S' },
      { d: '2024-05-26', m: 'Car', dir: 'N', note: 'Move to New York' },
      { d: '2024-08-31', m: 'Train', dir: 'S', note: 'Labor Day DC' },
      { d: '2024-09-02', m: 'Plane', dir: 'N', c: 'American' },
      { d: '2024-09-21', m: 'Train', dir: 'S', note: 'Homecoming' },
      { d: '2024-09-22', m: 'Train', dir: 'N' },
      { d: '2024-11-08', m: 'Train', dir: 'S', note: 'Eastern Shore Vacation' },
      { d: '2024-11-10', m: 'Train', dir: 'N' },
      { d: '2024-12-08', m: 'Train', dir: 'N' },
      { d: '2024-12-14', m: 'Plane', dir: 'S', c: 'American' },
      { d: '2024-12-15', m: 'Bus', dir: 'N' },
      { d: '2025-02-01', m: 'Train', dir: 'S', note: 'Winter Sale Day Trip' },
      { d: '2025-02-01', m: 'Train', dir: 'N' },
      { d: '2025-02-07', m: 'Train', dir: 'S', note: 'Ava\'s Birthday' },
      { d: '2025-02-10', m: 'Bus', dir: 'N' },
      { d: '2025-02-17', m: 'Plane', dir: 'N', c: 'United', note: 'From Chicago', connBefore: ['ORD', 'DC', '#00a3ff'] },
      { d: '2025-03-04', m: 'Plane', dir: 'N', c: 'United', note: 'From Phoenix', connBefore: ['PHX', 'DC', '#00a3ff'] },
      { d: '2025-03-22', m: 'Plane', dir: 'S', c: 'American', note: 'The Age of Innocence' },
      { d: '2025-03-23', m: 'Bus', dir: 'N' },
      { d: '2025-04-25', m: 'Train', dir: 'S', note: 'IAC Nationals' },
      { d: '2025-04-27', m: 'Train', dir: 'N' },
      { d: '2025-08-25', m: 'Train', dir: 'S', note: 'Philadelphia-DC' },
      { d: '2025-08-26', m: 'Plane', dir: 'N', c: 'JetBlue', note: 'JetBlue 25 for 25' },
      { d: '2025-08-31', m: 'Plane', dir: 'S', c: 'JetBlue', note: 'Parade' },
      { d: '2025-09-01', m: 'Bus', dir: 'N' },
      { d: '2025-10-20', m: 'Plane', dir: 'S', c: 'JetBlue', note: 'Into the Wilderness', connBefore: ['DUB', 'NYC', '#0052cc'] },
      { d: '2025-12-12', m: 'Train', dir: 'S', note: 'Elf Night \'25' },
      { d: '2025-12-13', m: 'Train', dir: 'N' },
      { d: '2026-02-07', m: 'Plane', dir: 'S', c: 'American', note: 'Ava\'s Birthday' },
      { d: '2026-02-08', m: 'Plane', dir: 'N', c: 'American' },
      { d: '2026-05-15', m: 'Train', dir: 'S', note: 'Ava\'s Graduation' },
      { d: '2026-05-16', m: 'Bus', dir: 'N' },
      { d: '2026-11-08', m: 'Plane', dir: 'S', c: 'American', note: 'Post-Paris' },
      { d: '2026-11-08', m: 'Plane', dir: 'N', c: 'JetBlue' },
      { d: '2026-12-19', m: 'Train', dir: 'S', note: 'Elf Night \'26' },
      { d: '2026-12-20', m: 'Plane', dir: 'N', c: 'American' },
    ];

    const TRIPS = RAW_TRIPS.map((t) => {
      const [y, mo, da] = t.d.split('-').map(Number);
      const basePts = t.m === 'Plane' ? (TRUNKS['Plane:' + t.c] || TRUNKS['Plane:American']) : (TRUNKS[t.m] || TRUNKS.Car);
      return {
        ...t, y, mo: mo - 1, ms: Date.UTC(y, mo - 1, da),
        pts: t.dir === 'N' ? basePts.slice().reverse() : basePts,
        color: t.m === 'Plane' ? (NYDC_CARRIER_COLORS[t.c] || '#0052cc') : (NYDC_MODE_COLORS[t.m] || '#1b4b8a'),
      };
    });

    const MAX_MODE = {
      Train: TRIPS.filter((t) => t.m === 'Train').length,
      Car: TRIPS.filter((t) => t.m === 'Car').length,
      Plane: TRIPS.filter((t) => t.m === 'Plane').length,
      Bus: TRIPS.filter((t) => t.m === 'Bus').length,
    };
    const GLOBAL_MAX = Math.max(...Object.values(MAX_MODE), 1);
    const END_MS = Math.max(Date.UTC(2026, 11, 20), TRIPS[TRIPS.length - 1].ms);
    const TOTAL_MS = Math.max(1, END_MS - NYDC_START_MS);
    $('nydc-end-year-label').textContent = new Date(END_MS).getUTCFullYear();

    nydcMap = L.map('nydc-map', {
      zoomControl: false, dragging: false, scrollWheelZoom: false,
      doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false,
      zoomSnap: 0.25,
    }).setView([39.95, -75.5], 7);
    L.tileLayer(TILES, { attribution: ATTR, maxZoom: 12, minZoom: 5 }).addTo(nydcMap);
    const lockView = () => {
      const el = $('nydc-map');
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
      nydcMap.invalidateSize({ pan: false });
      nydcMap.setMinZoom(5);
      nydcMap.setMaxZoom(9);
      nydcMap.fitBounds(NYDC_BOUNDS, { padding: [24, 24], maxZoom: 8, animate: false });
      const z = Math.min(8, Math.max(6, nydcMap.getZoom()));
      nydcMap.setZoom(z, { animate: false });
      nydcMap.setMinZoom(z);
      nydcMap.setMaxZoom(z);
      nydcMap.setMaxBounds(NYDC_BOUNDS.pad(0.35));
    };

    // Dedicated panes so newer notes & tooltips never sit underneath older events
    const dotsPane = nydcMap.createPane('nydcDotsPane');
    dotsPane.style.zIndex = '750';
    dotsPane.style.pointerEvents = 'none';
    const notePane = nydcMap.createPane('nydcNotePane');
    notePane.style.zIndex = '900';
    notePane.style.pointerEvents = 'none';
    const tipPane = nydcMap.getPane('tooltipPane');
    if (tipPane) tipPane.style.zIndex = '1000';

    const staticLayer = L.layerGroup().addTo(nydcMap);
    const lineLayer = L.layerGroup().addTo(nydcMap);
    const dotLayer = L.layerGroup(null, { pane: 'nydcDotsPane' }).addTo(nydcMap);
    const noteLayer = L.layerGroup(null, { pane: 'nydcNotePane' }).addTo(nydcMap);

    const calEl = $('nydc-calendar'), calCells = {};
    [...new Set(TRIPS.map((t) => t.y))].sort().forEach((y) => {
      const row = document.createElement('div'); row.className = 'cal-year';
      const lbl = document.createElement('div'); lbl.className = 'cal-year-num'; lbl.textContent = y;
      const months = document.createElement('div'); months.className = 'cal-months';
      for (let m = 0; m < 12; m++) {
        const cell = document.createElement('div'); cell.className = 'cal-cell';
        calCells[`${y}-${m}`] = cell; months.appendChild(cell);
      }
      row.append(lbl, months); calEl.appendChild(row);
    });

    let simMs = NYDC_START_MS, playing = false, speedMult = 1, lastFrame = null;
    let lastTripIdx = -1, noteSeq = 1000;
    let pulses = [], notes = [];

    const layoutNotes = () => {
      const mapEl = $('nydc-map');
      if (!mapEl || !nydcMap) return;
      const rect = mapEl.getBoundingClientRect();
      const pad = 10;
      const placed = [];

      // Order from oldest to newest so newer notes always win stacking & non-overlap placement
      notes.forEach((n, idx) => {
        const markerEl = n.marker.getElement();
        if (!markerEl) return;
        const card = markerEl.querySelector('.note-callout');
        const z = 1000 + idx;
        markerEl.style.zIndex = String(z);
        n.marker.setZIndexOffset(z);
        if (!card) return;

        const basePt = nydcMap.latLngToContainerPoint(n.baseLatLng);
        const sideRight = n.sideRight;
        const gapX = sideRight ? 18 : -18;

        // Measure card size (temporarily readable if needed)
        const prevVis = card.style.visibility;
        card.style.visibility = 'hidden';
        const cw = card.offsetWidth || 180;
        const ch = card.offsetHeight || 42;
        card.style.visibility = prevVis;

        let x = sideRight ? basePt.x + gapX : basePt.x + gapX - cw;
        x = Math.max(pad, Math.min(rect.width - cw - pad, x));

        let y = basePt.y - ch / 2;
        y = Math.max(pad, Math.min(rect.height - ch - pad, y));

        // Push newer card vertically away from older cards if bounding boxes overlap
        for (let iter = 0; iter < 8; iter++) {
          let moved = false;
          for (const box of placed) {
            const overlapsX = x < box.right + 6 && x + cw > box.left - 6;
            const overlapsY = y < box.bottom + 6 && y + ch > box.top - 6;
            if (overlapsX && overlapsY) {
              const downY = box.bottom + 6;
              const upY = box.top - ch - 6;
              if (downY + ch <= rect.height - pad) {
                y = downY;
              } else if (upY >= pad) {
                y = upY;
              } else {
                y = Math.max(pad, Math.min(rect.height - ch - pad, downY));
              }
              moved = true;
            }
          }
          if (!moved) break;
        }

        const dx = x - basePt.x;
        const dy = y - basePt.y;
        card.style.setProperty('--tx', `${dx}px`);
        card.style.setProperty('--ty', `${dy}px`);
        placed.push({ left: x, top: y, right: x + cw, bottom: y + ch });
      });
    };

    const spawnNote = (trip, startWall) => {
      if (!trip.note) return;
      const fracs = [0.2, 0.38, 0.54, 0.7, 0.82, 0.28, 0.46, 0.62];
      const slot = noteSeq++;
      const pt = trip.pts[Math.min(trip.pts.length - 1, Math.round(fracs[slot % fracs.length] * (trip.pts.length - 1)))];
      const sideRight = trip.m === 'Plane' ? (trip.c === 'American' || trip.c === 'JetBlue') : (slot % 2 === 0);
      const lonOff = trip.m === 'Plane' ? (sideRight ? 0.24 : -0.24) : (sideRight ? 0.45 : -0.45);
      const baseLatLng = L.latLng(pt[0], pt[1] + lonOff);
      const html = `<div class="note-callout ${sideRight ? 'side-right' : 'side-left'}">` +
        `<div class="note-meta"><span class="note-dot" style="background:${trip.color}"></span><span>${fmtDate(trip.d)}</span></div>` +
        `<div class="note-text">${esc(trip.note)}</div></div>`;
      const marker = L.marker(baseLatLng, {
        pane: 'nydcNotePane',
        zIndexOffset: slot,
        icon: L.divIcon({ className: '', html, iconSize: [0, 0], iconAnchor: [0, 0] }),
        interactive: false,
      }).addTo(noteLayer);
      notes.push({ marker, baseLatLng, sideRight, startWall, holdMs: NYDC_NOTE_HOLD_MS, fadeMs: NYDC_NOTE_FADE_MS, shown: false });
      requestAnimationFrame(layoutNotes);
    };

    const spawnPulse = (pts, color, startWall, travelMs, fadeMs, isConn, isPlane) => {
      const line = L.polyline([], {
        color, weight: isConn ? 1.5 : 3, opacity: isConn ? 0.85 : 0.92,
        dashArray: (isConn || isPlane) ? '5, 6' : null, lineCap: 'round', interactive: false,
      }).addTo(lineLayer);
      const dot = L.circleMarker(pts[0], {
        pane: 'nydcDotsPane', radius: isConn ? 2.8 : 3.5, color: '#0f172a', weight: 1,
        fillColor: color, fillOpacity: 1, opacity: 0, interactive: false,
      }).addTo(dotLayer);
      pulses.push({ pts, startWall, travelMs, fadeMs, isConn, line, dot });
    };

    const launchTrip = (trip, wallNow) => {
      const off = trip.connBefore ? NYDC_CONN_TRAVEL_MS : 0;
      if (trip.connBefore) spawnPulse(buildGC(NYDC_HUBS[trip.connBefore[0]], NYDC_HUBS[trip.connBefore[1]]), trip.connBefore[2], wallNow, NYDC_CONN_TRAVEL_MS, NYDC_CONN_FADE_MS, true, true);
      spawnPulse(trip.pts, trip.color, wallNow + off, NYDC_TRAVEL_MS, NYDC_FADE_MS, false, trip.m === 'Plane');
      spawnNote(trip, wallNow + off);
      if (trip.connAfter) spawnPulse(buildGC(NYDC_HUBS[trip.connAfter[0]], NYDC_HUBS[trip.connAfter[1]]), trip.connAfter[2], wallNow + off + NYDC_TRAVEL_MS, NYDC_CONN_TRAVEL_MS, NYDC_CONN_FADE_MS, true, true);
    };

    const renderStatic = () => {
      staticLayer.clearLayers();
      const counts = { Train: 0, Car: 0, Plane: 0, Bus: 0 }, carriers = {};
      let nb = 0, sb = 0;
      Object.values(calCells).forEach((c) => { c.innerHTML = ''; c.classList.remove('active'); });
      const cur = new Date(simMs);
      if (calCells[`${cur.getUTCFullYear()}-${cur.getUTCMonth()}`]) calCells[`${cur.getUTCFullYear()}-${cur.getUTCMonth()}`].classList.add('active');
      for (const trip of TRIPS) {
        if (trip.ms > simMs) break;
        counts[trip.m]++;
        if (trip.m === 'Plane') carriers[trip.c] = (carriers[trip.c] || 0) + 1;
        if (trip.dir === 'N') nb++; else sb++;
        const cell = calCells[`${trip.y}-${trip.mo}`];
        if (cell && cell.children.length < 4) {
          const sp = document.createElement('span'); sp.className = 'cal-dot'; sp.style.color = trip.color;
          sp.textContent = trip.dir === 'N' ? '↑' : '↓'; cell.appendChild(sp);
        }
      }
      const buildNydcTip = (title, trips) => {
        const n = trips.length;
        const nNB = trips.filter((t) => t.dir === 'N').length;
        const nSB = n - nNB;
        const last = trips[trips.length - 1];
        const lastLine = last
          ? `<div class="tip-line"><b>Latest:</b> ${fmtDate(last.d)} (${last.dir === 'N' ? 'NB' : 'SB'})${last.note ? ` &mdash; ${esc(last.note)}` : ''}</div>`
          : '';
        return `<div class="tip-title">${esc(title)}</div>` +
               `<div class="tip-line"><b>${n}</b> leg${n === 1 ? '' : 's'} &middot; ${nNB} NB / ${nSB} SB</div>` +
               lastLine;
      };
      ['Train', 'Car', 'Bus'].forEach((m) => {
        if (!counts[m]) return;
        const mTrips = TRIPS.filter((t) => t.ms <= simMs && t.m === m);
        const col = sampleRamp(m, counts[m], MAX_MODE[m]);
        const wt = 2 + (counts[m] / Math.max(1, MAX_MODE[m])) * 4.5;
        const vis = L.polyline(TRUNKS[m], { color: col, weight: wt, opacity: 0.72, interactive: false }).addTo(staticLayer);
        const hit = L.polyline(TRUNKS[m], { color: col, weight: Math.max(16, wt + 10), opacity: 0, interactive: true }).addTo(staticLayer);
        hit.bindTooltip(buildNydcTip(m, mTrips), { sticky: true });
        hit.on('mouseover', () => { vis.setStyle({ weight: wt + 2.2, opacity: 0.98 }); vis.bringToFront(); renderNydcHover(m, null); });
        hit.on('mouseout', () => { vis.setStyle({ weight: wt, opacity: 0.72 }); renderNydcHover(null, null); });
      });
      Object.entries(carriers).forEach(([c, n]) => {
        const cTrips = TRIPS.filter((t) => t.ms <= simMs && t.m === 'Plane' && t.c === c);
        const col = NYDC_CARRIER_COLORS[c] || '#0052cc';
        const wt = 1.5 + n * 0.65;
        const vis = L.polyline(TRUNKS['Plane:' + c], { color: col, weight: wt, opacity: 0.68, dashArray: '5, 6', interactive: false }).addTo(staticLayer);
        const hit = L.polyline(TRUNKS['Plane:' + c], { color: col, weight: Math.max(16, wt + 10), opacity: 0, interactive: true }).addTo(staticLayer);
        hit.bindTooltip(buildNydcTip(`Plane · ${c}`, cTrips), { sticky: true });
        hit.on('mouseover', () => { vis.setStyle({ weight: wt + 2.2, opacity: 0.98 }); vis.bringToFront(); renderNydcHover('Plane', c); });
        hit.on('mouseout', () => { vis.setStyle({ weight: wt, opacity: 0.68 }); renderNydcHover(null, null); });
      });
      ['Train', 'Car', 'Plane', 'Bus'].forEach((m) => {
        $('nydc-bar-' + m).style.width = `${(counts[m] / GLOBAL_MAX) * 100}%`;
        $('nydc-cnt-' + m).textContent = counts[m];
      });
      $('nydc-bar-NB').style.width = `${(nb / TRIPS.length) * 100}%`;
      $('nydc-bar-SB').style.width = `${(sb / TRIPS.length) * 100}%`;
      $('nydc-total-line').style.left = `${Math.min(99.5, ((nb + sb) / TRIPS.length) * 100)}%`;
      $('nydc-cnt-NB').textContent = nb; $('nydc-cnt-SB').textContent = sb; $('nydc-cnt-TOTAL').textContent = nb + sb;
      $('nydc-total-legs-title').textContent = `${nb + sb} Total Legs`;
      renderNydcHover(null, null);
    };

    const renderNydcHover = (modeFilter, carrierFilter) => {
      const modeEl = $('nydc-hover-mode');
      const subEl = $('nydc-hover-sub');
      const listEl = $('nydc-hover-list');
      if (!modeEl || !subEl || !listEl) return;

      const activeTrips = TRIPS.filter((t) => {
        if (t.ms > simMs) return false;
        if (modeFilter && t.m !== modeFilter) return false;
        if (carrierFilter && t.c !== carrierFilter) return false;
        return true;
      });

      const label = carrierFilter
        ? `${modeFilter || 'Plane'} · ${carrierFilter}`
        : (modeFilter || 'All Modes');
      modeEl.textContent = label;
      subEl.textContent = `${activeTrips.length} leg${activeTrips.length === 1 ? '' : 's'} to date`;

      const recent = activeTrips.slice(-10).reverse();
      if (!recent.length) {
        listEl.innerHTML = '<div class="nydc-hover-sub">No trips in this range yet.</div>';
        return;
      }
      listEl.innerHTML = recent.map((t) => {
        const dirTag = t.dir === 'N' ? 'NB' : 'SB';
        const modeTag = t.m === 'Plane' && t.c ? `${t.m} (${t.c})` : t.m;
        const detail = t.note ? esc(t.note) : `<span class="mut">${esc(modeTag)} · ${dirTag}</span>`;
        return `<div class="nydc-hover-item">` +
          `<span class="nydc-hover-date">${fmtDate(t.d)} ${dirTag}</span>` +
          `<span class="nydc-hover-note">${detail}</span>` +
          `</div>`;
      }).join('');
    };

    ['Train', 'Car', 'Plane', 'Bus'].forEach((m) => {
      const row = $('nydc-bar-' + m)?.closest('.bar-row');
      if (!row) return;
      row.addEventListener('mouseenter', () => renderNydcHover(m, null));
      row.addEventListener('mouseleave', () => renderNydcHover(null, null));
    });

    document.querySelectorAll('.nydc-legend .legend-item').forEach((item) => {
      const label = item.textContent.trim();
      if (NYDC_MODE_COLORS[label]) {
        item.style.cursor = 'pointer';
        item.addEventListener('mouseenter', () => renderNydcHover(label, null));
        item.addEventListener('mouseleave', () => renderNydcHover(null, null));
      } else if (NYDC_CARRIER_COLORS[label]) {
        item.style.cursor = 'pointer';
        item.addEventListener('mouseenter', () => renderNydcHover('Plane', label));
        item.addEventListener('mouseleave', () => renderNydcHover(null, null));
      }
    });

    const updateUI = () => {
      const d = new Date(simMs);
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      $('nydc-date-readout').textContent = `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
      $('nydc-scrubber').value = Math.max(0, Math.min(1, (simMs - NYDC_START_MS) / TOTAL_MS));
    };

    const seekTo = (ms) => {
      simMs = Math.max(NYDC_START_MS, Math.min(END_MS, ms));
      lineLayer.clearLayers(); dotLayer.clearLayers(); noteLayer.clearLayers();
      pulses = []; notes = []; lastTripIdx = -1;
      while (lastTripIdx + 1 < TRIPS.length && TRIPS[lastTripIdx + 1].ms <= simMs) lastTripIdx++;
      renderStatic(); updateUI();
    };

    const tick = (wallNow) => {
      if (lastFrame === null) lastFrame = wallNow;
      const dt = Math.min(0.05, (wallNow - lastFrame) / 1000);
      lastFrame = wallNow;
      if (playing) {
        const rate = (simMs < NYDC_SPLIT_MS ? 210 : 62) * speedMult;
        simMs += dt * rate * NYDC_MS_PER_DAY;
        if (simMs >= END_MS) { simMs = END_MS; playing = false; $('nydc-play-btn').textContent = 'Replay'; }
        let changed = false;
        while (lastTripIdx + 1 < TRIPS.length && TRIPS[lastTripIdx + 1].ms <= simMs) {
          lastTripIdx++; launchTrip(TRIPS[lastTripIdx], wallNow); changed = true;
        }
        if (changed) renderStatic();
        updateUI();
      }
      pulses = pulses.filter((p) => {
        const e = wallNow - p.startWall;
        if (e <= 0) return true;
        if (e < p.travelMs) {
          const t = e / p.travelMs, f = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
          const seg = slicePts(p.pts, f);
          p.line.setLatLngs(seg);
          if (seg.length) { p.dot.setLatLng(seg[seg.length - 1]); p.dot.setStyle({ opacity: 1, fillOpacity: 1 }); }
          return true;
        }
        if (e - p.travelMs < p.fadeMs) {
          p.line.setLatLngs(p.pts);
          p.line.setStyle({ opacity: (1 - (e - p.travelMs) / p.fadeMs) * (p.isConn ? 0.85 : 0.92) });
          p.dot.setStyle({ opacity: 0, fillOpacity: 0 });
          return true;
        }
        lineLayer.removeLayer(p.line); dotLayer.removeLayer(p.dot); return false;
      });
      let notesChanged = false;
      notes = notes.filter((n) => {
        const e = wallNow - n.startWall;
        if (e < 0) return true;
        const card = n.marker.getElement()?.querySelector('.note-callout');
        if (!n.shown && card) { card.classList.add('visible'); n.shown = true; notesChanged = true; }
        if (e < n.holdMs) return true;
        if (e < n.holdMs + n.fadeMs) { if (card) card.classList.remove('visible'); return true; }
        noteLayer.removeLayer(n.marker); notesChanged = true; return false;
      });
      if (notesChanged) layoutNotes();
      requestAnimationFrame(tick);
    };

    $('nydc-play-btn').addEventListener('click', () => {
      if (simMs >= END_MS) seekTo(NYDC_START_MS);
      playing = !playing; $('nydc-play-btn').textContent = playing ? 'Pause' : 'Play'; lastFrame = null;
    });
    $('nydc-speed-btn').addEventListener('click', () => {
      speedMult = speedMult === 1 ? 2 : 1;
      $('nydc-speed-btn').textContent = `${speedMult}x`;
      $('nydc-speed-btn').classList.toggle('is-fast', speedMult === 2);
    });
    $('nydc-scrubber').addEventListener('input', (e) => {
      playing = false; $('nydc-play-btn').textContent = 'Play';
      seekTo(NYDC_START_MS + parseFloat(e.target.value) * TOTAL_MS);
    });
    renderNydc = () => { lockView(); renderStatic(); updateUI(); };
    renderStatic(); updateUI(); requestAnimationFrame(tick);
  }

  document.querySelectorAll('.ch-svg').forEach((s) => s.addEventListener('mouseleave', hideTip));
  let rt = null;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => { drawSummaryYear(); drawCountyTime(); drawCountyStates(); renderFlights(); }, 150);
  });
})();