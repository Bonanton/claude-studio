// Research Dossier check: the rules that must hold before research_ready (SPECIFICA TECNICA §4.1).
// `errors` block the move to research_ready; `warnings` are shown to Antonio but do not block.
// The «Informazioni non verificate» list is derived here from the claim statuses, so it can never drift.
import {SECTIONS, OFFICIAL} from './model.mjs';

export const STALE_DAYS = 30;
// "gratis", "gratuito/a/i/e", "free", "gratuitamente", "senza costi", "zero euro": a promise of free that must be proven.
// Whole words only: «freelance» or «freedom» are not a promise of free.
export const FREE = /\b(?:grat(?:is|uit[oaie]|uitamente)|free)\b|\bsenza\s+cost[oi]\b|\bzero\s+euro\b|(?<![\d.,])0\s*€|€\s*0(?![\d.,])/i;

export function check({dossier, sources}, now = Date.now()) {
  const errors = [], warnings = [], byId = new Map(sources.map(s => [s.id, s]));
  const isOfficial = id => OFFICIAL.includes(byId.get(id)?.type);
  const err = (where, msg) => errors.push({where, msg}), warn = (where, msg) => warnings.push({where, msg});

  if (!dossier.tool?.name) err('strumento', 'Manca il nome dello strumento AI.');
  if (!dossier.tool?.official_url) warn('strumento', 'Manca il sito ufficiale dello strumento.');
  if (!sources.some(s => OFFICIAL.includes(s.type))) err('fonti', 'Serve almeno una fonte ufficiale (sito, documentazione, prezzi o changelog del produttore).');
  if (!sources.some(s => s.type === 'indipendente')) err('fonti', 'Serve almeno una fonte indipendente.');

  for (const s of sources) {
    if (!/^https?:\/\//.test(s.url)) err(s.id, `URL non valido: ${s.url}`);
    const age = (now - Date.parse(s.verified_at)) / 864e5;
    if (!Number.isFinite(age)) err(s.id, 'Data di verifica mancante o non valida.');
    else if (age > STALE_DAYS) warn(s.id, `Verificata ${Math.floor(age)} giorni fa: da riverificare (oltre ${STALE_DAYS} giorni).`);
    else if (age < -1) err(s.id, 'Data di verifica nel futuro.');
  }

  const used = new Set(), unverified = [];
  for (const sec of SECTIONS) {
    const {na, claims} = dossier.sections[sec.key] ?? {na: null, claims: []};
    if (!claims.length && !na) { err(sec.key, `Sezione vuota: «${sec.label}». Compilala o segnala "non applicabile" con il motivo.`); continue; }
    if (na && claims.some(c => c.status === 'verificato')) warn(sec.key, 'Segnata "non applicabile" ma contiene affermazioni verificate.');
    if (sec.official && !na && !claims.some(c => c.status === 'verificato'))
      err(sec.key, `«${sec.label}»: serve almeno un'affermazione verificata su fonte ufficiale (o "non applicabile" con il motivo).`);
    for (const c of claims) {
      c.sources.forEach(id => used.add(id));
      const where = `${sec.key}/${c.id}`;
      const missing = c.sources.filter(id => !byId.has(id));
      if (missing.length) err(where, `Fonti inesistenti: ${missing.join(', ')}.`);
      if (c.status === 'verificato' && !c.sources.length) err(where, '"verificato" senza fonte.');
      if (c.status === 'verificato' && sec.official && !c.sources.some(isOfficial))
        err(where, `In «${sec.label}» una verifica richiede una fonte ufficiale: «${c.text.slice(0, 70)}».`);
      if (FREE.test(c.text) && c.status === 'verificato' && !c.sources.some(id => ['prezzi', 'ufficiale', 'documentazione'].includes(byId.get(id)?.type)))
        err(where, `Promessa di gratuità senza fonte ufficiale sui prezzi: «${c.text.slice(0, 70)}».`);
      if (FREE.test(c.text) && c.status !== 'verificato') warn(where, `Gratuità non verificata: non presentarla come gratis («${c.text.slice(0, 60)}»).`);
      if (c.nature === 'ipotesi' && c.status === 'verificato') err(where, `Un'ipotesi non può essere verificata: «${c.text.slice(0, 70)}».`);
      if (c.nature === 'dichiarazione' && c.status === 'verificato' && !c.sources.some(isOfficial))
        err(where, `Una dichiarazione del produttore va letta sul sito del produttore: «${c.text.slice(0, 70)}».`);
      if (c.key && !c.sources.length) err(where, `Affermazione importante senza fonte: «${c.text.slice(0, 70)}».`);
      if (c.status === 'contraddetto') warn(where, `Contraddetta dalle fonti: non usarla nei contenuti («${c.text.slice(0, 60)}»).`);
      if (c.status !== 'verificato') unverified.push({section: sec.label, id: c.id, status: c.status, nature: c.nature ?? 'fatto', text: c.text});
    }
  }
  for (const s of sources) if (!used.has(s.id)) warn(s.id, `Fonte non collegata a nessuna affermazione: ${s.url}`);

  const claims = SECTIONS.flatMap(s => dossier.sections[s.key]?.claims ?? []);
  const count = st => claims.filter(c => c.status === st).length;
  const nat = n => claims.filter(c => (c.nature ?? 'fatto') === n).length;
  return {ok: errors.length === 0, errors, warnings, unverified,
    stats: {sources: sources.length, official: sources.filter(s => OFFICIAL.includes(s.type)).length, independent: sources.filter(s => s.type === 'indipendente').length,
      claims: claims.length, verificato: count('verificato'), da_verificare: count('da_verificare'), non_verificabile: count('non_verificabile'), contraddetto: count('contraddetto'),
      fatti: nat('fatto'), dichiarazioni: nat('dichiarazione'), ipotesi: nat('ipotesi')}};
}
