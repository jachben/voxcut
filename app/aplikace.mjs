// Části, které má jen samostatná aplikace: stažení přepisovače, aktualizace, stránka Nastavení.
const W = window.WOXCUT, A = window.__APP, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vel = b => b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.round(b / 1e6) + ' MB';
const api = async (cesta, opt) => { const r = await fetch('/api/app/' + cesta, { cache: 'no-store', ...opt }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Nepovedlo se.'); return r.json(); };
let M = null, hlida = null, poStazeni = null;
const pamatujRychlost = new Map();

/* ---- přepisovače ---- */
async function nactiModely() {
  const drive = M; M = await api('modely');
  const hotovy = M.modely.find(m => m.stav === 'hotovo' && drive?.modely.find(x => x.id === m.id)?.stav !== 'hotovo');
  if (drive && hotovy) {
    await A.poZmeneModelu();
    A.toast('Přepisovač je stažený, teď funguje i bez internetu.', false, 6000);
    $('#apModel')?.remove();
    if (poStazeni) { const f = poStazeni; poStazeni = null; f(); }
  }
  vykresli();
  const bezi = M.modely.some(m => m.stav === 'stahuje' || m.stav === 'overuje');
  clearTimeout(hlida); hlida = bezi ? setTimeout(() => nactiModely().catch(() => {}), 700) : null;
  return M;
}
function zbyva(m) {
  const t = performance.now(), p = pamatujRychlost.get(m.id); if (!p || p.b > m.stazeno) { pamatujRychlost.set(m.id, { t, b: m.stazeno }); return ''; }
  const s = (t - p.t) / 1000, r = (m.stazeno - p.b) / s; if (s < 3 || r < 1e4) return '';
  const z = (m.bajty - m.stazeno) / r; return z > 90 ? ` · zbývá asi ${Math.ceil(z / 60)} min` : ` · zbývá asi ${Math.max(1, Math.round(z))} s`;
}
function radek(m, { vyber = true } = {}) {
  const bezi = m.stav === 'stahuje', proc = m.bajty ? Math.min(100, m.stazeno / m.bajty * 100) : 0, zvolen = M.vybrany === m.id;
  const stav = bezi ? `Staženo ${vel(m.stazeno)} z ${vel(m.bajty)}${zbyva(m)}` : m.stav === 'overuje' ? 'Kontroluji stažený soubor…' : m.stav === 'pozastaveno' ? `Pozastaveno na ${Math.round(proc)} %` : `${esc(m.popis)} · ${vel(m.bajty)}`;
  const tl = { neni: `<button class="btn sm" data-m="stahnout">Stáhnout</button>`, chyba: `<button class="btn sm" data-m="stahnout">Zkusit znovu</button>`, stahuje: `<button class="btn sm" data-m="pauza">Pozastavit</button>`, pozastaveno: `<button class="btn sm ghost" data-m="smazat">Zahodit</button><button class="btn sm" data-m="stahnout">Pokračovat</button>`, overuje: '',
    hotovo: `${m.vlastni && vyber ? '<button class="btn sm ghost" data-m="smazat">Smazat</button>' : ''}${zvolen ? '' : '<button class="btn sm" data-m="vybrat">Používat</button>'}` }[m.stav];
  return `<div class="ap-model" data-id="${m.id}"><div><b>${esc(m.nazev)}${zvolen ? '<span class="ap-stitek">Používá se</span>' : M.doporuceny === m.id ? '<span class="ap-stitek">Doporučený</span>' : ''}</b><small>${stav}</small>${m.chyba ? `<small class="ap-chyba">${esc(m.chyba)}</small>` : ''}</div><div class="utl">${tl}</div>${bezi || m.stav === 'overuje' || m.stav === 'pozastaveno' ? `<div class="progress"><i style="width:${proc.toFixed(1)}%"></i></div>` : ''}</div>`;
}
function vykresli() {
  const s = $('#apModely'); if (s && M) s.innerHTML = M.modely.map(m => radek(m)).join('');
  const o = $('#apModelSeznam'); if (!o || !M) return;
  const aktivni = M.modely.find(m => ['stahuje', 'overuje', 'pozastaveno', 'chyba'].includes(m.stav)), hlavni = aktivni || M.modely.find(m => m.id === M.doporuceny);
  const vse = $('#apModel').classList.contains('vse');
  o.innerHTML = (vse ? M.modely : [hlavni]).map(m => radek(m, { vyber: false })).join('');
  $('#apVse').hidden = vse || !!aktivni;
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  const id = b.closest('[data-id]').dataset.id, co = b.dataset.m;
  if (co === 'smazat' && !confirm('Smazat stažený přepisovač? Kdykoli ho stáhneš znovu.')) return;
  b.disabled = true; if (co === 'stahnout') pamatujRychlost.delete(id);
  try { await api(`modely/${co}?id=${encodeURIComponent(id)}`, { method: 'POST' }); if (co === 'vybrat' || co === 'smazat') await A.poZmeneModelu(); } catch (x) { A.toast(x.message, true); }
  nactiModely().catch(() => {});
});
/** Okno se stažením přepisovače. po = co udělat, až bude stažený. */
async function nabidniModel(po = null) {
  poStazeni = po; $('#apModel')?.remove();
  const d = document.createElement('div'); d.className = 'modal ap-okno'; d.id = 'apModel';
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="apNad"><h2 id="apNad">Stáhni si přepis řeči</h2><p>Stačí jednou. Potom titulky vznikají přímo v ${W.desktop ? 'počítači' : 'telefonu'} a video nikam neodchází.</p><div id="apModelSeznam"></div><div class="ap-dole"><button class="btn ghost" id="apVse">Jiné velikosti</button><button class="btn" id="apPozdeji">Zavřít</button></div></div>`;
  document.body.appendChild(d);
  $('#apPozdeji').onclick = () => { d.remove(); if (!M?.modely.some(m => m.stav === 'stahuje')) poStazeni = null; else A.toast('Stahování běží dál na pozadí.'); };
  $('#apVse').onclick = () => { d.classList.add('vse'); vykresli(); };
  await nactiModely();
}
window.__nabidniModel = () => nabidniModel();

/* ---- aktualizace ---- */
async function aktualizace(rucne = false) {
  let s; try { s = await api('aktualizace/zkontrolovat', { method: 'POST' }); } catch (e) { if (rucne) A.toast(e.message, true); return; }
  vykresliAkt(s);
  if (s.stav === 'nova' || s.stav === 'pripraveno') oknoAkt(s); else if (rucne) A.toast(s.stav === 'chyba' ? s.chyba : 'Máš nejnovější verzi.', s.stav === 'chyba');
}
function vykresliAkt(s) { const e = $('#apAkt'); if (e) e.textContent = s.stav === 'nova' ? `Je tu verze ${s.nova}` : s.stav === 'aktualni' ? 'Máš nejnovější verzi' : s.stav === 'chyba' ? s.chyba : `Verze ${s.verze}`; }
function oknoAkt(s) {
  $('#apAktOkno')?.remove(); const d = document.createElement('div'); d.className = 'modal ap-okno'; d.id = 'apAktOkno';
  d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h2>Nová verze Woxcutu</h2><p>${esc(s.poznamka || 'Vylepšení a opravy.')}</p><p>Projekty i nastavení zůstanou.</p><p class="ap-chyba" id="apAktChyba" hidden></p><div class="progress" id="apAktBar" hidden><i></i></div><div class="ap-dole"><button class="btn" id="apAktNe">Později</button><button class="btn primary" id="apAktAno">${s.stav === 'pripraveno' ? 'Nainstalovat' : `Stáhnout (${vel(s.bajty)})`}</button></div></div>`;
  document.body.appendChild(d); $('#apAktNe').onclick = () => d.remove();
  $('#apAktAno').onclick = async () => {
    const b = $('#apAktAno');
    if (W.platforma === 'android') { await api('aktualizace/stahnout', { method: 'POST' }); d.remove(); return; }   // stáhne ji prohlížeč, instalaci potvrdí systém
    if (s.stav === 'pripraveno') { b.disabled = true; try { await A.saveProject(); } catch {} const r = await api('aktualizace/nainstalovat', { method: 'POST' }); if (r.chyba) { $('#apAktChyba').textContent = r.chyba; $('#apAktChyba').hidden = false; b.disabled = false; } return; }
    b.disabled = true; $('#apAktChyba').hidden = true; $('#apAktBar').hidden = false; await api('aktualizace/stahnout', { method: 'POST' });
    for (;;) { await new Promise(r => setTimeout(r, 400)); s = await api('aktualizace'); const i = $('#apAktBar i'); if (!i) return; i.style.width = (s.postup * 100).toFixed(1) + '%'; if (s.stav !== 'stahuje') break; }
    b.disabled = false; b.textContent = s.stav === 'pripraveno' ? 'Nainstalovat' : 'Zkusit znovu'; if (s.chyba) { $('#apAktChyba').textContent = s.chyba; $('#apAktChyba').hidden = false; $('#apAktBar').hidden = true; }
  };
}
window.__aplikace = { aktualizace, nabidniModel };

/* ---- webová aplikace: instalace a nová verze ---- */
const samostatne = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: minimal-ui)').matches || navigator.standalone === true;
let nabidka = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); nabidka = e; });
addEventListener('appinstalled', () => { nabidka = null; A.toast('Woxcut je nainstalovaný.'); if (!stranka.hidden) nactiStranku(); });
async function nainstaluj() {
  if (nabidka) { const n = nabidka; nabidka = null; n.prompt(); return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1, safari = !ios && /Macintosh/.test(navigator.userAgent) && !/Chrome|Firefox/.test(navigator.userAgent);
  const sdilet = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px"><path d="M12 15V4M8 7.5 12 3.5l4 4M6 11H5v9h14v-9h-1"/></svg>';
  const kroky = ios ? [`Klepni na <b>Sdílet</b> ${sdilet}. V novějším iOS je schované pod <b>⋯</b>.`, 'Sjeď dolů a vyber <b>Přidat na plochu</b>.', 'Potvrď <b>Přidat</b> a otevři Woxcut jeho ikonou.'] : safari ? ['V horní liště otevři nabídku <b>Soubor</b>.', 'Vyber <b>Přidat do Docku</b> a potvrď.'] : ['Otevři nabídku prohlížeče <b>⋮</b>.', 'Vyber <b>Nainstalovat aplikaci</b> nebo <b>Přidat na plochu</b>.', 'Potvrď a otevři Woxcut jeho ikonou.'];
  const d = document.createElement('div'); d.className = 'modal ap-okno'; let k = 0;
  const kresli = () => { d.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h2>Přidat Woxcut na plochu</h2><p>Krok ${k + 1} z ${kroky.length}</p><p style="font-size:17px;line-height:1.5;color:var(--text);margin:14px 0">${kroky[k]}</p><div class="ap-dole"><button class="btn">${k ? 'Zpět' : 'Zavřít'}</button><button class="btn primary">${k < kroky.length - 1 ? 'Další krok' : 'Hotovo'}</button></div></div>`;
    const [a, b] = d.querySelectorAll('button'); a.onclick = () => { if (k) { k--; kresli(); } else d.remove(); }; b.onclick = () => { if (k < kroky.length - 1) { k++; kresli(); } else d.remove(); }; };
  kresli(); document.body.appendChild(d);
}
// příchod ze stránky ke stažení (…/app/?instalovat): rovnou nabídka instalace
if (W.platforma === 'web' && new URLSearchParams(location.search).has('instalovat')) {
  if (samostatne()) history.replaceState(null, '', './');
  else (async () => {
    for (let i = 0; i < 40 && (!nabidka || !crossOriginIsolated); i++) await new Promise(r => setTimeout(r, 150));
    history.replaceState(null, '', './'); if (!nabidka) return nainstaluj();
    const d = document.createElement('div'); d.className = 'modal ap-okno'; d.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h2>Nainstalovat Woxcut</h2><p>Dostane vlastní ikonu a otevře se bez lišt prohlížeče.</p><div class="ap-dole"><button class="btn">Teď ne</button><button class="btn primary">Nainstalovat</button></div></div>';
    const [a, b] = d.querySelectorAll('button'); a.onclick = () => d.remove(); b.onclick = () => { d.remove(); nainstaluj(); }; document.body.appendChild(d);
  })();
}
if (W.platforma === 'web' && 'serviceWorker' in navigator) (async () => {
  const reg = await navigator.serviceWorker.ready.catch(() => null); if (!reg) return;
  const pracuje = () => !!$('#btnTranscribe')?.disabled || !$('#exportModal').hidden || !$('#formatModal').hidden;
  const nabidni = sw => {
    if ($('#apSw')) return; const d = document.createElement('div'); d.className = 'modal ap-okno'; d.id = 'apSw';
    d.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h2>Je tu nová verze</h2><p>Projekty i nastavení zůstanou.</p><div class="ap-dole"><button class="btn">Později</button><button class="btn primary">Aktualizovat</button></div></div>';
    const [ne, ano] = d.querySelectorAll('button'); ne.onclick = () => d.remove();
    ano.onclick = async () => { ano.disabled = true; try { await A.saveProject(); } catch {} navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); sw.postMessage('zapni'); };
    const cekej = setInterval(() => { if (!pracuje()) { clearInterval(cekej); document.body.appendChild(d); } }, 1000);
  };
  if (reg.waiting && navigator.serviceWorker.controller) nabidni(reg.waiting);
  reg.addEventListener('updatefound', () => { const sw = reg.installing; sw?.addEventListener('statechange', () => { if (sw.state === 'installed' && navigator.serviceWorker.controller) nabidni(sw); }); });
  setInterval(() => reg.update().catch(() => {}), 3600e3);
  // první návštěva: po uložení aplikace se stránka jednou načte znovu, aby přepis využil všechna jádra
  if (!crossOriginIsolated && !sessionStorage.getItem('woxcut.izolace') && !window.__TS.S.file) { sessionStorage.setItem('woxcut.izolace', '1'); location.reload(); }
})();

/* ---- stránka Nastavení ---- */
const stranka = $('#pageAplikace');
async function nactiStranku() {
  const i = await api('info').catch(() => ({ verze: window.WOXCUT_VERZE }));
  const modelyWeb = $('#model') ? [...$('#model').options].filter(o => !o.value.startsWith('native:') && !(W.malo && /turbo/.test(o.value))) : [];
  stranka.innerHTML = `<h1>Nastavení</h1>
  <h2>Přepis řeči</h2>
  <div class="ukarta ap-karta" ${W.nativniPrepis ? 'id="apModely"' : ''}>${W.nativniPrepis ? '' : `<div class="ur"><div><b>Přesnost</b><small>Přepisovač se stáhne při prvním přepisu, pak funguje i bez internetu</small></div><select id="apWebModel">${modelyWeb.map(o => `<option value="${esc(o.value)}"${o.value === $('#model').value ? ' selected' : ''}>${esc(`${{ turbo: 'Nejpřesnější', small: 'Vyvážená', base: 'Nejrychlejší' }[/turbo|small|base/.exec(o.value)?.[0]]} (${W.velikost(o.value)})`)}</option>`).join('')}</select></div>`}</div>
  ${W.desktop ? `<h2>Soubory</h2><div class="ukarta"><div class="ur"><div><b>Hotová videa</b><small>${esc(i.knihovna)}</small></div><button class="btn sm" id="apSlozka">Otevřít</button></div><div class="ur"><div><b>Místo na disku</b><small id="apMisto">Počítám…</small></div><button class="btn sm ghost" id="apUklid">Uklidit dočasné soubory</button></div></div>` : ''}
  <h2>Aplikace</h2>
  <div class="ukarta"><div class="ur"><div><b>Woxcut ${esc(i.verze)}</b><small id="apAkt">${W.platforma === 'web' ? 'Aktualizuje se sám' : 'Nové verze se hledají při spuštění'}</small></div>${W.platforma === 'ios' ? '' : '<button class="btn sm" id="apAktBtn">Zkontrolovat aktualizace</button>'}</div>
  ${W.platforma === 'web' && !samostatne() ? `<div class="ur"><div><b>Nainstalovat aplikaci</b><small>Vlastní ikona a okno bez lišt prohlížeče</small></div><button class="btn sm primary" id="apInst">Nainstalovat</button></div>` : ''}
  <div class="ur"><div><b>Licence</b><small>Použité knihovny, písma a přepisovače</small></div><button class="btn sm ghost" id="apLic">Zobrazit</button></div></div>
  <h2>Co potřebuje internet</h2>
  <ul class="ukarta ap-seznam"><li><b>Bez internetu:</b> přepis, úpravy, styly, efekty i export.</li><li><b>S internetem:</b> první stažení přepisovače, přihlášení, platby a aktualizace.</li></ul>`;
  if (W.nativniPrepis) nactiModely().catch(() => {});
  if ($('#apWebModel')) $('#apWebModel').onchange = e => { $('#model').value = e.target.value; $('#model').dispatchEvent(new Event('change')); };
  if ($('#apSlozka')) {
    $('#apSlozka').onclick = () => fetch('/api/uloziste/otevrit', { method: 'POST', body: JSON.stringify({ cesta: i.knihovna }) });
    const misto = async () => { const u = await (await fetch('/api/uloziste')).json(), s = k => u.sekce.find(x => x.klic === k)?.bajty || 0; $('#apMisto').textContent = `Videa ${vel(s('videa'))}, přepisovače ${vel(s('modely'))}, dočasné ${vel(s('mezipamet'))}. Volno ${vel(u.volno)}.`; };
    misto(); $('#apUklid').onclick = async () => { const r = await (await fetch('/api/uloziste/uklid', { method: 'POST', body: JSON.stringify({ co: 'mezipamet' }) })).json(); A.toast(r.smazano ? `Uvolněno ${vel(r.smazano)}.` : 'Není co uklízet.'); misto(); };
  }
  if ($('#apInst')) $('#apInst').onclick = nainstaluj;
  if ($('#apAktBtn')) $('#apAktBtn').onclick = () => aktualizace(true);
  $('#apLic').onclick = async () => { const d = document.createElement('div'); d.className = 'modal ap-okno'; d.innerHTML = '<div class="box" style="width:min(720px,100%)"><h2>Licence</h2><pre style="white-space:pre-wrap;font:12px/1.5 ui-monospace,monospace;max-height:60vh;overflow:auto"></pre><div class="ap-dole"><button class="btn">Zavřít</button></div></div>'; d.querySelector('pre').textContent = await (await fetch('LICENCE.txt')).text(); d.querySelector('button').onclick = () => d.remove(); document.body.appendChild(d); };
}
new MutationObserver(() => { if (!stranka.hidden) nactiStranku(); }).observe(stranka, { attributes: true, attributeFilter: ['hidden'] });

/* ---- přepis bez staženého přepisovače nejdřív nabídne stažení ---- */
$('#btnTranscribe')?.addEventListener('click', async e => {
  if (!W.nativniPrepis || M?.modely.some(m => m.stav === 'hotovo')) return;
  e.stopImmediatePropagation(); e.preventDefault();
  await nactiModely(); if (M.modely.some(m => m.stav === 'hotovo')) { $('#btnTranscribe').click(); return; }
  nabidniModel(() => $('#btnTranscribe').click());
}, true);
/* ---- uložit kopii hotového videa jinam ---- */
if (W.desktop) $('#exSaveAs')?.addEventListener('click', async e => {
  e.preventDefault(); e.stopImmediatePropagation();
  const cesta = new URL(e.currentTarget.href).searchParams.get('path'), r = await fetch('/api/app/ulozit-jako', { method: 'POST', body: JSON.stringify({ path: cesta }) }).then(x => x.json()).catch(() => ({}));
  if (r.ok) A.toast('Kopie je uložená.'); else if (r.error) A.toast(r.error, true);
}, true);
/* ---- systém: běžící práce, otevření souboru z Finderu nebo Průzkumníka ---- */
if (W.desktop) {
  let posl = false; setInterval(() => { const b = !!$('#btnTranscribe')?.disabled || !$('#exRunning').hidden && !$('#exportModal').hidden || !$('#formatModal').hidden && !$('#fmBezi').hidden; if (b !== posl) { posl = b; W.prace(b); } }, 1000);
  W.naOtevreni(async x => { const r = await fetch('/api/najdi-video/soubor?token=' + x.token); if (r.ok) A.openFile(new File(await (async () => { const c = [], t = r.body.getReader(); for (;;) { const { done, value } = await t.read(); if (done) return c; c.push(value); } })(), x.jmeno, { lastModified: x.zmeneno })); });
}
navigator.storage?.persist?.().catch(() => {});
let uvedeno = false;
const poUvodu = async () => {
  if (uvedeno) return; uvedeno = true;
  if (W.nativniPrepis) { await nactiModely().catch(() => {}); if (M && !M.modely.some(m => m.stav === 'hotovo')) nabidniModel(); }
  if (W.platforma !== 'web') setTimeout(() => aktualizace(false), 4000);
};
addEventListener('woxcut-pripraven', poUvodu); if (window.__pripraven) poUvodu();
requestAnimationFrame(() => requestAnimationFrame(() => W.pripraveno?.()));
if (W.desktop && W.platforma !== 'mac' && $('#exReveal')) $('#exReveal').textContent = 'Zobrazit ve složce';
