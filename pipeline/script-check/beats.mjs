// Scaletta dei tempi di un copione, prima di registrarlo o di pagare la voce.
// Adattato in italiano da beats.py di instagram-agent-skill (Jake Schincariol, licenza MIT: vedi CREDITS.md).
// Differenze dall'originale: la durata si stima a sillabe più pause di punteggiatura (non a parole), con i valori
// misurati sulla voce reale di Nora; parole, numeri, nomi e parole vuote sono quelle italiane; messaggi in italiano.

// Taratura: 55 frasi ElevenLabs «Sami» (kAzI34nYjizE0zON6rXv, velocità 1.05) dei progetti chiavi, pubblica, reel, utf8,
// misurate il 04/12/2026 dai tempi parola per parola di voice.json. Errore medio 6,7% per frase (9 frasi su 10 entro il 16%).
export const NORA = {sec_per_syllable: 0.1719, pause: 0.244, label: 'voce di Nora (Sami, 1.05)'};

export const HOOK_WINDOW = 3.0;   // secondi: oltre, il pollice ha già deciso
export const MAX_BEAT = 4.0;      // secondi su una battuta senza che cambi niente a schermo
export const ABSTRACT_RUN = 3;    // battute di fila senza niente di verificabile

const TOKEN = /[\p{L}\p{N}€$%]+(?:['’][\p{L}\p{N}]+)*/gu;
const VOWELS = /[aeiouyàèéìíòóùú]+/giu;
const NUMBER_WORDS = new Set(['due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici',
  'tredici', 'quindici', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta', 'cento',
  'mille', 'mila', 'milione', 'milioni', 'miliardo', 'miliardi', 'metà', 'doppio', 'triplo', 'zero']);
const NUMBER_LIKE = /^(?:\d|€|\$)|%$|(?:venti|trenta|quaranta|cinquanta|sessanta|settanta|ottanta|novanta)\p{L}*$|\p{L}*(?:cento|mila|mille)$/u;
export const STOPWORDS = new Set(('il lo la i gli le un uno una di a da in con su per tra fra e ed o ma se che chi cui non ne ci si mi ti vi ' +
  'è sono era sei ho hai ha abbiamo hanno essere avere fa fai fare del dello della dei degli delle al allo alla ai agli alle ' +
  'dal dallo dalla dai dagli dalle nel nello nella nei negli nelle sul sullo sulla sui sugli sulle col questo questa questi ' +
  'queste quello quella quelli quelle come anche poi già più molto tutto tutti tutta tutte così solo ogni io tu lui lei noi ' +
  'voi loro mio mia tuo tua suo sua nostro vostro te me lì là qui qua ora dove quando perché oppure invece ecco sì no').split(' '));

export const tokens = text => text.match(TOKEN) ?? [];

/** Sillabe di una parola, a gruppi di vocali; le cifre si leggono come parole (circa 1,5 sillabe per cifra). */
export function syllables(word) {
  const digits = (word.match(/\d/g) ?? []).length;
  if (digits) return Math.max(2, Math.ceil(digits * 1.5));
  return Math.max(1, (word.match(VOWELS) ?? []).length);
}

/** Pause dentro una battuta: la punteggiatura interna (la chiusa finale non conta, è il taglio tra battute). */
export const pauses = text => (text.trim().replace(/[.!?…]+["»”)]*$/u, '').match(/[,.;:!?…—]/gu) ?? []).length;

export function duration(text, voice = NORA) {
  const syl = tokens(text).reduce((n, w) => n + syllables(w), 0);
  return {syllables: syl, seconds: syl * voice.sec_per_syllable + pauses(text) * voice.pause};
}

/** Cose verificabili: cifre, prezzi, percentuali, numeri in lettere, nomi propri (maiuscola non a inizio frase). */
export function concrete(text) {
  const found = [];
  for (const m of text.matchAll(TOKEN)) {
    const w = m[0], before = text.slice(0, m.index).trimEnd();
    const lower = w.toLowerCase();
    const sentenceStart = before === '' || /[.!?…:"«“]$/u.test(before);
    if (NUMBER_LIKE.test(lower) || NUMBER_WORDS.has(lower) || (!sentenceStart && /^\p{Lu}/u.test(w))) found.push(w);
  }
  return found;
}

/** Una riga = una battuta, a meno che sia troppo lunga: allora si spezza a fine frase. */
export function splitBeats(raw, voice = NORA) {
  const beats = [];
  for (const line of raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    if (duration(line, voice).seconds <= MAX_BEAT * 1.5) { beats.push(line); continue; }
    let buf = '';
    for (const part of (line.match(/[^.!?…]+[.!?…]*/gu) ?? [line]).map(p => p.trim()).filter(Boolean)) {
      const next = (buf + ' ' + part).trim();
      if (buf && duration(next, voice).seconds > MAX_BEAT) { beats.push(buf); buf = part; } else buf = next;
    }
    if (buf) beats.push(buf);
  }
  return beats;
}

const s1 = n => n.toFixed(1).replace('.', ',');

/** beats: array di righe (o testo con una battuta per riga). real: durate misurate, stesso ordine, opzionali. */
export function analyse(input, {target = null, voice = NORA, real = null} = {}) {
  const beats = Array.isArray(input) ? input.map(s => s.trim()).filter(Boolean) : splitBeats(input, voice);
  if (!beats.length) return null;
  let clock = 0;
  const rows = beats.map((text, i) => {
    const d = duration(text, voice);
    const row = {n: i + 1, start: clock, dur: d.seconds, real: real?.[i] ?? null, words: tokens(text).length, syllables: d.syllables,
      text, concrete: concrete(text), label: '', flags: []};
    clock += d.seconds;
    return row;
  });
  const total = clock;
  for (const r of rows) if (r.n === 1 || r.start + r.dur <= HOOK_WINDOW) r.label = 'GANCIO';
  const last = rows[rows.length - 1];
  last.label = last.label ? 'GANCIO/CHIUSURA' : 'CHIUSURA';
  for (const r of rows) if (!r.label && r.start <= total / 2 && total / 2 < r.start + r.dur) r.label = 'METÀ';

  const notes = [], first = rows[0];
  if (first.dur > HOOK_WINDOW) {
    first.flags.push(`il gancio dura ${s1(first.dur)} s, oltre i ${HOOK_WINDOW} s`);
    notes.push(`La prima battuta dura ${s1(first.dur)} s. Portala a circa ${Math.floor(HOOK_WINDOW / voice.sec_per_syllable)} sillabe ` +
      `(una decina di parole brevi), o il gancio arriva quando chi guarda ha già deciso.`);
  }
  if (!first.concrete.length) notes.push('La prima battuta non ha né un numero né un nome: i ganci senza niente di verificabile sono quelli che si scorrono via.');
  for (const r of rows) if (r.dur > MAX_BEAT) r.flags.push(`${s1(r.dur)} s su una sola battuta`);
  const long = rows.filter(r => r.dur > MAX_BEAT).map(r => r.n);
  if (long.length) notes.push(`Battute ${long.join(', ')} oltre ${MAX_BEAT} s: spezza la frase o fai cambiare qualcosa a schermo. Un'inquadratura ferma è dove la gente se ne va.`);
  let run = 0, from = null;
  for (const r of rows) {
    if (r.concrete.length) { run = 0; from = null; continue; }
    run++; from ??= r.n;
    if (run === ABSTRACT_RUN) notes.push(`Battute ${from}-${r.n} senza niente di concreto: metti un numero, un nome o un prezzo in una di queste.`);
  }
  const content = text => new Set(tokens(text).map(w => w.toLowerCase()).filter(w => w.length > 2 && !STOPWORDS.has(w)));
  const a = content(first.text), loop = [...content(last.text)].filter(w => a.has(w)).sort();
  notes.push(loop.length
    ? `Loop: l'ultima battuta riprende «${loop.slice(0, 3).join(', ')}» dal gancio. Le seconde visioni sono reach gratis.`
    : 'Nessun loop: l\'ultima battuta non riprende nessuna parola del gancio. Ripeterne una è il modo più economico per farlo rivedere.');
  if (target) {
    const delta = total - target, perWord = 2.2 * voice.sec_per_syllable;
    if (Math.abs(delta) <= target * 0.1) notes.push(`Lunghezza in linea con l'obiettivo (${s1(total)} s su ${target} s).`);
    else if (delta > 0) notes.push(`${s1(delta)} s oltre l'obiettivo: taglia circa ${Math.round(delta / perWord)} parole.`);
    else notes.push(`${s1(-delta)} s sotto l'obiettivo: aggiungi circa ${Math.round(-delta / perWord)} parole, oppure tienilo corto. Corto di solito è meglio.`);
  }
  return {voice: voice.label, target, total_seconds: total, real_seconds: real ? real.reduce((x, y) => x + (y ?? 0), 0) : null,
    total_words: rows.reduce((n, r) => n + r.words, 0), total_syllables: rows.reduce((n, r) => n + r.syllables, 0), beats: rows, notes};
}

const tc = s => { const d = Math.round(s * 10); return `${Math.floor(d / 600)}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}`; };   // 59,96 s → 1:00.0, non 0:60.0

export function render(a) {
  const head = `SCALETTA · ${a.total_words} parole · ${a.total_syllables} sillabe · ~${s1(a.total_seconds)} s (${a.voice})` +
    (a.real_seconds != null ? ` · reale ${s1(a.real_seconds)} s` : '') + (a.target ? ` · obiettivo ${a.target} s` : '');
  const out = ['', head, '='.repeat(Math.max(head.length, 72))];
  for (const r of a.beats) {
    const real = r.real != null ? ` (reale ${s1(r.real)})` : '';
    out.push(`  ${tc(r.start)}  ${s1(r.dur).padStart(4)} s${real}  ${(r.label || '').padEnd(9)} ${r.text}`);
    for (const f of r.flags) out.push(`${' '.repeat(22)}^ ${f}`);
  }
  out.push('-'.repeat(Math.max(head.length, 72)));
  for (const n of a.notes) out.push(`  - ${n}`);
  return out.join('\n') + '\n';
}
