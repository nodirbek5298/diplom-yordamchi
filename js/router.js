/* Bo'limlar orasida o'tish: #diplom, #taqdimot yoki bosh sahifa */
'use strict';

(() => {
  const VIEWS = { diplom: 'app-diplom', taqdimot: 'app-taqdimot' };
  function show() {
    const m = location.hash.replace('#', '');
    const mode = VIEWS[m] ? m : '';
    $('home').hidden = !!mode;
    Object.entries(VIEWS).forEach(([k, id]) => $(id).hidden = k !== mode);
    $('modes').hidden = !mode;
    $$('#modes [data-mode]').forEach(a => a.classList.toggle('on', a.dataset.mode === mode));
    document.title = (mode === 'diplom' ? 'Diplom ishi' : mode === 'taqdimot' ? 'Taqdimot' : 'Bosh sahifa') + ' — Bitiruv';
    scrollTo(0, 0);
  }
  addEventListener('hashchange', show);
  show();
})();
