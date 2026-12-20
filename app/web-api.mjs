// Místní funkce aplikace v telefonu a ve webové aplikaci (PWA): stejné adresy /api/… jako verze pro počítač, ale bez serveru.
// Android přepisuje řeč nativním whisper.cpp (modul WoxcutNative), iPhone a web modelem přímo v prohlížeči.
import { vytvorUcet, tokenZCookie, pravopisSk } from './jadro.mjs';
import { MODELY, ZDROJ_MODELU, model, doporuc, argumenty, slova } from './modely.mjs';
const cekej = ms => new Promise(r => setTimeout(r, ms));
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
const KUS = 768 * 1024;   // násobek tří: kusy base64 na sebe navazují
const ls = { get: k => { try { return JSON.parse(localStorage.getItem('woxcut.' + k)); } catch { return null; } }, set: (k, v) => v == null ? localStorage.removeItem('woxcut.' + k) : localStorage.setItem('woxcut.' + k, JSON.stringify(v)) };
const VYDANI = 'https://jachben.github.io/voxcut/verze.json', STAZENI = 'https://jachben.github.io/voxcut/stahnout.html';
const novejsi = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };

export async function vytvor({ platforma, fetch: sit }) {
  const P = window.Capacitor?.Plugins || {}, N = platforma === 'android' ? P.WoxcutNative : null, APKA = platforma !== 'web', VERZE = window.WOXCUT_VERZE;
  const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'Content-Type': 'application/json' } });
  const chyba = (t, status = 400) => Object.assign(new Error(t), { status });

  // ---- účet: v aplikaci jde požadavek mimo prohlížeč (bez cookies stránky), token leží v bezpečném úložišti systému
  const http = async (url, { method = 'GET', body, headers = {}, timeout = 12000 } = {}) => {
    if (!APKA) { if (method !== 'GET' || headers.Cookie || !url.startsWith('https://raw.') && !url.startsWith('https://jachben.github.io/')) throw new Error('jen v aplikaci'); const r = await sit(url, { signal: AbortSignal.timeout(timeout) }); return { status: r.status, text: await r.text() }; }
    const r = await P.CapacitorHttp.request({ url, method, headers, data: body, responseType: 'text', connectTimeout: timeout, readTimeout: timeout });
    const h = Object.entries(r.headers || {}).find(([k]) => k.toLowerCase() === 'set-cookie')?.[1];
    return { status: r.status, text: typeof r.data === 'string' ? r.data : JSON.stringify(r.data), token: tokenZCookie(h) };
  };
  const trezor = P.WoxcutNative, tajne = APKA && trezor ? { get: async () => (await trezor.tajneCist()).hodnota || null, set: async t => { await trezor.tajneUlozit({ hodnota: t || '' }); } } : { get: async () => null, set: async () => {} };
  const ucet = vytvorUcet({ uloziste: { get: async k => ls.get('ucet.' + k), set: async (k, v) => ls.set('ucet.' + k, v) }, tajne, http, zarizeni: `Woxcut/${VERZE} (${platforma}) VoxcutHost/mobil` });

  // ---- přepisovače (Android)
  let info = null; const zarizeni = async () => info ||= await N.zarizeni();
  async function modely() {
    const z = await zarizeni(), s = await N.modelyStav({ soubory: MODELY.map(m => m.soubor) }), mam = m => s.stav[m.soubor], v = ls.get('model');
    const hotove = MODELY.filter(m => mam(m).bajty === m.bajty), vyb = hotove.find(m => m.id === v) || hotove[0];
    return { vybrany: vyb?.id || null, doporuceny: doporuc({ ramGB: z.ramGB, mobil: true, volno: s.volno }), volno: s.volno, ramGB: Math.round(z.ramGB), modely: MODELY.filter(m => m.mobil || mam(m).bajty).map(m => {
      const x = mam(m), je = x.bajty === m.bajty; return { id: m.id, nazev: m.nazev, popis: m.popis, bajty: m.bajty, ram: m.ram, stav: je ? 'hotovo' : x.stav || (x.cast ? 'pozastaveno' : 'neni'), stazeno: je ? m.bajty : x.cast, chyba: x.chyba || null, vlastni: true }; }) };
  }
  const prepisy = new Map();

  // ---- kopie otevřených videí: telefon ani iPhone nedovolí aplikaci později otevřít tentýž soubor, proto si ho uloží do svého úložiště
  const slozka = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('videa', { create: true });
  const klic = (j, v) => `${v}_${encodeURIComponent(String(j).normalize('NFC')).slice(0, 180)}`;
  const nalezena = new Map();
  async function uloz(file) {
    const d = await slozka(), k = klic(file.name, file.size), { quota = 0, usage = 0 } = await navigator.storage.estimate();
    try { if ((await (await d.getFileHandle(k)).getFile()).size === file.size) return; } catch {}
    const jine = []; for await (const [n, h] of d.entries()) { const f = await h.getFile(); jine.push({ n, b: f.size, t: f.lastModified }); }
    jine.sort((a, b) => a.t - b.t);   // nejstarší kopie uvolní místo novým; zůstává nejvýš 10 videí
    let volno = quota - usage; while (jine.length && (volno < file.size * 2 + 500e6 || jine.length >= 10)) { const x = jine.shift(); await d.removeEntry(x.n); volno += x.b; }
    if (volno < file.size * 2 + 500e6) return;
    const h = await d.getFileHandle(k, { create: true }); if (!h.createWritable) { await d.removeEntry(k); return; }
    const w = await h.createWritable(); await file.stream().pipeTo(w);
  }
  // novější Android tohle otevírání nabízí, ale přístup k souboru po restartu zmizí; v telefonu proto vždy platí vlastní kopie
  if (APKA || window.WOXCUT.telefon) {
    window.showOpenFilePicker = undefined;
    // telefon před prvním spuštěním ukazuje šedou ikonu nebo černou plochu místo prvního záběru
    const PRAZDNY = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    document.addEventListener('loadstart', e => { if (e.target.tagName === 'VIDEO' && !e.target.poster) e.target.poster = PRAZDNY; }, true);
    document.addEventListener('loadeddata', e => { const v = e.target; if (v.tagName === 'VIDEO' && v.paused && v.currentTime === 0) v.currentTime = 0.001; }, true);
  }
  if (!window.showOpenFilePicker) window.WOXCUT.otevreno = f => { setTimeout(() => uloz(f).catch(() => {}), 3000); };

  // ---- hotové soubory: video do galerie, ostatní přes nabídku sdílení
  async function docasny(blob, jmeno, postup) {
    if (N) { for (let o = 0; o < Math.max(1, blob.size); o += KUS) { await N.zapis({ soubor: jmeno, data: await b64(blob.slice(o, o + KUS)), pridat: o > 0 }); postup?.(o / blob.size); } return (await N.cesta({ soubor: jmeno })).uri; }
    for (let o = 0; o < Math.max(1, blob.size); o += KUS) { const data = await b64(blob.slice(o, o + KUS)); await P.Filesystem[o ? 'appendFile' : 'writeFile']({ path: jmeno, data, directory: 'CACHE' }); postup?.(o / blob.size); }
    return (await P.Filesystem.getUri({ path: jmeno, directory: 'CACHE' })).uri;
  }
  async function predej(blob, jmeno) {
    const T = window.__APP?.toast || (() => {}), cisty = jmeno.replace(/[\/\\:*?"<>|]/g, '_');
    if (/\.(mp4|mov)$/i.test(cisty)) {
      T('Ukládám do galerie…', false, 60000);
      const uri = await docasny(blob, cisty);
      if (N) await N.doGalerie({ soubor: cisty, typ: /mov$/i.test(cisty) ? 'video/quicktime' : 'video/mp4' }); else await P.Media.saveVideo({ path: uri });
      document.querySelectorAll('.toast').forEach(t => t.remove()); T('Video je v galerii.');
      const a = document.querySelector('#exDownload'); if (a) { a.hidden = false; a.textContent = 'Sdílet'; a.removeAttribute('download'); a.href = '#'; a.onclick = e => { e.preventDefault(); e.stopPropagation(); P.Share.share({ title: cisty, files: [uri] }).catch(() => {}); }; }
      const t = document.querySelector('#exDoneTxt'); if (t) t.textContent = 'Hotovo. Video je uložené v galerii.';
    } else P.Share.share({ title: cisty, files: [await docasny(blob, cisty)] }).catch(() => {});
  }
  if (APKA) {
    const proved = async a => { try { await predej(await (await sit(a.href)).blob(), a.download || 'woxcut'); } catch (e) { console.error(e); window.__APP?.toast('Soubor se nepodařilo uložit: ' + (e.message || e), true, 8000); } };
    const klik = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download && this.href.startsWith('blob:')) proved(this); else klik.call(this); };
    document.addEventListener('click', e => { const a = e.target.closest?.('a'); if (!a) return; if (a.download && a.href.startsWith('blob:')) { e.preventDefault(); proved(a); } else if (/^https:/.test(a.href) && new URL(a.href).origin !== location.origin) { e.preventDefault(); P.App && N ? N.otevriWeb({ url: a.href }) : window.open(a.href, '_system'); } }, true);
    // dlouhé video se při exportu zapisuje rovnou do úložiště, ne do paměti
    // do galerie jde až po úspěšném konci: knihovna soubor zavírá i při chybě a zrušení, a pak je prázdný nebo neúplný
    let hotovy = null; window.__poExportu = async ok => { const h = hotovy; hotovy = null; try { if (ok && h) await predej(await h.h.getFile(), h.jmeno); } finally { await (await navigator.storage.getDirectory()).removeEntry('export.tmp').catch(() => {}); } };
    if (window.FileSystemFileHandle?.prototype.createWritable) window.showSaveFilePicker = async o => {
      hotovy = null; const d = await navigator.storage.getDirectory(), h = await d.getFileHandle('export.tmp', { create: true });
      return { createWritable: async () => { const w = await h.createWritable(); return new WritableStream({ write: c => w.write(c), abort: () => w.abort(), close: async () => { await w.close(); hotovy = { h, jmeno: o.suggestedName }; } }); } };
    };
    // obrazovka zůstane rozsvícená, dokud běží přepis nebo export
    let sviti = false; setInterval(() => { const q = s => document.querySelector(s), b = !!q('#btnTranscribe')?.disabled || !!q('#exportModal') && !q('#exportModal').hidden && !q('#exRunning').hidden || !!q('#formatModal') && !q('#formatModal').hidden && !q('#fmBezi').hidden; if (b !== sviti) { sviti = b; trezor?.nezhasinat({ ano: b }); } }, 1000);
    // tlačítko zpět v Androidu zavře okno, potom se vrací na úvod a teprve nakonec aplikaci schová
    P.App?.addListener('backButton', async () => {
      const m = [...document.querySelectorAll('.modal')].filter(x => !x.hidden).pop();
      if (m) { const b = [...m.querySelectorAll('button')].find(x => x.offsetParent && /^(Zavřít|Zrušit|Později|Pokračovat bez účtu)$/.test(x.textContent.trim())); b?.click(); return; }
      const domu = document.querySelector('[data-go="domu"]:not(.on):not(.brand)'); if (domu) { await window.__APP?.saveProject?.(); domu.click(); } else P.App.minimizeApp();
    });
    P.App?.addListener('appStateChange', s => { if (!s.isActive) window.__APP?.saveProject?.(); });
    P.Keyboard?.addListener('keyboardWillShow', () => document.documentElement.classList.add('klavesnice')); P.Keyboard?.addListener('keyboardWillHide', () => document.documentElement.classList.remove('klavesnice'));
    addEventListener('load', () => setTimeout(() => P.SplashScreen?.hide(), 300)); setTimeout(() => P.SplashScreen?.hide(), 4000);
  }

  async function vyrid(url, opt = {}) {
    const u = new URL(url, 'https://x'), c = u.pathname, q = u.searchParams, M = (opt.method || 'GET').toUpperCase();
    try {
      if (/^\/api\/(ucet|platba|kontakt|zpravy|admin)(\/|$)/.test(c)) {
        if (!APKA && !['/api/ucet/stav', '/api/ucet/export-kontrola', '/api/ucet/export-hotovo'].includes(c)) { const t = 'Přihlášení funguje v aplikaci pro počítač a Android. Tady můžeš pokračovat bez účtu.'; return json({ ok: false, chyba: t, error: t }); }
        const r = await ucet.vyrid(c + u.search, M, typeof opt.body === 'string' ? opt.body : ''); return json(r.json, r.status);
      }
      switch (c) {
        case '/api/version': return json({ app: 'voxsub', verze: VERZE, verze_kodu: VERZE, rezim: 'zdarma', poznamka: '', oznameni: '' });
        case '/api/app/info': return json({ platforma, verze: VERZE, ...(N ? await zarizeni() : {}) });
        case '/api/app/aktualizace': case '/api/app/aktualizace/zkontrolovat': {
          if (!APKA) { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); await cekej(1500); return json({ stav: 'aktualni', verze: VERZE, ceka: !!r?.waiting }); }
          const v = JSON.parse((await http(VYDANI + '?t=' + Date.now())).text), a = v.android;
          if (N && a && novejsi(v.verze, VERZE)) return json({ stav: 'nova', verze: VERZE, nova: v.verze, poznamka: v.poznamka, bajty: a.bajty, postup: 0 });
          return json({ stav: 'aktualni', verze: VERZE });
        }
        // Android: novou verzi stáhne prohlížeč ze stránky ke stažení, instalaci potvrzuje systém a ten také hlídá stejný podpis
        case '/api/app/aktualizace/stahnout': if (N) await N.otevriWeb({ url: STAZENI }); return json({ stav: 'nova', verze: VERZE });
        case '/api/app/aktualizace/nainstalovat': return json({ stav: 'aktualni', verze: VERZE });
      }
      if (N) switch (c) {
        case '/api/app/modely': return json(await modely());
        case '/api/app/modely/stahnout': { const m = model(q.get('id')); if (!m) throw chyba('Neznámý model.'); await N.modelStahni({ url: ZDROJ_MODELU + m.soubor, soubor: m.soubor, bajty: m.bajty, sha256: m.sha256 }); await cekej(100); return json(await modely()); }
        case '/api/app/modely/pauza': await N.modelPauza({ soubor: model(q.get('id')).soubor }); await cekej(300); return json(await modely());
        case '/api/app/modely/smazat': await N.modelSmaz({ soubor: model(q.get('id')).soubor }); return json(await modely());
        case '/api/app/modely/vybrat': ls.set('model', q.get('id')); return json(await modely());
        case '/api/whisper/available': { const m = await modely(); return json({ available: !!m.vybrany, model: m.vybrany }); }
        case '/api/whisper/start': {
          const m = model((await modely()).vybrany); if (!m) throw chyba('Nejdřív stáhni přepisovač.', 409);
          const id = 'p' + Date.now() + Math.floor(Math.random() * 1e4); await docasny(opt.body, id + '.wav');
          const z = await zarizeni(), args = argumenty({ m, soubor: '{MODEL}', wav: '{DATA}/' + id + '.wav', out: '{DATA}/' + id, lang: q.get('lang') || 'cs', beam: Math.min(3, +q.get('beam') || 3), vlakna: Math.max(2, Math.min(4, Math.ceil(z.jadra / 2))), prompt: q.get('prompt') });
          await N.prepis({ id, model: m.soubor, args }); prepisy.set(id, 1); return json({ id });
        }
        case '/api/whisper/job': {
          const id = q.get('id'), s = await N.prepisStav({ id }); if (!s.zna) return json({}, 404);
          let result = null; if (s.hotovo && !s.chyba) result = JSON.stringify(slova(Uint8Array.from(atob(s.vysledek), x => x.charCodeAt(0))));
          return json({ progress: s.postup, done: s.hotovo, error: s.chyba || null, result });
        }
        case '/api/whisper/cancel': await N.prepisZrus({ id: q.get('id') || '' }); return json({});
      }
      switch (c) {
        case '/api/app/modely': return json({ vybrany: null, doporuceny: null, modely: [] });
        case '/api/whisper/available': return json({ available: false });
        case '/api/whisper/cancel': case '/api/native-export/cancel': return json({});
        case '/api/native-export/available': return json({ available: false, overlay: false });
        case '/api/modely': return json({}, 404);   // modely se berou přímo z Hugging Face a ukládají v zařízení
        case '/api/historie': return json(M === 'GET' ? [] : { ok: true });
        case '/api/historie/smazat': case '/api/export/reveal': case '/api/uloziste/otevrit': return json({ ok: true });
        case '/api/pravopis': return json({});   // český slovník umí jen macOS
        case '/api/pravopis-sk': return json(await pravopisSk(JSON.parse(opt.body || '{}').words || [], async () => (await sit('slovniky/sk.txt')).text()));
        case '/api/najdi-video': { try { const d = await slozka(), f = await (await d.getFileHandle(klic(q.get('jmeno'), q.get('velikost')))).getFile(), t = crypto.randomUUID(); nalezena.set(t, f); return json({ ok: true, token: t, slozka: 'Woxcut' }); } catch { return json({ ok: false }); } }
        case '/api/najdi-video/soubor': { const f = nalezena.get(q.get('token')); return f ? new Response(f, { headers: { 'Content-Type': f.type || 'video/mp4' } }) : json({}, 404); }
        case '/api/uloziste': { const e = await navigator.storage.estimate(); return json({ knihovna: '', volno: (e.quota || 0) - (e.usage || 0), sekce: [], balicky: [], stare: [] }); }
      }
      return json({ ok: false, error: 'Tahle funkce je jen ve verzi pro počítač.' }, 404);
    } catch (e) { console.error(c, e); return json({ ok: false, error: e.message || String(e), chyba: e.message || String(e) }, e.status || 500); }
  }
  return { vyrid };
}
