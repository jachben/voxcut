// Společné jádro aplikace pro počítač i telefon: účet (s prací bez připojení) a slovenský pravopis.
// Aplikace jde používat bez účtu se stejným limitem jako verze zdarma na webu. Přihlášení jde na server Woxcutu;
// jeho adresa se může měnit, proto se čte z veřejného repozitáře. Server nikdy nedostane video ani zvuk.
export const ZDARMA = { videi: 5, delka: 120 };
const ADRESY = ['https://raw.githubusercontent.com/jachben/voxcut/main/adresa.json', 'https://jachben.github.io/voxcut/adresa.json'];
const mesic = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const dalsiMesic = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth() + 1, 1); return `1. ${x.getMonth() + 1}. ${x.getFullYear()}`; };
const delkaText = s => s % 60 === 0 ? `${s / 60} min` : `${s} s`;
const NEDOSTUPNY = 'Server s účty teď není dostupný. Aplikaci můžeš používat dál, přihlášení zkus později.';

/**
 * uloziste: { get(klic), set(klic, hodnota) } – obyčejná data; tajne: { get(), set(token|null) } – šifrované uložení přihlášení
 * http(url, { method, body, headers, timeout }) → { status, text, token? }   (token = nové přihlášení ze serveru)
 */
export function vytvorUcet({ uloziste, tajne, http, zarizeni = 'Woxcut' }) {
  let adresa = null, adresaCas = 0;
  async function server(znovu = false) {
    if (adresa && !znovu && Date.now() - adresaCas < 600e3) return adresa;
    for (const u of ADRESY) {
      try {
        const r = await http(u + '?t=' + Math.floor(Date.now() / 60000), { timeout: 8000 });
        const a = new URL(JSON.parse(r.text).adresa);
        if (r.status === 200 && a.protocol === 'https:') { adresa = a.origin; adresaCas = Date.now(); await uloziste.set('adresa', adresa); return adresa; }
      } catch {}
    }
    return adresa || (adresa = await uloziste.get('adresa')) || null;
  }
  async function naServer(cesta, { method = 'GET', body, timeout = 12000 } = {}) {
    const token = await tajne.get(), hlav = { 'User-Agent': zarizeni, 'Content-Type': 'application/json', ...(token ? { Cookie: 'ts_token=' + token } : {}) };
    for (const znovu of [false, true]) {
      const a = await server(znovu); if (!a) break;
      try {
        const r = await http(a + cesta, { method, body, headers: hlav, timeout });
        const json = JSON.parse(r.text);   // tunel bez serveru vrací HTML stránku → bereme jako nedostupné
        if (r.token !== undefined) await tajne.set(r.token || null);
        return { status: r.status, json };
      } catch {}
    }
    return null;
  }
  const mistni = async () => { const m = await uloziste.get('spotreba'); return m?.mesic === mesic() ? m.pocet : 0; };
  const hostStav = async () => {
    const pouzito = await mistni();
    return { prihlasen: false, host: true, rezim: 'zdarma', zdarma_rezim: true, limit: ZDARMA.videi, pouzito, zbyva: Math.max(0, ZDARMA.videi - pouzito), max_delka_s: ZDARMA.delka, dalsi_mesic: dalsiMesic(), tarify: [] };
  };
  async function zUlozeneho() {
    const c = await uloziste.get('stav'); if (!c?.prihlasen) return null;
    const ceka = (await uloziste.get('ceka'))?.pocet || 0;
    return { ...c, offline: true, pouzito: (c.pouzito || 0) + ceka, zbyva: Math.max(0, (c.zbyva || 0) - ceka) };
  }
  async function stav() {
    if (!await tajne.get()) return hostStav();
    const r = await naServer('/api/ucet/stav');
    if (r && r.status === 200 && 'prihlasen' in r.json) {
      if (!r.json.prihlasen) { await tajne.set(null); await uloziste.set('stav', null); await uloziste.set('ceka', null); return hostStav(); }
      // videa vyexportovaná bez připojení se započítají, jakmile je server zase dostupný
      let s = r.json, ceka = (await uloziste.get('ceka'))?.pocet || 0;
      while (ceka > 0) { const h = await naServer('/api/ucet/export-hotovo', { method: 'POST' }); if (!h?.json?.stav) break; s = h.json.stav; ceka--; await uloziste.set('ceka', { pocet: ceka }); }
      await uloziste.set('stav', s);
      return s;
    }
    return await zUlozeneho() || hostStav();
  }
  function rozhodni(s, delka) {
    if (s.osobni) return null;
    if (delka > (s.max_delka_s || ZDARMA.delka) + 0.5) return `Vyexportovat jde video nejvýš ${delkaText(s.max_delka_s || ZDARMA.delka)} dlouhé – zkrať ho, prosím.`;
    if ((s.zbyva ?? 0) <= 0) return `Vyčerpal jsi všechna videa pro tenhle měsíc (${s.limit}). Další ti naskočí ${s.dalsi_mesic || dalsiMesic()}.`;
    return null;
  }
  return {
    server, stav,
    /** Vyřídí /api/ucet/*, /api/platba/*, /api/kontakt, /api/zpravy; vrací { status, json }. */
    async vyrid(cesta, method = 'GET', body = '') {
      const [cista] = cesta.split('?');
      if (cista === '/api/ucet/stav') return { status: 200, json: await stav() };
      const prihlasen = !!await tajne.get();
      if (cista === '/api/ucet/export-kontrola') {
        const delka = +(JSON.parse(body || '{}').delka || 0);
        if (prihlasen) { const r = await naServer(cesta, { method, body }); if (r && r.status === 200) return r; }
        const s = prihlasen ? await zUlozeneho() || await hostStav() : await hostStav(), chyba = rozhodni(s, delka);
        return { status: 200, json: { ok: !chyba, chyba, stav: s } };
      }
      if (cista === '/api/ucet/export-hotovo') {
        if (prihlasen) {
          const r = await naServer(cesta, { method, body }); if (r?.json?.stav) { await uloziste.set('stav', r.json.stav); return r; }
          await uloziste.set('ceka', { pocet: ((await uloziste.get('ceka'))?.pocet || 0) + 1 });
          return { status: 200, json: { ok: true, stav: await zUlozeneho() || await hostStav() } };
        }
        await uloziste.set('spotreba', { mesic: mesic(), pocet: await mistni() + 1 });
        return { status: 200, json: { ok: true, stav: await hostStav() } };
      }
      if (cista === '/api/ucet/odhlaseni') { await naServer(cesta, { method: 'POST', timeout: 4000 }); await tajne.set(null); await uloziste.set('stav', null); return { status: 200, json: { ok: true } }; }
      const r = await naServer(cesta, { method, body: method === 'GET' ? undefined : body });
      if (!r) return { status: 200, json: { ok: false, chyba: NEDOSTUPNY, error: NEDOSTUPNY } };
      if (r.json?.stav?.prihlasen) await uloziste.set('stav', r.json.stav);
      if (cista === '/api/ucet/smazat' && r.json?.ok) { await tajne.set(null); await uloziste.set('stav', null); }
      return r;
    },
  };
}
/** Token z hlavičky Set-Cookie: undefined = beze změny, '' = odhlášeno. */
export function tokenZCookie(h) { const m = /(?:^|[,\s])ts_token=([^;]*)/.exec(Array.isArray(h) ? h.join(', ') : h || ''); return m ? m[1] : undefined; }

// ---- Slovenský pravopis (stejný postup jako na serveru): slovo, které skoro neexistuje, se přepíše na podobně znějící běžný tvar,
// ale jen když vychází jediný jasný kandidát.
const Z = { 'a': [['á', .3], ['ä', .3]], 'á': [['a', .3]], 'ä': [['a', .3], ['e', .5]], 'e': [['é', .3], ['ä', .5]], 'é': [['e', .3]], 'o': [['ó', .3], ['ô', .3]], 'ó': [['o', .3]], 'ô': [['o', .3], ['ú', .5]],
  'u': [['ú', .3]], 'ú': [['u', .3]], 'i': [['í', .3], ['y', .4], ['ý', .5]], 'í': [['i', .3], ['ý', .4]], 'y': [['ý', .3], ['i', .4], ['í', .5]], 'ý': [['y', .3], ['í', .4]],
  'l': [['ľ', .3], ['ĺ', .4]], 'ľ': [['l', .3]], 'ĺ': [['l', .4]], 'r': [['ŕ', .4]], 'ŕ': [['r', .4]], 'd': [['ď', .3], ['t', .6]], 'ď': [['d', .3]], 't': [['ť', .3], ['d', .6]], 'ť': [['t', .3]],
  'n': [['ň', .3]], 'ň': [['n', .3]], 'c': [['č', .5]], 'č': [['c', .5]], 's': [['š', .5], ['z', .6]], 'š': [['s', .5], ['ž', .6]], 'z': [['ž', .5], ['s', .6]], 'ž': [['z', .5], ['š', .6]],
  'b': [['p', .6]], 'p': [['b', .6]], 'v': [['f', .6]], 'f': [['v', .6]], 'g': [['k', .6]], 'k': [['g', .6]], 'j': [['i', .6]],
  'ě': [['e', .3], ['ie', .4]], 'ů': [['ô', .3], ['ú', .3]], 'ř': [['r', .4]], 'ou': [['u', .5], ['ú', .5]], 'ťa': [['tia', .4]], 'ďa': [['dia', .4]], 'ňa': [['nia', .4]], 'ťu': [['tiu', .4]], 'ľa': [['lia', .4]] };
const VLOZ = { d: .7, v: .7, j: .8, i: .8 };
function kroky(slovo) {
  const ch = [...slovo], out = [];
  ch.forEach((_, i) => {
    for (const len of [2, 1]) { const kus = ch.slice(i, i + len).join(''); if ([...kus].length === len) for (const [n, c] of Z[kus] || []) out.push([ch.slice(0, i).join('') + n + ch.slice(i + len).join(''), c]); }
    if (i) for (const [p, c] of Object.entries(VLOZ)) out.push([ch.slice(0, i).join('') + p + ch.slice(i).join(''), c]);
  });
  return out;
}
function oprav(slovo, dict) {
  const f0 = dict.get(slovo) || 0; if (f0 >= 20 || [...slovo].length < 3) return null;
  const nej = new Map(), dej = (k, c) => { if (dict.has(k) && (!nej.has(k) || c < nej.get(k))) nej.set(k, c); };
  for (const [k1, c1] of kroky(slovo)) { dej(k1, c1); if (c1 > .6) continue; for (const [k2, c2] of kroky(k1)) if (c1 + c2 <= 1.0 && k2 !== slovo) dej(k2, c1 + c2); }
  const k = [...nej].filter(([w, c]) => dict.get(w) >= Math.max(f0 === 0 && c <= .7 ? 10 : 20, (f0 + 1) * 20)).sort((a, b) => a[1] - b[1] || dict.get(b[0]) - dict.get(a[0]));
  if (!k.length) return null;
  const [p, d] = k;
  if (d && Math.abs(d[1] - p[1]) < .05 && dict.get(d[0]) > dict.get(p[0]) / 3) return { nejiste: true };
  return { oprava: p[0], cena: +p[1].toFixed(2), cetnost: dict.get(p[0]), puvodni_cetnost: f0 };
}
let sk = null;
/** nacti() → text slovníku „slovo četnost“ po řádcích */
export async function pravopisSk(words, nacti) {
  sk ||= new Map((await nacti()).split('\n').map(l => { const i = l.lastIndexOf(' '); return [l.slice(0, i), +l.slice(i + 1)]; }));
  const opravy = {};
  for (const w of [...new Set(words.map(x => String(x).normalize('NFC')))].slice(0, 3000)) { const r = oprav(w.toLowerCase(), sk); if (r) opravy[w] = r; }
  return { dostupne: true, opravy };
}
