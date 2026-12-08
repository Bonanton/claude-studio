// The rules for a carousel. Errors: it cannot be published as it is. Warnings: worth a look.
import {TYPES} from './render.mjs';

const textOf = s => Object.values(s).flatMap(v => typeof v === 'string' ? [v] : Array.isArray(v) ? v.map(x => x?.t ?? '') : []).join(' ');

export function check(c) {
  const errors = [], warnings = [];
  const slide = Array.isArray(c?.slide) ? c.slide : [];
  if (!slide.length) return {ok: false, errors: ['Nessuna slide: serve "slide": [ … ]'], warnings};
  if (slide.length < 6 || slide.length > 8) errors.push(`Le slide sono ${slide.length}: devono essere da 6 a 8`);
  if (slide[0]?.tipo !== 'copertina') errors.push('La prima slide deve essere la copertina (l\'hook)');
  if (slide.at(-1)?.tipo !== 'cta') errors.push('L\'ultima slide deve essere la cta "Commenta PAROLA"');
  slide.forEach((s, k) => {
    const n = k + 1;
    if (!TYPES.includes(s.tipo)) errors.push(`Slide ${n}: tipo "${s.tipo}" sconosciuto (${TYPES.join(', ')})`);
    if (/\[DA VERIFICARE\]/.test(textOf(s))) errors.push(`Slide ${n}: c'è un [DA VERIFICARE]: trova il dato nel dossier o togli la frase`);
    if (['copertina', 'problema', 'passo', 'lista'].includes(s.tipo) && !s.titolo) errors.push(`Slide ${n}: manca il titolo`);
    if (s.tipo === 'copertina' && String(s.titolo || '').split(/\s+/).length > 8) warnings.push('Copertina: titolo oltre 8 parole, si legge male nel feed');
    if (s.testo && String(s.testo).split(/\s+/).length > 40) warnings.push(`Slide ${n}: più di 40 parole, accorcia`);
  });
  const ctas = slide.filter(s => s.tipo === 'cta');
  if (ctas.length > 1) errors.push('Una sola richiesta: una sola slide cta');
  if (!c.fonte) warnings.push('Manca "fonte": da quale scheda, copione o dossier vengono i fatti?');
  return {ok: !errors.length, errors, warnings};
}
