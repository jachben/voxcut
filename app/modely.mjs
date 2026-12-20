// Modely pro přepis řeči (whisper.cpp, licence MIT, https://huggingface.co/ggerganov/whisper.cpp).
// sha256 = kontrolní součet z Hugging Face; stažený soubor, který nesedí, se nepoužije.
export const ZDROJ_MODELU = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
export const MODELY = [
  { id: 'large-v3', nazev: 'Nejpřesnější', popis: 'Pro výkonné počítače', soubor: 'ggml-large-v3.bin', bajty: 3095033483, sha256: '64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2', dtw: 'large.v3', ram: 16, mobil: false },
  { id: 'large-v3-q5', nazev: 'Velmi přesný', popis: 'Skoro stejně přesný, třetinová velikost', soubor: 'ggml-large-v3-q5_0.bin', bajty: 1081140203, sha256: 'd75795ecff3f83b5faa89d1900604ad8c780abd5739fae406de19f23ecd98ad1', dtw: 'large.v3', ram: 8, mobil: false },
  { id: 'turbo-q5', nazev: 'Rychlý a přesný', popis: 'Dobrá čeština, několikrát rychlejší', soubor: 'ggml-large-v3-turbo-q5_0.bin', bajty: 574041195, sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2', dtw: 'large.v3.turbo', ram: 6, mobil: true },
  { id: 'small-q5', nazev: 'Úsporný', popis: 'Pro starší zařízení, víc chyb', soubor: 'ggml-small-q5_1.bin', bajty: 190085487, sha256: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb', dtw: 'small', ram: 3, mobil: true },
  { id: 'base-q5', nazev: 'Nejmenší', popis: 'Jen když se jiný nevejde, chyb je hodně', soubor: 'ggml-base-q5_1.bin', bajty: 59707625, sha256: '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898', dtw: 'base', ram: 2, mobil: true },
];
export const model = id => MODELY.find(m => m.id === id);
/** Doporučený model podle zařízení: ramGB, gpu (rychlý grafický čip pro přepis), mobil, volné místo v bajtech. */
export function doporuc({ ramGB = 8, gpu = false, mobil = false, volno = Infinity }) {
  const kandidati = mobil ? (ramGB >= 7.5 ? ['turbo-q5', 'small-q5'] : ['small-q5', 'base-q5'])
    : gpu ? (ramGB >= 15 ? ['large-v3-q5', 'turbo-q5'] : ['turbo-q5']) : ramGB >= 7 ? ['turbo-q5', 'small-q5'] : ['small-q5', 'base-q5'];
  return [...kandidati, 'small-q5', 'base-q5'].find(id => model(id).bajty * 1.1 < volno) || 'base-q5';
}
/** Argumenty pro whisper-cli (stejné nastavení jako na serveru Woxcutu). */
export function argumenty({ m, soubor, wav, out, lang, beam, vlakna, prompt }) {
  const b = Math.min(8, Math.max(1, beam | 0));
  const a = ['-m', soubor, '-f', wav, '-l', /^([a-z]{2}|auto)$/.test(lang) ? lang : 'cs', '-bs', String(b), '-bo', String(Math.max(b, 2)), '-nfa', '--dtw', m.dtw, '-sns', '-ojf', '-of', out, '-np', '-pp', '-t', String(vlakna)];
  const p = String(prompt || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 600);
  return p ? [...a, '--prompt', p] : a;
}
/** JSON z whisper.cpp (bajty) → slova s časy a jistotou. Jedno písmeno může být rozdělené do dvou tokenů, proto se skládá z bajtů. */
export function slova(bajty) {
  const utf = new TextDecoder('utf-8');
  let raw = ''; for (let i = 0; i < bajty.length; i += 8192) raw += String.fromCharCode(...bajty.subarray(i, i + 8192));
  const data = JSON.parse(raw), out = []; let cur = null;
  const text = b => utf.decode(Uint8Array.from(b, c => c.charCodeAt(0) & 255)).replace(/\uFFFD/g, '').trim();
  const konec = () => { if (cur) { const t = text(cur.b); if (t) out.push({ text: t, start: cur.s, end: cur.e, p: +cur.p.toFixed(3) }); cur = null; } };
  for (const seg of data.transcription || []) {
    for (const tok of seg.tokens || []) {
      const b = tok.text || ''; if (!b || b.startsWith('[_')) continue;
      const od = tok.t_dtw >= 0 ? tok.t_dtw * 10 : tok.offsets?.from || 0, doo = Math.max(tok.offsets?.to || 0, od), pismena = /[A-Za-z0-9\x80-\xff]/.test(b.trim());
      if (b.startsWith(' ') || !cur) {
        if (!pismena && cur) { cur.b += b.trimStart(); cur.e = Math.max(cur.e, doo / 1000); continue; }
        konec(); cur = { b: b.replace(/^ +/, ''), s: od / 1000, e: doo / 1000, p: 1 };
      } else { cur.b += b; cur.e = Math.max(cur.e, doo / 1000); }
      if (pismena) cur.p = Math.min(cur.p, +tok.p || 0);
    }
    konec();
  }
  return { language: data.result?.language, words: out };
}
