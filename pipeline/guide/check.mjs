// The G2 rules for a guide (SPECIFICA TECNICA §5.1, FASE-0.5 §7). Errors block G2; warnings are shown to Antonio.
// Pure function of the data read by model.read(): no files, no network.
import {SECTION_KEYS, KINDS, TYPES} from './model.mjs';

// "Free" words: a guide may say something is free only when a verified dossier claim it cites says so too.
const FREE = /\bgratis\b|gratuit[aoie]|\bfree\b|senza costi|0\s?€/i;
// Prices, credits and percentages: never in our own words without a claim behind them.
const NUMBERS = /\d\s?(€|\$|euro|dollar|crediti|%)|[€$]\s?\d/i;
const textOf = b => [b.title, b.text, ...(b.items ?? []).map(i => typeof i === 'string' ? i : `${i.title ?? ''} ${i.text ?? ''}`), b.prompt].filter(Boolean).join(' ');

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validDate = d => ISO.test(d ?? '') && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

export function check({guide, claims}, {today = new Date().toISOString().slice(0, 10)} = {}) {
  const errors = [], warnings = [], where = (s, i) => `${s}/${i + 1}`;
  for (const f of ['title', 'subtitle', 'privacy_url']) if (!guide[f]) errors.push(`manca "${f}"${f === 'privacy_url' ? ': nessuna guida passa G2 senza link all\'informativa privacy' : ''}`);
  if (guide.privacy_url && !/^(https:\/\/|\/)/.test(guide.privacy_url)) errors.push('privacy_url deve essere un indirizzo https o un percorso del sito');
  const sections = guide.sections ?? {};
  for (const k of SECTION_KEYS) if (!sections[k]?.length) errors.push(`sezione mancante o vuota: ${k}`);
  for (const k of Object.keys(sections)) if (!SECTION_KEYS.includes(k)) errors.push(`sezione sconosciuta: ${k}`);

  let affiliate = false;
  for (const [s, blocks] of Object.entries(sections)) (blocks ?? []).forEach((b, i) => {
    const at = where(s, i), cited = (b.claims ?? []).map(id => [id, claims.get(id)]);
    if (!KINDS.includes(b.kind)) errors.push(`${at}: tipo di affermazione "${b.kind}" sconosciuto (${KINDS.join(', ')})`);
    if (!TYPES.includes(b.type ?? 'p')) errors.push(`${at}: blocco "${b.type}" sconosciuto (${TYPES.join(', ')})`);
    for (const [id, c] of cited) {
      if (!c) { errors.push(`${at}: cita ${id}, che non esiste nel dossier`); continue; }
      if (c.status === 'contraddetto') errors.push(`${at}: cita ${id}, contraddetta dalle fonti: non si usa nei contenuti`);
    }
    const found = cited.map(([, c]) => c).filter(Boolean);
    const verified = found.filter(c => c.status === 'verificato');
    if (b.kind === 'fatto') {
      if (!found.length) errors.push(`${at}: un fatto deve citare almeno un'affermazione del dossier`);
      for (const c of found) {
        if (c.status !== 'verificato') errors.push(`${at}: presentato come fatto ma ${c.id} è "${c.status}": usa "da_provare" o toglilo`);
        else if (c.nature !== 'fatto') errors.push(`${at}: presentato come fatto ma ${c.id} è "${c.nature}": usa "produttore"`);
      }
    }
    if (b.kind === 'produttore') {
      if (!found.length) errors.push(`${at}: "produttore" deve citare la dichiarazione del produttore`);
      for (const c of found) if (c.status !== 'verificato') errors.push(`${at}: ${c.id} è "${c.status}": usa "da_provare"`);
      if (found.length && !found.some(c => c.nature === 'dichiarazione')) warnings.push(`${at}: nessuna dichiarazione del produttore citata: forse è un "fatto"`);
    }
    if (b.kind === 'provato') {
      const t = b.tested;
      if (!t || typeof t !== 'object') errors.push(`${at}: "provato" vuole tested: {date, result}, cioè quando l'abbiamo provato e cosa è successo`);
      else {
        if (!validDate(t.date)) errors.push(`${at}: tested.date deve essere una data AAAA-MM-GG (è "${t.date ?? ''}")`);
        else if (t.date > today) errors.push(`${at}: tested.date ${t.date} è nel futuro`);
        if (!String(t.result ?? '').trim()) errors.push(`${at}: tested.result è vuoto: scrivi cosa è successo nella prova`);
      }
    } else if (b.tested !== undefined) errors.push(`${at}: "tested" vale solo per i blocchi "provato" (questo è "${b.kind}")`);
    if (b.kind === 'consiglio') {
      for (const c of found) if (c.status !== 'verificato') errors.push(`${at}: un consiglio può citare solo affermazioni verificate (${c.id} è "${c.status}")`);
      if (!found.length && NUMBERS.test(textOf(b))) errors.push(`${at}: prezzi, crediti o percentuali senza un'affermazione del dossier dietro`);
    }
    if (FREE.test(textOf(b)) && !verified.some(c => FREE.test(c.text)))
      errors.push(`${at}: dice che qualcosa è gratis senza citare un'affermazione verificata che lo dica («${textOf(b).match(FREE)[0]}»)`);
    if (b.type === 'prompt' && !b.prompt) errors.push(`${at}: blocco prompt senza testo del prompt`);
    if (b.type === 'prompt' && !['da_provare', 'provato'].includes(b.kind)) errors.push(`${at}: un prompt va segnato "da_provare", o "provato" dopo la prova`);
    for (const l of b.links ?? []) {
      if (!/^https:\/\//.test(l.url ?? '')) errors.push(`${at}: link non https: ${l.url}`);
      if (l.affiliate) affiliate = true;
    }
  });
  if (affiliate && !guide.affiliate_disclosure) errors.push('ci sono link affiliati ma manca "affiliate_disclosure"');
  if (!affiliate && guide.affiliate_disclosure) warnings.push('"affiliate_disclosure" presente ma nessun link è segnato come affiliato');

  const used = new Set(Object.values(sections).flat().flatMap(b => b?.claims ?? []));
  const key = [...claims.values()].filter(c => c.key && c.status === 'verificato' && !used.has(c.id));
  if (key.length) warnings.push(`affermazioni chiave del dossier non usate: ${key.map(c => c.id).join(', ')}`);
  const counts = {};
  for (const b of Object.values(sections).flat()) if (b) counts[b.kind] = (counts[b.kind] ?? 0) + 1;
  return {ok: !errors.length, errors, warnings, counts};
}
