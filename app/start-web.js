// Spustí se dřív než zbytek aplikace. V počítači je most window.WOXCUT už hotový (Electron), v telefonu ho připraví tenhle soubor.
(() => {
  if (window.WOXCUT?.desktop) { document.documentElement.classList.add('app-pc', 'app-' + window.WOXCUT.platforma); return; }
  const C = window.Capacitor, platforma = C?.getPlatform?.() || 'web', android = platforma === 'android';
  const malo = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  const gpu = !malo && !!navigator.gpu && !/^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
  const velikost = id => (malo ? { turbo: '1 GB', small: '330 MB', base: '150 MB' } : gpu ? { turbo: '1,6 GB', small: '660 MB', base: '190 MB' } : { turbo: '1,3 GB', small: '710 MB', base: '230 MB' })[/turbo|small|base/.exec(id)?.[0]];
  window.WOXCUT = { malo, velikost, desktop: false, platforma, nativniPrepis: android, telefon: platforma !== 'web' };
  document.documentElement.classList.add('app-mobil', 'app-' + platforma);
  const puvodni = window.fetch.bind(window), api = import('./web-api.mjs').then(m => m.vytvor({ platforma, fetch: puvodni }));
  window.fetch = async (co, opt = {}) => {
    const url = typeof co === 'string' ? co : co.url || String(co);
    if (!url.startsWith('/api/')) return puvodni(co, opt);
    return (await api).vyrid(url, opt);
  };
  window.__woxcutApi = api;
})();
