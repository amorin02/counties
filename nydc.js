// NY–DC corridor tab. Trips are in nydc.json.
export async function initNydc({ $, esc, fmtDate, TILES, ATTR }) {
  if (!$('nydc-map')) return null;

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

    const TRIPS_URL = new URL('./nydc.json', import.meta.url);
    const res = await fetch(TRIPS_URL);
    if (!res.ok) throw new Error(`nydc.json: ${res.status}`);
    const RAW_TRIPS = await res.json();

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

    const nydcMap = L.map('nydc-map', {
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
    const render = () => { lockView(); renderStatic(); updateUI(); };
    renderStatic(); updateUI(); requestAnimationFrame(tick);
    return render;
}
