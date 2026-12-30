// Keeps the tab and filters in the URL, e.g. #flights&flt-air=JetBlue
const FILTERS = { summary: [], review: ['ry-year'], flights: ['flt-air', 'flt-apt', 'flt-eq', 'flt-cls', 'flt-mfr', 'flt-mon', 'flt-sp'], rail: ['rail-type', 'rail-op', 'rail-yr'] };

export function initLinks() {
  const tabButton = (t) => document.querySelector(`#tabs button[data-tab="${t}"]`);
  const current = () => document.querySelector('#tabs button.on').dataset.tab;
  const defaults = {};
  Object.values(FILTERS).flat().forEach((id) => { const s = document.getElementById(id); if (s) defaults[id] = s.value; });

  const read = () => {
    const [tab, ...rest] = location.hash.slice(1).split('&');
    const name = FILTERS[tab] || tabButton(tab) ? tab : 'summary';
    const wanted = new URLSearchParams(rest.join('&'));
    tabButton(name).click();
    (FILTERS[name] || []).forEach((id) => {
      const s = document.getElementById(id);
      const v = wanted.get(id) ?? defaults[id];
      if (s && s.value !== v && [...s.options].some((o) => o.value === v)) {
        s.value = v;
        s.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  };
  const write = () => {
    const tab = current(), q = new URLSearchParams();
    (FILTERS[tab] || []).forEach((id) => {
      const s = document.getElementById(id);
      if (s && s.value !== defaults[id]) q.set(id, s.value);
    });
    const hash = `#${tab}${q.size ? `&${q}` : ''}`;
    if (hash !== location.hash) history.replaceState(null, '', hash);
  };
  read();
  window.addEventListener('hashchange', read);
  ['click', 'change'].forEach((e) => document.addEventListener(e, () => setTimeout(write, 0)));
}
