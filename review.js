// Year in Review tab
const RED = '#cc2929', NAVY = '#1b4b8a', LIGHT = '#b6ddfa', NONE = '#e2e1dc';
const R = Math.PI / 180;

// Albers lower 48, with Alaska and Hawaii as insets
const albers = (lon, lat) => {
  const n = (Math.sin(29.5 * R) + Math.sin(45.5 * R)) / 2, C = Math.cos(29.5 * R) ** 2 + 2 * n * Math.sin(29.5 * R);
  const rho = (p) => Math.sqrt(C - 2 * n * Math.sin(p * R)) / n, t = n * (lon + 96) * R;
  return [480 + 1200 * rho(lat) * Math.sin(t), 280 - 1200 * (rho(37.5) - rho(lat) * Math.cos(t))];
};
const project = ([lon, lat]) => {
  if (lat > 50) return [20 + ((lon > 0 ? lon - 360 : lon) + 180) * 3.2, 500 + (60 - lat) * 5];
  if (lon < -140) return [260 + (lon + 161) * 14, 540 + (21 - lat) * 14];
  return albers(lon, lat);
};
const path = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
  .map((poly) => poly.map((ring) => `M${ring.map((c) => project(c).map((v) => v.toFixed(1))).join('L')}Z`).join('')).join('');

export async function initReview({ $, esc, nf, counties, geom, states, flights, arcs, updated }) {
  const host = $('tab-review');
  if (!host) return;
  // States visited each year, filled in by hand (see states_by_year.json)
  const byYear = await fetch('states_by_year.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const C = Object.entries(counties).map(([id, c]) => {
    const dates = [c.t, c.v, c.s, c.l].filter(Boolean);
    return { ...c, id, y: dates.length ? Math.floor(Math.min(...dates) / 100) : null };
  });
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = '<div class="card-head"><h3>Year in review</h3><select id="ry-year" aria-label="Year"></select></div><div id="ry-body"></div>';
  host.append(card);

  const years = [...new Set([...C.map((c) => c.y), ...flights.map((f) => f[0])])].filter((y) => y > 2010).sort((a, b) => b - a);
  $('ry-year').innerHTML = years.map((y) => `<option>${y}</option>`).join('');

  const paths = geom.features.map((f) => [String(f.properties.id), path(f.geometry)]);
  const statePaths = states ? states.features.map((f) => [f.properties.st, path(f.geometry)]) : [];
  const svg = (label, list, fill) => `<svg viewBox="0 0 960 620" role="img" aria-label="${label}">${list
    .map(([k, d]) => `<path d="${d}" fill="${fill(k)}" stroke="#fff" stroke-width="0.4"/>`).join('')}</svg>`;
  const kpi = (label, value, sub) => `<div><div class="kpi-l">${label}</div><div class="kpi-v">${value}</div><div class="kpi-s">${sub}</div></div>`;
  const list = (title, items) => `<div><h4>${title}</h4><ol>${items.map((i) => `<li>${i}</li>`).join('') || '<li>None</li>'}</ol></div>`;
  const tally = (rows, key, val = () => 1) => Object.entries(rows.reduce((o, r) => { o[key(r)] = (o[key(r)] || 0) + val(r); return o; }, {}))
    .sort((a, b) => b[1] - a[1]);
  const pop = (a) => a.reduce((s, c) => s + c.p, 0);
  const miles = (f) => (arcs[`${f[6]}|${f[7]}`] || {}).m || 0;
  const total = (a) => a.reduce((s, f) => s + miles(f), 0);
  const route = (f) => `${f[6]}|${f[7]}`;

  const draw = () => {
    const y = Number($('ry-year').value);
    const added = C.filter((c) => c.y === y), upTo = C.filter((c) => c.y && c.y <= y);
    const before = new Set(C.filter((c) => c.y && c.y < y).map((c) => c.st));
    const newStates = [...new Set(added.map((c) => c.st))].filter((s) => !before.has(s));
    const allStates = new Set(upTo.map((c) => c.st));
    // Years without a hand-kept list fall back to every state visited so far
    const listed = byYear[y];
    const shown = new Set(listed ? [...listed, ...newStates] : allStates);
    const stateCount = shown.size - (shown.has('District of Columbia') ? 1 : 0);
    const byState = tally(added, (c) => c.st);
    const sorted = added.slice().sort((a, b) => b.p - a.p);
    const fl = flights.filter((f) => f[0] === y), prev = flights.filter((f) => f[0] === y - 1), old = flights.filter((f) => f[0] < y);
    const seenAp = new Set(old.flatMap((f) => [f[2], f[3]])), seenRt = new Set(old.map(route));
    const newAp = [...new Set(fl.flatMap((f) => [f[2], f[3]]))].filter((a) => !seenAp.has(a));
    const newRt = new Set(fl.map(route).filter((r) => !seenRt.has(r)));
    const longest = fl.slice().sort((a, b) => miles(b) - miles(a))[0];
    const vs = (now, was) => `${now >= was ? '+' : '−'}${nf(Math.abs(now - was))} vs ${y - 1}`;
    const cName = (c) => (c ? `${esc(c.n)}, ${esc(c.st)} (pop. ${nf(c.p)})` : 'None');
    const addedIds = new Set(added.map((c) => c.id)), oldIds = new Set(upTo.map((c) => c.id));

    $('ry-body').innerHTML = `
      <p class="kpi-s">${updated.startsWith(String(y)) ? `Year to date, as of ${esc(updated)}` : `Full year ${y}`}</p>
      <div class="ry-grid ry-kpis">
        ${kpi('Counties added', `+${nf(added.length)}`, `Cumulative: ${(100 * upTo.length / C.length).toFixed(1)}%`)}
        ${kpi('People added', `+${(pop(added) / 1e6).toFixed(1)}M`, `Cumulative: ${(100 * pop(upTo) / pop(C)).toFixed(1)}%`)}
        ${kpi('Flights', nf(fl.length), vs(fl.length, prev.length))}
        ${kpi('Miles flown', nf(total(fl)), vs(total(fl), total(prev)))}
      </div>
      <div class="ry-grid">
        <div><h4>Counties: <span style="color:${RED}">new in ${y}</span></h4>
          ${svg(`Counties added in ${y}`, paths, (id) => (addedIds.has(id) ? RED : oldIds.has(id) ? '#6bc3e6' : NONE))}</div>
        <div><h4>${stateCount} states visited ${listed ? `in ${y}` : `through ${y}`}${newStates.length ? ` (new: ${esc(newStates.join(', '))})` : ''}</h4>
          ${svg(`States visited through ${y}`, statePaths, (s) => (newStates.includes(s) ? RED : listed && shown.has(s) ? NAVY : allStates.has(s) ? LIGHT : NONE))}
          <div class="kpi-s">${listed ? `Dark blue: visited in ${y}. Light blue: visited before, not in ${y}.` : `Light blue: visited before ${y}.`} Red: first visit in ${y}.</div></div>
      </div>
      <div class="ry-grid">
        ${list('Biggest additions by state', byState.slice(0, 3).map(([s, n]) => `${esc(s)} (${n})`))}
        ${list('Top airlines by miles', tally(fl, (f) => f[1], miles).slice(0, 3).map(([a, m]) => `${esc(a)} (${nf(m)} mi)`))}
        <div><h4>New counties</h4><p>Largest: ${cName(sorted[0])}<br>Smallest: ${cName(sorted[sorted.length - 1])}</p></div>
        <div><h4>Flight highlights</h4><p>Longest: ${longest ? `${esc(longest[2])}–${esc(longest[3])} (${nf(miles(longest))} mi)` : 'None'}<br>
          ${newRt.size} new routes<br>${newAp.length} new airports${newAp.length ? `: ${esc(newAp.join(', '))}` : ''}</p></div>
      </div>`;
  };
  $('ry-year').addEventListener('change', draw);
  draw();
}
